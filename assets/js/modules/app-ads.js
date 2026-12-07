/**
 * Inside the 6Wire Live Android app only: a Settings control that lets a viewer
 * watch one rewarded video to hide the app's banner ad for 24 hours.
 *
 * The app provides window.SixWireApp (a message channel limited to this site).
 * The page sends 'status' or 'watch'; the app answers with
 * { adFreeUntil, ready, result }. In a normal browser none of this exists and
 * the control stays hidden.
 */
import { session } from '../core/options.js';

export function startAppAds() {
  const bridge = window.SixWireApp;
  const box = document.getElementById('settings-appads');
  const status = document.getElementById('appads-status');
  const button = document.getElementById('appads-watch');
  if (!session.app || !bridge || typeof bridge.postMessage !== 'function' || !box) return;

  const OFFER = 'Watch one short video to hide the banner ad for 24 hours.';
  const NOTES = {
    unavailable: 'No video is available right now. Please try again in a minute.',
    dismissed: 'The video was closed before it finished, so the banner stays.',
  };
  const when = (ms) => new Date(ms).toLocaleString('en-CA', { weekday: 'long', hour: 'numeric', minute: '2-digit' });

  function render(state) {
    const until = Number(state?.adFreeUntil) || 0;
    const adFree = until > Date.now();
    button.hidden = adFree;
    button.disabled = false;
    // The time already ends in a full stop ("p.m."), so none is added.
    status.textContent = adFree ? `The banner is hidden until ${when(until)}` : (NOTES[state?.result] || OFFER);
  }

  bridge.onmessage = (event) => {
    try { render(JSON.parse(event.data)); } catch { render(null); }
  };
  button.addEventListener('click', () => {
    button.disabled = true;
    status.textContent = 'Loading the video…';
    bridge.postMessage('watch');
  });
  // Refresh whenever Settings is opened, in case the 24 hours have run out.
  document.getElementById('btn-settings')?.addEventListener('click', () => bridge.postMessage('status'));

  box.hidden = false;
  render(null);
  bridge.postMessage('status');
}
