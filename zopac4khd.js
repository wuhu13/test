/* 4KHD gallery source for HentaiPark.
 * Independent third-party image-gallery plugin. No video playback API is declared.
 * Entry: https://bswz.ssuu.uk/ → content on https://www.4khd.com/
 * v1.0.7: id=folder/slug (fast URL resolve); parallel chapter fetch for 预览 grid; chapters[].
 * v1.0.6: ?query-3-page=N list pagination.
 * v1.0.5: real covers (4KHD-beautifulGirls.webp hash paths).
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
    // Site uses filename 4KHD-beautifulGirls.webp for real covers (unique by path hash) — do not filter it out
    if (u && !/placeholder|spacer|blank\.(gif|png)|logo|avatar|icon|sprite/i.test(u)) return u;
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
    const folder = m[1];
    const slug = decodeURIComponent(m[2]);
    return {
      folder,
      slug,
      page: Number(m[3] || 1),
      // unique id = folder/slug so we can build URL without list scanning
      id: folder + '/' + slug
    };
  } catch (_) { return null; }
}

function cleanTitle(s) {
  return String(s || '')
    .replace(/&#\d+;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Build slug → cover map from featured-image anchors (more reliable than closest). */
function buildCoverMap(doc) {
  const map = new Map();
  // 1) featured image blocks
  for (const fig of doc.querySelectorAll('figure.wp-block-post-featured-image, .wp-block-post-featured-image')) {
    const a = fig.querySelector('a[href*="/content/"]') || fig.closest('a[href*="/content/"]');
    const img = fig.querySelector('img');
    if (!a || !img) continue;
    const info = contentInfo(a.href || a.getAttribute('href') || '');
    if (!info) continue;
    const u = imageValue(img, BASE);
    if (u) map.set(info.id, u);
  }
  // 2) any a[href*=/content/] that wraps an img
  for (const a of doc.querySelectorAll('a[href*="/content/"]')) {
    const info = contentInfo(a.href || a.getAttribute('href') || '');
    if (!info || map.has(info.id)) continue;
    const img = a.querySelector('img');
    if (!img) continue;
    const u = imageValue(img, BASE);
    if (u) map.set(info.id, u);
  }
  return map;
}

function extractCards(doc) {
  const out = [];
  const seen = new Set();
  const covers = buildCoverMap(doc);

  const anchors = [
    ...doc.querySelectorAll('.wp-block-post-title a[href*="/content/"]'),
    ...doc.querySelectorAll('a[href*="/content/"]')
  ];
  for (const a of anchors) {
    const href = a.href || a.getAttribute('href') || '';
    const info = contentInfo(href);
    if (!info || seen.has(info.id)) continue;
    seen.add(info.id);

    let title = '';
    const box = a.closest(
      'article, .wp-block-post, li.wp-block-post, li, .item, .post, .entry'
    ) || a.parentElement || a;
    for (const n of [
      box.querySelector('.wp-block-post-title a'),
      box.querySelector('.wp-block-post-title'),
      box.querySelector('h1,h2,h3,h4'),
      a
    ].filter(Boolean)) {
      const t = cleanTitle(txt(n));
      if (t && t.length > 4 && !/^4KHD$/i.test(t) && !/^4K高清$/i.test(t) && !/提取密码/i.test(t)) {
        title = t;
        break;
      }
    }
    if (!title) title = cleanTitle(a.getAttribute('title') || a.getAttribute('aria-label') || info.slug);

    let cover = covers.get(info.id) || '';
    if (!cover) {
      const img = box.querySelector('img');
      if (img) cover = imageValue(img, BASE) || '';
    }

    out.push({
      id: info.id,
      title,
      cover,
      url: BASE + '/content/' + info.folder + '/' + info.slug + '.html',
      mediaKind: 'comic'
    });
  }
  return out;
}

/** Parse work id: "folder/slug" or legacy bare slug. */
function parseWorkId(id) {
  const s = String(id || '').trim();
  if (!s) return null;
  const m = s.match(/^(\d+)\/(.+)$/);
  if (m) return { folder: m[1], slug: m[2], id: s };
  return { folder: null, slug: s, id: s };
}

function contentUrl(folder, slug) {
  return BASE + '/content/' + folder + '/' + slug + '.html';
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
    // Skip site chrome; keep 4KHD-beautifulGirls only out of chapter pages (it's the list cover template name)
    if (/logo|avatar|icon|sprite|placeholder|blank\.(gif|png)|emoji|smiley|button|badge/i.test(u)) return;
    if (/\/4KHD-beautifulGirls\.webp/i.test(u)) return;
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
    const href = (a.getAttribute('href') || '').toLowerCase();
    if (/next|下一页|older|›|»|»/i.test(label)) return true;
    // /page/2 or ?query-3-page=2
    let m = href.match(/\/page\/(\d+)\/?/) || href.match(/[?&](?:query-\d+-)?page=(\d+)/);
    if (m && Number(m[1]) > page) return true;
    m = href.match(/\.html\/(\d+)\/?$/);
    if (m && Number(m[1]) > page) return true;
  }
  // also look for "page/N" in raw links even without being higher in label
  if (page === 1) {
    for (const a of doc.querySelectorAll('a[href*="/page/2"], a[href*="page=2"]')) {
      return true;
    }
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
  version: '1.0.7',
  minAppVersion: '0.9.2',
  type: 'comic',
  category: 'gallery',
  description: '4KHD 真人写真、Cosplay 与图片套图。入口 bswz.ssuu.uk。',
  homepage: 'https://bswz.ssuu.uk/',
  domains: ['bswz.ssuu.uk', 'zopac.ssuu.uk', '4khd.com', 'www.4khd.com', 'm.4khd.com', 'jmlva.uuss.uk'],
  language: 'zh',
  network: { mode: 'browser', origin: BASE, vpnHint: true },
  imageHeaders: {
    Referer: BASE + '/',
    'Accept': 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8'
  },
  browseLayout: 'grid',
  defaultFeed: 'newest',
  feeds: [
    { key: 'newest', label: '最新更新' },
    { key: 'popular', label: '热门排行' },
    { key: 'cosplay', label: 'Cosplay' },
    { key: 'album', label: '写真套图' }
  ],
  searchHint: '搜索模特、写真名称或作品标题',
  // id format: "{folder}/{slug}" e.g. "22/walk-re-..."
  linkPatterns: [
    '(?:bswz\\.ssuu\\.uk|zopac\\.ssuu\\.uk|4khd\\.com)/content/(\\d+)/([^/]+)\\.html'
  ],
  idPattern: '^\\d+/.+$',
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
    // Site grid uses block-query pagination: ?query-3-page=N (not /page/N)
    // Homepage ~3461 pages, cosplay ~1658, album ~1648, popular ~426; ~12 items each
    const bases = {
      newest: '/',
      popular: '/pages/popular',
      cosplay: '/pages/cosplay',
      album: '/pages/album'
    };
    const basePath = bases[key] || bases.newest;
    const url = p <= 1
      ? BASE + basePath
      : BASE + basePath + (basePath.indexOf('?') >= 0 ? '&' : '?') + 'query-3-page=' + p;
    const doc = await this.getDoc(url);
    const items = extractCards(doc);
    // Always continue while a full page is returned (site has thousands of pages)
    return { items, page: p, hasNext: items.length >= 8 };
  },

  async search({ keyword, page = 1 } = {}) {
    const q = String(keyword || '').trim();
    const p = Math.max(1, Math.floor(Number(page) || 1));
    if (!q) return { items: [], page: p, hasNext: false };
    // WordPress search still uses paged=
    const url = BASE + '/?s=' + encodeURIComponent(q) + '&paged=' + p;
    const doc = await this.getDoc(url);
    const items = extractCards(doc);
    return { items, page: p, hasNext: items.length >= 8 };
  },

  /** Build content URL from id (folder/slug) or fall back to probing folders. */
  async resolveContentUrl(id) {
    const work = parseWorkId(id);
    if (!work) throw Park.error('NOT_FOUND', '作品标识无效');

    // Fast path: id already contains folder
    if (work.folder) {
      return contentUrl(work.folder, work.slug);
    }

    // Legacy bare slug: try common folders
    for (const folder of FOLDER_CANDIDATES) {
      const url = contentUrl(folder, work.slug);
      try {
        const response = await this.http.get(url);
        if (response.ok && response.body && response.body.length > 500) return url;
      } catch (_) {}
    }
    throw Park.error('NOT_FOUND', '无法定位该作品，请从站内列表重新打开');
  },

  async detail(id) {
    const work = parseWorkId(id);
    if (!work) throw Park.error('NOT_FOUND', '作品标识无效');

    const url = await this.resolveContentUrl(id);
    const doc = await this.getDoc(url);

    let title = '';
    const titleEl = doc.querySelector('title');
    if (titleEl) {
      title = txt(titleEl).replace(/\s*[-|–]\s*4KHD\s*$/i, '').trim();
    }
    if (!title || /^4KHD$/i.test(title) || /^4K高清$/i.test(title)) {
      title = txt(doc.querySelector('h1')) ||
              txt(doc.querySelector('.wp-block-post-title')) ||
              work.slug;
    }
    if (/提取密码|4K高清/.test(title) && title.length < 20) {
      title = work.slug;
    }

    const og = doc.querySelector('meta[property="og:image"]');
    const firstPageImages = imageUrls(doc, url);
    let cover = abs(og && og.getAttribute('content'), url) || firstPageImages[0] || '';

    const pageUrls = pageLinks(doc, url);
    const photoFromTitle = parsePhotoCount(title);
    let pages = firstPageImages.length;
    if (pageUrls.length > 1 && firstPageImages.length > 0) {
      pages = firstPageImages.length * pageUrls.length;
    }
    if (photoFromTitle > 0) pages = photoFromTitle;

    // Prefetch remaining HTML pages in parallel so preview grid can show real count & images faster
    // when the app calls chapter right after detail.
    return {
      id: work.folder ? work.id : (contentInfo(url)?.id || work.slug),
      title,
      url,
      cover,
      mediaKind: 'comic',
      pages,
      description: pageUrls.length > 1
        ? `共 ${pageUrls.length} 页分页，约 ${pages} 张`
        : (txt(doc.querySelector('.entry-content p')) || ''),
      // Single gallery chapter — app uses this for 预览 grid + reader
      chapters: [
        { id: 'gallery', title: '图集', pages: pages }
      ],
      singleChapterId: 'gallery'
    };
  },

  async chapter(id) {
    const work = parseWorkId(id);
    if (!work) throw Park.error('NOT_FOUND', '作品标识无效');

    const firstUrl = await this.resolveContentUrl(id);
    const firstDoc = await this.getDoc(firstUrl);
    const urls = pageLinks(firstDoc, firstUrl);

    // Parallel fetch all pagination HTML (typically 2–10 pages)
    const docs = await Promise.all(
      urls.map(async (pageUrl, idx) => {
        if (idx === 0 || pageUrl === firstUrl) return firstDoc;
        return this.getDoc(pageUrl);
      })
    );

    const all = [];
    const seen = new Set();
    for (let i = 0; i < docs.length; i++) {
      for (const u of imageUrls(docs[i], urls[i])) {
        if (!seen.has(u)) {
          seen.add(u);
          all.push(u);
        }
      }
    }

    if (!all.length) {
      throw Park.error('PARSE', '未提取到图片；请反馈具体作品链接');
    }

    // Return page list for 预览 grid + reader
    return {
      pages: all.map(url => ({
        url,
        headers: {
          Referer: firstUrl,
          Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8'
        }
      }))
    };
  },

  async random() {
    const result = await this.feed('newest', { page: 1 });
    if (!result.items.length) throw Park.error('NOT_FOUND', '暂时没有可用作品');
    return result.items[Math.floor(Math.random() * result.items.length)].id;
  }
});
