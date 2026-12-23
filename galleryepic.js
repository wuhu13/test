/* galleryepic.uk — HentaiPark gallery source
 * type:comic + category:gallery, chapters:null, thumbnails → 预览网格
 * v1.0.3 — 图片经 Photon 转 PNG（解决 AVIF 无法显示）；修复 Coser 列表
 */
var BASE = 'https://galleryepic.uk';
var MEDIA_HOST = 'static.galleryepic.xyz';
var LANG = 'zh';

/** AVIF 无扩展名直链在多数 Android 解码器上失败；经 i*.wp.com 转为 PNG */
function mediaUrl(uuid, opts) {
  if (!uuid) return '';
  var id = String(uuid).trim().toLowerCase();
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(id)) return '';
  opts = opts || {};
  // 轮询 i0-i3 分散负载
  var n = 0;
  for (var i = 0; i < id.length; i++) n = (n + id.charCodeAt(i)) % 4;
  var q = 'ssl=1';
  if (opts.w) q += '&w=' + opts.w;
  return 'https://i' + n + '.wp.com/' + MEDIA_HOST + '/image/' + id + '?' + q;
}

/** 原始 AVIF 直链（备用） */
function mediaUrlDirect(uuid) {
  if (!uuid) return '';
  var id = String(uuid).trim().toLowerCase();
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(id)) return '';
  return 'https://' + MEDIA_HOST + '/image/' + id;
}

function txt(node) {
  return node ? Park.html.text(node).replace(/\s+/g, ' ').trim() : '';
}

function extractCards(html) {
  var out = [];
  var seen = {};
  var re = /\\"id\\":(\d+),\\"cover\\":\\"([a-f0-9\-]+)\\"/gi;
  var m;
  while ((m = re.exec(html))) {
    var id = m[1];
    if (seen[id]) continue;
    seen[id] = true;
    var chunk = html.substring(m.index, m.index + 3000);
    var photoM = chunk.match(/\\"photo\\":(\d+)/);
    var selfieM = chunk.match(/\\"selfie\\":(\d+)/);
    var coverColM = chunk.match(/\\"coverColumn\\":\\"([a-f0-9\-]+)\\"/i);
    var coserM = chunk.match(/\\"coser\\":\{\\"id\\":\d+,\\"name\\":\\"([^\\"]+)\\"/);
    var charM = chunk.match(/\\"character\\":\\"([^\\"]+)\\"/);
    var photo = photoM ? Number(photoM[1]) : 0;
    var selfie = selfieM ? Number(selfieM[1]) : 0;
    var coser = coserM ? coserM[1] : '';
    var character = charM ? charM[1] : '';
    var title = (coser + (coser && character ? ' ' : '') + character) || ('#' + id);
    if (photo > 0) title += ' ' + photo + 'P';
    if (selfie > 0) title += '+' + selfie + '自拍';
    var coverUuid = (coverColM && coverColM[1]) ? coverColM[1] : m[2];
    out.push({
      id: id,
      title: title,
      cover: mediaUrl(coverUuid, { w: 640 }),
      url: BASE + '/' + LANG + '/cosplay/' + id,
      mediaKind: 'comic'
    });
  }
  if (out.length === 0) {
    var re2 = /\/(?:zh|en)\/cosplay\/(\d+)/g;
    while ((m = re2.exec(html))) {
      if (seen[m[1]]) continue;
      seen[m[1]] = true;
      out.push({
        id: m[1],
        title: '#' + m[1],
        cover: '',
        url: BASE + '/' + LANG + '/cosplay/' + m[1],
        mediaKind: 'comic'
      });
    }
  }
  return out;
}

function extractCosers(html) {
  var out = [];
  var seen = {};
  // /zh/coser/{id}/{page} ... image/{uuid} ... children":["Name"
  var re = /\/zh\/coser\/(\d+)\/\d+\\",\\"target\\":\\"_blank\\".{0,500}?image\/([a-f0-9\-]+).{0,400}?children\\":\[\\"([^\\"]*)\\"/g;
  var m;
  while ((m = re.exec(html))) {
    var id = m[1];
    if (seen[id]) continue;
    seen[id] = true;
    var name = m[3] || ('Coser ' + id);
    out.push({
      id: 'coser:' + id,
      title: name,
      cover: mediaUrl(m[2], { w: 256 }),
      url: BASE + '/' + LANG + '/coser/' + id + '/1',
      mediaKind: 'comic'
    });
  }
  // fallback looser
  if (out.length === 0) {
    re = /\/zh\/coser\/(\d+)\/\d+.{0,600}?image\/([a-f0-9\-]+)/g;
    while ((m = re.exec(html))) {
      if (seen[m[1]]) continue;
      seen[m[1]] = true;
      out.push({
        id: 'coser:' + m[1],
        title: 'Coser ' + m[1],
        cover: mediaUrl(m[2], { w: 256 }),
        url: BASE + '/' + LANG + '/coser/' + m[1] + '/1',
        mediaKind: 'comic'
      });
    }
  }
  return out;
}

function maxPage(html, re) {
  var max = 1;
  var m;
  while ((m = re.exec(html))) {
    var n = Number(m[1]);
    if (n > max) max = n;
  }
  return max;
}

function scrapeImages(html) {
  var out = [];
  var seen = {};
  var re = /static\.galleryepic\.xyz\/image\/([a-f0-9\-]{36})/gi;
  var m;
  while ((m = re.exec(html))) {
    var id = m[1].toLowerCase();
    var prev = html.substring(Math.max(0, m.index - 24), m.index);
    if (/avatar\//i.test(prev)) continue;
    if (seen[id]) continue;
    seen[id] = true;
    out.push(mediaUrl(id));
  }
  return out;
}

function parseDetail(html, id) {
  var marker = '\\"cosplay\\":{\\"id\\":' + id;
  var idx = html.indexOf(marker);
  if (idx < 0) {
    var mm = html.match(new RegExp('\\\\"id\\\\":' + id + ',\\\\"cover\\\\":\\\\"([a-f0-9\\-]+)\\\\"', 'i'));
    if (!mm) return null;
    idx = mm.index;
  }
  var chunk = html.substring(idx, idx + 150000);
  var coverM = chunk.match(/\\"cover\\":\\"([a-f0-9\-]+)\\"/i);
  var coverColM = chunk.match(/\\"coverColumn\\":\\"([a-f0-9\-]+)\\"/i);
  var photoM = chunk.match(/\\"photo\\":(\d+)/);
  var selfieM = chunk.match(/\\"selfie\\":(\d+)/);
  var sizeM = chunk.match(/\\"size\\":(\d+)/);
  var images = [];
  var imgM = chunk.match(/\\"images\\":\[((?:\\"[a-f0-9\-]+\\",?)*)\]/i);
  if (imgM) {
    var ids = imgM[1].match(/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}/gi) || [];
    var seen = {};
    for (var i = 0; i < ids.length; i++) {
      var u = ids[i].toLowerCase();
      if (seen[u]) continue;
      seen[u] = true;
      images.push(mediaUrl(u));
    }
  }
  var cosers = [];
  var coserRe = /\\"coser\\":\{\\"id\\":\d+,\\"name\\":\\"([^\\"]+)\\"/g;
  var cm;
  while ((cm = coserRe.exec(chunk))) {
    if (cosers.indexOf(cm[1]) < 0) cosers.push(cm[1]);
  }
  var characters = [];
  var charRe = /\\"character\\":\\"([^\\"]+)\\"/g;
  var ch;
  while ((ch = charRe.exec(chunk))) {
    if (characters.indexOf(ch[1]) < 0) characters.push(ch[1]);
  }
  var parodyM = chunk.match(/\\"parody\\":\\"([^\\"]+)\\"/);
  return {
    cover: mediaUrl((coverColM && coverColM[1]) || (coverM && coverM[1]), { w: 640 }),
    photo: photoM ? Number(photoM[1]) : 0,
    selfie: selfieM ? Number(selfieM[1]) : 0,
    sizeMb: sizeM ? Number(sizeM[1]) : 0,
    images: images,
    cosers: cosers,
    characters: characters,
    parody: parodyM ? parodyM[1] : ''
  };
}

var IMG_HEADERS = {
  Referer: 'https://galleryepic.uk/',
  Accept: 'image/png,image/webp,image/jpeg,image/avif,image/*,*/*;q=0.8'
};

Park.register({
  key: 'galleryepic',
  name: 'Gallery Epic',
  version: '1.0.3',
  minAppVersion: '0.9.2',
  type: 'comic',
  category: 'gallery',
  description: 'Gallery Epic Cosplay/写真。图片经 Photon 转 PNG 兼容 Android。',
  homepage: BASE + '/' + LANG,
  domains: [
    'galleryepic.uk',
    'www.galleryepic.uk',
    'static.galleryepic.xyz',
    'i0.wp.com',
    'i1.wp.com',
    'i2.wp.com',
    'i3.wp.com'
  ],
  language: 'zh',
  network: { mode: 'browser', origin: BASE, vpnHint: true },
  imageHeaders: IMG_HEADERS,
  browseLayout: 'grid',
  defaultFeed: 'newest',
  feeds: [
    { key: 'newest', label: '最新图集' },
    { key: 'cosers', label: 'Coser 列表' }
  ],
  searchHint: '作品数字 ID 或 Coser 名',
  linkPatterns: [
    'galleryepic\\.uk/(?:zh|en)/cosplay/(\\d+)',
    'galleryepic\\.uk/cosplay/(\\d+)'
  ],
  idPattern: '^[\\w:]+$',
  BASE: BASE,

  async getDoc(url) {
    var response = await this.http.get(url);
    if (!response.ok) {
      if (response.status === 404) throw Park.error('NOT_FOUND', '页面不存在');
      throw Park.error('HTTP', '请求失败：' + response.status, { status: response.status });
    }
    if (!response.body) throw Park.error('PARSE', '页面为空');
    return { html: response.body, doc: Park.html.parse(response.body) };
  },

  async feed(key, opts) {
    opts = opts || {};
    var page = Math.max(1, Math.floor(Number(opts.page) || 1));

    if (key === 'cosers') {
      var url = BASE + '/' + LANG + '/cosers/' + page;
      var pack = await this.getDoc(url);
      var items = extractCosers(pack.html);
      var maxP = maxPage(pack.html, /\/(?:zh|en)\/cosers\/(\d+)/g);
      return { items: items, page: page, hasNext: maxP > page || items.length >= 15 };
    }

    var listUrl = BASE + '/' + LANG + '/cosplays/' + page;
    var pack2 = await this.getDoc(listUrl);
    var items2 = extractCards(pack2.html);
    var maxP2 = maxPage(pack2.html, /\/(?:zh|en)\/cosplays\/(\d+)/g);
    return {
      items: items2,
      page: page,
      hasNext: maxP2 > page || items2.length >= 20
    };
  },

  async search(opts) {
    opts = opts || {};
    var q = String(opts.keyword || '').trim();
    var page = Math.max(1, Math.floor(Number(opts.page) || 1));
    if (!q) return { items: [], page: page, hasNext: false };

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

    var items = [];
    var seen = {};
    var ql = q.toLowerCase();
    var i;
    for (i = 1; i <= 5 && items.length < 40; i++) {
      try {
        var pack = await this.getDoc(BASE + '/' + LANG + '/cosers/' + i);
        var list = extractCosers(pack.html);
        for (var j = 0; j < list.length; j++) {
          var c = list[j];
          if (c.title.toLowerCase().indexOf(ql) < 0) continue;
          if (seen[c.id]) continue;
          seen[c.id] = true;
          items.push(c);
        }
      } catch (e2) {
        break;
      }
    }
    if (items.length < 10) {
      for (i = 1; i <= 2; i++) {
        try {
          var pack2 = await this.getDoc(BASE + '/' + LANG + '/cosplays/' + i);
          var cards = extractCards(pack2.html);
          for (var k = 0; k < cards.length; k++) {
            var card = cards[k];
            if (card.title.toLowerCase().indexOf(ql) < 0) continue;
            if (seen[card.id]) continue;
            seen[card.id] = true;
            items.push(card);
          }
        } catch (e3) {
          break;
        }
      }
    }
    var start = (page - 1) * 24;
    return {
      items: items.slice(start, start + 24),
      page: page,
      hasNext: start + 24 < items.length
    };
  },

  async detail(id) {
    var raw = String(id || '').trim();
    if (!raw) throw Park.error('NOT_FOUND', '作品标识无效');

    if (raw.indexOf('coser:') === 0) {
      var coserId = raw.substring(6);
      var url = BASE + '/' + LANG + '/coser/' + coserId + '/1';
      var pack = await this.getDoc(url);
      var albums = extractCards(pack.html);
      var title = txt(pack.doc.querySelector('h1')) || txt(pack.doc.querySelector('title')) || ('Coser ' + coserId);
      title = title.replace(/\s*\|\s*Gallery Epic\s*$/i, '').trim();
      return {
        id: raw,
        title: title,
        cover: albums.length ? albums[0].cover : '',
        url: url,
        pages: albums.length,
        description: '共 ' + albums.length + ' 套图集',
        authors: [],
        chapters: null,
        thumbnails: albums.map(function (a) { return a.cover; }).filter(Boolean)
      };
    }

    if (!/^\d+$/.test(raw)) throw Park.error('NOT_FOUND', '作品 ID 无效');

    var pageUrl = BASE + '/' + LANG + '/cosplay/' + raw;
    var pack2 = await this.getDoc(pageUrl);
    var meta = parseDetail(pack2.html, raw);
    var images = (meta && meta.images && meta.images.length) ? meta.images : scrapeImages(pack2.html);
    if (!images.length) throw Park.error('PARSE', '未解析到图集图片');

    var title = txt(pack2.doc.querySelector('h1'));
    if (!title && meta) {
      title = ((meta.cosers[0] || '') + ' ' + (meta.characters[0] || '')).trim() || raw;
    }
    if (!title) title = raw;
    title = title.replace(/\s*\|\s*Gallery Epic\s*$/i, '').trim();

    var desc = '';
    if (meta) {
      var parts = [];
      if (meta.photo) parts.push(meta.photo + ' 张照片');
      if (meta.selfie) parts.push(meta.selfie + ' 张自拍');
      if (meta.sizeMb) {
        parts.push(meta.sizeMb >= 1024 ? (meta.sizeMb / 1024).toFixed(2) + ' GB' : meta.sizeMb + ' MB');
      }
      if (meta.parody) parts.push(meta.parody);
      desc = parts.join(' · ');
    }

    return {
      id: raw,
      title: title,
      cover: (meta && meta.cover) || images[0],
      url: pageUrl,
      pages: images.length,
      description: desc,
      authors: (meta && meta.cosers) || [],
      chapters: null,
      thumbnails: images.slice()
    };
  },

  async chapter(id) {
    var raw = String(id || '').trim();
    if (!raw || raw.indexOf('coser:') === 0) {
      throw Park.error('PARSE', '请打开具体图集进行阅读');
    }
    if (!/^\d+$/.test(raw)) throw Park.error('NOT_FOUND', '作品 ID 无效');

    var pageUrl = BASE + '/' + LANG + '/cosplay/' + raw;
    var pack = await this.getDoc(pageUrl);
    var meta = parseDetail(pack.html, raw);
    var images = (meta && meta.images && meta.images.length) ? meta.images : scrapeImages(pack.html);
    if (!images.length) throw Park.error('PARSE', '未解析到图集图片');

    return {
      pages: images.map(function (u) {
        return {
          url: u,
          headers: {
            Referer: 'https://galleryepic.uk/',
            Accept: 'image/png,image/webp,image/jpeg,image/*,*/*;q=0.8'
          }
        };
      })
    };
  },

  async thumbnails(id, page) {
    var raw = String(id || '').trim();
    if (!raw || raw.indexOf('coser:') === 0 || !/^\d+$/.test(raw)) {
      return { thumbnails: [], hasNext: false };
    }
    var pageUrl = BASE + '/' + LANG + '/cosplay/' + raw;
    var pack = await this.getDoc(pageUrl);
    var meta = parseDetail(pack.html, raw);
    var images = (meta && meta.images && meta.images.length) ? meta.images : scrapeImages(pack.html);
    var p = Math.max(1, Math.floor(Number(page) || 1));
    var size = 40;
    var start = (p - 1) * size;
    var slice = images.slice(start, start + size);
    return {
      thumbnails: slice.map(function (u) { return { url: u }; }),
      hasNext: start + size < images.length
    };
  },

  async random() {
    var result = await this.feed('newest', { page: 1 });
    if (!result.items.length) throw Park.error('NOT_FOUND', '暂时没有可用作品');
    return result.items[Math.floor(Math.random() * result.items.length)].id;
  }
});
