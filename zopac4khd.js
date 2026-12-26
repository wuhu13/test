/* 4KHD gallery source for HentaiPark.
 * 直连优先：jmlva/gknra/bswz（浏览器 SW 反代后可出 JSON），图床 img.ssuu.uk
 * API 失败则回落 www.4khd.com / allorigins
 * v1.4.0
 */
const ORIGIN = 'https://www.4khd.com';
// 用户可直连入口（SW 激活后同源 /wp-json 可用）
const MIRRORS = [
  'https://jmlva.uuss.uk',
  'https://gknra.uuss.uk',
  'https://bswz.ssuu.uk',
  'https://xcshn.uuss.uk',
];
const PRIMARY = MIRRORS[0];
const PAGE_SIZE = 12;
const PUBLIC_API_PROXIES = ['https://api.allorigins.win/raw?url='];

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

/** 抽出图床路径（/-ID/... 或 /pic 后路径） */
function picPathFromUrl(url) {
  const s = String(url || '');
  let m = s.match(/pic\.4khd\.com(\/[^?\s"'<>]+)/i);
  if (m) return m[1];
  m = s.match(/img\.ssuu\.uk(\/-[^?\s"'<>]+)/i);
  if (m) return m[1];
  m = s.match(/(?:yt\d|lh\d|ci\d)\.googleusercontent\.com(\/-[^?\s"'<>]+)/i);
  if (m) return m[1];
  m = s.match(/i[0-3]\.wp\.com\/(?:pic\.4khd\.com|yt\d\.googleusercontent\.com)(\/[^?\s"'<>]+)/i);
  if (m) return m[1];
  return '';
}

/**
 * 图床优先 img.ssuu.uk（用户直连可开，302 到 i0.wp/googleusercontent）
 * 备用：i0.wp.com/pic.4khd、pic.4khd、原链
 */
function normalizeImage(url) {
  const raw = abs(url, ORIGIN);
  if (!raw || !isImageUrl(raw)) return null;
  const path = picPathFromUrl(raw);
  if (!path) return { url: raw, fallbacks: [] };
  // 统一成以 / 开头的路径；img.ssuu.uk 要 /-ID 或完整 pic 路径
  const primary = 'https://img.ssuu.uk' + path;
  const fallbacks = [];
  const push = (u) => {
    if (u && u !== primary && !fallbacks.includes(u)) fallbacks.push(u);
  };
  push('https://i0.wp.com/pic.4khd.com' + path);
  push('https://i1.wp.com/pic.4khd.com' + path);
  push('https://pic.4khd.com' + path);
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
    Referer: PRIMARY + '/',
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

function looksLikeShellOrHtml(text) {
  const s = String(text || '').trim().slice(0, 80).toLowerCase();
  return s.startsWith('<!doctype') || s.startsWith('<html') || s.startsWith('<head');
}

function apiCandidates(source) {
  const list = [];
  let custom = '';
  try {
    custom = String((source.settings && source.settings.apiBase) || '').trim();
  } catch (_) {}
  if (custom) {
    list.push({
      kind: custom.includes('url=') || custom.endsWith('?') ? 'prefix' : 'origin',
      value: custom.replace(/\/+$/, ''),
    });
  }
  // 直连镜像优先（浏览器模式 + SW 后 /wp-json 可用）
  for (const m of MIRRORS) {
    list.push({ kind: 'origin', value: m });
  }
  list.push({ kind: 'origin', value: ORIGIN });
  for (const p of PUBLIC_API_PROXIES) {
    list.push({ kind: 'prefix', value: p });
  }
  return list;
}

function buildApiUrl(candidate, pathAndQuery) {
  if (candidate.kind === 'prefix') {
    return candidate.value + encodeURIComponent(ORIGIN + pathAndQuery);
  }
  return candidate.value + pathAndQuery;
}

async function warmMirror(source) {
  // 浏览器模式下先打一次首页，尽量挂上镜像 SW，后续同源 /wp-json 才有数据
  if (warmMirror._done) return;
  warmMirror._done = true;
  try {
    await source.http.get(PRIMARY + '/');
  } catch (_) {}
}

async function httpGetJson(source, pathAndQuery) {
  await warmMirror(source);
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
        if (response.status === 404 && c.value === ORIGIN) {
          throw Park.error('NOT_FOUND', '作品不存在');
        }
        continue;
      }
      // 镜像未激活 SW 时会返回入口 HTML 壳，跳过
      let rawText = '';
      try {
        if (typeof response.text === 'function') rawText = response.text();
      } catch (_) {}
      if (rawText && looksLikeShellOrHtml(rawText)) {
        lastErr = Park.error('PARSE', '镜像返回入口页（SW 未就绪），试下一条线路');
        continue;
      }
      let data;
      try {
        data = response.json();
      } catch (_) {
        // 有的实现 text/json 互斥，再试 text 解析
        try {
          const t = rawText || (typeof response.text === 'function' ? response.text() : '');
          if (looksLikeShellOrHtml(t)) {
            lastErr = Park.error('PARSE', '镜像返回入口页，试下一条线路');
            continue;
          }
          data = JSON.parse(t);
        } catch (e2) {
          lastErr = Park.error('PARSE', '4KHD 返回数据无法解析');
          continue;
        }
      }
      if (data == null) {
        lastErr = Park.error('PARSE', '4KHD 返回空数据');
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
      '无法连接 4KHD。请确认可打开 jmlva.uuss.uk；或在站点设置填写 API 反代。'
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
  version: '1.4.0',
  minAppVersion: '0.9.2',
  type: 'comic',
  category: 'gallery',
  description:
    '4KHD 直连：API 优先 jmlva/gknra/bswz，图床 img.ssuu.uk。镜像 SW 未就绪时自动回落主站/公共反代。',
  homepage: 'https://jmlva.uuss.uk/',
  domains: [
    'jmlva.uuss.uk',
    'gknra.uuss.uk',
    'bswz.ssuu.uk',
    'xcshn.uuss.uk',
    'img.ssuu.uk',
    'ssuu.gghh.uk',
    'allorigins.win',
    '4khd.com',
    'www.4khd.com',
    'm.4khd.com',
    'pic.4khd.com',
    'img.4khd.com',
  ],
  language: 'zh',
  // origin 用可直连镜像，便于浏览器模式挂上 SW 后同源拉 /wp-json
  network: { mode: 'browser', origin: PRIMARY, vpnHint: false },
  imageHeaders: {
    Referer: PRIMARY + '/',
    Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
  },
  imageNetwork: {
    mode: 'browser',
    origin: PRIMARY,
    headers: {
      Referer: PRIMARY + '/',
      Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
    },
    domains: [
      'img.ssuu.uk',
      'jmlva.uuss.uk',
      'gknra.uuss.uk',
      'bswz.ssuu.uk',
      'i0.wp.com',
      'i1.wp.com',
      'i2.wp.com',
      'i3.wp.com',
      'pic.4khd.com',
      'img.4khd.com',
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
        '优先于内置线路。① https://你的域名 → 拼 /wp-json/...；② https://xxx/?url= CORS 前缀。一般留空即可。',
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
    'jmlva\\.uuss\\.uk/content/\\d+/[^/]+\\.html',
    'jmlva\\.uuss\\.uk/.*',
    'gknra\\.uuss\\.uk/.*',
  ],
  idPattern: '^\\d+$',
  BASE: PRIMARY,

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
    const url =
      abs(post.link, ORIGIN) ||
      PRIMARY + '/?p=' + key;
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
