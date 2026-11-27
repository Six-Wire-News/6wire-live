/**
 * Traffic & transit panel. Reads data/transit.json:
 *   TTC service alerts (GTFS-Realtime), GO Transit alerts (Metrolinx Open API),
 *   City of Toronto road restrictions (Gardiner, DVP and major closures).
 * On a wall display the list pages automatically; on phones it simply scrolls.
 */
import { CONFIG } from '../../../config.js';
import { bus, createModule, loadData } from '../core/data.js';
import { h } from '../core/dom.js';
import { shortDate, shortTime } from '../core/time.js';

const cfg = CONFIG.transit;
const MOBILE_ROWS = 10;
const BADGES = { ttc: 'TTC', go: 'GO', roads: 'ROADS' };

/** Most disruptive first. */
function rank(item) {
  if (item.major) return 0;
  if (item.agency === 'roads') return item.expressway ? 1 : 3;
  if (/ACCESSIBILITY|OTHER|UNKNOWN|NO_EFFECT/.test(item.effect || '')) return 4;
  return 2;
}

export function startTransit() {
  const root = document.getElementById('transit');
  const list = document.getElementById('transit-list');
  const pills = document.getElementById('transit-sources');
  const pager = document.getElementById('transit-pager');

  let rows = [];
  let pageStart = 0;
  let nextStart = 0;
  let timer = null;

  function buildRow(item) {
    const when = item.agency === 'roads'
      ? (item.end ? `Until ${shortDate(item.end)}` : '')
      : (item.start ? `Since ${shortTime(item.start)}` : '');
    return h('article', { class: 'alert-row', dataset: { agency: item.note ? 'note' : item.agency, major: String(Boolean(item.major)) } },
      h('span', { class: 'alert-row__badge' }, BADGES[item.agency] || 'INFO'),
      h('p', { class: 'alert-row__title' }, item.title),
      h('p', { class: 'alert-row__meta' },
        item.label && h('span', { class: 'alert-row__kind' }, item.label),
        when && h('span', {}, when),
        item.description && h('span', { class: 'alert-row__detail' }, item.description)));
  }

  const isScrolling = () => getComputedStyle(list).overflowY === 'visible';

  function paint() {
    clearTimeout(timer);
    list.replaceChildren();
    if (!rows.length) {
      list.append(h('div', { class: 'empty' }, h('strong', {}, 'No disruptions reported'), 'Service alerts and major closures will appear here.'));
      pager.textContent = '';
      return;
    }
    if (isScrolling()) {              // phone / tablet: show everything
      const shown = rows.slice(0, MOBILE_ROWS);
      shown.forEach((r) => list.append(buildRow(r)));
      if (rows.length > shown.length) {
        list.append(h('p', { class: 'transit__more' }, `Showing the ${shown.length} most significant of ${rows.length} items. Full lists: `,
          h('a', { href: cfg.ttc.homepage, target: '_blank', rel: 'noopener noreferrer' }, 'TTC'), ' · ',
          h('a', { href: cfg.go.homepage, target: '_blank', rel: 'noopener noreferrer' }, 'GO Transit'), ' · ',
          h('a', { href: cfg.roads.homepage, target: '_blank', rel: 'noopener noreferrer' }, 'Toronto road closures')));
      }
      pager.textContent = '';
      return;
    }
    if (pageStart >= rows.length) pageStart = 0;
    let i = pageStart;
    while (i < rows.length) {         // add rows until the panel is full
      const row = buildRow(rows[i]);
      list.append(row);
      if (list.scrollHeight > list.clientHeight + 1 && list.children.length > 1) { row.remove(); break; }
      i += 1;
    }
    nextStart = i >= rows.length ? 0 : i;
    const paged = !(pageStart === 0 && nextStart === 0);
    pager.textContent = paged ? `${pageStart + 1}–${i} of ${rows.length}` : `${rows.length} item${rows.length === 1 ? '' : 's'}`;
    if (paged) timer = setTimeout(() => { pageStart = nextStart; paint(); }, cfg.pageSeconds * 1000);
  }

  function pill(id, source, count, stale) {
    const state = !source?.configured && !source?.ok ? 'off' : (!source?.ok || stale ? 'stale' : 'ok');
    const name = cfg[id].name === 'City of Toronto' ? 'Roads' : cfg[id].name;
    const text = state === 'off' ? `${name} —` : `${name} ${count}`;
    const title = state === 'off' ? `${cfg[id].name}: no data source configured`
      : state === 'stale' ? `${cfg[id].name}: showing the last data received` : `${cfg[id].name}: up to date`;
    return h('span', { class: 'src-pill', dataset: { ok: state }, title }, text);
  }

  const module = createModule({
    id: 'transit',
    root,
    label: 'Transit',
    intervalMs: cfg.refreshMinutes * 60_000,
    staleMs: cfg.staleMinutes * 60_000,
    load: () => loadData('transit.json'),
    render(data, meta) {
      const sources = data.sources || {};
      const items = ['ttc', 'go', 'roads'].flatMap((id) => (data[id] || []).map((item) => ({ ...item, agency: id })));
      items.sort((a, b) => rank(a) - rank(b));

      // Be explicit about anything we cannot report on, rather than implying "all clear".
      const notes = ['ttc', 'go', 'roads'].filter((id) => !sources[id]?.ok && !(data[id] || []).length).map((id) => ({
        agency: id, note: true,
        title: `${cfg[id].name} ${id === 'roads' ? 'road closure data' : 'service alerts'} unavailable`,
        label: sources[id]?.configured === false ? 'No data source configured' : 'Source not responding',
      }));

      const signature = JSON.stringify([...items, ...notes].map((r) => r.id || r.title));
      if (signature !== paint.signature) { pageStart = 0; paint.signature = signature; }
      rows = [...items, ...notes];

      const stale = meta.state !== 'ok';
      pills.replaceChildren(...['ttc', 'go', 'roads'].map((id) => pill(id, sources[id], (data[id] || []).length, stale)));
      paint();

      bus.emit('transit', stale ? [] : items.filter((i) => i.major));
    },
    renderUnavailable(message) {
      rows = [];
      list.replaceChildren(h('div', { class: 'empty' }, h('strong', {}, 'Traffic and transit unavailable'), message));
      pills.replaceChildren();
    },
  });

  let resizeTimer = null;
  addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => rows.length && paint(), 250); });
  // Web fonts change row heights; re-measure once they are in.
  document.fonts?.ready.then(() => rows.length && paint());
  module.start();
}
