/* 4KHD gallery source for HentaiPark.
 * Aligns with official cosplaytele / gallery pattern:
 *   type:comic + category:gallery, chapters:null, detail.thumbnails → 预览网格
 * Content via WordPress REST API (all images in one post body; no HTML pagination).
 * Entry: https://bswz.ssuu.uk/ → https://www.4khd.com/
 * Primary image mirrors: https://jmlva.uuss.uk/ , https://gknra.uuss.uk/
 * v1.1.1
 */
const BASE = 'https://www.4khd.com';
const API = BASE + '/wp-json/wp/v2/posts';
const PAGE_SIZE = 12;

const IMAGE_MIRRORS = [
  'https://jmlva.uuss.uk',
  'https://gknra.uuss.uk'
];
const PRIMARY_IMAGE_HOST = IMAGE_MIRRORS[0];

const IMAGE_HOSTS_RE = /(?:jmlva|gknra)\.uuss\.uk|pic\.4khd\.com|i[0-3]\.wp\.com/i;

function textOf(value) {
  return String(value == null ? '' : value)
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function abs(value, base = BASE) {
  if (!value) return '';
  try {
    const u = new URL(String(value).trim(), base);
    if (u.protocol !== 'https:') return '';
    return u.href;
  } catch (_) { return ''; }
}

function headerNumber(response, name) {
  const pair = Object.entries(response.headers || {}).find(
    ([key]) => key.toLowerCase() === name.toLowerCase()
  );
  return pair && /^\d+$/.test(String(pair[1])) ? Number(pair[1]) : null;
}

function isImageUrl(url) {
  if (!url || !/^https:\/\//i.test(url)) return false;
  if (/logo|avatar|icon|sprite|emoji|smiley|badge|blank\.(gif|png)/i.test(url)) return false;
  return /\.(jpe?g|png|webp|gif|avif)(?:[?#]|$)/i.test(url) ||
         IMAGE_HOSTS_RE.test(url);
}

function buildMirrorUrls(rawUrl) {
  const normalized = abs(rawUrl, PRIMARY_IMAGE_HOST);
  if (!normalized) return [];
  try {
    const u = new URL(normalized);
    const suffix = u.pathname + u.search + u.hash;
    const candidates = IMAGE_MIRRORS.map((origin) => origin + suffix);
    if (!IMAGE_MIRRORS.some((m) => normalized.startsWith(m + '/'))) {
      candidates.push(normalized);
    }
    return Array.from(new Set(candidates));
  } catch (_) {
    return [normalized];
  }
}

function rewriteImageUrl(rawUrl) {
  const candidates = buildMirrorUrls(rawUrl);
  return candidates[0] || '';
}

function imageHeadersFor(url) {
  let referer = PRIMARY_IMAGE_HOST + '/';
  try {
    const u = new URL(url);
    if (u.hostname === 'gknra.uuss.uk') {
      referer = 'https://gknra.uuss.uk/';
    } else if (u.hostname === 'jmlva.uuss.uk') {
      referer = 'https://jmlva.uuss.uk/';
    } else {
      referer = BASE + '/';
    }
  } catch (_) {}
  return {
    Referer: referer,
    Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8'
  };
}

function imagesFromPost(post) {
  const html = (post && post.content && post.content.rendered) || '';
  if (!html) return [];
  const doc = Park.html.parse(html);
  const out = [];
  const seen = new Set();
  const add = (raw) => {
    const u = abs(raw, PRIMARY_IMAGE_HOST);
    if (!u || !isImageUrl(u)) return;
    const rewritten = rewriteImageUrl(u) || u;
    const key = rewritten
      .replace(/^https?:\/\/[^/]+/, '')
      .replace(/[?&]w=\d+/g, '')
      .replace(/[?&]resize=[^&]+/g, '');
    if (seen.has(key)) return;
    seen.add(key);
    out.push(rewritten);
  };
  for (const img of doc.querySelectorAll('img')) {
    for (const attr of ['data-src', 'data-original', 'data-lazy-src', 'src']) {
      const v = img.getAttribute(attr);
      if (v) { add(v); break; }
    }
  }
  for (const a of doc.querySelectorAll('a[href]')) {
    const href = a.getAttribute('href') || '';
    if (isImageUrl(href)) add(href);
  }
  return out;
}

function featuredImage(post) {
  try {
    const media = post._embedded && post._embedded['wp:featuredmedia'];
    const m = Array.isArray(media) && media[0];
    if (m && m.source_url) {
      const u = abs(m.source_url, PRIMARY_IMAGE_HOST);
      return rewriteImageUrl(u) || u;
    }
  } catch (_) {}
  return '';
}

function itemFromPost(post) {
  if (!post || !post.id) return null;
  const title = textOf(post.title && post.title.rendered);
  if (!title) return null;
  const images = imagesFromPost(post);
  const cover = featuredImage(post) || (images[0] || '');
  return {
    id: String(post.id),
    title,
    cover,
    pages: images.length || undefined,
    mediaKind: 'comic',
    uploaded: post.date ? String(post.date).slice(0, 10) : ''
  };
}

async function fetchPosts(source, params) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v != null && v !== '') qs.set(k, String(v));
  }
  const response = await source.http.get(API + '?' + qs.toString());
  if (!response.ok) {
    if (response.status === 404) throw Park.error('NOT_FOUND', '4KHD 接口无数据');
    throw Park.error('HTTP', '4KHD 请求失败：' + response.status, { status: response.status });
  }
  let data;
  try { data = response.json(); } catch (_) {
    throw Park.error('PARSE', '4KHD 返回数据无法解析');
  }
  if (!Array.isArray(data)) data = [];
  return {
    data,
    totalPages: headerNumber(response, 'x-wp-totalpages'),
    total: headerNumber(response, 'x-wp-total')
  };
}

async function fetchPost(source, id) {
  const response = await source.http.get(
    API + '/' + encodeURIComponent(id) + '?_embed=1'
  );
  if (!response.ok) {
    if (response.status === 404) throw Park.error('NOT_FOUND', '作品不存在');
    throw Park.error('HTTP', '4KHD 请求失败：' + response.status, { status: response.status });
  }
  try { return response.json(); } catch (_) {
    throw Park.error('PARSE', '4KHD 返回数据无法解析');
  }
}

Park.register({
  key: 'zopac4khd',
  name: '4KHD 3次元美图',
  version: '1.1.1',
  minAppVersion: '0.9.2',
  type: 'comic',
  category: 'gallery',
  description: '4KHD 真人写真、Cosplay 与图片套图。主图源 jmlva.uuss.uk / gknra.uuss.uk，入口 bswz.ssuu.uk',
  homepage: 'https://bswz.ssuu.uk/',
  domains: [
    'bswz.ssuu.uk',
    'zopac.ssuu.uk',
    'jmlva.uuss.uk',
    'gknra.uuss.uk',
    '4khd.com',
    'www.4khd.com',
    'm.4khd.com'
  ],
  language: 'zh',
  network: { mode: 'browser', origin: BASE, vpnHint: true },
  imageHeaders: {
    Referer: PRIMARY_IMAGE_HOST + '/',
    Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8'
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
  linkPatterns: [
    '4khd\\.com/content/\\d+/[^/]+\\.html',
    '4khd\\.com/(?:\\?p=|archives/)(\\d+)'
  ],
  idPattern: '^\\d+$',
  BASE,
  IMAGE_MIRRORS,

  async feed(key, { page = 1 } = {}) {
    const p = Math.max(1, Math.floor(Number(page) || 1));
    const params = {
      page: p,
      per_page: PAGE_SIZE,
      _embed: 1,
      orderby: 'date',
      order: 'desc'
    };
    const result = await fetchPosts(this, params);
    const items = [];
    const seen = new Set();
    for (const post of result.data) {
      const item = itemFromPost(post);
      if (!item || seen.has(item.id)) continue;
      seen.add(item.id);
      items.push(item);
    }
    const hasNext = result.totalPages
      ? p < result.totalPages
      : items.length >= PAGE_SIZE;
    return { items, page: p, hasNext };
  },

  async search({ keyword, page = 1 } = {}) {
    const q = String(keyword || '').trim();
    const p = Math.max(1, Math.floor(Number(page) || 1));
    if (!q) return { items: [], page: p, hasNext: false };
    const result = await fetchPosts(this, {
      page: p,
      per_page: PAGE_SIZE,
      _embed: 1,
      search: q
    });
    const items = [];
    const seen = new Set();
    for (const post of result.data) {
      const item = itemFromPost(post);
      if (!item || seen.has(item.id)) continue;
      seen.add(item.id);
      items.push(item);
    }
    const hasNext = result.totalPages
      ? p < result.totalPages
      : items.length >= PAGE_SIZE;
    return { items, page: p, hasNext };
  },

  async detail(id) {
    const key = String(id || '').trim();
    if (!/^\d+$/.test(key)) throw Park.error('NOT_FOUND', '作品编号无效');
    const post = await fetchPost(this, key);
    const images = imagesFromPost(post);
    if (!images.length) throw Park.error('PARSE', '未解析到图集图片');
    const title = textOf(post.title && post.title.rendered) || ('4KHD ' + key);
    const cover = featuredImage(post) || images[0];
    const url = abs(post.link, BASE) || (BASE + '/?p=' + key);
    return {
      id: key,
      title,
      cover,
      url,
      pages: images.length,
      description: textOf(post.excerpt && post.excerpt.rendered) || '',
      authors: [],
      uploaded: post.date ? String(post.date).slice(0, 10) : '',
      chapters: null,
      thumbnails: images.map((u) => u)
    };
  },

  async chapter(id) {
    const key = String(id || '').trim();
    if (!/^\d+$/.test(key)) throw Park.error('NOT_FOUND', '作品编号无效');
    const post = await fetchPost(this, key);
    const images = imagesFromPost(post);
    if (!images.length) throw Park.error('PARSE', '未解析到图集图片');
    return {
      pages: images.map((url) => ({
        url,
        mirrors: buildMirrorUrls(url),
        headers: imageHeadersFor(url)
      }))
    };
  },

  async thumbnails(id, page = 1) {
    const key = String(id || '').trim();
    if (!/^\d+$/.test(key)) throw Park.error('NOT_FOUND', '作品编号无效');
    const post = await fetchPost(this, key);
    const images = imagesFromPost(post);
    const p = Math.max(1, Math.floor(Number(page) || 1));
    const size = 40;
    const start = (p - 1) * size;
    const slice = images.slice(start, start + size);
    return {
      thumbnails: slice.map((url) => ({ url })),
      hasNext: start + size < images.length
    };
  },

  async random() {
    const result = await this.feed('newest', { page: 1 });
    if (!result.items.length) throw Park.error('NOT_FOUND', '暂时没有可用作品');
    return result.items[Math.floor(Math.random() * result.items.length)].id;
  }
});
