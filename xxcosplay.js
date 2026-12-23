/* xxcosplay.com — HentaiPark gallery source
 * Official CosplayTele-style: type comic + category gallery,
 * detail.chapters = null, detail.thumbnails = [urls] → 预览网格
 * v1.0.0
 */
const BASE = 'https://xxcosplay.com';
const MEDIA = 'https://media.xxcosplay.com';

function txt(node) {
  return node ? Park.html.text(node).replace(/\s+/g, ' ').trim() : '';
}

function abs(value, base = BASE) {
  if (!value) return '';
  try {
    const u = new URL(String(value).trim(), base);
    if (u.protocol !== 'https:') return '';
    return u.href;
  } catch (_) { return ''; }
}

function albumInfo(value) {
  try {
    const u = new URL(value, BASE);
    if (!/^(www\.)?xxcosplay\.com$/i.test(u.hostname)) return null;
    // /albums/slug or /zh-CN/albums/slug
    const m = u.pathname.match(/\/albums\/([^/]+)\/?$/i);
    if (!m) return null;
    return { id: decodeURIComponent(m[1]), slug: decodeURIComponent(m[1]) };
  } catch (_) { return null; }
}

function isMediaUrl(url) {
  if (!url || !/^https:\/\//i.test(url)) return false;
  if (!/media\.xxcosplay\.com/i.test(url)) return false;
  if (/logo|avatar|icon|sprite|emoji/i.test(url)) return false;
  return /\.(jpe?g|png|webp|gif|avif)(?:[?#]|$)/i.test(url) || true;
}

/** List cards from homepage / search HTML. */
function extractCards(doc) {
  const out = [];
  const seen = new Set();
  for (const a of doc.querySelectorAll('a[href*="/albums/"]')) {
    const href = a.getAttribute('href') || a.href || '';
    const info = albumInfo(href);
    if (!info || seen.has(info.id)) continue;
    // skip tiny nav-only anchors without image
    const img = a.querySelector('img');
    if (!img && !a.querySelector('.skeleton')) continue;
    seen.add(info.id);
    const cover = abs(img && (img.getAttribute('src') || img.getAttribute('data-src')), BASE);
    let title = (img && img.getAttribute('alt')) || txt(a) || info.slug;
    title = title.replace(/\s+/g, ' ').trim();
    // alt sometimes "Artist cosplay album Title - Photo 1"
    title = title.replace(/\s*-\s*Photo\s+\d+\s*$/i, '').replace(/\s+cosplay album\s+/i, ' · ');
    out.push({
      id: info.id,
      title: title || info.slug,
      cover: cover || '',
      url: BASE + '/albums/' + encodeURIComponent(info.slug).replace(/%2F/gi, '/'),
      mediaKind: 'comic'
    });
  }
  return out;
}

function paginationHasNext(doc, page) {
  for (const a of doc.querySelectorAll('a[href]')) {
    const href = a.getAttribute('href') || '';
    const m = href.match(/[?&]page=(\d+)/);
    if (m && Number(m[1]) > page) return true;
  }
  return false;
}

/** Full-size ordered images from album lightbox block only. */
function extractAlbumImages(doc) {
  const out = [];
  const seen = new Set();
  const add = (raw) => {
    const u = abs(raw, BASE);
    if (!u || !isMediaUrl(u)) return;
    if (seen.has(u)) return;
    seen.add(u);
    out.push(u);
  };

  // Prefer lightbox gallery (main album images)
  const lightbox = doc.querySelector('[data-controller="lightbox"]');
  const root = lightbox || doc.querySelector('main') || doc.body || doc;
  for (const a of root.querySelectorAll('a[href], a[data-src]')) {
    add(a.getAttribute('data-src') || a.getAttribute('href'));
  }
  for (const img of root.querySelectorAll('img')) {
    add(img.getAttribute('data-src') || img.getAttribute('src'));
  }

  // If lightbox missing and we picked up related thumbs, fall back to og + numbered sequence only in lightbox-like columns
  if (!lightbox && out.length > 80) {
    // keep first continuous media.xxcosplay block only — already unique by URL
  }
  return out;
}

Park.register({
  key: 'xxcosplay',
  name: 'xxcosplay',
  version: '1.0.0',
  minAppVersion: '0.9.2',
  type: 'comic',
  category: 'gallery',
  description: 'xxcosplay Cosplay / 写真图集。官方 gallery 预览（chapters:null + thumbnails）。',
  homepage: BASE + '/',
  domains: ['xxcosplay.com', 'www.xxcosplay.com', 'media.xxcosplay.com'],
  language: 'en',
  network: { mode: 'browser', origin: BASE, vpnHint: true },
  imageHeaders: {
    Referer: BASE + '/',
    Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8'
  },
  browseLayout: 'grid',
  defaultFeed: 'newest',
  feeds: [
    { key: 'newest', label: '最新更新' },
    { key: 'artists', label: '模特列表' },
    { key: 'tags', label: '标签' }
  ],
  searchHint: '搜索模特或作品标题',
  linkPatterns: [
    'xxcosplay\\.com/(?:[a-z]{2}(?:-[A-Z]{2})?/)?albums/([^/]+)'
  ],
  idPattern: '^[\\w\\-%.]+$',
  BASE,

  async getDoc(url) {
    const response = await this.http.get(url);
    if (!response.ok) {
      if (response.status === 404) throw Park.error('NOT_FOUND', '页面不存在');
      throw Park.error('HTTP', '请求失败：' + response.status, { status: response.status });
    }
    if (!response.body) throw Park.error('PARSE', '页面为空');
    return Park.html.parse(response.body);
  },

  async feed(key, { page = 1 } = {}) {
    const p = Math.max(1, Math.floor(Number(page) || 1));
    let url;
    if (key === 'artists') {
      url = p <= 1 ? BASE + '/artists' : BASE + '/artists?page=' + p;
      const doc = await this.getDoc(url);
      // artist directory: links to /artists/slug — present as browse cards by name
      const items = [];
      const seen = new Set();
      for (const a of doc.querySelectorAll('a[href*="/artists/"]')) {
        const href = a.getAttribute('href') || '';
        const m = href.match(/\/artists\/([^/?#]+)/);
        if (!m) continue;
        const id = 'artist:' + decodeURIComponent(m[1]);
        if (seen.has(id)) continue;
        const name = txt(a);
        if (!name || name.length < 2) continue;
        seen.add(id);
        items.push({
          id,
          title: name,
          cover: '',
          url: BASE + '/artists/' + encodeURIComponent(m[1]),
          mediaKind: 'comic'
        });
      }
      return { items, page: p, hasNext: paginationHasNext(doc, p) || items.length >= 20 };
    }
    if (key === 'tags') {
      url = p <= 1 ? BASE + '/tags' : BASE + '/tags?page=' + p;
      const doc = await this.getDoc(url);
      const items = [];
      const seen = new Set();
      for (const a of doc.querySelectorAll('a[href*="/tags/"]')) {
        const href = a.getAttribute('href') || '';
        const m = href.match(/\/tags\/([^/?#]+)/);
        if (!m) continue;
        const id = 'tag:' + decodeURIComponent(m[1]);
        if (seen.has(id)) continue;
        const name = txt(a);
        if (!name) continue;
        seen.add(id);
        items.push({
          id,
          title: name,
          cover: '',
          url: BASE + '/tags/' + encodeURIComponent(m[1]),
          mediaKind: 'comic'
        });
      }
      return { items, page: p, hasNext: paginationHasNext(doc, p) || items.length >= 20 };
    }
    // newest albums
    url = p <= 1 ? BASE + '/' : BASE + '/?page=' + p;
    const doc = await this.getDoc(url);
    const items = extractCards(doc);
    return { items, page: p, hasNext: paginationHasNext(doc, p) || items.length >= 20 };
  },

  async search({ keyword, page = 1 } = {}) {
    const q = String(keyword || '').trim();
    const p = Math.max(1, Math.floor(Number(page) || 1));
    if (!q) return { items: [], page: p, hasNext: false };
    let url = BASE + '/search?q=' + encodeURIComponent(q);
    if (p > 1) url += '&page=' + p;
    const doc = await this.getDoc(url);
    const items = extractCards(doc);
    return { items, page: p, hasNext: paginationHasNext(doc, p) || items.length >= 20 };
  },

  async detail(id) {
    const raw = String(id || '').trim();
    if (!raw) throw Park.error('NOT_FOUND', '作品标识无效');

    // Artist / tag index pages: list their albums as a synthetic “work” is awkward;
    // resolve to first album list by opening the directory URL as a feed-like detail.
    if (raw.startsWith('artist:') || raw.startsWith('tag:')) {
      const kind = raw.startsWith('artist:') ? 'artists' : 'tags';
      const slug = raw.slice(raw.indexOf(':') + 1);
      const url = BASE + '/' + kind + '/' + encodeURIComponent(slug);
      const doc = await this.getDoc(url);
      const albums = extractCards(doc);
      const title = txt(doc.querySelector('h1')) || slug;
      const cover = (albums[0] && albums[0].cover) || '';
      // Expose album covers as thumbnails so user can open from preview context if client allows;
      // full reading still requires opening an album id.
      return {
        id: raw,
        title,
        cover,
        url,
        pages: albums.length,
        description: '共 ' + albums.length + ' 套图集（请从列表进入具体图集阅读）',
        authors: kind === 'artists' ? [slug] : [],
        chapters: null,
        thumbnails: albums.map((a) => a.cover).filter(Boolean)
      };
    }

    const url = BASE + '/albums/' + encodeURIComponent(raw);
    const doc = await this.getDoc(url);
    const images = extractAlbumImages(doc);
    if (!images.length) throw Park.error('PARSE', '未解析到图集图片');

    let title = txt(doc.querySelector('h1')) || txt(doc.querySelector('title')) || raw;
    title = title.replace(/\s*\|\s*xxcosplay\s*$/i, '').trim();
    const og = doc.querySelector('meta[property="og:image"]');
    const cover = abs(og && og.getAttribute('content'), BASE) || images[0];

    const authors = [];
    for (const a of doc.querySelectorAll('a[href*="/artists/"]')) {
      const name = txt(a);
      if (name && authors.indexOf(name) < 0) authors.push(name);
    }

    return {
      id: raw,
      title,
      cover,
      url,
      pages: images.length,
      description: '',
      authors,
      chapters: null,
      // CosplayTele pattern → detail 预览网格
      thumbnails: images.map((u) => u)
    };
  },

  async chapter(id) {
    const raw = String(id || '').trim();
    if (!raw || raw.startsWith('artist:') || raw.startsWith('tag:')) {
      throw Park.error('PARSE', '请打开具体图集进行阅读');
    }
    const url = BASE + '/albums/' + encodeURIComponent(raw);
    const doc = await this.getDoc(url);
    const images = extractAlbumImages(doc);
    if (!images.length) throw Park.error('PARSE', '未解析到图集图片');
    return {
      pages: images.map((url) => ({
        url,
        headers: {
          Referer: BASE + '/',
          Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8'
        }
      }))
    };
  },

  async thumbnails(id, page = 1) {
    const raw = String(id || '').trim();
    if (!raw || raw.startsWith('artist:') || raw.startsWith('tag:')) {
      return { thumbnails: [], hasNext: false };
    }
    const url = BASE + '/albums/' + encodeURIComponent(raw);
    const doc = await this.getDoc(url);
    const images = extractAlbumImages(doc);
    const p = Math.max(1, Math.floor(Number(page) || 1));
    const size = 40;
    const start = (p - 1) * size;
    const slice = images.slice(start, start + size);
    return {
      thumbnails: slice.map((u) => ({ url: u })),
      hasNext: start + size < images.length
    };
  },

  async random() {
    const result = await this.feed('newest', { page: 1 });
    if (!result.items.length) throw Park.error('NOT_FOUND', '暂时没有可用作品');
    return result.items[Math.floor(Math.random() * result.items.length)].id;
  }
});
