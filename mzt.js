/**
 * HentaiPark 插件 - 妹子图 (mzt.111404.xyz)
 * key: mzt
 * 能力：最新 / 最早 / 搜索 / 标签 / 整套原图阅读
 */
(function () {
  'use strict';

  const BASE = 'https://mzt.111404.xyz';
  const PAGE_SIZE = 12;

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

  function itemFrom(raw) {
    if (!raw || !Number.isSafeInteger(raw.id) || raw.id < 1) return null;
    const urls = Array.isArray(raw.urls) ? raw.urls.map(absUrl).filter(Boolean) : [];
    if (!urls.length) return null;
    const title = String(raw.title || '').trim() || `图集 ${raw.id}`;
    return {
      id: String(raw.id),
      title,
      cover: urls[0],
      pages: urls.length,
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
    return data;
  }

  async function fetchOne(source, id) {
    const data = await source.http.json(`${BASE}/urls/${id}`);
    if (!data || !data.item) {
      throw Park.error('NOT_FOUND', '图集不存在');
    }
    return data.item;
  }

  Park.register({
    key: 'mzt',
    name: '妹子图',
    version: '0.0.1',
    minAppVersion: '0.13.6',
    type: 'comic',
    category: 'gallery',
    color: '#1b61c9',
    description: '妹子图写真图集（XIUREN / 微密圈 / Cosplay 等），支持最新、搜索与整套原图',
    homepage: BASE,
    domains: ['mzt.111404.xyz', '111404.xyz', 'postimg.cc', 'i.postimg.cc', 'image.acg.lol'],
    linkPatterns: [
      'mzt\\.111404\\.xyz.*[?#/].*?(\\d{4,})',
      'mzt\\.111404\\.xyz/urls/(\\d+)',
    ],
    idPattern: '^(\\d+)$',
    imageHeaders: {
      Referer: BASE + '/',
    },
    network: { mode: 'auto' },
    imageNetwork: { mode: 'browser' },

    defaultFeed: 'newest',
    feeds: [
      { key: 'newest', label: '最新收录' },
      { key: 'oldest', label: '最早收录' },
      { key: 'name', label: '名称排序' },
    ],

    searchHint: '输入作品名、模特或标签关键词',

    async feed(key, { page }) {
      const p = pageNumber(page);
      const sortMap = {
        newest: 'newest',
        oldest: 'oldest',
        name: 'name',
      };
      const sort = sortMap[key] || 'newest';
      const data = await fetchList(this, {
        page: p,
        pageSize: PAGE_SIZE,
        sort,
      });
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
      return {
        id: it.id,
        title: it.title,
        cover: it.cover,
        pages: it.pages,
        uploaded: it.uploaded,
        url: it.url,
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
      const urls = Array.isArray(raw.urls) ? raw.urls.map(absUrl).filter(Boolean) : [];
      if (!urls.length) throw Park.error('NOT_FOUND', '此图集没有可用图片');
      return {
        id: String(chapterId || '1'),
        title: String(raw.title || '').trim() || `图集 ${id}`,
        pages: urls.map((url) => ({ url })),
      };
    },
  });
})();
