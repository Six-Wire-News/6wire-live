/** DOM helpers and the inline icon set (original artwork, stroke-based). */

/**
 * h('p', { class: 'x', dataset: { a: 1 } }, 'text', childNode)
 * Strings are always inserted as text, never as HTML — feed content is untrusted.
 */
export function h(tagName, props = {}, ...children) {
  const el = document.createElement(tagName);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key === 'dataset') Object.assign(el.dataset, value);
    else if (key === 'html') el.innerHTML = value;         // only ever used with our own icon markup
    else if (key in el && typeof value !== 'string') el[key] = value;
    else el.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

/** Only http(s) links from feeds are ever made clickable. */
export function safeHref(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch {
    return null;
  }
}

export function hostOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}

const svg = (body, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"${extra}>${body}</svg>`;

export const ICONS = {
  fullscreen: svg('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
  exitFullscreen: svg('<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>'),
  settings: svg('<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>'),
  close: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
  pause: svg('<path d="M8 5v14M16 5v14"/>', ' stroke-width="3"'),
  play: svg('<path d="M7 4.500v15l12-7.500z" fill="currentColor"/>'),
  video: svg('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M10 9v6l5-3z" fill="currentColor"/>'),
  prev: svg('<path d="M15 5l-7 7 7 7"/>'),
  next: svg('<path d="M9 5l7 7-7 7"/>'),
  alert: svg('<path d="M12 3.500L2.500 20h19z"/><path d="M12 10v4.500M12 17.500v.010"/>'),
};

/* Weather icons, 48×48, drawn for legibility across a room. */
const wx = (body) => `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;
const SUN = '<circle cx="24" cy="24" r="8" stroke="#F59E0B"/><path stroke="#F59E0B" d="M24 5v5M24 38v5M5 24h5M38 24h5M10.600 10.600l3.500 3.500M33.900 33.900l3.500 3.500M10.600 37.400l3.500-3.500M33.900 14.100l3.500-3.500"/>';
const MOON = '<path stroke="#94A0B4" d="M36 28.500A14 14 0 0 1 19.500 12 14 14 0 1 0 36 28.500z"/>';
const CLOUD = '<path d="M14 36h20a8 8 0 0 0 1.200-15.900A11 11 0 0 0 14 22.500 6.800 6.800 0 0 0 14 36z"/>';
const CLOUD_HIGH = '<path d="M14 30h20a8 8 0 0 0 1.200-15.900A11 11 0 0 0 14 16.500 6.800 6.800 0 0 0 14 30z"/>';
const SMALL_SUN = '<circle cx="15" cy="15" r="5.500" stroke="#F59E0B"/><path stroke="#F59E0B" d="M15 3.500v3M3.500 15h3M6.900 6.900l2.100 2.100M23.100 6.900L21 9"/>';
const SMALL_MOON = '<path stroke="#94A0B4" d="M21 14.500A8 8 0 0 1 11.500 5 8 8 0 1 0 21 14.500z"/>';
const LOW_CLOUD = '<path d="M17 39h18a7 7 0 0 0 1-13.900A10 10 0 0 0 17 27a6 6 0 0 0 0 12z"/>';

export const WEATHER_ICONS = {
  clear: wx(SUN),
  'clear-night': wx(MOON),
  partly: wx(SMALL_SUN + LOW_CLOUD),
  'partly-night': wx(SMALL_MOON + LOW_CLOUD),
  cloudy: wx(CLOUD),
  fog: wx(`${CLOUD_HIGH}<path stroke="#94A0B4" d="M10 37h28M15 43h18"/>`),
  drizzle: wx(`${CLOUD_HIGH}<path stroke="#38BDF8" d="M18 36v2M24 38v2M30 36v2"/>`),
  rain: wx(`${CLOUD_HIGH}<path stroke="#38BDF8" d="M18 35l-2 6M25 35l-2 6M32 35l-2 6"/>`),
  sleet: wx(`${CLOUD_HIGH}<path stroke="#38BDF8" d="M18 35l-2 6M32 35l-2 6"/><path stroke="#BAE6FD" d="M24 37v.010M24 42v.010" stroke-width="4"/>`),
  snow: wx(`${CLOUD_HIGH}<path stroke="#BAE6FD" stroke-width="4" d="M17 37v.010M24 40v.010M31 37v.010M20.500 43v.010M27.500 43v.010"/>`),
  thunder: wx(`${CLOUD_HIGH}<path stroke="#F59E0B" d="M25 32l-5 7h6l-3 6"/>`),
};

/** WMO weather interpretation codes (as used by Open-Meteo) -> label + icon. */
export function describeWeather(code, isDay = true) {
  const night = !isDay;
  const table = {
    0: ['Clear', night ? 'clear-night' : 'clear'],
    1: [night ? 'Mainly clear' : 'Mainly sunny', night ? 'clear-night' : 'clear'],
    2: ['Partly cloudy', night ? 'partly-night' : 'partly'],
    3: ['Overcast', 'cloudy'],
    45: ['Fog', 'fog'], 48: ['Freezing fog', 'fog'],
    51: ['Light drizzle', 'drizzle'], 53: ['Drizzle', 'drizzle'], 55: ['Heavy drizzle', 'drizzle'],
    56: ['Freezing drizzle', 'sleet'], 57: ['Freezing drizzle', 'sleet'],
    61: ['Light rain', 'rain'], 63: ['Rain', 'rain'], 65: ['Heavy rain', 'rain'],
    66: ['Freezing rain', 'sleet'], 67: ['Heavy freezing rain', 'sleet'],
    71: ['Light snow', 'snow'], 73: ['Snow', 'snow'], 75: ['Heavy snow', 'snow'], 77: ['Snow grains', 'snow'],
    80: ['Light showers', 'rain'], 81: ['Showers', 'rain'], 82: ['Heavy showers', 'rain'],
    85: ['Flurries', 'snow'], 86: ['Snow squalls', 'snow'],
    95: ['Thunderstorm', 'thunder'], 96: ['Thunderstorm, hail', 'thunder'], 99: ['Severe thunderstorm', 'thunder'],
  };
  const [label, icon] = table[code] || ['—', 'cloudy'];
  return { label, icon: WEATHER_ICONS[icon] };
}
