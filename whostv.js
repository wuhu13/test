/* Whos.tv catalog source. Image URLs are preserved as public HTTPS URLs; missing covers do not discard entries. */
Park.register({
  key: 'whostv', name: 'Whos.tv', version: '0.4.0', minAppVersion: '0.18.0',
  type: 'video', category: 'jav', color: '#6B70D6',
  description: 'Whos.tv 影片索引、女优资料库与 Plaza 广场。',
  homepage: 'https://whos.tv', domains: ['whos.tv'], language: 'en',
  network: { mode: 'browser', origin: 'https://whos.tv', vpnHint: true },
  imageHeaders: { Referer: 'https://whos.tv/' },
  // No imageNetwork host allow-list: Whos.tv may use rotating public image CDNs.
  linkPatterns: ['whos\\.tv/(?:en|ja|zh)?/?videos?/([A-Za-z0-9_-]+)'],
  idPattern: '^[A-Za-z0-9_-]{2,80}$', idExample: 'jul-185',
  browseLayout: 'grid', defaultFeed: 'videos',
  feeds: [
    { key: 'videos', label: '影片资料库' },
    { key: 'actresses', label: '女优资料库' },
    { key: 'plaza', label: '广场' }
  ],
  searchHint: '搜索番号、影片或女优',
  BASE: 'https://whos.tv',
  abs(value, base) {
    if (!value) return '';
    try { const u = new URL(value, base || this.BASE); if (u.protocol !== 'https:' || u.username || u.password) return ''; return u.href; }
    catch (_) { return ''; }
  },
  pageUrl(key, page) {
    const paths = { videos:'/en/videos', actresses:'/en/actresses', plaza:'/en/plaza' };
    const u = new URL(paths[key] || paths.videos, this.BASE);
    if (page > 1) u.searchParams.set('page', String(page));
    return u.href;
  },
  getId(href, kind) {
    try {
      const u = new URL(href, this.BASE);
      if (u.hostname !== 'whos.tv' && !u.hostname.endsWith('.whos.tv')) return '';
      const p = u.pathname.split('/').filter(Boolean);
      const marker = kind === 'actress' ? ['actress','actresses','star','stars'] : ['video','videos'];
      const i = p.findIndex(x => marker.includes(x.toLowerCase()));
      if (i >= 0 && p[i+1]) return p[i+1];
      return '';
    } catch (_) { return ''; }
  },
  image(img, base) {
    if (!img) return '';
    const raw = img.getAttribute('data-src') || img.getAttribute('data-original') || img.getAttribute('data-lazy-src') || img.getAttribute('data-image') || img.getAttribute('src') || '';
    if (/^data:image\//i.test(raw)) return '';
    return this.abs(raw, base);
  },
  async page(url) {
    const r = await this.http.get(url);
    if (r.status === 404) throw Park.error('NOT_FOUND', 'Whos.tv 页面不存在');
    if (!r.ok) throw Park.error('HTTP', 'Whos.tv 请求失败：{value0}', {params:{value0:r.status}, status:r.status});
    if (!r.body || r.body.length > 8 * 1024 * 1024) throw Park.error('PARSE', 'Whos.tv 页面内容无效');
    return Park.html.parse(r.body);
  },
  cards(doc, kind) {
    const items = [], seen = new Set();
    for (const a of doc.querySelectorAll('a[href]')) {
      const id = this.getId(a.getAttribute('href'), kind);
      if (!id || seen.has(id)) continue;
      const scope = a.closest('article,li,.card,.item,.video-item,.actress-item,.movie,.thumbnail') || a;
      const img = scope.querySelector('img');
      const titleNode = scope.querySelector('h1,h2,h3,h4,.title,.name,[title]');
      const title = (Park.html.text(titleNode) || a.getAttribute('title') || a.getAttribute('aria-label') || Park.html.text(a)).replace(/\s+/g,' ').trim();
      if (!title || title.length < 2) continue;
      seen.add(id);
      const cover = this.image(img, this.BASE);
      const url = this.abs(a.getAttribute('href'), this.BASE);
      items.push({id, title, cover, url, ...(kind === 'actress' ? {mediaKind:'article'} : {})});
    }
    return items;
  },
  async feed(key, req) {
    const page = Math.max(1, Math.floor(Number(req.page) || 1));
    if (!['videos','actresses','plaza'].includes(key)) throw Park.error('CONFIG', '未知 Whos.tv 列表');
    const doc = await this.page(this.pageUrl(key, page));
    const kind = key === 'actresses' ? 'actress' : 'video';
    const items = this.cards(doc, kind);
    const next = !!doc.querySelector('a[rel="next"], .pagination a.next, a.next, [aria-label="Next"]');
    return {items, page, totalPages:page + (next ? 1 : 0), hasNext:next};
  },
  async search(req) {
    const keyword = String(req.keyword || '').trim();
    if (!keyword) return {items:[], page:1, totalPages:1, hasNext:false};
    const page = Math.max(1, Math.floor(Number(req.page) || 1));
    const u = new URL('/en/videos', this.BASE); u.searchParams.set('q', keyword); if (page > 1) u.searchParams.set('page', String(page));
    const doc = await this.page(u.href);
    const items = this.cards(doc, 'video');
    const next = !!doc.querySelector('a[rel="next"], .pagination a.next, a.next');
    return {items, page, totalPages:page + (next ? 1 : 0), hasNext:next};
  },
  async detail(id) {
    const value = String(id || '').trim();
    if (!/^[A-Za-z0-9_-]{2,80}$/.test(value)) throw Park.error('NOT_FOUND', 'Whos.tv 作品编号无效');
    const url = this.BASE + '/en/videos/' + encodeURIComponent(value);
    const doc = await this.page(url);
    const title = (Park.html.text(doc.querySelector('h1')) || doc.title || '').replace(/\s+/g,' ').trim();
    if (!title) throw Park.error('NOT_FOUND', 'Whos.tv 影片详情不存在');
    const og = doc.querySelector('meta[property="og:image"]');
    const cover = this.abs(og && og.getAttribute('content')) || this.image(doc.querySelector('img'), url);
    const description = Park.html.text(doc.querySelector('meta[name="description"]')) || Park.html.text(doc.querySelector('main') || doc.body).slice(0,1600);
    return {id:value, title, cover, url, description};
  }
  // Whos.tv is an index/search service, not a verified media host. No videos() method.
});
