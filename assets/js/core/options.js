/**
 * Runtime options = config defaults  <  saved settings (localStorage)  <  URL parameters.
 *
 * URL parameters:
 *   ?kiosk=1        unattended display: hides controls and the cursor
 *   ?theme=dark     or light
 *   ?city=Toronto   a key from CONFIG.cities
 *   ?ticker=0       hide the headline ticker
 *   ?markets=0      hide the market ticker tape and figures
 *   ?demo=1         clearly-labelled sample data (no network data requests)
 *   ?rotate=20      seconds per story
 *   ?clock=24       24-hour clock (or 12)
 *   ?intro=0        skip the welcome video (?intro=1 forces it to play)
 */
import { CONFIG } from '../../../config.js';

const STORAGE_KEY = '6wire:settings:v1';
const params = new URLSearchParams(location.search);
const listeners = new Set();

const flag = (name) => {
  if (!params.has(name)) return undefined;
  return !['0', 'false', 'off', 'no'].includes(params.get(name).toLowerCase());
};
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

export const DEFAULTS = Object.freeze({
  theme: CONFIG.display.theme,
  clock24h: CONFIG.display.clock24h,
  rotateSeconds: CONFIG.news.rotateSeconds,
  ticker: CONFIG.ticker.enabled,
  markets: true,
  categories: CONFIG.news.categories.map((c) => c.id),
});

function readSaved() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return saved && typeof saved === 'object' ? saved : {};
  } catch {
    return {};
  }
}

function sanitise(o) {
  const known = DEFAULTS.categories;
  const categories = Array.isArray(o.categories) ? o.categories.filter((c) => known.includes(c)) : known;
  return {
    theme: o.theme === 'light' ? 'light' : 'dark',
    clock24h: Boolean(o.clock24h),
    rotateSeconds: clamp(Math.round(Number(o.rotateSeconds)) || DEFAULTS.rotateSeconds, 5, 120),
    ticker: Boolean(o.ticker),
    markets: Boolean(o.markets),
    categories: categories.length ? categories : known,
  };
}

/** Options pinned by the page address; they win over saved settings. */
function urlOverrides() {
  const o = {};
  const theme = params.get('theme')?.toLowerCase();
  if (theme === 'dark' || theme === 'light') o.theme = theme;
  if (flag('ticker') !== undefined) o.ticker = flag('ticker');
  if (flag('markets') !== undefined) o.markets = flag('markets');
  if (params.has('rotate') && Number(params.get('rotate')) > 0) o.rotateSeconds = Number(params.get('rotate'));
  if (params.has('clock')) o.clock24h = params.get('clock') === '24';
  return o;
}

const cityKey = (params.get('city') || CONFIG.defaultCity).toLowerCase();

/** Things that are fixed for the life of the page. */
export const session = Object.freeze({
  kiosk: flag('kiosk') === true,
  demo: flag('demo') === true,
  intro: flag('intro'),   // undefined = default behaviour
  // True inside the 6Wire Live Android app, which adds this marker to its browser name.
  app: navigator.userAgent.includes('6WireLiveApp/') || flag('app') === true,
  cityId: CONFIG.cities[cityKey] ? cityKey : CONFIG.defaultCity,
  city: CONFIG.cities[cityKey] || CONFIG.cities[CONFIG.defaultCity],
  overridden: Object.keys(urlOverrides()),
});

let saved = readSaved();
export let options = sanitise({ ...DEFAULTS, ...saved, ...urlOverrides() });

export function setOptions(patch) {
  saved = { ...saved, ...patch };
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(saved)); } catch { /* private mode: keep in memory */ }
  // A choice made in Settings applies immediately, even over a URL override.
  options = sanitise({ ...DEFAULTS, ...saved, ...urlOverrides(), ...patch });
  listeners.forEach((fn) => { try { fn(options); } catch (e) { console.error(e); } });
}

export function resetOptions() {
  saved = {};
  try { localStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
  options = sanitise({ ...DEFAULTS, ...urlOverrides() });
  listeners.forEach((fn) => { try { fn(options); } catch (e) { console.error(e); } });
}

export function onOptionsChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
