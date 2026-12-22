(function () {
  'use strict';

  const BASE = 'https://turbo.cr';
  const ALBUM_RE = /(?:^|\/)a\/([A-Za-z0-9_-]{6,80})(?:[/?#]|$)/i;
  const VIDEO_RE = /(?:^|\/)\/(?:v|video|embed)\/([A-Za-z0-9_-]{6,80})(?:[/?#]|$)/i;

  function abs(value, base = BASE) {
    if (!value) return '';
    try {
      const u = new URL(value, base);
      if (u.protocol !== 'https:' || !/(^|\.)turbo\.cr$/i.test(u.hostname)) return '';
      return u.href;
    } catch (_) { return ''; }
  }
  function text(node) { return node ? Park.html.text(node).trim() : ''; }
  function attr(node, names) {
    for (const n of names) {
      const v = node && node.getAttribute && node.getAttribute(n);
      if (v) return v;
    }
    return '';
  }
  function imageOf(root, base) {
    const img = root && root.querySelector('img');
    if (!img) return '';
    return abs(attr(img, ['data-src', 'data-lazy-src', 'data-original', 'src']), base);
  }
  function albumIdFrom(value) {
    const m = String(value || '').match(ALBUM_RE);
    return m ? m[1] : '';
  }
  function videoIdFrom(value) {
    const s = String(value || '');
    const m = s.match(/(?:^|\/)(?:v|video|embed)\/([A-Za-z0-9_-]{6,80})(?:[/?#]|$)/i);
    if (m) return m[1];
    const q = s.match(/[?&](?:v|id)=([A-Za-z0-9_-]{6,80})/i);
    return q ? q[1] : '';
  }
  function albumCard(el, pageUrl) {
    const a = el.matches && el.matches('a[href]') ? el : el.querySelector('a[href]');
    const href = abs(a && a.getAttribute('href'), pageUrl);
    const id = albumIdFrom(href);
    if (!id) return null;
    const title = text(el.querySelector('h1,h2,h3,h4,.title,[class*=title]')) || text(a) || `Album ${id}`;
    return { id: `a:${id}`, title, cover: imageOf(el, pageUrl), url: href, subtitle: text(el.querySelector('.meta,.subtitle,[class*=meta]')) };
  }
  function videoCards(doc, pageUrl) {
    const out = [];
    const seen = new Set();
    for (const a of doc.querySelectorAll('a[href]')) {
      const href = abs(a.getAttribute('href'), pageUrl);
      const id = videoIdFrom(href);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const root = a.closest('article,li,.video,.video-card,[class*=video]') || a;
      const title = text(root.querySelector('h1,h2,h3,h4,.title,[class*=name]')) || text(a) || id;
      out.push({ id, title, cover: imageOf(root, pageUrl), url: href || `${BASE}/embed/${id}` });
    }
    return out;
  }
  async function getDoc(ctx, url) {
    const html = await ctx.http.text(url, { timeout: 20000 });
    return Park.html.parse(html);
  }
  function pageResult(items, page, totalPages) {
    const total = Number.isFinite(totalPages) && totalPages > 0 ? totalPages : 0;
    return { items, page, totalPages: total || undefined, hasNext: total ? page < total : items.length >= 15 };
  }

  Park.register({
    key: 'turbocr',
    name: 'Turbo.cr',
    version: '1.0.0',
    minAppVersion: '0.18.0',
    type: 'video',
    category: 'adult',
    color: '#2878d0',
    description: 'Turbo.cr 视频托管：公开专辑浏览、专辑搜索、视频详情及原生 MP4 播放。',
    homepage: BASE,
    domains: ['turbo.cr'],
    linkPatterns: ['turbo\\.cr/a/([A-Za-z0-9_-]+)', 'turbo\\.cr/(?:v|video|embed)/([A-Za-z0-9_-]+)'],
    idPattern: '^(?:(?:a|v):)?[A-Za-z0-9_-]{6,80}$',
    imageHeaders: { Referer: BASE + '/' },
    network: { mode: 'native' },
    media: { mode: 'native', origin: BASE },
    defaultFeed: 'recent',
    feeds: [
      { key: 'recent', label: '最新专辑' },
      { key: 'popular', label: '热门专辑' }
    ],
    searchHint: '搜索公开专辑名称；也可粘贴 turbo.cr/a/... 专辑链接或视频 ID。',

    resolveLink(input) {
      const s = String(input || '').trim();
      const aid = albumIdFrom(s);
      if (aid) return `a:${aid}`;
      const vid = videoIdFrom(s);
      if (vid) return `v:${vid}`;
      if (/^[A-Za-z0-9_-]{6,80}$/.test(s)) return s;
      return null;
    },

    async feed(key, { page = 1 } = {}) {
      const p = Math.max(1, Number(page) || 1);
      const url = `${BASE}/library?page=${p}${key === 'popular' ? '&view=popular' : ''}`;
      const doc = await getDoc(this, url);
      const items = [];
      const seen = new Set();
      for (const a of doc.querySelectorAll('a[href*="/a/"]')) {
        const card = albumCard(a, url);
        if (!card || seen.has(card.id)) continue;
        seen.add(card.id);
        items.push({ id: card.id, title: card.title, cover: card.cover, url: card.url, subtitle: card.subtitle });
      }
      const bodyText = text(doc.body);
      const totalMatch = bodyText.match(/Page\s+\d+\s+of\s+(\d+)/i);
      const totalPages = totalMatch ? Number(totalMatch[1]) : 0;
      return pageResult(items, p, totalPages);
    },

    async search({ keyword, page = 1 } = {}) {
      const q = String(keyword || '').trim();
      if (!q) return { items: [], page: 1, hasNext: false };
      const p = Math.max(1, Number(page) || 1);
      const url = `${BASE}/library?q=${encodeURIComponent(q)}&page=${p}`;
      const doc = await getDoc(this, url);
      const items = [];
      const seen = new Set();
      for (const a of doc.querySelectorAll('a[href*="/a/"]')) {
        const card = albumCard(a, url);
        if (!card || seen.has(card.id)) continue;
        seen.add(card.id);
        items.push({ id: card.id, title: card.title, cover: card.cover, url: card.url, subtitle: card.subtitle });
      }
      return pageResult(items, p, 0);
    },

    async detail(id) {
      const inputId = String(id || '');
      const isVideo = inputId.startsWith('v:');
      const raw = inputId.replace(/^(?:a|v):/, '');
      if (isVideo) {
        const videoId = videoIdFrom(raw) || raw;
        return {
          id: videoId, title: videoId, cover: '', url: `${BASE}/embed/${videoId}`,
          description: 'Turbo.cr 视频', chapters: null, singleChapterId: '_'
        };
      }
      const albumId = raw;
      const url = `${BASE}/a/${albumId}`;
      const doc = await getDoc(this, url);
      const title = text(doc.querySelector('h1')) || text(doc.querySelector('h2')) || `Turbo.cr 专辑 ${albumId}`;
      const desc = text(doc.querySelector('meta[name="description"]')) || text(doc.querySelector('.description,[class*=description]'));
      const videos = videoCards(doc, url);
      const chapters = videos.map(v => ({ id: v.id, title: v.title }));
      const firstCover = videos.find(v => v.cover && v.cover.startsWith('https://'));
      return {
        id: `a:${albumId}`, title, cover: firstCover ? firstCover.cover : '', url,
        description: desc || text(doc.querySelector('main')),
        chapters: chapters.length ? chapters : null,
        singleChapterId: chapters.length ? undefined : '_',
        related: []
      };
    },

    async videos(id, episodeId = '_') {
      const rawId = String(id || '').replace(/^a:/, '');
      const videoId = episodeId && episodeId !== '_' ? String(episodeId) : (videoIdFrom(rawId) || rawId);
      if (!/^[A-Za-z0-9_-]{6,80}$/.test(videoId)) throw Park.error('NOT_FOUND', '无效的 Turbo.cr 视频编号');
      const referer = `${BASE}/embed/${videoId}`;
      const data = await this.http.json(`${BASE}/api/sign?v=${encodeURIComponent(videoId)}`, {
        timeout: 15000,
        headers: { Accept: 'application/json', Referer: referer, Origin: BASE }
      });
      const mediaUrl = abs(data && data.url, BASE);
      if (!mediaUrl) throw Park.error('NO_VIDEO', 'Turbo.cr 未返回有效的视频直链');
      return [{
        quality: 0,
        label: '原画',
        url: mediaUrl,
        preferred: true,
        headers: { Referer: referer }
      }];
    },

    async webVideo(id, episodeId = '_') {
      const raw = String(id || '').replace(/^a:/, '');
      const vid = episodeId && episodeId !== '_' ? String(episodeId) : (videoIdFrom(raw) || raw);
      if (!/^[A-Za-z0-9_-]{6,80}$/.test(vid)) throw Park.error('NOT_FOUND', '无效的 Turbo.cr 视频编号');
      return { url: `${BASE}/embed/${vid}`, navigationDomains: ['turbo.cr'], frameDomains: ['turbo.cr'] };
    }
  });
})();
