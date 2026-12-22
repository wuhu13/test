/* AirAV for HentaiPark SOURCE_API v2. Native media is returned only when a real media URL is present in page/player markup. */
Park.register({
  key: 'airav', name: 'AirAV', version: '0.3.0', minAppVersion: '0.9.2',
  type: 'video', category: 'jav', color: '#E85D3F',
  description: 'AirAV 作品目录、详情、相关推荐与原生媒体解析。',
  homepage: 'https://airav.io/cn/list?sort=2', domains: ['airav.io'], language: 'zh',
  network: { mode: 'native', vpnHint: true },
  media: { mode: 'native', scope: 'session', origin: 'https://airav.io' },
  imageHeaders: { Referer: 'https://airav.io/' },
  linkPatterns: ['airav\\.io/cn/video\\?[^#]*hid=([A-Za-z0-9_-]+)'],
  idPattern: '^[A-Za-z0-9_-]{2,80}$', idExample: 'QC-BT-4751403',
  defaultFeed: 'latest',
  feeds: [
    { key: 'latest', label: '最新发行' },
    { key: 'recent', label: '最近加入' },
    { key: 'today', label: '今日浏览数' },
    { key: 'week', label: '本周浏览数' },
    { key: 'month', label: '本月浏览数' },
    { key: 'all', label: '总浏览数' }
  ],
  searchHint: '输入番号、作品名称或女优名称',
  BASE: 'https://airav.io',
  text(node) { return node ? Park.html.text(node).replace(/\s+/g, ' ').trim() : ''; },
  safeUrl(value, base) {
    if (!value) return '';
    try {
      const u = new URL(String(value).trim(), base || this.BASE);
      if (u.protocol !== 'https:' || u.hostname !== 'airav.io') return '';
      return u.href;
    } catch (_) { return ''; }
  },
  workId(value) {
    const s = String(value || '').trim();
    if (/^[A-Za-z0-9_-]{2,80}$/.test(s)) return s;
    try {
      const u = new URL(s, this.BASE);
      if (u.hostname !== 'airav.io' || !/^\/cn\/video\/?$/.test(u.pathname)) return '';
      return u.searchParams.get('hid') || '';
    } catch (_) { return ''; }
  },
  workUrl(id) { return this.BASE + '/cn/video?hid=' + encodeURIComponent(this.workId(id)); },
  async getPage(url) {
    const response = await this.http.get(url);
    if (!response.ok) {
      if (response.status === 404) throw Park.error('NOT_FOUND', 'AirAV 页面不存在');
      throw Park.error('HTTP', 'AirAV HTTP ' + response.status, {status: response.status});
    }
    if (!response.body || response.body.length > 8 * 1024 * 1024) throw Park.error('PARSE', 'AirAV 页面为空或过大');
    const doc = Park.html.parse(response.body);
    const title = this.text(doc.querySelector('title'));
    if (/404|not found|找不到页面/i.test(title)) throw Park.error('NOT_FOUND', 'AirAV 页面不存在');
    return {html: response.body, doc, url: response.url || url};
  },
  imageOf(card, pageUrl) {
    const img = card && card.querySelector('img');
    if (!img) return '';
    const raw = img.getAttribute('data-original') || img.getAttribute('data-src') || img.getAttribute('data-lazy-src') || img.getAttribute('data-echo') || img.getAttribute('src');
    if (!raw || /^(data:image|blob:)/i.test(raw)) return '';
    return this.safeUrl(raw, pageUrl);
  },
  parseWorkAnchor(a, pageUrl) {
    const href = a.getAttribute('href') || '';
    const full = this.safeUrl(href, pageUrl);
    if (!full) return null;
    const u = new URL(full);
    if (!/^\/cn\/video\/?$/.test(u.pathname) || !u.searchParams.get('hid')) return null;
    const id = u.searchParams.get('hid');
    if (!/^[A-Za-z0-9_-]{2,80}$/.test(id)) return null;
    const card = a.closest('article, .item, .video, .movie, .list-item, .col, li, .card, [class*="video"]') || a.parentElement || a;
    const titleNode = card.querySelector('h1,h2,h3,h4,h5,.title,[title]');
    const title = this.text(titleNode) || a.getAttribute('title') || this.text(a);
    if (!title || title.length < 2 || title.length > 500) return null;
    const code = (title.match(/\b(?:FC2[-_ ]?PPV[-_ ]?\d{3,}|[A-Z]{2,10}[-_ ]?\d{2,8}[A-Z]?)\b/i) || [])[0] || '';
    return {id, title, cover: this.imageOf(card, pageUrl), coverAspect: 16/9, url: this.workUrl(id), workCode: code.toUpperCase().replace(/\s+/g, '-'), mediaKind: 'video'};
  },
  parseWorkItems(doc, pageUrl, limit = 60) {
    const items = [], seen = new Set();
    for (const a of doc.querySelectorAll('a[href]')) {
      const item = this.parseWorkAnchor(a, pageUrl);
      if (!item || seen.has(item.id)) continue;
      seen.add(item.id); items.push(item);
      if (items.length >= limit) break;
    }
    return items;
  },
  feedUrl(key, page) {
    const sortMap = {latest: 2, recent: 1, today: 3, week: 4, month: 5, all: 6};
    const sort = sortMap[key] || 2;
    return this.BASE + '/cn/list?sort=' + sort + (page > 1 ? '&page=' + page : '');
  },
  async feed(key, {page = 1} = {}) {
    const p = Math.max(1, Math.floor(Number(page) || 1));
    const url = this.feedUrl(key, p), {doc} = await this.getPage(url);
    const items = this.parseWorkItems(doc, url);
    if (!items.length) throw Park.error('PARSE', 'AirAV 列表已打开，但没有识别到作品链接；请提供列表页 HTML');
    const hasNext = !!doc.querySelector('a[rel="next"], .pagination a.next, .pagination a[aria-label*="Next"], a[href*="page="]');
    return {items, page: p, hasNext};
  },
  async search({keyword, page = 1} = {}) {
    const q = String(keyword || '').trim();
    if (!q) return {items: [], page: 1, hasNext: false};
    const p = Math.max(1, Math.floor(Number(page) || 1));
    const url = this.BASE + '/cn/search?keyword=' + encodeURIComponent(q) + (p > 1 ? '&page=' + p : '');
    const {doc} = await this.getPage(url);
    const items = this.parseWorkItems(doc, url);
    if (!items.length) throw Park.error('PARSE', 'AirAV 搜索页没有识别到作品；请提供搜索结果页 HTML');
    return {items, page: p, hasNext: !!doc.querySelector('a[rel="next"], .pagination a.next, a[href*="page="]')};
  },
  identity(title) {
    const m = String(title || '').match(/\b(?:FC2[-_ ]?PPV[-_ ]?\d{3,}|[A-Z]{2,10}[-_ ]?\d{2,8}[A-Z]?)\b/i);
    return m ? m[0].toUpperCase().replace(/\s+/g, '-').replace(/_/g, '-') : '';
  },
  relatedFrom(doc, pageUrl, currentId) {
    const items = [], seen = new Set();
    let inRelated = false;
    for (const node of doc.querySelectorAll('h1,h2,h3,h4,h5,a[href]')) {
      if (/相关推荐|相關推薦|related/i.test(this.text(node)) && /^H[1-5]$/.test(node.tagName)) { inRelated = true; continue; }
      if (inRelated && /^H[1-5]$/.test(node.tagName) && this.text(node)) break;
      if (inRelated && node.tagName === 'A') {
        const item = this.parseWorkAnchor(node, pageUrl);
        if (item && item.id !== currentId && !seen.has(item.id)) { seen.add(item.id); items.push(item); }
      }
    }
    // Some themes place the recommendation cards in a following section without a heading wrapper.
    if (!items.length) {
      const heading = [...doc.querySelectorAll('h1,h2,h3,h4,h5')].find(h => /相关推荐|相關推薦|related/i.test(this.text(h)));
      let root = heading && heading.parentElement;
      for (let depth = 0; root && depth < 3; depth++, root = root.parentElement) {
        for (const a of root.querySelectorAll('a[href]')) {
          const item = this.parseWorkAnchor(a, pageUrl);
          if (item && item.id !== currentId && !seen.has(item.id)) { seen.add(item.id); items.push(item); }
        }
        if (items.length) break;
      }
    }
    return items.slice(0, 30);
  },
  async detail(id) {
    const workId = this.workId(id);
    if (!workId) throw Park.error('NOT_FOUND', 'AirAV 作品编号无效');
    const url = this.workUrl(workId), {doc} = await this.getPage(url);
    const title = this.text(doc.querySelector('h1')) || this.text(doc.querySelector('title'));
    if (!title) throw Park.error('NOT_FOUND', 'AirAV 作品详情不存在');
    const og = doc.querySelector('meta[property="og:image"]');
    const cover = this.safeUrl(og && og.getAttribute('content'), url) || this.imageOf(doc, url);
    const descriptionNode = doc.querySelector('meta[name="description"]');
    const description = descriptionNode ? (descriptionNode.getAttribute('content') || '') : '';
    const authors = [], tags = [];
    for (const a of doc.querySelectorAll('a[href]')) {
      const label = this.text(a);
      if (!label) continue;
      const href = a.getAttribute('href') || '';
      if (/actress|actor|star|\u5973\u512a|\u5973\u4f18/i.test(href + ' ' + label) && !authors.includes(label)) authors.push(label);
      if (/tag|genre|maker|label/i.test(href) && !tags.some(x => x.name === label)) tags.push({name: label, keyword: label});
    }
    const related = this.relatedFrom(doc, url, workId);
    return {
      id: workId, title, cover, coverAspect: 16/9, url,
      workCode: this.identity(title) || workId, authors: authors.slice(0, 20),
      description, mediaKind: 'video',
      tags: tags.length ? [{namespace: 'tag', label: '标签', tags: tags.slice(0, 40)}] : [],
      related
    };
  },
  extractMediaCandidates(html, base) {
    const candidates = [];
    const add = (raw, hintedFormat) => {
      if (!raw) return;
      const decoded = String(raw).replace(/\\\\\//g, '/').replace(/&amp;/g, '&').replace(/\\u0026/g, '&').replace(/\\x26/g, '&');
      let u;
      try { u = new URL(decoded, base); } catch (_) { return; }
      if (u.protocol !== 'https:' || u.username || u.password || u.port) return;
      if (u.hostname !== 'airav.io') return; // only same-origin media is authorized until a real CDN host is verified
      if (!/\.(?:m3u8|mp4)(?:$|\?)/i.test(u.href)) return;
      const format = hintedFormat || (/\.m3u8(?:$|\?)/i.test(u.href) ? 'hls' : 'mp4');
      if (!candidates.some(x => x.url === u.href)) candidates.push({url: u.href, format});
    };
    const patterns = [
      /<(?:source|video)[^>]+(?:src|data-src)=["']([^"']+)["'][^>]*>/gi,
      /(?:file|src|source|url|hlsUrl|playUrl)\s*[:=]\s*["']([^"']+\.(?:m3u8|mp4)(?:\?[^"']*)?)["']/gi,
      /["'](https?:\/\/[^"']+\.(?:m3u8|mp4)(?:\?[^"']*)?)["']/gi
    ];
    for (const re of patterns) for (const m of html.matchAll(re)) add(m[1]);
    return candidates;
  },
  async videos(id, episodeId = '_') {
    const workId = this.workId(id);
    if (!workId) throw Park.error('NOT_FOUND', 'AirAV 作品编号无效');
    const url = this.workUrl(workId), {html, doc} = await this.getPage(url);
    let candidates = this.extractMediaCandidates(html, url);
    // Follow only same-origin player frames. Unknown third-party embeds are deliberately not guessed.
    const frames = [...doc.querySelectorAll('iframe[src]')].map(f => this.safeUrl(f.getAttribute('src'), url)).filter(Boolean);
    for (const frameUrl of frames.slice(0, 3)) {
      try {
        const frame = await this.getPage(frameUrl);
        candidates = candidates.concat(this.extractMediaCandidates(frame.html, frameUrl));
      } catch (_) { /* an inaccessible frame is not a valid media source */ }
    }
    const unique = [];
    for (const item of candidates) if (!unique.some(x => x.url === item.url)) unique.push(item);
    if (!unique.length) throw Park.error('UNSUPPORTED', '此 AirAV 页面未公开可验证的 MP4/HLS 直链；不会用网页地址冒充原生媒体。请提供播放器 iframe 的 HTML 或网络请求中的 m3u8/mp4 地址。');
    return unique.slice(0, 6).map((item, index) => ({url: item.url, format: item.format, quality: 1080, label: item.format === 'hls' ? 'HLS' : 'MP4', preferred: index === 0}));
  }
});
