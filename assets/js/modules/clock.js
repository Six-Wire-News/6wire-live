/** Header clock: Toronto time with seconds, date, and the correct EST/EDT label. */
import { CONFIG } from '../../../config.js';
import { options, session } from '../core/options.js';

export function startClock() {
  const timeEl = document.getElementById('clock');
  const ampmEl = document.getElementById('clock-ampm');
  const tzEl = document.getElementById('clock-tz');
  const dateEl = document.getElementById('date');
  const { timezone: timeZone } = session.city;
  const locale = CONFIG.site.locale;

  document.getElementById('city-name').textContent = session.city.name;

  const formatters = (h24) => new Intl.DateTimeFormat('en-CA', {
    timeZone, hour: h24 ? '2-digit' : 'numeric', minute: '2-digit', second: '2-digit', hourCycle: h24 ? 'h23' : 'h12',
  });
  let fmt = { h24: null, time: null };
  const dateFmt = new Intl.DateTimeFormat(locale, { timeZone, weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  // The zone abbreviation comes from the browser's time-zone database, so the
  // switch between EST and EDT happens automatically.
  const zoneFmt = new Intl.DateTimeFormat('en-CA', { timeZone, timeZoneName: 'short' });
  const isoFmt = new Intl.DateTimeFormat('sv-SE', { timeZone, dateStyle: 'short', timeStyle: 'medium' });
  let lastMinute = '';

  function tick() {
    const now = new Date();
    if (fmt.h24 !== options.clock24h) fmt = { h24: options.clock24h, time: formatters(options.clock24h) };
    const parts = Object.fromEntries(fmt.time.formatToParts(now).map((p) => [p.type, p.value]));
    timeEl.textContent = `${parts.hour}:${parts.minute}:${parts.second}`;
    ampmEl.textContent = options.clock24h ? '' : (parts.dayPeriod || '').replace(/\./g, '').toUpperCase();

    // Date, zone label and the machine-readable timestamp only change once a minute.
    const minuteKey = `${parts.hour}:${parts.minute}`;
    if (minuteKey !== lastMinute) {
      lastMinute = minuteKey;
      dateEl.textContent = dateFmt.format(now);
      tzEl.textContent = zoneFmt.formatToParts(now).find((p) => p.type === 'timeZoneName')?.value || 'ET';
      timeEl.dateTime = isoFmt.format(now).replace(' ', 'T');
    }
    // Re-align to the top of each second so the display never skips or stutters.
    setTimeout(tick, 1000 - (Date.now() % 1000) + 5);
  }
  tick();
}
