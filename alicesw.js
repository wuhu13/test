/* AliceSW / 爱丽丝书屋 - HentaiPark novel source
 * API-based reader. Uses only public site endpoints and respects can_read / unlock state.
 */
(() => {
  const BASE = 'https://www.alicesw.com';
  const API = BASE + '/api/v1';
  const clean = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
  const abs = (v, base = BASE) => {
    if (!v) return '';
    try { const u = new URL(v, base); return u.protocol === 'https:' && (u.hostname === 'alicesw.com' || u.hostname.endsWith('.alicesw.com')) ? u.href : ''; }
    catch (_) { return ''; }
  };
  const pick = (o, keys, fallback = '') => {
    for (const k of keys) if (o && o[k] != null && o[k] !== '') return o[k];
    return fallback;
  };
  const arr = (v) => Array.isArray(v) ? v : (v && Array.isArray(v.items) ? v.items : (v && Array.isArray(v.data) ? v.data : []));
  const htmlDoc = (s) => Park.html.parse(String(s || ''));
  const textOf = (n) => n ? clean(Park.html.text(n)) : '';
  async function getJson(url) {
    const r = await this.http.get(url, { headers: { Accept: 'application/json, text/plain, */*', Referer: BASE + '/' } });
    if (r && typeof r === 'object' && 'status' in r && r.status >= 400) throw new Error('HTTP ' + r.status);
    if (typeof r === 'string') { try { return JSON.parse(r); } catch (_) { return null; } }
    if (r && typeof r.json === 'function') return await r.json();
    return r;
  };
  async function getText(url) { return await this.http.text(url, { headers: { Referer: BASE + '/' } }); }
  const unwrap = (v) => v?.data ?? v?.result ?? v;
  const bookId = (b) => String(pick(b, ['id', 'book_id', 'bookId', 'book_no', 'bookNo'], ''));
  const toItem = (b) => {
    const id = bookId(b);
    if (!id) return null;
    const author = b.author && typeof b.author === 'object' ? pick(b.author, ['pen_name', 'name', 'nickname']) : pick(b, ['author_name', 'author', 'pen_name']);
    const tags = Array.isArray(b.tags) ? b.tags.map(t => clean(typeof t === 'string' ? t : pick(t, ['name', 'title']))).filter(Boolean) : [];
    const cat = b.category && typeof b.category === 'object' ? pick(b.category, ['name', 'title']) : pick(b, ['category_name', 'category']);
    return {
      id, title: clean(pick(b, ['title', 'name', 'book_name'], '未命名作品')),
      // HentaiPark novel list contract: do not use source artwork as a list cover.
      // AliceSW covers may contain explicit imagery; let the app render its text-book fallback.
      cover: '',
      mediaKind: 'novel', language: 'zh', authors: author ? [clean(author)] : [],
      subtitle: clean(pick(b, ['synopsis', 'description', 'intro', 'summary'])),
      category: clean(cat), tags, uploaded: clean(pick(b, ['created_at', 'published_at', 'updated_at', 'date']))
    };
  };
  const extractBooksFromHtml = (html) => {
    const d = htmlDoc(html), out = [], seen = new Set();
    for (const a of d.querySelectorAll('a[href*="/books/"]')) {
      const href = a.getAttribute('href') || '';
      const m = href.match(/\/books\/(\d+)/); if (!m || seen.has(m[1])) continue;
      seen.add(m[1]);
      const card = a.closest('article, li, [class*="card"], [class*="book"], [class*="item"]') || a;
      const img = card.querySelector('img');
      const title = textOf(card.querySelector('h1,h2,h3,h4,[class*="title"]')) || textOf(a) || (img?.getAttribute('alt') || '');
      const cover = img?.getAttribute('src') || img?.getAttribute('data-src') || img?.getAttribute('data-lazy-src') || '';
      const desc = textOf(card.querySelector('[class*="desc"],[class*="intro"],[class*="summary"]'));
      const author = textOf(card.querySelector('[class*="author"]'));
      const item = toItem({ id: m[1], title, cover_url: abs(cover), synopsis: desc, author_name: author });
      if (item) out.push(item);
    }
    return out;
  };
  async function fetchList(path, params) {
    const q = new URLSearchParams(params).toString();
    const url = API + path + (q ? '?' + q : '');
    try { const j = unwrap(await getJson.call(this, url)); const list = arr(j).map(toItem).filter(Boolean); if (list.length || (j && (Array.isArray(j.items) || Array.isArray(j.data)))) return { items: list, hasNext: Boolean(j.has_next ?? j.hasNext ?? j.next_page_url ?? j.next) }; }
    catch (_) {}
    return null;
  };

  Park.register({
    key: 'alicesw_novel', name: '爱丽丝书屋', version: '1.0.1', minAppVersion: '0.9.2',
    type: 'novel', category: 'novel', homepage: BASE, domains: ['alicesw.com'],
    description: '爱丽丝书屋小说阅读（授权接入）', defaultFeed: 'latest',
    linkPatterns: ['alicesw\\.com/books/(\\d+)'], idPattern: '^(\\d+)$',
    feeds: [
      { key: 'latest', label: '最新作品' },
      { key: 'popular', label: '热门作品' },
      { key: 'completed', label: '完结作品' }
    ],
    searchHint: '搜索作品名、作者或关键词',
    searchFilters: [
      { key: 'status', label: '状态', options: [{ value: '', label: '全部' }, { value: 'ongoing', label: '连载' }, { value: 'completed', label: '完结' }] },
      { key: 'sort', label: '排序', options: [{ value: 'latest', label: '最新' }, { value: 'popular', label: '热门' }] }
    ],

    async feed(key, { page = 1 } = {}) {
      const sort = key === 'popular' ? 'popular' : 'latest';
      const status = key === 'completed' ? 'completed' : '';
      const variants = [
        ['/books', { page, sort, status }],
        ['/books', { page, order: sort, status }],
        ['/books/list', { page, sort, status }]
      ];
      for (const [p, params] of variants) {
        const r = await fetchList.call(this, p, params);
        if (r && r.items.length) return { items: r.items, hasNext: r.hasNext || r.items.length >= 10 };
      }
      const url = key === 'popular' ? `${BASE}/?sort=popular&page=${page}` : `${BASE}/search?sort=${sort}&page=${page}${status ? '&status=completed' : ''}`;
      const items = extractBooksFromHtml(await getText.call(this, url));
      return { items, hasNext: items.length >= 10 };
    },

    async search(keyword, { page = 1, filters = {} } = {}) {
      const q = clean(keyword); if (!q) return { items: [], hasNext: false };
      const status = filters.status || '';
      const sort = filters.sort || 'latest';
      const candidates = [
        ['/books/search', { keyword: q, page, status, sort }],
        ['/books', { keyword: q, page, status, sort }],
        ['/search', { keyword: q, page, status, sort }]
      ];
      for (const [p, params] of candidates) {
        const r = await fetchList.call(this, p, params);
        if (r && r.items.length) return { items: r.items, hasNext: r.hasNext || r.items.length >= 10 };
      }
      const url = `${BASE}/search?keyword=${encodeURIComponent(q)}&sort=${encodeURIComponent(sort)}&page=${page}${status ? '&status=' + encodeURIComponent(status) : ''}`;
      const items = extractBooksFromHtml(await getText.call(this, url));
      return { items, hasNext: items.length >= 10 };
    },

    async detail(id) {
      let raw = null;
      for (const url of [`${API}/books/${encodeURIComponent(id)}`, `${API}/books/by-no/${encodeURIComponent(id)}`]) {
        try { raw = unwrap(await getJson.call(this, url)); if (raw && (raw.id || raw.title || raw.book_no)) break; } catch (_) {}
      }
      let book = raw && (raw.book || raw.data || raw);
      let doc = null;
      if (!book || !pick(book, ['title', 'name'])) {
        doc = htmlDoc(await getText.call(this, `${BASE}/books/${encodeURIComponent(id)}`));
        const title = textOf(doc.querySelector('h1')) || textOf(doc.querySelector('title')).replace(/\s*[-|｜].*$/, '');
        const meta = (name) => doc.querySelector(`meta[property="${name}"],meta[name="${name}"]`)?.getAttribute('content') || '';
        book = { id, title, synopsis: meta('og:description') || textOf(doc.querySelector('[class*="synopsis"],[class*="description"]')), cover_url: meta('og:image') };
      }
      let chapterRaw = [];
      try {
        const c = unwrap(await getJson.call(this, `${API}/books/${encodeURIComponent(id)}/chapters`));
        chapterRaw = arr(c);
      } catch (_) {}
      if (!chapterRaw.length) {
        if (!doc) doc = htmlDoc(await getText.call(this, `${BASE}/books/${encodeURIComponent(id)}`));
        chapterRaw = [...doc.querySelectorAll('a[href*="/read/"]')].map(a => ({ chapter_no: (a.getAttribute('href') || '').match(/\/read\/(\d+)/)?.[1], title: textOf(a) })).filter(c => c.chapter_no);
      }
      const chapters = chapterRaw.map((c, i) => ({ id: String(pick(c, ['chapter_no', 'chapterNo', 'id', 'no'], '')), title: clean(pick(c, ['title', 'name', 'chapter_title'], `第${i + 1}章`)) })).filter(c => c.id);
      const author = book.author && typeof book.author === 'object' ? pick(book.author, ['pen_name', 'name']) : pick(book, ['author_name', 'author', 'pen_name']);
      const tags = Array.isArray(book.tags) ? book.tags.map(t => clean(typeof t === 'string' ? t : pick(t, ['name']))).filter(Boolean) : [];
      const cat = book.category && typeof book.category === 'object' ? pick(book.category, ['name']) : pick(book, ['category_name', 'category']);
      return {
        id: String(id), title: clean(pick(book, ['title', 'name', 'book_name'], '未命名作品')),
        // Keep novel details text-only too; never surface potentially explicit book artwork.
        cover: '',
        mediaKind: 'novel', language: 'zh', authors: author ? [clean(author)] : [],
        category: clean(cat), tags: tags.map(name => ({ namespace: 'tag', label: '标签', tags: [{ name }] })),
        description: clean(pick(book, ['synopsis', 'description', 'intro', 'summary'])),
        chapters: chapters.length ? chapters : null,
        singleChapterId: chapters.length ? undefined : String(id),
        url: `${BASE}/books/${encodeURIComponent(id)}`
      };
    },

    async textChapter(id, chapterId) {
      const url = `${API}/chapters/${encodeURIComponent(chapterId)}`;
      let payload;
      try { payload = unwrap(await getJson.call(this, url)); }
      catch (e) { throw new Error('章节读取失败：' + (e?.message || '网络错误')); }
      if (!payload || typeof payload !== 'object') throw new Error('章节数据格式异常');
      const canRead = payload.can_read ?? payload.canRead ?? payload.is_unlocked ?? payload.isUnlocked;
      if (canRead === false || payload.is_locked === true || payload.locked === true) throw new Error('LOGIN_REQUIRED');
      let content = pick(payload, ['content', 'html', 'text', 'body'], '');
      if (content && typeof content === 'object') content = pick(content, ['html', 'text', 'content'], '');
      if (!content) throw new Error('LOGIN_REQUIRED');
      let paragraphs = [];
      if (/<\/?(?:p|div|br|h[1-6]|li)\b/i.test(String(content))) {
        const d = htmlDoc(String(content));
        paragraphs = [...d.querySelectorAll('p, h1, h2, h3, h4, li, blockquote')].map(textOf).filter(Boolean);
        if (!paragraphs.length) paragraphs = Park.html.paragraphs(d.body || d.documentElement).map(clean).filter(Boolean);
      } else {
        paragraphs = String(content).replace(/\r/g, '').split(/\n+/).map(clean).filter(Boolean);
      }
      if (!paragraphs.length) throw new Error('章节正文为空或当前账号无权阅读');
      const title = clean(pick(payload.chapter || payload, ['title', 'chapter_title', 'name'], ''));
      return { title, paragraphs };
    }
  });
})();
