#!/usr/bin/env node
/**
 * 6Wire Live — data collector.
 *
 * Runs in GitHub Actions (and locally with `npm run collect`). It reads the
 * public feeds listed in config.js and writes small JSON files into data/:
 *
 *   data/news.json     headlines + short summaries + links back to publishers
 *   data/alerts.json   official ECCC weather alerts
 *   data/transit.json  TTC alerts, GO Transit alerts, City of Toronto road restrictions
 *   data/markets.json  delayed market quotes
 *   data/lake.json     lake surface temperature
 *
 * Every source is isolated: if one fails, the last good data for that source
 * is carried forward (with its original timestamp, so the dashboard can show
 * it as stale) and the other sources are unaffected.
 *
 * Secrets (optional, environment variables — never committed):
 *   TWELVEDATA_API_KEY   index + commodity quotes
 *   METROLINX_API_KEY    GO Transit service alerts
 *
 * Usage: node scripts/collect.mjs [news] [alerts] [transit] [markets] [lake]
 */

import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { CONFIG } from '../config.js';
import { parseFeed, safeUrl, toPlainText, truncate } from './lib/feed.mjs';
import { decodeAlerts } from './lib/gtfsrt.mjs';

const DATA_DIR = new URL('../data/', import.meta.url);
const NOW = Date.now();
const iso = (t = Date.now()) => new Date(t).toISOString();
const log = (...args) => console.log('[collect]', ...args);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hash = (text) => createHash('sha1').update(text).digest('hex').slice(0, 12);
/** Strip anything that looks like a credential before an error is logged or published. */
const scrub = (message) => String(message).replace(/(key|apikey|token)=[^&\s]+/gi, '$1=***').slice(0, 200);

async function readPrevious(name) {
  try {
    return JSON.parse(await readFile(new URL(name, DATA_DIR), 'utf8'));
  } catch {
    return null;
  }
}

async function writeData(name, value) {
  await mkdir(DATA_DIR, { recursive: true });
  await writeFile(new URL(name, DATA_DIR), `${JSON.stringify(value, null, 1)}\n`);
  log(`wrote data/${name}`);
}

/** fetch with timeout, polite User-Agent and exponential backoff. */
async function get(url, { as = 'text', headers = {}, timeout = 25000, retries = 2 } = {}) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    if (attempt) await sleep(1500 * 2 ** (attempt - 1));
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': CONFIG.site.userAgent, Accept: '*/*', ...headers },
        signal: AbortSignal.timeout(timeout),
        redirect: 'follow',
      });
      if (!res.ok) {
        const error = new Error(`HTTP ${res.status}`);
        // Client errors (bad key, not found) will not fix themselves — do not retry.
        if (res.status >= 400 && res.status < 500 && res.status !== 429) { error.fatal = true; }
        throw error;
      }
      if (as === 'json') return await res.json();
      if (as === 'bytes') return new Uint8Array(await res.arrayBuffer());
      return await res.text();
    } catch (error) {
      lastError = error;
      if (error.fatal) break;
    }
  }
  throw new Error(scrub(lastError?.message || 'Request failed'));
}

/* ====================================================================== */
/* News                                                                    */
/* ====================================================================== */

async function collectNews() {
  const cfg = CONFIG.news;
  const previous = await readPrevious('news.json');
  const cutoff = NOW - cfg.maxAgeHours * 3600_000;
  const validCategories = new Set(cfg.categories.map((c) => c.id));

  const results = await Promise.all(cfg.feeds.map(async (feed) => {
    const status = { id: feed.id, name: feed.name, homepage: feed.homepage, ok: false, count: 0, fetchedAt: null, error: null };
    // A feed may keep its stories longer than the default (see maxAgeHours in config.js).
    const feedCutoff = feed.maxAgeHours ? NOW - feed.maxAgeHours * 3600_000 : cutoff;
    try {
      const entries = parseFeed(await get(feed.url));
      const items = [];
      for (const entry of entries) {
        if (!entry.title || !entry.url || !entry.published) continue;
        const time = Date.parse(entry.published);
        if (time < feedCutoff || time > NOW + 3600_000) continue;
        if (feed.requireSyndicationFlag && !/syndication allowed/i.test(entry.rights)) continue;
        let category = feed.category;
        for (const c of entry.categories) {
          if (feed.categoryMap?.[c]) { category = feed.categoryMap[c]; break; }
        }
        if (!validCategories.has(category)) category = feed.category;
        const summary = truncate(entry.summary.replace(/^News Release\s+\w+ \d{1,2}, \d{4}\s*/i, ''), cfg.summaryLength);
        items.push({
          id: hash(entry.url),
          title: truncate(entry.title, 180),
          summary: summary === entry.title ? '' : summary,
          url: entry.url,
          image: feed.images && !(feed.imageExclude && new RegExp(feed.imageExclude, 'i').test(entry.image)) ? entry.image : '',
          category,
          source: feed.name,
          sourceId: feed.id,
          sourceUrl: feed.homepage,
          priority: Boolean(feed.priority),
          published: entry.published,
        });
      }
      items.sort((a, b) => b.published.localeCompare(a.published));
      status.ok = true;
      status.fetchedAt = iso();
      return { status, items: items.slice(0, feed.max ?? 6) };
    } catch (error) {
      status.error = scrub(error.message);
      // Carry forward this feed's last good stories.
      const old = (previous?.items || []).filter((i) => i.sourceId === feed.id && Date.parse(i.published) >= feedCutoff);
      status.fetchedAt = previous?.sources?.find((s) => s.id === feed.id)?.fetchedAt ?? null;
      log(`news: ${feed.id} failed (${status.error}); kept ${old.length} earlier stories`);
      return { status, items: old };
    }
  }));

  // De-duplicate (same link, or same headline from two sections of one publisher).
  const seen = new Set();
  const all = [];
  for (const { status, items } of results) {
    for (const item of items) {
      const key = item.title.toLowerCase().replace(/\W+/g, ' ').trim();
      if (seen.has(item.url) || seen.has(key)) continue;
      seen.add(item.url); seen.add(key);
      all.push(item);
      status.count += 1;
    }
  }

  // Stories from the main-screen sources always make the file, newest first.
  // The rest fill the remaining space, cycling through the categories so the
  // ticker (and the fallback rotation) stays varied.
  const mainSources = new Set(cfg.mainSources || []);
  const ordered = all.filter((i) => mainSources.has(i.sourceId)).sort((a, b) => b.published.localeCompare(a.published));
  const buckets = cfg.categories.map((c) => all
    .filter((i) => i.category === c.id && !mainSources.has(i.sourceId))
    .sort((a, b) => (b.priority - a.priority) || b.published.localeCompare(a.published)));
  while (ordered.length < cfg.maxItems && buckets.some((b) => b.length)) {
    for (const bucket of buckets) {
      if (bucket.length && ordered.length < cfg.maxItems) ordered.push(bucket.shift());
    }
  }

  if (!ordered.length && previous?.items?.length) {
    throw new Error('No stories collected from any feed; keeping previous news.json');
  }
  await writeData('news.json', {
    generatedAt: iso(),
    sources: results.map((r) => r.status),
    items: ordered.map(({ priority, ...item }) => item),
  });
}

/* ====================================================================== */
/* Weather alerts (Environment and Climate Change Canada)                  */
/* ====================================================================== */

async function collectAlerts() {
  const cities = {};
  for (const [id, city] of Object.entries(CONFIG.cities)) {
    if (!city.ecccAlertFeed) continue;
    const entries = parseFeed(await get(city.ecccAlertFeed));
    cities[id] = entries
      .filter((e) => e.title && !/no (alerts|watches or warnings) in effect/i.test(`${e.title} ${e.summary}`) && !/\bended\b/i.test(e.title))
      .map((e) => {
        const title = e.title.replace(new RegExp(`,\\s*(city of\\s+)?${city.name}.*$`, 'i'), '').trim();
        const severity = /warning/i.test(title) ? 'warning' : /watch/i.test(title) ? 'watch' : 'advisory';
        return {
          id: hash(e.guid + title),
          title,
          summary: truncate(e.summary, 320),
          severity,
          url: e.url || city.ecccAlertPage,
          updated: e.published,
        };
      });
  }
  await writeData('alerts.json', {
    generatedAt: iso(),
    source: CONFIG.weather.alerts.attribution,
    cities,
  });
}

/* ====================================================================== */
/* Transit and traffic                                                     */
/* ====================================================================== */

const EFFECT_LABELS = {
  NO_SERVICE: 'No service', REDUCED_SERVICE: 'Reduced service', SIGNIFICANT_DELAYS: 'Delays', DETOUR: 'Detour',
  ADDITIONAL_SERVICE: 'Extra service', MODIFIED_SERVICE: 'Service change', STOP_MOVED: 'Stop moved',
  ACCESSIBILITY_ISSUE: 'Accessibility', OTHER_EFFECT: 'Notice', UNKNOWN_EFFECT: 'Notice', NO_EFFECT: 'Notice',
};
const EFFECT_RANK = { NO_SERVICE: 0, SIGNIFICANT_DELAYS: 1, REDUCED_SERVICE: 2, DETOUR: 3, MODIFIED_SERVICE: 4 };

/** The TTC feed usually leaves "effect" unset, so infer it from the wording. */
function inferEffect(text, effect) {
  if (effect && !/UNKNOWN|OTHER|NO_EFFECT/.test(effect)) return effect;
  if (/no (subway |train |streetcar |bus )?service|not stopping|suspended|closed/i.test(text)) return 'NO_SERVICE';
  if (/delay|slower than normal|holding/i.test(text)) return 'SIGNIFICANT_DELAYS';
  if (/reduced|less frequent/i.test(text)) return 'REDUCED_SERVICE';
  if (/detour|divert|turning back|bypass/i.test(text)) return 'DETOUR';
  if (/elevator|escalator|accessib/i.test(text)) return 'ACCESSIBILITY_ISSUE';
  if (/shuttle|replac|changes?/i.test(text)) return 'MODIFIED_SERVICE';
  return 'OTHER_EFFECT';
}

async function collectTtc() {
  const feed = decodeAlerts(await get(CONFIG.transit.ttc.url, { as: 'bytes' }));
  const nowSec = NOW / 1000;
  const seen = new Set();
  return feed.alerts
    .filter((a) => a.header || a.description)
    .filter((a) => !a.periods.length || a.periods.some((p) => (!p.start || p.start <= nowSec + 900) && (!p.end || p.end >= nowSec)))
    .filter((a) => { const k = `${a.header}|${a.routes.join(',')}`; if (seen.has(k)) return false; seen.add(k); return true; })
    .map((a) => {
      // header_text is often a clipped copy of description_text — prefer the full sentence.
      const header = toPlainText(a.header); const body = toPlainText(a.description);
      const clipped = body && body.toLowerCase().startsWith(header.toLowerCase().replace(/(…|...)$/, ''));
      const title = clipped || !header ? body : header;
      return { ...a, title, body: clipped || !header ? '' : body, effect: inferEffect(`${header} ${body}`, a.effect) };
    })
    .sort((a, b) => (EFFECT_RANK[a.effect] ?? 9) - (EFFECT_RANK[b.effect] ?? 9))
    .slice(0, 30)
    .map((a) => ({
      id: `ttc-${hash(a.id + a.header)}`,
      agency: 'ttc',
      title: truncate(a.title, 220),
      description: truncate(a.body, 280),
      effect: a.effect,
      label: EFFECT_LABELS[a.effect] || 'Notice',
      major: (EFFECT_RANK[a.effect] ?? 9) <= 1,
      routes: a.routes.slice(0, 6),
      start: a.periods[0]?.start ? iso(a.periods[0].start * 1000) : null,
      end: a.periods[0]?.end ? iso(a.periods[0].end * 1000) : null,
      url: safeUrl(a.url) || CONFIG.transit.ttc.homepage,
    }));
}

async function collectGo() {
  const key = process.env.METROLINX_API_KEY;
  if (!key) { const e = new Error('No API key configured'); e.notConfigured = true; throw e; }
  const json = await get(`${CONFIG.transit.go.url}?key=${encodeURIComponent(key)}`, { as: 'json', headers: { Accept: 'application/json' } });
  const messages = json?.Messages?.Message ?? json?.Messages ?? [];
  // Metrolinx lists months-old elevator and stop notices first, so rank by what
  // affects a trip most, newest first, and fold the per-line copies of one notice.
  const tier = (m) => {
    const kind = String(m.SubCategory || m.Category || '');
    if (/elevator|escalator/i.test(kind)) return 3;
    if (/stop location|stop relocation/i.test(kind)) return 2;
    if (/delay|cancel|suspend|disruption|no service/i.test(kind)) return 0;
    return 1;
  };
  const merged = new Map();
  for (const m of (Array.isArray(messages) ? messages : [messages])) {
    if (!m || !(m.SubjectEnglish || m.BodyEnglish)) continue;
    if (m.Status && /^(del|exp)/i.test(m.Status)) continue;
    const lines = (m.Lines?.Line ?? m.Lines ?? []);
    const routes = (Array.isArray(lines) ? lines : [lines]).map((l) => l?.Code).filter(Boolean);
    const posted = Date.parse(m.PostedDateTime);
    const level = tier(m);
    // One notice is posted once per line with line-specific wording; elevator notices stay per station.
    const day = Number.isFinite(posted) ? new Date(posted).toISOString().slice(0, 10) : '';
    const key = level === 3 || !m.SubjectEnglish ? `${m.SubjectEnglish || ''}|${m.BodyEnglish || ''}` : `${m.SubjectEnglish.trim().toLowerCase()}|${day}`;
    const seen = merged.get(key);
    if (seen) {
      for (const r of routes) if (!seen.routes.includes(r)) seen.routes.push(r);
      seen.tier = Math.max(seen.tier, level);
      continue;
    }
    merged.set(key, { m, routes, tier: level, posted: Number.isFinite(posted) ? posted : 0 });
  }
  return [...merged.values()]
    .sort((x, y) => x.tier - y.tier || y.posted - x.posted)
    .slice(0, 30)
    .map(({ m, routes, posted }) => ({
      id: `go-${hash(String(m.Code ?? m.SubjectEnglish))}`,
      agency: 'go',
      title: truncate(toPlainText(m.SubjectEnglish || m.BodyEnglish), 200),
      description: m.SubjectEnglish ? truncate(toPlainText(m.BodyEnglish || ''), 280) : '',
      label: toPlainText(m.SubCategory || m.Category || 'Service alert'),
      major: /cancel|suspend|no service|major/i.test(`${m.SubjectEnglish} ${m.SubCategory}`),
      routes: routes.slice(0, 6),
      start: posted ? iso(posted) : null,
      end: null,
      url: CONFIG.transit.go.homepage,
    }));
}

async function collectRoads() {
  const cfg = CONFIG.transit.roads;
  const json = await get(cfg.url, { as: 'json', timeout: 45000 });
  const closures = Array.isArray(json?.Closure) ? json.Closure : [];
  const highlight = (r) => cfg.highlight.some((h) => `${r.road} ${r.name}`.toLowerCase().includes(h));
  const DIRECTIONS = { N: 'northbound', S: 'southbound', E: 'eastbound', W: 'westbound' };
  /** "F G Gardiner Xy E" -> "Gardiner Expressway eastbound"; tidy the City's abbreviations. */
  const titleCase = (s) => String(s || '').replace(/\s+/g, ' ').trim()
    .replace(/\bF G Gardiner Xy\b/gi, 'Gardiner Expressway')
    .replace(/\bDvp\b/gi, 'DVP')
    .replace(/\bXy\b/gi, 'Expressway')
    .replace(/\bC ([NP]) R\b/g, 'C$1 rail corridor')
    .replace(/^(Gardiner Expressway|Don Valley Parkway|Highway \d+|Lake Shore Blvd|Allen Rd) ([NSEW])$/i, (m, road, d) => `${road} ${DIRECTIONS[d.toUpperCase()]}`);
  const span = (from, to, at) => {
    const a = titleCase(from); const b = titleCase(to);
    if (a && b) return a.toLowerCase() === b.toLowerCase() ? `at ${a}` : `${a} to ${b}`;
    return at ? `at ${titleCase(at)}` : '';
  };

  const active = closures.filter((r) => {
    const start = Number(r.startTime); const end = Number(r.endTime);
    return !Number(r.expired) && start <= NOW && (!end || end >= NOW);
  });

  const scored = active.map((r) => {
    const expressway = /expressway/i.test(r.roadClass || '') || highlight(r);
    const majorArterial = /major arterial/i.test(r.roadClass || '');
    const closed = r.type === 'ROAD_CLOSED';
    const impactNow = r.currImpact === 'High';
    let score = 0;
    if (expressway) score += 50;
    if (highlight(r)) score += 20;
    if (closed) score += 25;
    if (impactNow) score += 20;
    if (majorArterial) score += 10;
    if (r.maxImpact === 'High') score += 5;
    // Only expressways, and major arterials that are closed or badly affected, qualify.
    const qualifies = (expressway && (closed || impactNow || r.maxImpact === 'High')) || (majorArterial && (closed || impactNow));
    return { r, score, qualifies, expressway, closed };
  }).filter((x) => x.qualifies).sort((a, b) => b.score - a.score || Number(b.r.lastUpdated) - Number(a.r.lastUpdated));

  // One entry per road keeps a long work zone from filling the panel.
  const perRoad = new Map();
  const items = [];
  for (const { r, expressway, closed } of scored) {
    const roadKey = titleCase(r.road).toLowerCase();
    const n = perRoad.get(roadKey) || 0;
    if (n >= (expressway ? 2 : 1)) continue;
    perRoad.set(roadKey, n + 1);
    const between = span(r.fromRoad, r.toRoad, r.atRoad);
    items.push({
      id: `road-${hash(String(r.id))}`,
      agency: 'roads',
      title: `${titleCase(r.road)}${between ? ` — ${between}` : ''}`,
      description: truncate(toPlainText(String(r.description || '').replace(/^Toronto-TMC:\s*/i, '')), 240),
      label: closed ? 'Road closed' : 'Lane restrictions',
      major: closed && expressway,
      expressway,
      routes: [],
      start: iso(Number(r.startTime)),
      end: Number(r.endTime) ? iso(Number(r.endTime)) : null,
      url: cfg.homepage,
    });
    if (items.length >= cfg.maxItems) break;
  }
  return items;
}

async function collectTransit() {
  const previous = await readPrevious('transit.json');
  const jobs = { ttc: collectTtc, go: collectGo, roads: collectRoads };
  const out = { generatedAt: iso(), sources: {}, ttc: [], go: [], roads: [] };

  await Promise.all(Object.entries(jobs).map(async ([id, job]) => {
    const meta = CONFIG.transit[id];
    const source = { name: meta.name, homepage: meta.homepage, licence: meta.licence, ok: false, configured: true, fetchedAt: null, error: null };
    try {
      out[id] = await job();
      source.ok = true;
      source.fetchedAt = iso();
    } catch (error) {
      source.error = scrub(error.message);
      source.configured = !error.notConfigured;
      if (source.configured) {
        out[id] = previous?.[id] || [];
        source.fetchedAt = previous?.sources?.[id]?.fetchedAt ?? null;
      }
      log(`transit: ${id} unavailable (${source.error})`);
    }
    out.sources[id] = source;
  }));

  await writeData('transit.json', out);
}

/* ====================================================================== */
/* Markets                                                                 */
/* ====================================================================== */

const PROVIDERS = {
  boc: { name: 'Bank of Canada', url: 'https://www.bankofcanada.ca/rates/exchange/daily-exchange-rates/' },
  coingecko: { name: 'CoinGecko', url: 'https://www.coingecko.com' },
  twelvedata: { name: 'Twelve Data', url: 'https://twelvedata.com' },
};

async function quoteBoc(instrument) {
  const json = await get(`https://www.bankofcanada.ca/valet/observations/${instrument.symbol}/json?recent=2`, { as: 'json' });
  const [latest, prior] = json.observations || [];
  const price = Number(latest?.[instrument.symbol]?.v);
  const before = Number(prior?.[instrument.symbol]?.v);
  if (!Number.isFinite(price)) throw new Error('No observation returned');
  return {
    price,
    changePct: Number.isFinite(before) && before ? ((price - before) / before) * 100 : null,
    asOf: `${latest.d}T16:30:00-05:00`,
    asOfLabel: latest.d,
    note: 'Daily average rate',
  };
}

async function quoteCoinGecko(instrument) {
  const cur = instrument.currency || 'usd';
  const json = await get(`https://api.coingecko.com/api/v3/simple/price?ids=${instrument.symbol}&vs_currencies=${cur}&include_24hr_change=true&include_last_updated_at=true`, { as: 'json' });
  const row = json?.[instrument.symbol];
  if (!Number.isFinite(row?.[cur])) throw new Error('No price returned');
  return {
    price: row[cur],
    changePct: Number.isFinite(row[`${cur}_24h_change`]) ? row[`${cur}_24h_change`] : null,
    asOf: row.last_updated_at ? iso(row.last_updated_at * 1000) : iso(),
    note: '24-hour change',
  };
}

async function quoteTwelveData(instrument) {
  const key = process.env.TWELVEDATA_API_KEY;
  if (!key) { const e = new Error('No data source configured'); e.notConfigured = true; throw e; }
  const json = await get(`https://api.twelvedata.com/quote?symbol=${encodeURIComponent(instrument.symbol)}&apikey=${encodeURIComponent(key)}`, { as: 'json' });
  if (json?.status === 'error' || json?.code) throw new Error(json.message || `Provider error ${json.code}`);
  const price = Number(json.close);
  if (!Number.isFinite(price)) throw new Error('No price returned');
  const pct = Number(json.percent_change);
  return {
    price,
    changePct: Number.isFinite(pct) ? pct : null,
    asOf: json.timestamp ? iso(json.timestamp * 1000) : iso(),
    marketOpen: typeof json.is_market_open === 'boolean' ? json.is_market_open : null,
    note: 'Delayed quote',
  };
}

const QUOTERS = { boc: quoteBoc, coingecko: quoteCoinGecko, twelvedata: quoteTwelveData };

async function collectMarkets() {
  const cfg = CONFIG.markets;
  const previous = await readPrevious('markets.json');
  const prior = new Map((previous?.quotes || []).map((q) => [q.id, q]));
  const quotes = [];

  for (const instrument of cfg.instruments) {
    const provider = PROVIDERS[instrument.provider];
    const base = { id: instrument.id, source: provider?.name ?? null, sourceUrl: provider?.url ?? null, delayed: true };
    const old = prior.get(instrument.id);
    const oldUsable = old?.status === 'ok' && old.fetchedAt;

    // Respect the keyed provider's quota: reuse a recent quote instead of re-asking.
    if (instrument.provider === 'twelvedata' && process.env.TWELVEDATA_API_KEY && oldUsable
      && NOW - Date.parse(old.fetchedAt) < cfg.providerMinRefreshMinutes * 60_000) {
      quotes.push(old);
      continue;
    }

    try {
      const quoter = QUOTERS[instrument.provider];
      if (!quoter) throw Object.assign(new Error('No data source configured'), { notConfigured: true });
      const q = await quoter(instrument);
      quotes.push({ ...base, status: 'ok', ...q, fetchedAt: iso() });
      if (instrument.provider === 'twelvedata') await sleep(8000); // free tier: 8 requests / minute
    } catch (error) {
      const reason = scrub(error.message);
      log(`markets: ${instrument.id} unavailable (${reason})`);
      // A transient failure keeps the last real quote (its age stays visible);
      // otherwise the instrument is published as unavailable. Never a made-up price.
      if (oldUsable && !error.notConfigured) quotes.push({ ...old, lastError: reason });
      else quotes.push({ ...base, status: 'unavailable', reason: error.notConfigured ? 'No data source configured' : reason });
    }
  }

  await writeData('markets.json', { generatedAt: iso(), disclaimer: cfg.disclaimer, quotes });
}

/* ====================================================================== */
/* Lake water temperature (NOAA GLERL, Great Lakes surface analysis)       */
/* ====================================================================== */

async function collectLake() {
  const cfg = CONFIG.lake;
  const cities = {};
  for (const [id, city] of Object.entries(CONFIG.cities)) {
    if (!city.lake) continue;
    const { latitude, longitude, name } = city.lake;
    // ERDDAP grid query: the newest day, at the grid cell nearest the point.
    const query = `sst[(last)][(${latitude}):1:(${latitude})][(${longitude}):1:(${longitude})]`;
    const csv = await get(`${cfg.endpoint}?${encodeURIComponent(query)}`, { timeout: 45000 });
    // Rows: column names, units, then "time,latitude,longitude,sst".
    const row = csv.trim().split(/\r?\n/)[2]?.split(',') || [];
    const tempC = Number(row[3]);
    const asOf = Date.parse(row[0]);
    // A masked cell (ice, land) comes back as NaN: publish nothing rather than a guess.
    if (!row[3] || !Number.isFinite(tempC) || !Number.isFinite(asOf) || tempC < -2 || tempC > 35) {
      throw new Error(`lake: no usable value for ${id}`);
    }
    cities[id] = { name, tempC: Math.round(tempC * 10) / 10, asOf: iso(asOf) };
  }
  await writeData('lake.json', { generatedAt: iso(), source: cfg.attribution, cities });
}

/* ====================================================================== */

const TASKS = { news: collectNews, alerts: collectAlerts, transit: collectTransit, markets: collectMarkets, lake: collectLake };

const requested = process.argv.slice(2).filter((a) => TASKS[a]);
const names = requested.length ? requested : Object.keys(TASKS);
const outcomes = await Promise.allSettled(names.map((name) => TASKS[name]()));
let failures = 0;
outcomes.forEach((outcome, i) => {
  if (outcome.status === 'rejected') {
    failures += 1;
    console.error(`[collect] ${names[i]} FAILED — previous data/${names[i]}.json left in place:`, scrub(outcome.reason?.message || outcome.reason));
  }
});
log(`done: ${names.length - failures}/${names.length} tasks succeeded`);
// A partial failure must not block the deploy; only fail when nothing worked.
process.exit(failures === names.length ? 1 : 0);
