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

  function headerGet(headers, name) {
    if (!headers) return '';
    const want = String(name).toLowerCase();
    if (typeof headers.get === 'function') {
      return headers.get(name) || headers.get(want) || '';
    }
    for (const k of Object.keys(headers)) {
      if (k.toLowerCase() === want) {
        const v = headers[k];
        return Array.isArray(v) ? (v[0] || '') : String(v || '');
      }
    }
    return '';
  }

  function clipId(value) {
    const s = String(value || '').trim();
    if (!s) return '';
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

  // /media/video/{id} → 302 → https://video.twimg.com/...mp4
  // Native player often fails on the intermediate host; resolve Location first.
  async function resolvePlayUrl(ctx, vid) {
    const proxy = `${BASE}/media/video/${encodeURIComponent(vid)}`;
    try {
      const res = await ctx.http.request({
        url: proxy,
        method: 'GET',
        headers: {
          Accept: '*/*',
          Referer: BASE + '/',
          Range: 'bytes=0-0',
        },
        timeout: 20000,
        followRedirects: false,
        responseType: 'text',
      });
      const status = res && res.status;
      const loc = headerGet(res && res.headers, 'location');
      if (status >= 300 && status < 400 && loc) {
        const finalUrl = safeHttps(loc, BASE);
        if (finalUrl) return finalUrl;
      }
      // Some edges may return 200 on the proxy itself
      if (status === 200 || status === 206) return proxy;
    } catch (_) { /* fall through */ }

    // followRedirects true path: if runtime exposes final url after hop
    try {
      const res2 = await ctx.http.request({
        url: proxy,
        method: 'GET',
        headers: {
          Accept: '*/*',
          Referer: BASE + '/',
          Range: 'bytes=0-0',
        },
        timeout: 20000,
        followRedirects: true,
        responseType: 'text',
      });
      if (res2 && res2.url) {
        const u = safeHttps(res2.url, BASE);
        if (u && /video\.twimg\.com|\.mp4/i.test(u)) return u;
      }
      if (res2 && (res2.status === 200 || res2.status === 206)) return proxy;
    } catch (_) { /* fall through */ }

    return proxy;
  }

  Park.register({
    key: 'twiclip',
    name: 'TwiClip',
    version: '1.0.1',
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
    // Session media: authorize exact URL from videos() and public HTTPS redirects.
    media: {
      mode: 'native',
      scope: 'session',
      origin: BASE,
      // Twitter CDN hosts after 302 from /media/video/{id}
      domains: ['video.twimg.com', 'twimg.com'],
    },
    imageNetwork: {
      mode: 'native',
      origin: BASE,
      domains: ['twiclip.app', 'pbs.twimg.com', 'twimg.com'],
    },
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

      const playUrl = await resolvePlayUrl(this, vid);
      if (!playUrl) throw Park.error('NOT_FOUND', '无法解析播放地址');

      // Prefer empty / twitter-compatible referrer for CDN; proxy host likes twiclip referer.
      const headers = /video\.twimg\.com/i.test(playUrl)
        ? {}
        : { Referer: BASE + '/' };

      return [{
        url: playUrl,
        quality: 0,
        format: 'mp4',
        label: '原画',
        preferred: true,
        headers,
      }];
    },
  });
})();
