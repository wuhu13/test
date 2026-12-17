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
    "description": "Cosplay 写真图集，支持热门、角色搜索与整套阅读",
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

  // 图片可能迁到独立 CDN（如 WordPress 图片加速域名），只要求是公网 HTTPS 地址；
  // 作品与链接身份仍用 hostAllowed 按站点域名校验。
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
  //part2
  function images(post) {
    const doc = Park.html.parse(post.content && post.content.rendered || '');
    const out = [];
    const seen = new Set();

    for (const img of doc.querySelectorAll('img')) {
      const url = Park.html.unescape(img.getAttribute('data-src') || img.getAttribute('src') || '').trim();
      if (!imageAllowed(url)) continue;

      let urlObj;
      try {
        urlObj = new URL(url);
      } catch (_) {
        continue;
      }
      if (!/\.(?:jpe?g|png|webp|gif)$/i.test(urlObj.pathname)) continue;
      if (SITE.domain !== 'pixibb.com' && !urlObj.pathname.includes('/wp-content/uploads/')) continue;

      const width = Number(img.getAttribute('width')) || 0;
      const height = Number(img.getAttribute('height')) || 0;
      if (width && height && Math.max(width, height) < 500) continue;
      if (seen.has(url)) continue;

      seen.add(url);
      out.push({
        url,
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

  function item(post) {
    const pages = images(post);
    const media = (post._embedded && post._embedded['wp:featuredmedia'] || [])[0];
    const mediaUrl = media && media.source_url;
    const cover = imageAllowed(mediaUrl) ? mediaUrl : (pages[0] && pages[0].url || '');

    if (!pages.length || !title(post)) return null;

    const size = imageAllowed(mediaUrl) ? (media.media_details || {}) : pages[0];
    const category = terms(post, 'category').map(t => text(t.name)).join(' · ');

    return {
      id: String(post.id),
      title: title(post),
      cover,
      pages: pages.length,
      uploaded: post.date || '',
      category,
      mediaKind: 'article',

      ...(size.width > 0 && size.height > 0
    ? {coverAspect: size.width / size.height}
    : {}),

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
      try {
        code = response.json().code;
      } catch (_) {
        /* Status remains authoritative. */
      }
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
  //part3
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
      if (!Array.isArray(batch)) {
        throw Park.error('PARSE', '分类数据格式无效');
      }
      data.push(...batch);
      pages = headersNumber(response, 'x-wp-totalpages') || 1;
      if (pages > 5) {
        throw Park.error('PARSE', '分类数据格式无效');
      }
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

    if (SITE.key === 'cosplaytele') {
      const heading = [...doc.querySelectorAll('h3')].find(h => /Popular Cosplay/i.test(Park.html.text(h)));
      const slider = heading && heading.parentElement.nextElementSibling;
      links = slider ? slider.querySelectorAll('.post-title a[href]') : [];
    } else {
      links = doc.querySelectorAll(SITE.popularSelector);
    }

    for (const link of links) {
      const href = link.getAttribute('href');
      if (!hostAllowed(href)) continue;
      const match = /^\/([^/]+)\/$/.exec(new URL(href).pathname);
      if (!match) continue;
      try {
        const slug = idValue(match[1]);
        if (!slugs.includes(slug)) slugs.push(slug);
      } catch (_) {
        /* Ignore non‑work links. */
      }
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

      // Bounded REST batches avoid fetching dozens of full gallery bodies in one response.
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
          try {
            return decodeURIComponent(p.slug) === slug;
          } catch (_) {
            return false;
          }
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
  
  //part4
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

    if (!post || !post.id) {
      throw Park.error('NOT_FOUND', '图集不存在');
    }
    if (!allowed(source, post)) {
      throw Park.error('BLOCKED', '此图集已被站点的筛选规则屏蔽');
    }
    if (!item(post)) {
      throw Park.error('NOT_FOUND', '此图集没有可用图片');
    }
    remember(post);
    return post;
  }

  // ==========================================
  // CosplayTele HLS Video Extension
  // Version 0.0.8
  // ==========================================
  const HLS_HOST = 'cossora.stream';

  // 校验视频地址
  function validHlsUrl(value) {
    try {
      const u = new URL(value);
      return (
        u.protocol === 'https:'
        && u.hostname === HLS_HOST
        && (!u.port || u.port === '443')
        && !u.username
        && !u.password
        && /^\/api-embed\/[0-9a-f-]+\/master_\d+p\.m3u8$/i.test(u.pathname)
      );
    } catch (_) {
      return false;
    }
  }

  // 从 HTML 中寻找 M3U8
  function extractHls(html) {
    const source = String(html || '')
      .replace(/\\\//g, '/')
      .replace(/&amp;/g, '&')
      .replace(/\\u0026/gi, '&')
      .replace(/\\u003d/gi, '=');

    const result = [];
    const regex = /https:\/\/cossora\.stream\/api-embed\/[0-9a-f-]+\/master_\d+p\.m3u8(?:\?[^\s"'<>\\]*)?/gi;
    let match;
    while ((match = regex.exec(source))) {
      const url = match[0].replace(/[),;]+$/, '');
      if (validHlsUrl(url) && !result.includes(url)) {
        result.push(url);
      }
    }
    return result;
  }

  // 提取作品中的播放器 iframe
  function extractPlayerFrames(html) {
    const doc = Park.html.parse(html);
    const result = [];
    for (const frame of doc.querySelectorAll('iframe[src]')) {
      const raw = frame.getAttribute('src');
      try {
        const u = new URL(raw, SITE.home);
        if (
          u.protocol === 'https:'
          && u.hostname === HLS_HOST
          && u.pathname.startsWith('/api-embed/')
          && !u.username
          && !u.password
          && (!u.port || u.port === '443')
        ) {
          result.push(u.href);
        }
      } catch (_) { }
    }
    return [...new Set(result)];
  }

  // 读取视频资源
  async function getHlsVideos(source, post) {
    const content = post.content?.rendered || '';
    let html = content;
    const directUrls = extractHls(content);

    // 优先检查作品源码中的直接视频地址
    let urls = [...directUrls];

    // 如果没有直链，检查播放器 iframe
    if (!urls.length) {
      const frames = extractPlayerFrames(content);
      for (const frame of frames) {
        try {
          const playerHtml = await source.http.text(frame);
          html += '\n' + playerHtml;
        } catch (_) {
          // 播放器不可读取时继续检查其他 iframe
        }
      }
      urls = extractHls(html);
    }

    if (!urls.length) {
      throw Park.error(
        'UNSUPPORTED',
        '没有找到可用的 HLS 视频地址，请使用网页播放'
      );
    }

    return urls.map((url, index) => {
      const match = url.match(/master_(\d+)p\.m3u8/i);
      const quality = match ? Number(match[1]) : 0;
      return {
        quality,
        label: quality ? quality + 'P' : '原画',
        url,
        format: 'hls',
        preferred: index === 0
      };
    });
  }
  
  // =========================================
  // CosplayTele Mixed Media / HLS Extension
  // =========================================

  function isCossoraPlayer(url) {
    try {
      const u = new URL(url);
      return u.protocol === 'https:' &&
        u.hostname === 'cossora.stream' &&
        (!u.port || u.port === '443') &&
        !u.username && !u.password &&
        /^\/api-embed\/[0-9a-f-]+(?:\/|$)/i.test(u.pathname);
    } catch (_) {
      return false;
    }
  }

  function validCossoraHls(raw) {
    try {
      const u = new URL(raw);
      return u.protocol === 'https:' &&
        u.hostname === 'cossora.stream' &&
        (!u.port || u.port === '443') &&
        !u.username && !u.password &&
        /^\/api-embed\/[0-9a-f-]+\/[^/]+\.m3u8$/i.test(u.pathname) &&
        u.searchParams.has('token');
    } catch (_) {
      return false;
    }
  }

  // 从 HTML / JS 中寻找 HLS 地址
  function extractHlsUrls(html) {
    const source = String(html || '')
      .replace(/\\\//g, '/')
      .replace(/&amp;/g, '&')
      .replace(/\\u0026/gi, '&')
      .replace(/\\u003d/gi, '=');

    const regex =
      /https:\/\/cossora\.stream\/api-embed\/[0-9a-f-]+\/[^"'<>\\\s]*?\.m3u8(?:\?[^"'<>\\\s]*)?/gi;

    const result = [];
    let match;

    while ((match = regex.exec(source))) {
      const url = match[0].replace(/[),;]+$/, '');

      if (validCossoraHls(url) && !result.includes(url)) {
        result.push(url);
      }
    }

    return result;
  }

  // 获取作品中的视频入口，ID 按原始 DOM 顺序稳定生成
  function videoTargets(post) {
    const html = post.content?.rendered || '';
    const doc = Park.html.parse(html);
    const targets = [];
    const seen = new Set();

    function add(kind, url) {
      if (!url) return;

      const key = kind + ':' + url;
      if (seen.has(key)) return;

      seen.add(key);
      targets.push({
        id: 'video-' + targets.length,
        kind,
        url
      });
    }

    for (const node of doc.querySelectorAll(
      'iframe[src], video[src], video source[src], a[href]'
    )) {
      const tag = node.tagName.toLowerCase();

      const raw =
        node.getAttribute('src') ||
        node.getAttribute('href') ||
        node.getAttribute('data-src') ||
        '';

      if (tag === 'iframe' && isCossoraPlayer(raw)) {
        add('frame', raw);
      } else if (validCossoraHls(raw)) {
        add('hls', raw);
      }
    }

    // 兼容视频地址直接写在 WordPress 内容或脚本中的情况
    const direct = extractHlsUrls(html);

    for (const url of direct) {
      if (!targets.some(t => t.kind === 'hls' && t.url === url)) {
        add('hls', url);
      }
    }

    return targets;
  }

  // 解析单个视频入口
  async function resolveHlsTarget(source, target) {
    if (target.kind === 'hls') {
      return [target.url];
    }

    if (target.kind === 'frame') {
      const html = await source.http.text(target.url);
      return extractHlsUrls(html);
    }

    return [];
  }

  // 获取视频源；不缓存签名 URL
  async function getHlsSources(source, post, videoId) {
    const targets = videoTargets(post);
    const target = targets.find(v => v.id === videoId);

    if (!target) {
      throw Park.error('NOT_FOUND', '视频编号不存在');
    }

    const urls = await resolveHlsTarget(source, target);

    if (!urls.length) {
      throw Park.error(
        'UNSUPPORTED',
        '没有找到有效的 HLS 视频清单'
      );
    }

    return urls.map((url, index) => {
      const name = new URL(url).pathname.split('/').pop();

      return {
        quality: 0,
        label: '自动画质',
        url,
        format: 'hls',
        preferred: index === 0,
        headers: {
          Referer: SITE.home + '/'
        }
      };
    });
  }

  // 按原页面媒体顺序生成详情块
  function mixedMediaBlocks(post) {
    const html = post.content?.rendered || '';
    const doc = Park.html.parse(html);
    const blocks = [];
    const targets = videoTargets(post);
    let videoIndex = 0;
    const seenImages = new Set();

    for (const node of doc.querySelectorAll(
      'img, iframe, video, a[href]'
    )) {
      const tag = node.tagName.toLowerCase();

      if (tag === 'img') {
        const raw =
          node.getAttribute('data-src') ||
          node.getAttribute('src') || '';

        const url = Park.html.unescape(raw).trim();

        if (
          imageAllowed(url) &&
          /\.(?:jpe?g|png|webp|gif)$/i.test(
            new URL(url).pathname
          ) &&
          !seenImages.has(url)
        ) {
          seenImages.add(url);
          blocks.push({
            type: 'image',
            url
          });
        }
      }

      if (tag === 'iframe' && isCossoraPlayer(
        node.getAttribute('src') || ''
      )) {
        const target = targets[videoIndex++];

        if (target) {
          blocks.push({
            type: 'video',
            id: target.id
          });
        }
      }

      if (tag === 'video' || tag === 'a') {
        const raw =
          node.getAttribute('src') ||
          node.getAttribute('href') || '';

        if (validCossoraHls(raw)) {
          const target = targets.find(t =>
            t.kind === 'hls' && t.url === raw
          );

          if (target && !blocks.some(b =>
            b.type === 'video' && b.id === target.id
          )) {
            blocks.push({
              type: 'video',
              id: target.id
            });
          }
        }
      }
    }

    // 如果 M3U8 仅存在于内嵌 JS，而不是 iframe 节点，
    // 将视频组件追加到正文末尾。
    for (const target of targets) {
      if (!blocks.some(b =>
        b.type === 'video' && b.id === target.id
      )) {
        blocks.push({
          type: 'video',
          id: target.id
        });
      }
    }

    if (!blocks.length) {
      throw Park.error('NOT_FOUND', '作品没有可显示的图片或视频');
    }

    return blocks;
  }

  //part5
  Park.register({
    i18n: {
      "zh-Hant": {
        "Cosplay 写真图集，支持热门、角色搜索与整套阅读": "Cosplay 寫真圖集，支援熱門、角色搜尋與整套閱讀",
        "CosplayTele": "CosplayTele"
      },
      "ja": {
        "Cosplay 写真图集，支持热门、角色搜索与整套阅读": "コスプレ写真集。人気作品・キャラクター検索・全画像の閲覧に対応",
        "CosplayTele": "CosplayTele"
      },
      "ko": {
        "Cosplay 写真图集，支持热门、角色搜索与整套阅读": "코스플레이 화보, 인기 목록·캐릭터 검색·전체 감상 지원",
        "CosplayTele": "CosplayTele"
      },
      "en": {
        "Cosplay 写真图集，支持热门、角色搜索与整套阅读": "Cosplay galleries with popular works, character search and full‑set viewing",
        "CosplayTele": "CosplayTele"
      },
      "es": {
        "Cosplay 写真图集，支持热门、角色搜索与整套阅读": "Galerías de cosplay con populares, búsqueda de personajes y lectura completa",
        "CosplayTele": "CosplayTele"
      },
      "ru": {
        "Cosplay 写真图集，支持热门、角色搜索与整套阅读": "Косплей‑галереи: популярные работы, поиск персонажей и просмотр полного набора",
        "CosplayTele": "CosplayTele"
      },
      "ar": {
        "Cosplay 写真图集，支持热门、角色搜索与整套阅读": "معارض كوسبلاي مع أعمال شائعة وبحث عن الشخصيات وعرض المجموعة كاملة",
        "CosplayTele": "CosplayTele"
      }
    },

    //domains: [SITE.domain],
    language: SITE.language,
    //network: { mode: 'native', vpnHint: true },
    /*media: {
      mode: 'native',
      origin: SITE.home
    },*/
    
    key: 'cosplaytele_enhanced',
    name: 'cosplaytele增强版',
    version: '0.1.0',
    minAppVersion: '0.9.2',

    type: 'article',
    category: 'feed',

    color: SITE.color,
    description: SITE.description,
    homepage: 'https://cosplaytele.com/',

    domains: [
      'cosplaytele.com',
      'cossora.stream'
    ],

    network: {
      mode: 'native',
      vpnHint: true
    },

    media: {
      mode: 'native',
      origin: 'https://cosplaytele.com'
    },

    imageHeaders: {
      Referer: SITE.home + '/'
    },
    
    linkPatterns: [SITE.domain.replace(/\./g, '\\.') + '/([^/?#]+)(?:/|[?#]|$)'],
    idPattern: '^[1-9]\\d{0,14}$',
    defaultFeed: SITE.key === 'pixibb' ? 'recommend' : 'popular',
    feeds: [
      {
        key: SITE.key === 'pixibb' ? 'recommend' : 'popular',
        label: SITE.key === 'pixibb' ? '推荐' : '热门',
        options: filters
      },
      ...(SITE.month
        ? [
          { key: 'month', label: '本月热门', options: filters },
          { key: 'week', label: '本周热门', options: filters }
        ]
        : []),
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
      if ((key === 'popular' && SITE.key !== 'pixibb') || (key === 'recommend' && SITE.key === 'pixibb')) {
        return popular(this, req, SITE.popular);
      }
      if (key === 'month' && SITE.month) return popular(this, req, SITE.month);
      if (key === 'week' && SITE.week) return popular(this, req, SITE.week);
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
    
    //part6
    async comments(value, req = {}) {
      const raw = idValue(value);
      const id = /^[1-9]\d{0,14}$/.test(raw) ? raw : String((await getPost(this, raw)).id);
      const page = pageNumber(req.page);
      const parent = req.parentId ? numberFilter(req.parentId) : null;

      const response = await this.http.get(SITE.api + '/comments', {
        params: {
          post: id,
          page,
          per_page: 20,
          ...(parent ? { parent } : {})
        }
      });

      if (!response.ok) {
        let code;
        try {
          code = response.json().code;
        } catch (_) { }
        if (response.status === 400 && code === 'rest_comment_invalid_page_number') {
          return { items: [], hasNext: false };
        }
        this.http.ensureOk(response);
      }

      const rows = response.json();
      if (!Array.isArray(rows)
        || rows.some(c => !c.id || String(c.post) !== id || typeof c.content?.rendered !== 'string')) {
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
      const groups = ['category', 'post_tag']
      
        .map(taxonomy => ({
          namespace: taxonomy === 'category'? 'category': 'tag',

      label: taxonomy === 'category'
        ? '分类'
        : '标签',

          tags: terms(post, taxonomy).map(term => ({
            name: text(term.name),
            keyword: '',
            filters: {
              [taxonomy === 'category'
? 'category': 'tag']: String(term.id)
            }
          }))
        }))
        .filter(g => g.tags.length);

      return {
        ...entry,

        mediaKind: 'article',

        url: hostAllowed(post.link)? post.link: SITE.home,
        authors: [],
        description: text(
          post.excerpt && post.excerpt.rendered
        ),

        tags: groups,

    // 关键：图片和视频按照原网页顺序显示
        blocks: mixedMediaBlocks(post)
      };
    },
    
    async chapter(id) {
      return {
        pages: images(await getPost(this, id))
      };
    },
    
    
    async videos(id, videoId) {
      const post = await getPost(this, id);

      return await getHlsSources(
        this,
        post,
        String(videoId)
      );
    },

    async webVideo(id, videoId) {
      const post = await getPost(this, id);

      return {
        url: hostAllowed(post.link)
          ? post.link
          : SITE.home,

        navigationDomains: [
          SITE.domain
        ],

        frameDomains: [
          'cossora.stream'
        ]
      };
    },

    // 网页播放器备用模式
    async webVideo(id, episodeId = '_') {
      const post = await getPost(this, id);
      return {
        url: hostAllowed(post.link) ? post.link : SITE.home,
        navigationDomains: [SITE.domain],
        frameDomains: [HLS_HOST]
      };
    }
  });
  
  //part7
  Park.enableUpdateSubscriptions(Park.__pending, {
    "dimensions": [
      {
        "key": "search",
        "label": "搜索关键词",
        "hint": "输入作品、作者或话题关键词"
      },
      {
        "key": "filter",
        "label": "标签或作者筛选",
        "hint": "从详情页标签菜单添加"
      }
    ]
  });
})();


// 更新订阅维度由本站插件声明，保留原有浏览入口。
Park.enableUpdateSubscriptions(Park.__pending, {"dimensions":[{"key":"search","label":"搜索关键词","hint":"输入作品、作者或话题关键词"},{"key":"filter","label":"标签或作者筛选","hint":"从详情页标签菜单添加"}]});

  