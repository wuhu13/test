// JLIJI source for HentaiPark
// Best-effort DOM adapter; site markup may change.
const BASE = 'https://www.jliji.com';
const ALLOWED_IMAGE_HOSTS = ['www.jliji.com', 'jliji.com', 'cdn.jliji.com'];

function absUrl(value, base = BASE) {
  if (!value) return '';
  try {
    const u = new URL(value, base);
    if (u.protocol !== 'https:' || u.username || u.password) return '';
    if (!ALLOWED_IMAGE_HOSTS.some(h => u.hostname === h || u.hostname.endsWith('.' + h))) return '';
    return u.href;
  } catch (_) { return ''; }
}
function cleanText(node) {
  return node ? Park.html.text(node).replace(/\s+/g, ' ').trim() : '';
}
function workIdFromUrl(value) {
  const m = String(value || '').match(/\/set\/(\d+)/);
  return m ? m[1] : '';
}
function itemFromAnchor(a) {
  const id = workIdFromUrl(a.href || a.getAttribute('href'));
  if (!id) return null;
  const box = a.closest('article, .gallery, .set, .item, li, .col, [class*="gallery"], [class*="set"]') || a;
  const img = a.querySelector('img') || box.querySelector('img');
  const titleNode = box.querySelector('h2,h3,h4,.title,[class*="title"]') || a;
  const title = cleanText(titleNode) || cleanText(img) || 'JLIJI set ' + id;
  const cover = absUrl(img && (img.getAttribute('data-src') || img.getAttribute('data-lazy-src') || img.getAttribute('src')), a.href || BASE);
  return { id, title, cover, url: BASE + '/set/' + id, mediaKind: 'comic' };
}
function extractItems(doc) {
  const seen = new Set(), items = [];
  for (const a of doc.querySelectorAll('a[href*="/set/"]')) {
    const item = itemFromAnchor(a);
    if (!item || seen.has(item.id)) continue;
    seen.add(item.id);
    items.push(item);
  }
  return items;
}
function extractGalleryImages(doc, pageUrl) {
  const out = [], seen = new Set();
  // JLIJI set pages expose each gallery image as a linked image.
  for (const a of doc.querySelectorAll('a[href]')) {
    const img = a.querySelector('img');
    const href = absUrl(a.getAttribute('href'), pageUrl);
    const src = absUrl(img && (img.getAttribute('data-src') || img.getAttribute('data-lazy-src') || img.getAttribute('src')), pageUrl);
    const candidate = href && /\.(jpe?g|png|webp|gif)(?:[?#]|$)/i.test(href) ? href : src;
    if (candidate && !seen.has(candidate)) {
      seen.add(candidate);
      out.push(candidate);
    }
  }
  // Fallback for layouts where gallery images are not wrapped in anchors.
  if (!out.length) {
    for (const img of doc.querySelectorAll('img')) {
      const src = absUrl(img.getAttribute('data-src') || img.getAttribute('data-lazy-src') || img.getAttribute('src'), pageUrl);
      if (src && /\.(jpe?g|png|webp|gif)(?:[?#]|$)/i.test(src) && !seen.has(src)) {
        seen.add(src); out.push(src);
      }
    }
  }
  return out;
}

Park.register({
  key: 'jliji',
  name: 'JLIJI',
  version: '0.1.0',
  minAppVersion: '0.9.2',
  type: 'comic',
  category: 'gallery',
  description: 'JLIJI 图片套图浏览（第三方适配）',
  homepage: BASE,
  domains: ['jliji.com', 'cdn.jliji.com'],
  linkPatterns: ['jliji\\.com/set/(\\d+)'],
  idPattern: '^\\d+$',
  imageHeaders: { Referer: BASE + '/' },
  browseLayout: 'grid',
  defaultFeed: 'newest',
  feeds: [
    { key: 'newest', label: '最新' },
    { key: 'trending', label: '热门' },
    { key: 'popular', label: '最受欢迎' }
  ],

  async feed(key, { page = 1 } = {}) {
    const p = Math.max(1, Number(page) || 1);
    const paths = {
      newest: p === 1 ? '/' : '/?page=' + p,
      trending: '/?sort=trending&page=' + p,
      popular: '/?sort=popular&page=' + p
    };
    const url = BASE + (paths[key] || paths.newest);
    const doc = Park.html.parse(await this.http.text(url));
    const items = extractItems(doc);
    const next = [...doc.querySelectorAll('a[href]')].some(a =>
      /next|下一页/i.test(cleanText(a)) || /[?&]page=(\d+)/.test(a.href || '') &&
      Number(((a.href || '').match(/[?&]page=(\d+)/) || [])[1]) > p
    );
    return { items, page: p, hasNext: next };
  },

  async search({ keyword, page = 1 } = {}) {
    const p = Math.max(1, Number(page) || 1);
    const url = BASE + '/?search=' + encodeURIComponent(String(keyword || '').trim()) + '&page=' + p;
    const doc = Park.html.parse(await this.http.text(url));
    return { items: extractItems(doc), page: p, hasNext: [...doc.querySelectorAll('a[href]')].some(a => /next|下一页/i.test(cleanText(a))) };
  },

  async detail(id) {
    const safeId = String(id || '').match(/^\d+$/)?.[0];
    if (!safeId) throw new Error('Invalid JLIJI set ID');
    const url = BASE + '/set/' + safeId;
    const doc = Park.html.parse(await this.http.text(url));
    const title = cleanText(doc.querySelector('h1')) || 'JLIJI set ' + safeId;
    const images = extractGalleryImages(doc, url);
    const countText = cleanText(doc.body);
    const countMatch = countText.match(/(\d+)\s*\/\s*(\d+)\s*images/i);
    return {
      id: safeId, title, url, cover: images[0] || '',
      mediaKind: 'comic',
      pages: countMatch ? Number(countMatch[2]) : images.length,
      description: '',
      chapters: null,
      singleChapterId: 'gallery'
    };
  },

  async chapter(id, chapterId) {
    const safeId = String(id || '').match(/^\d+$/)?.[0];
    if (!safeId) throw new Error('Invalid JLIJI set ID');
    const url = BASE + '/set/' + safeId;
    const doc = Park.html.parse(await this.http.text(url));
    const images = extractGalleryImages(doc, url);
    if (!images.length) throw new Error('No gallery images found; the JLIJI page structure may have changed or requires access confirmation.');
    return { pages: images.map(url => ({ url, headers: { Referer: url } })) };
  },

  async random() {
    const result = await this.feed('newest', { page: 1 });
    if (!result.items.length) throw new Error('No JLIJI works found');
    return result.items[Math.floor(Math.random() * result.items.length)].id;
  }
});
