/**
 * PixiBB Cosplay（完整分页版）
 * v0.1.16：去掉未分类；模特详情图包改 related/series，点击进图包详情页而非直接观看。
 */
Park.register({
  key: 'pixibb-cosplay',
  name: 'PixiBB Cosplay',
  version: '0.1.16',
  minAppVersion: '0.15.0',
  type: 'comic',
  category: 'gallery',
  language: 'en',
  color: '#C44DFF',
  description: 'PixiBB：角色扮演 / 性感 / 欧洲 / 模型 / 视频等；模特图包进详情页再观看',
  homepage: 'https://hub.pixibb.com/',
  domains: [
    'cosplay.pixibb.com',
    'hub.pixibb.com',
    'sexy.pixibb.com',
    'pixibb.com',
    'www.pixieugirls.com',
    'pixieugirls.com',
    'wpmedia001.pixibb.com',
    'imgx001.pixibb.com',
    'imgx002.pixibb.com',
    'imgx003.pixibb.com',
    'imgx004.pixibb.com',
    'imgx005.pixibb.com',
    'imgx006.pixibb.com',
    'imgx007.pixibb.com',
    'imgx008.pixibb.com',
    'imgx009.pixibb.com',
    'imgx010.pixibb.com',
    'images01.pixibb.com',
    'images02.pixibb.com',
    'images03.pixibb.com',
    'images04.pixibb.com',
    'new.pixibb.com',
  ],
  linkPatterns: [
    'cosplay\\.pixibb\\.com/([^/?#]+)/?',
    'sexy\\.pixibb\\.com/([^/?#]+)/?',
    'hub\\.pixibb\\.com/([^/?#]+)/?',
    'pixieugirls\\.com/([^/?#]+)/?',
  ],
  idPattern: '^(?:model:)?(?:[\\w.-]+\\/)?[\\w.\\-]{2,240}$',
  // 封面/正文图：Referer + 接受 webp，便于原生通道优先命中
  imageHeaders: {
    Referer: 'https://hub.pixibb.com/',
    Accept: 'image/webp,image/apng,image/*,*/*;q=0.8',
  },
  network: { mode: 'auto', vpnHint: true },
  // 声明后应用仍会先试原生请求，失败再走浏览器并记住主机策略
  imageNetwork: {
    mode: 'browser',
    origin: 'https://hub.pixibb.com',
    headers: {
      Referer: 'https://hub.pixibb.com/',
      Accept: 'image/webp,image/apng,image/*,*/*;q=0.8',
      'User-Agent':
        'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
    },
    domains: [
      'imgx001.pixibb.com',
      'imgx002.pixibb.com',
      'imgx003.pixibb.com',
      'imgx004.pixibb.com',
      'imgx005.pixibb.com',
      'imgx006.pixibb.com',
      'imgx007.pixibb.com',
      'imgx008.pixibb.com',
      'imgx009.pixibb.com',
      'imgx010.pixibb.com',
      'imgx011.pixibb.com',
      'imgx012.pixibb.com',
      'imgx013.pixibb.com',
      'imgx014.pixibb.com',
      'imgx015.pixibb.com',
      'imgx016.pixibb.com',
      'imgx017.pixibb.com',
      'imgx018.pixibb.com',
      'imgx019.pixibb.com',
      'imgx020.pixibb.com',
      'imgx021.pixibb.com',
      'imgx022.pixibb.com',
      'imgx023.pixibb.com',
      'imgx024.pixibb.com',
      'imgx025.pixibb.com',
      'imgx026.pixibb.com',
      'imgx027.pixibb.com',
      'imgx028.pixibb.com',
      'imgx029.pixibb.com',
      'imgx030.pixibb.com',
      'images01.pixibb.com',
      'images02.pixibb.com',
      'images03.pixibb.com',
      'images04.pixibb.com',
      'wpmedia001.pixibb.com',
      'pixibb.com',
      'cosplay.pixibb.com',
      'sexy.pixibb.com',
      'hub.pixibb.com',
      'pixieugirls.com',
      'www.pixieugirls.com',
    ],
  },

  defaultFeed: 'cosplay',
  feeds: [
    { key: 'cosplay', label: '角色扮演' },
    { key: 'sexy', label: '性感女孩' },
    { key: 'eu', label: '欧洲女孩' },
    { key: 'models', label: '模型' },
    { key: 'videos', label: '视频' },
    { key: 'almost-real', label: '几乎是真实的' },
    { key: 'toon', label: '卡通女孩' },
    { key: 'ai-lookbook', label: 'AI Lookbook' },
  ],
  searchHint: '角色、Coser、作品名',

  // 第1页用 home 最新流，翻页走 albums/category；伪条目由标题/封面过滤
  _FEED: {
    cosplay: {
      page: (n) =>
        n <= 1
          ? 'https://cosplay.pixibb.com/home2/'
          : `https://cosplay.pixibb.com/albums/page/${n}/`,
    },
    sexy: {
      page: (n) =>
        n <= 1
          ? 'https://sexy.pixibb.com/home1/'
          : `https://sexy.pixibb.com/albums/page/${n}/`,
    },
    eu: {
      page: (n) =>
        n <= 1
          ? 'https://www.pixieugirls.com/albums/'
          : `https://www.pixieugirls.com/albums/page/${n}/`,
    },
    'almost-real': {
      page: (n) =>
        n <= 1
          ? 'https://hub.pixibb.com/category/almost-real/'
          : `https://hub.pixibb.com/category/almost-real/page/${n}/`,
    },
    anime: {
      page: (n) =>
        n <= 1
          ? 'https://hub.pixibb.com/category/anime/'
          : `https://hub.pixibb.com/category/anime/page/${n}/`,
    },
    toon: {
      page: (n) =>
        n <= 1
          ? 'https://hub.pixibb.com/category/toon-girls/'
          : `https://hub.pixibb.com/category/toon-girls/page/${n}/`,
    },
    'ai-lookbook': {
      page: (n) =>
        n <= 1
          ? 'https://hub.pixibb.com/category/ai-lookbook/'
          : `https://hub.pixibb.com/category/ai-lookbook/page/${n}/`,
    },
    all: {
      page: (n) =>
        n <= 1
          ? 'https://hub.pixibb.com/albums/'
          : `https://hub.pixibb.com/albums/page/${n}/`,
    },
    albums: {
      page: (n) =>
        n <= 1
          ? 'https://hub.pixibb.com/albums/'
          : `https://hub.pixibb.com/albums/page/${n}/`,
    },
    models: {
      page: (n) =>
        n <= 1
          ? 'https://hub.pixibb.com/models/'
          : `https://hub.pixibb.com/models/page/${n}/`,
    },
    videos: {
      page: (n) =>
        n <= 1
          ? 'https://hub.pixibb.com/videos/'
          : `https://hub.pixibb.com/videos/page/${n}/`,
    },
  },

  _abs(base, path) {
    if (!path) return '';
    try {
      const u = new URL(String(path), base || 'https://hub.pixibb.com/');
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

  _photoCountFromText(text) {
    const s = String(text || '');
    const m =
      s.match(/\((\d+)\s*photos?(?:\s*\+\s*\d+\s*videos?)?\)/i) ||
      s.match(/(\d+)\s*photos?\b/i);
    return m ? Number(m[1]) : 0;
  },

  _isWorkSlug(slug) {
    if (!slug) return false;
    const s = String(slug).toLowerCase();
    if (
      [
        'home', 'home1', 'home2', 'albums', 'models', 'videos', 'premium',
        'category', 'tag', 'page', 'feed', 'wp-json', 'search', 'coser',
        'model', 'author', 'about', 'contact', 'login', 'register',
      ].includes(s)
    ) {
      return false;
    }
    // 分类入口 / 导航类 slug
    if (
      /^(eu[-_]?girls?|sexy[-_]?girls?|toon[-_]?girls?|almost[-_]?real|ai[-_]?lookbook|western|european)/i.test(
        s
      )
    ) {
      return false;
    }
    return /^[\w\-]{2,200}$/.test(s);
  },

  /** 明显不是图集的标题（分类入口、栏目广告等） */
  _isJunkTitle(title) {
    const t = String(title || '').trim();
    if (!t || t.length < 2) return true;
    // 分类入口 / 站点 Logo / 栏目广告
    if (
      /^(欧盟|欧洲|性感|角色扮演|卡通|几乎是真实|动漫)?(女孩)?(新品)?$/i.test(t) ||
      /^(View All|Cosplay|Sexy Girls|Eu Girls|Eu Girls New|Toon Girls|Almost Real|Anime|Albums)$/i.test(t) ||
      /^(欧盟女孩|欧洲女孩|性感女孩)(新品)?$/i.test(t) ||
      /^(皮西BB|PixiBB|PixiEugirls|Pixi Eu Girls|Logo)$/i.test(t)
    ) {
      return true;
    }
    if (/新品$/.test(t) && t.length <= 12) return true;
    return false;
  },

  _isJunkCover(url) {
    const u = String(url || '').toLowerCase();
    if (!u) return true;
    // 站点 Logo / 品牌图，不是图集封面
    if (/pixieugirls.*logo|logo.*pixieugirls|\/logo\.|brand[-_]?logo|site[-_]?logo/i.test(u)) return true;
    if (/pixieugirls\.com\/(?:wp-content\/)?(?:uploads\/)?.*logo/i.test(u)) return true;
    return false;
  },


  /** 模型列表：hub.pixibb.com/models/ */
  _listModelsFromDoc(doc, pageUrl) {
    const items = [];
    const seen = new Set();
    for (const a of doc.querySelectorAll('a[href*="/model/"]')) {
      const href = a.getAttribute('href') || '';
      let slug = '';
      try {
        const u = new URL(href, pageUrl);
        const m = u.pathname.match(/\/model\/([^/]+)\/?$/);
        if (!m) continue;
        slug = decodeURIComponent(m[1]);
      } catch (_) {
        continue;
      }
      if (!slug || slug.length < 2 || seen.has(slug)) continue;
      if (['unknown', 'page'].includes(slug.toLowerCase())) continue;

      let title = '';
      const img =
        a.querySelector('img') ||
        a.parentElement?.querySelector?.('img') ||
        a.closest('article, .post, .post-item, .entry, .col, .grid-item')?.querySelector?.(
          'img'
        );
      if (img) title = img.getAttribute('alt') || '';
      if (!title) title = Park.html.text(a);
      title = this._cleanTitle(title) || slug;
      if (this._isJunkTitle(title)) continue;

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
        id: 'model:' + slug,
        title,
        cover: cover || undefined,
        mediaKind: 'comic',
      });
    }
    return items;
  },

  /** 从模型主页提取其图集列表（作为章节）— 排除 Recent Post 侧栏 */
  _modelAlbumsFromDoc(doc, pageUrl) {
    const albums = [];
    const seen = new Set();

    // 截断 Recent Post / 页脚之前的主内容（字符串级不可用，改用 DOM 区域）
    const banParents = /recent|sidebar|widget|footer|related|popular|quick[- ]?link/i;

    for (const a of doc.querySelectorAll('a[href]')) {
      // 跳过侧栏 / 页脚内链接
      let skip = false;
      let el = a;
      for (let i = 0; i < 8 && el; i++) {
        const cls = (el.className && String(el.className)) || '';
        const id = (el.id && String(el.id)) || '';
        if (banParents.test(cls) || banParents.test(id)) {
          skip = true;
          break;
        }
        // 文本标题为 Recent Post 的区块
        if (el.tagName === 'H2' || el.tagName === 'H3' || el.tagName === 'H4') {
          const ht = Park.html.text(el);
          if (/recent\s*post|quick\s*links|categories/i.test(ht)) {
            skip = true;
            break;
          }
        }
        el = el.parentElement;
      }
      if (skip) continue;

      const href = a.getAttribute('href') || '';
      let host = '';
      let slug = '';
      try {
        const u = new URL(href, pageUrl);
        const h = u.hostname.replace(/^www\./, '');
        if (!h.endsWith('pixibb.com') && !h.endsWith('pixieugirls.com')) continue;
        // 只要图集 permalink：/slug/ 单段路径
        const parts = u.pathname.split('/').filter(Boolean);
        if (parts.length !== 1) continue;
        slug = decodeURIComponent(parts[0]);
        host = h;
      } catch (_) {
        continue;
      }
      if (!this._isWorkSlug(slug)) continue;
      // 排除明显不是该模特图集的侧栏固定推荐（MyGirl 等可通过后续分页去重）
      const id = host + '/' + slug;
      if (seen.has(id)) continue;

      let title = '';
      const img =
        a.querySelector('img') ||
        a.parentElement?.querySelector?.('img') ||
        a.closest('article, .post, .post-item, .tx-post, .entry')?.querySelector?.(
          'img'
        );
      if (img) title = img.getAttribute('alt') || '';
      if (!title) title = Park.html.text(a);
      title = this._cleanTitle(title);
      if (!title || this._isJunkTitle(title)) continue;

      let cover = '';
      if (img) {
        cover =
          img.getAttribute('data-src') ||
          img.getAttribute('data-lazy-src') ||
          img.getAttribute('src') ||
          '';
        cover = this._abs(pageUrl, cover);
      }

      seen.add(id);
      albums.push({ id, title, cover: cover || undefined });
    }
    return albums;
  },

  /** 模型主页最大页码 */
  _modelMaxPage(doc, modelSlug) {
    let max = 1;
    const esc = String(modelSlug).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp('/model/' + esc + '/page/(\\d+)/?');
    for (const a of doc.querySelectorAll('a[href]')) {
      const href = a.getAttribute('href') || '';
      const m = href.match(re);
      if (m) max = Math.max(max, Number(m[1]) || 1);
    }
    for (const a of doc.querySelectorAll('a.page-numbers')) {
      const t = Park.html.text(a);
      const n = Number(t);
      if (n) max = Math.max(max, n);
    }
    return max;
  },

  /**
   * 优先从文章卡片取链接，避免导航 / 分类入口。
   * id = host/slug
   */
  _listFromDoc(doc, pageUrl) {
    const items = [];
    const seen = new Set();

    // 只从文章卡片取，避免页脚 Recent / 侧栏污染分类
    const roots = [];
    for (const sel of [
      'article.post',
      'article',
      '.post-item',
      '.blog-post-wrap',
      '.post-details',
      '.grid-item',
      '.entry',
    ]) {
      for (const el of doc.querySelectorAll(sel)) roots.push(el);
    }
    const scope = roots.length ? roots : [doc];

    const anchors = [];
    for (const root of scope) {
      for (const a of root.querySelectorAll('a[href]')) anchors.push(a);
    }
    // 无卡片结构时退回全页（兼容旧主题）
    if (!anchors.length) {
      for (const a of doc.querySelectorAll('a[href]')) anchors.push(a);
    }

    for (const a of anchors) {
      const href = a.getAttribute('href') || '';
      let host = '';
      let slug = '';
      try {
        const u = new URL(href, pageUrl);
        const h = u.hostname.replace(/^www\./, '');
        if (!h.endsWith('pixibb.com') && !h.endsWith('pixieugirls.com')) continue;
        const parts = u.pathname.split('/').filter(Boolean);
        if (parts.length !== 1) continue;
        slug = decodeURIComponent(parts[0]);
        host = h;
      } catch (_) {
        continue;
      }
      if (!this._isWorkSlug(slug)) continue;
      const id = `${host}/${slug}`;
      if (seen.has(id)) continue;

      let title = '';
      const img =
        a.querySelector('img') ||
        a.parentElement?.querySelector?.('img') ||
        a.closest('article, .post, .post-item, .entry')?.querySelector?.('img');
      if (img) title = img.getAttribute('alt') || '';
      if (!title) title = Park.html.text(a);
      title = this._cleanTitle(title);
      if (this._isJunkTitle(title)) continue;

      let cover = '';
      if (img) {
        cover =
          img.getAttribute('data-src') ||
          img.getAttribute('data-lazy-src') ||
          img.getAttribute('data-original') ||
          img.getAttribute('src') ||
          '';
        cover = this._abs(pageUrl, cover);
      }
      // 无封面 / Logo 封面 = 分类入口或站点品牌卡
      if (!cover || this._isJunkCover(cover)) continue;

      const pagesHint = this._photoCountFromText(
        (img && img.getAttribute('alt')) || Park.html.text(a) || title
      );

      seen.add(id);
      items.push({
        id,
        title,
        cover,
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

  _isGalleryUrl(u) {
    u = String(u || '').trim().replace(/&amp;/g, '&').split('?')[0];
    if (!/^https?:\/\//i.test(u)) return '';
    if (!/\.(jpe?g|png|webp)$/i.test(u)) return '';
    if (/\/logo|banner|avatar|favicon|cropped-|\/theme/i.test(u)) return '';
    if (
      /imgx\d*\.pixibb\.com/i.test(u) ||
      /images0\d*\.pixibb\.com/i.test(u) ||
      /(?:^|\.)pixieugirls\.com/i.test(u)
    ) {
      return u;
    }
    return '';
  },

  _entryImages(doc, body) {
    const urls = [];
    const seen = new Set();
    const push = (raw) => {
      const u = this._isGalleryUrl(raw);
      if (!u || seen.has(u)) return;
      seen.add(u);
      urls.push(u);
    };

    const root =
      (doc &&
        (doc.querySelector('.entry-content') ||
          doc.querySelector('.post-content') ||
          doc.querySelector('article .post-details') ||
          doc.querySelector('article'))) ||
      null;
    if (root) {
      for (const img of root.querySelectorAll('img')) {
        push(
          img.getAttribute('data-src') ||
            img.getAttribute('data-lazy-src') ||
            img.getAttribute('data-original') ||
            img.getAttribute('src') ||
            ''
        );
        const a = img.closest && img.closest('a[href]');
        if (a) push(a.getAttribute('href') || '');
      }
    }

    // 正文 DOM 可能取不到时，直接从 HTML 正则捞图床地址
    const html = String(body || '');
    if (html) {
      const re =
        /https?:\/\/(?:imgx\d*|images0\d*)\.pixibb\.com\/[^\s"'<>]+\.(?:jpe?g|png|webp)/gi;
      let m;
      while ((m = re.exec(html))) push(m[0]);
    }

    urls.sort((a, b) => {
      const na = Number((a.match(/-(\d+)\.(?:jpe?g|png|webp)$/i) || [])[1] || 0);
      const nb = Number((b.match(/-(\d+)\.(?:jpe?g|png|webp)$/i) || [])[1] || 0);
      if (na && nb && na !== nb) return na - nb;
      return a.localeCompare(b);
    });
    return urls;
  },

  _maxPage(doc, slug) {
    let max = 1;
    const esc = slug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp('/' + esc + '/(\\d+)/?');
    for (const a of doc.querySelectorAll('a[href]')) {
      const href = a.getAttribute('href') || '';
      const m = href.match(re);
      if (m) max = Math.max(max, Number(m[1]) || 1);
    }
    for (const a of doc.querySelectorAll('a.page-numbers[href]')) {
      const href = a.getAttribute('href') || '';
      if (!href.includes('/' + slug + '/')) continue;
      const m = href.match(re);
      if (m) max = Math.max(max, Number(m[1]) || 1);
    }
    return Math.min(Math.max(max, 1), 100);
  },

  _expandSequential(sampleUrls, totalPhotos) {
    if (!sampleUrls.length || totalPhotos < 2) return null;

    let base = null;
    let ext = 'jpg';
    let maxSeen = 0;
    let padLen = 0;

    for (const u of sampleUrls) {
      // imgx: path-1.jpg  /  images02: path-001.jpg 或 path-COM-001.jpg
      const m = u.match(
        /^(https:\/\/(?:imgx\d*|images0\d*)\.pixibb\.com\/.+?)-(\d+)\.(jpe?g|png|webp)$/i
      );
      if (!m) continue;
      base = m[1];
      const numStr = m[2];
      maxSeen = Math.max(maxSeen, Number(numStr));
      padLen = Math.max(padLen, numStr.length);
      ext = m[3];
    }
    if (!base || maxSeen < 1) return null;

    const out = [];
    for (let i = 1; i <= totalPhotos; i++) {
      const seq = padLen > 1 ? String(i).padStart(padLen, '0') : String(i);
      out.push(`${base}-${seq}.${ext}`);
    }
    return out;
  },

  /** 从页面 galleryModeData 调 API 拉全图（动漫/AI 大图集常用） */
  async _galleryApiImages(doc, pageUrl) {
    try {
      const html = typeof doc === 'string' ? doc : '';
      // 优先从 body 脚本变量解析；Park.html 文档用属性扫描
      let postId = '';
      let apiUrl = '';
      let nonce = '';
      const scripts = (doc.querySelectorAll && doc.querySelectorAll('script')) || [];
      for (const s of scripts) {
        const t = s.textContent || s.innerText || '';
        const m = t.match(/galleryModeData\s*=\s*(\{[^;]+\})/);
        if (!m) continue;
        try {
          const data = JSON.parse(m[1].replace(/(\w+):/g, '"$1":').replace(/'/g, '"'));
          postId = String(data.postId || '');
          apiUrl = String(data.apiUrl || '');
          nonce = String(data.nonce || '');
        } catch (_) {
          const idm = m[1].match(/postId["']?\s*:\s*["']?(\d+)/);
          const um = m[1].match(/apiUrl["']?\s*:\s*["']([^"']+)/);
          const nm = m[1].match(/nonce["']?\s*:\s*["']([^"']+)/);
          if (idm) postId = idm[1];
          if (um) apiUrl = um[1];
          if (nm) nonce = nm[1];
        }
        if (postId) break;
      }
      if (!postId || !apiUrl) return [];
      const endpoint = apiUrl.endsWith('/') ? apiUrl + postId : apiUrl + '/' + postId;
      const res = await this.http.get(endpoint, {
        headers: nonce ? { 'X-WP-Nonce': nonce } : {},
      });
      if (!res.ok) return [];
      let data;
      try {
        data = typeof res.json === 'function' ? res.json() : JSON.parse(res.body || '{}');
      } catch (_) {
        return [];
      }
      const list = (data && (data.images || data.data || data)) || [];
      if (!Array.isArray(list)) return [];
      return list
        .map((x) => (typeof x === 'string' ? x : x && x.url))
        .filter((u) => /^https?:\/\//i.test(u) && /\.(jpe?g|png|webp)(\?|$)/i.test(u));
    } catch (_) {
      return [];
    }
  },

  _parseId(id) {
    id = String(id || '').replace(/^\/+|\/+$/g, '');
    const m =
      /^(?:https?:\/\/)?((?:[\w-]+\.)?(?:pixibb|pixieugirls)\.com)\/([^/?#]+)/i.exec(
        id
      );
    if (m) return { host: m[1].replace(/^www\./, ''), slug: m[2] };
    if (this._isWorkSlug(id)) return { host: 'cosplay.pixibb.com', slug: id };
    return null;
  },

  async _collectAllImages(id) {
    const parsed = this._parseId(id);
    if (!parsed) throw Park.error('NOT_FOUND', '无效图集 ID');
    const { host, slug } = parsed;
    const base = `https://${host}/${encodeURIComponent(slug)}/`;
    const first = await this._doc(base);

    const h1 =
      first.doc.querySelector('h1.post-main-title, h1.entry-title, h1') ||
      first.doc.querySelector('meta[property="og:title"]');
    const rawTitle = h1
      ? h1.getAttribute?.('content') || Park.html.text(h1)
      : '';
    const totalPhotos = this._photoCountFromText(rawTitle);

    let page1 = this._entryImages(first.doc, first.body);

    // 正文 DOM 图少时再走 gallery API（动漫/AI 大图集）
    if (page1.length < 2) {
      const apiImgs = await this._galleryApiImages(first.doc, first.url);
      if (apiImgs.length) page1 = apiImgs;
    }

    const maxPage = this._maxPage(first.doc, slug);

    const pack = (images) => ({
      images,
      firstDoc: first.doc,
      firstUrl: first.url,
      firstBody: first.body,
      rawTitle,
      totalPhotos,
      maxPage,
      host,
      slug,
    });

    // 1) 优先序号展开：CDN 多为 path-001.jpg … path-N.jpg，一次拼完即可阅读，免翻页
    //    多页图集同样适用（首页已露出连续编号样本即可推全量）
    if (page1.length >= 1 && totalPhotos >= 2) {
      const expanded = this._expandSequential(page1, totalPhotos);
      if (expanded && expanded.length >= Math.max(page1.length, 2)) {
        // 样本覆盖到总张数的大部分，或样本已含连续编号时直接用展开结果
        if (
          expanded.length >= totalPhotos ||
          expanded.length >= page1.length * 2 ||
          maxPage <= 1
        ) {
          return pack(expanded);
        }
      }
    }

    // 2) 单页且已够张：直接返回
    if (maxPage <= 1) {
      if (page1.length >= Math.max(totalPhotos, 2) || page1.length >= 8) {
        return pack(page1);
      }
      const expanded = this._expandSequential(page1, totalPhotos || page1.length);
      if (expanded && expanded.length > page1.length) return pack(expanded);
      return pack(page1);
    }

    // 3) 多页：加大并发翻页（一次最多 8 页），尽快凑齐 URL
    const all = [...page1];
    const seen = new Set(page1);
    const concurrency = 8;

    for (let start = 2; start <= maxPage; start += concurrency) {
      const batch = [];
      for (let p = start; p < start + concurrency && p <= maxPage; p++) {
        batch.push(
          this._doc(`${base}${p}/`)
            .then((r) => this._entryImages(r.doc, r.body))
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
      // 已达到标题声明张数则提前结束
      if (totalPhotos > 0 && all.length >= totalPhotos) break;
      if (added === 0 && start > 2) break;
    }

    all.sort((a, b) => {
      const na = Number((a.match(/-(\d+)\.(?:jpe?g|png|webp)$/i) || [])[1] || 0);
      const nb = Number((b.match(/-(\d+)\.(?:jpe?g|png|webp)$/i) || [])[1] || 0);
      if (na && nb && na !== nb) return na - nb;
      return a.localeCompare(b);
    });

    // 翻页结果仍不足时，用序号补全（样本足够即可）
    if (totalPhotos > all.length && all.length >= 1) {
      const expanded = this._expandSequential(all, totalPhotos);
      if (expanded && expanded.length > all.length) {
        return pack(expanded);
      }
    }

    // 仅提供打包下载、无在线原图的图集：至少返回封面，避免详情「无效结果」
    if (!all.length) {
      const og =
        first.doc.querySelector('meta[property="og:image"]')?.getAttribute('content') ||
        first.doc.querySelector('meta[name="twitter:image"]')?.getAttribute('content') ||
        '';
      const cover = this._abs(first.url, og);
      if (cover) all.push(cover);
    }

    return pack(all);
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
    const conf = this._FEED[key] || this._FEED.cosplay;
    const url = conf.page(page);
    const { doc, url: finalUrl } = await this._doc(url);
    const items =
      key === 'models'
        ? this._listModelsFromDoc(doc, finalUrl)
        : this._listFromDoc(doc, finalUrl);
    return {
      items,
      page,
      hasNext: this._hasNext(doc) || items.length >= (key === 'models' ? 6 : 8),
    };
  },

  async search({ keyword, page = 1 } = {}) {
    keyword = String(keyword || '').trim();
    page = Math.max(1, Math.floor(Number(page)) || 1);
    if (!keyword) return { items: [], page, hasNext: false };

    const q = encodeURIComponent(keyword);
    const url =
      page === 1
        ? `https://hub.pixibb.com/?s=${q}`
        : `https://hub.pixibb.com/page/${page}/?s=${q}`;

    const { doc, url: finalUrl } = await this._doc(url);
    const items = this._listFromDoc(doc, finalUrl);
    return {
      items,
      page,
      hasNext: this._hasNext(doc) && items.length > 0,
    };
  },

  async detail(id) {
    id = String(id || '');

    // 模型主页：章节 = 该模特全部图集（翻页，排除侧栏 Recent Post）
    if (id.startsWith('model:')) {
      const slug = id.slice(6);
      const base = `https://hub.pixibb.com/model/${encodeURIComponent(slug)}/`;
      const first = await this._doc(base);
      const maxPage = Math.min(this._modelMaxPage(first.doc, slug), 30);
      const seen = new Set();
      const albums = [];
      const addAll = (list) => {
        for (const a of list) {
          if (seen.has(a.id)) continue;
          seen.add(a.id);
          albums.push(a);
        }
      };
      addAll(this._modelAlbumsFromDoc(first.doc, first.url));

      for (let start = 2; start <= maxPage; start += 4) {
        const batch = [];
        for (let p = start; p < start + 4 && p <= maxPage; p++) {
          batch.push(
            this._doc(`${base}page/${p}/`)
              .then((r) => this._modelAlbumsFromDoc(r.doc, r.url))
              .catch(() => [])
          );
        }
        const parts = await Promise.all(batch);
        let added = 0;
        for (const list of parts) {
          const before = albums.length;
          addAll(list);
          added += albums.length - before;
        }
        if (!added) break;
      }

      if (!albums.length) throw Park.error('NOT_FOUND', '该模特暂无图集');
      const h1 =
        first.doc.querySelector('h1') ||
        first.doc.querySelector('meta[property="og:title"]');
      const title =
        this._cleanTitle(
          h1 ? h1.getAttribute?.('content') || Park.html.text(h1) : slug
        ) || slug;
      const og =
        first.doc.querySelector('meta[property="og:image"]')?.getAttribute(
          'content'
        ) ||
        albums[0].cover ||
        '';
      const modelCover = this._abs(first.url, og) || albums[0].cover || '';
      // 图包作为关联/系列作品：点击进入该图包自己的详情页（预览网格），
      // 而不是当作章节直接进入阅读器。
      const relatedItems = albums.map((a) => ({
        id: a.id,
        title: a.title || a.id,
        cover: a.cover || modelCover || undefined,
        mediaKind: 'comic',
      }));
      return {
        id,
        title,
        cover: modelCover || undefined,
        url: first.url,
        mediaKind: 'comic',
        pages: albums.length,
        description:
          `共 ${albums.length} 个图包（已翻 ${maxPage} 页）。点击下方关联作品进入图包详情页。`,
        // 模特页本身不提供可阅读章节，避免点封面直接观看
        chapters: null,
        singleChapterId: undefined,
        thumbnails: relatedItems.map((a) => a.cover).filter(Boolean),
        related: relatedItems,
        series: relatedItems,
        relatedSections: [
          { title: '图包列表', items: relatedItems },
        ],
      };
    }

    const {
      images,
      firstDoc,
      firstUrl,
      firstBody,
      rawTitle,
      totalPhotos,
      maxPage,
      host,
      slug,
    } = await this._collectAllImages(id);

    if (!images.length) {
      throw Park.error('PARSE', '未解析到正文图片（可能是纯视频或需会员）');
    }

    const title = this._cleanTitle(rawTitle) || slug;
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
    for (const a of firstDoc.querySelectorAll(
      'a[href*="/tag/"], a.post-cat, .post-cat'
    )) {
      const name = Park.html.text(a).replace(/^#/, '').trim();
      if (name && name.length < 40) tagGroup.tags.push({ name, keyword: name });
    }
    if (tagGroup.tags.length) tags.push(tagGroup);

    return {
      id: `${host}/${slug}`,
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

  _pageItems(images, refererHost) {
    return images.map((url) => ({ url: String(url) }));
  },

  async chapter(id, chapterId) {
    // 兼容：chapter(modelId, albumId) / chapter(albumId) / chapter({id})
    let workId = id;
    let ch = chapterId;
    if (workId && typeof workId === 'object') {
      ch = workId.chapterId || workId.chapter || ch;
      workId = workId.id || workId.workId || '';
    }
    if (ch && typeof ch === 'object') {
      ch = ch.id || ch.chapterId || '';
    }
    workId = String(workId || '');
    ch = ch != null && ch !== '' ? String(ch) : '';

    if (workId.startsWith('model:') && ch) {
      // 兼容旧入口：若仍带章节 id，按图包作品读取
      workId = ch;
    } else if (workId.startsWith('model:') && !ch) {
      throw Park.error(
        'PARSE',
        '请在关联作品/系列中选择图包，进入图包详情后再观看'
      );
    }

    const { images, host } = await this._collectAllImages(workId);
    if (!images.length) throw Park.error('PARSE', '图集图片为空');
    return {
      id: workId,
      pages: this._pageItems(images, host),
    };
  },

  async thumbnails(id) {
    id = String(id || '');
    // 模型页：预览 = 各图集封面，顺序与 chapters 一致；不走图集取图逻辑
    if (id.startsWith('model:')) {
      const detail = await this.detail(id);
      const thumbs = Array.isArray(detail.thumbnails) ? detail.thumbnails : [];
      // 仅预览封面；完整图包请从 related/series 进入详情页
      return { thumbnails: thumbs, hasNext: false };
    }
    const { images } = await this._collectAllImages(id);
    return { thumbnails: images, hasNext: false };
  },
});
