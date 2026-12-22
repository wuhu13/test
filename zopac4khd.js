/* 4KHD / Zopac gallery source for HentaiPark.
 * Independent third-party image-gallery plugin. No video playback API is declared.
 * Site observed at https://zopac.ssuu.uk/ redirects to https://www.4khd.com/.
 */
const BASE = 'https://www.4khd.com';
const ALLOWED_HOSTS = new Set([
  'zopac.ssuu.uk',
  '4khd.com',
  'www.4khd.com',
  'm.4khd.com'
]);

function txt(node) {
  return node ? Park.html.text(node).replace(/\s+/g, ' ').trim() : '';
}

function abs(value, base = BASE) {
  if (!value) return '';
  try {
    const raw = String(value).trim();
    if (!raw || raw.startsWith('data:') || raw.startsWith('javascript:')) return '';
    const u = new URL(raw, base);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return '';
    if (u.username || u.password) return '';
    if (u.protocol === 'http:' && ALLOWED_HOSTS.has(u.hostname.toLowerCase())) {
      u.protocol = 'https:';
    }
    return u.href;
  } catch (_) {
    return '';
  }
}

function pickFromSrcset(srcset) {
  if (!srcset) return '';
  const parts = String(srcset)
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
  if (!parts.length) return '';
  // 优先取最高分辨率候选（如 2x / 1200w），回退第一项
  let bestUrl = '';
  let bestScore = -1;
  for (const part of parts) {
    const tokens = part.split(/\s+/);
    const url = tokens[0] || '';
    const desc = tokens[1] || '';
    let score = 0;
    if (/(\d+)w$/i.test(desc)) score = Number(RegExp.$1);
    else if (/(\d+(?:\.\d+)?)x$/i.test(desc)) score = Number(RegExp.$1) * 1000;
    if (score >= bestScore) {
      bestScore = score;
      bestUrl = url;
    }
  }
  return bestUrl || parts[0].split(/\s+/)[0];
}

function isPlaceholderUrl(u) {
  return !u || /placeholder|spacer|blank\.(gif|png)|loading|spinner|1x1/i.test(u);
}

function imageValue(img, base) {
  if (!img) return '';
  const srcsetBest = pickFromSrcset(
    img.getAttribute('data-srcset') || img.getAttribute('srcset') || ''
  );
  const candidates = [
    img.getAttribute('data-original'),
    img.getAttribute('data-src'),
    img.getAttribute('data-lazy-src'),
    img.getAttribute('data-cfsrc'),
    img.getAttribute('data-url'),
    img.getAttribute('data-full'),
    srcsetBest,
    img.getAttribute('src')
  ].filter(Boolean);

  for (const raw of candidates) {
    const u = abs(raw, base);
    if (u && !isPlaceholderUrl(u)) return u;
  }
  return '';
}

function parseContentInfo(value, base = BASE) {
  try {
    const u = new URL(String(value || '').trim(), base);
    const host = u.hostname.toLowerCase();
    if (!ALLOWED_HOSTS.has(host) && !host.endsWith('.4khd.com')) return null;

    // 兼容 /content/123/slug.html、/content/123/slug.html/2 以及带查询参数的变体
    let m = u.pathname.match(/\/content\/(\d+)\/([^/?#]+?)(?:\.html)?(?:\/(\d+))?\/?$/i);
    if (m) {
      return {
        id: m[1],
        slug: m[2],
        page: Number(m[3] || 1),
        canonicalUrl: BASE + '/content/' + m[1] + '/' + m[2] + '.html'
      };
    }

    // 兜底：部分主题可能使用 /p/123.html 或 ?p=123
    const qid = u.searchParams.get('p') || u.searchParams.get('id');
    if (qid && /^\d+$/.test(qid)) {
      return {
        id: qid,
        slug: 'album',
        page: 1,
        canonicalUrl: abs(u.pathname + u.search, BASE)
      };
    }
    return null;
  } catch (_) {
    return null;
  }
}

function bestTitleForCard(box, anchor, id) {
  const selectors = [
    '.title', '.entry-title', '.post-title', '.thumb-title',
    '[class*="title"]', 'h1', 'h2', 'h3', 'h4', 'figcaption'
  ];
  for (const sel of selectors) {
    const el = box && box.querySelector ? box.querySelector(sel) : null;
    const t = txt(el);
    if (t && t.length >= 2 && !/^\d+$/.test(t)) return t;
  }
  const img = (anchor && anchor.querySelector('img')) || (box && box.querySelector('img'));
  const imgAlt = (img && (img.getAttribute('alt') || img.getAttribute('title')) || '').trim();
  if (imgAlt) return imgAlt;
  const aTitle = (anchor && (anchor.getAttribute('title') || anchor.getAttribute('aria-label')) || '').trim();
  if (aTitle) return aTitle;
  const aText = txt(anchor);
  if (aText && !/^\d+$/.test(aText)) return aText;
  return '4KHD album ' + id;
}

function cardFromAnchor(a) {
  const href = a.href || a.getAttribute('href') || a.getAttribute('data-href') || '';
  const info = parseContentInfo(href, BASE);
  if (!info) return null;

  // 限制 closest 范围，避免跨卡片误抓
  const box =
    a.closest('article, li, .item, .post, .entry, .col, .card, .gallery-item, [class*="thumb"]') ||
    a.parentElement ||
    a;

  const img =
    a.querySelector('img') ||
    (box && box.querySelector('img')) ||
    null;

  const cover = imageValue(img, href || BASE);
  const title = bestTitleForCard(box, a, info.id);

  // 收集同卡内可能存在的预览图（供部分支持预览数组的客户端/扩展读取）
  const previews = [];
  if (box && box.querySelectorAll) {
    for (const node of box.querySelectorAll('img')) {
      const u = imageValue(node, href || BASE);
      if (u && !previews.includes(u)) previews.push(u);
    }
  }

  return {
    id: info.id,
    title,
    cover,
    previews,
    url: info.canonicalUrl,
    mediaKind: 'comic'
  };
}

function extractCards(doc) {
  const out = [];
  const seen = new Set();
  const anchors = doc.querySelectorAll('a[href*="/content/"], a[data-href*="/content/"], a[href*="?p="]');

  for (const a of anchors) {
    const item = cardFromAnchor(a);
    if (!item || seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
  }

  // 若常规卡片过少，补充扫描带 data-url / data-link 的容器
  if (out.length < 4) {
    for (const el of doc.querySelectorAll('[data-url*="/content/"], [data-href*="/content/"]')) {
      const raw = el.getAttribute('data-url') || el.getAttribute('data-href') || '';
      const info = parseContentInfo(raw, BASE);
      if (!info || seen.has(info.id)) continue;
      seen.add(info.id);
      const img = el.querySelector('img');
      out.push({
        id: info.id,
        title: bestTitleForCard(el, null, info.id),
        cover: imageValue(img, raw || BASE),
        previews: [],
        url: info.canonicalUrl,
        mediaKind: 'comic'
      });
    }
  }
  return out;
}

function extractJsonImageUrls(htmlText, pageUrl) {
  const found = [];
  if (!htmlText) return found;
  const regex = /https?:\\?\/\\?\/[^"'\\\s<>]+\.(?:jpe?g|png|webp|gif|avif)(?:\?[^"'\\\s<>]*)?/gi;
  const matches = htmlText.match(regex) || [];
  for (const m of matches) {
    const cleaned = m.replace(/\\\//g, '/');
    const u = abs(cleaned, pageUrl);
    if (u && !isPlaceholderUrl(u) && !found.includes(u)) {
      found.push(u);
    }
  }
  return found;
}

function imageUrls(doc, pageUrl, rawHtml = '') {
  const out = [];
  const seen = new Set();
  const add = value => {
    const u = abs(value, pageUrl);
    if (!u || !/\.(jpe?g|png|webp|gif|avif)(?:[?#]|$)/i.test(u)) return;
    if (/logo|avatar|icon|sprite|banner|ads?|qr|weixin|telegram/i.test(u)) return;
    if (isPlaceholderUrl(u)) return;
    if (!seen.has(u)) {
      seen.add(u);
      out.push(u);
    }
  };

  const roots = [
    doc.querySelector('.entry-content'),
    doc.querySelector('.post-content'),
    doc.querySelector('.gallery'),
    doc.querySelector('.content'),
    doc.querySelector('article'),
    doc.body
  ].filter(Boolean);
  const root = roots[0] || doc;

  for (const img of root.querySelectorAll('img')) {
    for (const attr of [
      'data-original',
      'data-src',
      'data-lazy-src',
      'data-cfsrc',
      'data-url',
      'data-full',
      'src'
    ]) {
      add(img.getAttribute(attr));
    }
    const srcset = img.getAttribute('data-srcset') || img.getAttribute('srcset') || '';
    if (srcset) add(pickFromSrcset(srcset));
    const parent = img.closest('a[href]');
    if (parent) add(parent.getAttribute('href'));
  }

  for (const a of root.querySelectorAll('a[href]')) {
    add(a.getAttribute('href'));
  }

  for (const node of root.querySelectorAll('[data-full],[data-image],[data-original-url],[data-src]')) {
    add(
      node.getAttribute('data-full') ||
      node.getAttribute('data-image') ||
      node.getAttribute('data-original-url') ||
      node.getAttribute('data-src')
    );
  }

  // 兜底：若 DOM 提取为空，尝试从内联脚本/JSON 中提取
  if (out.length === 0 && rawHtml) {
    for (const u of extractJsonImageUrls(rawHtml, pageUrl)) add(u);
  }

  return out;
}

function pageLinks(doc, currentUrl) {
  const info = parseContentInfo(currentUrl, BASE);
  const urls = new Set([currentUrl]);
  for (const a of doc.querySelectorAll('a[href]')) {
    const u = abs(a.getAttribute('href'), currentUrl);
    if (!u) continue;
    const targetInfo = parseContentInfo(u, currentUrl);
    if (targetInfo && (!info || targetInfo.id === info.id)) {
      urls.add(u.replace(/\/+$/, ''));
    }
  }
  return [...urls].sort((a, b) => {
    const pa = parseContentInfo(a, BASE)?.page || 1;
    const pb = parseContentInfo(b, BASE)?.page || 1;
    return pa - pb;
  });
}

function paginationHasNext(doc, page) {
  for (const a of doc.querySelectorAll('a[href]')) {
    const label = txt(a);
    const href = a.getAttribute('href') || '';
    if (/next|下一页|下页|›|»/i.test(label)) return true;
    const m =
      href.match(/[?&]paged=(\d+)/i) ||
      href.match(/\/page\/(\d+)\/?$/i) ||
      href.match(/\/pages\/[^/]+\/(\d+)\/?$/i);
    if (m && Number(m[1]) > page) return true;
  }
  return false;
}

Park.register({
  key: 'zopac4khd',
  name: '4KHD 3次元美图',
  version: '1.1.0',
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
  linkPatterns: ['(?:zopac\\.ssuu\\.uk|(?:www\\.|m\\.)?4khd\\.com)/content/(\\d+)/([^/]+)\\.html'],
  idPattern: '^\\d+$',
  BASE,

  // 内存缓存 id -> 详情页 URL，减少重复翻页扫描
  _urlCache: new Map(),

  async getPage(url) {
    const response = await this.http.get(url, {
      headers: { Referer: BASE + '/' }
    });
    if (!response.ok) {
      if (response.status === 404) throw Park.error('NOT_FOUND', '4KHD 页面不存在');
      throw Park.error('HTTP', '4KHD 请求失败：' + response.status, { status: response.status });
    }
    if (!response.body || response.body.length > 12 * 1024 * 1024) {
      throw Park.error('PARSE', '4KHD 页面为空或超出大小限制');
    }
    return {
      html: response.body,
      doc: Park.html.parse(response.body)
    };
  },

  cacheCards(items) {
    for (const item of items) {
      if (item && item.id && item.url) {
        this._urlCache.set(String(item.id), item.url);
      }
    }
  },

  async feed(key, { page = 1 } = {}) {
    const p = Math.max(1, Math.floor(Number(page) || 1));
    const paths = {
      newest: p === 1 ? '/' : '/page/' + p + '/',
      popular: p === 1 ? '/pages/popular' : '/pages/popular/' + p,
      cosplay: p === 1 ? '/pages/cosplay' : '/pages/cosplay/' + p,
      album: p === 1 ? '/pages/album' : '/pages/album/' + p
    };
    const { doc } = await this.getPage(BASE + (paths[key] || paths.newest));
    const items = extractCards(doc);
    this.cacheCards(items);
    return { items, page: p, hasNext: paginationHasNext(doc, p) || items.length >= 12 };
  },

  async search({ keyword, page = 1 } = {}) {
    const q = String(keyword || '').trim();
    const p = Math.max(1, Math.floor(Number(page) || 1));
    if (!q) return { items: [], page: p, hasNext: false };
    const url = BASE + '/?s=' + encodeURIComponent(q) + '&paged=' + p;
    const { doc } = await this.getPage(url);
    const items = extractCards(doc);
    this.cacheCards(items);
    return { items, page: p, hasNext: paginationHasNext(doc, p) || items.length >= 12 };
  },

  async resolveContentUrl(safeId) {
    const cached = this._urlCache.get(String(safeId));
    if (cached) return cached;

    const routes = [
      '/',
      '/pages/album',
      '/pages/cosplay',
      '/pages/popular',
      '/page/2/',
      '/page/3/'
    ];
    for (const route of routes) {
      try {
        const { doc } = await this.getPage(BASE + route);
        const cards = extractCards(doc);
        this.cacheCards(cards);
        const found = cards.find(x => String(x.id) === String(safeId));
        if (found) return found.url;
      } catch (_) {}
    }
    throw Park.error('NOT_FOUND', '无法定位该作品详情页，请从站内列表重新打开');
  },

  async detail(id) {
    const safeId = String(id || '').match(/^\d+$/)?.[0];
    if (!safeId) throw Park.error('NOT_FOUND', '4KHD 作品编号无效');
    const url = await this.resolveContentUrl(safeId);
    const { doc, html } = await this.getPage(url);
    const title =
      txt(doc.querySelector('h1')) ||
      txt(doc.querySelector('.entry-title')) ||
      txt(doc.querySelector('title')) ||
      ('4KHD album ' + safeId);
    const og = doc.querySelector('meta[property="og:image"]');
    const images = imageUrls(doc, url, html);
    const cover = abs(og && og.getAttribute('content'), url) || images[0] || '';
    return {
      id: safeId,
      title,
      url,
      cover,
      previews: images.slice(0, 8),
      mediaKind: 'comic',
      pages: images.length,
      description: txt(doc.querySelector('.entry-content p')) || '',
      chapters: null,
      singleChapterId: 'gallery'
    };
  },

  async chapter(id) {
    const safeId = String(id || '').match(/^\d+$/)?.[0];
    if (!safeId) throw Park.error('NOT_FOUND', '4KHD 作品编号无效');

    const firstUrl = await this.resolveContentUrl(safeId);
    const firstPage = await this.getPage(firstUrl);
    const urls = pageLinks(firstPage.doc, firstUrl);
    const all = [];

    for (const pageUrl of urls) {
      const pageData = pageUrl === firstUrl ? firstPage : await this.getPage(pageUrl);
      all.push(...imageUrls(pageData.doc, pageUrl, pageData.html));
    }

    const unique = [...new Set(all)];
    if (!unique.length) {
      throw Park.error('PARSE', '未提取到图片；网站可能调整了图片懒加载结构或需要浏览器验证');
    }
    return {
      pages: unique.map(url => ({ url, headers: { Referer: firstUrl } }))
    };
  },

  async random() {
    const result = await this.feed('newest', { page: 1 });
    if (!result.items.length) throw Park.error('NOT_FOUND', '暂时没有可用作品');
    return result.items[Math.floor(Math.random() * result.items.length)].id;
  }
});