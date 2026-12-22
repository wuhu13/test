/* AirAV third-party HentaiPark source. External-page mode: never invent stream URLs. */
Park.register({
  key: 'airav', name: 'AirAV', version: '0.1.0', minAppVersion: '0.9.2',
  type: 'video', category: 'jav', color: '#E85D3F',
  description: 'AirAV 视频列表、专题与搜索；详情在原站打开播放。',
  homepage: 'https://airav.io/cn', domains: ['airav.io'], language: 'zh',
  network: { mode: 'browser', origin: 'https://airav.io', vpnHint: true },
  imageHeaders: { Referer: 'https://airav.io/' },
  defaultFeed: 'latest',
  feeds: [
    { key: 'latest', label: '最新发行' },
    { key: 'popular', label: '大家都在看' },
    { key: 'themes', label: '视频主题' },
    { key: 'collections', label: '专题合集' }
  ],
  searchHint: '搜索番号、作品名或女优名称',
  BASE: 'https://airav.io',
  cleanText(node) { return Park.html.text(node).replace(/\s+/g, ' ').trim(); },
  safeUrl(value, base) {
    try { const u = new URL(value, base); return u.protocol === 'https:' && (u.hostname === 'airav.io' || u.hostname.endsWith('.airav.io')) ? u.href : ''; }
    catch (_) { return ''; }
  },
  async getPage(url) {
    const r = await this.http.get(url);
    if (!r.ok) throw Park.error('HTTP', 'AirAV HTTP {value0}', { params: { value0: r.status }, status: r.status });
    if (r.body.length > 6 * 1024 * 1024) throw Park.error('PARSE', '页面过大');
    return Park.html.parse(r.body);
  },
  itemFromAnchor(a) {
    const url = this.safeUrl(a.getAttribute('href'), this.BASE + '/cn');
    if (!url) return null;
    const path = new URL(url).pathname;
    if (path === '/cn' || path === '/cn/' || /\/(?:category|tag|search|page)\//i.test(path)) return null;
    const title = this.cleanText(a) || a.getAttribute('title') || this.cleanText(a.querySelector('[title]'));
    if (!title || title.length < 2 || title.length > 400) return null;
    const img = a.querySelector('img');
    let cover = img && (img.getAttribute('data-src') || img.getAttribute('data-original') || img.getAttribute('src')) || '';
    if (cover) { try { cover = new URL(cover, url).href; if (!/^https:/.test(cover)) cover = ''; } catch (_) { cover = ''; } }
    const code = (title.match(/\b[A-Z]{2,10}[-_]?[0-9]{2,8}\b/i) || [])[0] || '';
    return { id: path, title, cover, url, workCode: code, mediaKind: 'video', authors: [], tags: [] };
  },
  parseItems(doc) {
    const items = [], seen = new Set();
    for (const a of doc.querySelectorAll('a[href]')) {
      const item = this.itemFromAnchor(a);
      if (!item || seen.has(item.id)) continue;
      seen.add(item.id); items.push(item);
      if (items.length >= 80) break;
    }
    return items;
  },
  pageUrl(key, page) {
    const suffix = page > 1 ? (key === 'latest' ? '?page=' + page : '&page=' + page) : '';
    if (key === 'popular') return this.BASE + '/cn?tab=popular' + suffix;
    if (key === 'themes') return this.BASE + '/cn/category' + (page > 1 ? '?page=' + page : '');
    if (key === 'collections') return this.BASE + '/cn/tag' + (page > 1 ? '?page=' + page : '');
    return this.BASE + '/cn' + suffix;
  },
  async feed(key, { page = 1 } = {}) {
    const doc = await this.getPage(this.pageUrl(key, page));
    let items = this.parseItems(doc);
    // For section tabs, the canonical home page is used if the legacy route is absent.
    if (!items.length && key !== 'latest') items = this.parseItems(await this.getPage(this.BASE + '/cn'));
    if (!items.length) throw Park.error('PARSE', '未能识别 AirAV 列表；请检查原站页面结构是否变化');
    return { items, page, hasNext: !!doc.querySelector('a[rel="next"], .pagination a.next, a.next') };
  },
  async search({ keyword, page = 1 }) {
    const q = String(keyword || '').trim();
    if (!q) return { items: [], page, hasNext: false };
    const url = this.BASE + '/cn/search?keyword=' + encodeURIComponent(q) + (page > 1 ? '&page=' + page : '');
    const doc = await this.getPage(url);
    const items = this.parseItems(doc);
    if (!items.length) throw Park.error('PARSE', '未能识别 AirAV 搜索结果；请在原站确认搜索入口');
    return { items, page, hasNext: !!doc.querySelector('a[rel="next"], .pagination a.next, a.next') };
  },
  async detail(id) {
    const path = String(id || '');
    if (!path.startsWith('/')) throw Park.error('NOT_FOUND', '作品编号无效');
    const url = this.safeUrl(path, this.BASE);
    if (!url) throw Park.error('NOT_FOUND', '作品地址无效');
    const doc = await this.getPage(url);
    const title = this.cleanText(doc.querySelector('h1')) || this.cleanText(doc.querySelector('title')) || 'AirAV 作品';
    const image = doc.querySelector('meta[property="og:image"]')?.getAttribute('content') || '';
    const cover = image ? (this.safeUrl(image, url) || '') : '';
    const desc = doc.querySelector('meta[name="description"]')?.getAttribute('content') || '';
    const text = this.cleanText(doc.body);
    const code = (text.match(/\b[A-Z]{2,10}[-_]?[0-9]{2,8}\b/i) || [])[0] || '';
    const authors = [...doc.querySelectorAll('a[href*="actress"], a[href*="actor"], a[href*="star"]')].map(a => this.cleanText(a)).filter(Boolean).slice(0, 12);
    return { id: path, title, cover, url, description: desc, workCode: code, authors, chapters: null, mediaKind: 'video' };
  }
});
