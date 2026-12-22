/* Whos.tv adapter for HentaiPark SOURCE_API v2. External-page only. */
Park.register({
  key: 'whostv', name: 'Whos.tv', version: '0.2.0', minAppVersion: '0.9.2',
  type: 'video', category: 'jav', color: '#6D5CE7',
  description: 'Whos.tv 视频资料索引与专题入口；作品详情在原站打开。',
  homepage: 'https://whos.tv/en/plaza/323', domains: ['whos.tv'], language: 'zh',
  network: { mode: 'native', vpnHint: true },
  imageHeaders: { Referer: 'https://whos.tv/' },
  defaultFeed: 'videos',
  feeds: [
    { key: 'videos', label: '视频资料库' },
    { key: 'plaza', label: '专题广场' },
    { key: 'actresses', label: '女优资料库' }
  ],
  searchHint: '输入番号、作品名称或女优名称',
  BASE: 'https://whos.tv',
  text(node) { return node ? Park.html.text(node).replace(/\s+/g, ' ').trim() : ''; },
  url(value, base) {
    if (!value) return '';
    try { const u = new URL(value, base || this.BASE); return u.protocol === 'https:' && u.hostname === 'whos.tv' ? u.href : ''; }
    catch (_) { return ''; }
  },
  async page(url) {
    const html = await this.http.text(url);
    if (!html || html.length > 8 * 1024 * 1024) throw Park.error('PARSE', 'Whos.tv 页面为空或超过大小限制');
    return Park.html.parse(html);
  },
  imageOf(card, pageUrl) {
    const img = card.querySelector('img');
    if (!img) return '';
    const raw = img.getAttribute('data-original') || img.getAttribute('data-src') || img.getAttribute('data-lazy-src') || img.getAttribute('src');
    if (!raw || /^(data:image\/|blob:)/i.test(raw)) return '';
    return this.url(raw, pageUrl);
  },
  itemFromAnchor(a, pageUrl, kind) {
    const full = this.url(a.getAttribute('href'), pageUrl);
    if (!full) return null;
    const u = new URL(full), path = u.pathname;
    const isVideo = /^\/en\/videos?\/[^/]+/i.test(path) || /^\/videos?\/[^/]+/i.test(path);
    const isPlaza = /^\/en\/plaza\/\d+/i.test(path);
    const isActor = /^\/en\/(?:actress|actor)s?\/[^/]+/i.test(path);
    if (kind === 'videos' && !isVideo) return null;
    if (kind === 'plaza' && !isPlaza) return null;
    if (kind === 'actresses' && !isActor) return null;
    if (!['videos','plaza','actresses'].includes(kind)) return null;
    const card = a.closest('article, li, .card, .video-card, .item, [class*="card"]') || a;
    const titleNode = card.querySelector('h2,h3,h4,h5,[title]');
    const title = this.text(titleNode) || a.getAttribute('title') || this.text(a);
    if (!title || title.length < 2 || title.length > 400) return null;
    const cover = this.imageOf(card, pageUrl);
    const code = (title.match(/\b(?:FC2[-_ ]?PPV[-_ ]?\d{3,}|[A-Z]{2,10}[-_ ]?\d{2,8}[A-Z]?)\b/i) || [])[0] || '';
    return { id: full, title, cover, url: full, workCode: code.toUpperCase(), mediaKind: 'video', authors: [], tags: [] };
  },
  parseItems(doc, pageUrl, kind) {
    const out = [], seen = new Set();
    for (const a of doc.querySelectorAll('a[href]')) {
      const item = this.itemFromAnchor(a, pageUrl, kind);
      if (!item || seen.has(item.id)) continue;
      seen.add(item.id); out.push(item);
      if (out.length >= 60) break;
    }
    return out;
  },
  feedUrl(key, page) {
    const p = Math.max(1, Number(page) || 1), suffix = p > 1 ? '?page=' + p : '';
    if (key === 'plaza') return this.BASE + '/en/plaza/323' + suffix;
    if (key === 'actresses') return this.BASE + '/en/actresses' + suffix;
    return this.BASE + '/en/videos' + suffix;
  },
  async feed(key, { page = 1 } = {}) {
    const kind = ['videos','plaza','actresses'].includes(key) ? key : 'videos';
    const url = this.feedUrl(kind, page), doc = await this.page(url);
    const items = this.parseItems(doc, url, kind);
    if (!items.length) throw Park.error('PARSE', 'Whos.tv 页面已打开，但未识别到对应内容；请提交页面源码以适配选择器');
    return { items, page, hasNext: !!doc.querySelector('a[rel="next"],a[href*="page="]') };
  },
  async search({ keyword, page = 1 } = {}) {
    const q = String(keyword || '').trim();
    if (!q) return { items: [], page, hasNext: false };
    const url = this.BASE + '/en/search?q=' + encodeURIComponent(q) + (page > 1 ? '&page=' + page : '');
    const doc = await this.page(url);
    const items = this.parseItems(doc, url, 'videos');
    if (!items.length) throw Park.error('PARSE', 'Whos.tv 搜索页未识别到视频作品；请使用原站搜索确认结果');
    return { items, page, hasNext: !!doc.querySelector('a[rel="next"],a[href*="page="]') };
  },
  async detail(id) {
    const url = this.url(String(id || ''), this.BASE);
    if (!url) throw Park.error('NOT_FOUND', 'Whos.tv 作品地址无效');
    const doc = await this.page(url);
    const title = this.text(doc.querySelector('h1')) || this.text(doc.querySelector('title')) || 'Whos.tv 作品';
    const og = doc.querySelector('meta[property="og:image"]');
    const cover = this.url(og && og.getAttribute('content'), url);
    const meta = doc.querySelector('meta[name="description"]');
    const authors = [...doc.querySelectorAll('a[href*="actress"],a[href*="actor"]')].map(a => this.text(a)).filter(Boolean).slice(0, 20);
    const code = (title.match(/\b(?:FC2[-_ ]?PPV[-_ ]?\d{3,}|[A-Z]{2,10}[-_ ]?\d{2,8}[A-Z]?)\b/i) || [])[0] || '';
    return { id: url, title, cover, url, description: meta ? meta.getAttribute('content') || '' : '', workCode: code.toUpperCase(), authors, mediaKind: 'video' };
  },
  webVideo(id) {
    const url = this.url(String(id || ''), this.BASE);
    if (!url) throw Park.error('NOT_FOUND', 'Whos.tv 播放页面地址无效');
    return { url, navigationDomains: ['whos.tv'], frameDomains: [] };
  }
});
