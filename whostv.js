/* Whos.tv catalog adapter for HentaiPark SOURCE_API v2. Whos.tv indexes videos; it does not host them. */
Park.register({
  key: 'whostv', name: 'Whos.tv', version: '0.3.0', minAppVersion: '0.9.2',
  type: 'video', category: 'jav', color: '#6D5CE7',
  description: 'Whos.tv 视频资料库、女优资料库与广场索引；播放与资料查看返回原站。',
  homepage: 'https://whos.tv/en/plaza/home', domains: ['whos.tv'], language: 'zh',
  network: {mode: 'native', vpnHint: true},
  imageHeaders: {Referer: 'https://whos.tv/'},
  linkPatterns: ['whos\\.tv/(?:en/)?videos?/([A-Za-z0-9_-]+)'],
  idPattern: '^(?:https://whos\\.tv/)?(?:en/)?(?:videos?|en/actresses|actresses|en/plaza)/[A-Za-z0-9_-]+/?$',
  defaultFeed: 'videos',
  feeds: [
    {key: 'videos', label: '视频资料库'},
    {key: 'actresses', label: '女优资料库'},
    {key: 'plaza', label: '专题广场'}
  ],
  searchHint: '输入番号、影片名称或女优名称',
  BASE: 'https://whos.tv',
  text(node) {return node ? Park.html.text(node).replace(/\s+/g, ' ').trim() : '';},
  safeUrl(value, base) {
    if (!value) return '';
    try {const u = new URL(String(value).trim(), base || this.BASE); return u.protocol === 'https:' && u.hostname === 'whos.tv' ? u.href : '';}
    catch (_) {return '';}
  },
  async getPage(url) {
    const response = await this.http.get(url);
    if (!response.ok) {
      if (response.status === 404) throw Park.error('NOT_FOUND', 'Whos.tv 页面不存在');
      throw Park.error('HTTP', 'Whos.tv HTTP ' + response.status, {status: response.status});
    }
    if (!response.body || response.body.length > 8 * 1024 * 1024) throw Park.error('PARSE', 'Whos.tv 页面为空或过大');
    return {html: response.body, doc: Park.html.parse(response.body), url: response.url || url};
  },
  imageOf(card, pageUrl) {
    const img = card && card.querySelector('img');
    if (!img) return '';
    const raw = img.getAttribute('data-original') || img.getAttribute('data-src') || img.getAttribute('data-lazy-src') || img.getAttribute('data-echo') || img.getAttribute('src');
    if (!raw || /^(data:image|blob:)/i.test(raw)) return '';
    return this.safeUrl(raw, pageUrl);
  },
  idFromUrl(url) {
    const u = new URL(url);
    const video = /^\/(?:en\/)?videos?\/([A-Za-z0-9_-]+)/i.exec(u.pathname);
    const actress = /^\/(?:en\/)?actresses?\/([A-Za-z0-9_-]+)/i.exec(u.pathname);
    const plaza = /^\/(?:en\/)?plaza\/(\d+)/i.exec(u.pathname);
    if (video) return {id: u.pathname.replace(/^\//, ''), kind: 'video'};
    if (actress) return {id: u.pathname.replace(/^\//, ''), kind: 'actress'};
    if (plaza) return {id: u.pathname.replace(/^\//, ''), kind: 'plaza'};
    return null;
  },
  cardFor(a) {return a.closest('article, li, .card, .video-card, .actress-card, .item, [class*="card"], [class*="post"]') || a.parentElement || a;},
  itemFromAnchor(a, pageUrl, expected) {
    const full = this.safeUrl(a.getAttribute('href'), pageUrl);
    if (!full) return null;
    const parsed = this.idFromUrl(full);
    if (!parsed || (expected && parsed.kind !== expected)) return null;
    const card = this.cardFor(a);
    const titleNode = card.querySelector('h1,h2,h3,h4,h5,[title],.title');
    const title = this.text(titleNode) || a.getAttribute('title') || this.text(a);
    if (!title || title.length < 2 || title.length > 500) return null;
    const cover = this.imageOf(card, pageUrl);
    const code = (title.match(/\b(?:FC2[-_ ]?PPV[-_ ]?\d{3,}|[A-Z]{2,10}[-_ ]?\d{2,8}[A-Z]?)\b/i) || [])[0] || '';
    const item = {id: parsed.id, title, cover, url: full, mediaKind: 'video', workCode: code.toUpperCase().replace(/\s+/g, '-')};
    if (parsed.kind === 'actress') item.badge = '女优';
    if (parsed.kind === 'plaza') item.mediaKind = 'article';
    return item;
  },
  parseItems(doc, pageUrl, expected, limit = 60) {
    const items = [], seen = new Set();
    for (const a of doc.querySelectorAll('a[href]')) {
      const item = this.itemFromAnchor(a, pageUrl, expected);
      if (!item || seen.has(item.id)) continue;
      seen.add(item.id); items.push(item);
      if (items.length >= limit) break;
    }
    return items;
  },
  feedUrl(key, page) {
    const p = Math.max(1, Math.floor(Number(page) || 1));
    const path = key === 'actresses' ? '/en/actresses' : key === 'plaza' ? '/en/plaza/home' : '/en/videos';
    return this.BASE + path + (p > 1 ? (path.includes('?') ? '&' : '?') + 'page=' + p : '');
  },
  async feed(key, {page = 1} = {}) {
    const kind = ['videos','actresses','plaza'].includes(key) ? key : 'videos';
    const p = Math.max(1, Math.floor(Number(page) || 1));
    const url = this.feedUrl(kind, p), {doc} = await this.getPage(url);
    let items;
    if (kind === 'videos') items = this.parseItems(doc, url, 'video');
    else if (kind === 'actresses') items = this.parseItems(doc, url, 'actress');
    else {
      // Plaza is a community feed. Prefer linked indexed video cards; otherwise expose real plaza posts as article-like cards.
      items = this.parseItems(doc, url, 'video');
      if (!items.length) items = this.parseItems(doc, url, 'plaza');
    }
    if (!items.length) throw Park.error('PARSE', 'Whos.tv 页面已打开，但未识别到该栏目条目；请提供该栏目 HTML 源码以适配当前页面结构');
    return {items, page: p, hasNext: !!doc.querySelector('a[rel="next"], .pagination a.next, a[href*="page-"] , a[href*="page="]')};
  },
  formSearchUrl(doc, baseUrl, keyword, page, kind) {
    const forms = [...doc.querySelectorAll('form')];
    for (const form of forms) {
      const input = form.querySelector('input[name],input[type="search"],input[placeholder]');
      if (!input) continue;
      const name = input.getAttribute('name') || 'q';
      const action = this.safeUrl(form.getAttribute('action') || baseUrl, baseUrl);
      if (!action) continue;
      const u = new URL(action);
      u.searchParams.set(name, keyword);
      if (page > 1) u.searchParams.set('page', String(page));
      return u.href;
    }
    const path = kind === 'actress' ? '/en/actresses' : '/en/videos';
    return this.BASE + path + '?q=' + encodeURIComponent(keyword) + (page > 1 ? '&page=' + page : '');
  },
  async search({keyword, page = 1, filters = {}} = {}) {
    const q = String(keyword || '').trim();
    if (!q) return {items: [], page: 1, hasNext: false};
    const p = Math.max(1, Math.floor(Number(page) || 1));
    const kind = filters && filters.kind === 'actress' ? 'actress' : 'video';
    const home = this.BASE + (kind === 'actress' ? '/en/actresses' : '/en/videos');
    const initial = await this.getPage(home);
    const url = this.formSearchUrl(initial.doc, home, q, p, kind);
    const {doc} = await this.getPage(url);
    const items = this.parseItems(doc, url, kind);
    if (!items.length) throw Park.error('PARSE', 'Whos.tv 搜索结果为空或页面结构发生变化；请先在原站确认搜索结果');
    return {items, page: p, hasNext: !!doc.querySelector('a[rel="next"],a[href*="page="]')};
  },
  async detail(id) {
    const raw = String(id || '').trim();
    const url = this.safeUrl(raw, this.BASE);
    if (!url) throw Park.error('NOT_FOUND', 'Whos.tv 内容地址无效');
    const parsed = this.idFromUrl(url);
    if (!parsed) throw Park.error('NOT_FOUND', 'Whos.tv 不支持此内容地址');
    const {doc} = await this.getPage(url);
    const title = this.text(doc.querySelector('h1')) || this.text(doc.querySelector('title'));
    if (!title) throw Park.error('NOT_FOUND', 'Whos.tv 内容不存在');
    const og = doc.querySelector('meta[property="og:image"]');
    const cover = this.safeUrl(og && og.getAttribute('content'), url) || this.imageOf(doc, url);
    const desc = (doc.querySelector('meta[name="description"]') || {}).content || '';
    const authors = [], related = [];
    for (const a of doc.querySelectorAll('a[href]')) {
      const item = this.itemFromAnchor(a, url, 'video');
      if (item && item.id !== parsed.id && !related.some(x => x.id === item.id)) related.push(item);
      if (/actress|actor/i.test(a.getAttribute('href') || '')) {
        const label = this.text(a); if (label && !authors.includes(label)) authors.push(label);
      }
    }
    const code = (title.match(/\b(?:FC2[-_ ]?PPV[-_ ]?\d{3,}|[A-Z]{2,10}[-_ ]?\d{2,8}[A-Z]?)\b/i) || [])[0] || '';
    return {id: parsed.id, title, cover, url, description: desc, workCode: code.toUpperCase(), authors: authors.slice(0, 20), mediaKind: parsed.kind === 'plaza' ? 'article' : 'video', related: related.slice(0, 30)};
  }
});
