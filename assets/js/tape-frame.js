/**
 * Runs inside tape.html: builds the TradingView ticker tape from config.js.
 * If the widget script cannot load, it tells the dashboard so the strip can be
 * removed instead of sitting empty.
 */
import { CONFIG } from '../../config.js';

const cfg = CONFIG.markets?.tape || {};
const theme = new URLSearchParams(location.search).get('theme') === 'light' ? 'light' : 'dark';
document.documentElement.dataset.theme = theme;

const fail = () => parent.postMessage({ type: '6wire:tape-failed' }, location.origin);

if (cfg.enabled && cfg.script && cfg.symbols?.length) {
  const tape = document.createElement('tv-ticker-tape');
  tape.setAttribute('symbols', cfg.symbols.join(','));
  tape.setAttribute('theme', theme);
  tape.setAttribute('hide-chart', '');
  tape.setAttribute('show-hover', '');
  tape.setAttribute('transparent', '');
  document.body.append(tape);

  const script = document.createElement('script');
  script.type = 'module';
  script.src = cfg.script;
  script.addEventListener('error', fail);
  document.head.append(script);
} else {
  fail();
}
