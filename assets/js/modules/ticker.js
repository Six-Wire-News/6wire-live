/**
 * Bottom ticker: weather alerts first, then major transit disruptions, then the
 * newest headlines. It listens to the other modules through the bus, so it has
 * no network code of its own and keeps running on whatever data is available.
 *
 * Accessibility: a pause button (WCAG 2.2.2), pause on hover, and when the
 * visitor prefers reduced motion nothing scrolls — headlines swap in place.
 */
import { CONFIG } from '../../../config.js';
import { bus } from '../core/data.js';
import { h, ICONS } from '../core/dom.js';
import { onOptionsChange, options } from '../core/options.js';

const cfg = CONFIG.ticker;
const categoryLabels = Object.fromEntries(CONFIG.news.categories.map((c) => [c.id, c.label]));
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

export function startTicker() {
  const root = document.getElementById('ticker');
  const viewport = document.getElementById('ticker-viewport');
  const track = document.getElementById('ticker-track');
  const pauseBtn = document.getElementById('ticker-pause');

  const feeds = { alerts: [], transit: [], news: [] };
  let items = [];
  let signature = '';
  let pending = false;
  let paused = false;
  let staticTimer = null;
  let staticIndex = 0;
  let debounce = null;

  function collect() {
    const list = [];
    feeds.alerts.forEach((a) => list.push({ kind: 'alert', tag: 'Weather alert', text: a.title }));
    feeds.transit.slice(0, 6).forEach((t) => list.push({ kind: 'transit', tag: { ttc: 'TTC', go: 'GO Transit', roads: 'Roads' }[t.agency] || 'Transit', text: t.title }));
    [...feeds.news]
      .sort((a, b) => String(b.published).localeCompare(String(a.published)))
      .slice(0, cfg.maxHeadlines)
      .forEach((n) => list.push({ kind: 'news', tag: categoryLabels[n.category] || 'News', text: n.title, source: n.source }));
    if (!list.length) {
      list.push({ kind: 'brand', tag: '6Wire', text: CONFIG.site.tagline }, { kind: 'brand', tag: '6Wire', text: CONFIG.site.secondaryTagline });
    }
    return list;
  }

  const itemNode = (item) => h('span', { class: 'ticker__item', dataset: { kind: item.kind } },
    h('span', { class: 'ticker__tag' }, item.tag),
    h('span', {}, item.text),
    item.source && h('span', { class: 'ticker__src' }, item.source));

  function renderScrolling() {
    clearInterval(staticTimer);
    track.classList.remove('is-static', 'is-scrolling');
    const group = h('div', { class: 'ticker__group' }, items.map(itemNode));
    track.replaceChildren(group);
    // A short list is repeated until it is wider than the screen, so the loop never shows a gap.
    for (let guard = 0; group.offsetWidth < viewport.clientWidth && group.offsetWidth > 0 && guard < 12; guard += 1) {
      items.forEach((item) => { const node = itemNode(item); node.setAttribute('aria-hidden', 'true'); group.append(node); });
    }
    const clone = group.cloneNode(true);
    clone.setAttribute('aria-hidden', 'true');
    track.append(clone);
    // Speed is defined at 1080p and scales with the display, so 4K reads at the same pace.
    const scale = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16;
    const seconds = Math.max(10, group.offsetWidth / (cfg.pixelsPerSecond * scale));
    track.style.setProperty('--ticker-duration', `${seconds.toFixed(1)}s`);
    void track.offsetWidth;
    track.classList.add('is-scrolling');
  }

  function renderStatic() {
    clearInterval(staticTimer);
    track.classList.remove('is-scrolling');
    track.classList.add('is-static');
    const showOne = () => { track.replaceChildren(itemNode(items[staticIndex % items.length])); };
    staticIndex = 0;
    showOne();
    staticTimer = setInterval(() => { if (!paused) { staticIndex += 1; showOne(); } }, cfg.staticSeconds * 1000);
  }

  function render() {
    pending = false;
    if (!options.ticker || !items.length) return;
    if (reducedMotion.matches) renderStatic(); else renderScrolling();
  }

  function update({ force = false } = {}) {
    const next = collect();
    const nextSignature = JSON.stringify(next);
    if (nextSignature === signature && !force) return;
    items = next;
    signature = nextSignature;
    // Swap content at the end of a pass so text never jumps mid-read.
    const scrolling = track.classList.contains('is-scrolling') && !paused && !force;
    if (scrolling) pending = true; else render();
  }

  const queue = (opts) => { clearTimeout(debounce); debounce = setTimeout(() => update(opts), 300); };

  track.addEventListener('animationiteration', () => { if (pending) render(); });
  bus.on('alerts', (v) => { feeds.alerts = v || []; queue(); });
  bus.on('transit', (v) => { feeds.transit = v || []; queue(); });
  bus.on('news', (v) => { feeds.news = v || []; queue(); });

  pauseBtn.innerHTML = ICONS.pause;
  pauseBtn.addEventListener('click', () => {
    paused = !paused;
    root.classList.toggle('is-paused', paused);
    pauseBtn.innerHTML = paused ? ICONS.play : ICONS.pause;
    pauseBtn.setAttribute('aria-pressed', String(paused));
    pauseBtn.setAttribute('aria-label', paused ? 'Resume ticker' : 'Pause ticker');
    if (!paused && pending) render();
  });

  reducedMotion.addEventListener('change', () => queue({ force: true }));
  addEventListener('resize', () => queue({ force: true }));
  onOptionsChange(() => queue({ force: true }));
  document.fonts?.ready.then(() => queue({ force: true }));
  queue();

  return { togglePause: () => pauseBtn.click() };
}
