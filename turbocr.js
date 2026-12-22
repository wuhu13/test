(function () {
  'use strict';
  const BASE = 'https://turbo.cr';
  const ID = '[A-Za-z0-9_-]{6,80}';
  const ALBUM_RE = new RegExp('(?:^|/)a/(' + ID + ')(?:[/?#]|$)', 'i');
  const VIDEO_PATH_RE = new RegExp('(?:^|/)(?:v|d|video|embed)/(' + ID + ')(?:[/?#]|$)', 'i');

  function safeHttps(value, base) {
    if (!value) return '';
    try {
      const u = new URL(String(value).trim(), base || BASE);
      if (u.protocol !== 'https:' || u.username || u.password || u.port) return '';
      const h = u.hostname.toLowerCase();
      if (h === 'localhost' || h.endsWith('.local') || /^\d+(?:\.\d+){3}$/.test(h) || h.includes(':')) return '';
      return u.href;
    } catch (_) { return ''; }
  }
  function nodeText(n) { return n ? Park.html.text(n).replace(/\s+/g, ' ').trim() : ''; }
  function attr(n, names) {
    if (!n || !n.getAttribute) return '';
    for (const k of names) { const v = n.getAttribute(k); if (v && v.trim()) return v.trim(); }
    return '';
  }
  function meta(doc, selector) {
    const n = doc.querySelector(selector);
    return n ? (n.getAttribute('content') || '').trim() : '';
  }
  function albumId(value) { const m = String(value || '').match(ALBUM_RE); return m ? m[1] : ''; }
  function videoId(value) {
    const s = String(value || '');
    const m = s.match(VIDEO_PATH_RE);
    if (m) return m[1];
    const q = s.match(/[?&](?:v|id|video)=([A-Za-z0-9_-]{6,80})(?:&|$)/i);
    return q ? q[1] : '';
  }
  // Normalize IDs that arrive from linkPatterns (e.g. "a/PhnoFvQG4TR"), resolveLink ("a:…"),
  // bare paste, or chapter episode ids. Returns { kind: 'album'|'video', id } or null.
  function normalizeWorkId(value) {
    const s = String(value || '').trim();
    if (!s) return null;
    // Explicit prefixes used by this plugin and by linkPatterns capture groups
    let m = s.match(/^(?:a[:\/])([A-Za-z0-9_-]{6,80})$/i);
    if (m) return { kind: 'album', id: m[1] };
    m = s.match(/^(?:v[:\/]|d[:\/]|video[:\/]|embed[:\/])([A-Za-z0-9_-]{6,80})$/i);
    if (m) return { kind: 'video', id: m[1] };
    // Full URL or path containing /a/ or /v|/d|/embed/
    const a = albumId(s);
    if (a) return { kind: 'album', id: a };
    const v = videoId(s);
    if (v) return { kind: 'video', id: v };
    // Bare token — treat as album (manual entry / search)
    if (/^[A-Za-z0-9_-]{6,80}$/.test(s)) return { kind: 'album', id: s };
    return null;
  }
  function imageUrl(root, pageUrl) {
    if (!root) return '';
    const img = root.matches && root.matches('img') ? root : root.querySelector('img');
    if (img) {
      const raw = attr(img, ['data-src', 'data-lazy-src', 'data-original', 'data-url', 'src']) ||
        (attr(img, ['srcset', 'data-srcset']).split(',')[0] || '').trim().split(/\s+/)[0];
      const u = safeHttps(raw, pageUrl);
      if (u) return u;
    }
    const media = root.querySelector('video[poster], [style*="background-image"]');
    if (media) {
      const raw = attr(media, ['poster']) || (attr(media, ['style']).match(/url\(['"]?([^'")]+)['"]?\)/i) || [])[1];
      return safeHttps(raw, pageUrl);
    }
    return '';
  }
  function cardRoot(a) {
    let n = a;
    for (let i = 0; i < 7 && n && n.parentElement; i++) {
      const p = n.parentElement;
      if (p.querySelector('img,video[poster]') && p.querySelectorAll('a[href*="/a/"],a[href*="/d/"],a[href*="/v/"]').length <= 2) n = p;
      else break;
    }
    return n;
  }
  function albumItem(a, pageUrl) {
    const href = safeHttps(attr(a, ['href']), pageUrl);
    const aid = albumId(href);
    if (!aid) return null;
    const root = cardRoot(a);
    const title = nodeText(root.querySelector('h1,h2,h3,h4,.title,[class*="title"]')) || nodeText(a) || `专辑 ${aid}`;
    return { id: `a:${aid}`, title, cover: imageUrl(root, pageUrl), url: `${BASE}/a/${aid}` };
  }
  function parseFilesFromScripts(doc) {
    // Album pages embed the full file list as: const FILES = [ { id, name, size, views, thumb, dur }, ... ]
    // Client JS renders the grid from this array, so static HTML has no <a href="/d/..."> anchors.
    const out = [];
    for (const sc of doc.querySelectorAll('script:not([src])')) {
      const text = sc.textContent || '';
      const marker = text.indexOf('const FILES');
      if (marker < 0 && text.indexOf('FILES =') < 0) continue;
      const start = text.indexOf('[', marker >= 0 ? marker : text.indexOf('FILES'));
      if (start < 0) continue;
      let depth = 0, end = -1;
      for (let i = start; i < text.length; i++) {
        const ch = text[i];
        if (ch === '[') depth++;
        else if (ch === ']') {
          depth--;
          if (depth === 0) { end = i; break; }
        }
      }
      if (end < 0) continue;
      const jsonText = text.slice(start, end + 1)
        .replace(/([{,]\s*)(\w+)\s*:/g, '$1"$2":')  // unquoted keys -> quoted
        .replace(/,\s*([}\]])/g, '$1');             // trailing commas
      try {
        const arr = JSON.parse(jsonText);
        if (Array.isArray(arr) && arr.length) {
          for (const f of arr) {
            if (f && f.id) out.push(f);
          }
          if (out.length) return out;
        }
      } catch (_) { /* fall through to DOM scrape */ }
    }
    return out;
  }

  function videoItems(doc, pageUrl) {
    const out = [], seen = new Set();

    // Prefer embedded FILES array (complete album list, works without JS rendering).
    const files = parseFilesFromScripts(doc);
    if (files.length) {
      for (const f of files) {
        const vid = String(f.id || '').trim();
        if (!vid || seen.has(vid) || !/^[A-Za-z0-9_-]{6,80}$/.test(vid)) continue;
        seen.add(vid);
        const name = String(f.name || '').trim();
        const title = name || `视频 ${vid}`;
        const cover = safeHttps(f.thumb, pageUrl) || '';
        // Bare token for chapters/episodeId; use asWorkItem() when exposing related cards.
        out.push({ id: vid, title, cover, url: `${BASE}/v/${vid}`, duration: f.dur || 0, size: f.size || 0, views: f.views || 0 });
      }
      return out;
    }

    // Fallback: DOM anchors / data attributes (related lists, older page versions).
    const candidates = [...doc.querySelectorAll('a[href*="/d/"],a[href*="/v/"],a[href*="/video/"],a[href*="/embed/"],[data-video-id],[data-id]')];
    for (const el of candidates) {
      const raw = attr(el, ['data-video-id', 'data-id']) || attr(el, ['href']);
      const vid = videoId(raw);
      if (!vid || seen.has(vid)) continue;
      const root = cardRoot(el);
      const title = nodeText(root.querySelector('h1,h2,h3,h4,.title,[class*="title"],.filename')) ||
        attr(el, ['title', 'aria-label']) || nodeText(el) || `视频 ${vid}`;
      const cover = imageUrl(root, pageUrl);
      seen.add(vid);
      out.push({ id: vid, title, cover, url: `${BASE}/v/${vid}` });
    }
    return out;
  }
  // Related / list cards must use work ids the app can open via detail() — bare tokens
  // are treated as albums and yield NOT_FOUND. Prefix with v:.
  function asVideoWork(item) {
    if (!item) return null;
    const bare = String(item.id || '').replace(/^v:/, '');
    if (!/^[A-Za-z0-9_-]{6,80}$/.test(bare)) return null;
    return {
      id: `v:${bare}`,
      title: item.title || `视频 ${bare}`,
      cover: item.cover || '',
      url: item.url || `${BASE}/v/${bare}`,
    };
  }
  function relatedVideoItems(doc, pageUrl, currentId) {
    const bareCurrent = String(currentId || '').replace(/^v:/, '');
    const out = [], seen = new Set([bareCurrent]);
    for (const a of doc.querySelectorAll('a.related[href*="/v/"], a[href*="/v/"][class*="related"], a[href*="/v/"]')) {
      const href = safeHttps(attr(a, ['href']), pageUrl);
      const vid = videoId(href);
      if (!vid || seen.has(vid)) continue;
      const titleNode = a.querySelector('.truncate, [class*="truncate"], [class*="title"]');
      const title = nodeText(titleNode) || nodeText(a) || `视频 ${vid}`;
      const cover = imageUrl(a, pageUrl);
      seen.add(vid);
      out.push({ id: vid, title, cover, url: `${BASE}/v/${vid}` });
    }
    return out;
  }

  async function getDoc(ctx, url) {
    const html = await ctx.http.text(url, { timeout: 25000, headers: { Accept: 'text/html,application/xhtml+xml' } });
    return Park.html.parse(html);
  }
  function page(items, p, doc) {
    const hasNext = !!(doc && doc.querySelector('a[rel="next"], .pagination a.next, a.next, button[aria-label*="Next"]')) || items.length >= 12;
    return { items, page: p, hasNext };
  }

  Park.register({
    key: 'turbocr', name: 'Turbo.cr', version: '1.4.6', minAppVersion: '0.18.0',
    type: 'video', category: 'adult', color: '#2878d0',
    description: 'Turbo.cr 专辑与 /v/ 视频页面；从视频页实际提取 MP4 直链并交给原生播放器。',
    homepage: BASE + '/', domains: ['turbo.cr'],
    linkPatterns: ['turbo\\.cr/((?:a|v|d|video|embed)/[A-Za-z0-9_-]+)'],
    idPattern: '^(?:(?:a|v):|(?:a|v)/)?[A-Za-z0-9_-]{6,80}$',
    imageHeaders: { Referer: BASE + '/' },
    network: { mode: 'browser', origin: BASE, vpnHint: true },
    media: { mode: 'native', scope: 'session', origin: BASE },
    imageNetwork: { mode: 'native', origin: BASE, domains: ['static.scdn.st', 'scdn.st'] },
    defaultFeed: 'recent', feeds: [{ key: 'recent', label: '最新专辑' }, { key: 'popular', label: '热门专辑' }],
    searchHint: '搜索专辑名称，或粘贴 turbo.cr/a/...、turbo.cr/v/... 视频链接。',

    resolveLink(input) {
      const n = normalizeWorkId(input);
      if (!n) return null;
      return n.kind === 'video' ? `v:${n.id}` : `a:${n.id}`;
    },

    async feed(key, { page: pageNo = 1 } = {}) {
      const p = Math.max(1, Number(pageNo) || 1);
      const url = `${BASE}/library?page=${p}${key === 'popular' ? '&sort=popular' : '&sort=recent'}`;
      const doc = await getDoc(this, url);
      const items = [], seen = new Set();
      for (const a of doc.querySelectorAll('a[href*="/a/"]')) {
        const item = albumItem(a, url);
        if (item && !seen.has(item.id)) { seen.add(item.id); items.push(item); }
      }
      return page(items, p, doc);
    },

    async search({ keyword, page: pageNo = 1 } = {}) {
      const q = String(keyword || '').trim();
      if (!q) return { items: [], page: 1, hasNext: false };
      const p = Math.max(1, Number(pageNo) || 1);
      const url = `${BASE}/library?q=${encodeURIComponent(q)}&page=${p}`;
      const doc = await getDoc(this, url);
      const items = [], seen = new Set();
      for (const a of doc.querySelectorAll('a[href*="/a/"]')) {
        const item = albumItem(a, url);
        if (item && !seen.has(item.id)) { seen.add(item.id); items.push(item); }
      }
      return page(items, p, doc);
    },

    async detail(id) {
      // linkPatterns capture group is like "a/PhnoFvQG4TR" (slash), resolveLink returns "a:…".
      // Always normalize before branching — otherwise album ids with "a/" fail the bare-id regex
      // and surface as NOT_FOUND ("内容不存在或已被删除").
      const work = normalizeWorkId(id);
      if (!work) throw Park.error('NOT_FOUND', '无效的 Turbo.cr 编号');

      if (work.kind === 'video') {
        const vid = work.id;
        const url = `${BASE}/v/${vid}`;
        const doc = await getDoc(this, url);
        const title = nodeText(doc.querySelector('h1')) || meta(doc, 'meta[property="og:title"]') || nodeText(doc.querySelector('title')) || `Turbo.cr 视频 ${vid}`;
        const posterNode = doc.querySelector('video[poster], .video-player video[poster], img[class*="poster"]');
        const cover = safeHttps(meta(doc, 'meta[property="og:image"]') || meta(doc, 'meta[name="twitter:image"]') || attr(posterNode, ['poster','src']), url);
        const description = meta(doc, 'meta[name="description"]') || nodeText(doc.querySelector('.description,[class*="description"]'));
        const metaText = nodeText(doc.querySelector('.metarow'));
        const dims = metaText.match(/(\d{2,5})\s*[×x]\s*(\d{2,5})/i);
        const coverAspect = dims ? Number(dims[1]) / Number(dims[2]) : 16/9;
        // 合集必须放在 chapters：点某一集 → videos(workId, episodeId) 原地播放。
        // 放进 related[] 会跳进另一个详情页，而不是直接播。
        let chapterItems = [];
        const albumAnchor = doc.querySelector('a[href*="/a/"]');
        const parentAlbumId = albumAnchor ? albumId(attr(albumAnchor, ['href'])) : '';
        if (parentAlbumId) {
          try {
            const albumUrl = `${BASE}/a/${parentAlbumId}`;
            const albumDoc = await getDoc(this, albumUrl);
            const albumVideos = videoItems(albumDoc, albumUrl);
            if (albumVideos.length) {
              chapterItems = albumVideos.map(item => ({
                id: String(item.id).replace(/^v:/, ''),
                title: item.title || `视频 ${item.id}`,
              }));
            }
          } catch (_) { /* ignore */ }
        }
        if (!chapterItems.length) {
          const pageRelated = relatedVideoItems(doc, url, vid);
          chapterItems = [
            { id: vid, title },
            ...pageRelated.map(item => ({
              id: String(item.id).replace(/^v:/, ''),
              title: item.title || `视频 ${item.id}`,
            })),
          ];
        } else if (!chapterItems.some(c => c.id === vid)) {
          chapterItems = [{ id: vid, title }, ...chapterItems];
        }
        const seenCh = new Set();
        const chapters = [];
        for (const c of chapterItems) {
          if (!c.id || seenCh.has(c.id)) continue;
          seenCh.add(c.id);
          chapters.push(c);
        }
        const related = parentAlbumId
          ? [{ id: `a:${parentAlbumId}`, title: '所属专辑', url: `${BASE}/a/${parentAlbumId}` }]
          : [];
        return {
          id: `v:${vid}`, title, cover, coverAspect, url, description,
          chapters: chapters.length > 1 ? chapters : null,
          singleChapterId: chapters.length > 1 ? undefined : '_',
          related,
          albumId: parentAlbumId ? `a:${parentAlbumId}` : undefined,
        };
      }

      const aid = work.id;
      const url = `${BASE}/a/${aid}`;
      const doc = await getDoc(this, url);
      const title = nodeText(doc.querySelector('h1')) || meta(doc, 'meta[property="og:title"]') || nodeText(doc.querySelector('title')) || `Turbo.cr 专辑 ${aid}`;
      const description = meta(doc, 'meta[name="description"]') || nodeText(doc.querySelector('.description,[class*="description"]'));
      const vids = videoItems(doc, url);
      const cover = safeHttps(meta(doc, 'meta[property="og:image"]'), url) || (vids.find(x => x.cover) || {}).cover || '';
      if (!vids.length) {
        return {
          id: `a:${aid}`, title, cover, url, description,
          chapters: null, singleChapterId: '_', related: [],
        };
      }
      // 专辑合集只进 chapters，点集数直接 videos(a:aid, episodeId) 播放，不进 related。
      return {
        id: `a:${aid}`, title, cover, url, description,
        chapters: vids.map(v => ({
          id: String(v.id).replace(/^v:/, ''),
          title: v.title || `视频 ${v.id}`,
        })),
        singleChapterId: undefined,
        related: [],
      };
    },

    async videos(id, episodeId = '_') {
      // Prefer chapter episodeId (bare video token from detail chapters).
      let vid = '';
      if (episodeId && episodeId !== '_') {
        const ep = normalizeWorkId(episodeId);
        vid = ep && ep.kind === 'video' ? ep.id : String(episodeId).replace(/^[avd]:/, '').replace(/^(?:v|d|a)\//, '').trim();
      }
      if (!vid) {
        const work = normalizeWorkId(id);
        if (work && work.kind === 'video') {
          vid = work.id;
        } else if (work && work.kind === 'album') {
          // 未选分集时：拉专辑页，默认播第一集
          try {
            const albumUrl = `${BASE}/a/${work.id}`;
            const albumDoc = await getDoc(this, albumUrl);
            const list = videoItems(albumDoc, albumUrl);
            if (list.length) vid = String(list[0].id).replace(/^v:/, '');
          } catch (_) { /* fall through */ }
          if (!vid) throw Park.error('NOT_FOUND', '专辑中没有可播放的视频');
        } else {
          vid = String(id || '').replace(/^[avd]:/, '').replace(/^(?:v|d|a)\//, '').trim();
        }
      }
      if (!/^[A-Za-z0-9_-]{6,80}$/.test(vid)) throw Park.error('NOT_FOUND', '无效的 Turbo.cr 视频编号');

      const pageUrl = `${BASE}/v/${vid}`;
      const mediaHeaders = { Referer: BASE + '/' };

      // Primary path: /api/sign returns a time-limited CDN URL with token.
      // Plain #shareFile links (https://dlN.turbocdn.st/<id>.mp4) return HTTP 403
      // without the signed path+token; the in-page player always uses this API.
      try {
        const signUrl = `${BASE}/api/sign?v=${encodeURIComponent(vid)}`;
        const signBody = await this.http.text(signUrl, {
          timeout: 20000,
          headers: {
            Accept: 'application/json',
            Referer: pageUrl,
          },
        });
        let data = null;
        try { data = JSON.parse(signBody); } catch (_) { data = null; }
        if (data && data.success && data.url) {
          const mediaUrl = safeHttps(data.url, BASE);
          if (mediaUrl) {
            return [{
              url: mediaUrl,
              quality: 0,
              format: 'mp4',
              label: '原画',
              preferred: true,
              headers: mediaHeaders,
            }];
          }
        }
        // success:false often means the id was deleted or never existed
        if (data && data.success === false) {
          throw Park.error('NOT_FOUND', '视频不存在或已被删除');
        }
      } catch (e) {
        if (e && e.code === 'NOT_FOUND') throw e;
        // fall through to HTML scrape
      }

      // Fallback: scrape page for any remaining public mp4 (older layouts / mirrors)
      let doc;
      try { doc = await getDoc(this, pageUrl); }
      catch (_) { throw Park.error('NETWORK', '无法读取 Turbo.cr 视频页面或签名接口'); }

      const candidates = [];
      const directText = nodeText(doc.querySelector('#shareFile'));
      if (directText) candidates.push(directText);
      for (const n of doc.querySelectorAll('[data-c]')) {
        const value = attr(n, ['data-c']);
        if (value) candidates.push(value);
      }
      for (const a of doc.querySelectorAll('a[href]')) {
        const href = attr(a, ['href']);
        if (/^https:\/\/[^\s"'<>]+\.(?:mp4|m4v|mov)(?:[?#][^\s"'<>]*)?$/i.test(href)) candidates.push(href);
      }
      for (const n of doc.querySelectorAll('video[src], video source[src], source[src], a[download][href]')) {
        const href = attr(n, ['src', 'href']);
        if (/^https:\/\/[^\s"'<>]+\.(?:mp4|m4v|mov)(?:[?#][^\s"'<>]*)?$/i.test(href)) candidates.push(href);
      }
      for (const selector of ['meta[property="og:video"]', 'meta[property="og:video:url"]', 'meta[name="twitter:player:stream"]']) {
        const value = meta(doc, selector);
        if (value) candidates.push(value);
      }
      const seen = new Set();
      for (const candidate of candidates) {
        const mediaUrl = safeHttps(candidate, pageUrl);
        if (!mediaUrl || seen.has(mediaUrl)) continue;
        seen.add(mediaUrl);
        if (!/\.(?:mp4|m4v|mov)(?:[?#]|$)/i.test(mediaUrl)) continue;
        // Prefer tokenized CDN paths if any were scraped
        if (/[?&]token=/.test(mediaUrl) || /\/turbo\/data\//.test(mediaUrl)) {
          return [{ url: mediaUrl, quality: 0, format: 'mp4', label: '原画', preferred: true, headers: mediaHeaders }];
        }
      }
      // Last resort: return unsigned link (may 403 on some CDNs)
      for (const candidate of candidates) {
        const mediaUrl = safeHttps(candidate, pageUrl);
        if (!mediaUrl || !/\.(?:mp4|m4v|mov)(?:[?#]|$)/i.test(mediaUrl)) continue;
        return [{ url: mediaUrl, quality: 0, format: 'mp4', label: '原画', preferred: true, headers: mediaHeaders }];
      }
      throw Park.error('NOT_FOUND', '无法获取可播放地址（签名失败且页面无直链）');
    }
  });
})();
