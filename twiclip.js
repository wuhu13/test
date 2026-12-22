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
      if (String(k).toLowerCase() === want) {
        const v = headers[k];
        return Array.isArray(v) ? String(v[0] || '') : String(v || '');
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
    const id = String(clip && clip.id || '').trim();
    if (!id) return null;
    const author = clip.author ? '@' + String(clip.author).replace(/^@/, '') : '';
    const caption = String(clip.caption || '').trim();
    const title = caption || author || ('TwiClip ' + id.slice(0, 12));
    const cover = safeHttps(BASE + '/media/cover/' + encodeURIComponent(id), BASE);
    const duration = Number(clip.duration_seconds) > 0 ? Math.round(Number(clip.duration_seconds)) : undefined;
    return {
      id: id,
      title: title,
      cover: cover,
      url: BASE + '/?clip=' + encodeURIComponent(id),
      duration: duration,
      subtitle: author || undefined,
    };
  }

  async function fetchClips(ctx, params) {
    const q = new URLSearchParams();
    Object.keys(params).forEach(function (k) {
      const v = params[k];
      if (v === undefined || v === null || v === '') return;
      q.set(k, String(v));
    });
    const url = BASE + '/api/clips?' + q.toString();
    let text;
    try {
      text = await ctx.http.text(url, {
        timeout: 30000,
        headers: {
          Accept: 'application/json',
          Referer: BASE + '/',
        },
      });
    } catch (e) {
      throw Park.error('NETWORK', '无法连接 TwiClip，请检查网络或代理');
    }
    let data;
    try { data = JSON.parse(text); } catch (_) {
      throw Park.error('PARSE', 'TwiClip 列表解析失败');
    }
    const items = Array.isArray(data.items) ? data.items : [];
    const total = Number(data.total);
    return { items: items, total: Number.isFinite(total) ? total : null };
  }

  async function resolvePlayUrl(ctx, vid) {
    const proxy = BASE + '/media/video/' + encodeURIComponent(vid);
    // Prefer Location without following (native only). Browser mode may ignore the flag.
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
      if (status === 200 || status === 206) return proxy;
    } catch (_) {}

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
        if (u && (/video\.twimg\.com/i.test(u) || /\.mp4(?:$|\?)/i.test(u))) return u;
      }
      if (res2 && (res2.status === 200 || res2.status === 206)) return proxy;
    } catch (_) {}

    return proxy;
  }

  Park.register({
    key: 'twiclip',
    name: 'TwiClip',
    version: '1.0.2',
    minAppVersion: '0.13.6',
    type: 'video',
    category: 'shortvideo',
    color: '#e11d48',
    description: 'TwiClip：X/Twitter 热门短视频榜单，竖屏连续播放',
    homepage: BASE + '/',
    domains: ['twiclip.app'],
    linkPatterns: [
      'twiclip\\.app/.*[?&]clip=([A-Za-z0-9._-]{6,120})',
      'twiclip\\.app/media/(?:video|cover)/([A-Za-z0-9._-]{6,120})',
    ],
    idPattern: '^[A-Za-z0-9._-]{6,120}$',
    imageHeaders: { Referer: BASE + '/' },
    // Align with official shortvideo sources (tikporn etc.)
    network: { mode: 'browser', origin: BASE, vpnHint: true },
    media: { mode: 'native', scope: 'session', origin: BASE },
    imageNetwork: { mode: 'browser', origin: BASE, domains: ['twiclip.app', 'pbs.twimg.com'] },
    defaultFeed: '30d',
    feeds: Object.keys(BOARDS).map(function (key) {
      return { key: key, label: BOARDS[key].label };
    }),
    searchHint: '搜索关键词或 @用户名',

    resolveLink: function (input) {
      return clipId(input) || null;
    },

    async feed(key, req) {
      req = req || {};
      const conf = BOARDS[key] || BOARDS['30d'];
      let offset = 0;
      if (req.cursor != null && req.cursor !== '') {
        const n = Number(req.cursor);
        if (Number.isFinite(n) && n >= 0) offset = Math.floor(n);
      } else {
        const p = Math.max(1, Number(req.page) || 1);
        offset = (p - 1) * PAGE;
      }
      const data = await fetchClips(this, {
        board: conf.board,
        sort: conf.sort,
        offset: offset,
        q: '',
        duration: '',
        likes: '0',
      });
      const items = [];
      const seen = {};
      for (let i = 0; i < data.items.length; i++) {
        const it = itemFromClip(data.items[i]);
        if (!it || seen[it.id]) continue;
        seen[it.id] = true;
        items.push(it);
      }
      if (!items.length && offset === 0) {
        throw Park.error('PARSE', 'TwiClip 榜单为空或解析失败');
      }
      const nextOffset = offset + data.items.length;
      const hasNext = data.total != null
        ? nextOffset < data.total && data.items.length > 0
        : data.items.length >= PAGE;
      return {
        items: items,
        page: Math.floor(offset / PAGE) + 1,
        hasNext: hasNext,
        cursor: hasNext ? String(nextOffset) : undefined,
      };
    },

    async search(req) {
      req = req || {};
      const q = String(req.keyword || '').trim();
      if (!q) return { items: [], page: 1, hasNext: false };
      const asId = clipId(q);
      if (asId && asId === q) {
        return {
          items: [{
            id: asId,
            title: asId,
            cover: safeHttps(BASE + '/media/cover/' + encodeURIComponent(asId), BASE),
            url: BASE + '/?clip=' + encodeURIComponent(asId),
          }],
          page: 1,
          hasNext: false,
        };
      }
      let offset = 0;
      if (req.cursor != null && req.cursor !== '') {
        const n = Number(req.cursor);
        if (Number.isFinite(n) && n >= 0) offset = Math.floor(n);
      } else {
        offset = (Math.max(1, Number(req.page) || 1) - 1) * PAGE;
      }
      const data = await fetchClips(this, {
        board: 'all',
        sort: 'rank',
        offset: offset,
        q: q,
        duration: '',
        likes: '0',
      });
      const items = [];
      const seen = {};
      for (let i = 0; i < data.items.length; i++) {
        const it = itemFromClip(data.items[i]);
        if (!it || seen[it.id]) continue;
        seen[it.id] = true;
        items.push(it);
      }
      const nextOffset = offset + data.items.length;
      const hasNext = data.total != null
        ? nextOffset < data.total && data.items.length > 0
        : data.items.length >= PAGE;
      return {
        items: items,
        page: Math.floor(offset / PAGE) + 1,
        hasNext: hasNext,
        cursor: hasNext ? String(nextOffset) : undefined,
      };
    },

    async detail(id) {
      const vid = clipId(id);
      if (!vid) throw Park.error('NOT_FOUND', '无效的 TwiClip 编号');
      return {
        id: vid,
        title: vid,
        cover: safeHttps(BASE + '/media/cover/' + encodeURIComponent(vid), BASE),
        url: BASE + '/?clip=' + encodeURIComponent(vid),
        singleChapterId: '_',
        chapters: null,
      };
    },

    async videos(id, episodeId) {
      const vid = clipId(episodeId && episodeId !== '_' ? episodeId : id);
      if (!vid) throw Park.error('NOT_FOUND', '无效的 TwiClip 编号');
      const proxy = BASE + '/media/video/' + encodeURIComponent(vid);
      const resolved = await resolvePlayUrl(this, vid);
      const out = [];
      const push = function (url, preferred) {
        if (!url || out.some(function (x) { return x.url === url; })) return;
        const isTwimg = /video\.twimg\.com/i.test(url);
        out.push({
          url: url,
          quality: 0,
          format: 'mp4',
          label: '原画',
          preferred: !!preferred,
          headers: isTwimg ? {} : { Referer: BASE + '/' },
        });
      };
      // Final CDN URL first when available, then proxy fallback
      if (resolved && resolved !== proxy) push(resolved, true);
      push(proxy, out.length === 0);
      if (!out.length) throw Park.error('UNSUPPORTED', '此影片暂无可用播放地址');
      return out;
    },
  });
})();
