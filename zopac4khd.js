/* 4KHD gallery source for HentaiPark.
 * type:comic + category:gallery, chapters:null, detail.thumbnails → 预览网格
 * WP REST API；入口 jmlva/gknra 可打开但只是 SW 壳，列表数据仍在 www.4khd.com
 * v1.3.0：多线路 API（自定义反代 → 主站 → allorigins 兜底）+ 图床优先 pic.4khd/i*.wp
 */
const ORIGIN = 'https://www.4khd.com';
const PAGE_SIZE = 12;

// 公共 CORS 反代兜底（主站不可达时）；可被站点设置 apiBase 覆盖
const PUBLIC_API_PROXIES = [
  'https://api.allorigins.win/raw?url=',
];

function textOf(value) {
  return String(value == null ? '' : value)
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function abs(value, base = ORIGIN) {
  if (!value) return '';
  try {
    const u = new URL(String(value).trim(), base);
    if (u.protocol !== 'https:') return '';
    return u.href;
  } catch (_) {
    return '';
  }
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
  return (
    /\.(jpe?g|png|webp|gif|avif)(?:[?#]|$)/i.test(url) ||
    /pic\.4khd\.com|i[0-3]\.wp\.com|googleusercontent\.com|img\.ssuu\.uk/i.test(url)
  );
}

function picPathFromUrl(url) {
  const s = String(url || '');
  let m = s.match(/pic\.4khd\.com(\/[^?\s"'<>]+)/i);
  if (m) return m[1];
  m = s.match(/img\.ssuu\.uk(\/-[^?\s"'<>]+)/i);
  if (m) return m[1];
  m = s.match(/googleusercontent\.com(\/-[^?\s"'<>]+)/i);
  if (m) return m[1];
  return '';
}

/** 主链 pic.4khd（301→googleusercontent），备用 i*.wp / img.ssuu */
function normalizeImage(url) {
  const raw = abs(url, ORIGIN);
  if (!raw || !isImageUrl(raw)) return null;
  const path = picPathFromUrl(raw);
  if (!path) return { url: raw, fallbacks: [] };
  const primary = 'https://pic.4khd.com' + path;
  const fallbacks = [];
  const push = (u) => {
    if (u && u !== primary && !fallbacks.includes(u)) fallbacks.push(u);
  };
  push('https://i0.wp.com/pic.4khd.com' + path);
  push('https://i1.wp.com/pic.4khd.com' + path);
  push('https://img.ssuu.uk' + path);
  if (raw !== primary) push(raw);
  return { url: primary, fallbacks };
}

function imagesFromPost(post) {
  const html = (post && post.content && post.content.rendered) || '';
  if (!html) return [];
  const doc = Park.html.parse(html);
  const out = [];
  const seen = new Set();
  const add = (raw) => {
    const norm = normalizeImage(raw);
    if (!norm) return;
    const key = (picPathFromUrl(norm.url) || norm.url).replace(/\/w\d+-rw\//gi, '/');
    if (seen.has(key)) return;
    seen.add(key);
    out.push(norm);
  };
  for (const img of doc.querySelectorAll('img')) {
    for (const attr of ['data-src', 'data-original', 'data-lazy-src', 'src']) {
      const v = img.getAttribute(attr);
      if (v) {
        add(v);
        break;
      }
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
      const norm = normalizeImage(m.source_url);
      return (norm && norm.url) || abs(m.source_url, ORIGIN);
    }
  } catch (_) {}
  return '';
}

function itemFromPost(post) {
  if (!post || !post.id) return null;
  const title = textOf(post.title && post.title.rendered);
  if (!title) return null;
  const images = imagesFromPost(post);
  const cover = featuredImage(post) || (images[0] && images[0].url) || '';
  return {
    id: String(post.id),
    title,
    cover,
    pages: images.length || undefined,
    mediaKind: 'comic',
    uploaded: post.date ? String(post.date).slice(0, 10) : '',
  };
}

function pageHeaders() {
  return {
    Referer: ORIGIN + '/',
    Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
  };
}

function toPageItems(images) {
  return images.map((img) => {
    if (typeof img === 'string') {
      return { url: img, headers: pageHeaders() };
    }
    return {
      url: img.url,
      headers: pageHeaders(),
      ...(img.fallbacks && img.fallbacks.length ? { fallbacks: img.fallbacks } : {}),
    };
  });
}

/** 组装候选 API 根：自定义反代 → 主站 → 公共 CORS 前缀 */
function apiCandidates(source) {
  const list = [];
  let custom = '';
  try {
    custom = String((source.settings && source.settings.apiBase) || '').trim();
  } catch (_) {}
  if (custom) {
    // 支持两种填法：
    // 1) https://my-worker.example.com   → 拼 /wp-json/...
    // 2) https://proxy/?url=             → 把完整 API URL 接在后面
    list.push({ kind: custom.includes('url=') || custom.endsWith('?') ? 'prefix' : 'origin', value: custom.replace(/\/+$/, '') });
  }
  list.push({ kind: 'origin', value: ORIGIN });
  for (const p of PUBLIC_API_PROXIES) {
    list.push({ kind: 'prefix', value: p });
  }
  return list;
}

function buildApiUrl(candidate, pathAndQuery) {
  // pathAndQuery 形如 /wp-json/wp/v2/posts?page=1
  if (candidate.kind === 'prefix') {
    return candidate.value + encodeURIComponent(ORIGIN + pathAndQuery);
  }
  return candidate.value + pathAndQuery;
}

async function httpGetJson(source, pathAndQuery) {
  const candidates = apiCandidates(source);
  let lastErr = null;
  for (const c of candidates) {
    const url = buildApiUrl(c, pathAndQuery);
    try {
      const response = await source.http.get(url);
      if (!response.ok) {
        lastErr = Park.error('HTTP', '4KHD 请求失败：' + response.status, {
          status: response.status,
        });
        // 404 on primary is real not-found; on proxy try next
        if (response.status === 404 && c.value === ORIGIN) {
          throw Park.error('NOT_FOUND', '作品不存在');
        }
        continue;
      }
      let data;
      try {
        data = response.json();
      } catch (_) {
        lastErr = Park.error('PARSE', '4KHD 返回数据无法解析');
        continue;
      }
      return { data, response, via: c.value };
    } catch (e) {
      if (e && e.code === 'NOT_FOUND') throw e;
      lastErr = e;
    }
  }
  throw (
    lastErr ||
    Park.error(
      'NETWORK',
      '无法连接 4KHD API。浏览器能开 jmlva/gknra 只是入口页；列表需访问 www.4khd.com。请开 VPN，或在站点设置里填写可直连的 API 反代地址。'
    )
  );
}

async function fetchPosts(source, params) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v != null && v !== '') qs.set(k, String(v));
  }
  const path = '/wp-json/wp/v2/posts?' + qs.toString();
  const { data, response } = await httpGetJson(source, path);
  const arr = Array.isArray(data) ? data : [];
  return {
    data: arr,
    totalPages: headerNumber(response, 'x-wp-totalpages'),
    total: headerNumber(response, 'x-wp-total'),
  };
}

async function fetchPost(source, id) {
  const path = '/wp-json/wp/v2/posts/' + encodeURIComponent(id) + '?_embed=1';
  const { data } = await httpGetJson(source, path);
  if (!data || !data.id) throw Park.error('NOT_FOUND', '作品不存在');
  return data;
}

Park.register({
  key: 'zopac4khd',
  name: '4KHD 3次元美图',
  version: '1.3.0',
  minAppVersion: '0.9.2',
  type: 'comic',
  category: 'gallery',
  description:
    '4KHD 真人写真、Cosplay。列表走 www.4khd.com API（可设反代）；图床优先 pic.4khd/i*.wp。jmlva/gknra 仅入口壳。',
  homepage: 'https://jmlva.uuss.uk/',
  domains: [
    'jmlva.uuss.uk',
    'gknra.uuss.uk',
    'bswz.ssuu.uk',
    'zopac.ssuu.uk',
    'img.ssuu.uk',
    'allorigins.win',
    '4khd.com',
    'www.4khd.com',
    'm.4khd.com',
    'pic.4khd.com',
    'img.4khd.com',
  ],
  language: 'zh',
  network: { mode: 'browser', origin: ORIGIN, vpnHint: true },
  imageHeaders: {
    Referer: ORIGIN + '/',
    Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
  },
  imageNetwork: {
    mode: 'browser',
    origin: ORIGIN,
    headers: {
      Referer: ORIGIN + '/',
      Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
    },
    domains: [
      'pic.4khd.com',
      'img.4khd.com',
      'i0.wp.com',
      'i1.wp.com',
      'i2.wp.com',
      'i3.wp.com',
      'img.ssuu.uk',
      'jmlva.uuss.uk',
      'gknra.uuss.uk',
      'yt3.googleusercontent.com',
      'yt4.googleusercontent.com',
      'lh3.googleusercontent.com',
      'lh4.googleusercontent.com',
      'lh5.googleusercontent.com',
      'lh6.googleusercontent.com',
      'googleusercontent.com',
      '4khd.com',
      'www.4khd.com',
      'm.4khd.com',
    ],
  },
  settings: [
    {
      key: 'apiBase',
      type: 'text',
      label: 'API 反代地址（可选）',
      default: '',
      description:
        '主站 www.4khd.com 被墙时填写。支持：① 反代根 https://你的域名（自动拼 /wp-json/...）；② CORS 前缀 https://xxx/?url=。留空则主站失败后自动试公共反代。',
    },
  ],
  browseLayout: 'grid',
  defaultFeed: 'newest',
  feeds: [
    { key: 'newest', label: '最新更新' },
    { key: 'popular', label: '热门排行' },
    { key: 'cosplay', label: 'Cosplay' },
    { key: 'album', label: '写真套图' },
  ],
  searchHint: '搜索模特、写真名称或作品标题',
  linkPatterns: [
    '4khd\\.com/content/\\d+/[^/]+\\.html',
    '4khd\\.com/(?:\\?p=|archives/)(\\d+)',
    'jmlva\\.uuss\\.uk/.*',
    'gknra\\.uuss\\.uk/.*',
  ],
  idPattern: '^\\d+$',
  BASE: ORIGIN,

  async feed(key, { page = 1 } = {}) {
    const p = Math.max(1, Math.floor(Number(page) || 1));
    const result = await fetchPosts(this, {
      page: p,
      per_page: PAGE_SIZE,
      _embed: 1,
      orderby: 'date',
      order: 'desc',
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

  async search({ keyword, page = 1 } = {}) {
    const q = String(keyword || '').trim();
    const p = Math.max(1, Math.floor(Number(page) || 1));
    if (!q) return { items: [], page: p, hasNext: false };
    const result = await fetchPosts(this, {
      page: p,
      per_page: PAGE_SIZE,
      _embed: 1,
      search: q,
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
    const title = textOf(post.title && post.title.rendered) || '4KHD ' + key;
    const cover = featuredImage(post) || images[0].url;
    const url = abs(post.link, ORIGIN) || ORIGIN + '/?p=' + key;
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
      thumbnails: images.map((img) => img.url),
    };
  },

  async chapter(id) {
    const key = String(id || '').trim();
    if (!/^\d+$/.test(key)) throw Park.error('NOT_FOUND', '作品编号无效');
    const post = await fetchPost(this, key);
    const images = imagesFromPost(post);
    if (!images.length) throw Park.error('PARSE', '未解析到图集图片');
    return { pages: toPageItems(images) };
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
      thumbnails: slice.map((img) => ({ url: img.url })),
      hasNext: start + size < images.length,
    };
  },

  async random() {
    const result = await this.feed('newest', { page: 1 });
    if (!result.items.length) throw Park.error('NOT_FOUND', '暂时没有可用作品');
    return result.items[Math.floor(Math.random() * result.items.length)].id;
  },
});
