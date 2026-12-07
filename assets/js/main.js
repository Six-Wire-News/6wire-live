/**
 * 6Wire Live — entry point.
 * Wires up the page chrome and starts each module in isolation: if one throws
 * while starting, the rest of the dashboard still comes up.
 */
import { CONFIG } from '../../config.js';
import { ICONS } from './core/dom.js';
import { onOptionsChange, options, session } from './core/options.js';
import { startClock } from './modules/clock.js';
import { startAppAds } from './modules/app-ads.js';
import { startIntro } from './modules/intro.js';
import { startMarkets } from './modules/markets.js';
import { startMarketTape } from './modules/market-tape.js';
import { startNews } from './modules/news.js';
import { startOptionalModules } from './modules/registry.js';
import { startSettings } from './modules/settings.js';
import { startTicker } from './modules/ticker.js';
import { startTransit } from './modules/transit.js';
import { startWeather, startWeatherAlerts } from './modules/weather.js';

const html = document.documentElement;

function guard(name, fn) {
  try {
    return fn();
  } catch (error) {
    console.error(`[6Wire] ${name} failed to start`, error);
    return null;
  }
}

/* ------------------------------ page state ------------------------------ */

function applyOptions() {
  html.dataset.theme = options.theme;
  html.dataset.ticker = options.ticker ? 'on' : 'off';
  html.dataset.markets = options.markets ? 'on' : 'off';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#111111');
}
html.dataset.kiosk = session.kiosk ? 'on' : 'off';
html.dataset.demo = session.demo ? 'on' : 'off';
applyOptions();
onOptionsChange(applyOptions);

if (session.demo) {
  document.getElementById('demo-flag').hidden = false;
  document.title = `[DEMO] ${document.title}`;
}

/* ------------------------------ full screen ----------------------------- */

const fsButton = document.getElementById('btn-fullscreen');
const canFullscreen = Boolean(html.requestFullscreen && document.fullscreenEnabled);
function syncFullscreenButton() {
  const active = Boolean(document.fullscreenElement);
  fsButton.innerHTML = active ? ICONS.exitFullscreen : ICONS.fullscreen;
  fsButton.setAttribute('aria-label', active ? 'Exit full screen' : 'Enter full screen');
}
function toggleFullscreen() {
  if (!canFullscreen) return;
  (document.fullscreenElement ? document.exitFullscreen() : html.requestFullscreen({ navigationUI: 'hide' })).catch(() => {});
}
if (canFullscreen) {
  fsButton.addEventListener('click', toggleFullscreen);
  document.addEventListener('fullscreenchange', syncFullscreenButton);
  syncFullscreenButton();
} else {
  fsButton.hidden = true;
}

/* -------------------------------- modules ------------------------------- */

guard('clock', startClock);
const settings = guard('settings', startSettings);
const ticker = guard('ticker', startTicker);
const news = guard('news', startNews);
guard('weather', startWeather);
guard('weather alerts', startWeatherAlerts);
guard('markets', startMarkets);
guard('market tape', startMarketTape);
guard('transit', startTransit);
guard('intro', startIntro);
guard('app ads', startAppAds);
startOptionalModules().catch((error) => console.error('[6Wire] optional modules', error));

/* ------------------------------- keyboard ------------------------------- */

document.addEventListener('keydown', (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (settings?.isOpen()) return;
  const target = event.target;
  if (target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
  const onButton = target instanceof HTMLElement && /^(BUTTON|A)$/.test(target.tagName);
  switch (event.key) {
    case 'f': case 'F': toggleFullscreen(); break;
    case 's': case 'S': if (!session.kiosk) settings?.open(); break;
    case 't': case 'T': ticker?.togglePause(); break;
    case 'ArrowRight': news?.next(); break;
    case 'ArrowLeft': news?.prev(); break;
    case ' ': if (onButton) return; news?.togglePause(); break;   // space on a focused control keeps its normal job
    default: return;
  }
  event.preventDefault();
});

/* --------------------------------- kiosk -------------------------------- */

if (session.kiosk) {
  // Hide the cursor after a few idle seconds.
  let idleTimer = null;
  const wake = () => {
    html.dataset.idle = 'false';
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => { html.dataset.idle = 'true'; }, 3000);
  };
  addEventListener('mousemove', wake, { passive: true });
  wake();

  // Ask the device not to sleep (supported in Chromium, Safari and Firefox).
  const keepAwake = () => navigator.wakeLock?.request('screen').catch(() => {});
  keepAwake();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') keepAwake(); });

  // Unattended screens reload periodically to pick up new releases — but only
  // after confirming the site is reachable, so a network blip never leaves an
  // error page on the wall.
  const hours = CONFIG.display.kioskReloadHours;
  if (hours > 0) {
    setInterval(async () => {
      try {
        const response = await fetch(`index.html?reload=${Date.now()}`, { cache: 'no-store', signal: AbortSignal.timeout(10000) });
        if (response.ok) location.reload();
      } catch { /* stay on the current page and try again next time */ }
    }, hours * 3600_000);
  }
}

/* ---------------------------- offline support --------------------------- */

const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
if ('serviceWorker' in navigator && !isLocal && !session.demo) {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch((error) => console.warn('[6Wire] offline support unavailable', error)));
}
