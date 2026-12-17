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
    "aiCategories": [
      589
    ],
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

  const option = {
    key: 'rating',
    label: '站点分级',
    type: 'select',
    default: 'all',
    values: [
      { value: 'all', label: '全部' },
      { value: 'ero', label: '非裸露分类' },
      { value: 'nude', label: '裸露分类' },
    ]
  };

  const filters = [
    ...(SITE.ero ? [option] : []),
    {
      key: 'category',
      label: '分类',
      type: 'select',
      default: '',
      dynamic: true,
      ...(SITE.ero ? { dependsOn: ['rating'] } : {}),
      values: []
    }
  ];

  function hostAllowed(url, domain = SITE.domain) {
    try {
      const u = new URL(url);
      return u.protocol === 'https:'
        && !u.username
        && !u.password
        && (!u.port || u.port === '443')
        && (u.hostname === domain || u.hostname.endsWith('.' + domain));
    } catch (_) {
      return false;
    }
  }

  function imageAllowed(url) {
    try {
      const u = new URL(String(url || '').trim());
      return !!Park.url.parse(u.href, u.href, [u.hostname]);
    } catch (_) {
      return false;
    }
  }

  function idValue(id) {
    let value;
    try {
      value = decodeURIComponent(String(id));
    } catch (_) {
      throw Park.error('NOT_FOUND', '图集编号无效');
    }
    if (!/^[\p{L}\p{N}_-]{1,240}$/u.test(value)) {
      throw Park.error('NOT_FOUND', '图集编号无效');
    }
    return value;
  }

  function numberFilter(value) {
    if (value === undefined || value === null || value === '') return '';
    if (!/^[1-9]\d{0,9}$/.test(String(value))) {
      throw Park.error('CONFIG', '图片筛选参数无效');
    }
    return String(value);
  }

  function pageNumber(value) {
    return Math.max(1, Math.floor(Number(value) || 1));
  }

  function text(value) {
    return Park.html.strip(String(value || ''));
  }

  function title(post) {
    return text(post && post.title && post.title.rendered)
      .replace(SITE.titleNoise ? new RegExp(SITE.titleNoise, 'i') : /$^/, '')
      .trim();
  }

  function terms(post, taxonomy) {
    return ((post._embedded && post._embedded['wp:term']) || [])
      .flat()
      .filter(t => t && t.taxonomy === taxonomy && Number.isInteger(t.id));
  }

  function excludes(source) {
    return {
      categories: [
        ...EXCLUDES.categories,
        ...(source.config.blockAI ? SITE.aiCategories : [])
      ],
      tags: [
        ...EXCLUDES.tags,
        ...(source.config.blockAI ? SITE.aiTags : [])
      ]
    };
  }

  function allowed(source, post, filters = {}) {
    if (!post || !Number.isSafeInteger(post.id) || post.id < 1) return false;
    const categories = post.categories || [];
    const tags = post.tags || [];
    const blocked = excludes(source);

    if (categories.some(c => blocked.categories.includes(c))
      || tags.some(t => blocked.tags.includes(t))) {
      return false;
    }
    if (SITE.categories.length && !SITE.categories.some(c => categories.includes(c))) {
      return false;
    }
    if (SITE.ero && !categories.includes(SITE.ero) && !categories.includes(SITE.nude)) {
      return false;
    }
    if (filters.rating === 'ero' && (!categories.includes(SITE.ero) || categories.includes(SITE.nude))) {
      return false;
    }
    if (filters.rating === 'nude' && !categories.includes(SITE.nude)) {
      return false;
    }
    if (filters.category && !categories.includes(Number(filters.category))) {
      return false;
    }
    if (filters.tag && !tags.includes(Number(filters.tag))) {
      return false;
    }
    return true;
  }

  function pickImgUrl(img) {
    const candidates = [
      img.getAttribute('data-src'),
      img.getAttribute('data-lazy-src'),
      img.getAttribute('data-original'),
      img.getAttribute('src')
    ];
    const srcset = img.getAttribute('data-srcset') || img.getAttribute('srcset') || '';
    if (srcset) {
      const items = srcset.split(',')
        .map(s => s.trim().split(/\s+/))
        .filter(parts => parts[0]);
      if (items.length) {
        items.sort((a, b) => (parseInt(b[1], 10) || 0) - (parseInt(a[1], 10) || 0));
        candidates.unshift(items[0][0]);
      }
    }
    for (const raw of candidates) {
      const cleaned = Park.html.unescape(String(raw || '')).trim();
      if (cleaned && !cleaned.startsWith('data:')) return cleaned;
    }
    return '';
  }

  function images(post) {
    const doc = Park.html.parse(post.content && post.content.rendered || '');
    const out = [];
    const seen = new Set();

    for (const img of doc.querySelectorAll('img')) {
      const url = pickImgUrl(img);
      if (!imageAllowed(url)) continue;

      let urlObj;
      try {
        urlObj = new URL(url);
      } catch (_) {
        continue;
      }
      if (!/\.(?:jpe?g|png|webp|gif)$/i.test(urlObj.pathname)) continue;
      if (!urlObj.pathname.includes('/wp-content/uploads/')) continue;

      // 仅过滤明显的小图标/表情（如 < 150px），避免把正常的竖屏/横屏预览缩略图误过滤
      const width = Number(img.getAttribute('width')) || 0;
      const height = Number(img.getAttribute('height')) || 0;
      if (width && height && Math.max(width, height) < 150) continue;

      // 尝试将 WordPress 裁剪缩略图后缀 (-300x450.jpg) 还原为原图 URL 以提高预览清晰度
      const cleanUrl = url.replace(/-\d+x\d+(?=\.(?:jpe?g|png|webp|gif)$)/i, '');
      const finalUrl = imageAllowed(cleanUrl) ? cleanUrl : url;

      if (seen.has(finalUrl)) continue;
      seen.add(finalUrl);

      out.push({
        url: finalUrl,
        thumb: url, // 保留原始小图作为预览缩略图加速加载
        ...(width ? { width } : {}),
        ...(height ? { height } : {})
      });
    }
    return out;
  }

  function remember(post) {
    cache.delete(String(post.id));
    cache.set(String(post.id), { post, time: Date.now() });
    while (cache.size > 40) {
      cache.delete(cache.keys().next().value);
    }
  }

  // =========================================
  // Cossora HLS 视频识别（修复 /api-embed/.../index.m3u8?token=... 直链识别）
  // =========================================
  function validCossoraHls(raw) {
    try {
      const u = new URL(raw, SITE.home);
      return u.protocol === 'https:' &&
        (u.hostname === HLS_HOST || u.hostname.endsWith('.' + HLS_HOST)) &&
        (!u.port || u.port === '443') &&
        !u.username && !u.password &&
        /\.m3u8$/i.test(u.pathname);
    } catch (_) {
      return false;
    }
  }

  function isCossoraPlayer(url) {
    try {
      const u = new URL(url, SITE.home);
      if (validCossoraHls(u.href)) return false;
      return u.protocol === 'https:' &&
        (u.hostname === HLS_HOST || u.hostname.endsWith('.' + HLS_HOST)) &&
        (!u.port || u.port === '443') &&
        !u.username && !u.password &&
        /^\/(?:api-embed|embed)\/[0-9a-zA-Z_-]+(?:\/)?$/i.test(u.pathname);
    } catch (_) {
      return false;
    }
  }

  function extractHlsUrls(html) {
    const source = String(html || '')
      .replace(/\\\//g, '/')
      .replace(/&amp;/g, '&')
      .replace(/&#038;/g, '&')
      .replace(/\\u0026/gi, '&')
      .replace(/\\u003d/gi, '=');

    const regex = /https:\/\/(?:[a-z0-9-]+\.)?cossora\.stream\/[^"'<>\\\s]*?\.m3u8(?:\?[^"'<>\\\s]*)?/gi;
    const result = [];
    let match;

    while ((match = regex.exec(source))) {
      const url = match[0].replace(/[),;'"]+$/, '');
      if (validCossoraHls(url) && !result.includes(url)) {
        result.push(url);
      }
    }
    return result;
  }

  function videoTargets(post) {
    const html = [
      post.content?.rendered || '',
      post.excerpt?.rendered || '',
      post.meta ? JSON.stringify(post.meta) : '',
      post.acf ? JSON.stringify(post.acf) : ''
    ].join('\n');

    const doc = Park.html.parse(html);
    const targets = [];
    const seen = new Set();

    function add(kind, url) {
      if (!url) return;
      let absUrl;
      try {
        absUrl = new URL(Park.html.unescape(url).trim(), SITE.home).href;
      } catch (_) {
        return;
      }
      const key = kind + ':' + absUrl;
      if (seen.has(key)) return;
      seen.add(key);
      targets.push({ id: 'video-' + targets.length, kind, url: absUrl });
    }

    // 1. 优先从 HTML 文本/属性中提取完整的 .m3u8 直链（保留 ?token=... 参数）
    for (const url of extractHlsUrls(html)) {
      add('hls', url);
    }

    // 2. 扫描 DOM 节点中的 video / source / iframe / data-*
    for (const node of doc.querySelectorAll('video, source, iframe, a[href], [data-src], [data-lazy-src], [data-iframe], [data-video]')) {
      const attrs = [
        node.getAttribute('src'),
        node.getAttribute('data-src'),
        node.getAttribute('data-lazy-src'),
        node.getAttribute('data-iframe'),
        node.getAttribute('data-video'),
        node.getAttribute('href')
      ];
      for (const raw of attrs) {
        if (!raw) continue;
        if (validCossoraHls(raw)) {
          add('hls', raw);
        } else if (isCossoraPlayer(raw)) {
          add('frame', raw);
        }
      }
    }

    // 3. 正则兜底匹配内嵌 player 页地址
    const cleanHtml = html.replace(/\\\//g, '/').replace(/&amp;/g, '&').replace(/&#038;/g, '&');
    const frameRegex = /https:\/\/(?:[a-z0-9-]+\.)?cossora\.stream\/(?:api-embed|embed)\/[0-9a-zA-Z_-]+(?:\/)?(?:\?[^"'<>\\\s]*)?/gi;
    let fMatch;
    while ((fMatch = frameRegex.exec(cleanHtml))) {
      const fUrl = fMatch[0].replace(/[),;'"]+$/, '');
      if (!validCossoraHls(fUrl) && !targets.some(t => t.url === fUrl)) {
        add('frame', fUrl);
      }
    }

    return targets;
  }

  function item(post) {
    const pages = images(post);
    const videos = videoTargets(post);
    const media = (post._embedded && post._embedded['wp:featuredmedia'] || [])[0];
    const mediaUrl = media && media.source_url;
    const cover = imageAllowed(mediaUrl) ? mediaUrl : (pages[0] && pages[0].url || '');

    if ((!pages.length && !videos.length) || !title(post)) return null;

    const size = imageAllowed(mediaUrl) ? (media.media_details || {}) : (pages[0] || {});
    const category = terms(post, 'category').map(t => text(t.name)).join(' · ');

    return {
      id: String(post.id),
      title: title(post),
      cover,
      pages: pages.length,
      uploaded: post.date || '',
      category,
      ...(size.width > 0 && size.height > 0 ? { coverAspect: size.width / size.height } : {}),
      tags: terms(post, 'post_tag').map(t => text(t.name))
    };
  }

  function headersNumber(response, name) {
    const pair = Object.entries(response.headers || {}).find(([key]) => key.toLowerCase() === name);
    return pair && /^\d+$/.test(String(pair[1])) ? Number(pair[1]) : null;
  }

  function filtersFor(source, filters = {}) {
    const blocked = excludes(source);
    const categories = [...SITE.categories];
    const params = {};

    if (SITE.ero) {
      const rating = filters.rating || 'all';
      if (!['all', 'ero', 'nude'].includes(rating)) {
        throw Park.error('CONFIG', '图片筛选参数无效');
      }
      if (rating === 'ero') {
        categories.push(SITE.ero);
        blocked.categories.push(SITE.nude);
      } else if (rating === 'nude') {
        categories.push(SITE.nude);
      } else {
        categories.push(SITE.ero, SITE.nude);
      }
    }

    const category = numberFilter(filters.category);
    const tag = numberFilter(filters.tag);
    if (category) params.categories = category;
    else if (categories.length) params.categories = categories.join(',');
    if (tag) params.tags = tag;
    if (blocked.categories.length) params.categories_exclude = blocked.categories.join(',');
    if (blocked.tags.length) params.tags_exclude = blocked.tags.join(',');

    return params;
  }

  async function posts(source, params) {
    const response = await source.http.get(SITE.api + '/posts', {
      params: { _embed: 'wp:term,wp:featuredmedia', ...params }
    });

    if (!response.ok) {
      let code;
      try { code = response.json().code; } catch (_) {}
      if (response.status === 400 && code === 'rest_post_invalid_page_number') {
        return { data: [], response, ended: true };
      }
      throw Park.error('HTTP', 'HTTP ' + response.status, { status: response.status });
    }

    const data = response.json();
    if (!Array.isArray(data)) {
      throw Park.error('PARSE', '图集数据格式无效');
    }
    data.forEach(remember);
    return { data, response, ended: false };
  }

  async function categoryOptions(source, rating = 'all') {
    const allowedIds = SITE.ero
      ? (rating === 'ero' ? [SITE.ero] : rating === 'nude' ? [SITE.nude] : [SITE.ero, SITE.nude])
      : SITE.categories;

    const data = [];
    let pages = 1;
    for (let page = 1; page <= pages; page++) {
      const response = source.http.ensureOk(await source.http.get(SITE.api + '/categories', {
        params: {
          hide_empty: true,
          per_page: 100,
          page,
          orderby: 'count',
          order: 'desc',
          ...(allowedIds.length ? { include: allowedIds.join(',') } : {})
        }
      }));
      const batch = response.json();
      if (!Array.isArray(batch)) throw Park.error('PARSE', '分类数据格式无效');
      data.push(...batch);
      pages = headersNumber(response, 'x-wp-totalpages') || 1;
      if (pages > 5) throw Park.error('PARSE', '分类数据格式无效');
    }

    return [
      { value: '', label: '全部' },
      ...data
        .filter(category => Number.isInteger(category.id)
          && category.count > 0
          && !SITE.excludeCategories.includes(category.id)
          && !(source.config.blockAI && SITE.aiCategories.includes(category.id))
          && (!allowedIds.length || allowedIds.includes(category.id)))
        .map(category => ({
          value: String(category.id),
          label: text(category.name)
        }))
    ];
  }

  async function listing(source, req, filters = {}, extra = {}) {
    const page = pageNumber(req.page);
    const query = filtersFor(source, filters);
    const { data, response, ended } = await posts(source, {
      per_page: PAGE_SIZE,
      page,
      ...query,
      ...extra
    });

    const totalPages = headersNumber(response, 'x-wp-totalpages');
    const total = headersNumber(response, 'x-wp-total');

    return {
      items: data
        .filter(p => allowed(source, p, filters))
        .map(item)
        .filter(Boolean),
      page,
      ...(totalPages !== null ? { totalPages } : {}),
      ...(total !== null ? { total } : {}),
      hasNext: !ended && (totalPages !== null ? page < totalPages : data.length === PAGE_SIZE)
    };
  }

  function popularSlugs(html) {
    const doc = Park.html.parse(html);
    const slugs = [];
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
      try {
        const slug = idValue(match[1]);
        if (!slugs.includes(slug)) slugs.push(slug);
      } catch (_) {}
    }
    if (!slugs.length) {
      throw Park.error('PARSE', '未找到图片推荐或热门列表');
    }
    return slugs.slice(0, 100);
  }

  async function popular(source, req, path) {
    const filters = req.options || {};
    const params = filtersFor(source, filters);
    const cacheKey = path + JSON.stringify(params);
    const cached = popularCache.get(cacheKey);

    let ordered;
    if (cached && Date.now() - cached.time < 60 * 1000) {
      ordered = cached.items;
    } else {
      const html = await source.http.text(SITE.home + path);
      const slugs = popularSlugs(html);
      const data = [];

      for (let offset = 0; offset < slugs.length; offset += PAGE_SIZE) {
        const batch = await posts(source, {
          per_page: PAGE_SIZE,
          slug: slugs.slice(offset, offset + PAGE_SIZE).join(','),
          ...params
        });
        data.push(...batch.data);
      }

      ordered = slugs
        .map(slug => data.find(p => {
          try { return decodeURIComponent(p.slug) === slug; } catch (_) { return false; }
        }))
        .filter(p => allowed(source, p, filters))
        .map(item)
        .filter(Boolean);

      popularCache.delete(cacheKey);
      popularCache.set(cacheKey, { time: Date.now(), items: ordered });
      while (popularCache.size > 12) {
        popularCache.delete(popularCache.keys().next().value);
      }
    }

    const page = pageNumber(req.page);
    const totalPages = Math.max(1, Math.ceil(ordered.length / PAGE_SIZE));
    return {
      items: ordered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
      page,
      total: ordered.length,
      totalPages,
      hasNext: page < totalPages
    };
  }

  async function getPost(source, value) {
    const id = idValue(value);
    const cached = cache.get(id);
    if (cached && Date.now() - cached.time < 5 * 60 * 1000) {
      if (!allowed(source, cached.post)) {
        throw Park.error('BLOCKED', '此图集已被站点的筛选规则屏蔽');
      }
      return cached.post;
    }

    let post;
    if (/^[1-9]\d{0,14}$/.test(id)) {
      post = await source.http.json(SITE.api + '/posts/' + id, {
        params: { _embed: 'wp:term,wp:featuredmedia' }
      });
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

  async function resolveHlsTarget(source, target) {
    if (target.kind === 'hls') return [target.url];
    if (target.kind === 'frame') {
      const html = await source.http.text(target.url, {
        headers: { Referer: SITE.home + '/' }
      });
      return extractHlsUrls(html);
    }
    return [];
  }

  function buildHlsStreamList(urls) {
    const sorted = [...urls].sort((a, b) => {
      const aMaster = /master(?:_\d+p)?\.m3u8/i.test(a);
      const bMaster = /master(?:_\d+p)?\.m3u8/i.test(b);
      if (aMaster && !bMaster) return -1;
      if (!aMaster && bMaster) return 1;
      const qa = Number((a.match(/(\d+)p\.m3u8/i) || [])[1] || 0);
      const qb = Number((b.match(/(\d+)p\.m3u8/i) || [])[1] || 0);
      return qb - qa;
    });

    return sorted.map((url, index) => {
      const match = url.match(/(\d+)p\.m3u8/i);
      const quality = match ? Number(match[1]) : 0;
      return {
        quality,
        label: quality ? quality + 'P' : '自动画质',
        url,
        format: 'hls',
        preferred: index === 0,
        headers: {
          Referer: SITE.home + '/',
          Origin: SITE.home
        }
      };
    });
  }

  async function getHlsSources(source, post, videoId) {
    const targets = videoTargets(post);
    const target = targets.find(v => v.id === videoId) || targets[0];
    if (!target) throw Park.error('NOT_FOUND', '视频编号不存在');

    const urls = await resolveHlsTarget(source, target);
    if (!urls.length) throw Park.error('UNSUPPORTED', '没有找到有效的 HLS 视频清单');

    return buildHlsStreamList(urls);
  }

  Park.register({
    key: SITE.key,
    name: SITE.name,
    version: '0.1.5',
    minAppVersion: '0.9.2',

    type: 'comic',
    category: 'gallery',

    color: SITE.color,
    language: SITE.language,
    description: SITE.description,
    homepage: SITE.home + '/',

    domains: [SITE.domain, HLS_HOST],
    network: { mode: 'native', vpnHint: true },
    media: { mode: 'native', origin: SITE.home },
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
      const raw = idValue(value);
      const id = /^[1-9]\d{0,14}$/.test(raw) ? raw : String((await getPost(this, raw)).id);
      const page = pageNumber(req.page);
      const parent = req.parentId ? numberFilter(req.parentId) : null;

      const response = await this.http.get(SITE.api + '/comments', {
        params: { post: id, page, per_page: 20, ...(parent ? { parent } : {}) }
      });

      if (!response.ok) {
        let code;
        try { code = response.json().code; } catch (_) {}
        if (response.status === 400 && code === 'rest_comment_invalid_page_number') {
          return { items: [], hasNext: false };
        }
        this.http.ensureOk(response);
      }

      const rows = response.json();
      if (!Array.isArray(rows) || rows.some(c => !c.id || String(c.post) !== id || typeof c.content?.rendered !== 'string')) {
        throw Park.error('PARSE', '评论数据无效');
      }

      const items = rows
        .map(c => ({
          id: String(c.id),
          author: {
            name: String(c.author_name || ''),
            avatar: c.author_avatar_urls?.['96'] || c.author_avatar_urls?.['48'],
            url: c.author_url || undefined
          },
          body: Park.comments.html(c.content.rendered, SITE.home),
          date: c.date_gmt ? c.date_gmt + 'Z' : c.date,
          parentId: c.parent ? String(c.parent) : undefined
        }))
        .filter(c => c.body.length);

      const totalPages = headersNumber(response, 'x-wp-totalpages');
      const total = headersNumber(response, 'x-wp-total');
      return {
        items,
        hasNext: totalPages !== null && page < totalPages,
        ...(total !== null ? { total } : {})
      };
    },

    async detail(id) {
      const post = await getPost(this, id);
      const entry = item(post);
      const pages = images(post);
      const targets = videoTargets(post);
      const groups = ['category', 'post_tag']
        .map(taxonomy => ({
          namespace: taxonomy === 'category' ? 'category' : 'tag',
          label: taxonomy === 'category' ? '分类' : '标签',
          tags: terms(post, taxonomy).map(term => ({
            name: text(term.name),
            keyword: '',
            filters: { [taxonomy === 'category' ? 'category' : 'tag']: String(term.id) }
          }))
        }))
        .filter(g => g.tags.length);

      // 1. 完整保留现有的章节/剧集显示逻辑
      const chapters = [];
      if (pages.length) {
        chapters.push({
          id: 'images',
          title: `整套写真 (${pages.length}P)`
        });
      }
      targets.forEach((v, idx) => {
        chapters.push({
          id: v.id,
          title: targets.length > 1 ? `附带视频 ${idx + 1}` : '附带视频 (点击播放/下载)',
          mediaKind: 'video'
        });
      });

      // 2. 构造预览图数组：优先使用正文全部图片；若为纯视频帖则回退为封面图
      const previewSource = pages.length
        ? pages
        : (entry.cover ? [{ url: entry.cover, thumb: entry.cover }] : []);

      const previews = previewSource.map((p, index) => ({
        index,
        page: index + 1,
        chapterId: pages.length ? 'images' : undefined, // 关联到写真章节，点击预览图可直接跳转对应页码
        url: p.url,
        thumb: p.thumb || p.url,
        ...(p.width ? { width: p.width } : {}),
        ...(p.height ? { height: p.height } : {})
      }));

      // 3. 详情页顶层视频入口
      const detailVideos = targets.map((v, idx) => ({
        id: v.id,
        title: targets.length > 1 ? `附带视频 ${idx + 1}` : '附带视频',
        cover: entry.cover,
        ...(v.kind === 'hls' ? { sources: buildHlsStreamList([v.url]) } : {})
      }));

      return {
        ...entry,
        url: hostAllowed(post.link) ? post.link : SITE.home,
        authors: [],
        description: text(post.excerpt && post.excerpt.rendered),
        tags: groups,
        // 只要存在章节（哪怕只有 1 个写真章节或 1 个视频章节）都保留 chapters 显示
        ...(chapters.length ? { chapters } : {}),
        ...(detailVideos.length ? { videos: detailVideos } : {}),
        previews
      };
    },

    async chapter(id, chapterId) {
      const post = await getPost(this, id);
      if (chapterId && String(chapterId).startsWith('video-')) {
        return { pages: [] };
      }
      return {
        pages: images(post)
      };
    },

    async videos(id, videoId) {
      const post = await getPost(this, id);
      return await getHlsSources(this, post, String(videoId || 'video-0'));
    },

    async webVideo(id, videoId = 'video-0') {
      const post = await getPost(this, id);
      const targets = videoTargets(post);
      const target = targets.find(v => v.id === videoId) || targets[0];
      return {
        url: target ? target.url : (hostAllowed(post.link) ? post.link : SITE.home),
        navigationDomains: [SITE.domain, HLS_HOST],
        frameDomains: [HLS_HOST]
      };
    }
  });

  Park.enableUpdateSubscriptions(Park.__pending, {
    "dimensions": [
      { "key": "search", "label": "搜索关键词", "hint": "输入作品、作者或话题关键词" },
      { "key": "filter", "label": "标签或作者筛选", "hint": "从详情页标签菜单添加" }
    ]
  });
})();
