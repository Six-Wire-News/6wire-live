# 6Wire Live

**Your city. Connected.**

An always-on Toronto news and information channel for the web, built to run
unattended on TVs, digital signage, desktop monitors, tablets and phones.
Hosted on GitHub Pages at **https://live.6wire.ca**.

- Rotating top stories with category, publisher, time, link and QR code
- Toronto weather, three-day forecast, sunrise/sunset and official ECCC alerts
- Delayed market data, clearly labelled — never an invented price
- TTC and GO Transit alerts, Gardiner/DVP and major road closures
- Continuous headline ticker with a pause control
- Dark and light themes, kiosk mode, 1080p → 4K auto-scaling, mobile layout

No framework, no build step, no backend, no ads, and no analytics of its own.
Plain HTML, CSS and ES modules. There are two optional third-party embeds, both
described below: the welcome video (YouTube) and the market ticker tape
(TradingView).

---

## Contents

1. [Quick start](#quick-start)
2. [Deploying to GitHub Pages](#deploying-to-github-pages)
3. [URL parameters](#url-parameters)
4. [Data sources and licences](#data-sources-and-licences)
5. [Secrets](#secrets)
6. [Configuration](#configuration)
7. [How it works](#how-it-works)
8. [Running a screen (kiosk)](#running-a-screen-kiosk)
9. [Adding a module](#adding-a-module)
10. [Repository layout](#repository-layout)
11. [Troubleshooting](#troubleshooting)

---

## Quick start

Requires [Node.js](https://nodejs.org) 20 or newer. There is nothing to install.

```bash
node scripts/serve.mjs        # http://localhost:8080
node scripts/collect.mjs      # refresh data/*.json from the live sources
```

Open <http://localhost:8080/?demo=1> to see every panel filled with sample
data. Demo mode is labelled on screen and makes no requests to data providers.

---

## Deploying to GitHub Pages

One workflow, [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml),
collects the data **and** publishes the site. It runs on every push to `main`,
every 10 minutes on a schedule, and on demand.

### 1. Create the repository and push

```bash
git init -b main
git add .
git commit -m "6Wire Live"
git remote add origin https://github.com/<your-account>/<your-repo>.git
git push -u origin main
```

### 2. Turn on Pages

In the repository on GitHub: **Settings → Pages → Build and deployment →
Source: GitHub Actions**. (Not "Deploy from a branch" — the workflow publishes
an artifact; nothing is committed back to the repo.)

### 3. Point the domain at GitHub

At the DNS provider for `6wire.ca`, add:

| Type  | Name   | Value                       |
|-------|--------|-----------------------------|
| CNAME | `live` | `<your-account>.github.io`  |

Then in **Settings → Pages → Custom domain**, enter `live.6wire.ca` and save.
When the DNS check passes, tick **Enforce HTTPS** (the certificate can take up
to an hour to issue). The [`CNAME`](CNAME) file in this repo carries the same
domain.

> If DNS for `6wire.ca` is on Cloudflare, set the `live` record to **DNS only**
> (grey cloud) while GitHub issues the certificate.

### 4. Add secrets (optional)

See [Secrets](#secrets). Without them the dashboard still works; the affected
tiles simply read "Unavailable".

### 5. Run it

**Actions → Collect data and deploy → Run workflow**, or just push. The first
run takes about a minute.

### Things to know about the schedule

- GitHub does not guarantee scheduled workflows start on time. Delays of
  5–30 minutes are normal at busy times. **The dashboard shows the real age of
  every data set** and flags anything stale, so a late run is visible, not
  hidden.
- GitHub disables scheduled workflows in a repository with no activity for 60
  days. A push re-enables them, as does the **Enable workflow** button under
  Actions.
- On a **public** repository, Actions minutes are free. On a private one, a
  10-minute schedule uses roughly 4,500 minutes a month — make the repo public
  or lengthen the `cron` interval.
- To change the cadence, edit the `cron` line in the workflow.

---

## URL parameters

| Parameter       | Effect                                                              |
|-----------------|---------------------------------------------------------------------|
| `?kiosk=1`      | Unattended display: hides controls and the cursor, keeps the screen awake, reloads every 6 hours |
| `?theme=dark`   | `dark` (default) or `light`                                         |
| `?city=Toronto` | City key from `config.js` (Toronto is the only one defined)         |
| `?ticker=0`     | Hide the headline ticker                                            |
| `?markets=0`    | Hide the market ticker tape and the CAD/USD and Bitcoin figures     |
| `?demo=1`       | Clearly labelled sample data for development and testing            |
| `?rotate=20`    | Seconds per story (5–120)                                           |
| `?clock=24`     | 24-hour clock (`12` for a.m./p.m.)                                  |
| `?intro=0`      | Skip the welcome video (`?intro=1` forces it to play)               |

Combine them: `https://live.6wire.ca/?kiosk=1&theme=dark&rotate=20`

**Keyboard:** `F` full screen · `S` settings · `←` `→` stories · `Space` pause
stories · `T` pause ticker.

Settings chosen in the on-screen dialog are saved in that browser only.

---

## Data sources and licences

Only headlines, a short summary, the publisher's name, the time and a link back
are stored — never article bodies. Each panel credits its source on screen.

| Panel | Source | How it is fetched | Terms |
|-------|--------|-------------------|-------|
| News | 6Wire's own feed (`6wire.ca`) | Actions → `data/news.json` | Own content; images shown |
| News | City of Toronto news releases | Actions | Open Government Licence – Toronto |
| News | Ontario Newsroom | Actions | © King's Printer for Ontario; public RSS |
| News | Government of Canada news | Actions | Open Government Licence – Canada |
| News | CBC RSS (Toronto, Canada, World, Business, Technology, Sports) | Actions | Public RSS; only items CBC marks "Syndication Allowed" are kept; headline + summary + link, **no images** |
| Weather | [Open-Meteo](https://open-meteo.com) | Browser, direct | CC BY 4.0. Free tier is for **non-commercial** use |
| Weather alerts | [Environment and Climate Change Canada](https://weather.gc.ca) | Actions → `data/alerts.json` | ECCC data servers end-use licence |
| Air quality | Open-Meteo Air Quality API | Browser, direct | CC BY 4.0. US AQI scale — not ECCC's AQHI |
| TTC alerts | TTC GTFS-Realtime alerts | Actions → `data/transit.json` | Open Government Licence – Toronto |
| GO Transit alerts | [Metrolinx Open API](https://api.openmetrolinx.com/OpenDataAPI/) | Actions (needs key) | Metrolinx Open Data licence |
| Road closures | City of Toronto road restrictions | Actions | Open Government Licence – Toronto |
| CAD/USD | [Bank of Canada Valet API](https://www.bankofcanada.ca/valet/docs) | Actions → `data/markets.json` | Bank of Canada terms; daily average rate |
| Bitcoin | [CoinGecko](https://www.coingecko.com) public API | Actions | Attribution required (shown on the tile) |
| Market ticker tape | [TradingView](https://www.tradingview.com/widget-docs/) ticker tape widget | Browser, framed in `tape.html` | TradingView widget terms; their branding must stay visible |
| Lake Ontario water temperature | [NOAA GLERL CoastWatch](https://coastwatch.glerl.noaa.gov/) GLSEA surface analysis | Actions → `data/lake.json` | Free to use and redistribute; satellite-derived, one value a day, may lag a day or two |
| Indices, gold, WTI (optional, not shown by default) | [Twelve Data](https://twelvedata.com) | Actions (needs key) | **Check your plan** — see below |

### Before you go public — three things to confirm

These are licence questions only the publisher of the site can settle:

1. **Index and commodity quotes.** Indexes and shares are now shown by the
   TradingView ticker tape, which TradingView supplies under its own terms. The
   dashboard's own figures are only CAD/USD and Bitcoin. The notes below apply
   if you add index tiles back to `markets.instruments`. S&P/TSX, S&P 500,
   NASDAQ and Dow Jones index values are licensed data. Free API tiers generally permit personal use, not
   public redistribution. The Twelve Data adapter is wired up and waiting for a
   key, but **confirm your plan allows public display** before adding one — or
   swap in a provider that does. Until then those tiles honestly read
   "Unavailable". All market figures are labelled *Delayed data*; nothing on the
   dashboard claims to be real-time.
2. **Third-party news feeds.** The CBC feeds are public RSS and the collector
   honours CBC's per-item syndication flag, but RSS terms are generally written
   for personal, non-commercial readers. If 6Wire Live is, or becomes, a
   commercial service, get permission or remove those entries from
   `news.feeds` in `config.js` (one line each). Images are off for every feed
   except 6Wire's own; set `images: true` only where you hold the rights.
3. **Open-Meteo.** The free API is for non-commercial use. A commercial
   deployment needs their paid plan (same API, different host — change
   `weather.endpoint` in `config.js` and proxy the key; never put it in the
   browser).

---

## Secrets

API keys live in **Settings → Secrets and variables → Actions → New repository
secret**. They are read only by the collector inside GitHub Actions. They are
never written to `data/`, never sent to the browser, and are scrubbed from log
output.

| Secret | Used for | Without it |
|--------|----------|------------|
| `TWELVEDATA_API_KEY` | S&P/TSX, S&P 500, NASDAQ, Dow, gold, WTI | Those tiles show "Unavailable" |
| `METROLINX_API_KEY`  | GO Transit service alerts ([request a key](https://api.openmetrolinx.com/OpenDataAPI/)) | Panel shows "GO Transit service alerts unavailable" |

**Never** put a key in `config.js` or anywhere under `assets/` — everything
there is public. If a future source needs a key at request time from the
browser, put a small server-side proxy (for example a Cloudflare Worker) in
front of it.

To test with keys locally:

```bash
TWELVEDATA_API_KEY=... METROLINX_API_KEY=... node scripts/collect.mjs
```

---

## Configuration

Everything lives in [`config.js`](config.js), shared by the browser and the
collector:

| Section | What you can change |
|---------|---------------------|
| `site` | Names, taglines, URLs, collector User-Agent |
| `cities` | Coordinates, time zone and ECCC alert feed per city |
| `display` | Default theme, 12/24-hour clock, kiosk reload interval |
| `news` | Rotation seconds, refresh and stale thresholds, categories, **the feed list** |
| `weather` | Refresh interval, stale threshold, endpoint |
| `markets` | Instruments, symbols, provider per instrument, quota throttle |
| `transit` | Feed URLs, paging speed, highlighted roads |
| `ticker` | Speed, number of headlines |
| `modules` | Optional modules on/off |

### Adding a news feed

```js
{
  id: 'my-feed', name: 'Publisher Name', homepage: 'https://example.ca',
  url: 'https://example.ca/rss.xml',
  category: 'toronto',   // toronto | ontario | canada | world | business | technology | sports
  images: false,         // true only if you may display their images
  max: 5,                // stories per run
},
```

RSS 2.0 and Atom are both supported. Run `node scripts/collect.mjs news` to
test it.

---

## How it works

```
                 GitHub Actions (every ~10 min)
   RSS / Atom ─┐
   ECCC alerts ─┤   scripts/collect.mjs   ──►  data/news.json
   TTC GTFS-RT ─┤   (keys from Secrets)        data/alerts.json     ──►  GitHub Pages
   Metrolinx   ─┤                              data/transit.json         live.6wire.ca
   Road closures┤                              data/markets.json              │
   BoC / CoinGecko / Twelve Data ┘                                            ▼
                                                                         the browser
   Open-Meteo (weather, air quality) ─────────── direct, CORS-enabled ───────►┘
```

**Why a collector?** Most of these sources do not send CORS headers, some need
keys, and one (TTC) is binary protobuf. Collecting server-side also means a
wall of screens makes one request to a feed, not one per screen.

**Independence.** Each panel is a module with its own load → render → schedule
loop ([`assets/js/core/data.js`](assets/js/core/data.js)). One failing never
affects another. Each module gets, for free:

- **Local cache** — the last good payload is kept in `localStorage` and painted
  immediately on load.
- **Retry backoff** — 20 s, 40 s, 80 s … capped at 15 min, with jitter.
- **Freshness** — status shows "Updated 3 min ago", measured from the timestamp
  *inside* the data, not from when the browser fetched it.
- **Stale warnings** — amber "Stale — last updated 2 h ago" past the threshold.
- **Offline fallback** — "Offline — saved 12 min ago"; a service worker also
  keeps the app shell and last data available with no network.
- **Loading indicators** and **source attribution** in every panel.

The collector applies the same rule per source: if one feed fails, its last
good items are carried forward with their original timestamps, and the other
sources are unaffected. It never fabricates data — a missing market quote is
published as `"status": "unavailable"`.

**Honesty rules built in**

- Delayed quotes are labelled delayed; a quote older than the threshold is
  dimmed and marked "Stale".
- "No official weather alerts in effect" is shown only when the alert feed is
  current. If it is stale, the panel says so and points to weather.gc.ca.
- A transit source that is down is listed as unavailable rather than silently
  omitted, so an empty list is never mistaken for "all clear".

**Security.** A strict Content-Security-Policy allows only this site's own
scripts and styles, plus two frame sources: the welcome video player and
`tape.html`. The TradingView widget needs inline styles and its own frame, so
it runs inside `tape.html` under a separate, looser policy and never executes
in the dashboard page itself. Feed text is always inserted as text, never as HTML, and
only `http(s)` links are made clickable.

**Main screen sources.** The rotating main screen shows only stories from the
feeds listed in `news.mainSources` in `config.js` (by default `['6wire']`, the
6wire.ca feed, newest first, up to 25 stories from the last 7 days). Every other
feed supplies the ticker only. If the main sources have no stories at all, the
main screen falls back to the other feeds instead of going blank. Set
`mainSources: []` to rotate stories from every feed.

**Welcome video.** When the page opens, the YouTube video set in `intro` in
`config.js` plays in the story area (the large top-left panel) once per browser session,
then closes itself so the stories take over. The rest of the dashboard stays
visible while it plays.
Browsers do not let a page start a video with sound, so it starts muted with a
"Turn sound on" button; Skip or Escape closes it. It is not shown in demo mode,
offline, or when the viewer has asked for reduced motion.

This is one of two third-party embeds on the site. It uses YouTube's
privacy-enhanced player (`youtube-nocookie.com`), and the player is only
created when the video will actually play, so nothing is requested from YouTube
otherwise. While it plays, YouTube receives the viewer's IP address and may
store data in the browser, under Google's terms. Set `intro.enabled: false` to
remove it, or use `?intro=0` on a single screen.

**Market ticker tape.** The strip under the header is TradingView's ticker tape
widget, with the symbols listed in `markets.tape.symbols` in `config.js`. It
is loaded only when markets are shown, the browser is online and the page is
not in demo mode. While it is shown, TradingView receives the viewer's IP
address and serves its own scripts and data, under TradingView's terms. Turn it
off with `markets.tape.enabled: false`, the "Show markets" setting, or
`?markets=0` on a single screen. CAD/USD (Bank of Canada) and Bitcoin
(CoinGecko) are collected by the workflow and shown in the weather panel.

---

## Running a screen (kiosk)

Use `https://live.6wire.ca/?kiosk=1`.

Browsers will not enter full screen without a user gesture, so launch the
browser itself in kiosk mode:

```bash
# Chrome / Chromium / Edge (Windows, macOS, Linux, Raspberry Pi)
chromium --kiosk --noerrdialogs --disable-infobars "https://live.6wire.ca/?kiosk=1"
```

- **Smart TVs / signage players:** set the URL above as the start page.
- **Tablets:** "Add to Home Screen" — the web app manifest opens it full screen.
- The layout targets 16:9 and scales automatically: 1920×1080 renders at a 16 px
  base, 3840×2160 at 32 px. Other aspect ratios fit without cropping.
- Kiosk mode requests a screen wake lock and reloads itself every 6 hours
  (after checking the site is reachable) to pick up new releases.

---

## Accessibility

- Keyboard operable throughout; visible focus; skip link.
- The ticker has a pause button and pauses on hover. Story rotation has
  previous / pause / next controls.
- `prefers-reduced-motion` is respected: the ticker stops scrolling and swaps
  headlines in place; transitions are removed.
- Colour is never the only signal — market moves carry ▲ ▼ arrows and spoken
  labels; states carry text.
- High-contrast type, tabular numerals, and a true minus sign for temperatures.

---

## Adding a module

Planned modules are listed in
[`assets/js/modules/registry.js`](assets/js/modules/registry.js): Toronto
sports scores, public webcams, electricity demand, community events, election
results. Air quality ([`air-quality.js`](assets/js/modules/air-quality.js))
and Lake Ontario water temperature ([`lake.js`](assets/js/modules/lake.js))
are built and enabled as working examples.

1. Create `assets/js/modules/<name>.js` exporting `start()`.
2. Call `createModule({ id, root, label, intervalMs, staleMs, load, render })`.
3. If the source needs a key or blocks browsers, add a task to
   `scripts/collect.mjs` that writes `data/<name>.json`.
4. Register it in `registry.js` and switch it on in `config.js → modules`.
5. If the browser calls a new host directly, add it to `connect-src` in the
   CSP `<meta>` tag in `index.html`.

---

## Repository layout

```
index.html                 Dashboard page
404.html                   Not-found page
config.js                  All configuration (public values only)
sw.js                      Service worker (offline fallback)
manifest.webmanifest       Install / full-screen metadata
CNAME                      live.6wire.ca
assets/
  css/base.css             Fonts, colour tokens, reset, shared controls
  css/dashboard.css        Layout and components, mobile layout
  css/error.css            404 page
  fonts/                   Inter + Montserrat (self-hosted, OFL)
  images/                  6WIRE logo (dark/light), favicon, app icon
  js/main.js               Entry point
  js/core/                 options, data (cache/retry/modules), time, dom + icons
  js/modules/              clock, news, weather, markets, transit, ticker,
                           settings, air-quality, registry
  js/lib/qr.js             QR code generator
data/
  *.json                   Seed data; regenerated on every deploy
  demo/*.json              Sample data for ?demo=1
scripts/
  collect.mjs              Data collector
  lib/feed.mjs             RSS / Atom reader
  lib/gtfsrt.mjs           GTFS-Realtime alerts decoder
  make-demo-data.mjs       Regenerates data/demo/
  serve.mjs                Local static server
.github/workflows/deploy.yml   Collect + deploy
```

---

## Troubleshooting

| Symptom | Likely cause |
|---------|--------------|
| Everything says "Stale" | The scheduled workflow has not run. Check the **Actions** tab; re-enable the workflow if GitHub paused it. |
| Market tiles say "Unavailable / No source configured" | `TWELVEDATA_API_KEY` is not set, or the plan does not include that symbol (see the collector log). |
| A market tile says "Source error" | The provider rejected the symbol. Adjust `symbol` in `config.js → markets.instruments`. |
| GO pill is dashed and grey | `METROLINX_API_KEY` is not set. |
| A news feed shows 0 stories | See the "Collect data" step log. Some publishers' CDNs stall unusual User-Agents — keep `site.userAgent` a plain token. |
| Page loads but is unstyled / blank on a sub-path | The site is built for a domain root. Keep the custom domain, or change the absolute paths in `404.html`. |
| Custom domain shows a certificate warning | DNS has not propagated or HTTPS is still being issued. Wait, then tick **Enforce HTTPS**. |
| Old version still showing on a screen | The service worker serves the cached shell first and updates in the background — reload once more, or wait for the kiosk auto-reload. |

---

## Licence

Code: [MIT](LICENSE). The 6Wire name, wordmark and logos are not covered by the
MIT licence. Fonts: SIL OFL 1.1. Third-party data remains under its providers'
terms.

*Stay wired.*
