/**
 * Welcome video: a YouTube player shown once per browser session when the page
 * opens. It covers only the story area, so the clock, weather, markets, transit
 * and ticker stay visible, and it is removed when it ends so stories take over.
 *
 *  - Uses the privacy-enhanced youtube-nocookie.com player. The frame is only
 *    created when the video will actually play, so nothing is requested from
 *    YouTube when the intro is disabled, already seen, or skipped by ?intro=0.
 *  - Browsers do not allow a page to start a video with sound, so it starts
 *    muted with a "Turn sound on" button.
 *  - Closes when the video ends, on Skip / Escape, or after a safety timeout.
 *  - The "Play video" button beside the story controls plays it again any time.
 */
import { CONFIG } from '../../../config.js';
import { ICONS } from '../core/dom.js';
import { session } from '../core/options.js';

const ORIGIN = 'https://www.youtube-nocookie.com';
const SEEN_KEY = '6wire:intro-seen';
const cfg = CONFIG.intro || {};

// A playlist, when set, takes the place of the single video.
const playlistId = /^[\w-]{12,64}$/.test(cfg.playlistId || '') ? cfg.playlistId : '';
const videoId = /^[\w-]{6,20}$/.test(cfg.youtubeId || '') ? cfg.youtubeId : '';

/** Whether there is a video to show at all (also decides if the Play video button appears). */
const available = () => Boolean(cfg.enabled && (playlistId || videoId) && !session.demo);

/** Whether it should start by itself when the page opens. */
function shouldPlay() {
  if (!cfg.enabled || (!playlistId && !videoId)) return false;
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
  if (!root || !available()) return api;

  const holder = document.getElementById('intro-frame');
  const skipBtn = document.getElementById('intro-skip');
  const soundBtn = document.getElementById('intro-sound');
  const playBtn = document.getElementById('news-video');

  /** Opens the player. Runs by itself once per visit, and again from the Play video button. */
  function play() {
  if (state.open || !navigator.onLine) return;
  const listeners = new AbortController();
  let muted = true;
  let duration = 0;
  let handshake = null;
  let safety = null;
  let stall = null;
  let starter = null;
  // Playlist progress: which video is playing, how many have finished, and
  // whether the end of the current one has already been counted.
  let list = [];
  let index = -1;
  let played = 0;
  let endedIndex = null;
  const limit = Math.max(0, Math.floor(Number(cfg.playlistMaxVideos) || 0));   // 0 = whole playlist
  const maxMs = Math.max(10, Number(cfg.maxSeconds) || 180) * 1000;

  const query = new URLSearchParams({
    autoplay: '1', mute: '1', playsinline: '1', rel: '0', enablejsapi: '1', origin: location.origin,
  });
  if (playlistId) query.set('list', playlistId);
  const frame = document.createElement('iframe');
  frame.src = `${ORIGIN}/embed/${playlistId ? 'videoseries' : videoId}?${query}`;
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
    clearTimeout(stall);
    clearInterval(starter);
    listeners.abort();
    root.hidden = true;
    root.parentElement?.classList.remove('is-video');
    if (playBtn) playBtn.disabled = false;
    const hadFocus = root.contains(document.activeElement);
    frame.remove();                                        // stops playback and all YouTube activity
    if (hadFocus) document.getElementById('news')?.focus();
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
    if (data.info?.currentTime > 1.5) clearInterval(starter);   // really under way
    if (Array.isArray(data.info?.playlist)) list = data.info.playlist;
    if (Number.isInteger(data.info?.playlistIndex)) index = data.info.playlistIndex;

    if (playlistId && endedIndex !== null) {
      // Between videos: carry on once the next one is under way.
      const moved = index !== endedIndex || (data.info?.currentTime < 3 && playerState === 1);
      if (!moved) return;
      endedIndex = null;
      clearTimeout(stall);
      armSafety();
    }
    if (playerState === 0 || atEnd) {                      // 0 = ended
      if (!playlistId) { close(); return; }
      played += 1;
      const last = list.length > 0 && index >= list.length - 1;
      if (last || (limit > 0 && played >= limit)) { close(); return; }
      endedIndex = index;
      duration = 0;
      stall = setTimeout(close, 10_000);                   // the next video never started
      nudgePlay();
      return;
    }
    if (typeof data.info?.muted === 'boolean') { muted = data.info.muted; syncSound(); }
  }

  /**
   * The autoplay setting alone is not always honoured (playlists and phones in
   * particular), so ask the player to start until the video is really under
   * way, for about ten seconds at most. It stops there, so a viewer who pauses
   * the video afterwards is left alone.
   */
  function nudgePlay() {
    clearInterval(starter);
    let tries = 0;
    starter = setInterval(() => {
      tries += 1;
      if (!state.open || tries > 16) { clearInterval(starter); return; }
      command('playVideo');
    }, 600);
  }

  /** Safety net, restarted for each video: close even if the end is never reported. */
  function armSafety() {
    clearTimeout(safety);
    safety = setTimeout(close, maxMs);
  }

  function onKey(event) {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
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
  }, { signal: listeners.signal });
  skipBtn.addEventListener('click', close, { signal: listeners.signal });
  addEventListener('message', onMessage, { signal: listeners.signal });
  document.addEventListener('keydown', onKey, { capture: true, signal: listeners.signal });

  frame.addEventListener('load', () => {
    // Ask the player to report its state; repeat until it answers.
    const hello = () => { send({ event: 'listening' }); command('addEventListener', ['onStateChange']); };
    hello();
    handshake = setInterval(hello, 500);
    nudgePlay();
  });

  state.open = true;
  if (playBtn) playBtn.disabled = true;
  holder.replaceChildren(frame);
  root.hidden = false;
  root.parentElement?.classList.add('is-video');   // lets phones size the card to the video
  syncSound();
  try { sessionStorage.setItem(SEEN_KEY, '1'); } catch { /* storage blocked */ }
  armSafety();
  }

  if (playBtn) {
    playBtn.innerHTML = ICONS.video;
    playBtn.hidden = false;
    playBtn.addEventListener('click', play);
  }
  if (shouldPlay()) play();

  return api;
}
