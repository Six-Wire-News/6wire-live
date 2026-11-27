#!/usr/bin/env node
/**
 * Regenerates the sample files in data/demo/ used by ?demo=1.
 *
 * Everything written here is fictional and labelled as such. Times are stored
 * relatively ({"$minutesAgo": n}, {"$daysAhead": n}) and resolved in the
 * browser, so the demo always looks current.
 *
 *   node scripts/make-demo-data.mjs
 */
import { mkdir, writeFile } from 'node:fs/promises';

const DIR = new URL('../data/demo/', import.meta.url);
const SOURCE = '6Wire Demo Desk';
const HOME = 'https://www.6wire.ca';
const ago = (minutes) => ({ $minutesAgo: minutes });
const day = (days) => ({ $daysAhead: days });

await mkdir(DIR, { recursive: true });
const write = (name, value) => writeFile(new URL(name, DIR), `${JSON.stringify(value, null, 1)}\n`);

/* ---------------------------------- news ---------------------------------- */
const story = (id, category, title, summary, minutes) => ({
  id: `demo-${id}`, title, summary, url: `${HOME}/`, image: '', category,
  source: SOURCE, sourceId: 'demo', sourceUrl: HOME, published: ago(minutes),
});
await write('news.json', {
  _notice: 'SAMPLE DATA for development and testing (?demo=1). Every story below is fictional.',
  generatedAt: ago(2),
  sources: [{ id: 'demo', name: SOURCE, ok: true, count: 9, fetchedAt: ago(2), error: null }],
  items: [
    story(1, 'toronto', 'Sample: Waterfront trail extension opens ahead of schedule', 'This is placeholder text used to test the layout of a typical story summary. It runs to roughly three lines on a 1080p display so spacing and line length can be checked.', 8),
    story(2, 'ontario', 'Sample: Province outlines fictional plan for regional rail upgrades', 'Placeholder summary. No real announcement is described here; the text exists only so the dashboard has something to show in demo mode.', 21),
    story(3, 'canada', 'Sample: National placeholder headline that is deliberately written to be quite long so the smallest headline size and line clamping can be checked on screen', 'Placeholder summary for the long-headline test case.', 34),
    story(4, 'world', 'Sample: Short world headline', '', 47),
    story(5, 'business', 'Sample: Imaginary retailer reports steady quarter', 'Placeholder summary for a business story. Figures are intentionally omitted because none of this is real.', 62),
    story(6, 'technology', 'Sample: Toronto startup demo day draws fictional crowd', 'Placeholder summary for a technology story, used to test the category chip and the ticker tag.', 85),
    story(7, 'sports', 'Sample: Home side wins made-up season opener', 'Placeholder summary for a sports story.', 110),
    story(8, 'toronto', 'Sample: Community centre adds weekend programming', 'Placeholder summary for a second Toronto story so that category filtering can be exercised.', 140),
    story(9, 'technology', 'Sample: Canadian chip designers publish imaginary roadmap', 'Placeholder summary.', 200),
  ],
});

/* --------------------------------- weather -------------------------------- */
await write('weather.json', {
  _notice: 'SAMPLE DATA in Open-Meteo response format. Not a real observation or forecast.',
  current: { temperature_2m: -3.4, apparent_temperature: -9.1, relative_humidity_2m: 71, weather_code: 73, wind_speed_10m: 24, wind_direction_10m: 315, wind_gusts_10m: 41, is_day: 1 },
  daily: {
    time: [day(0), day(1), day(2), day(3)],
    weather_code: [73, 3, 2, 61],
    temperature_2m_max: [-1.2, 1.8, 4.1, 6.3],
    temperature_2m_min: [-7.9, -5.2, -1.4, 0.6],
    precipitation_probability_max: [80, 20, 10, 65],
    sunrise: ['2000-01-01T07:27', '2000-01-02T07:28', '2000-01-03T07:29', '2000-01-04T07:30'],
    sunset: ['2000-01-01T16:43', '2000-01-02T16:43', '2000-01-03T16:42', '2000-01-04T16:42'],
  },
});

await write('alerts.json', {
  _notice: 'SAMPLE DATA. This is not a real weather alert.',
  generatedAt: ago(3),
  source: { name: 'Sample data', url: HOME },
  cities: {
    toronto: [{
      id: 'demo-alert', title: 'Sample snowfall warning (demo only)', severity: 'warning', url: `${HOME}/`, updated: ago(40),
      summary: 'This is a fictional alert used to test the layout. It is not an official Environment and Climate Change Canada alert.',
    }],
  },
});

/* --------------------------------- transit -------------------------------- */
const source = (name) => ({ name, homepage: HOME, licence: 'Sample data', ok: true, configured: true, fetchedAt: ago(3), error: null });
const alert = (agency, id, title, label, major, extra = {}) => ({
  id: `demo-${agency}-${id}`, agency, title, description: '', label, major, routes: [], start: ago(30 + id * 7), end: null, url: HOME, ...extra,
});
await write('transit.json', {
  _notice: 'SAMPLE DATA. These service alerts and closures are fictional.',
  generatedAt: ago(3),
  sources: { ttc: source('TTC'), go: source('GO Transit'), roads: source('City of Toronto') },
  ttc: [
    alert('ttc', 1, 'Sample: Line 1 — no service between two example stations; shuttle buses running', 'No service', true, { effect: 'NO_SERVICE' }),
    alert('ttc', 2, 'Sample: 504 King — detour via example streets due to a fictional event', 'Detour', false, { effect: 'DETOUR' }),
    alert('ttc', 3, 'Sample: 29 Dufferin — delays of up to 10 minutes', 'Delays', false, { effect: 'SIGNIFICANT_DELAYS' }),
    alert('ttc', 4, 'Sample: Example station — elevator out of service', 'Accessibility', false, { effect: 'ACCESSIBILITY_ISSUE' }),
  ],
  go: [
    alert('go', 1, 'Sample: Lakeshore West — one example train cancelled', 'Service alert', true),
    alert('go', 2, 'Sample: Kitchener line — 15-minute delay on a fictional trip', 'Delay', false),
  ],
  roads: [
    alert('roads', 1, 'Sample: Gardiner Expressway westbound — Example Ave to Sample Rd', 'Road closed', true, { expressway: true, end: ago(-2880) }),
    alert('roads', 2, 'Sample: Don Valley Parkway northbound — at Example Rd', 'Lane restrictions', false, { expressway: true, end: ago(-7200) }),
    alert('roads', 3, 'Sample: Example St — Sample Ave to Placeholder Blvd', 'Road closed', false, { end: ago(-1440) }),
  ],
});

/* --------------------------------- markets -------------------------------- */
const quote = (id, price, changePct) => ({
  id, status: 'ok', price, changePct, asOf: ago(20), fetchedAt: ago(4),
  source: 'Sample data', sourceUrl: HOME, delayed: true, note: 'Sample value — not a real quote',
});
await write('markets.json', {
  _notice: 'SAMPLE DATA. These are invented round numbers for layout testing, not market prices.',
  generatedAt: ago(4),
  disclaimer: 'SAMPLE DATA — invented values for testing. Not real market prices.',
  quotes: [
    quote('tsx', 25000, 0.5), quote('spx', 6000, -0.25), quote('nasdaq', 20000, 1.1), quote('dow', 45000, 0),
    quote('cadusd', 0.7, -0.1), quote('btc', 100000, 2.5), quote('gold', 3000, 0.3),
    { id: 'wti', status: 'unavailable', reason: 'No data source configured', source: null, sourceUrl: null, delayed: true },
  ],
});

console.log('Demo data written to data/demo/');
