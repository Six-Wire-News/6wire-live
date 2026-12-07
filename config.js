/**
 * 6Wire Live — configuration.
 *
 * This single file is shared by the browser dashboard and by the Node data
 * collector (scripts/collect.mjs). It must only ever contain PUBLIC values.
 * API keys belong in GitHub Actions Secrets (see README) — never in here.
 */

export const CONFIG = {
  site: {
    name: '6Wire Live',
    wordmark: '6WIRE',
    tagline: 'Your city. Connected.',
    secondaryTagline: 'Stay wired.',
    url: 'https://live.6wire.ca',
    home: 'https://www.6wire.ca',
    locale: 'en-CA',
    // Sent as the User-Agent by the collector so feed owners can identify us.
    // Keep it a plain product token: some publishers' CDNs stall requests whose
    // User-Agent contains a URL.
    userAgent: '6WireLive/1.0',
  },

  /* ------------------------------------------------------------------ */
  /* Cities (?city=Toronto). Add an entry to support another city.       */
  /* ------------------------------------------------------------------ */
  defaultCity: 'toronto',
  cities: {
    toronto: {
      name: 'Toronto',
      region: 'Ontario',
      latitude: 43.6532,
      longitude: -79.3832,
      timezone: 'America/Toronto',
      // Environment and Climate Change Canada public alert feed (Atom).
      ecccAlertFeed: 'https://weather.gc.ca/rss/battleboard/on61_e.xml',
      ecccAlertPage: 'https://weather.gc.ca/warnings/report_e.html?on61',
      // Point on the lake, just off the waterfront, used for the water temperature.
      lake: { name: 'Lake Ontario', latitude: 43.60, longitude: -79.35 },
    },
  },

  /* ------------------------------------------------------------------ */
  /* Display defaults (each can be changed in Settings or by URL param)   */
  /* ------------------------------------------------------------------ */
  display: {
    theme: 'dark',          // 'dark' | 'light'
    clock24h: false,
    kioskReloadHours: 6,    // kiosk screens reload themselves to pick up new builds
  },

  /* ------------------------------------------------------------------ */
  /* News                                                                 */
  /* ------------------------------------------------------------------ */
  news: {
    rotateSeconds: 15,
    refreshMinutes: 5,      // how often the browser re-reads data/news.json
    staleMinutes: 45,       // older than this => "stale" warning
    maxAgeHours: 72,        // collector drops stories older than this
    maxItems: 50,
    // The main screen rotates ONLY stories from these feed ids; every other
    // feed supplies the ticker. If these feeds have nothing at all, the main
    // screen falls back to the other sources rather than going blank.
    // Use [] to rotate stories from every feed.
    mainSources: ['6wire'],
    // Feeds left out inside the Android app, which carries advertising: their
    // terms allow non-commercial use only. Matched by the start of the feed id.
    appExcludeSources: ['cbc-'],
    summaryLength: 260,
    showQr: true,
    categories: [
      { id: 'toronto', label: 'Toronto' },
      { id: 'ontario', label: 'Ontario' },
      { id: 'canada', label: 'Canada' },
      { id: 'world', label: 'World' },
      { id: 'business', label: 'Business' },
      { id: 'technology', label: 'Technology' },
      { id: 'sports', label: 'Sports' },
    ],
    /**
     * RSS / Atom feeds read by the collector.
     *
     *  images   — true ONLY when you hold the right to display the feed's
     *             images. When false the story is shown as a typographic card.
     *  imageExclude — regular expression; matching image URLs are not used.
     *  max      — cap on stories taken from this feed per run.
     *  maxAgeHours — keep this feed's stories longer than news.maxAgeHours.
     *  requireSyndicationFlag — keep only items the publisher marks
     *             <dc:rights>Syndication Allowed</dc:rights>.
     *  categoryMap — map the feed's own item categories onto dashboard ones.
     *
     * Only headline, a short summary, publisher, time and a link back are ever
     * stored. Review each publisher's terms before enabling or adding a feed.
     */
    feeds: [
      {
        id: '6wire', name: '6Wire', homepage: 'https://www.6wire.ca',
        url: 'https://www.6wire.ca/feeds/posts/default?alt=rss',
        // Each post's featured image is shown (6Wire's own picture, with its
        // photo credit in the corner). `imageExclude: '<regex>'` can skip some.
        category: 'toronto', images: true, max: 25, maxAgeHours: 168, priority: true,
        categoryMap: { sports: 'sports', business: 'business', technology: 'technology', tech: 'technology', ontario: 'ontario', canada: 'canada', world: 'world' },
      },
      {
        id: 'city-toronto', name: 'City of Toronto', homepage: 'https://www.toronto.ca/news/',
        url: 'https://www.toronto.ca/news/feed/',
        category: 'toronto', images: false, max: 4,
      },
      {
        id: 'ontario-newsroom', name: 'Ontario Newsroom', homepage: 'https://news.ontario.ca',
        url: 'https://news.ontario.ca/newsroom/en/rss/allnews.rss',
        category: 'ontario', images: false, max: 4,
      },
      {
        id: 'canada-news', name: 'Government of Canada', homepage: 'https://www.canada.ca/en/news.html',
        url: 'https://api.io.canada.ca/io-server/gc/news/en/v2?sort=publishedDate&orderBy=desc&pick=20&format=atom',
        category: 'canada', images: false, max: 3,
      },
      {
        id: 'cbc-toronto', name: 'CBC Toronto', homepage: 'https://www.cbc.ca/news/canada/toronto',
        url: 'https://www.cbc.ca/webfeed/rss/rss-canada-toronto',
        category: 'toronto', images: false, max: 6, requireSyndicationFlag: true,
      },
      {
        id: 'cbc-canada', name: 'CBC News', homepage: 'https://www.cbc.ca/news/canada',
        url: 'https://www.cbc.ca/webfeed/rss/rss-canada',
        category: 'canada', images: false, max: 4, requireSyndicationFlag: true,
      },
      {
        id: 'cbc-world', name: 'CBC News', homepage: 'https://www.cbc.ca/news/world',
        url: 'https://www.cbc.ca/webfeed/rss/rss-world',
        category: 'world', images: false, max: 4, requireSyndicationFlag: true,
      },
      {
        id: 'cbc-business', name: 'CBC News', homepage: 'https://www.cbc.ca/news/business',
        url: 'https://www.cbc.ca/webfeed/rss/rss-business',
        category: 'business', images: false, max: 4, requireSyndicationFlag: true,
      },
      {
        id: 'cbc-technology', name: 'CBC News', homepage: 'https://www.cbc.ca/news/science',
        url: 'https://www.cbc.ca/webfeed/rss/rss-technology',
        category: 'technology', images: false, max: 4, requireSyndicationFlag: true,
      },
      {
        id: 'cbc-sports', name: 'CBC Sports', homepage: 'https://www.cbc.ca/sports',
        url: 'https://www.cbc.ca/webfeed/rss/rss-sports',
        category: 'sports', images: false, max: 4, requireSyndicationFlag: true,
      },
    ],
  },

  /* ------------------------------------------------------------------ */
  /* Weather — Open-Meteo (CC BY 4.0), fetched directly by the browser.   */
  /* ------------------------------------------------------------------ */
  weather: {
    refreshMinutes: 10,
    staleMinutes: 45,
    endpoint: 'https://api.open-meteo.com/v1/forecast',
    attribution: { name: 'Open-Meteo', url: 'https://open-meteo.com' },
    alerts: {
      refreshMinutes: 5,
      staleMinutes: 60,
      attribution: { name: 'Environment and Climate Change Canada', url: 'https://weather.gc.ca' },
    },
  },

  /* ------------------------------------------------------------------ */
  /* Markets                                                              */
  /* ------------------------------------------------------------------ */
  markets: {
    refreshMinutes: 5,
    staleMinutes: 90,
    // The collector re-queries the keyed provider at most this often, so the
    // free tier's daily quota is respected even though the workflow runs more
    // frequently.
    providerMinRefreshMinutes: 30,
    disclaimer: 'Market data is delayed and provided for information only — not for trading.',
    /**
     * provider:
     *   'boc'        — Bank of Canada Valet API (public, no key). Daily rate.
     *   'coingecko'  — CoinGecko public API (no key; attribution required).
     *   'twelvedata' — Twelve Data (needs the TWELVEDATA_API_KEY Actions secret
     *                  and a plan whose licence allows public display).
     * Without a working source an instrument shows "Unavailable" — the
     * dashboard never invents a price.
     *
     * session: 'tsx' | 'us' | 'fx-daily' | 'crypto' | 'commodity'
     */
    // Shown as two compact figures inside the weather panel. Indexes and
    // shares are covered by the ticker tape below the header.
    instruments: [
      { id: 'cadusd', label: 'CAD/USD',  name: 'Canadian dollar in US dollars', provider: 'boc',       symbol: 'FXCADUSD', session: 'fx-daily', decimals: 4, prefix: 'US$' },
      { id: 'btc',    label: 'BITCOIN',  name: 'Bitcoin (CAD)',                provider: 'coingecko',  symbol: 'bitcoin', currency: 'cad', session: 'crypto', decimals: 0, prefix: '$' },
    ],
    /**
     * Ticker tape under the header: a TradingView embed (third party). The
     * script and its data load from TradingView only when markets are shown;
     * it is skipped in demo mode and offline. Symbols use TradingView's
     * EXCHANGE:SYMBOL form.
     */
    tape: {
      enabled: true,
      script: 'https://widgets.tradingview-widget.com/w/en/tv-ticker-tape.js',
      symbols: [
        'TSX:TSX', 'TSX:TX60', 'FX:USDCAD', 'TVC:USOIL', 'TVC:GOLD', 'BITSTAMP:BTCUSD', 'FOREXCOM:SPXUSD',
        'TSX:RY', 'TSX:TD', 'TSX:BNS', 'TSX:BMO', 'TSX:CM', 'TSX:NA', 'TSX:MFC', 'TSX:SLF', 'TSX:IFC', 'TSX:POW',
        'TSX:BN', 'TSX:BAM', 'TSX:FFH', 'TSX:BIP', 'TSX:ENB', 'TSX:TRP', 'TSX:SU', 'TSX:CNQ', 'TSX:CVE', 'TSX:IMO',
        'TSX:PPL', 'TSX:TOU', 'TSX:CNR', 'TSX:CP', 'TSX:WCN', 'TSX:WSP', 'TSX:TRI', 'TSX:CAE', 'TSX:SHOP', 'TSX:CSU',
        'TSX:GIB.A', 'TSX:CLS', 'TSX:OTEX', 'TSX:RCI.B', 'TSX:BCE', 'TSX:T', 'TSX:AEM', 'TSX:ABX', 'TSX:WPM', 'TSX:FNV',
        'TSX:NTR', 'TSX:TECK.B', 'TSX:FM', 'TSX:K', 'TSX:CCO', 'TSX:ATD', 'TSX:L', 'TSX:DOL', 'TSX:MRU', 'TSX:WN',
        'TSX:QSR', 'TSX:MG', 'TSX:SAP', 'TSX:GIL', 'TSX:CTC.A', 'TSX:CCL.B', 'TSX:FTS', 'TSX:H', 'TSX:EMA', 'TSX:FSV',
      ],
    },
  },

  /* ------------------------------------------------------------------ */
  /* Lake water temperature — NOAA Great Lakes Surface Environmental      */
  /* Analysis (satellite-derived, one value a day). Collected by the      */
  /* workflow into data/lake.json.                                        */
  /* ------------------------------------------------------------------ */
  lake: {
    refreshMinutes: 30,
    staleHours: 96,         // the analysis is daily and can lag a day or two
    endpoint: 'https://apps.glerl.noaa.gov/erddap/griddap/GLSEA_ACSPO_GCS.csv',
    attribution: { name: 'NOAA GLERL CoastWatch', url: 'https://coastwatch.glerl.noaa.gov/' },
  },

  /* ------------------------------------------------------------------ */
  /* Traffic and transit                                                  */
  /* ------------------------------------------------------------------ */
  transit: {
    refreshMinutes: 3,
    staleMinutes: 40,
    pageSeconds: 9,
    ttc: {
      name: 'TTC',
      // GTFS-Realtime service alerts published through Toronto Open Data.
      url: 'https://bustime.ttc.ca/gtfsrt/alerts',
      homepage: 'https://www.ttc.ca/service-alerts',
      licence: 'Open Government Licence – Toronto',
    },
    go: {
      name: 'GO Transit',
      // Metrolinx Open Data API. Needs the METROLINX_API_KEY Actions secret.
      url: 'https://api.openmetrolinx.com/OpenDataAPI/api/V1/ServiceUpdate/ServiceAlert/All',
      homepage: 'https://www.gotransit.com/en/service-updates',
      licence: 'Metrolinx Open Data licence',
    },
    roads: {
      name: 'City of Toronto',
      url: 'https://secure.toronto.ca/opendata/cart/road_restrictions/v3?format=json',
      homepage: 'https://www.toronto.ca/services-payments/streets-parking-transportation/road-restrictions-closures/restrictions-map/',
      licence: 'Open Government Licence – Toronto',
      maxItems: 14,
      // Roads that always get top billing.
      highlight: ['gardiner', 'don valley'],
    },
  },

  /* ------------------------------------------------------------------ */
  /* Ticker                                                               */
  /* ------------------------------------------------------------------ */
  ticker: {
    enabled: true,
    pixelsPerSecond: 110,   // scaled with the display, so 4K reads the same
    maxHeadlines: 18,
    staticSeconds: 7,       // per item when reduced motion is requested
  },

  /* ------------------------------------------------------------------ */
  /* Optional modules — see assets/js/modules/registry.js                 */
  /* ------------------------------------------------------------------ */
  /* ------------------------------------------------------------------ */
  /* Sponsored video — short ads shown between top stories.               */
  /* Files live in assets/ads/ (MP4, H.264, 1920×1080, 15 s or less,      */
  /* 10 MB or less, designed to work without sound). Each one is shown    */
  /* with a "Sponsored" label and the advertiser's name. Nothing is       */
  /* loaded from the advertiser and no viewer data is collected.          */
  /* ------------------------------------------------------------------ */
  ads: {
    enabled: true,
    everyStories: 5,        // one ad after this many stories
    label: 'Sponsored',
    items: [
      {
        id: 'giftlist-news-15s',
        advertiser: 'Gift List',
        src: 'assets/ads/giftlist-news-15s.mp4',
        url: 'https://giftlist.ca',
        seconds: 15,
        starts: '',         // optional 'YYYY-MM-DD'; empty = already running
        ends: '',           // optional 'YYYY-MM-DD' (last day shown); empty = no end date
      },
    ],
  },

  /* ------------------------------------------------------------------ */
  /* Welcome video — plays once per browser session when the page opens.  */
  /* It is a YouTube embed (privacy-enhanced youtube-nocookie.com player); */
  /* nothing is requested from YouTube when this is disabled or skipped    */
  /* with ?intro=0. Browsers only allow it to start muted.                */
  /* ------------------------------------------------------------------ */
  intro: {
    enabled: true,
    youtubeId: 'tO0NnQi7yqQ',
    // A YouTube playlist ID (starts with "PL"). When set it replaces the single
    // video above: the playlist plays top to bottom, then stories take over.
    // Add or remove videos on YouTube and the dashboard follows; no deploy needed.
    playlistId: 'PLdY9aH13L4VU',
    playlistMaxVideos: 0,   // 0 = the whole playlist; 1 = only the first video, and so on
    title: 'Welcome to 6wire news',
    maxSeconds: 180,        // safety net per video: close even if the player never reports the end
  },

  modules: {
    airQuality: true,       // Open-Meteo air quality (shown in the weather panel)
    sportsScores: false,
    lakeTemperature: true,  // NOAA lake surface temperature (shown in the weather panel)
    webcams: false,
    electricityDemand: false,
    communityEvents: false,
    electionResults: false,
  },
};

export default CONFIG;
