//JavaScript
/* 由 tools/build_gallery_sources.mjs 生成；请修改模板与站点配置。 */
(function () {
  'use strict';
  const SITE = {
    "key": "cosplaytele_enhanced",
    "name": "CosplayTele 增强版",
    "domain": "cosplaytele.com",
    "home": "https://cosplaytele.com",
    "api": "https://cosplaytele.com/wp-json/wp/v2",
    "color": "#E94F93",
    "language": "en",
    "description": "Cosplay 写真图集，支持热门、角色搜索、整套阅读与视频播放",
    "ero": 194,
    "nude": 193,
    "categories": [],
    "excludeCategories": [],
    "excludeTags": [],
    "aiCategories": [589],
    "aiTags": [],
    "popular": "/",
    "popularSelector": "",
    "month": "",
    "week": "",
    "titleNoise": ""
  };
  const HLS_HOST = 'cossora.stream';
  const PAGE_SIZE = 20;
  const EXCLUDES = { categories: SITE.excludeCategories, tags: SITE.excludeTags };
  const cache = new Map();
  const popularCache = new Map();
  const videoCache = new Map();
  const option = {
    key: 'rating', label: '站点分级', type: 'select', default: 'all',
    values: [
      { value: 'all', label: '全部' },
      { value: 'ero', label: '非裸露分类' },
      { value: 'nude', label: '裸露分类' },
    ]
  };
  const filters = [
    ...(SITE.ero ? [option] : []),
    { key: 'category', label: '分类', type: 'select', default: '', dynamic: true,
      ...(SITE.ero ? { dependsOn: ['rating'] } : {}), values: [] }
  ];
  function hostAllowed(url, domain = SITE.domain) {
    try {
      const u = new URL(url);
      return u.protocol === 'https:' && !u.username && !u.password && (!u.port || u.port === '443') &&
        (u.hostname === domain || u.hostname.endsWith('.' + domain));
    } catch (_) { return false; }
  }
  function imageAllowed(url) {
    try { const u = new URL(String(url || '').trim()); return !!Park.url.parse(u.href, u.href, [u.hostname]); } catch (_) { return false; }
  }
  function idValue(id) {
    let value;
    try { value = decodeURIComponent(String(id)); } catch (_) { throw Park.error('NOT_FOUND', '图集编号无效'); }
    if (!/^[\p{L}\p{N}_-]{1,240}$/u.test(value)) throw Park.error('NOT_FOUND', '图集编号无效');
    return value;
  }
  function numberFilter(value) {
    if (value === undefined || value === null || value === '') return '';
    if (!/^[1-9]\d{0,9}$/.test(String(value))) throw Park.error('CONFIG', '图片筛选参数无效');
    return String(value);
  }
  function pageNumber(value) { return Math.max(1, Math.floor(Number(value) || 1)); }
  function text(value) { return Park.html.strip(String(value || '')); }
  function title(post) { return text(post && post.title && post.title.rendered).replace(SITE.titleNoise ? new RegExp(SITE.titleNoise, 'i') : /$^/, '').trim(); }
  function terms(post, taxonomy) {
    return (post._embedded && post._embedded['wp:term'] || []).flat()
      .filter(t => t && t.taxonomy === taxonomy && Number.isInteger(t.id));
  }
  function excludes(source) {
    return {
      categories: [...EXCLUDES.categories, ...(source.config.blockAI ? SITE.aiCategories : [])],
      tags: [...EXCLUDES.tags, ...(source.config.blockAI ? SITE.aiTags : [])]
    };
  }
  function allowed(source, post, filters = {}) {
    if (!post || !Number.isSafeInteger(post.id) || post.id < 1) return false;
    const categories = post.categories || [], tags = post.tags || [], blocked = excludes(source);
    if (categories.some(c => blocked.categories.includes(c)) || tags.some(t => blocked.tags.includes(t))) return false;
    if (SITE.categories.length && !SITE.categories.some(c => categories.includes(c))) return false;
    if (SITE.ero && !categories.includes(SITE.ero) && !categories.includes(SITE.nude)) return false;
    if (filters.rating === 'ero' && (!categories.includes(SITE.ero) || categories.includes(SITE.nude))) return false;
    if (filters.rating === 'nude' && !categories.includes(SITE.nude)) return false;
    if (filters.category && !categories.includes(Number(filters.category))) return false;
    if (filters.tag && !tags.includes(Number(filters.tag))) return false;
    return true;
  }
  function images(post) {
    const doc = Park.html.parse(post.content && post.content.rendered || ''), out = [], seen = new Set();
    for (const img of doc.querySelectorAll('img')) {
      const url = Park.html.unescape(
        img.getAttribute('data-src') || img.getAttribute('data-lazy-src') ||
        img.getAttribute('src') || ''
      ).trim();
      if (!imageAllowed(url) || !/\.(?:jpe?g|png|webp|gif)$/i.test(new URL(url).pathname)) continue;
      if (!new URL(url).pathname.includes('/wp-content/uploads/')) continue;
      const width = Number(img.getAttribute('width')) || 0, height = Number(img.getAttribute('height')) || 0;
      if ((width && height && Math.max(width, height) < 500) || seen.has(url)) continue;
      seen.add(url);
      out.push({ url, ...(width ? { width } : {}), ...(height ? { height } : {}) });
    }
    return out;
  }
  function remember(post) {
    cache.delete(String(post.id));
    cache.set(String(post.id), { post, time: Date.now() });
    while (cache.size > 40) cache.delete(cache.keys().next().value);
  }

  // =========================================
  // Cossora 视频【v0.6.0】
  // 规则：无 token 的 m3u8 一定无效，绝不返回给播放器。
  // 原生播放只接受带 ?token= 的有效 HLS。
  // 拿不到 token -> 立刻 WEB_FALLBACK -> webVideo 声明式 WebView。
  // =========================================
  function normalizeEscapes(raw) {
    return String(raw || '')
      .replace(/\\\//g, '/')
      .replace(/\\"/g, '"')
      .replace(/\\'/g, "'")
      .replace(/&amp;/g, '&')
      .replace(/&#038;/g, '&')
      .replace(/&#x2F;/gi, '/')
      .replace(/\\u0026/gi, '&')
      .replace(/\\u003d/gi, '=')
      .replace(/\\u002f/gi, '/')
      .replace(/\\u002e/gi, '.')
      .replace(/%2f/gi, '/')
      .replace(/%3a/gi, ':')
      .replace(/%3f/gi, '?')
      .replace(/%3d/gi, '=')
      .replace(/%26/gi, '&')
      .replace(/%2e/gi, '.');
  }
  function hasTokenParam(raw) {
    try {
      const u = new URL(raw, SITE.home);
      return !!(u.searchParams.get('token') || '').trim();
    } catch (_) { return false; }
  }
  function validCossoraHls(raw) {
    try {
      const u = new URL(raw, SITE.home);
      return u.protocol === 'https:' &&
        (u.hostname === HLS_HOST || u.hostname.endsWith('.' + HLS_HOST)) &&
        (!u.port || u.port === '443') &&
        !u.username && !u.password &&
        /\.m3u8$/i.test(u.pathname);
    } catch (_) { return false; }
  }
  function extractUuid(raw) {
    if (!raw) return null;
    const m = String(raw).match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
    return m ? m[0].toLowerCase() : null;
  }
  function extractJwts(raw) {
    const s = normalizeEscapes(raw);
    const out = [];
    const re = /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g;
    let m;
    while ((m = re.exec(s))) {
      if (!out.includes(m[0])) out.push(m[0]);
    }
    const tre = /["']?token["']?\s*[:=]\s*["']([A-Za-z0-9._-]{16,})["']/gi;
    while ((m = tre.exec(s))) {
      if (!out.includes(m[1])) out.push(m[1]);
    }
    return out;
  }
  function decodeJwtVideoId(jwt) {
    try {
      const parts = String(jwt).split('.');
      if (parts.length < 2) return null;
      let b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      while (b64.length % 4) b64 += '=';
      let json;
      if (typeof atob === 'function') json = atob(b64);
      else if (typeof Buffer !== 'undefined') json = Buffer.from(b64, 'base64').toString('utf8');
      else return null;
      const payload = JSON.parse(json);
      return payload && (payload.videoId || payload.video_id || payload.id) || null;
    } catch (_) { return null; }
  }
  function embedFromCossoraUrl(raw) {
    try {
      const u = new URL(raw, SITE.home);
      if (u.hostname !== HLS_HOST && !u.hostname.endsWith('.' + HLS_HOST)) return null;
      const m = u.pathname.match(/\/(?:api-embed|embed|v|video|player)\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i);
      if (m && m[1]) return `https://${HLS_HOST}/api-embed/${m[1]}/`;
    } catch (_) {}
    return null;
  }
  function isChallengeResponse(status, body) {
    if (status === 403 || status === 429 || status === 503) return true;
    const s = String(body || '').slice(0, 4000);
    return /Just a moment|cf-chl|challenge-platform|Attention Required|Cloudflare/i.test(s);
  }
  async function httpGetSafe(source, url, headers) {
    let current = url;
    for (let i = 0; i < 3; i++) {
      let res;
      try {
        res = await source.http.get(current, { headers: { ...(headers || {}) } });
      } catch (_) {
        return { ok: false, status: 0, url: current, text: '', challenge: false };
      }
      const status = Number(res && res.status) || 0;
      const respHeaders = (res && res.headers) || {};
      const finalUrl = (res && (res.url || res.finalUrl)) || current;
      let body = '';
      try {
        if (res && typeof res.text === 'function') body = await res.text();
        else if (res && typeof res.body === 'string') body = res.body;
      } catch (_) {}
      if (status >= 300 && status < 400) {
        const locPair = Object.entries(respHeaders).find(([k]) => k.toLowerCase() === 'location');
        const loc = locPair && locPair[1];
        if (loc) {
          try {
            current = new URL(String(loc), current).href;
            continue;
          } catch (_) {}
        }
      }
      const challenge = isChallengeResponse(status, body);
      return {
        ok: status >= 200 && status < 300 && !challenge,
        status,
        url: finalUrl || current,
        text: String(body || ''),
        challenge
      };
    }
    return { ok: false, status: 0, url: current, text: '', challenge: false };
  }
  function extractHlsUrls(html, baseUrl = SITE.home, requireToken = true) {
    const source = normalizeEscapes(html);
    const results = [];
    const seen = new Set();
    function push(raw) {
      if (!raw) return;
      try {
        const resolved = new URL(raw, baseUrl).href;
        if (!validCossoraHls(resolved)) return;
        if (requireToken && !hasTokenParam(resolved)) return;
        if (!seen.has(resolved)) {
          seen.add(resolved);
          results.push(resolved);
        }
      } catch (_) {}
    }
    const absRegex = /https?:\/\/(?:[a-z0-9-]+\.)?cossora\.stream\/[^"'<>\\\s)]*?\.m3u8(?:\?[^"'<>\\\s)]*)?/gi;
    let m;
    while ((m = absRegex.exec(source))) {
      push(m[0].replace(/^http:/i, 'https:').replace(/[),;'"]+$/, ''));
    }
    const protRelRegex = /["'=]\s*(\/\/[a-z0-9.-]*cossora\.stream\/[^\s"'<>)]*?\.m3u8(?:\?[^\s"'<>)]*)?)/gi;
    while ((m = protRelRegex.exec(source))) {
      push('https:' + m[1].replace(/[),;'"]+$/, ''));
    }
    const relRegex = /["'=(:,\s]\s*((?:\/[^\s"'<>)]*?|[a-z0-9_][^\s"'<>)]*?)\.m3u8(?:\?[^\s"'<>)]*)?)/gi;
    while ((m = relRegex.exec(source))) {
      const raw = m[1].replace(/[),;'"]+$/, '');
      if (!/^https?:/i.test(raw)) push(raw);
    }
    return results;
  }
  function extractCossoraEmbeds(html, baseUrl = SITE.home) {
    const source = normalizeEscapes(html);
    const embeds = [];
    const seen = new Set();
    function push(rawUrl) {
      if (!rawUrl) return;
      try {
        let u;
        if (/^\/(?:api-embed|embed|v|video|player)\//i.test(rawUrl)) {
          u = new URL(rawUrl, `https://${HLS_HOST}`);
        } else if (/^[a-zA-Z0-9_-]+\.m3u8/i.test(rawUrl)) {
          return;
        } else {
          u = new URL(rawUrl, baseUrl);
        }
        if (u.protocol !== 'https:' && u.protocol !== 'http:') return;
        u.protocol = 'https:';
        if (u.hostname !== HLS_HOST && !u.hostname.endsWith('.' + HLS_HOST)) return;
        if (/\.m3u8$/i.test(u.pathname)) return;
        const clean = u.href.replace(/\/+$/, '') + '/';
        if (!seen.has(clean)) { seen.add(clean); embeds.push(clean); }
      } catch (_) {}
    }
    const doc = Park.html.parse(source);
    for (const iframe of doc.querySelectorAll('iframe')) {
      push(
        iframe.getAttribute('src') ||
        iframe.getAttribute('data-src') ||
        iframe.getAttribute('data-lazy-src') ||
        iframe.getAttribute('data-litespeed-src')
      );
    }
    for (const video of doc.querySelectorAll('video, source')) {
      push(video.getAttribute('src') || video.getAttribute('data-src'));
    }
    const urlRegex = /https?:\/\/(?:[a-z0-9-]+\.)?cossora\.stream\/(?:api-embed|embed|v|video|player)\/[0-9a-zA-Z_-]+(?:\/[^"'<>\\\s)]*)?/gi;
    let m;
    while ((m = urlRegex.exec(source))) {
      const raw = m[0].replace(/[),;'"]+$/, '');
      if (!/\.m3u8(?:\?|$)/i.test(raw)) push(raw);
    }
    const relRegex = /["'=(:,\s]\s*(\/(?:api-embed|embed|v|video|player)\/[0-9a-zA-Z_-]+(?:\/[^"'<>\\\s)]*)?)/gi;
    while ((m = relRegex.exec(source))) {
      const raw = m[1].replace(/[),;'"]+$/, '');
      if (!/\.m3u8(?:\?|$)/i.test(raw)) push(raw);
    }
    if (!embeds.length && /cossora|api-embed|player|video/i.test(source)) {
      const uuidRegex = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
      let uMatch;
      while ((uMatch = uuidRegex.exec(source))) {
        if (uMatch[0].length === 36) push(`https://${HLS_HOST}/api-embed/${uMatch[0]}/`);
      }
    }
    return embeds;
  }
  function hasVideoHint(blob) {
    return /cossora\.stream|api-embed|\.m3u8|<iframe|<video|\[video|video-player|player-embed/i.test(String(blob || ''));
  }
  function extractTargetsFromBlob(blob, baseUrl = SITE.home, fallbackUrl = SITE.home) {
    const targets = [];
    const seen = new Set();
    function add(kind, url, embedUrl) {
      if (!url) return;
      const key = kind + ':' + url;
      if (seen.has(key)) return;
      seen.add(key);
      targets.push({ id: 'video-' + targets.length, kind, url, ...(embedUrl ? { embedUrl } : {}) });
    }
    // 只提取带 token 的 m3u8
    for (const hls of extractHlsUrls(blob, baseUrl, true)) {
      add('hls', hls, embedFromCossoraUrl(hls));
    }
    for (const emb of extractCossoraEmbeds(blob, baseUrl)) {
      add('frame', emb, emb);
    }
    // 没有任何 UUID/m3u8，但内容里出现视频特征，也保留 WebView 入口
    if (!targets.length && hasVideoHint(blob)) {
      add('web', fallbackUrl, fallbackUrl);
    }
    return targets;
  }
  function videoTargets(post) {
    const baseUrl = hostAllowed(post.link) ? post.link : SITE.home;
    const blob = [
      post.content?.rendered || '',
      post.excerpt?.rendered || '',
      post.meta ? JSON.stringify(post.meta) : '',
      post.acf ? JSON.stringify(post.acf) : ''
    ].join('\n');
    return extractTargetsFromBlob(blob, baseUrl, baseUrl);
  }
  async function resolvePostVideos(source, post) {
    const postId = String(post.id);
    const cached = videoCache.get(postId);
    if (cached && Date.now() - cached.time < 30 * 1000) return cached.targets;
    let targets = videoTargets(post);
    const postUrl = hostAllowed(post.link) ? post.link : (SITE.home + '/?p=' + postId);
    try {
      const res = await httpGetSafe(source, postUrl, { Referer: SITE.home + '/' });
      if (res.ok && res.text) {
        const pageTargets = extractTargetsFromBlob(res.text, res.url || postUrl, postUrl);
        const merged = [];
        const seen = new Set();
        for (const t of [...targets, ...pageTargets]) {
          const k = t.kind + ':' + t.url;
          if (!seen.has(k)) { seen.add(k); merged.push(t); }
        }
        merged.forEach((t, i) => { t.id = 'video-' + i; });
        targets = merged;
      } else if (!targets.length && res.text && hasVideoHint(res.text)) {
        targets = [{ id: 'video-0', kind: 'web', url: postUrl, embedUrl: postUrl }];
      }
    } catch (_) {}
    videoCache.delete(postId);
    videoCache.set(postId, { time: Date.now(), targets });
    while (videoCache.size > 30) videoCache.delete(videoCache.keys().next().value);
    return targets;
  }
  function item(post) {
    const pages = images(post);
    const videos = videoTargets(post);
    const media = (post._embedded && post._embedded['wp:featuredmedia'] || [])[0];
    const mediaUrl = media && media.source_url;
    const cover = imageAllowed(mediaUrl) ? mediaUrl : (pages[0] && pages[0].url || '');
    const hasMeta = (post.categories || []).length > 0 || (post.tags || []).length > 0;
    if ((!pages.length && !videos.length && !cover && !hasMeta) || !title(post)) return null;
    const size = imageAllowed(mediaUrl) ? (media.media_details || {}) : (pages[0] || {});
    const category = terms(post, 'category').map(t => text(t.name)).join(' · ');
    return {
      id: String(post.id), title: title(post), cover, pages: pages.length,
      uploaded: post.date || '', category,
      ...(size.width > 0 && size.height > 0 ? { coverAspect: size.width / size.height } : {}),
      tags: terms(post, 'post_tag').map(t => text(t.name))
    };
  }
  function headersNumber(response, name) {
    const pair = Object.entries(response.headers || {}).find(([key]) => key.toLowerCase() === name);
    return pair && /^\d+$/.test(String(pair[1])) ? Number(pair[1]) : null;
  }
  function filtersFor(source, filters = {}) {
    const blocked = excludes(source), categories = [...SITE.categories];
    const params = {};
    if (SITE.ero) {
      const rating = filters.rating || 'all';
      if (!['all', 'ero', 'nude'].includes(rating)) throw Park.error('CONFIG', '图片筛选参数无效');
      categories.push(...(rating === 'ero' ? [SITE.ero] : rating === 'nude' ? [SITE.nude] : [SITE.ero, SITE.nude]));
      if (rating === 'ero') blocked.categories.push(SITE.nude);
    }
    const category = numberFilter(filters.category), tag = numberFilter(filters.tag);
    if (category) params.categories = category;
    else if (categories.length) params.categories = categories.join(',');
    if (tag) params.tags = tag;
    if (blocked.categories.length) params.categories_exclude = blocked.categories.join(',');
    if (blocked.tags.length) params.tags_exclude = blocked.tags.join(',');
    return params;
  }
  async function posts(source, params) {
    const response = await source.http.get(SITE.api + '/posts', { params: { _embed: 'wp:term,wp:featuredmedia', ...params } });
    if (!response.ok) {
      let code;
      try { code = response.json().code; } catch (_) {}
      if (response.status === 400 && code === 'rest_post_invalid_page_number') return { data: [], response, ended: true };
      throw Park.error('HTTP', 'HTTP ' + response.status, { status: response.status });
    }
    const data = response.json();
    if (!Array.isArray(data)) throw Park.error('PARSE', '图集数据格式无效');
    data.forEach(remember);
    return { data, response, ended: false };
  }
  async function categoryOptions(source, rating = 'all') {
    const allowedIds = SITE.ero ? (rating === 'ero' ? [SITE.ero] : rating === 'nude' ? [SITE.nude] : [SITE.ero, SITE.nude]) : SITE.categories;
    const data = [];
    let pages = 1;
    for (let page = 1; page <= pages; page++) {
      const response = source.http.ensureOk(await source.http.get(SITE.api + '/categories', {
        params: { hide_empty: true, per_page: 100, page, orderby: 'count', order: 'desc',
          ...(allowedIds.length ? { include: allowedIds.join(',') } : {}) }
      }));
      const batch = response.json();
      if (!Array.isArray(batch)) throw Park.error('PARSE', '分类数据格式无效');
      data.push(...batch);
      pages = headersNumber(response, 'x-wp-totalpages') || 1;
      if (pages > 5) throw Park.error('PARSE', '分类数据格式无效');
    }
    return [{ value: '', label: '全部' }, ...data.filter(c => Number.isInteger(c.id) && c.count > 0 &&
      !SITE.excludeCategories.includes(c.id) && !(source.config.blockAI && SITE.aiCategories.includes(c.id)) &&
      (!allowedIds.length || allowedIds.includes(c.id))).map(c => ({ value: String(c.id), label: text(c.name) }))];
  }
  async function listing(source, req, filters = {}, extra = {}) {
    const page = pageNumber(req.page), query = filtersFor(source, filters);
    const { data, response, ended } = await posts(source, { per_page: PAGE_SIZE, page, ...query, ...extra });
    const totalPages = headersNumber(response, 'x-wp-totalpages'), total = headersNumber(response, 'x-wp-total');
    return {
      items: data.filter(p => allowed(source, p, filters)).map(item).filter(Boolean),
      page,
      ...(totalPages !== null ? { totalPages } : {}),
      ...(total !== null ? { total } : {}),
      hasNext: !ended && (totalPages !== null ? page < totalPages : data.length === PAGE_SIZE)
    };
  }
  function popularSlugs(html) {
    const doc = Park.html.parse(html), slugs = [];
    let links;
    if (SITE.key.startsWith('cosplaytele')) {
      const heading = [...doc.querySelectorAll('h3')].find(h => /Popular Cosplay/i.test(Park.html.text(h)));
      const slider = heading && heading.parentElement.nextElementSibling;
      links = slider ? slider.querySelectorAll('.post-title a[href]') : [];
    } else {
      links = SITE.popularSelector ? doc.querySelectorAll(SITE.popularSelector) : [];
    }
    for (const link of links) {
      const href = link.getAttribute('href');
      if (!hostAllowed(href)) continue;
      const match = /^\/([^/]+)\/$/.exec(new URL(href).pathname);
      if (!match) continue;
      try { const slug = idValue(match[1]); if (!slugs.includes(slug)) slugs.push(slug); } catch (_) {}
    }
    if (!slugs.length) throw Park.error('PARSE', '未找到图片推荐或热门列表');
    return slugs.slice(0, 100);
  }
  async function popular(source, req, path) {
    const filters = req.options || {}, params = filtersFor(source, filters);
    const cacheKey = path + JSON.stringify(params), cached = popularCache.get(cacheKey);
    let ordered;
    if (cached && Date.now() - cached.time < 60 * 1000) ordered = cached.items;
    else {
      const html = await source.http.text(SITE.home + path), slugs = popularSlugs(html), data = [];
      for (let offset = 0; offset < slugs.length; offset += PAGE_SIZE) {
        const batch = await posts(source, { per_page: PAGE_SIZE, slug: slugs.slice(offset, offset + PAGE_SIZE).join(','), ...params });
        data.push(...batch.data);
      }
      ordered = slugs.map(slug => data.find(p => {
        try { return decodeURIComponent(p.slug) === slug; } catch (_) { return false; }
      })).filter(p => allowed(source, p, filters)).map(item).filter(Boolean);
      popularCache.delete(cacheKey);
      popularCache.set(cacheKey, { time: Date.now(), items: ordered });
      while (popularCache.size > 12) popularCache.delete(popularCache.keys().next().value);
    }
    const page = pageNumber(req.page), totalPages = Math.max(1, Math.ceil(ordered.length / PAGE_SIZE));
    return { items: ordered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), page, total: ordered.length, totalPages, hasNext: page < totalPages };
  }
  async function getPost(source, value) {
    const id = idValue(value), cached = cache.get(id);
    if (cached && Date.now() - cached.time < 5 * 60 * 1000) {
      if (!allowed(source, cached.post)) throw Park.error('BLOCKED', '此图集已被站点的筛选规则屏蔽');
      return cached.post;
    }
    let post;
    if (/^[1-9]\d{0,14}$/.test(id)) {
      post = await source.http.json(SITE.api + '/posts/' + id, { params: { _embed: 'wp:term,wp:featuredmedia' } });
    } else {
      const { data } = await posts(source, { slug: id, per_page: 1 });
      post = data[0];
    }
    if (!post || !post.id) throw Park.error('NOT_FOUND', '图集不存在');
    if (!allowed(source, post)) throw Park.error('BLOCKED', '此图集已被站点的筛选规则屏蔽');
    if (!item(post)) throw Park.error('NOT_FOUND', '此图集没有可用图片或视频');
    remember(post);
    return post;
  }
  function extractRelativeM3u8s(m3u8Text, baseUrl) {
    const results = [];
    const lines = String(m3u8Text || '').split(/\r?\n/);
    let baseToken = '';
    try {
      const bu = new URL(baseUrl);
      baseToken = bu.searchParams.get('token') || '';
    } catch (_) {}
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      if (/\.m3u8(?:\?|$)/i.test(line)) {
        try {
          let resolved = new URL(line, baseUrl);
          if (baseToken && !resolved.searchParams.get('token')) {
            resolved.searchParams.set('token', baseToken);
          }
          const href = resolved.href;
          if (validCossoraHls(href) && hasTokenParam(href) && !results.includes(href)) {
            results.push(href);
          }
        } catch (_) {}
      }
    }
    return results;
  }
  function mediaHeaders(referer) {
    return {
      Referer: referer || ('https://' + HLS_HOST + '/'),
      Origin: 'https://' + HLS_HOST,
      'User-Agent': 'Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36'
    };
  }
  async function probeM3u8(source, url, referer) {
    if (!validCossoraHls(url)) return null;
    // 无 token 不探测，实验已确认无效
    if (!hasTokenParam(url)) return null;
    const res = await httpGetSafe(source, url, mediaHeaders(referer));
    if (!res.ok) return null;
    const finalUrl = validCossoraHls(res.url) && hasTokenParam(res.url)
      ? res.url
      : (validCossoraHls(url) && hasTokenParam(url) ? url : null);
    if (!finalUrl) return null;
    const body = res.text || '';
    if (!/#EXTM3U/i.test(body)) return null;
    return { url: finalUrl, text: body };
  }
  // ★ 核心修复：只接受带 token 的 URL，绝不把无 token URL 加进结果
  async function expandMasterIfNeeded(source, urls, referer) {
    const expanded = [];
    const seen = new Set();
    function addValid(u) {
      if (!u || seen.has(u)) return;
      if (!validCossoraHls(u) || !hasTokenParam(u)) return;
      seen.add(u);
      expanded.push(u);
    }
    for (const rawUrl of urls) {
      if (!validCossoraHls(rawUrl) || !hasTokenParam(rawUrl)) continue;
      const probe = await probeM3u8(source, rawUrl, referer);
      if (!probe) continue;
      addValid(probe.url);
      if (/#EXT-X-STREAM-INF/i.test(probe.text)) {
        for (const sub of extractRelativeM3u8s(probe.text, probe.url)) {
          addValid(sub);
        }
      }
    }
    return expanded;
  }
  async function fetchFreshHlsFromEmbed(source, embedUrl, postUrl) {
    let base = String(embedUrl || '').replace(/\/+$/, '');
    if (!base) return [];
    const embedFinal = base + '/';
    const res = await httpGetSafe(source, embedFinal, {
      Referer: postUrl || (SITE.home + '/'),
      Origin: 'https://' + HLS_HOST,
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'User-Agent': mediaHeaders(). 'User-Agent'
    });
    if (res.challenge) return [];
    if (!res.ok || !res.text) return [];
    const htmlBody = res.text;
    const finalEmbedUrl = res.url || embedFinal;

    if (/^#EXTM3U/m.test(htmlBody)) {
      return await expandMasterIfNeeded(source, [finalEmbedUrl], finalEmbedUrl);
    }

    const candidates = [];
    const seen = new Set();
    function addCand(u) {
      if (!u || seen.has(u)) return;
      if (!validCossoraHls(u) || !hasTokenParam(u)) return; // 只允许带 token
      seen.add(u);
      candidates.push(u);
    }
    // 1. HTML 中现成的带 token m3u8
    for (const u of extractHlsUrls(htmlBody, finalEmbedUrl, true)) addCand(u);

    // 2. 从 HTML 里的 JWT 拼带 token URL
    const uuid = extractUuid(finalEmbedUrl) || extractUuid(htmlBody);
    if (uuid) {
      const tokens = extractJwts(htmlBody);
      const qualities = new Set();
      const qre = /master_(\d+)p\.m3u8/gi;
      let qm;
      while ((qm = qre.exec(htmlBody))) qualities.add(qm[1]);
      for (const t of tokens) {
        const tokenUuid = decodeJwtVideoId(t) || uuid;
        addCand(`https://${HLS_HOST}/api-embed/${tokenUuid}/index.m3u8?token=${encodeURIComponent(t)}`);
        for (const q of qualities) {
          addCand(`https://${HLS_HOST}/api-embed/${tokenUuid}/master_${q}p.m3u8?token=${encodeURIComponent(t)}`);
        }
      }
    }
    // 逐个探测，只接受真正能返回 #EXTM3U 的带 token URL
    const expanded = [];
    for (const cand of candidates.slice(0, 6)) {
      const sub = await expandMasterIfNeeded(source, [cand], finalEmbedUrl);
      for (const u of sub) {
        if (!expanded.includes(u)) expanded.push(u);
      }
      if (expanded.length) break;
    }
    return expanded;
  }
  async function resolveHlsTarget(source, target, post) {
    const postUrl = post && post.link && hostAllowed(post.link) ? post.link : (SITE.home + '/');
    const candidates = [];
    const seen = new Set();
    function add(u) {
      if (!u || seen.has(u)) return;
      seen.add(u);
      candidates.push(u);
    }
    // 只把 embed/frame 页面作为拿 token 的入口
    if (target.embedUrl && !/\.m3u8$/i.test(target.embedUrl)) add(target.embedUrl);
    if (target.kind === 'frame' && target.url && !/\.m3u8$/i.test(target.url)) add(target.url);
    const uuid = extractUuid(target.url) || extractUuid(target.embedUrl);
    if (uuid) add(`https://${HLS_HOST}/api-embed/${uuid}/`);

    for (const url of candidates) {
      try {
        const res = await fetchFreshHlsFromEmbed(source, url, postUrl);
        if (res.length) return res;
      } catch (_) {}
    }
    // 如果 target 本身已经是带 token m3u8，验证后展开
    if (target.kind === 'hls' && target.url && validCossoraHls(target.url) && hasTokenParam(target.url)) {
      const res = await expandMasterIfNeeded(source, [target.url], postUrl);
      if (res.length) return res;
    }
    return [];
  }
  function buildHlsStreamList(urls) {
    const valid = urls.filter(u => validCossoraHls(u) && hasTokenParam(u));
    const sorted = [...valid].sort((a, b) => {
      const aIndex = /\/index\.m3u8/i.test(a), bIndex = /\/index\.m3u8/i.test(b);
      if (aIndex && !bIndex) return 1;
      if (!aIndex && bIndex) return -1;
      const aMaster = /master(?:_\d+p)?\.m3u8/i.test(a), bMaster = /master(?:_\d+p)?\.m3u8/i.test(b);
      if (aMaster && !bMaster) return -1;
      if (!aMaster && bMaster) return 1;
      const qa = Number((a.match(/(\d+)p\.m3u8/i) || [])[1] || 0);
      const qb = Number((b.match(/(\d+)p\.m3u8/i) || [])[1] || 0);
      return qb - qa;
    });
    return sorted.map((url, index) => {
      const isIndex = /\/index\.m3u8/i.test(url);
      const match = url.match(/(\d+)p\.m3u8/i);
      const quality = match ? Number(match[1]) : 0;
      const label = quality ? quality + 'P' : (isIndex ? '备用线路 (index)' : '主线路');
      const embedRef = embedFromCossoraUrl(url) || ('https://' + HLS_HOST + '/');
      return {
        quality, label, url, format: 'hls', preferred: index === 0,
        headers: mediaHeaders(embedRef)
      };
    });
  }
  async function getHlsSources(source, post, videoId) {
    const targets = await resolvePostVideos(source, post);
    const target = targets.find(v => v.id === videoId) || targets[0];
    if (!target) throw Park.error('NOT_FOUND', '视频编号不存在');
    const urls = await resolveHlsTarget(source, target, post);
    const streams = buildHlsStreamList(urls);
    if (!streams.length) throw Park.error('UNSUPPORTED', '没有找到带有效 token 的 HLS 视频清单');
    return streams;
  }

  Park.register({
    i18n: {
      "zh-Hant": {
        "Cosplay 写真图集，支持热门、角色搜索、整套阅读与视频播放": "Cosplay 寫真圖集，支援熱門、角色搜尋、整套閱讀與影片播放",
        "CosplayTele 增强版": "CosplayTele 增強版"
      },
      "en": {
        "Cosplay 写真图集，支持热门、角色搜索、整套阅读与视频播放": "Cosplay galleries with popular works, character search, full-set viewing and video playback",
        "CosplayTele 增强版": "CosplayTele Enhanced"
      }
    },
    key: SITE.key,
    name: SITE.name,
    version: '0.3.0',
    minAppVersion: '0.9.2',
    type: 'comic',
    category: 'gallery',
    color: SITE.color,
    description: SITE.description,
    homepage: SITE.home,
    domains: [SITE.domain, HLS_HOST],
    language: SITE.language,
    network: { mode: 'native', vpnHint: true },
    imageHeaders: { Referer: SITE.home + '/' },
    linkPatterns: [SITE.domain.replace(/\./g, '\\.') + '/([^/?#]+)(?:/|[?#]|$)'],
    idPattern: '^[1-9]\\d{0,14}$',
    defaultFeed: 'popular',
    feeds: [
      { key: 'popular', label: '热门', options: filters },
      { key: 'latest', label: '最新', options: filters }
    ],
    searchFilters: filters,
    async filterOptions(request) {
      if (request.filter !== 'category') return [];
      return categoryOptions(this, request.values.rating || 'all');
    },
    searchHint: '搜索角色、作品名、模特或 Coser',
    settings: [{ key: 'blockAI', label: '屏蔽 AI 图片', type: 'switch', default: true }],
    async feed(key, req) {
      if (key === 'latest') return listing(this, req, req.options || {});
      if (key === 'popular') return popular(this, req, SITE.popular);
      throw Park.error('CONFIG', '未知图片列表');
    },
    async search(req) {
      return listing(this, req, req.filters || {}, { search: String(req.keyword || '').trim() });
    },
    async random() {
      const initial = await listing(this, { page: 1 });
      if (!initial.total) {
        if (!initial.items.length) throw Park.error('NOT_FOUND', '没有可用图集');
        return initial.items[Math.floor(Math.random() * initial.items.length)].id;
      }
      const page = Math.floor(Math.random() * initial.total) + 1;
      const { data } = await posts(this, { per_page: 1, page, ...filtersFor(this) });
      const found = data.find(p => allowed(this, p) && item(p));
      if (!found) throw Park.error('NOT_FOUND', '没有可用图集');
      return String(found.id);
    },
    async comments(value, req = {}) {
      const raw = idValue(value), id = /^[1-9]\d{0,14}$/.test(raw) ? raw : String((await getPost(this, raw)).id);
      const page = pageNumber(req.page), parent = req.parentId ? numberFilter(req.parentId) : null;
      const response = await this.http.get(SITE.api + '/comments', {
        params: { post: id, page, per_page: 20, ...(parent ? { parent } : {}) }
      });
      if (!response.ok) {
        let code;
        try { code = response.json().code; } catch (_) {}
        if (response.status === 400 && code === 'rest_comment_invalid_page_number') return { items: [], hasNext: false };
        this.http.ensureOk(response);
      }
      const rows = response.json();
      if (!Array.isArray(rows) || rows.some(c => !c.id || String(c.post) !== id || typeof c.content?.rendered !== 'string'))
        throw Park.error('PARSE', '评论数据无效');
      const items = rows.map(c => ({
        id: String(c.id),
        author: {
          name: String(c.author_name || ''),
          avatar: c.author_avatar_urls?.['96'] || c.author_avatar_urls?.['48'],
          url: c.author_url || undefined
        },
        body: Park.comments.html(c.content.rendered, SITE.home),
        date: c.date_gmt ? c.date_gmt + 'Z' : c.date,
        parentId: c.parent ? String(c.parent) : undefined
      })).filter(c => c.body.length);
      const totalPages = headersNumber(response, 'x-wp-totalpages'), total = headersNumber(response, 'x-wp-total');
      return { items, hasNext: totalPages !== null && page < totalPages, ...(total !== null ? { total } : {}) };
    },
    async detail(id) {
      const post = await getPost(this, id), entry = item(post);
      const pages = images(post);
      const targets = await resolvePostVideos(this, post);
      const groups = ['category', 'post_tag'].map(taxonomy => ({
        namespace: taxonomy === 'category' ? 'category' : 'tag',
        label: taxonomy === 'category' ? '分类' : '标签',
        tags: terms(post, taxonomy).map(term => ({
          name: text(term.name), keyword: '',
          filters: { [taxonomy === 'category' ? 'category' : 'tag']: String(term.id) }
        }))
      })).filter(g => g.tags.length);
      const chapters = [];
      if (pages.length) chapters.push({ id: 'images', title: `整套写真 (${pages.length}P)` });
      targets.forEach((v, idx) => {
        chapters.push({
          id: v.id,
          title: targets.length > 1 ? `附带视频 ${idx + 1}` : '附带视频 (点击播放)',
          mediaKind: 'video'
        });
      });
      const detailVideos = targets.map((v, idx) => ({
        id: v.id,
        title: targets.length > 1 ? `附带视频 ${idx + 1}` : '附带视频',
        cover: entry.cover
      }));
      return {
        ...entry,
        url: hostAllowed(post.link) ? post.link : SITE.home,
        chapters: targets.length ? chapters : null,
        authors: [],
        thumbnails: pages.map(page => page.url),
        description: text(post.excerpt && post.excerpt.rendered),
        tags: groups,
        ...(detailVideos.length ? { videos: detailVideos } : {})
      };
    },
    async chapter(id, chapterId) {
      const post = await getPost(this, id);
      if (chapterId && String(chapterId).startsWith('video-')) return { pages: [] };
      return { pages: images(post) };
    },
    async videos(id, videoId) {
      const post = await getPost(this, id);
      try {
        return await getHlsSources(this, post, String(videoId || 'video-0'));
      } catch (err) {
        // 拿不到带 token 的有效 HLS，立即走声明式 WebView
        throw Park.error('WEB_FALLBACK', '直接使用网页内嵌播放器');
      }
    },
    async webVideo(id, videoId = 'video-0') {
      const post = await getPost(this, id);
      const targets = await resolvePostVideos(this, post);
      const target = targets.find(v => v.id === videoId) || targets[0];
      let url = hostAllowed(post.link) ? post.link : SITE.home;
      // 若有明确 cossora embed 页，直接打开播放器页更干净
      if (target) {
        const cand = target.embedUrl || target.url || '';
        if (/cossora\.stream/i.test(cand) && !/\.m3u8/i.test(cand)) {
          url = cand.replace(/\/+$/, '') + '/';
        }
      }
      return {
        url,
        navigationDomains: [SITE.domain, HLS_HOST],
        frameDomains: [SITE.domain, HLS_HOST]
      };
    }
  });
})();
// 更新订阅维度由本站插件声明，保留原有浏览入口。
Park.enableUpdateSubscriptions(Park.__pending, {
  "dimensions": [
    { "key": "search", "label": "搜索关键词", "hint": "输入作品、作者或话题关键词" },
    { "key": "filter", "label": "标签或作者筛选", "hint": "从详情页标签菜单添加" }
  ]
});