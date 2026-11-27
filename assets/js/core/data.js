/**
 * Data plumbing shared by every panel:
 *   - fetchJSON()      network request with a timeout
 *   - cache            last good payload per module in localStorage (offline fallback)
 *   - bus              tiny pub/sub so the ticker can listen to other modules
 *   - createModule()   independent load → render → schedule loop with retry
 *                      backoff, freshness tracking and status reporting.
 *
 * Each module owns its own loop, so one failing source never stops another.
 */
import { session } from './options.js';
import { relativeTime, shortTime } from './time.js';

/* ------------------------------ fetching ------------------------------ */

export async function fetchJSON(url, { timeout = 12000 } = {}) {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeout), cache: 'no-store', credentials: 'omit' });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

/**
 * URL of a collected data file. In demo mode the sample files are used instead.
 * The minute-stamp query defeats the CDN's 10-minute cache without sending
 * anything about the viewer.
 */
export function dataUrl(name) {
  if (session.demo) return `data/demo/${name}`;
  return `data/${name}?t=${Math.floor(Date.now() / 60000)}`;
}

/**
 * Demo files describe times relatively so the sample data always looks current:
 *   {"$minutesAgo": 12}  ->  ISO timestamp        {"$daysAhead": 1}  ->  "YYYY-MM-DD"
 */
export function hydrateDemo(value) {
  if (Array.isArray(value)) return value.map(hydrateDemo);
  if (value && typeof value === 'object') {
    if ('$minutesAgo' in value) return new Date(Date.now() - value.$minutesAgo * 60000).toISOString();
    if ('$daysAhead' in value) {
      return new Intl.DateTimeFormat('en-CA', { timeZone: session.city.timezone, year: 'numeric', month: '2-digit', day: '2-digit' })
        .format(Date.now() + value.$daysAhead * 86400000);
    }
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, hydrateDemo(v)]));
  }
  return value;
}

export async function loadData(name) {
  const json = await fetchJSON(dataUrl(name));
  return session.demo ? hydrateDemo(json) : json;
}

/* ------------------------------- cache -------------------------------- */

const PREFIX = `6wire:cache:${session.demo ? 'demo:' : ''}`;
export const cache = {
  get(id) {
    try { return JSON.parse(localStorage.getItem(PREFIX + id)); } catch { return null; }
  },
  set(id, data) {
    try { localStorage.setItem(PREFIX + id, JSON.stringify({ savedAt: Date.now(), data })); } catch { /* quota / private mode */ }
  },
};

/* -------------------------------- bus --------------------------------- */

const target = new EventTarget();
const lastValues = new Map();
export const bus = {
  emit(type, detail) { lastValues.set(type, detail); target.dispatchEvent(new CustomEvent(type, { detail })); },
  /** Subscribes and immediately replays the most recent value, if any. */
  on(type, fn) {
    target.addEventListener(type, (e) => fn(e.detail));
    if (lastValues.has(type)) fn(lastValues.get(type));
  },
};

/* ------------------------------ modules ------------------------------- */

const modules = new Set();
const BACKOFF_START = 20_000;
const BACKOFF_MAX = 15 * 60_000;

/**
 * @param {object}   spec
 * @param {string}   spec.id          unique id (also the cache key)
 * @param {Element}  spec.root        element that receives data-state and holds [data-status]
 * @param {string}   spec.label       human name used in messages ("Weather")
 * @param {number}   spec.intervalMs  normal refresh interval
 * @param {number}   spec.staleMs     data older than this is flagged as stale
 * @param {Function} spec.load        async () => data            (throw on failure)
 * @param {Function} spec.render      (data, meta) => void
 * @param {Function} [spec.timestamp] data => ms epoch | ISO string of when the data was produced
 * @param {Function} [spec.renderUnavailable] (message) => void   when there is nothing at all to show
 */
export function createModule(spec) {
  const { id, root, label, intervalMs, staleMs, load, render } = spec;
  const statusEl = root.querySelector('[data-status]');
  let data = null;
  let dataTime = null;      // when the data itself was produced
  let lastError = null;
  let failures = 0;
  let timer = null;
  let busy = false;

  const timeOf = (d, fallback) => {
    const raw = spec.timestamp ? spec.timestamp(d) : d?.generatedAt;
    const t = typeof raw === 'number' ? raw : Date.parse(raw);
    return Number.isFinite(t) ? t : fallback;
  };

  function safeRender(meta) {
    try {
      render(data, meta);
    } catch (error) {
      console.error(`[${id}] render failed`, error);
    }
  }

  function updateStatus() {
    let state; let text;
    const age = dataTime ? Date.now() - dataTime : null;
    if (!data) {
      state = lastError ? 'error' : 'loading';
      text = lastError ? `${label} unavailable — retrying` : 'Loading…';
    } else if (!navigator.onLine) {
      state = 'offline';
      text = `Offline — saved ${relativeTime(dataTime)}`;
    } else if (age > staleMs) {
      state = 'stale';
      text = `Stale — last updated ${relativeTime(dataTime)}`;
    } else if (lastError) {
      state = 'stale';
      text = `Can’t refresh — showing ${shortTime(dataTime)} data`;
    } else {
      state = 'ok';
      text = `Updated ${relativeTime(dataTime)}`;
    }
    if (session.demo && data) { state = 'ok'; text = 'Sample data'; }
    if (root.dataset.state !== state) root.dataset.state = state;
    if (statusEl && statusEl.textContent !== text) statusEl.textContent = text;
    return state;
  }

  function schedule(ms) {
    clearTimeout(timer);
    timer = setTimeout(refresh, ms);
  }

  async function refresh() {
    if (busy) return;
    busy = true;
    try {
      const fresh = await load();
      data = fresh;
      dataTime = timeOf(fresh, Date.now());
      lastError = null;
      failures = 0;
      cache.set(id, fresh);
      const state = updateStatus();
      safeRender({ fromCache: false, state, dataTime });
      schedule(intervalMs);
    } catch (error) {
      failures += 1;
      lastError = error;
      console.warn(`[${id}] update failed (attempt ${failures}):`, error?.message || error);
      const state = updateStatus();
      if (!data && spec.renderUnavailable) {
        try { spec.renderUnavailable('This information is unavailable right now. Trying again shortly.'); } catch (e) { console.error(e); }
      } else if (data) {
        safeRender({ fromCache: true, state, dataTime });
      }
      // Exponential backoff with jitter, never slower than the normal cadence needs.
      const backoff = Math.min(BACKOFF_START * 2 ** (failures - 1), BACKOFF_MAX);
      schedule(backoff * (0.85 + Math.random() * 0.3));
    } finally {
      busy = false;
    }
  }

  function start() {
    // Paint the last good data straight away, then go to the network.
    const cached = cache.get(id);
    if (cached?.data) {
      data = cached.data;
      dataTime = timeOf(cached.data, cached.savedAt);
      safeRender({ fromCache: true, state: updateStatus(), dataTime });
    } else {
      updateStatus();
    }
    refresh();
  }

  const api = { id, start, refresh, updateStatus, get data() { return data; }, get state() { return root.dataset.state; }, rerender: () => data && safeRender({ fromCache: true, state: updateStatus(), dataTime }) };
  modules.add(api);
  return api;
}

// Keep "Updated 3 min ago" honest, and react to connectivity changes.
setInterval(() => modules.forEach((m) => m.updateStatus()), 20_000);
addEventListener('online', () => modules.forEach((m) => m.refresh()));
addEventListener('offline', () => modules.forEach((m) => m.updateStatus()));
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') modules.forEach((m) => { if (m.state !== 'ok') m.refresh(); else m.updateStatus(); });
});
