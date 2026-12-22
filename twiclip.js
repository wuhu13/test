(function () {
  'use strict';
  const BASE = 'https://twiclip.app';
  const BOARDS = {
    heat: { board: 'heat', sort: 'rank', label: '综合热门' },
    '1d': { board: '1d', sort: 'rank', label: '日榜' },
    '7d': { board: '7d', sort: 'rank', label: '7 天榜' },
    '30d': { board: '30d', sort: 'rank', label: '30 天榜' },
    newest: { board: 'newest', sort: 'rank', label: '最新' },
    all: { board: 'all', sort: 'rank', label: '全部' },
  };
  const PAGE = 40;

  function safeHttps(value, base) {
    if (!value) return '';
    try {
      const u = new URL(String(value).trim(), base || BASE);
      if (u.protocol !== 'https:' || u.username || u.password || u.port) return '';
      const h = u.hostname.toLowerCase();
      if (h === 'localhost' || h.endsWith('.local') || /^\d+(?:\.\d+){3}$/.test(h)) return '';
      return u.href;
    } catch (_) { return ''; }
  }

  function clipId(value) {
    const s = String(value || '').trim();
    if (!s) return '';
    // bare id: uuid, twixive-*, twivideo-*, x-*-n
    if (/^[A-Za-z0-9._-]{6,120}$/.test(s) && !s.includes('/')) return s;
    try {
      const u = new URL(s, BASE);
      const m = u.pathname.match(/\/(?:media\/(?:video|cover)|clip|c)\/([^/?#]+)/i);
      if (m) return decodeURIComponent(m[1]);
      const q = u.searchParams.get('id') || u.searchParams.get('clip');
      if (q) return q;
    } catch (_) {}
    return '';
  }

  function itemFromClip(clip) {
    const id = String(clip.id || '').trim();
    if (!id) return null;
    const author = clip.author ? '@' + String(clip.author).replace(/^@/, '') : '';
    const caption = String(clip.caption || '').trim();
    const title = caption || author || `TwiClip ${id.slice(0, 12)}`;
    const cover = safeHttps(`${BASE}/media/cover/${encodeURIComponent(id)}`, BASE);
    const duration = Number(clip.duration_seconds) > 0 ? Math.round(Number(clip.duration_seconds)) : undefined;
    return {
      id,
      title,
      cover,
      url: `${BASE}/?clip=${encodeURIComponent(id)}`,
      duration,
      subtitle: author || undefined,
    };
  }

  async function fetchClips(ctx, params) {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v === undefined || v === null || v === '') continue;
      q.set(k, String(v));
    }
    const url = `${BASE}/api/clips?${q.toString()}`;
    const text = await ctx.http.text(url, {
      timeout: 25000,
      headers: {
        Accept: 'application/json',
        Referer: BASE + '/',
      },
    });
    let data;
    try { data = JSON.parse(text); } catch (_) {
      throw Park.error('PARSE', 'TwiClip 列表解析失败');
    }
    const items = Array.isArray(data.items) ? data.items : [];
    const total = Number(data.total);
    return { items, total: Number.isFinite(total) ? total : null };
  }

  Park.register({
    key: 'twiclip',
    name: 'TwiClip',
    version: '1.0.0',
    minAppVersion: '0.18.0',
    type: 'video',
    category: 'shortvideo',
    color: '#e11d48',
    description: 'TwiClip：X/Twitter 热门短视频榜单（日榜 / 7 天 / 30 天等），竖屏连续流播放。',
    homepage: BASE + '/',
    domains: ['twiclip.app'],
    linkPatterns: [
      'twiclip\\.app/.*[?&]clip=([A-Za-z0-9._-]{6,120})',
      'twiclip\\.app/media/(?:video|cover)/([A-Za-z0-9._-]{6,120})',
    ],
    idPattern: '^[A-Za-z0-9._-]{6,120}$',
    imageHeaders: { Referer: BASE + '/' },
    network: { mode: 'native', origin: BASE, vpnHint: true },
    media: { mode: 'native', scope: 'session', origin: BASE },
    imageNetwork: { mode: 'native', origin: BASE, domains: ['twiclip.app'] },
    defaultFeed: '30d',
    feeds: Object.entries(BOARDS).map(([key, b]) => ({ key, label: b.label })),
    searchHint: '搜索标题关键词，或 @用户名；也可粘贴 clip id。',

    resolveLink(input) {
      const id = clipId(input);
      return id || null;
    },

    async feed(key, { page: pageNo = 1, cursor } = {}) {
      const conf = BOARDS[key] || BOARDS['30d'];
      let offset = 0;
      if (cursor != null && cursor !== '') {
        const n = Number(cursor);
        if (Number.isFinite(n) && n >= 0) offset = Math.floor(n);
      } else {
        const p = Math.max(1, Number(pageNo) || 1);
        offset = (p - 1) * PAGE;
      }
      const data = await fetchClips(this, {
        board: conf.board,
        sort: conf.sort,
        offset,
        q: '',
        duration: '',
        likes: '0',
      });
      const items = [];
      const seen = new Set();
      for (const clip of data.items) {
        const it = itemFromClip(clip);
        if (!it || seen.has(it.id)) continue;
        seen.add(it.id);
        items.push(it);
      }
      const nextOffset = offset + data.items.length;
      const hasNext = data.total != null
        ? nextOffset < data.total && data.items.length > 0
        : data.items.length >= PAGE;
      return {
        items,
        page: Math.floor(offset / PAGE) + 1,
        hasNext,
        cursor: hasNext ? String(nextOffset) : undefined,
      };
    },

    async search({ keyword, page: pageNo = 1, cursor } = {}) {
      const q = String(keyword || '').trim();
      if (!q) return { items: [], page: 1, hasNext: false };
      // Direct id open
      const asId = clipId(q);
      if (asId && asId === q) {
        return {
          items: [{
            id: asId,
            title: asId,
            cover: safeHttps(`${BASE}/media/cover/${encodeURIComponent(asId)}`, BASE),
            url: `${BASE}/?clip=${encodeURIComponent(asId)}`,
          }],
          page: 1,
          hasNext: false,
        };
      }
      let offset = 0;
      if (cursor != null && cursor !== '') {
        const n = Number(cursor);
        if (Number.isFinite(n) && n >= 0) offset = Math.floor(n);
      } else {
        offset = (Math.max(1, Number(pageNo) || 1) - 1) * PAGE;
      }
      const data = await fetchClips(this, {
        board: 'all',
        sort: 'rank',
        offset,
        q,
        duration: '',
        likes: '0',
      });
      const items = [];
      const seen = new Set();
      for (const clip of data.items) {
        const it = itemFromClip(clip);
        if (!it || seen.has(it.id)) continue;
        seen.add(it.id);
        items.push(it);
      }
      const nextOffset = offset + data.items.length;
      const hasNext = data.total != null
        ? nextOffset < data.total && data.items.length > 0
        : data.items.length >= PAGE;
      return {
        items,
        page: Math.floor(offset / PAGE) + 1,
        hasNext,
        cursor: hasNext ? String(nextOffset) : undefined,
      };
    },

    // shortvideo：可不实现 detail；仍提供便于搜索直达与收藏摘要
    async detail(id) {
      const vid = clipId(id);
      if (!vid) throw Park.error('NOT_FOUND', '无效的 TwiClip 编号');
      const cover = safeHttps(`${BASE}/media/cover/${encodeURIComponent(vid)}`, BASE);
      return {
        id: vid,
        title: vid,
        cover,
        url: `${BASE}/?clip=${encodeURIComponent(vid)}`,
        singleChapterId: '_',
        chapters: null,
      };
    },

    async videos(id, episodeId = '_') {
      const vid = clipId(episodeId && episodeId !== '_' ? episodeId : id);
      if (!vid) throw Park.error('NOT_FOUND', '无效的 TwiClip 编号');
      const mediaUrl = `${BASE}/media/video/${encodeURIComponent(vid)}`;
      // Optional reachability probe — soft fail still return URL for session player
      try {
        const checkText = await this.http.text(`${BASE}/media/check/${encodeURIComponent(vid)}`, {
          timeout: 10000,
          headers: { Accept: 'application/json', Referer: BASE + '/' },
        });
        let check = null;
        try { check = JSON.parse(checkText); } catch (_) {}
        if (check && check.status && check.status !== 'reachable' && check.status !== 'unknown') {
          // status like missing / blocked
          if (check.status === 'missing' || check.status === 'unavailable') {
            throw Park.error('NOT_FOUND', '该视频在 TwiClip 上不可用');
          }
        }
      } catch (e) {
        if (e && e.code === 'NOT_FOUND') throw e;
      }
      return [{
        url: mediaUrl,
        quality: 0,
        format: 'mp4',
        label: '原画',
        preferred: true,
        headers: { Referer: BASE + '/' },
      }];
    },
  });
})();
