Park.register({
  key: 'danryoku',
  name: 'Danryoku',
  version: '0.1.2',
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
      doc.querySelector('.nav-links a.next')
    );
  },

  /** 收集图集全部图片地址（去重、过滤占位图） */
  _collectImages(doc) {
    const urls = [];
    const seen = new Set();

    const nodes = doc.querySelectorAll(
      '.entry-content img, .post-content img, article img.aligncenter, article img.wp-image, article img.size-full, img.wp-post-image, img[data-lazy-src*="danryoku"], img[data-src*="danryoku"]'
    );

    for (const img of nodes) {
      const u = this._imgUrl(img);
      if (u && !seen.has(u)) {
        seen.add(u);
        urls.push(u);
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

  // ---------- 详情（关键：增加 thumbnails 预览） ----------
  async detail(id) {
    id = String(id || '').replace(/^\/+|\/+$/g, '');
    if (!id) throw Park.error('NOT_FOUND', '无效 ID');

    const url = `https://danryoku.com/${encodeURI(id)}/`;
    const doc = await this._doc(url);

    const titleEl = doc.querySelector('h1.entry-title, h1, .entry-title, .gb-headline');
    const title = Park.html.text(titleEl) || id;

    if (!title || /404|not found/i.test(title)) {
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

      // ★ 预览网格用：和 PixiBB 一样显示「预览」缩略图
      // 直接把图集图片列表放进来即可
      thumbnails: images,

      // 单章图集
      chapters: null,
      singleChapterId: '_',
    };
  },

  // ---------- 章节（阅读用） ----------
  async chapter(id, chapterId) {
    id = String(id || '').replace(/^\/+|\/+$/g, '');
    if (!id) throw Park.error('NOT_FOUND', '无效 ID');

    const url = `https://danryoku.com/${encodeURI(id)}/`;
    const doc = await this._doc(url);
    const images = this._collectImages(doc);

    if (!images.length) {
      throw Park.error('PARSE', '图集图片为空或解析失败');
    }

    return {
      pages: images.map((u) => ({ url: u })),
    };
  },

  // ---------- 可选：分页加载预览（图很多时应用会调用） ----------
  async thumbnails(id, page = 1) {
    id = String(id || '').replace(/^\/+|\/+$/g, '');
    if (!id) return { thumbnails: [], hasNext: false };

    const url = `https://danryoku.com/${encodeURI(id)}/`;
    const doc = await this._doc(url);
    const images = this._collectImages(doc);

    // 简单一次性返回全部（本站图集一般一次加载完）
    // 如果以后要分页，可在这里按 page 切片
    return {
      thumbnails: images,
      hasNext: false,
    };
  },
});