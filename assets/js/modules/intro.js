/**
 * Welcome video: a full-screen YouTube player shown once per browser session
 * when the page opens, then removed so the dashboard takes over.
 *
 *  - Uses the privacy-enhanced youtube-nocookie.com player. The frame is only
 *    created when the video will actually play, so nothing is requested from
 *    YouTube when the intro is disabled, already seen, or skipped by ?intro=0.
 *  - Browsers do not allow a page to start a video with sound, so it starts
 *    muted with a "Turn sound on" button.
 *  - Closes when the video ends, on Skip / Escape, or after a safety timeout.
 */
import { CONFIG } from '../../../config.js';
import { session } from '../core/options.js';

const ORIGIN = 'https://www.youtube-nocookie.com';
const SEEN_KEY = '6wire:intro-seen';
const cfg = CONFIG.intro || {};

function shouldPlay() {
  if (!cfg.enabled || !/^[\w-]{6,20}$/.test(cfg.youtubeId || '')) return false;
  if (session.intro === false) return false;
  if (session.intro === true) return true;                 // ?intro=1 always plays
  if (session.demo || !navigator.onLine) return false;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  try { if (sessionStorage.getItem(SEEN_KEY)) return false; } catch { /* storage blocked: play */ }
  return true;
}

export function startIntro() {
  const root = document.getElementById('intro');
  const state = { open: false };
  const api = { isOpen: () => state.open };
  if (!root || !shouldPlay()) return api;

  const holder = document.getElementById('intro-frame');
  const skipBtn = document.getElementById('intro-skip');
  const soundBtn = document.getElementById('intro-sound');
  const previousFocus = document.activeElement;
  let muted = true;
  let duration = 0;
  let handshake = null;
  let safety = null;

  const query = new URLSearchParams({
    autoplay: '1', mute: '1', playsinline: '1', rel: '0', enablejsapi: '1', origin: location.origin,
  });
  const frame = document.createElement('iframe');
  frame.src = `${ORIGIN}/embed/${cfg.youtubeId}?${query}`;
  frame.title = cfg.title || 'Welcome video';
  frame.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture';
  frame.referrerPolicy = 'strict-origin-when-cross-origin';
  frame.allowFullscreen = true;

  /** Talks to the player without loading any YouTube script into this page. */
  const send = (message) => frame.contentWindow?.postMessage(JSON.stringify({ id: 1, channel: 'widget', ...message }), ORIGIN);
  const command = (func, args = []) => send({ event: 'command', func, args });

  function close() {
    if (!state.open) return;
    state.open = false;
    clearInterval(handshake);
    clearTimeout(safety);
    removeEventListener('message', onMessage);
    document.removeEventListener('keydown', onKey, true);
    root.hidden = true;
    frame.remove();                                        // stops playback and all YouTube activity
    if (previousFocus instanceof HTMLElement && previousFocus !== document.body) previousFocus.focus();
  }

  function onMessage(event) {
    if (event.origin !== ORIGIN || event.source !== frame.contentWindow) return;
    let data;
    try { data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data; } catch { return; }
    if (!data || typeof data !== 'object') return;
    clearInterval(handshake);                              // the player is talking to us
    const playerState = data.event === 'onStateChange' ? data.info : data.info?.playerState;
    // The end is detected two ways, because the state event is not always sent:
    // the "ended" state, or the playhead reaching the reported duration.
    if (data.info?.duration > 0) duration = data.info.duration;
    const atEnd = duration > 0 && data.info?.currentTime >= duration - 0.6;
    if (playerState === 0 || atEnd) { close(); return; }   // 0 = ended
    if (typeof data.info?.muted === 'boolean') { muted = data.info.muted; syncSound(); }
  }

  function onKey(event) {
    if (event.key === 'Escape') { event.preventDefault(); close(); return; }
    // Keep keyboard focus inside the overlay while it is open.
    if (event.key === 'Tab' && !root.contains(document.activeElement)) { event.preventDefault(); skipBtn.focus(); }
  }

  function syncSound() {
    soundBtn.textContent = muted ? 'Turn sound on' : 'Mute';
    soundBtn.setAttribute('aria-pressed', String(!muted));
  }

  soundBtn.addEventListener('click', () => {
    muted = !muted;
    if (muted) command('mute');
    else { command('unMute'); command('setVolume', [100]); command('playVideo'); }
    syncSound();
  });
  skipBtn.addEventListener('click', close);
  addEventListener('message', onMessage);
  document.addEventListener('keydown', onKey, true);

  frame.addEventListener('load', () => {
    // Ask the player to report its state; repeat until it answers.
    const hello = () => { send({ event: 'listening' }); command('addEventListener', ['onStateChange']); };
    hello();
    handshake = setInterval(hello, 500);
  });

  state.open = true;
  holder.replaceChildren(frame);
  root.hidden = false;
  syncSound();
  skipBtn.focus();
  try { sessionStorage.setItem(SEEN_KEY, '1'); } catch { /* storage blocked */ }
  safety = setTimeout(close, Math.max(10, Number(cfg.maxSeconds) || 180) * 1000);

  return api;
}
