/* omegascans.org — HentaiPark comic source (本子)
 * v1.0.2 — 章节 ID 改用 __ 分隔；优先官网 HTML 取图，API 兜底
 */
var BASE = 'https://omegascans.org';
var API = 'https://api.omegascans.org';
var SEP = '__'; // 避免 / 在章节 ID 中被客户端截断

function abs(url) {
  if (!url) return '';
  var s = String(url).trim().replace(/\\/g, '');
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

function parseChapterId(id) {
  var raw = String(id || '').trim();
  if (!raw) return null;
  try {
    raw = decodeURIComponent(raw);
  } catch (e) {}
  raw = raw.replace(/^series\//, '');

  var seriesSlug = '';
  var chapterSlug = '';

  if (raw.indexOf(SEP) >= 0) {
    var i = raw.indexOf(SEP);
    seriesSlug = raw.substring(0, i);
    chapterSlug = raw.substring(i + SEP.length);
  } else if (raw.indexOf('/') >= 0) {
    var j = raw.indexOf('/');
    seriesSlug = raw.substring(0, j);
    chapterSlug = raw.substring(j + 1);
  } else if (raw.indexOf('|') >= 0) {
    var k = raw.indexOf('|');
    seriesSlug = raw.substring(0, k);
    chapterSlug = raw.substring(k + 1);
  } else {
    return null;
  }

  seriesSlug = seriesSlug.trim();
  chapterSlug = chapterSlug.trim().replace(/^chapter\//, '');
  if (!seriesSlug || !chapterSlug) return null;
  return { seriesSlug: seriesSlug, chapterSlug: chapterSlug };
}

function chapterKey(seriesSlug, chapterSlug) {
  return seriesSlug + SEP + chapterSlug;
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

function extractImagesFromApi(data) {
  if (!data || data.paywall) return { images: [], paywall: !!(data && data.paywall) };
  var ch = data.chapter || data;
  if (!ch) return { images: [], paywall: false };
  var images = [];
  var cd = ch.chapter_data;
  if (cd && typeof cd === 'object' && Array.isArray(cd.images)) {
    images = cd.images;
  } else if (typeof cd === 'string') {
    try {
      var p = JSON.parse(cd);
      if (p && Array.isArray(p.images)) images = p.images;
    } catch (e) {}
  }
  var out = [];
  for (var i = 0; i < images.length; i++) {
    var u = abs(images[i]);
    if (u) out.push(u);
  }
  return { images: out, paywall: false, title: ch.chapter_name || '' };
}

function scrapeChapterImages(html, seriesSlug) {
  if (!html) return [];
  var text = String(html);
  var out = [];
  var seen = {};
  // full urls
  var re = /https:\/\/media\.omegascans\.org\/file\/[^"'\\\s<>]+/gi;
  var m;
  while ((m = re.exec(text))) {
    var u = abs(m[0]);
    if (!u) continue;
    if (!/\.(jpe?g|png|webp)(?:$|\?)/i.test(u)) continue;
    if (seen[u]) continue;
    // prefer chapter pages under uploads/series/{slug}/
    if (seriesSlug && u.indexOf('/uploads/series/' + seriesSlug + '/') < 0) {
      // keep for fallback
    }
    seen[u] = true;
    out.push(u);
  }
  // also handle escaped \/ in RSC
  var re2 = /https:\\\/\\\/media\.omegascans\.org\\\/file\\\/[^"'\\\s<>]+/gi;
  while ((m = re2.exec(text))) {
    var u2 = abs(m[0].replace(/\\\//g, '/'));
    if (!u2 || seen[u2]) continue;
    if (!/\.(jpe?g|png|webp)(?:$|\?)/i.test(u2)) continue;
    seen[u2] = true;
    out.push(u2);
  }

  var preferred = [];
  for (var i = 0; i < out.length; i++) {
    if (seriesSlug && out[i].indexOf('/uploads/series/' + seriesSlug + '/') >= 0) {
      preferred.push(out[i]);
    }
  }
  return preferred.length ? preferred : out;
}

function pagesResult(images, title) {
  return {
    title: title || '',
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
}

Park.register({
  key: 'omegascans',
  name: 'Omega Scans',
  version: '1.0.2',
  minAppVersion: '0.9.2',
  type: 'comic',
  category: 'manga',
  description: 'Omega Scans 高清漫画。章节阅读修复（HTML+API）。',
  homepage: BASE + '/',
  domains: [
    'omegascans.org',
    'www.omegascans.org',
    'api.omegascans.org',
    'media.omegascans.org'
  ],
  language: 'en',
  network: { mode: 'browser', origin: BASE, vpnHint: true },
  imageHeaders: {
    Referer: BASE + '/',
    Accept: 'image/webp,image/jpeg,image/png,image/*,*/*;q=0.8'
  },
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

    // 若带了章节后缀，只取 series
    if (raw.indexOf(SEP) >= 0) raw = raw.split(SEP)[0];
    if (raw.indexOf('/') >= 0) raw = raw.split('/')[0];
    raw = raw.replace(/^series\//, '').trim();
    if (!raw) throw Park.error('NOT_FOUND', '作品标识无效');

    var series = await this.apiGet('/series/' + encodeURIComponent(raw));
    if (!series || !series.series_slug) throw Park.error('NOT_FOUND', '作品不存在');

    var chaptersRaw = [];
    try {
      chaptersRaw = await this.apiGet('/chapter/all/' + encodeURIComponent(series.series_slug));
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
        id: chapterKey(series.series_slug, c.chapter_slug),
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
    desc += (desc ? '\n' : '') + '带 🔒 为付费章节，需官网解锁。';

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
      throw Park.error('PARSE', '章节 ID 无效: ' + String(id || ''));
    }
    var seriesSlug = parsed.seriesSlug;
    var chapterSlug = parsed.chapterSlug;
    var images = [];
    var title = chapterSlug;
    var paywall = false;

    // 1) 优先官网 HTML（与 homepage 同域，客户端更稳）
    try {
      var pageUrl = BASE + '/series/' + seriesSlug + '/' + chapterSlug;
      var response = await this.http.get(pageUrl);
      if (response && response.ok && response.body) {
        var html =
          typeof response.body === 'string' ? response.body : String(response.body || '');
        images = scrapeChapterImages(html, seriesSlug);
        var tm = html.match(/<title>([^<]+)/i);
        if (tm) title = tm[1].replace(/\s*\|\s*Omega Scans\s*$/i, '').trim();
      }
    } catch (e) {}

    // 2) API 兜底
    if (!images.length) {
      try {
        var data = await this.apiGet(
          '/chapter/' +
            encodeURIComponent(seriesSlug) +
            '/' +
            encodeURIComponent(chapterSlug)
        );
        var extracted = extractImagesFromApi(data);
        paywall = extracted.paywall;
        if (extracted.images.length) {
          images = extracted.images;
          if (extracted.title) title = extracted.title;
        }
      } catch (e2) {}
    }

    if (paywall && !images.length) {
      throw Park.error('AUTH', '付费章节，请在 omegascans.org 登录解锁');
    }
    if (!images.length) {
      throw Park.error('PARSE', '未获取到章节图片');
    }

    return pagesResult(images, title);
  },

  async random() {
    var result = await this.feed('newest', { page: 1 });
    if (!result.items.length) throw Park.error('NOT_FOUND', '暂时没有可用作品');
    return result.items[Math.floor(Math.random() * result.items.length)].id;
  }
});
