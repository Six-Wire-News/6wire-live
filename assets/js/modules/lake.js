/**
 * Optional module: lake surface temperature (NOAA GLERL CoastWatch, Great Lakes
 * Surface Environmental Analysis). Reads data/lake.json, which the collector
 * refreshes; the analysis is satellite-derived and published once a day.
 * Adds one figure to the weather panel, or nothing when the value is too old.
 */
import { CONFIG } from '../../../config.js';
import { bus, createModule, hydrateDemo, loadData } from '../core/data.js';
import { session } from '../core/options.js';
import { shortDate } from '../core/time.js';

const cfg = CONFIG.lake;

export function start() {
  // No panel of its own, so it reports into a detached element.
  const root = document.createElement('div');

  createModule({
    id: `lake:${session.cityId}`,
    root,
    label: 'Lake temperature',
    intervalMs: cfg.refreshMinutes * 60_000,
    staleMs: cfg.staleHours * 60 * 60_000,
    async load() {
      const data = session.demo
        ? hydrateDemo({ cities: { [session.cityId]: { name: 'Lake Ontario', tempC: 9.4, asOf: { $minutesAgo: 600 } } } })
        : await loadData('lake.json');
      const lake = data?.cities?.[session.cityId];
      if (!lake || !Number.isFinite(lake.tempC)) throw new Error('No lake temperature');
      return lake;
    },
    timestamp: (lake) => lake.asOf,
    render(lake, meta) {
      // Drop the figure rather than show an old one as if it were current.
      bus.emit('weather-lake', meta.state === 'ok'
        ? [{ label: lake.name, value: `${Math.round(lake.tempC)}°`, note: shortDate(Date.parse(lake.asOf)) }]
        : []);
    },
    renderUnavailable() { bus.emit('weather-lake', []); },
  }).start();
}
