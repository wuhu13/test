/* 4KHD gallery source for HentaiPark.
 * Independent third-party image-gallery plugin. No video playback API is declared.
 * Entry: https://bswz.ssuu.uk/ → content on https://www.4khd.com/
 * v1.0.3: CRITICAL fix — use slug as unique id (numeric /content/22/ is category, not work id).
 *         Fixes "only 1 work in list", wrong title "4K高清", page count mismatch.
 */
const BASE = 'https://www.4khd.com';
const FOLDER_CANDIDATES = ['22', '2026', '2025', '2024', '2023', '2022'];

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
    if (u && !/placeholder|spacer|blank\.(gif|png)|logo|avatar|icon|sprite|4KHD-beautifulGirls/i.test(u)) return u;
  }
  return '';
}

/** Parse /content/{folder}/{slug}.html[/page] — slug is the unique work id. */
function contentInfo(value) {
  try {
    const u = new URL(value, BASE);
    if (!/^(www\.)?4khd\.com$/i.test(u.hostname)) return null;
    const m = u.pathname.match(/\/content\/(\d+)\/([^/]+)\.html(?:\/(\d+))?/i);
    if (!m) return null;
    return {
      folder: m[1],
      slug: decodeURIComponent(m[2]),
      page: Number(m[3] || 1),
      // unique id for Park = slug
      id: decodeURIComponent(m[2])
    };
  } catch (_) { return null; }
}

function cardFromAnchor(a) {
  const href = a.href || a.getAttribute('href') || '';
  const info = contentInfo(href);
  if (!info) return null;

  const box = a.closest(
    'article, .wp-block-post, li.wp-block-post, .item, .post, .entry, li, .col, [class*="item"], [class*="post"], [class*="thumb"]'
  ) || a.parentElement || a;

  let title = '';
  const titleCandidates = [
    box.querySelector('.wp-block-post-title a'),
    box.querySelector('.wp-block-post-title'),
    box.querySelector('h1,h2,h3,h4'),
    a
  ].filter(Boolean);
  for (const n of titleCandidates) {
    const t = txt(n);
    // skip site name / password / empty
    if (t && t.length > 4 && !/^4KHD$/i.test(t) && !/^4K高清$/i.test(t) && !/提取密码/i.test(t)) {
      title = t;
      break;
    }
  }
  if (!title) {
    title = a.getAttribute('title') || a.getAttribute('aria-label') || info.slug;
  }
  // clean HTML entities and collapse spaces
  title = title.replace(/&#\d+;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

  let cover = '';
  const imgs = [
    box.querySelector('.wp-block-post-featured-image img'),
    a.querySelector('img'),
    box.querySelector('img')
  ].filter(Boolean);
  for (const img of imgs) {
    const u = imageValue(img, href || BASE);
    if (u) { cover = u; break; }
  }

  return {
    id: info.id,           // slug as unique id
    title,
    cover,
    url: BASE + '/content/' + info.folder + '/' + encodeURIComponent(info.slug).replace(/%2F/gi, '/') + '.html',
    mediaKind: 'comic',
    _folder: info.folder   // keep for resolve
  };
}

function extractCards(doc) {
  const out = [];
  const seen = new Set();
  const anchors = [
    ...doc.querySelectorAll('.wp-block-post-title a[href*="/content/"]'),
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

function imageUrls(doc, pageUrl) {
  const out = [];
  const seen = new Set();
  const basenameKey = (u) => {
    try {
      const name = (new URL(u).pathname.split('/').pop() || u);
      return name.replace(/-\d+x\d+\./, '.').toLowerCase();
    } catch (_) { return u; }
  };
  const add = (value) => {
    if (!value) return;
    const u = abs(value, pageUrl);
    if (!u) return;
    if (!/\.(jpe?g|png|webp|gif|avif)(?:[?#]|$)/i.test(u)) return;
    if (/logo|avatar|icon|sprite|placeholder|blank\.(gif|png)|emoji|smiley|button|badge|4KHD-beautifulGirls/i.test(u)) return;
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

  for (const a of root.querySelectorAll('a[href]')) {
    const href = a.getAttribute('href') || '';
    if (/\.(jpe?g|png|webp|gif|avif)(?:[?#]|$)/i.test(href) || /pic\.4khd\.com|i[0-3]\.wp\.com/i.test(href)) {
      add(href);
    }
  }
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
  for (const node of root.querySelectorAll('[data-full],[data-image],[data-original-url]')) {
    add(node.getAttribute('data-full') || node.getAttribute('data-image') || node.getAttribute('data-original-url'));
  }
  return out;
}

function pageLinks(doc, currentUrl) {
  const info = contentInfo(currentUrl);
  if (!info) return [currentUrl];

  const basePath = `/content/${info.folder}/${info.slug}.html`;
  let maxPage = 1;

  for (const a of doc.querySelectorAll('a[href]')) {
    const u = abs(a.getAttribute('href') || '', currentUrl);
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
  version: '1.0.3',
  minAppVersion: '0.9.2',
  type: 'comic',
  category: 'gallery',
  description: '4KHD 真人写真、Cosplay 与图片套图。入口 bswz.ssuu.uk。',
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
  // id is now the slug (unique), folder may be 22 / year
  linkPatterns: [
    '(?:bswz\\.ssuu\\.uk|zopac\\.ssuu\\.uk|4khd\\.com)/content/\\d+/([^/]+)\\.html'
  ],
  idPattern: '^[\\w\\-\\.%]+$',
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
    return { items, page: p, hasNext: paginationHasNext(doc, p) || items.length >= 8 };
  },

  async search({ keyword, page = 1 } = {}) {
    const q = String(keyword || '').trim();
    const p = Math.max(1, Math.floor(Number(page) || 1));
    if (!q) return { items: [], page: p, hasNext: false };
    const url = BASE + '/?s=' + encodeURIComponent(q) + '&paged=' + p;
    const doc = await this.getDoc(url);
    const items = extractCards(doc);
    return { items, page: p, hasNext: paginationHasNext(doc, p) || items.length >= 8 };
  },

  /** Resolve slug → full content URL by searching lists or trying folder candidates. */
  async resolveContentUrl(slug) {
    const safe = String(slug || '').trim();
    if (!safe) throw Park.error('NOT_FOUND', '作品标识无效');

    // 1) search recent list pages for matching slug
    for (const route of ['/', '/pages/cosplay', '/pages/album', '/pages/popular', '/page/2/', '/page/3/']) {
      try {
        const d = await this.getDoc(BASE + route);
        const card = extractCards(d).find(x => x.id === safe);
        if (card) return card.url;
      } catch (_) {}
    }

    // 2) try known folder prefixes directly
    for (const folder of FOLDER_CANDIDATES) {
      const url = BASE + '/content/' + folder + '/' + encodeURIComponent(safe) + '.html';
      try {
        const response = await this.http.get(url);
        if (response.ok && response.body && response.body.length > 500) {
          return url;
        }
      } catch (_) {}
    }

    throw Park.error('NOT_FOUND', '无法定位该作品，请从站内列表重新打开');
  },

  async detail(id) {
    const slug = String(id || '').trim();
    if (!slug) throw Park.error('NOT_FOUND', '作品标识无效');

    const url = await this.resolveContentUrl(slug);
    const doc = await this.getDoc(url);

    // Prefer <title>, then h1 / post title — never take password text
    let title = '';
    const titleEl = doc.querySelector('title');
    if (titleEl) {
      title = txt(titleEl).replace(/\s*[-|–]\s*4KHD\s*$/i, '').trim();
    }
    if (!title || /^4KHD$/i.test(title) || /^4K高清$/i.test(title)) {
      title = txt(doc.querySelector('h1')) ||
              txt(doc.querySelector('.wp-block-post-title')) ||
              slug;
    }
    if (/提取密码|4K高清/.test(title) && title.length < 20) {
      title = slug;
    }

    const og = doc.querySelector('meta[property="og:image"]');
    const firstPageImages = imageUrls(doc, url);
    let cover = abs(og && og.getAttribute('content'), url) || firstPageImages[0] || '';
    if (/4KHD-beautifulGirls/i.test(cover) && firstPageImages[0]) cover = firstPageImages[0];

    const pageUrls = pageLinks(doc, url);
    const photoFromTitle = parsePhotoCount(title);
    let pages = firstPageImages.length;
    if (pageUrls.length > 1 && firstPageImages.length > 0) {
      pages = firstPageImages.length * pageUrls.length;
    }
    if (photoFromTitle > 0) pages = photoFromTitle;

    return {
      id: slug,
      title,
      url,
      cover,
      mediaKind: 'comic',
      pages,
      description: pageUrls.length > 1
        ? `共 ${pageUrls.length} 页，约 ${pages} 张`
        : (txt(doc.querySelector('.entry-content p')) || ''),
      chapters: null,
      singleChapterId: 'gallery'
    };
  },

  async chapter(id) {
    const slug = String(id || '').trim();
    if (!slug) throw Park.error('NOT_FOUND', '作品标识无效');

    const firstUrl = await this.resolveContentUrl(slug);
    const firstDoc = await this.getDoc(firstUrl);
    const urls = pageLinks(firstDoc, firstUrl);

    const all = [];
    const seen = new Set();
    for (let i = 0; i < urls.length; i++) {
      const pageUrl = urls[i];
      const d = pageUrl === firstUrl ? firstDoc : await this.getDoc(pageUrl);
      for (const u of imageUrls(d, pageUrl)) {
        if (!seen.has(u)) {
          seen.add(u);
          all.push(u);
        }
      }
    }

    if (!all.length) {
      throw Park.error('PARSE', '未提取到图片；请反馈具体作品链接');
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
