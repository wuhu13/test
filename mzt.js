/**
 * HentaiPark 插件 - 妹子图 (mzt.111404.xyz)
 * key: mzt
 * v0.0.3 - 标签筛选对齐官网 + 详情页图片预览（对齐官方写真插件）
 */
(function () {
  'use strict';

  const BASE = 'https://mzt.111404.xyz';
  const PAGE_SIZE = 12;
  const cache = new Map();

  // 与官网顶部筛选对齐
  const FEEDS = [
    { key: 'all', label: '全部', q: '' },
    { key: 'xiuren', label: 'XIUREN', q: 'XIUREN' },
    { key: 'weimi', label: '微密圈', q: '微密圈' },
    { key: 'cosplay', label: 'Cosplay', q: 'Cosplay' },
    { key: 'yuzijiang', label: '鱼子酱', q: '鱼子酱' },
    { key: 'chunmomo', label: '蠢沫沫', q: '蠢沫沫' },
    { key: 'yangchenchen', label: '杨晨晨', q: '杨晨晨' },
  ];

  function pageNumber(v) {
    return Math.max(1, Math.floor(Number(v) || 1));
  }

  function absUrl(u) {
    if (!u) return '';
    try {
      const url = new URL(String(u).trim(), BASE);
      if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
      return url.href;
    } catch (_) {
      return '';
    }
  }

  function remember(raw) {
    if (!raw || !raw.id) return;
    cache.delete(String(raw.id));
    cache.set(String(raw.id), { raw, time: Date.now() });
    while (cache.size > 60) cache.delete(cache.keys().next().value);
  }

  function pagesFrom(raw) {
    const urls = Array.isArray(raw && raw.urls) ? raw.urls.map(absUrl).filter(Boolean) : [];
    return urls.map((url) => ({ url }));
  }

  function itemFrom(raw) {
    if (!raw || !Number.isSafeInteger(raw.id) || raw.id < 1) return null;
    const pages = pagesFrom(raw);
    if (!pages.length) return null;
    const title = String(raw.title || '').trim() || `图集 ${raw.id}`;
    return {
      id: String(raw.id),
      title,
      cover: pages[0].url,
      pages: pages.length,
      uploaded: raw.created_at || '',
      url: `${BASE}/#/gallery/${raw.id}`,
    };
  }

  async function fetchList(source, params) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    }
    const data = await source.http.json(`${BASE}/urls?${qs.toString()}`);
    if (!data || !Array.isArray(data.items)) {
      throw Park.error('PARSE', '列表数据格式无效');
    }
    data.items.forEach(remember);
    return data;
  }

  async function fetchOne(source, id) {
    const key = String(id);
    const cached = cache.get(key);
    if (cached && Date.now() - cached.time < 10 * 60 * 1000) {
      return cached.raw;
    }
    const data = await source.http.json(`${BASE}/urls/${encodeURIComponent(key)}`);
    if (!data || !data.item) {
      throw Park.error('NOT_FOUND', '图集不存在');
    }
    remember(data.item);
    return data.item;
  }

  function feedQuery(key) {
    const f = FEEDS.find((x) => x.key === key) || FEEDS[0];
    return f.q || '';
  }

  Park.register({
    key: 'mzt',
    name: '妹子图',
    version: '0.0.3',
    minAppVersion: '0.13.6',
    type: 'comic',
    category: 'gallery',
    color: '#1b61c9',
    description: '妹子图写真图集（XIUREN / 微密圈 / Cosplay 等），标签筛选对齐官网，详情支持整套图片预览与阅读',
    homepage: BASE,
    domains: [
      'mzt.111404.xyz',
      '111404.xyz',
      'postimg.cc',
      'i.postimg.cc',
      'image.acg.lol',
      'acg.lol',
    ],
    linkPatterns: [
      'mzt\\.111404\\.xyz.*[?#/].*?(\\d{4,})',
      'mzt\\.111404\\.xyz/urls/(\\d+)',
    ],
    idPattern: '^(\\d+)$',
    imageHeaders: {
      Referer: BASE + '/',
    },
    network: { mode: 'auto' },
    imageNetwork: {
      mode: 'browser',
      domains: [
        'postimg.cc',
        'i.postimg.cc',
        'image.acg.lol',
        'acg.lol',
        'mzt.111404.xyz',
      ],
    },

    defaultFeed: 'all',
    feeds: FEEDS.map(({ key, label }) => ({ key, label })),

    searchHint: '输入作品名、模特或标签关键词',

    async feed(key, { page }) {
      const p = pageNumber(page);
      const q = feedQuery(key);
      const params = {
        page: p,
        pageSize: PAGE_SIZE,
        sort: 'newest',
      };
      if (q) params.q = q;
      const data = await fetchList(this, params);
      const items = data.items.map(itemFrom).filter(Boolean);
      return {
        items,
        page: p,
        hasNext: items.length >= PAGE_SIZE,
      };
    },

    async search(keyword, { page }) {
      const p = pageNumber(page);
      const q = String(keyword || '').trim();
      if (!q) return { items: [], page: p, hasNext: false };
      const data = await fetchList(this, {
        page: p,
        pageSize: PAGE_SIZE,
        sort: 'newest',
        q,
      });
      const items = data.items.map(itemFrom).filter(Boolean);
      return {
        items,
        page: p,
        hasNext: items.length >= PAGE_SIZE,
      };
    },

    async detail(id) {
      const raw = await fetchOne(this, id);
      const it = itemFrom(raw);
      if (!it) throw Park.error('NOT_FOUND', '此图集没有可用图片');
      const pages = pagesFrom(raw);
      // 详情页预览：返回前若干张缩略信息 + 完整章节，对齐官方写真插件阅读体验
      const preview = pages.slice(0, 12).map((p) => p.url);
      return {
        id: it.id,
        title: it.title,
        cover: it.cover,
        pages: it.pages,
        uploaded: it.uploaded,
        url: it.url,
        // 部分客户端会用 images 做详情页预览条
        images: preview,
        chapters: [
          {
            id: '1',
            title: '图集',
            pages: it.pages,
          },
        ],
      };
    },

    async chapter(id, chapterId) {
      const raw = await fetchOne(this, id);
      const pages = pagesFrom(raw);
      if (!pages.length) throw Park.error('NOT_FOUND', '此图集没有可用图片');
      return {
        id: String(chapterId || '1'),
        title: String(raw.title || '').trim() || `图集 ${id}`,
        pages,
      };
    },
  });
})();
