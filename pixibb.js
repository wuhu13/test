/**
 * PixiBB Cosplay（完整分页版）
 * v0.1.1：只取 .entry-content 正文图，排除 Hot Topics 推荐；
 * 分页仅认 /slug/N/；优先按标题 photos 数 + 文件名序号展开全图。
 */
Park.register({
  key: 'pixibb-cosplay',
  name: 'PixiBB Cosplay',
  version: '0.1.2',
  minAppVersion: '0.15.0',
  type: 'comic',
  category: 'gallery',
  language: 'en',
  color: '#C44DFF',
  description: 'PixiBB Cosplay：完整翻页/序号展开取图，排除侧栏推荐',
  homepage: 'https://cosplay.pixibb.com/home2/',
  domains: [
    'cosplay.pixibb.com',
    'hub.pixibb.com',
    'sexy.pixibb.com',
    'pixibb.com',
    'wpmedia001.pixibb.com',
    'imgx001.pixibb.com',
    'imgx002.pixibb.com',
    'imgx003.pixibb.com',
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

  /** 从标题解析照片数，如 (85 photos + 1 video) */
  _photoCountFromText(text) {
    const m = String(text || '').match(/\((\d+)\s*photos?\b/i);
    return m ? Number(m[1]) : 0;
  },

  _isWorkSlug(slug) {
    if (!slug) return false;
    const s = String(slug).toLowerCase();
    if (
      [
        'home', 'home1', 'home2', 'albums', 'models', 'videos', 'premium',
        'category', 'tag', 'page', 'feed', 'wp-json', 'search', 'coser',
      ].includes(s)
    ) {
      return false;
    }
    return /^[\w\-]{2,200}$/.test(s);
  },

  _listFromDoc(doc, pageUrl) {
    const items = [];
    const seen = new Set();

    for (const a of doc.querySelectorAll('a[href*="pixibb.com/"]')) {
      const href = a.getAttribute('href') || '';
      let slug = '';
      try {
        const u = new URL(href, pageUrl);
        if (!u.hostname.endsWith('pixibb.com')) continue;
        const parts = u.pathname.split('/').filter(Boolean);
        if (parts.length !== 1) continue;
        slug = decodeURIComponent(parts[0]);
      } catch (_) {
        continue;
      }
      if (!this._isWorkSlug(slug) || seen.has(slug)) continue;

      let title = '';
      const img = a.querySelector('img') || a.parentElement?.querySelector?.('img');
      if (img) title = img.getAttribute('alt') || '';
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

      const pagesHint = this._photoCountFromText(
        (img && img.getAttribute('alt')) || Park.html.text(a) || ''
      );

      seen.add(slug);
      items.push({
        id: slug,
        title,
        cover: cover || undefined,
        mediaKind: 'comic',
        ...(pagesHint > 0 ? { pages: pagesHint } : {}),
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

  /**
   * 只从正文 .entry-content 取图，排除侧栏 Hot Topics / 相关推荐
   */
  _entryImages(doc) {
    const root =
      doc.querySelector('.entry-content') ||
      doc.querySelector('.post-content') ||
      doc.querySelector('article .post-details');
    if (!root) return [];

    const urls = [];
    const seen = new Set();

    for (const img of root.querySelectorAll('img')) {
      let u =
        img.getAttribute('data-src') ||
        img.getAttribute('data-lazy-src') ||
        img.getAttribute('src') ||
        '';
      u = String(u).trim().replace(/&amp;/g, '&').split('?')[0];
      if (!/^https?:\/\//i.test(u)) continue;
      // 正文大图在 imgx CDN；不要侧栏 wpmedia 封面混入
      if (!/imgx\d*\.pixibb\.com/i.test(u)) continue;
      if (!/\.(jpe?g|png|webp)$/i.test(u)) continue;
      if (/\/logo|banner|avatar/i.test(u)) continue;
      if (seen.has(u)) continue;
      seen.add(u);
      urls.push(u);
    }

    urls.sort((a, b) => {
      const na = Number((a.match(/-(\d+)\.(?:jpe?g|png|webp)$/i) || [])[1] || 0);
      const nb = Number((b.match(/-(\d+)\.(?:jpe?g|png|webp)$/i) || [])[1] || 0);
      if (na && nb && na !== nb) return na - nb;
      return a.localeCompare(b);
    });
    return urls;
  },

  /** 仅从本图集 /slug/N/ 链接取最大页码（忽略站内其它数字） */
  _maxPage(doc, slug) {
    let max = 1;
    const esc = slug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp('/' + esc + '/(\\d+)/?');
    for (const a of doc.querySelectorAll('a[href]')) {
      const href = a.getAttribute('href') || '';
      const m = href.match(re);
      if (m) max = Math.max(max, Number(m[1]) || 1);
    }
    // 也看 page-numbers 文本，但必须 href 含本 slug
    for (const a of doc.querySelectorAll('a.page-numbers[href]')) {
      const href = a.getAttribute('href') || '';
      if (!href.includes('/' + slug + '/')) continue;
      const m = href.match(re);
      if (m) max = Math.max(max, Number(m[1]) || 1);
    }
    return Math.min(Math.max(max, 1), 100);
  },

  /**
   * 若正文图是 …-1.jpg …-10.jpg 这种连续序号，且标题有总张数，
   * 则直接展开 1..N，避免逐页抓取且不会混入推荐图。
   */
    _expandSequential(sampleUrls, totalPhotos) {
    if (!sampleUrls.length || totalPhotos < 2) return null;

    // 找带 -数字.ext 的样本
    let base = null;
    let ext = 'jpg';
    let maxSeen = 0;
    let padLen = 0;

    for (const u of sampleUrls) {
      const m = u.match(/^(https:\/\/imgx\d*\.pixibb\.com\/.+)-(\d+)\.(jpe?g|png|webp)$/i);
      if (!m) continue;
      base = m[1];
      const numStr = m[2];
      maxSeen = Math.max(maxSeen, Number(numStr));
      if (numStr.length > 1 && numStr.startsWith('0')) {
        padLen = Math.max(padLen, numStr.length);
      }
      ext = m[3];
    }
    if (!base || maxSeen < 1) return null;

    const out = [];
    for (let i = 1; i <= totalPhotos; i++) {
      const seq = padLen > 0 ? String(i).padStart(padLen, '0') : String(i);
      out.push(`${base}-${seq}.${ext}`);
    }
    return out;
  },

  async _collectAllImages(slug) {
    const base = `https://cosplay.pixibb.com/${encodeURIComponent(slug)}/`;
    const first = await this._doc(base);

    const h1 =
      first.doc.querySelector('h1.post-main-title, h1.entry-title, h1') ||
      first.doc.querySelector('meta[property="og:title"]');
    const rawTitle = h1
      ? h1.getAttribute?.('content') || Park.html.text(h1)
      : '';
    const totalPhotos = this._photoCountFromText(rawTitle);

    const page1 = this._entryImages(first.doc);

    // 优先：按标题张数 + 序号规则展开
    const expanded = this._expandSequential(page1, totalPhotos);
    if (expanded && expanded.length >= page1.length) {
      return {
        images: expanded,
        firstDoc: first.doc,
        firstUrl: first.url,
        firstBody: first.body,
        rawTitle,
        totalPhotos,
        maxPage: this._maxPage(first.doc, slug),
      };
    }

    // 回退：按 /slug/N/ 翻页，每页只取 entry-content
    const maxPage = this._maxPage(first.doc, slug);
    const all = [...page1];
    const seen = new Set(page1);

    for (let start = 2; start <= maxPage; start += 4) {
      const batch = [];
      for (let p = start; p < start + 4 && p <= maxPage; p++) {
        batch.push(
          this._doc(`${base}${p}/`)
            .then((r) => this._entryImages(r.doc))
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
      if (added === 0 && start > 2) break;
    }

    all.sort((a, b) => {
      const na = Number((a.match(/-(\d+)\.(?:jpe?g|png|webp)$/i) || [])[1] || 0);
      const nb = Number((b.match(/-(\d+)\.(?:jpe?g|png|webp)$/i) || [])[1] || 0);
      if (na && nb && na !== nb) return na - nb;
      return a.localeCompare(b);
    });

    return {
      images: all,
      firstDoc: first.doc,
      firstUrl: first.url,
      firstBody: first.body,
      rawTitle,
      totalPhotos,
      maxPage,
    };
  },

  _extractVideos(doc, body) {
    const urls = [];
    const seen = new Set();
    for (const iframe of doc.querySelectorAll('iframe[src]')) {
      const src = iframe.getAttribute('src') || '';
      if (/myvidplay\.com|streamtape|dood|filemoon/i.test(src) && !seen.has(src)) {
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

  async feed(key, { page = 1 } = {}) {
    page = Math.max(1, Math.floor(Number(page)) || 1);
    let url;
    if (key === 'albums') {
      url =
        page === 1
          ? 'https://cosplay.pixibb.com/albums/'
          : `https://cosplay.pixibb.com/albums/page/${page}/`;
    } else {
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
        : `https://cosplay.pixibb.com/page/${page}/?s=${q}`;

    const { doc, url: finalUrl } = await this._doc(url);
    const items = this._listFromDoc(doc, finalUrl);
    return {
      items,
      page,
      hasNext: this._hasNext(doc) && items.length > 0,
    };
  },

  async detail(id) {
    id = String(id || '').replace(/^\/+|\/+$/g, '');
    const m = /(?:cosplay\.)?pixibb\.com\/([^/]+)/i.exec(id);
    if (m) id = m[1];
    if (!this._isWorkSlug(id)) throw Park.error('NOT_FOUND', '无效图集 ID');

    const { images, firstDoc, firstUrl, firstBody, rawTitle, totalPhotos, maxPage } =
      await this._collectAllImages(id);

    if (!images.length) {
      throw Park.error('PARSE', '未解析到正文图片（可能是纯视频或需会员）');
    }

    const title = this._cleanTitle(rawTitle) || id;
    const cover =
      firstDoc.querySelector('meta[property="og:image"]')?.getAttribute('content') ||
      images[0];

    const videos = this._extractVideos(firstDoc, firstBody);
    let description = '';
    if (totalPhotos || maxPage > 1) {
      description += `原站标注约 ${totalPhotos || images.length} 张，分页约 ${maxPage} 页；实际解析 ${images.length} 张。\n`;
    }
    if (videos.length) {
      description +=
        `外链视频 ${videos.length} 个（myvidplay，无直链，图集模式无法原生播放）：\n` +
        videos.map((u, i) => `${i + 1}. ${u}`).join('\n');
    }

    const tags = [];
    const tagGroup = { namespace: 'tag', label: '标签', tags: [] };
    for (const a of firstDoc.querySelectorAll('a[href*="/tag/"], a.post-cat, .post-cat')) {
      const name = Park.html.text(a).replace(/^#/, '').trim();
      if (name && name.length < 40) tagGroup.tags.push({ name, keyword: name });
    }
    if (tagGroup.tags.length) tags.push(tagGroup);

    return {
      id,
      title,
      cover: cover || images[0],
      url: firstUrl,
      mediaKind: 'comic',
      pages: images.length,
      description: description.trim() || undefined,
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
