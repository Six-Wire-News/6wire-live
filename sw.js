/**
 * 6Wire Live service worker — offline fallback only.
 *
 *  - App shell (HTML, CSS, JS, fonts, icons): stale-while-revalidate. A screen
 *    keeps working through a network outage and picks up new releases on the
 *    next load.
 *  - data/*.json: network first, falling back to the last copy. The dashboard
 *    reads the timestamp inside each file, so cached data is always shown as
 *    stale rather than passed off as current.
 *  - Third-party APIs and images are never intercepted or stored.
 */
const VERSION = 'v12';
const SHELL = `6wire-shell-${VERSION}`;
const DATA = `6wire-data-${VERSION}`;
const PRECACHE = [
  './', 'index.html', 'tape.html', 'config.js', 'manifest.webmanifest',
  'assets/css/base.css', 'assets/css/dashboard.css', 'assets/css/tape.css',
  'assets/fonts/inter-latin-var.woff2', 'assets/fonts/montserrat-latin-800.woff2',
  'assets/images/favicon.svg',
  'assets/js/main.js', 'assets/js/tape-frame.js',
  'assets/js/core/data.js', 'assets/js/core/dom.js', 'assets/js/core/options.js', 'assets/js/core/time.js',
  'assets/js/lib/qr.js',
  'assets/js/modules/air-quality.js', 'assets/js/modules/app-ads.js', 'assets/js/modules/clock.js', 'assets/js/modules/intro.js', 'assets/js/modules/lake.js',
  'assets/js/modules/market-tape.js', 'assets/js/modules/markets.js',
  'assets/js/modules/news.js', 'assets/js/modules/registry.js', 'assets/js/modules/settings.js',
  'assets/js/modules/ticker.js', 'assets/js/modules/transit.js', 'assets/js/modules/weather.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL)
      // Individual failures must not block installation.
      .then((cache) => Promise.allSettled(PRECACHE.map((url) => cache.add(new Request(url, { cache: 'reload' })))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith('6wire-') && key !== SHELL && key !== DATA).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const scope = new URL(self.registration.scope).pathname;
  const path = url.pathname.startsWith(scope) ? url.pathname.slice(scope.length) : url.pathname;

  // Sponsored videos go straight to the network: browsers fetch video in
  // byte ranges, which this cache does not serve.
  if (path.startsWith('assets/ads/')) return;

  if (path.startsWith('data/')) {
    // Cache under the bare path so the cache-busting ?t= stamp does not create duplicates.
    const key = new Request(url.origin + url.pathname);
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) caches.open(DATA).then((cache) => cache.put(key, response.clone()));
          return response;
        })
        .catch(async () => (await caches.match(key)) || Response.error()),
    );
    return;
  }

  event.respondWith(
    caches.open(SHELL).then(async (cache) => {
      // Only the dashboard itself maps to the cached index.html. Other pages
      // (tape.html, the framed market ticker) are cached under their own path;
      // treating every navigation as index.html would load the dashboard
      // inside its own ticker frame.
      const navigate = request.mode === 'navigate';
      const isDashboard = navigate && (path === '' || path === 'index.html');
      const key = isDashboard ? new Request(new URL('index.html', self.registration.scope))
        : navigate ? new Request(url.origin + url.pathname)
          : request;
      const cached = await cache.match(key, { ignoreSearch: isDashboard });
      const network = fetch(request)
        .then((response) => {
          if (response.ok && response.type === 'basic' && !url.pathname.endsWith('404.html')) cache.put(key, response.clone());
          return response;
        })
        .catch(() => cached || Response.error());
      return cached || network;
    }),
  );
});
