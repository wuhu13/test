/**
 * PixiBB Cosplay（完整分页版）
 * 解决官方插件只显示约 10 张图的问题：按 /slug/N/ 翻页收集全部 imgx 图片
 * 视频为 myvidplay 外链嵌入，无直链，写入 description 供参考
 */
Park.register({
  key: 'pixibb-cosplay',
  name: 'PixiBB Cosplay',
  version: '0.1.0',
  minAppVersion: '0.15.0',
  type: 'comic',
  category: 'gallery',
  language: 'en',
  color: '#C44DFF',
  description: 'PixiBB Cosplay 分区：完整翻页取图（修复官方仅 10 张），视频外链写入简介',
  homepage: 'https://cosplay.pixibb.com/home2/',
  domains: [
    'cosplay.pixibb.com',
    'hub.pixibb.com',
    'sexy.pixibb.com',
    'pixibb.com',
    'wpmedia001.pixibb.com',
    'imgx001.pixibb.com',
    'imgx002.pixibb.com',
    'new.pixibb.com',
  ],
  linkPatterns: [
    'cosplay\\.pixibb\\.com/([^/?#]+)/?',
    'hub\\.pixibb\\.com/([^/?#]+)/?',
  ],
  idPattern: '^[\\w\\-]{2,200}$',
  imageHeaders: {
    Referer: 'https://cosplay.pixibb.com/',
  },
  network: { mode: 'auto', vpnHint: true },
  defaultFeed: 'cosplay',
  feeds: [
    { key: 'cosplay', label: 'Cosplay' },
    { key: 'albums', label: '全部图集' },
  ],
  searchHint: '角色、Coser、作品名',

  // ---------- helpers ----------
  _abs(base, path) {
    if (!path) return '';
    try {
      const u = new URL(String(path), base || 'https://cosplay.pixibb.com/');
      if (u.protocol !== 'https:' && u.protocol !== 'http:') return '';
      return u.href;
    } catch (_) {
      return '';
    }
  },

  async _doc(url) {
    const res = await this.http.get(url);
    if (res.status === 404 || res.status === 410) {
      throw Park.error('NOT_FOUND', '页面不存在');
    }
    this.http.ensureOk(res);
    return {
      doc: Park.html.parse(res.body),
      url: res.url || url,
      body: res.body || '',
    };
  },

  _cleanTitle(t) {
    return String(t || '')
      .replace(/\s*\(\d+\s*photos?(?:\s*\+\s*\d+\s*videos?)?\)/gi, '')
      .replace(/\s*Sexy\s+(?:Cosplay|Girls?)\s*$/i, '')
      .replace(/\s+/g, ' ')
      .trim();
  },

  _isWorkSlug(slug) {
    if (!slug) return false;
    const s = String(slug).toLowerCase();
    if (['home', 'home1', 'home2', 'albums', 'models', 'videos', 'premium', 'category', 'tag', 'page', 'feed', 'wp-json', 'search'].includes(s)) {
      return false;
    }
    return /^[\w\-]{2,200}$/.test(s);
  },

  _listFromDoc(doc, pageUrl) {
    const items = [];
    const seen = new Set();

    // 卡片：标题链接指向 /slug/
    for (const a of doc.querySelectorAll('a[href*="pixibb.com/"]')) {
      const href = a.getAttribute('href') || '';
      let slug = '';
      try {
        const u = new URL(href, pageUrl);
        if (!/pixibb\.com$/i.test(u.hostname.replace(/^www\./, '').split('.').slice(-2).join('.')) &&
            !u.hostname.endsWith('pixibb.com')) continue;
        const parts = u.pathname.split('/').filter(Boolean);
        if (parts.length !== 1) continue;
        slug = decodeURIComponent(parts[0]);
      } catch (_) {
        continue;
      }
      if (!this._isWorkSlug(slug) || seen.has(slug)) continue;

      // 标题优先 alt / 链接文字 / 邻近标题
      let title = '';
      const img = a.querySelector('img') || a.parentElement?.querySelector?.('img');
      if (img) {
        title = img.getAttribute('alt') || '';
      }
      if (!title) title = Park.html.text(a);
      title = this._cleanTitle(title);
      if (!title || title.length < 2) continue;

      let cover = '';
      if (img) {
        cover =
          img.getAttribute('data-src') ||
          img.getAttribute('data-lazy-src') ||
          img.getAttribute('src') ||
          '';
        cover = this._abs(pageUrl, cover);
      }

      seen.add(slug);
      items.push({
        id: slug,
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
      doc.querySelector('a.next[href]') ||
      doc.querySelector('a[rel="next"]')
    );
  },

  /** 单页图集 HTML 中的 imgx 大图 */
  _pageImages(doc, body) {
    const urls = [];
    const seen = new Set();

    const push = (u) => {
      if (!u) return;
      u = String(u).trim().replace(/&amp;/g, '&');
      if (!/^https?:\/\//i.test(u)) return;
      if (!/imgx\d*\.pixibb\.com/i.test(u) && !/wpmedia\d*\.pixibb\.com/i.test(u)) return;
      // 排除过小的列表封面尺寸名
      if (/\/logo|banner|avatar/i.test(u)) return;
      if (!/\.(jpe?g|png|webp)(\?|$)/i.test(u)) return;
      // 去掉查询参数
      u = u.split('?')[0];
      if (seen.has(u)) return;
      seen.add(u);
      urls.push(u);
    };

    for (const img of doc.querySelectorAll('img')) {
      push(img.getAttribute('data-src'));
      push(img.getAttribute('data-lazy-src'));
      push(img.getAttribute('src'));
    }

    // 正文里可能还有裸 URL
    if (body) {
      const re = /https:\/\/imgx\d*\.pixibb\.com\/[^\s"'<>]+\.(?:jpe?g|png|webp)/gi;
      let m;
      while ((m = re.exec(body))) push(m[0]);
    }

    // 按文件名末尾序号排序（…-1.jpg, …-11.jpg）
    urls.sort((a, b) => {
      const na = Number((a.match(/-(\d+)\.(?:jpe?g|png|webp)$/i) || [])[1] || 0);
      const nb = Number((b.match(/-(\d+)\.(?:jpe?g|png|webp)$/i) || [])[1] || 0);
      if (na && nb && na !== nb) return na - nb;
      return a.localeCompare(b);
    });
    return urls;
  },

  /** 分页链接最大页码 */
  _maxPage(doc, slug) {
    let max = 1;
    for (const a of doc.querySelectorAll('a[href]')) {
      const href = a.getAttribute('href') || '';
      const m = href.match(new RegExp('/' + slug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/(\\d+)/?'));
      if (m) max = Math.max(max, Number(m[1]) || 1);
      const t = Park.html.text(a);
      if (/^\d+$/.test(t)) max = Math.max(max, Number(t) || 1);
    }
    // 安全上限，防止异常
    return Math.min(max, 80);
  },

  /** 收集图集全部图片（翻页） */
  async _collectAllImages(slug) {
    const base = `https://cosplay.pixibb.com/${encodeURIComponent(slug)}/`;
    const first = await this._doc(base);
    const page1 = this._pageImages(first.doc, first.body);
    const maxPage = this._maxPage(first.doc, slug);

    const all = [...page1];
    const seen = new Set(page1);

    // 并发抓取后续页（每批 4 页）
    for (let start = 2; start <= maxPage; start += 4) {
      const batch = [];
      for (let p = start; p < start + 4 && p <= maxPage; p++) {
        batch.push(
          this._doc(`\( {base} \){p}/`)
            .then((r) => this._pageImages(r.doc, r.body))
            .catch(() => [])
        );
      }
      const parts = await Promise.all(batch);
      let added = 0;
      for (const list of parts) {
        for (const u of list) {
          if (!seen.has(u)) {
            seen.add(u);
            all.push(u);
            added++;
          }
        }
      }
      // 本批完全没图则提前结束
      if (added === 0 && start > 2) break;
    }

    // 再次按序号排序
    all.sort((a, b) => {
      const na = Number((a.match(/-(\d+)\.(?:jpe?g|png|webp)$/i) || [])[1] || 0);
      const nb = Number((b.match(/-(\d+)\.(?:jpe?g|png|webp)$/i) || [])[1] || 0);
      if (na && nb && na !== nb) return na - nb;
      return a.localeCompare(b);
    });
    return { images: all, firstDoc: first.doc, firstUrl: first.url, firstBody: first.body };
  },

  _extractVideos(doc, body) {
    const urls = [];
    const seen = new Set();
    for (const iframe of doc.querySelectorAll('iframe[src]')) {
      const src = iframe.getAttribute('src') || '';
      if (/myvidplay\.com|streamtape|dood|filemoon|mp4/i.test(src) && !seen.has(src)) {
        seen.add(src);
        urls.push(src);
      }
    }
    if (body) {
      const re = /https:\/\/myvidplay\.com\/e\/[a-z0-9]+/gi;
      let m;
      while ((m = re.exec(body))) {
        if (!seen.has(m[0])) {
          seen.add(m[0]);
          urls.push(m[0]);
        }
      }
    }
    return urls;
  },

  // ---------- feeds ----------
  async feed(key, { page = 1 } = {}) {
    page = Math.max(1, Math.floor(Number(page)) || 1);
    let url;
    if (key === 'albums') {
      url =
        page === 1
          ? 'https://cosplay.pixibb.com/albums/'
          : `https://cosplay.pixibb.com/albums/page/${page}/`;
    } else {
      // Cosplay 首页；翻页走 albums 更稳定
      url =
        page === 1
          ? 'https://cosplay.pixibb.com/home2/'
          : `https://cosplay.pixibb.com/albums/page/${page}/`;
    }

    const { doc, url: finalUrl } = await this._doc(url);
    const items = this._listFromDoc(doc, finalUrl);
    return {
      items,
      page,
      hasNext: this._hasNext(doc) || items.length >= 8,
    };
  },

  async search({ keyword, page = 1 } = {}) {
    keyword = String(keyword || '').trim();
    page = Math.max(1, Math.floor(Number(page)) || 1);
    if (!keyword) return { items: [], page, hasNext: false };

    const q = encodeURIComponent(keyword);
    const url =
      page === 1
        ? `https://cosplay.pixibb.com/?s=${q}`
        : `https://cosplay.pixibb.com/page/\( {page}/?s= \){q}`;

    const { doc, url: finalUrl } = await this._doc(url);
    const items = this._listFromDoc(doc, finalUrl);
    return {
      items,
      page,
      hasNext: this._hasNext(doc) && items.length > 0,
    };
  },

  // ---------- detail ----------
  async detail(id) {
    id = String(id || '').replace(/^\/+|\/+$/g, '');
    // 兼容 cosplay.pixibb.com/slug 形式
    const m = /(?:cosplay\.)?pixibb\.com\/([^/]+)/i.exec(id);
    if (m) id = m[1];
    if (!this._isWorkSlug(id)) throw Park.error('NOT_FOUND', '无效图集 ID');

    const { images, firstDoc, firstUrl, firstBody } = await this._collectAllImages(id);
    if (!images.length) throw Park.error('PARSE', '未解析到图片（可能需登录/会员）');

    const titleEl =
      firstDoc.querySelector('h1.post-main-title, h1.entry-title, h1') ||
      firstDoc.querySelector('meta[property="og:title"]');
    let title = titleEl
      ? titleEl.getAttribute?.('content') || Park.html.text(titleEl)
      : id;
    title = this._cleanTitle(title);

    const cover =
      firstDoc.querySelector('meta[property="og:image"]')?.getAttribute('content') ||
      images[0];

    const videos = this._extractVideos(firstDoc, firstBody);
    let description = '';
    if (videos.length) {
      description =
        `本图集含 ${videos.length} 个外链视频（myvidplay 等，无直链，应用内图集模式无法原生播放）：\n` +
        videos.map((u, i) => `${i + 1}. ${u}`).join('\n');
    }

    // 标签
    const tags = [];
    const tagGroup = { namespace: 'tag', label: '标签', tags: [] };
    for (const a of firstDoc.querySelectorAll('a[href*="/tag/"], a.post-cat, .post-cat')) {
      const name = Park.html.text(a).replace(/^#/, '').trim();
      if (name && name.length < 40) {
        tagGroup.tags.push({ name, keyword: name });
      }
    }
    if (tagGroup.tags.length) tags.push(tagGroup);

    return {
      id,
      title,
      cover: cover || images[0],
      url: firstUrl,
      mediaKind: 'comic',
      pages: images.length,
      description: description || undefined,
      tags,
      thumbnails: images,
      chapters: null,
      singleChapterId: '_',
    };
  },

  async chapter(id) {
    id = String(id || '').replace(/^\/+|\/+$/g, '');
    const m = /(?:cosplay\.)?pixibb\.com\/([^/]+)/i.exec(id);
    if (m) id = m[1];
    if (!this._isWorkSlug(id)) throw Park.error('NOT_FOUND', '无效图集 ID');

    const { images } = await this._collectAllImages(id);
    if (!images.length) throw Park.error('PARSE', '图集图片为空');

    return {
      pages: images.map((url) => ({ url })),
    };
  },

  async thumbnails(id) {
    id = String(id || '').replace(/^\/+|\/+$/g, '');
    const m = /(?:cosplay\.)?pixibb\.com\/([^/]+)/i.exec(id);
    if (m) id = m[1];
    const { images } = await this._collectAllImages(id);
    return { thumbnails: images, hasNext: false };
  },
});