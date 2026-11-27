/**
 * Optional modules.
 *
 * Turn a module on with CONFIG.modules.<id> = true in config.js. A module is a
 * file that exports `start()`; it is imported only when enabled, and a failure
 * inside one can never affect the core panels.
 *
 * To build one of the planned modules:
 *   1. Create assets/js/modules/<name>.js exporting `start()`.
 *   2. Inside, call createModule({ id, root, label, intervalMs, staleMs, load, render })
 *      from core/data.js — that gives you caching, retry backoff, stale warnings
 *      and offline fallback for free.
 *   3. If the source blocks browser requests (CORS) or needs a key, add a task to
 *      scripts/collect.mjs that writes data/<name>.json and read that instead.
 *   4. Replace `planned: true` below with a `load` function.
 *   5. Add the API host to the Content-Security-Policy in index.html if the
 *      browser calls it directly.
 */
import { CONFIG } from '../../../config.js';

export const OPTIONAL_MODULES = {
  airQuality: {
    title: 'Air quality index',
    load: () => import('./air-quality.js'),
  },
  sportsScores: {
    title: 'Toronto sports scores',
    planned: true,
    notes: 'Needs a scores provider whose licence allows public display. Collect in Actions to data/sports.json.',
  },
  lakeTemperature: {
    title: 'Lake Ontario water temperature',
    planned: true,
    notes: 'Candidate source: Environment and Climate Change Canada marine / buoy data via the MSC GeoMet API.',
  },
  webcams: {
    title: 'Public webcams',
    planned: true,
    notes: 'Only embed cameras whose operator has given explicit embedding permission. Add the host to the CSP frame-src/img-src.',
  },
  electricityDemand: {
    title: 'Ontario electricity demand',
    planned: true,
    notes: 'Candidate source: IESO public reports (XML). Collect in Actions to data/electricity.json.',
  },
  communityEvents: {
    title: 'Community events',
    planned: true,
    notes: 'Candidate source: City of Toronto Festivals & Events open data (Open Government Licence – Toronto).',
  },
  electionResults: {
    title: 'Election results',
    planned: true,
    notes: 'Use the official feed of the body running the election (Elections Canada / Elections Ontario / City Clerk).',
  },
};

export async function startOptionalModules() {
  await Promise.all(Object.entries(OPTIONAL_MODULES).map(async ([id, module]) => {
    if (!CONFIG.modules?.[id]) return;
    if (module.planned || !module.load) {
      console.info(`[6Wire] Optional module "${module.title}" is enabled in config.js but not built yet. ${module.notes || ''}`);
      return;
    }
    try {
      const loaded = await module.load();
      loaded.start();
    } catch (error) {
      console.error(`[6Wire] Optional module "${module.title}" failed to start`, error);
    }
  }));
}
