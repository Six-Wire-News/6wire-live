/**
 * Weather panel.
 *   Conditions + forecast: Open-Meteo, fetched straight from the browser (CORS-enabled, CC BY 4.0).
 *   Official alerts:       Environment and Climate Change Canada, via data/alerts.json.
 * The two are separate modules, so an outage of one never blanks the other.
 */
import { CONFIG } from '../../../config.js';
import { bus, createModule, fetchJSON, loadData } from '../core/data.js';
import { describeWeather, h, ICONS, safeHref } from '../core/dom.js';
import { onOptionsChange, options, session } from '../core/options.js';
import { relativeTime, signed, wallTime, weekdayOf } from '../core/time.js';

const cfg = CONFIG.weather;
const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const round = (n) => Math.round(Number(n));

function weatherUrl() {
  const { latitude, longitude, timezone } = session.city;
  const query = new URLSearchParams({
    latitude, longitude, timezone,
    current: 'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m,is_day',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset',
    forecast_days: 4,
    temperature_unit: 'celsius', wind_speed_unit: 'kmh', precipitation_unit: 'mm',
  });
  return `${cfg.endpoint}?${query}`;
}

function stat(label, value, small) {
  return h('div', { class: 'wx-stat' }, h('dt', {}, label), h('dd', {}, value, small && h('small', {}, ` ${small}`)));
}

export function startWeather() {
  const root = document.getElementById('weather');
  const body = document.getElementById('weather-body');
  const foot = document.getElementById('weather-foot');
  document.getElementById('weather-title').textContent = `${session.city.name} weather`;

  // Stats contributed by optional modules.
  let lake = [];   // lake water temperature
  let extras = []; // air quality

  function render(data) {
    const c = data.current; const d = data.daily;
    if (!c || !d) throw new Error('Unexpected weather payload');
    const now = describeWeather(c.weather_code, c.is_day !== 0);
    const direction = COMPASS[Math.round((c.wind_direction_10m % 360) / 45) % 8];
    const pop = d.precipitation_probability_max?.[0];

    const stats = h('dl', { class: 'wx-stats' },
      stat('Wind', `${direction} ${round(c.wind_speed_10m)}`, 'km/h'),
      stat('Gusts', `${round(c.wind_gusts_10m)}`, 'km/h'),
      ...lake.map((e) => stat(e.label, e.value, e.note)),
      stat('Humidity', `${round(c.relative_humidity_2m)}%`),
      stat('Precip. today', pop === null || pop === undefined ? '—' : `${round(pop)}%`),
      stat('Sunrise', wallTime(d.sunrise?.[0], options.clock24h)),
      stat('Sunset', wallTime(d.sunset?.[0], options.clock24h)),
      ...extras.map((e) => stat(e.label, e.value, e.note)));

    const forecast = h('div', { class: 'wx-forecast', role: 'list', 'aria-label': 'Three-day forecast' },
      [1, 2, 3].filter((i) => d.time?.[i]).map((i) => {
        const day = describeWeather(d.weather_code[i], true);
        const chance = d.precipitation_probability_max?.[i];
        return h('div', { class: 'wx-day', role: 'listitem' },
          h('span', { html: day.icon }),
          h('span', { class: 'wx-day__name' }, weekdayOf(d.time[i])),
          h('span', { class: 'wx-day__temps' }, `${signed(round(d.temperature_2m_max[i]))}° `, h('span', {}, `${signed(round(d.temperature_2m_min[i]))}°`)),
          h('span', { class: 'wx-day__pop' }, `${day.label}${Number.isFinite(chance) ? ` · ${round(chance)}%` : ''}`));
      }));

    body.replaceChildren(
      h('div', { class: 'wx-now' },
        h('span', { class: 'wx-now__icon', html: now.icon }),
        h('div', { class: 'wx-now__temp', 'aria-label': `${round(c.temperature_2m)} degrees Celsius` }, signed(round(c.temperature_2m)), h('sup', {}, '°C')),
        h('div', { class: 'wx-now__text' },
          h('span', { class: 'wx-now__cond' }, now.label),
          h('span', { class: 'wx-now__feels' }, `Feels like ${signed(round(c.apparent_temperature))}°`),
          h('span', { class: 'wx-now__hilo' },
            h('span', { class: 'hi' }, `High ${signed(round(d.temperature_2m_max[0]))}°`),
            h('span', { class: 'lo' }, `Low ${signed(round(d.temperature_2m_min[0]))}°`)))),
      stats,
      forecast);

    foot.replaceChildren(...[
      h('span', {}, 'Weather: ', h('a', { href: cfg.attribution.url, target: '_blank', rel: 'noopener noreferrer' }, cfg.attribution.name), ' (CC BY 4.0)'),
      lake.length ? h('span', {}, 'Lake: NOAA GLERL') : null,
      h('span', {}, 'Alerts: Environment Canada'),
    ].filter(Boolean));
  }

  const module = createModule({
    id: `weather:${session.cityId}`,
    root,
    label: 'Weather',
    intervalMs: cfg.refreshMinutes * 60_000,
    staleMs: cfg.staleMinutes * 60_000,
    async load() {
      const data = session.demo ? await loadData('weather.json') : await fetchJSON(weatherUrl());
      if (data?.error) throw new Error(data.reason || 'Weather provider error');
      if (!data?.current || !data?.daily) throw new Error('Unexpected weather payload');
      return { ...data, fetchedAt: Date.now() };
    },
    timestamp: (data) => data.fetchedAt,
    render,
    renderUnavailable(message) { body.replaceChildren(h('div', { class: 'empty' }, h('strong', {}, 'Weather unavailable'), message)); },
  });

  onOptionsChange(() => module.rerender());
  module.start();
  bus.on('weather-extra', (list) => { extras = list || []; module.rerender(); });
  bus.on('weather-lake', (list) => { lake = list || []; module.rerender(); });
}

/* ------------------------- Official weather alerts ------------------------- */

export function startWeatherAlerts() {
  const slot = document.getElementById('weather-alerts');
  const acfg = cfg.alerts;

  const note = (text, kind) => h('p', { class: 'wx-note', dataset: { kind: kind || 'info' } }, text);

  const module = createModule({
    id: 'alerts',
    root: slot,
    label: 'Weather alerts',
    intervalMs: acfg.refreshMinutes * 60_000,
    staleMs: acfg.staleMinutes * 60_000,
    load: () => loadData('alerts.json'),
    render(data, meta) {
      const alerts = data.cities?.[session.cityId] || [];
      const fresh = meta.state === 'ok';
      const nodes = alerts.slice(0, 2).map((a) => h(safeHref(a.url) ? 'a' : 'div', {
        class: 'wx-alert', dataset: { severity: a.severity }, href: safeHref(a.url), target: '_blank', rel: 'noopener noreferrer',
      }, h('span', { html: ICONS.alert }), h('div', {}, h('strong', {}, a.title), a.summary && h('span', {}, a.summary))));
      // "No alerts" is only a safe statement when the feed is current.
      if (!fresh) nodes.push(note(`Alert status last confirmed ${relativeTime(meta.dataTime)} — check weather.gc.ca`, 'warn'));
      else if (!alerts.length) nodes.push(note('No official weather alerts in effect.'));
      slot.replaceChildren(...nodes);
      bus.emit('alerts', fresh ? alerts : []);
    },
    renderUnavailable() {
      slot.replaceChildren(note('Official alert status unavailable — check weather.gc.ca', 'warn'));
      bus.emit('alerts', []);
    },
  });
  module.start();
}
