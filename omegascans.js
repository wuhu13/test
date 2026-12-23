/* omegascans.org — HentaiPark comic source (本子)
 * API: https://api.omegascans.org
 * v1.0.1 — 修复章节阅读「无效结果」：兼容 ID、JSON、付费墙、HTML 兜底
 */
var BASE = 'https://omegascans.org';
var API = 'https://api.omegascans.org';

function abs(url) {
  if (!url) return '';
  var s = String(url).trim();
  if (!s) return '';
  if (s.indexOf('//') === 0) s = 'https:' + s;
  if (s.indexOf('http') !== 0) return '';
  return s;
}

function itemFromSeries(s) {
  if (!s || !s.series_slug) return null;
  return {
    id: String(s.series_slug),
    title: s.title || s.series_slug,
    cover: abs(s.thumbnail),
    url: BASE + '/series/' + s.series_slug,
    mediaKind: 'comic'
  };
}

/** 解析章节 ID → { seriesSlug, chapterSlug } */
function parseChapterId(id) {
  var raw = String(id || '').trim();
  if (!raw) return null;
  try {
    raw = decodeURIComponent(raw);
  } catch (e) {}
  raw = raw.replace(/^series\//, '');

  // series-slug/chapter-slug 或 series-slug|chapter-slug 或 series-slug#chapter-slug
  var sep = -1;
  var ch = '';
  if (raw.indexOf('/') >= 0) {
    sep = raw.indexOf('/');
    ch = raw.substring(sep + 1);
  } else if (raw.indexOf('|') >= 0) {
    sep = raw.indexOf('|');
    ch = raw.substring(sep + 1);
  } else if (raw.indexOf('#') >= 0) {
    sep = raw.indexOf('#');
    ch = raw.substring(sep + 1);
  } else {
    return null;
  }
  var seriesSlug = raw.substring(0, sep).trim();
  var chapterSlug = ch.trim().replace(/^chapter\//, '');
  if (!seriesSlug || !chapterSlug) return null;
  return { seriesSlug: seriesSlug, chapterSlug: chapterSlug };
}

function safeJson(body) {
  if (body == null) return null;
  if (typeof body === 'object') return body;
  var s = String(body).trim();
  if (!s) return null;
  try {
    return JSON.parse(s);
  } catch (e) {
    return null;
  }
}

function extractImagesFromChapterData(ch) {
  if (!ch) return [];
  var images = [];
  var data = ch.chapter_data;
  if (data && typeof data === 'object' && Array.isArray(data.images)) {
    images = data.images;
  } else if (typeof data === 'string') {
    try {
      var parsed = JSON.parse(data);
      if (parsed && Array.isArray(parsed.images)) images = parsed.images;
    } catch (e) {}
  }
  if (!images.length && Array.isArray(ch.images)) images = ch.images;
  var out = [];
  for (var i = 0; i < images.length; i++) {
    var u = abs(images[i]);
    if (u) out.push(u);
  }
  return out;
}

function scrapeChapterImages(html) {
  if (!html) return [];
  var out = [];
  var seen = {};
  var re = /https:\/\/media\.omegascans\.org\/[^"'\\\s<>]+?\.(?:jpe?g|png|webp)/gi;
  var m;
  while ((m = re.exec(html))) {
    var u = m[0].replace(/\\+$/, '');
    // skip covers/thumbs in unrelated folders when possible — keep upload pages
    if (seen[u]) continue;
    seen[u] = true;
    out.push(u);
  }
  // Prefer pages under /uploads/series/
  var uploads = [];
  for (var i = 0; i < out.length; i++) {
    if (out[i].indexOf('/uploads/series/') >= 0) uploads.push(out[i]);
  }
  return uploads.length ? uploads : out;
}

var IMG_HEADERS = {
  Referer: BASE + '/',
  Accept: 'image/webp,image/jpeg,image/png,image/*,*/*;q=0.8'
};

Park.register({
  key: 'omegascans',
  name: 'Omega Scans',
  version: '1.0.1',
  minAppVersion: '0.9.2',
  type: 'comic',
  category: 'manga',
  description: 'Omega Scans 高清漫画。API 直连；付费章节会提示。',
  homepage: BASE + '/',
  domains: [
    'omegascans.org',
    'www.omegascans.org',
    'api.omegascans.org',
    'media.omegascans.org'
  ],
  language: 'en',
  network: { mode: 'browser', origin: BASE, vpnHint: true },
  imageHeaders: IMG_HEADERS,
  browseLayout: 'grid',
  defaultFeed: 'newest',
  feeds: [
    { key: 'newest', label: '最新更新' },
    { key: 'popular', label: '热门' }
  ],
  searchHint: '搜索作品标题',
  linkPatterns: ['omegascans\\.org/series/([^/]+)(?:/([^/]+))?'],
  idPattern: '^[\\w\\-./|%]+$',
  BASE: BASE,

  async apiGet(path) {
    var url = path.indexOf('http') === 0 ? path : API + path;
    var response = await this.http.get(url);
    if (!response) throw Park.error('HTTP', '无响应');
    if (!response.ok) {
      if (response.status === 401) throw Park.error('AUTH', '需要登录或章节未解锁');
      if (response.status === 404) throw Park.error('NOT_FOUND', '资源不存在');
      throw Park.error('HTTP', '请求失败：' + response.status, { status: response.status });
    }
    var data = safeJson(response.body);
    if (data == null) throw Park.error('PARSE', 'JSON 解析失败');
    return data;
  },

  async feed(key, opts) {
    opts = opts || {};
    var page = Math.max(1, Math.floor(Number(opts.page) || 1));
    var orderBy = key === 'popular' ? 'total_views' : 'latest';
    var path =
      '/query?series_type=Comic&page=' +
      page +
      '&per_page=12&order=desc&orderBy=' +
      encodeURIComponent(orderBy);
    var data = await this.apiGet(path);
    var list = data.data || [];
    var meta = data.meta || {};
    var items = [];
    for (var i = 0; i < list.length; i++) {
      var it = itemFromSeries(list[i]);
      if (it) items.push(it);
    }
    var last = Number(meta.last_page) || 1;
    return { items: items, page: page, hasNext: page < last };
  },

  async search(opts) {
    opts = opts || {};
    var q = String(opts.keyword || '').trim();
    var page = Math.max(1, Math.floor(Number(opts.page) || 1));
    if (!q) return { items: [], page: page, hasNext: false };

    if (/^[\w\-]+$/.test(q)) {
      try {
        var s = await this.apiGet('/series/' + encodeURIComponent(q));
        if (s && s.series_slug) {
          return { items: [itemFromSeries(s)], page: 1, hasNext: false };
        }
      } catch (e) {}
    }

    var path =
      '/query?query_string=' +
      encodeURIComponent(q) +
      '&series_type=Comic&page=' +
      page +
      '&per_page=12';
    var data = await this.apiGet(path);
    var list = data.data || [];
    var meta = data.meta || {};
    var items = [];
    for (var i = 0; i < list.length; i++) {
      var it = itemFromSeries(list[i]);
      if (it) items.push(it);
    }
    var last = Number(meta.last_page) || 1;
    return { items: items, page: page, hasNext: page < last };
  },

  async detail(id) {
    var raw = String(id || '').trim();
    if (!raw) throw Park.error('NOT_FOUND', '作品标识无效');
    try {
      raw = decodeURIComponent(raw);
    } catch (e) {}

    var slash = raw.indexOf('/');
    if (slash < 0) slash = raw.indexOf('|');
    if (slash < 0) slash = raw.indexOf('#');
    var slug = slash >= 0 ? raw.substring(0, slash) : raw;
    slug = slug.replace(/^series\//, '').trim();
    if (!slug) throw Park.error('NOT_FOUND', '作品标识无效');

    var series = await this.apiGet('/series/' + encodeURIComponent(slug));
    if (!series || !series.series_slug) throw Park.error('NOT_FOUND', '作品不存在');

    var chaptersRaw = [];
    try {
      chaptersRaw = await this.apiGet('/chapter/all/' + encodeURIComponent(slug));
    } catch (e) {
      chaptersRaw = [];
    }
    if (!Array.isArray(chaptersRaw)) chaptersRaw = [];

    var ordered = chaptersRaw.slice().reverse();
    var chapters = [];
    for (var i = 0; i < ordered.length; i++) {
      var c = ordered[i];
      if (!c || !c.chapter_slug) continue;
      var title = c.chapter_name || c.chapter_slug;
      if (c.chapter_title) title += ' · ' + c.chapter_title;
      var price = Number(c.price) || 0;
      if (price > 0) title += ' 🔒';
      chapters.push({
        id: series.series_slug + '/' + c.chapter_slug,
        title: title,
        cover: abs(c.chapter_thumbnail) || ''
      });
    }

    var authors = [];
    if (series.author) authors.push(String(series.author));
    if (series.studio && authors.indexOf(String(series.studio)) < 0) {
      authors.push(String(series.studio));
    }

    var tags = [];
    if (Array.isArray(series.tags)) {
      for (var t = 0; t < series.tags.length; t++) {
        if (series.tags[t] && series.tags[t].name) tags.push(series.tags[t].name);
      }
    }

    var desc = series.description || '';
    if (series.status) desc = (desc ? desc + '\n' : '') + '状态：' + series.status;
    if (series.meta && series.meta.chapters_count) {
      desc += (desc ? '\n' : '') + '章节：' + series.meta.chapters_count;
    }
    desc += (desc ? '\n' : '') + '免费章节可直接阅读；带 🔒 的为付费章节。';

    return {
      id: series.series_slug,
      title: series.title || series.series_slug,
      cover: abs(series.thumbnail),
      url: BASE + '/series/' + series.series_slug,
      description: desc,
      authors: authors,
      tags: tags,
      chapters: chapters,
      pages: chapters.length
    };
  },

  async chapter(id) {
    var parsed = parseChapterId(id);
    if (!parsed) {
      throw Park.error('PARSE', '章节 ID 无效：' + String(id || ''));
    }
    var seriesSlug = parsed.seriesSlug;
    var chapterSlug = parsed.chapterSlug;

    var images = [];
    var paywalled = false;

    // 1) API
    try {
      var data = await this.apiGet(
        '/chapter/' + encodeURIComponent(seriesSlug) + '/' + encodeURIComponent(chapterSlug)
      );
      if (data && data.paywall) {
        paywalled = true;
      } else {
        var ch = (data && data.chapter) || data;
        images = extractImagesFromChapterData(ch);
      }
    } catch (e) {
      // fall through to HTML
    }

    // 2) HTML 兜底
    if (!images.length && !paywalled) {
      try {
        var pageUrl = BASE + '/series/' + seriesSlug + '/' + chapterSlug;
        var response = await this.http.get(pageUrl);
        if (response && response.ok && response.body) {
          var html =
            typeof response.body === 'string' ? response.body : String(response.body);
          images = scrapeChapterImages(html);
        }
      } catch (e2) {}
    }

    if (paywalled && !images.length) {
      throw Park.error('AUTH', '付费章节，需在官网解锁后阅读');
    }
    if (!images.length) {
      throw Park.error('PARSE', '未解析到图片（可能未解锁或接口变更）');
    }

    return {
      pages: images.map(function (u) {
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

  async random() {
    var result = await this.feed('newest', { page: 1 });
    if (!result.items.length) throw Park.error('NOT_FOUND', '暂时没有可用作品');
    return result.items[Math.floor(Math.random() * result.items.length)].id;
  }
});
