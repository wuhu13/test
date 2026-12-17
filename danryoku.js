Park.register({
  key: 'danryoku',
  name: 'Danryoku',
  version: '0.1.1',
  minAppVersion: '0.15.0',
  type: 'comic',
  category: 'gallery',
  color: '#111111',
  description: 'Danryoku 写真 / Cosplay / NSFW 图集',
  homepage: 'https://danryoku.com',
  domains: ['danryoku.com', 'img.danryoku.com'],
  linkPatterns: [
    'danryoku\\.com/([^/?#]+)/?'
  ],
  idPattern: '^[\\w\\-%]+$',
  imageHeaders: {
    Referer: 'https://danryoku.com/'
  },
  network: { mode: 'auto' },
  defaultFeed: 'nsfw',
  feeds: [
    { key: 'nsfw', label: 'NSFW' },
    { key: 'cosplay', label: 'Cosplay' },
    { key: 'latest', label: '最新' }
  ],

  // ---------- 工具 ----------
  _abs(path) {
    if (!path) return '';
    try {
      const u = new URL(String(path), 'https://danryoku.com/');
      return (u.protocol === 'https:' || u.protocol === 'http:') ? u.href : '';
    } catch (_) {
      return '';
    }
  },

  async _doc(url) {
    return Park.html.parse(await this.http.text(url));
  },

  _imgUrl(img) {
    if (!img) return '';
    let u = img.getAttribute('data-lazy-src')
      || img.getAttribute('data-src')
      || img.getAttribute('data-original')
      || img.getAttribute('src')
      || '';
    if (!u || u.startsWith('data:image/svg') || u.startsWith('data:')) return '';
    u = u.split('?')[0];
    if (!u.includes('danryoku.com') && !u.includes('img.danryoku')) return '';
    return this._abs(u);
  },

  _extractId(href) {
    if (!href) return null;
    try {
      const u = new URL(href, 'https://danryoku.com');
      const parts = u.pathname.split('/').filter(Boolean);
      if (!parts.length) return null;
      // 排除分类、分页等
      if (['category', 'tag', 'page', 'author', 'video', 'article', 'country', 'ai'].includes(parts[0])) {
        return null;
      }
      return decodeURIComponent(parts[parts.length - 1]);
    } catch {
      return null;
    }
  },

  _listItems(doc) {
    const items = [];
    for (const el of doc.querySelectorAll('article.post')) {
      const link = el.querySelector('h2 a, .gb-headline a, a[href*="danryoku.com/"]');
      if (!link) continue;
      const href = link.getAttribute('href') || link.href || '';
      const id = this._extractId(href);
      if (!id) continue;

      const title = Park.html.text(link) || id;
      const img = el.querySelector('img');
      const cover = this._imgUrl(img);

      items.push({
        id,
        title,
        cover: cover || undefined,
        mediaKind: 'comic',
      });
    }
    return items;
  },

  _hasNext(doc) {
    return !!(
      doc.querySelector('a.next.page-numbers') ||
      doc.querySelector('a.next') ||
      doc.querySelector('.nav-links a.next') ||
      [...doc.querySelectorAll('a[href*="/page/"]')].some(a => /page\/\d+/.test(a.getAttribute('href') || ''))
    );
  },

  _collectImages(doc) {
    const urls = [];
    const seen = new Set();

    // 优先正文里的图
    const nodes = doc.querySelectorAll(
      '.entry-content img, .post-content img, article img.aligncenter, article img.wp-image, article img.size-full, img.wp-post-image'
    );

    for (const img of nodes) {
      const u = this._imgUrl(img);
      if (u && !seen.has(u)) {
        seen.add(u);
        urls.push(u);
      }
    }

    // 兜底：所有带 data-lazy-src 且属于本站的图
    if (urls.length < 2) {
      for (const img of doc.querySelectorAll('img[data-lazy-src*="danryoku"], img[data-src*="danryoku"]')) {
        const u = this._imgUrl(img);
        if (u && !seen.has(u)) {
          seen.add(u);
          urls.push(u);
        }
      }
    }

    return urls;
  },

  // ---------- 列表 ----------
  async feed(key, { page = 1 } = {}) {
    page = Math.max(1, Math.floor(Number(page)) || 1);
    let url;
    if (key === 'nsfw') {
      url = page === 1
        ? 'https://danryoku.com/category/nsfw/'
        : `https://danryoku.com/category/nsfw/page/${page}/`;
    } else if (key === 'cosplay') {
      url = page === 1
        ? 'https://danryoku.com/category/cosplay/'
        : `https://danryoku.com/category/cosplay/page/${page}/`;
    } else {
      url = page === 1
        ? 'https://danryoku.com/'
        : `https://danryoku.com/page/${page}/`;
    }

    const doc = await this._doc(url);
    const items = this._listItems(doc);
    return {
      items,
      page,
      hasNext: this._hasNext(doc) && items.length > 0,
    };
  },

  async search({ keyword, page = 1 } = {}) {
    keyword = String(keyword || '').trim();
    page = Math.max(1, Math.floor(Number(page)) || 1);
    if (!keyword) return { items: [], page, hasNext: false };

    const q = encodeURIComponent(keyword);
    const url = page === 1
      ? `https://danryoku.com/?s=${q}`
      : `https://danryoku.com/page/\( {page}/?s= \){q}`;

    const doc = await this._doc(url);
    const items = this._listItems(doc);
    return {
      items,
      page,
      hasNext: this._hasNext(doc) && items.length > 0,
    };
  },

  // ---------- 详情（关键修复） ----------
  async detail(id) {
    id = String(id || '').replace(/^\/+|\/+$/g, '');
    if (!id) throw Park.error('NOT_FOUND', '无效 ID');

    const url = `https://danryoku.com/${encodeURI(id)}/`;
    const doc = await this._doc(url);

    const titleEl = doc.querySelector('h1.entry-title, h1, .entry-title, .gb-headline');
    const title = Park.html.text(titleEl) || id;

    // 检查是否真的是作品页
    if (!title || title.includes('404') || title.toLowerCase().includes('not found')) {
      throw Park.error('NOT_FOUND', '内容不存在');
    }

    const images = this._collectImages(doc);
    const cover = images[0] || this._imgUrl(doc.querySelector('img.wp-post-image, .attachment-post-thumbnail'));

    return {
      id,
      title,
      cover: cover || '',
      url,
      mediaKind: 'comic',
      pages: images.length || undefined,
      // 单章图集：不要写 chapters 数组
      chapters: null,
      singleChapterId: '_',
    };
  },

  // ---------- 章节（关键修复） ----------
  async chapter(id, chapterId) {
    id = String(id || '').replace(/^\/+|\/+$/g, '');
    if (!id) throw Park.error('NOT_FOUND', '无效 ID');

    const url = `https://danryoku.com/${encodeURI(id)}/`;
    const doc = await this._doc(url);
    const images = this._collectImages(doc);

    if (!images.length) {
      throw Park.error('PARSE', '图集图片为空或解析失败');
    }

    // 官方正确格式：pages 数组
    return {
      pages: images.map((u) => ({ url: u })),
    };
  },
});