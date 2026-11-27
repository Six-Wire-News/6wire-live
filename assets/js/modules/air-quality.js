/**
 * Optional module: air quality (Open-Meteo Air Quality API, CC BY 4.0).
 * Adds one figure to the weather panel. This is the US AQI scale as modelled by
 * Open-Meteo — it is not Environment Canada's AQHI, and is labelled accordingly.
 */
import { bus, createModule, fetchJSON, hydrateDemo } from '../core/data.js';
import { session } from '../core/options.js';

function band(aqi) {
  if (aqi <= 50) return 'Good';
  if (aqi <= 100) return 'Moderate';
  if (aqi <= 150) return 'Unhealthy (sens.)';
  if (aqi <= 200) return 'Unhealthy';
  if (aqi <= 300) return 'Very unhealthy';
  return 'Hazardous';
}

export function start() {
  const { latitude, longitude, timezone } = session.city;
  const url = `https://air-quality-api.open-meteo.com/v1/air-quality?${new URLSearchParams({ latitude, longitude, timezone, current: 'us_aqi' })}`;
  // No panel of its own, so it reports into a detached element.
  const root = document.createElement('div');

  createModule({
    id: `air:${session.cityId}`,
    root,
    label: 'Air quality',
    intervalMs: 30 * 60_000,
    staleMs: 3 * 60 * 60_000,
    async load() {
      const data = session.demo ? hydrateDemo({ current: { us_aqi: 34 } }) : await fetchJSON(url);
      if (!Number.isFinite(data?.current?.us_aqi)) throw new Error('No air quality value');
      return { aqi: Math.round(data.current.us_aqi), fetchedAt: Date.now() };
    },
    timestamp: (d) => d.fetchedAt,
    render(data, meta) {
      // Drop the figure rather than show an old one as if it were current.
      bus.emit('weather-extra', meta.state === 'ok' ? [{ label: 'US AQI', value: String(data.aqi), note: band(data.aqi) }] : []);
    },
    renderUnavailable() { bus.emit('weather-extra', []); },
  }).start();
}
