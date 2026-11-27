/** Time and number formatting, always in the configured city's time zone. */
import { CONFIG } from '../../../config.js';
import { session } from './options.js';

const locale = CONFIG.site.locale;
const timeZone = session.city.timezone;
const toDate = (t) => (t instanceof Date ? t : new Date(t));

const dayKeyFmt = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
const timeFmt = new Intl.DateTimeFormat(locale, { timeZone, hour: 'numeric', minute: '2-digit' });
const dateFmt = new Intl.DateTimeFormat(locale, { timeZone, month: 'short', day: 'numeric' });
const weekdayFmt = new Intl.DateTimeFormat(locale, { timeZone, weekday: 'short' });

/** "2026-11-27" for the city's calendar day. */
export const dayKey = (t = Date.now()) => dayKeyFmt.format(toDate(t));

/** "just now", "12 min ago", "3 h ago", "2 d ago". */
export function relativeTime(t) {
  const ms = Date.now() - toDate(t).getTime();
  if (!Number.isFinite(ms)) return '';
  const min = Math.round(ms / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const hours = Math.round(min / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.round(hours / 24)} d ago`;
}

/** "3:05 p.m." today, otherwise "Nov 26, 3:05 p.m.". */
export function shortTime(t) {
  const d = toDate(t);
  if (Number.isNaN(d.getTime())) return '';
  return dayKey(d) === dayKey() ? timeFmt.format(d) : `${dateFmt.format(d)}, ${timeFmt.format(d)}`;
}

export const shortDate = (t) => dateFmt.format(toDate(t));

/** Weekday for a "YYYY-MM-DD" calendar date (no time-zone drift). */
export function weekdayOf(isoDate) {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' }).format(Date.UTC(y, m - 1, d));
}

/** "07:27" local wall time (as Open-Meteo returns it) -> "7:27 a.m." */
export function wallTime(isoLocal, h24 = false) {
  const m = /T(\d{2}):(\d{2})/.exec(isoLocal || '');
  if (!m) return '—';
  const h = Number(m[1]);
  if (h24) return `${m[1]}:${m[2]}`;
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? 'a.m.' : 'p.m.'}`;
}

/** Wall-clock parts for the city right now (used by the clock and market hours). */
const partsFmt = new Intl.DateTimeFormat('en-CA', { timeZone, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
export function cityNow(t = Date.now()) {
  const parts = Object.fromEntries(partsFmt.formatToParts(toDate(t)).map((p) => [p.type, p.value]));
  return { weekday: parts.weekday, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}

export const formatNumber = (n, decimals = 0) => new Intl.NumberFormat(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(n);

/** Uses a true minus sign so negative temperatures read cleanly from a distance. */
export const signed = (n) => `${n < 0 ? '−' : ''}${Math.abs(n)}`;

export { timeZone, locale, weekdayFmt };
