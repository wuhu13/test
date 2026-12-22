/* Whos.tv third-party HentaiPark source. External-page mode: no media scraping. */
Park.register({
  key: 'whostv', name: 'Whos.tv', version: '0.1.0', minAppVersion: '0.9.2',
  type: 'video', category: 'jav', color: '#6D5CE7',
  description: 'Whos.tv 视频资料检索与作品索引；详情在原站打开。',
  homepage: 'https://whos.tv/', domains: ['whos.tv'], language: 'zh',
  network: { mode: 'browser', origin: 'https://whos.tv', vpnHint: true },
  imageHeaders: { Referer: 'https://whos.tv/' },
  defaultFeed: 'archive',
  feeds: [
    { key: 'archive', label: '视频资料库' },
    { key: 'actresses', label: '女优资料库' },
    { key: 'plaza', label: '专题广场' }
  ],
  searchHint: '搜索番号、作品名或女优名称',
  BASE: 'https://whos.tv',
  cleanText(node) { return Park.html.text(node).replace(/\s+/g, ' ').trim(); },
  safeUrl(value, base) {
    try { const u = new URL(value, base); return u.protocol === 'https:' && u.hostname === 'whos.tv' ? u.href : ''; }
    catch (_) { return ''; }
  },
  getId(url) {
    try { const u = new URL(url); return u.pathname.replace(/\/$/, '') || '/'; } catch (_) { return ''; }
  },
  cardFromAnchor(a) {
    const url = this.safeUrl(a.getAttribute('href'), this.BASE);
    if (!url) return null;
    const path = new URL(url).pathname;
    if (!/(?:video|archive|works?|actress|actor|plaza|topic)/i.test(path)) return null;
    const title = this.cleanText(a) || this.cleanText(a.querySelector('[title]')) || a.getAttribute('title') || '';
    if (!title || title.length < 2 || title.length > 300) return null;
    const img = a.querySelector('img');
    let cover = img && (img.getAttribute('data-src') || img.getAttribute('data-original') || img.getAttribute('src')) || '';
    if (cover) { try { cover = new URL(cover, url).href; if (!/^https:/.test(cover)) cover = ''; } catch (_) { cover = ''; } }
    return { id: path, title, cover, url, mediaKind: 'video', authors: [], tags: [] };
  },
  async getPage(url) {
    const r = await this.http.get(url);
    if (!r.ok) throw Park.error('HTTP', 'Whos.tv HTTP {value0}', { params: { value0: r.status }, status: r.status });
    if (r.body.length > 5 * 1024 * 1024) throw Park.error('PARSE', '页面过大');
    return Park.html.parse(r.body);
  },
  parseItems(doc) {
    const out = [], seen = new Set();
    for (const a of doc.querySelectorAll('a[href]')) {
      const item = this.cardFromAnchor(a);
      if (!item || seen.has(item.id)) continue;
      seen.add(item.id); out.push(item);
      if (out.length >= 60) break;
    }
    return out;
  },
  async feed(key, { page = 1 } = {}) {
    let url;
    if (key === 'actresses') url = this.BASE + '/en/actresses' + (page > 1 ? '?page=' + page : '');
    else if (key === 'plaza') url = this.BASE + '/en/plaza' + (page > 1 ? '?page=' + page : '');
    else url = this.BASE + '/en/video' + (page > 1 ? '?page=' + page : '');
    const doc = await this.getPage(url);
    const items = this.parseItems(doc);
    if (!items.length) throw Park.error('PARSE', '未能识别 Whos.tv 列表；请检查原站页面结构是否变化');
    return { items, page, hasNext: !!doc.querySelector('a[rel="next"], .pagination a.next, a.next') };
  },
  async search({ keyword, page = 1 }) {
    const q = String(keyword || '').trim();
    if (!q) return { items: [], page, hasNext: false };
    const url = this.BASE + '/en/search?keyword=' + encodeURIComponent(q) + (page > 1 ? '&page=' + page : '');
    const doc = await this.getPage(url);
    const items = this.parseItems(doc);
    if (!items.length) throw Park.error('PARSE', '未能识别搜索结果；可在原站使用搜索功能');
    return { items, page, hasNext: !!doc.querySelector('a[rel="next"], .pagination a.next, a.next') };
  },
  async detail(id) {
    const path = String(id || '');
    if (!path.startsWith('/')) throw Park.error('NOT_FOUND', '作品编号无效');
    const url = this.safeUrl(path, this.BASE);
    if (!url) throw Park.error('NOT_FOUND', '作品地址无效');
    const doc = await this.getPage(url);
    const title = this.cleanText(doc.querySelector('h1')) || this.cleanText(doc.querySelector('title')) || 'Whos.tv 作品';
    const image = doc.querySelector('meta[property="og:image"]')?.getAttribute('content') || doc.querySelector('img')?.getAttribute('src') || '';
    const cover = image ? (this.safeUrl(image, url) || '') : '';
    const desc = doc.querySelector('meta[name="description"]')?.getAttribute('content') || '';
    const authors = [...doc.querySelectorAll('a[href*="actress"], a[href*="actor"]')].map(a => this.cleanText(a)).filter(Boolean).slice(0, 12);
    return { id: path, title, cover, url, description: desc, authors, chapters: null, mediaKind: 'video' };
  }
});
