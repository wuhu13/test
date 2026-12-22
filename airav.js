/* AirAV HentaiPark source. External fallback is intentional until a verified media endpoint exists. */
Park.register({
  key: 'airav', name: 'AirAV', version: '0.4.0', minAppVersion: '0.18.0',
  type: 'video', category: 'jav', color: '#D94670',
  description: 'AirAV 影片目录、详情、相关推荐；播放页使用原站打开。',
  homepage: 'https://airav.io/cn', domains: ['airav.io'], language: 'zh',
  network: { mode: 'browser', origin: 'https://airav.io', vpnHint: true },
  imageHeaders: { Referer: 'https://airav.io/' },
  linkPatterns: ['airav\\.io/cn/video\\?hid=([A-Za-z0-9_-]+)'],
  idPattern: '^[A-Za-z0-9_-]{3,40}$', idExample: 'QC-BT-4751403',
  browseLayout: 'grid', defaultFeed: 'new',
  feeds: [
    { key: 'new', label: '最新发行' },
    { key: 'popular', label: '热门作品' },
    { key: 'recent', label: '最近加入' }
  ],
  searchHint: '搜索番号、作品名或女优',
  BASE: 'https://airav.io',
  validId(id) {
    const s = String(id || '').trim();
    if (!/^[A-Za-z0-9_-]{3,40}$/.test(s)) throw Park.error('NOT_FOUND', 'AirAV 作品编号无效');
    return s;
  },
  abs(value, base) {
    if (!value) return '';
    try {
      const u = new URL(value, base || this.BASE);
      if (u.protocol !== 'https:' || u.username || u.password) return '';
      return u.href;
    } catch (_) { return ''; }
  },
  getId(href) {
    try {
      const u = new URL(href, this.BASE);
      if (u.hostname !== 'airav.io' && !u.hostname.endsWith('.airav.io')) return '';
      return u.searchParams.get('hid') || '';
    } catch (_) { return ''; }
  },
  image(img, base) {
    if (!img) return '';
    return this.abs(img.getAttribute('data-src') || img.getAttribute('data-original') || img.getAttribute('data-lazy-src') || img.getAttribute('src') || img.getAttribute('content'), base);
  },
  async page(url) {
    const r = await this.http.get(url);
    if (r.status === 404) throw Park.error('NOT_FOUND', 'AirAV 页面不存在');
    if (!r.ok) throw Park.error('HTTP', 'AirAV 请求失败：{value0}', {params:{value0:r.status}, status:r.status});
    if (!r.body || r.body.length > 6 * 1024 * 1024) throw Park.error('PARSE', 'AirAV 页面内容无效');
    return Park.html.parse(r.body);
  },
  cards(doc) {
    const out = [], seen = new Set();
    for (const a of doc.querySelectorAll('a[href]')) {
      const id = this.getId(a.getAttribute('href'));
      if (!id || seen.has(id)) continue;
      const scope = a.closest('article, li, .item, .video, .movie, .thumbnail, .col, .card') || a;
      const img = scope.querySelector('img');
      const titleNode = scope.querySelector('h1,h2,h3,h4,.title,.name,[title]');
      const title = (Park.html.text(titleNode) || a.getAttribute('title') || a.getAttribute('aria-label') || Park.html.text(a)).replace(/\s+/g,' ').trim();
      if (!title || title.length < 2) continue;
      seen.add(id);
      out.push({ id, title, cover: this.image(img, this.BASE), url: this.BASE + '/cn/video?hid=' + encodeURIComponent(id) });
    }
    return out;
  },
  async feed(key, req) {
    const page = Math.max(1, Math.floor(Number(req.page) || 1));
    const routes = { new: '/cn/list?sort=2', popular: '/cn/list?sort=3', recent: '/cn/list?sort=1' };
    const path = routes[key];
    if (!path) throw Park.error('CONFIG', '未知 AirAV 列表');
    const url = new URL(path, this.BASE); if (page > 1) url.searchParams.set('page', String(page));
    const doc = await this.page(url.href);
    const items = this.cards(doc);
    return { items, page, totalPages: page + (doc.querySelector('a[rel="next"], .pagination .next, a.next') ? 1 : 0), hasNext: !!doc.querySelector('a[rel="next"], .pagination .next, a.next') };
  },
  async search(req) {
    const keyword = String(req.keyword || '').trim();
    if (!keyword) return {items:[], page:1, totalPages:1, hasNext:false};
    const page = Math.max(1, Math.floor(Number(req.page) || 1));
    const u = new URL('/cn/search', this.BASE); u.searchParams.set('keyword', keyword); if (page > 1) u.searchParams.set('page', String(page));
    const doc = await this.page(u.href);
    const items = this.cards(doc);
    return {items, page, totalPages:page + (doc.querySelector('a[rel="next"], .pagination .next, a.next') ? 1 : 0), hasNext:!!doc.querySelector('a[rel="next"], .pagination .next, a.next')};
  },
  async detail(id) {
    id = this.validId(id);
    const url = this.BASE + '/cn/video?hid=' + encodeURIComponent(id);
    const doc = await this.page(url);
    const title = (Park.html.text(doc.querySelector('h1')) || doc.title || '').replace(/\s+/g,' ').trim();
    if (!title) throw Park.error('NOT_FOUND', '未能读取 AirAV 作品详情');
    const og = doc.querySelector('meta[property="og:image"]');
    const cover = this.abs(og && og.getAttribute('content'), url) || this.image(doc.querySelector('img'), url); 
    const text = Park.html.text(doc.body || doc).replace(/\s+/g,' ');
    const code = (text.match(/番号\s*[:：]\s*([A-Za-z0-9_-]+)/i) || [])[1] || id;
    const authors = [], tags = [];
    for (const a of doc.querySelectorAll('a[href]')) {
      const label = Park.html.text(a).trim();
      if (!label || label.length > 60) continue;
      const href = a.getAttribute('href') || '';
      if (/actress|star|女优|女優/i.test(href + ' ' + label)) authors.push(label);
      if (/tag|category|标签|標籤/i.test(href)) tags.push(label);
    }
    return { id, title, cover, url, workCode: code, authors:[...new Set(authors)], tags:[...new Set(tags)], description: text.slice(0,1800) };
  },
  async related(workId, req) {
    const id = this.validId(workId);
    const doc = await this.page(this.BASE + '/cn/video?hid=' + encodeURIComponent(id));
    let section = null;
    for (const h of doc.querySelectorAll('h2,h3,h4')) if (/相关推荐|相關推薦|related/i.test(Park.html.text(h))) { section = h.parentElement; break; }
    const items = this.cards(section || doc).filter(x => x.id !== id);
    return {items, page:1, totalPages:1, hasNext:false};
  }
  // Intentionally no videos(): HentaiPark then opens detail.url in the system browser.
  // Do not add a guessed MP4/HLS URL. AirAV's sample links to a third-party player.
});
