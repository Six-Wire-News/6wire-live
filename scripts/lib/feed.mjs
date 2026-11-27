/**
 * Minimal, dependency-free RSS 2.0 / Atom reader.
 * It extracts only what the dashboard is allowed to show: headline, a short
 * plain-text summary, link, date, categories and (optionally) one image URL.
 */

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' };

export function decodeEntities(text = '') {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code) => {
    if (code[0] === '#') {
      const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '';
    }
    return ENTITIES[code.toLowerCase()] ?? match;
  });
}

/** Raw inner text of the first <tag> in a block (CDATA unwrapped, entities decoded once). */
function tag(block, name) {
  const re = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i');
  const m = block.match(re);
  if (!m) return '';
  const raw = m[1].trim();
  const cdata = raw.match(/^<!\[CDATA\[([\s\S]*?)\]\]>$/);
  return cdata ? cdata[1] : decodeEntities(raw);
}

function allTags(block, name) {
  const re = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'gi');
  return [...block.matchAll(re)].map((m) => decodeEntities(m[1].replace(/^<!\[CDATA\[|\]\]>$/g, '').trim()));
}

function attr(block, name, attribute) {
  const re = new RegExp(`<${name}\\s[^>]*?${attribute}\\s*=\\s*["']([^"']+)["']`, 'i');
  const m = block.match(re);
  return m ? decodeEntities(m[1]) : '';
}

/** HTML fragment -> clean single-line plain text. */
export function toPlainText(html = '') {
  return decodeEntities(
    html
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function truncate(text, max) {
  const clean = text.replace(/\s*\[(…|\.\.\.)\]\s*$/, '…');
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const space = cut.lastIndexOf(' ');
  return `${cut.slice(0, space > max * 0.6 ? space : max).replace(/[\s,;:.–—-]+$/, '')}…`;
}

export function safeUrl(url) {
  try {
    const u = new URL(String(url).trim());
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : '';
  } catch {
    return '';
  }
}

function firstImage(block, description) {
  const candidates = [
    attr(block, 'media:content', 'url'),
    block.match(/<enclosure\s[^>]*type=["']image\/[^>]*>/i) ? attr(block, 'enclosure', 'url') : '',
    (description.match(/<img\s[^>]*src=["']([^"']+)["']/i) || [])[1] || '',
    attr(block, 'media:thumbnail', 'url'),
  ];
  for (const c of candidates) {
    const url = safeUrl(decodeEntities(c));
    if (url.startsWith('https://')) return url;
  }
  return '';
}

export function parseFeed(xml) {
  const isAtom = /<feed[\s>]/i.test(xml) && !/<rss[\s>]/i.test(xml);
  const blocks = [...xml.matchAll(isAtom ? /<entry[\s>][\s\S]*?<\/entry>/gi : /<item[\s>][\s\S]*?<\/item>/gi)].map((m) => m[0]);

  return blocks.map((block) => {
    const description = tag(block, 'description') || tag(block, 'summary') || tag(block, 'content');
    let link = '';
    if (isAtom) {
      link = attr(block, 'link(?![^>]*rel=["\'](?:self|related|enclosure)["\'])', 'href') || attr(block, 'link', 'href');
    } else {
      link = tag(block, 'link') || attr(block, 'link', 'href');
    }
    const date = tag(block, 'pubDate') || tag(block, 'published') || tag(block, 'updated') || tag(block, 'dc:date');
    const time = Date.parse(date);
    return {
      title: toPlainText(tag(block, 'title')),
      summary: toPlainText(description),
      url: safeUrl(link),
      published: Number.isFinite(time) ? new Date(time).toISOString() : null,
      categories: [...allTags(block, 'category'), attr(block, 'category', 'term')].filter(Boolean).map((c) => toPlainText(c).toLowerCase()),
      rights: tag(block, 'dc:rights'),
      image: firstImage(block, description),
      guid: tag(block, 'guid') || tag(block, 'id') || link,
    };
  });
}
