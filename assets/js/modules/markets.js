/**
 * Market figures shown inside the weather panel (CAD/USD and Bitcoin). Reads
 * data/markets.json. Indexes and shares are covered by the ticker tape. Every figure is delayed and labelled
 * as such; an instrument without a working, licensed source is shown as
 * "Unavailable" — a price is never estimated or invented.
 */
import { CONFIG } from '../../../config.js';
import { createModule, loadData } from '../core/data.js';
import { h } from '../core/dom.js';
import { cityNow, formatNumber, shortDate, shortTime } from '../core/time.js';

const cfg = CONFIG.markets;

/** Scheduled session, used only when the data provider does not report market state. */
function sessionState(instrument, quote) {
  switch (instrument.session) {
    case 'crypto': return { label: '24/7', open: true };
    case 'fx-daily': return { label: 'Daily', open: null };
    case 'tsx':
    case 'us': {
      if (typeof quote?.marketOpen === 'boolean') return { label: quote.marketOpen ? 'Open' : 'Closed', open: quote.marketOpen };
      // Regular hours 9:30–16:00 ET, Monday to Friday. Exchange holidays are not modelled.
      const { weekday, minutes } = cityNow();
      const open = !['Sat', 'Sun'].includes(weekday) && minutes >= 570 && minutes < 960;
      return { label: open ? 'Mkt hrs' : 'Closed', open };
    }
    default:
      if (typeof quote?.marketOpen === 'boolean') return { label: quote.marketOpen ? 'Open' : 'Closed', open: quote.marketOpen };
      return { label: '', open: null };
  }
}

function asOf(quote) {
  if (quote.asOfLabel) {
    const [y, m, d] = quote.asOfLabel.split('-').map(Number);
    return shortDate(Date.UTC(y, m - 1, d, 17));
  }
  return shortTime(quote.asOf || quote.fetchedAt);
}

export function startMarkets() {
  const root = document.getElementById('markets');
  const grid = document.getElementById('markets-grid');
  const foot = document.getElementById('markets-foot');

  function tile(instrument, quote) {
    const state = sessionState(instrument, quote);
    const label = h('div', { class: 'quote__label' }, instrument.label,
      state.label && h('span', { class: 'quote__state', dataset: { open: String(state.open) } }, state.label));

    if (!quote || quote.status !== 'ok' || !Number.isFinite(quote.price)) {
      return h('div', { class: 'quote', dataset: { status: 'unavailable' }, title: `${instrument.name}: ${quote?.reason || 'no data'}`, role: 'listitem' },
        h('div', { class: 'quote__label' }, instrument.label),
        h('div', { class: 'quote__price', 'aria-hidden': 'true' }, '—'),
        h('div', { class: 'quote__change' }, 'Unavailable'),
        h('div', { class: 'quote__src' }, quote?.reason === 'No data source configured' || !quote ? 'No source configured' : 'Source error'));
    }

    const pct = quote.changePct;
    const dir = !Number.isFinite(pct) || Math.abs(pct) < 0.005 ? 'flat' : pct > 0 ? 'up' : 'down';
    const arrow = { up: '▲', down: '▼', flat: '■' }[dir];
    const stale = Date.now() - Date.parse(quote.fetchedAt) > cfg.staleMinutes * 60_000;
    const word = { up: 'up', down: 'down', flat: 'unchanged' }[dir];
    return h('div', { class: 'quote', dataset: { dir, status: stale ? 'stale' : 'ok' }, title: `${instrument.name} — ${quote.note || 'Delayed'}`, role: 'listitem' },
      label,
      h('div', { class: 'quote__price' }, `${instrument.prefix || ''}${formatNumber(quote.price, instrument.decimals ?? 2)}`),
      h('div', { class: 'quote__change', 'aria-label': Number.isFinite(pct) ? `${word} ${Math.abs(pct).toFixed(2)} percent` : 'change unavailable' },
        Number.isFinite(pct) ? `${arrow} ${Math.abs(pct).toFixed(2)}%` : '—'),
      h('div', { class: 'quote__src' }, `${stale ? 'Stale · ' : ''}${quote.source} · ${asOf(quote)}`));
  }

  const module = createModule({
    id: 'markets',
    root,
    label: 'Markets',
    intervalMs: cfg.refreshMinutes * 60_000,
    staleMs: cfg.staleMinutes * 60_000,
    load: () => loadData('markets.json'),
    render(data) {
      const quotes = new Map((data.quotes || []).map((q) => [q.id, q]));
      grid.setAttribute('role', 'list');
      grid.replaceChildren(...cfg.instruments.map((i) => tile(i, quotes.get(i.id))));

      const sources = [...new Set((data.quotes || []).filter((q) => q.status === 'ok').map((q) => q.source))];
      foot.title = data.disclaimer || cfg.disclaimer;
      foot.replaceChildren(
        h('span', {}, 'Delayed · not for trading'),
        h('span', {}, sources.length ? sources.join(', ') : 'No market data source configured'));
    },
    renderUnavailable(message) {
      grid.removeAttribute('role');
      grid.replaceChildren(h('div', { class: 'empty' }, h('strong', {}, 'Market data unavailable'), message));
    },
  });
  module.start();
  // Session labels ("Open"/"Closed") depend on the clock, not just on new data.
  setInterval(() => module.rerender(), 60_000);
}
