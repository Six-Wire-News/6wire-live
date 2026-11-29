/**
 * Market ticker tape under the header: a TradingView embed.
 *
 * This is third-party code, so it is kept out of the dashboard page: it runs
 * in tape.html, a small same-site frame with its own looser security policy,
 * and this page keeps its strict one. The frame is added only when markets are
 * switched on, the browser is online and the page is not in demo mode, so
 * nothing is requested from TradingView otherwise. If the widget cannot load,
 * the strip is removed and the rest of the dashboard is unaffected.
 */
import { CONFIG } from '../../../config.js';
import { onOptionsChange, options, session } from '../core/options.js';

const cfg = CONFIG.markets.tape || {};

export function startMarketTape() {
  const slot = document.getElementById('tape');
  if (!slot || !cfg.enabled || !cfg.script || !cfg.symbols?.length || session.demo) return;
  let frame = null;
  let failed = false;
  const theme = () => (options.theme === 'light' ? 'light' : 'dark');
  const src = () => `tape.html?theme=${theme()}`;

  function apply() {
    const show = options.markets && navigator.onLine && !failed;
    if (show && !frame) {
      frame = document.createElement('iframe');
      frame.title = 'Market ticker (TradingView)';
      frame.loading = 'eager';
      frame.dataset.theme = theme();
      frame.src = src();
      slot.replaceChildren(frame);
    } else if (!show && frame) {
      frame.remove();                 // stops all TradingView activity
      frame = null;
    } else if (frame && frame.dataset.theme !== theme()) {
      frame.dataset.theme = theme();
      frame.src = src();
    }
    slot.hidden = !frame;
  }

  addEventListener('message', (event) => {
    if (event.origin !== location.origin || event.source !== frame?.contentWindow) return;
    if (event.data?.type === '6wire:tape-failed') { failed = true; apply(); }
  });
  onOptionsChange(apply);
  addEventListener('online', apply);
  addEventListener('offline', apply);
  apply();
}
