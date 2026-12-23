/* 042l.com 萌萝社 — HentaiPark gallery source
 * 对齐 CosplayTele / xxcosplay：type comic + category gallery
 * chapters: null + thumbnails → 详情预览网格
 * v1.0.0
 */
var BASE = 'https://042l.com';

function txt(node) {
  return node ? Park.html.text(node).replace(/\s+/g, ' ').trim() : '';
}

function abs(value, base) {
  base = base || BASE;
  if (!value) return '';
  try {
    var u = new URL(String(value).trim(), base);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return '';
    if (u.protocol === 'http:') u.protocol = 'https:';
    return u.href;
  } catch (e) {
    return '';
  }
}

function postInfo(value) {
  try {
    var u = new URL(value, BASE);
    var host = u.hostname.replace(/^www\./, '');
    if (host !== '042l.com') return null;
    var m = u.pathname.match(/\/mts\/(\d+)(?:\.html)?/i);
    if (!m) return null;
    return { id: m[1] };
  } catch (e) {
    return null;
  }
}

function isContentImage(url) {
  if (!url || !/^https?:\/\//i.test(url)) return false;
  if (/logo|avatar|icon|sprite|emoji|qrcode|button|banner/i.test(url)) return false;
  if (/\/zb_users\/theme\//i.test(url)) return false;
  // 正文图 CDN 或站点 thumbs / 其他图床
  if (/tpimg\.xyz|042l\.com\/zb_users\/upload|\/upload\//i.test(url)) return true;
  if (/\.(jpe?g|png|webp|gif)(?:[?#]|$)/i.test(url) && !/\/thumbs\//i.test(url)) {
    if (/042l\.com|tpimg/i.test(url)) return true;
  }
  // thumbs 仅作封面可接受
  if (/\/thumbs\//i.test(url) && /042l\.com/i.test(url)) return true;
  return /tpimg\.xyz/i.test(url);
}

function isFullImage(url) {
  if (!url) return false;
  if (/\/thumbs\//i.test(url)) return false;
  if (/logo|avatar|icon|sprite/i.test(url)) return false;
  if (/\/zb_users\/theme\//i.test(url)) return false;
  return /tpimg\.xyz|\/upload\//i.test(url) ||
    (/\.(jpe?g|png|webp)(?:[?#]|$)/i.test(url) && /tpimg|042l\.com/i.test(url));
}

/** 列表卡片 */
function extractCards(doc, html) {
  var out = [];
  var seen = {};

  // 优先 li.lpost 结构
  var nodes = doc.querySelectorAll('li.lpost, .lpost, .list-img');
  var i, a, img, href, info, title, cover, id;

  for (i = 0; i < nodes.length; i++) {
    a = nodes[i].querySelector('a[href*="/mts/"]') || (nodes[i].tagName === 'A' ? nodes[i] : null);
    if (!a) {
      // list-img 父级找 a
      var parent = nodes[i].parentElement;
      if (parent) a = parent.querySelector('a[href*="/mts/"]');
    }
    if (!a) continue;
    href = a.getAttribute('href') || a.href || '';
    info = postInfo(href);
    if (!info || seen[info.id]) continue;
    seen[info.id] = true;
    img = nodes[i].querySelector('img') || a.querySelector('img');
    cover = abs(img && (img.getAttribute('src') || img.getAttribute('data-src')), BASE);
    title = (img && img.getAttribute('alt')) || '';
    var h2 = nodes[i].querySelector('h2 a, h2, .list-content a');
    if (!title && h2) title = txt(h2);
    if (!title) title = txt(a);
    title = title.replace(/\s+/g, ' ').trim() || ('#' + info.id);
    out.push({
      id: info.id,
      title: title,
      cover: cover || '',
      url: BASE + '/mts/' + info.id + '.html',
      mediaKind: 'comic'
    });
  }

  // 兜底：所有 /mts/id.html 链接
  if (out.length < 3) {
    var as = doc.querySelectorAll('a[href*="/mts/"]');
    for (i = 0; i < as.length; i++) {
      href = as[i].getAttribute('href') || '';
      info = postInfo(href);
      if (!info || seen[info.id]) continue;
      img = as[i].querySelector('img');
      if (!img && as[i].parentElement) {
        img = as[i].parentElement.querySelector('img');
      }
      // 跳过无图导航
      if (!img && !/lpost|list-img|post/i.test(as[i].parentElement && as[i].parentElement.className || '')) {
        continue;
      }
      seen[info.id] = true;
      cover = abs(img && (img.getAttribute('src') || img.getAttribute('data-src')), BASE);
      title = (img && img.getAttribute('alt')) || txt(as[i]) || ('#' + info.id);
      out.push({
        id: info.id,
        title: title.replace(/\s+/g, ' ').trim(),
        cover: cover || '',
        url: BASE + '/mts/' + info.id + '.html',
        mediaKind: 'comic'
      });
    }
  }

  // 再兜底：正则扫 HTML
  if (out.length < 3 && html) {
    var re = /href="(?:https?:\/\/042l\.com)?\/mts\/(\d+)\.html"/gi;
    var m;
    while ((m = re.exec(html))) {
      id = m[1];
      if (seen[id]) continue;
      seen[id] = true;
      out.push({
        id: id,
        title: '#' + id,
        cover: '',
        url: BASE + '/mts/' + id + '.html',
        mediaKind: 'comic'
      });
    }
  }
  return out;
}

function maxListPage(html, cat) {
  // fulicos_238.html
  var re = new RegExp('/' + cat + '_(\\d+)\\.html', 'gi');
  var max = 1;
  var m;
  while ((m = re.exec(html))) {
    var n = Number(m[1]);
    if (n > max) max = n;
  }
  return max;
}

function extractGalleryImages(doc, html) {
  var out = [];
  var seen = {};
  function add(raw) {
    var u = abs(raw, BASE);
    if (!u || !isFullImage(u)) return;
    if (seen[u]) return;
    seen[u] = true;
    out.push(u);
  }

  // lightbox data-src
  var nodes = doc.querySelectorAll('[data-src], [data-original], a[href]');
  var i;
  for (i = 0; i < nodes.length; i++) {
    add(nodes[i].getAttribute('data-src'));
    add(nodes[i].getAttribute('data-original'));
    var href = nodes[i].getAttribute('href') || '';
    if (/\.(jpe?g|png|webp)(?:[?#]|$)/i.test(href) || /tpimg/i.test(href)) add(href);
  }
  var imgs = doc.querySelectorAll('img');
  for (i = 0; i < imgs.length; i++) {
    add(imgs[i].getAttribute('data-src'));
    add(imgs[i].getAttribute('data-original'));
    add(imgs[i].getAttribute('src'));
  }

  // 正则兜底
  if (html) {
    var re = /(?:data-src|data-original|src|href)="(https?:\/\/[^"]+)"/gi;
    var m;
    while ((m = re.exec(html))) add(m[1]);
    re = /https?:\/\/mt\.tpimg\.xyz\/[^"'\\\s<>]+/gi;
    while ((m = re.exec(html))) add(m[0]);
  }
  return out;
}

function maxDetailPage(html) {
  var max = 1;
  var re = /[?&]page=(\d+)/gi;
  var m;
  while ((m = re.exec(html))) {
    var n = Number(m[1]);
    if (n > max) max = n;
  }
  return max;
}

Park.register({
  key: 'ml042l',
  name: '萌萝社042L',
  version: '1.0.0',
  minAppVersion: '0.9.2',
  type: 'comic',
  category: 'gallery',
  description: '萌萝社 042l.com Cosplay/写真图集。官方 gallery 预览（chapters:null + thumbnails）。',
  homepage: BASE + '/',
  domains: ['042l.com', 'www.042l.com', 'mt.tpimg.xyz', 'tpimg.xyz'],
  language: 'zh',
  network: { mode: 'browser', origin: BASE, vpnHint: true },
  imageHeaders: {
    Referer: BASE + '/',
    Accept: 'image/webp,image/jpeg,image/png,image/*,*/*;q=0.8'
  },
  browseLayout: 'grid',
  defaultFeed: 'newest',
  feeds: [
    { key: 'newest', label: '最新更新' },
    { key: 'fulicos', label: '福利COS' },
    { key: 'luolicos', label: '萝莉COS' },
    { key: 'wanghongxilie', label: '网红系列' },
    { key: 'miaotangyinghua', label: '喵糖映画' },
    { key: 'senluocaituan', label: '森萝财团' },
    { key: 'tuwanyinghua', label: '兔玩映画' }
  ],
  searchHint: '本站列表浏览为主',
  linkPatterns: ['042l\\.com/mts/(\\d+)'],
  idPattern: '^\\d+$',
  BASE: BASE,

  async getDoc(url) {
    var response = await this.http.get(url);
    if (!response.ok) {
      if (response.status === 404) throw Park.error('NOT_FOUND', '页面不存在');
      throw Park.error('HTTP', '请求失败：' + response.status, { status: response.status });
    }
    if (!response.body) throw Park.error('PARSE', '页面为空');
    var html = typeof response.body === 'string' ? response.body : String(response.body);
    return { html: html, doc: Park.html.parse(html) };
  },

  catPath: function (key, page) {
    var cat = key === 'newest' ? '' : key;
    if (key === 'newest') {
      return page <= 1 ? BASE + '/' : BASE + '/fulicos_' + page + '.html';
    }
    if (page <= 1) return BASE + '/' + cat + '.html';
    return BASE + '/' + cat + '_' + page + '.html';
  },

  async feed(key, opts) {
    opts = opts || {};
    var page = Math.max(1, Math.floor(Number(opts.page) || 1));
    var url;
    if (key === 'newest') {
      url = page <= 1 ? BASE + '/' : BASE + '/fulicos_' + page + '.html';
    } else {
      url = this.catPath(key, page);
    }
    var pack = await this.getDoc(url);
    var items = extractCards(pack.doc, pack.html);
    var cat = key === 'newest' ? 'fulicos' : key;
    var maxP = maxListPage(pack.html, cat);
    var hasNext = page < maxP || items.length >= 8;
    return { items: items, page: page, hasNext: hasNext };
  },

  async search(opts) {
    opts = opts || {};
    var q = String(opts.keyword || '').trim();
    var page = Math.max(1, Math.floor(Number(opts.page) || 1));
    if (!q) return { items: [], page: page, hasNext: false };

    // 数字 ID 直达
    if (/^\d+$/.test(q)) {
      try {
        var d = await this.detail(q);
        return {
          items: [{ id: d.id, title: d.title, cover: d.cover, url: d.url, mediaKind: 'comic' }],
          page: 1,
          hasNext: false
        };
      } catch (e) {
        return { items: [], page: 1, hasNext: false };
      }
    }

    // 简单：在最新几页里过滤标题
    var items = [];
    var seen = {};
    var p;
    for (p = 1; p <= 5 && items.length < 30; p++) {
      try {
        var res = await this.feed('newest', { page: p });
        for (var i = 0; i < res.items.length; i++) {
          var it = res.items[i];
          if (seen[it.id]) continue;
          if (it.title.toLowerCase().indexOf(q.toLowerCase()) < 0) continue;
          seen[it.id] = true;
          items.push(it);
        }
      } catch (e2) {
        break;
      }
    }
    var start = (page - 1) * 20;
    return {
      items: items.slice(start, start + 20),
      page: page,
      hasNext: start + 20 < items.length
    };
  },

  async loadAllImages(id) {
    // 优先 page=all
    var urlAll = BASE + '/mts/' + id + '.html?page=all';
    var pack = await this.getDoc(urlAll);
    var images = extractGalleryImages(pack.doc, pack.html);

    // 若偏少，按分页抓取合并
    var maxP = maxDetailPage(pack.html);
    if (images.length < 3 || (maxP > 1 && images.length < maxP)) {
      var seen = {};
      var i;
      for (i = 0; i < images.length; i++) seen[images[i]] = true;
      var p;
      var limit = Math.min(maxP || 1, 40);
      if (limit < 2) limit = Math.max(limit, 6);
      for (p = 1; p <= limit; p++) {
        try {
          var u = BASE + '/mts/' + id + '.html' + (p > 1 ? '?page=' + p : '');
          var pk = await this.getDoc(u);
          if (p === 1) {
            var mp = maxDetailPage(pk.html);
            if (mp > limit) limit = Math.min(mp, 40);
          }
          var imgs = extractGalleryImages(pk.doc, pk.html);
          for (i = 0; i < imgs.length; i++) {
            if (seen[imgs[i]]) continue;
            seen[imgs[i]] = true;
            images.push(imgs[i]);
          }
        } catch (e) {
          break;
        }
      }
    }
    return { images: images, html: pack.html, doc: pack.doc };
  },

  async detail(id) {
    var raw = String(id || '').trim();
    if (!/^\d+$/.test(raw)) throw Park.error('NOT_FOUND', '作品 ID 无效');

    var loaded = await this.loadAllImages(raw);
    var images = loaded.images;
    if (!images.length) throw Park.error('PARSE', '未解析到图集图片');

    var title = txt(loaded.doc.querySelector('h1'));
    if (!title) {
      var t = txt(loaded.doc.querySelector('title'));
      title = t.replace(/\s*[-–|].*萌萝社.*$/i, '').replace(/-第\d+页/g, '').replace(/-全文/g, '').trim();
    }
    if (!title) title = '#' + raw;

    var cover = images[0];
    var og = loaded.doc.querySelector('meta[property="og:image"]');
    if (og && og.getAttribute('content')) cover = abs(og.getAttribute('content'), BASE) || cover;

    return {
      id: raw,
      title: title,
      cover: cover,
      url: BASE + '/mts/' + raw + '.html',
      pages: images.length,
      description: '',
      authors: [],
      chapters: null,
      thumbnails: images.slice()
    };
  },

  async chapter(id) {
    var raw = String(id || '').trim();
    if (!/^\d+$/.test(raw)) throw Park.error('NOT_FOUND', '作品 ID 无效');
    var loaded = await this.loadAllImages(raw);
    if (!loaded.images.length) throw Park.error('PARSE', '未解析到图集图片');
    return {
      pages: loaded.images.map(function (u) {
        return {
          url: u,
          headers: {
            Referer: BASE + '/',
            Accept: 'image/webp,image/jpeg,image/png,image/*,*/*;q=0.8'
          }
        };
      })
    };
  },

  async thumbnails(id, page) {
    var raw = String(id || '').trim();
    if (!/^\d+$/.test(raw)) return { thumbnails: [], hasNext: false };
    var loaded = await this.loadAllImages(raw);
    var p = Math.max(1, Math.floor(Number(page) || 1));
    var size = 40;
    var start = (p - 1) * size;
    var slice = loaded.images.slice(start, start + size);
    return {
      thumbnails: slice.map(function (u) { return { url: u }; }),
      hasNext: start + size < loaded.images.length
    };
  },

  async random() {
    var result = await this.feed('newest', { page: 1 });
    if (!result.items.length) throw Park.error('NOT_FOUND', '暂时没有可用作品');
    return result.items[Math.floor(Math.random() * result.items.length)].id;
  }
});
