/* AirAV adapter for HentaiPark SOURCE_API v2. External-page only; no fabricated media URLs. */
Park.register({
  key: 'airav', name: 'AirAV', version: '0.2.0', minAppVersion: '0.9.2',
  type: 'video', category: 'jav', color: '#E85D3F',
  description: 'AirAV 作品目录、热门列表与站内搜索；详情在原站打开。',
  homepage: 'https://airav.io/', domains: ['airav.io'], language: 'zh',
  network: { mode: 'native', vpnHint: true },
  imageHeaders: { Referer: 'https://airav.io/' },
  defaultFeed: 'latest',
  feeds: [
    { key: 'latest', label: '最新发行' },
    { key: 'popular', label: '今日人气' },
    { key: 'recent', label: '最近加入' },
    { key: 'vr', label: 'VR 专区' }
  ],
  searchHint: '输入番号、作品名称或女优名称',
  BASE: 'https://airav.io',

  text(node) { return node ? Park.html.text(node).replace(/\s+/g, ' ').trim() : ''; },
  url(value, base) {
    if (!value) return '';
    try {
      const u = new URL(value, base || this.BASE);
      return u.protocol === 'https:' && (u.hostname === 'airav.io' || u.hostname.endsWith('.airav.io')) ? u.href : '';
    } catch (_) { return ''; }
  },
  async page(url) {
    const html = await this.http.text(url);
    if (!html || html.length > 8 * 1024 * 1024) throw Park.error('PARSE', 'AirAV 页面为空或超过大小限制');
    const doc = Park.html.parse(html);
    const title = this.text(doc.querySelector('title'));
    if (/404|not found|找不到页面/i.test(title)) throw Park.error('NOT_FOUND', 'AirAV 页面不存在');
    return doc;
  },
  imageOf(card, pageUrl) {
    const img = card.querySelector('img');
    if (!img) return '';
    const raw = img.getAttribute('data-original') || img.getAttribute('data-src') || img.getAttribute('data-lazy-src') || img.getAttribute('data-echo') || img.getAttribute('src');
    if (!raw || /^(data:image\/|blob:)/i.test(raw)) return '';
    return this.url(raw, pageUrl);
  },
  isWorkPath(path, href) {
    if (/^\/(?:list|tag|factories|search|category|actress|actor|studio|page)(?:\/|$)/i.test(path)) return false;
    if (/^\/(?:video|videos|detail|play|watch|movie|v)(?:\/|$)/i.test(path)) return true;
    return /[?&](?:id|vid|video_id)=\d+/i.test(href) && !/^\/(?:tag|list)\b/i.test(path);
  },
  itemFromAnchor(a, pageUrl) {
    const href = a.getAttribute('href') || '';
    const full = this.url(href, pageUrl);
    if (!full) return null;
    const u = new URL(full);
    if (!this.isWorkPath(u.pathname, u.search)) return null;
    const card = a.closest('article, .item, .video, .movie, .list-item, .col, li, .card') || a;
    const titleNode = card.querySelector('h2,h3,h4,h5,.title,[title]');
    const title = this.text(titleNode) || a.getAttribute('title') || this.text(a);
    if (!title || title.length < 2 || title.length > 500) return null;
    const cover = this.imageOf(card, pageUrl);
    const code = (title.match(/\b(?:FC2[-_ ]?PPV[-_ ]?\d{3,}|[A-Z]{2,10}[-_ ]?\d{2,8}[A-Z]?)\b/i) || [])[0] || '';
    return { id: full, title, cover, url: full, workCode: code.toUpperCase().replace(/\s+/g, '-'), mediaKind: 'video', authors: [], tags: [] };
  },
  parseItems(doc, pageUrl) {
    const out = [], seen = new Set();
    for (const a of doc.querySelectorAll('a[href]')) {
      const item = this.itemFromAnchor(a, pageUrl);
      if (!item || seen.has(item.id)) continue;
      seen.add(item.id); out.push(item);
      if (out.length >= 60) break;
    }
    return out;
  },
  feedUrl(key, page) {
    const p = Math.max(1, Number(page) || 1);
    if (key === 'vr') return this.BASE + '/tag?id=81' + (p > 1 ? '&page=' + p : '');
    const sort = key === 'popular' ? 3 : key === 'recent' ? 1 : 2;
    return this.BASE + '/list?sort=' + sort + (p > 1 ? '&page=' + p : '');
  },
  async feed(key, { page = 1 } = {}) {
    const url = this.feedUrl(key, page);
    const doc = await this.page(url);
    const items = this.parseItems(doc, url);
    if (!items.length) throw Park.error('PARSE', 'AirAV 页面已打开，但未识别到作品链接；请提交页面源码以适配选择器');
    return { items, page, hasNext: !!doc.querySelector('a[rel="next"], .pagination a.next, a.next, a[href*="page="]') };
  },
  async search({ keyword, page = 1 } = {}) {
    const q = String(keyword || '').trim();
    if (!q) return { items: [], page, hasNext: false };
    const url = this.BASE + '/search?keyword=' + encodeURIComponent(q) + (page > 1 ? '&page=' + page : '');
    const doc = await this.page(url);
    const items = this.parseItems(doc, url);
    if (!items.length) throw Park.error('PARSE', 'AirAV 搜索页未识别到作品；请确认原站搜索入口');
    return { items, page, hasNext: !!doc.querySelector('a[rel="next"], .pagination a.next, a.next') };
  },
  async detail(id) {
    const url = this.url(String(id || ''), this.BASE);
    if (!url) throw Park.error('NOT_FOUND', 'AirAV 作品地址无效');
    const doc = await this.page(url);
    const title = this.text(doc.querySelector('h1')) || this.text(doc.querySelector('title')) || 'AirAV 作品';
    const og = doc.querySelector('meta[property="og:image"]');
    const cover = this.url(og && og.getAttribute('content'), url);
    const meta = doc.querySelector('meta[name="description"]');
    const authors = [...doc.querySelectorAll('a[href*="actress"],a[href*="actor"],a[href*="star"]')].map(a => this.text(a)).filter(Boolean).slice(0, 20);
    const code = (title.match(/\b(?:FC2[-_ ]?PPV[-_ ]?\d{3,}|[A-Z]{2,10}[-_ ]?\d{2,8}[A-Z]?)\b/i) || [])[0] || '';
    return { id: url, title, cover, url, description: meta ? meta.getAttribute('content') || '' : '', workCode: code.toUpperCase(), authors, mediaKind: 'video' };
  },
  webVideo(id) {
    const url = this.url(String(id || ''), this.BASE);
    if (!url) throw Park.error('NOT_FOUND', 'AirAV 播放页面地址无效');
    return { url, navigationDomains: ['airav.io'], frameDomains: [] };
  }
});
