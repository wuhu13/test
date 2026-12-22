/* 4KHD / Zopac gallery source for HentaiPark.
 * Independent third-party image-gallery plugin. No video playback API is declared.
 * Site observed at https://zopac.ssuu.uk/ redirects to https://www.4khd.com/.
 */
const BASE = 'https://www.4khd.com';

function txt(node) {
  return node ? Park.html.text(node).replace(/\s+/g, ' ').trim() : '';
}
function abs(value, base = BASE) {
  if (!value) return '';
  try {
    const u = new URL(String(value).trim(), base);
    if (u.protocol !== 'https:' || u.username || u.password) return '';
    return u.href;
  } catch (_) { return ''; }
}
function imageValue(img, base) {
  if (!img) return '';
  const candidates = [
    img.getAttribute('data-original'),
    img.getAttribute('data-src'),
    img.getAttribute('data-lazy-src'),
    img.getAttribute('data-url'),
    img.getAttribute('src'),
    img.getAttribute('srcset')
  ].filter(Boolean);
  for (const raw of candidates) {
    const first = String(raw).split(',')[0].trim().split(/\s+/)[0];
    const u = abs(first, base);
    if (u && !/placeholder|spacer|blank\.(gif|png)/i.test(u)) return u;
  }
  return '';
}
function contentInfo(value) {
  try {
    const u = new URL(value, BASE);
    if (!/^(www\.)?4khd\.com$/i.test(u.hostname)) return null;
    const m = u.pathname.match(/\/content\/(\d+)\/([^/]+)\.html(?:\/(\d+))?/i);
    return m ? { id: m[1], slug: m[2], page: Number(m[3] || 1) } : null;
  } catch (_) { return null; }
}
function cardFromAnchor(a) {
  const info = contentInfo(a.href || a.getAttribute('href'));
  if (!info) return null;
  const box = a.closest('article, .item, .post, .entry, li, .col, [class*="item"], [class*="post"], [class*="thumb"]') || a;
  const img = a.querySelector('img') || box.querySelector('img');
  const titleNode = box.querySelector('h1,h2,h3,h4,.title,[class*="title"]') || a;
  const title = txt(titleNode) || a.getAttribute('title') || ('4KHD album ' + info.id);
  return {
    id: info.id, title: title.replace(/\s+/g, ' ').trim(),
    cover: imageValue(img, a.href || BASE),
    url: BASE + '/content/' + info.id + '/' + info.slug + '.html',
    mediaKind: 'comic'
  };
}
function extractCards(doc) {
  const out = [], seen = new Set();
  for (const a of doc.querySelectorAll('a[href*="/content/"]')) {
    const item = cardFromAnchor(a);
    if (!item || seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
  }
  return out;
}
function imageUrls(doc, pageUrl) {
  const out = [], seen = new Set();
  const add = value => {
    const u = abs(value, pageUrl);
    if (!u || !/\.(jpe?g|png|webp|gif|avif)(?:[?#]|$)/i.test(u)) return;
    if (/logo|avatar|icon|sprite|placeholder/i.test(u)) return;
    if (!seen.has(u)) { seen.add(u); out.push(u); }
  };
  // Prefer image nodes from the article body, but retain broad fallbacks for theme changes.
  const roots = [
    doc.querySelector('.entry-content'),
    doc.querySelector('.post-content'),
    doc.querySelector('.content'),
    doc.querySelector('article'),
    doc.body
  ].filter(Boolean);
  const root = roots[0] || doc;
  for (const img of root.querySelectorAll('img')) {
    for (const attr of ['data-original','data-src','data-lazy-src','data-url','src']) add(img.getAttribute(attr));
    const srcset = img.getAttribute('data-srcset') || img.getAttribute('srcset') || '';
    if (srcset) add(srcset.split(',')[0].trim().split(/\s+/)[0]);
    const parent = img.closest('a[href]');
    if (parent) add(parent.getAttribute('href'));
  }
  // Some gallery themes place direct image URLs in anchors without img children.
  for (const a of root.querySelectorAll('a[href]')) add(a.getAttribute('href'));
  // Inline JSON / lazy attributes can expose the full-size image URL.
  for (const node of root.querySelectorAll('[data-full],[data-image],[data-original-url]')) {
    add(node.getAttribute('data-full') || node.getAttribute('data-image') || node.getAttribute('data-original-url'));
  }
  return out;
}
function pageLinks(doc, currentUrl) {
  const urls = new Set([currentUrl]);
  for (const a of doc.querySelectorAll('a[href]')) {
    const u = abs(a.getAttribute('href'), currentUrl);
    if (u && /\/content\/\d+\/[^/]+\.html(?:\/\d+)?\/?$/i.test(u)) urls.add(u.replace(/\/$/, ''));
  }
  return [...urls];
}
function paginationHasNext(doc, page) {
  for (const a of doc.querySelectorAll('a[href]')) {
    const label = txt(a);
    const href = a.getAttribute('href') || '';
    if (/next|下一页|›|»/i.test(label)) return true;
    const m = href.match(/\/page\/(\d+)\/?$/) || href.match(/\/(\d+)\/?$/);
    if (m && Number(m[1]) > page) return true;
  }
  return false;
}

Park.register({
  key: 'zopac4khd',
  name: '4KHD 3次元美图',
  version: '1.0.0',
  minAppVersion: '0.9.2',
  type: 'comic',
  category: 'gallery',
  description: '4KHD 真人写真、Cosplay 与图片套图浏览。独立第三方图片源。',
  homepage: 'https://zopac.ssuu.uk/',
  domains: ['zopac.ssuu.uk', '4khd.com', 'www.4khd.com', 'm.4khd.com'],
  language: 'zh',
  network: { mode: 'browser', origin: BASE, vpnHint: true },
  imageHeaders: { Referer: BASE + '/' },
  browseLayout: 'grid',
  defaultFeed: 'newest',
  feeds: [
    { key: 'newest', label: '最新更新' },
    { key: 'popular', label: '热门排行' },
    { key: 'cosplay', label: 'Cosplay' },
    { key: 'album', label: '写真套图' }
  ],
  searchHint: '搜索模特、写真名称或作品标题',
  linkPatterns: ['(?:zopac\\.ssuu\\.uk|4khd\\.com)/content/(\\d+)/([^/]+)\\.html'],
  idPattern: '^\\d+$',
  BASE,

  async getDoc(url) {
    const response = await this.http.get(url);
    if (!response.ok) {
      if (response.status === 404) throw Park.error('NOT_FOUND', '4KHD 页面不存在');
      throw Park.error('HTTP', '4KHD 请求失败：' + response.status, { status: response.status });
    }
    if (!response.body || response.body.length > 10 * 1024 * 1024) {
      throw Park.error('PARSE', '4KHD 页面为空或超出大小限制');
    }
    return Park.html.parse(response.body);
  },

  async feed(key, { page = 1 } = {}) {
    const p = Math.max(1, Math.floor(Number(page) || 1));
    const paths = {
      newest: p === 1 ? '/' : '/page/' + p + '/',
      popular: p === 1 ? '/pages/popular' : '/pages/popular/' + p,
      cosplay: p === 1 ? '/pages/cosplay' : '/pages/cosplay/' + p,
      album: p === 1 ? '/pages/album' : '/pages/album/' + p
    };
    const doc = await this.getDoc(BASE + (paths[key] || paths.newest));
    const items = extractCards(doc);
    return { items, page: p, hasNext: paginationHasNext(doc, p) || items.length >= 10 };
  },

  async search({ keyword, page = 1 } = {}) {
    const q = String(keyword || '').trim();
    const p = Math.max(1, Math.floor(Number(page) || 1));
    if (!q) return { items: [], page: p, hasNext: false };
    const url = BASE + '/?s=' + encodeURIComponent(q) + '&paged=' + p;
    const doc = await this.getDoc(url);
    const items = extractCards(doc);
    return { items, page: p, hasNext: paginationHasNext(doc, p) || items.length >= 10 };
  },

  async resolveContentUrl(safeId) {
    for (const route of ['/', '/pages/album', '/pages/cosplay', '/pages/popular']) {
      try {
        const d = await this.getDoc(BASE + route);
        const card = extractCards(d).find(x => x.id === safeId);
        if (card) return card.url;
      } catch (_) {}
    }
    throw Park.error('NOT_FOUND', '无法定位该作品详情页，请从站内列表重新打开');
  },

  async detail(id) {
    const safeId = String(id || '').match(/^\d+$/)?.[0];
    if (!safeId) throw Park.error('NOT_FOUND', '4KHD 作品编号无效');
    const url = await this.resolveContentUrl(safeId);
    const doc = await this.getDoc(url);
    const title = txt(doc.querySelector('h1')) || txt(doc.querySelector('title')) || ('4KHD album ' + safeId);
    const og = doc.querySelector('meta[property="og:image"]');
    const images = imageUrls(doc, url);
    const cover = abs(og && og.getAttribute('content'), url) || images[0] || '';
    return {
      id: safeId, title, url,
      cover, mediaKind: 'comic', pages: images.length,
      description: txt(doc.querySelector('.entry-content p')) || '',
      chapters: null, singleChapterId: 'gallery'
    };
  },

  async chapter(id) {
    const safeId = String(id || '').match(/^\d+$/)?.[0];
    if (!safeId) throw Park.error('NOT_FOUND', '4KHD 作品编号无效');

    // Resolve canonical content URL from the home/archive card if possible.
    const firstUrl = await this.resolveContentUrl(safeId);

    const firstDoc = await this.getDoc(firstUrl);
    const urls = pageLinks(firstDoc, firstUrl);
    const all = [];
    for (const pageUrl of urls) {
      const d = pageUrl === firstUrl ? firstDoc : await this.getDoc(pageUrl);
      all.push(...imageUrls(d, pageUrl));
    }
    const unique = [...new Set(all)];
    if (!unique.length) throw Park.error('PARSE', '未提取到图片；网站可能调整了图片懒加载结构');
    return { pages: unique.map(url => ({ url, headers: { Referer: firstUrl } })) };
  },

  async random() {
    const result = await this.feed('newest', { page: 1 });
    if (!result.items.length) throw Park.error('NOT_FOUND', '暂时没有可用作品');
    return result.items[Math.floor(Math.random() * result.items.length)].id;
  }
});
