/* 4KHD gallery source for HentaiPark.
 * Independent third-party image-gallery plugin. No video playback API is declared.
 * Entry: https://bswz.ssuu.uk/ (and zopac.ssuu.uk) → content on https://www.4khd.com/
 * v1.0.2: correct homepage, better list titles/covers, full pagination + preview.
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
    if (u && !/placeholder|spacer|blank\.(gif|png)|logo|avatar|icon|sprite/i.test(u)) return u;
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
  const href = a.href || a.getAttribute('href') || '';
  const info = contentInfo(href);
  if (!info) return null;
  // WordPress block theme: title often lives in .wp-block-post-title sibling/parent
  const box = a.closest(
    'article, .wp-block-post, .item, .post, .entry, li, .col, [class*="item"], [class*="post"], [class*="thumb"]'
  ) || a.parentElement || a;
  let title = '';
  const titleCandidates = [
    box.querySelector('.wp-block-post-title a, .wp-block-post-title'),
    box.querySelector('h1,h2,h3,h4,.title,[class*="title"]'),
    a
  ].filter(Boolean);
  for (const n of titleCandidates) {
    title = txt(n);
    if (title && title.length > 3 && !/^4KHD$/i.test(title)) break;
  }
  if (!title || /^4KHD$/i.test(title)) {
    title = a.getAttribute('title') || a.getAttribute('aria-label') || ('4KHD album ' + info.id);
  }
  // Prefer real cover image, skip generic site placeholder
  let cover = '';
  const imgs = [a.querySelector('img'), box.querySelector('img')].filter(Boolean);
  for (const img of imgs) {
    const u = imageValue(img, href || BASE);
    if (u && !/4KHD-beautifulGirls|logo|avatar|placeholder/i.test(u)) {
      cover = u;
      break;
    }
  }
  if (!cover && imgs[0]) cover = imageValue(imgs[0], href || BASE);
  return {
    id: info.id,
    title: title.replace(/\s+/g, ' ').replace(/&#\d+;/g, ' ').trim(),
    cover,
    url: BASE + '/content/' + info.id + '/' + info.slug + '.html',
    mediaKind: 'comic'
  };
}
function extractCards(doc) {
  const out = [], seen = new Set();
  // Prefer title anchors first for better titles, then any content link
  const anchors = [
    ...doc.querySelectorAll('a[href*="/content/"].wp-block-post-title, .wp-block-post-title a[href*="/content/"]'),
    ...doc.querySelectorAll('a[href*="/content/"]')
  ];
  for (const a of anchors) {
    const item = cardFromAnchor(a);
    if (!item || seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
  }
  return out;
}

/** Extract high-quality gallery images from a single content page. */
function imageUrls(doc, pageUrl) {
  const out = [];
  const seen = new Set();
  const basenameKey = (u) => {
    try {
      const p = new URL(u).pathname;
      const name = p.split('/').pop() || p;
      return name.replace(/-\d+x\d+\./, '.').toLowerCase();
    } catch (_) { return u; }
  };
  const add = (value) => {
    if (!value) return;
    const u = abs(value, pageUrl);
    if (!u) return;
    if (!/\.(jpe?g|png|webp|gif|avif)(?:[?#]|$)/i.test(u)) return;
    if (/logo|avatar|icon|sprite|placeholder|blank\.(gif|png)|emoji|smiley|button|badge/i.test(u)) return;
    // skip tiny sidebar thumbs
    if (/[?&]w=(?:[1-9]|[1-9]\d|1[0-4]\d)(?:&|$)/i.test(u) && !/w=1[3-9]\d{2}|w=[2-9]\d{3}/i.test(u)) return;
    const key = basenameKey(u);
    if (seen.has(key)) return;
    seen.add(key);
    out.push(u);
  };

  const roots = [
    doc.querySelector('.entry-content'),
    doc.querySelector('.wp-block-post-content'),
    doc.querySelector('.post-content'),
    doc.querySelector('.content'),
    doc.querySelector('article'),
    doc.body
  ].filter(Boolean);
  const root = roots[0] || doc;

  // 1) anchors pointing to full images (most reliable on 4khd)
  for (const a of root.querySelectorAll('a[href]')) {
    const href = a.getAttribute('href') || '';
    if (/\.(jpe?g|png|webp|gif|avif)(?:[?#]|$)/i.test(href) || /pic\.4khd\.com|i[0-3]\.wp\.com/i.test(href)) {
      add(href);
    }
  }
  // 2) img tags
  for (const img of root.querySelectorAll('img')) {
    for (const attr of ['data-original', 'data-src', 'data-lazy-src', 'data-url', 'src']) {
      add(img.getAttribute(attr));
    }
    const srcset = img.getAttribute('data-srcset') || img.getAttribute('srcset') || '';
    if (srcset) {
      const parts = srcset.split(',').map(s => s.trim().split(/\s+/));
      let best = '', bestW = 0;
      for (const [url, desc] of parts) {
        const w = parseInt((desc || '').replace(/\D/g, ''), 10) || 0;
        if (w >= bestW) { bestW = w; best = url; }
      }
      if (best) add(best);
    }
  }
  // 3) data-* full-size hints
  for (const node of root.querySelectorAll('[data-full],[data-image],[data-original-url],[data-src]')) {
    add(node.getAttribute('data-full') || node.getAttribute('data-image') ||
        node.getAttribute('data-original-url') || node.getAttribute('data-src'));
  }
  return out;
}

/** Collect all paginated content URLs for an album, sorted ascending. */
function pageLinks(doc, currentUrl) {
  const info = contentInfo(currentUrl);
  if (!info) return [currentUrl];

  const basePath = `/content/${info.id}/${info.slug}.html`;
  let maxPage = 1;

  for (const a of doc.querySelectorAll('a[href]')) {
    const href = a.getAttribute('href') || '';
    const u = abs(href, currentUrl);
    if (!u) continue;
    const m = u.match(/\/content\/\d+\/[^/]+\.html(?:\/(\d+))?\/?$/i);
    if (m) {
      const p = Number(m[1] || 1);
      if (p > maxPage) maxPage = p;
    }
  }
  for (const node of doc.querySelectorAll('.page-links a, .page-links span, .pagination a, .nav-links a')) {
    const n = parseInt(txt(node).replace(/\D/g, ''), 10);
    if (n > maxPage) maxPage = n;
  }

  const urls = [];
  for (let p = 1; p <= maxPage; p++) {
    urls.push(p === 1 ? BASE + basePath : BASE + basePath + '/' + p);
  }
  return urls;
}

function paginationHasNext(doc, page) {
  for (const a of doc.querySelectorAll('a[href]')) {
    const label = txt(a);
    const href = a.getAttribute('href') || '';
    if (/next|下一页|›|»/i.test(label)) return true;
    const m = href.match(/\/page\/(\d+)\/?$/) || href.match(/\.html\/(\d+)\/?$/);
    if (m && Number(m[1]) > page) return true;
  }
  return false;
}

function parsePhotoCount(title) {
  const m = String(title || '').match(/(\d+)\s*photos?/i) ||
            String(title || '').match(/(\d+)\s*张/);
  return m ? Number(m[1]) : 0;
}

Park.register({
  key: 'zopac4khd',
  name: '4KHD 3次元美图',
  version: '1.0.2',
  minAppVersion: '0.9.2',
  type: 'comic',
  category: 'gallery',
  description: '4KHD 真人写真、Cosplay 与图片套图浏览。独立第三方图片源。支持完整分页与预览网格。入口 bswz.ssuu.uk',
  homepage: 'https://bswz.ssuu.uk/',
  domains: ['bswz.ssuu.uk', 'zopac.ssuu.uk', '4khd.com', 'www.4khd.com', 'm.4khd.com', 'jmlva.uuss.uk'],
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
  linkPatterns: [
    '(?:bswz\\.ssuu\\.uk|zopac\\.ssuu\\.uk|4khd\\.com)/content/(\\d+)/([^/]+)\\.html',
    '4khd\\.com/content/(\\d+)/([^/]+)\\.html'
  ],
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
    for (const route of ['/', '/pages/cosplay', '/pages/album', '/pages/popular']) {
      try {
        const d = await this.getDoc(BASE + route);
        const card = extractCards(d).find(x => x.id === safeId);
        if (card) return card.url;
      } catch (_) {}
    }
    for (let p = 2; p <= 5; p++) {
      try {
        const d = await this.getDoc(BASE + '/page/' + p + '/');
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
    const firstPageImages = imageUrls(doc, url);
    const cover = abs(og && og.getAttribute('content'), url) || firstPageImages[0] || '';

    const pageUrls = pageLinks(doc, url);
    const photoFromTitle = parsePhotoCount(title);
    let pages = firstPageImages.length;
    if (pageUrls.length > 1 && firstPageImages.length > 0) {
      pages = firstPageImages.length * pageUrls.length;
    }
    if (photoFromTitle > 0) pages = photoFromTitle;

    return {
      id: safeId,
      title,
      url,
      cover,
      mediaKind: 'comic',
      pages,
      description: txt(doc.querySelector('.entry-content p')) ||
                   (pageUrls.length > 1 ? `共 ${pageUrls.length} 页分页，约 ${pages} 张` : ''),
      chapters: null,
      singleChapterId: 'gallery'
    };
  },

  async chapter(id) {
    const safeId = String(id || '').match(/^\d+$/)?.[0];
    if (!safeId) throw Park.error('NOT_FOUND', '4KHD 作品编号无效');

    const firstUrl = await this.resolveContentUrl(safeId);
    const firstDoc = await this.getDoc(firstUrl);
    const urls = pageLinks(firstDoc, firstUrl);

    const all = [];
    const seen = new Set();
    for (let i = 0; i < urls.length; i++) {
      const pageUrl = urls[i];
      const d = pageUrl === firstUrl ? firstDoc : await this.getDoc(pageUrl);
      const imgs = imageUrls(d, pageUrl);
      for (const u of imgs) {
        if (!seen.has(u)) {
          seen.add(u);
          all.push(u);
        }
      }
    }

    if (!all.length) {
      throw Park.error('PARSE', '未提取到图片；网站可能调整了图片懒加载结构，请反馈具体作品链接');
    }

    return {
      pages: all.map(url => ({
        url,
        headers: { Referer: firstUrl }
      }))
    };
  },

  async random() {
    const result = await this.feed('newest', { page: 1 });
    if (!result.items.length) throw Park.error('NOT_FOUND', '暂时没有可用作品');
    return result.items[Math.floor(Math.random() * result.items.length)].id;
  }
});
