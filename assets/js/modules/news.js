/**
 * Rotating top-stories presentation. Reads data/news.json (built by the collector).
 * Only stories from CONFIG.news.mainSources are rotated here; all sources go to the ticker.
 *
 * Sponsored videos (CONFIG.ads) take a turn in the rotation after every few
 * stories. They are our own files, start muted, are labelled "Sponsored", and
 * hand back to the next story when they end, fail to load, or are skipped.
 */
import { CONFIG } from '../../../config.js';
import { bus, createModule, loadData } from '../core/data.js';
import { h, hostOf, ICONS, safeHref } from '../core/dom.js';
import { onOptionsChange, options, session } from '../core/options.js';
import { relativeTime } from '../core/time.js';
import { qrSvg } from '../lib/qr.js';

const cfg = CONFIG.news;
const mainSources = new Set(cfg.mainSources || []);
const labels = Object.fromEntries(cfg.categories.map((c) => [c.id, c.label]));
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const adsCfg = CONFIG.ads || {};
const DAY_MS = 86_400_000;

/** Ads that are valid and inside their run dates today. */
function liveAds() {
  const now = Date.now();
  return (adsCfg.items || []).filter((ad) => ad
    && /^assets\/ads\/[\w.-]+\.mp4$/.test(ad.src || '')
    && (!ad.starts || !(Date.parse(ad.starts) > now))
    && (!ad.ends || !(Date.parse(ad.ends) + DAY_MS < now)));
}

export function startNews() {
  const root = document.getElementById('news');
  const stage = document.getElementById('news-stage');
  const progress = document.getElementById('news-progress');
  const nextEl = document.getElementById('news-next');
  const prevBtn = document.getElementById('news-prev');
  const nextBtn = document.getElementById('news-next-btn');
  const toggleBtn = document.getElementById('news-toggle');
  prevBtn.innerHTML = ICONS.prev;
  nextBtn.innerHTML = ICONS.next;

  let all = [];        // everything in the feed file
  let items = [];      // after the category filter
  let index = -1;
  let current = null;  // <article> on screen
  let timer = null;
  let userPaused = false;
  let remaining = 0;   // ms left on the current story when paused
  let startedAt = 0;
  let ad = null;        // { video, fallback } while a sponsored video is on screen
  let sinceAd = 0;      // stories shown since the last one
  let adTurn = 0;

  const rotateMs = () => options.rotateSeconds * 1000;

  /* ----------------------------- rendering ----------------------------- */

  function buildStory(item, position) {
    const href = safeHref(item.url);
    const size = item.title.length <= 60 ? 's' : item.title.length <= 105 ? 'm' : 'l';
    const published = h('time', { datetime: item.published }, relativeTime(item.published));
    const article = h('article', { class: 'story', dataset: { size, category: item.category }, 'aria-label': item.title },
      h('div', { class: 'story__ghost', 'aria-hidden': 'true' }, labels[item.category] || ''),
      h('div', { class: 'story__text' },
        h('div', { class: 'story__kicker' },
          h('span', { class: 'chip' }, h('span', {}, labels[item.category] || 'News')),
          h('span', { class: 'story__count' }, `${position + 1} / ${items.length}`)),
        h('h3', { class: 'story__headline' }, item.title),
        item.summary && h('p', { class: 'story__summary' }, item.summary),
        h('div', { class: 'story__meta' },
          h('span', { class: 'story__source' }, item.source),
          published,
          href && h('a', { class: 'story__link', href, target: '_blank', rel: 'noopener noreferrer' }, 'Read the full story ↗'))));
    article._published = published;

    if (href && cfg.showQr) {
      const code = qrSvg(href, { label: `QR code linking to the full story at ${hostOf(href)}` });
      article.append(h('a', { class: 'story__qr', href, target: '_blank', rel: 'noopener noreferrer' },
        h('span', {}, 'Full story at', h('b', {}, hostOf(href))),
        code && h('span', { class: 'story__qr-code', html: code })));
    }

    // Images are present only for feeds that config.js marks as licensed.
    const src = safeHref(item.image);
    if (src?.startsWith('https://')) {
      const img = new Image();
      img.alt = '';
      img.decoding = 'async';
      img.referrerPolicy = 'no-referrer';
      img.onload = () => {
        if (img.naturalWidth < 300) return; // tracking pixels and tiny thumbnails are not pictures
        article.classList.add('story--image');
        article.prepend(h('div', { class: 'story__media' }, img, h('span', { class: 'story__credit' }, `Image: ${item.source}`)));
      };
      img.src = src;
    }
    return article;
  }

  /** Puts an <article> on the stage and fades the previous one out. */
  function present(article, instant) {
    const old = current;
    stage.append(article);
    current = article;
    // Force a style flush so the entry transition runs. (Deliberately not
    // requestAnimationFrame: that is suspended in background tabs, which would
    // leave the stage blank on a screen that was briefly hidden.)
    void article.offsetWidth;
    article.classList.add('is-in');
    if (old) {
      old.classList.remove('is-in');
      old.classList.add('is-out');
      old.setAttribute('aria-hidden', 'true');
      setTimeout(() => old.remove(), instant || reducedMotion.matches ? 0 : 650);
    }
    stage.querySelectorAll('.loader, .empty').forEach((el) => el.remove());
  }

  function show(newIndex, { instant = false } = {}) {
    if (!items.length) return;
    endAd();
    index = (newIndex + items.length) % items.length;
    present(buildStory(items[index], index), instant);
    sinceAd += 1;

    const upcoming = items[(index + 1) % items.length];
    nextEl.textContent = items.length > 1 ? `${labels[upcoming.category] || 'News'} — ${upcoming.title}` : '';
    restartTimer(rotateMs());
  }

  /* ------------------------------ sponsored ----------------------------- */

  const adDue = () => adsCfg.enabled && !session.demo && navigator.onLine && !reducedMotion.matches
    && sinceAd >= Math.max(1, Number(adsCfg.everyStories) || 5) && liveAds().length > 0;

  /** The automatic step: the next story, or a sponsored video when one is due. */
  function advance() {
    if (adDue()) showAd(); else show(index + 1);
  }

  function endAd() {
    if (!ad) return;
    clearTimeout(ad.fallback);
    ad.video.pause();
    ad = null;
  }

  function showAd() {
    const list = liveAds();
    const item = list[adTurn % list.length];
    adTurn += 1;
    sinceAd = 0;
    clearTimeout(timer);

    const href = safeHref(item.url);
    const name = String(item.advertiser || '').slice(0, 60);
    const video = document.createElement('video');
    video.className = 'ad__video';
    video.muted = true;                 // browsers only start unattended video muted
    video.setAttribute('muted', '');
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.preload = 'auto';
    video.disablePictureInPicture = true;
    video.setAttribute('aria-label', `Advertisement from ${name}`);
    video.src = item.src;

    const article = h('article', { class: 'story story--ad', 'aria-label': `${adsCfg.label || 'Sponsored'}: ${name}` },
      h('div', { class: 'ad__bar' },
        h('span', { class: 'chip chip--ad' }, h('span', {}, adsCfg.label || 'Sponsored')),
        h('span', { class: 'ad__by' }, name),
        href && h('a', { class: 'ad__link', href, target: '_blank', rel: 'noopener noreferrer sponsored' }, `${hostOf(href)} ↗`)),
      h('div', { class: 'ad__frame' }, video));

    const mine = { video, fallback: null };
    const done = () => { if (ad === mine) show(index + 1); };
    const ms = Math.min(60, Math.max(3, Number(item.seconds) || 15)) * 1000;
    mine.arm = (left) => { clearTimeout(mine.fallback); mine.fallback = setTimeout(done, left + 4000); };
    // A pause that lands while the video is still starting rejects play() with
    // an AbortError; that is not a failure, so only real refusals skip the ad.
    const skipUnlessPaused = (error) => { if (error?.name !== 'AbortError') done(); };
    mine.failed = skipUnlessPaused;
    video.addEventListener('ended', done);
    video.addEventListener('error', done);

    present(article, false);
    ad = mine;
    root.style.setProperty('--rotate', `${ms}ms`);
    progress.classList.remove('is-running');
    void progress.offsetWidth;
    progress.classList.add('is-running');
    if (isPaused()) return;             // applyPause starts it on resume
    mine.arm(ms);
    video.play().catch(skipUnlessPaused);
  }

  function showEmpty(title, detail) {
    clearTimeout(timer);
    current = null; index = -1;
    stage.replaceChildren(h('div', { class: 'empty' }, h('strong', {}, title), detail));
    nextEl.textContent = '';
    progress.classList.remove('is-running');
  }

  /* ------------------------------ rotation ----------------------------- */

  function restartTimer(ms) {
    if (ad) return;                     // a sponsored video runs on its own clock
    clearTimeout(timer);
    remaining = ms;
    startedAt = Date.now();
    root.style.setProperty('--rotate', `${rotateMs()}ms`);
    progress.classList.remove('is-running');
    if (ms === rotateMs()) { void progress.offsetWidth; } // restart the bar only for a new story
    progress.classList.add('is-running');
    if (isPaused() || items.length < 2) return;
    timer = setTimeout(advance, ms);
  }

  const isPaused = () => userPaused || document.hidden;

  function applyPause() {
    root.classList.toggle('is-paused', isPaused() || items.length < 2);
    toggleBtn.innerHTML = userPaused ? ICONS.play : ICONS.pause;
    toggleBtn.setAttribute('aria-pressed', String(userPaused));
    toggleBtn.setAttribute('aria-label', userPaused ? 'Resume story rotation' : 'Pause story rotation');
    if (ad) {
      const { video } = ad;
      if (isPaused()) { clearTimeout(ad.fallback); video.pause(); return; }
      const left = Number.isFinite(video.duration) ? (video.duration - video.currentTime) * 1000 : 15_000;
      const mine = ad;
      mine.arm(left);
      video.play().catch(mine.failed);
      return;
    }
    if (isPaused()) {
      clearTimeout(timer);
      remaining = Math.max(1500, remaining - (Date.now() - startedAt));
    } else if (items.length > 1) {
      startedAt = Date.now();
      clearTimeout(timer);
      timer = setTimeout(advance, remaining || rotateMs());
    }
  }

  prevBtn.addEventListener('click', () => show(index - 1));
  nextBtn.addEventListener('click', () => show(index + 1));
  toggleBtn.addEventListener('click', () => { userPaused = !userPaused; applyPause(); });
  document.addEventListener('visibilitychange', applyPause);

  /* -------------------------------- data ------------------------------- */

  function applyItems({ keepPosition = true } = {}) {
    const allowed = new Set(options.categories);
    const currentId = items[index]?.id;
    items = all.filter((i) => allowed.has(i.category));
    if (!items.length) {
      showEmpty(all.length ? 'No stories in the selected categories.' : 'No stories available right now.',
        all.length ? 'Choose more categories in Settings.' : 'New headlines will appear here as soon as they arrive.');
      return;
    }
    const at = keepPosition ? items.findIndex((i) => i.id === currentId) : -1;
    if (at >= 0 && current) {
      // Same story still on screen: keep it, just refresh position-dependent text.
      index = at;
      const upcoming = items[(index + 1) % items.length];
      nextEl.textContent = items.length > 1 ? `${labels[upcoming.category] || 'News'} — ${upcoming.title}` : '';
      const count = current.querySelector('.story__count');
      if (count) count.textContent = `${index + 1} / ${items.length}`;
      if (current._published) current._published.textContent = relativeTime(items[index].published);
    } else {
      show(0, { instant: !current });
    }
  }

  const module = createModule({
    id: 'news',
    root,
    label: 'News',
    intervalMs: cfg.refreshMinutes * 60_000,
    staleMs: cfg.staleMinutes * 60_000,
    load: () => loadData('news.json'),
    render(data) {
      const barred = session.app ? (cfg.appExcludeSources || []) : [];
      const everything = (data.items || []).filter((i) => i && i.title && i.id
        && !barred.some((prefix) => String(i.sourceId || '').startsWith(prefix)));
      bus.emit('news', everything);   // the ticker carries every source
      // The main screen shows only the configured sources, newest first. If they
      // have nothing (or in demo mode), fall back to everything rather than go blank.
      const main = everything.filter((i) => mainSources.has(i.sourceId))
        .sort((a, b) => String(b.published).localeCompare(String(a.published)));
      all = main.length ? main : everything;
      applyItems();
    },
    renderUnavailable(message) { if (!current) showEmpty('Top stories are unavailable.', message); },
  });

  onOptionsChange(() => { if (all.length) applyItems(); if (current) restartTimer(rotateMs()); });
  applyPause();
  module.start();

  return {
    next: () => show(index + 1),
    prev: () => show(index - 1),
    togglePause: () => toggleBtn.click(),
  };
}
