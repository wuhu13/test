/* omegascans.org — HentaiPark comic source
 * v1.0.3 — 修复「无效结果」：兼容仅传作品 ID、pages 字符串数组、强化取图
 */
var BASE = 'https://omegascans.org';
var API = 'https://api.omegascans.org';
var SEP = '__';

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

function chapterKey(seriesSlug, chapterSlug) {
  return String(seriesSlug) + SEP + String(chapterSlug);
}

function parseChapterId(id) {
  var raw = String(id || '').trim();
  if (!raw) return null;
  try {
    raw = decodeURIComponent(raw);
  } catch (e) {}
  raw = raw.replace(/^series\//, '').trim();

  var seriesSlug = '';
  var chapterSlug = '';

  if (raw.indexOf(SEP) >= 0) {
    var i = raw.indexOf(SEP);
    seriesSlug = raw.substring(0, i).trim();
    chapterSlug = raw.substring(i + SEP.length).trim();
  } else if (raw.indexOf('/') >= 0) {
    var j = raw.indexOf('/');
    seriesSlug = raw.substring(0, j).trim();
    chapterSlug = raw.substring(j + 1).trim();
  } else if (raw.indexOf('|') >= 0) {
    var k = raw.indexOf('|');
    seriesSlug = raw.substring(0, k).trim();
    chapterSlug = raw.substring(k + 1).trim();
  } else if (raw.indexOf('#') >= 0) {
    var n = raw.indexOf('#');
    seriesSlug = raw.substring(0, n).trim();
    chapterSlug = raw.substring(n + 1).trim();
  } else {
    // 仅作品 slug：后面再解析成第一章
    seriesSlug = raw;
    chapterSlug = '';
  }

  chapterSlug = chapterSlug.replace(/^chapter\//, '');
  if (!seriesSlug) return null;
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

function imagesFromChapterPayload(data) {
  if (!data) return { images: [], paywall: false, title: '' };
  if (data.paywall) return { images: [], paywall: true, title: '' };
  var ch = data.chapter || data;
  if (!ch) return { images: [], paywall: false, title: '' };
  var list = [];
  var cd = ch.chapter_data;
  if (cd && typeof cd === 'object' && Array.isArray(cd.images)) list = cd.images;
  else if (typeof cd === 'string') {
    try {
      var p = JSON.parse(cd);
      if (p && Array.isArray(p.images)) list = p.images;
    } catch (e) {}
  } else if (Array.isArray(ch.images)) list = ch.images;

  var images = [];
  for (var i = 0; i < list.length; i++) {
    var u = abs(list[i]);
    if (u) images.push(u);
  }
  return {
    images: images,
    paywall: false,
    title: ch.chapter_name || ch.chapter_title || ''
  };
}

function scrapeImages(html, seriesSlug) {
  if (!html) return [];
  var text = String(html);
  var out = [];
  var seen = {};
  var patterns = [
    /https:\/\/media\.omegascans\.org\/file\/[^"'\\\s<>]+/gi,
    /https:\\\/\\\/media\.omegascans\.org\\\/file\\\/[^"'\\\s<>]+/gi
  ];
  for (var p = 0; p < patterns.length; p++) {
    var re = patterns[p];
    var m;
    while ((m = re.exec(text))) {
      var u = abs(m[0].replace(/\\\//g, '/'));
      if (!u || seen[u]) continue;
      if (!/\.(jpe?g|png|webp)(?:$|\?)/i.test(u)) continue;
      seen[u] = true;
      out.push(u);
    }
  }
  if (!seriesSlug) return out;
  var preferred = [];
  for (var i = 0; i < out.length; i++) {
    if (out[i].indexOf('/uploads/series/' + seriesSlug + '/') >= 0) preferred.push(out[i]);
  }
  return preferred.length ? preferred : out;
}

Park.register({
  key: 'omegascans',
  name: 'Omega Scans',
  version: '1.0.3',
  minAppVersion: '0.9.2',
  type: 'comic',
  description: 'Omega Scans 漫画。修复章节无效结果。',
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

  async resolveFirstChapterSlug(seriesSlug) {
    var chaptersRaw = await this.apiGet('/chapter/all/' + encodeURIComponent(seriesSlug));
    if (!Array.isArray(chaptersRaw) || !chaptersRaw.length) return 'chapter-1';
    var ordered = chaptersRaw.slice().reverse();
    for (var i = 0; i < ordered.length; i++) {
      var c = ordered[i];
      if (!c || !c.chapter_slug) continue;
      if ((Number(c.price) || 0) > 0) continue;
      return c.chapter_slug;
    }
    return ordered[0].chapter_slug || 'chapter-1';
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
    return {
      items: items,
      page: page,
      hasNext: page < (Number(meta.last_page) || 1)
    };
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
    return {
      items: items,
      page: page,
      hasNext: page < (Number(meta.last_page) || 1)
    };
  },

  async detail(id) {
    var raw = String(id || '').trim();
    if (!raw) throw Park.error('NOT_FOUND', '作品标识无效');
    try {
      raw = decodeURIComponent(raw);
    } catch (e) {}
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
      if ((Number(c.price) || 0) > 0) title += ' 🔒';
      chapters.push({
        id: chapterKey(series.series_slug, c.chapter_slug),
        title: title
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
    if (!parsed || !parsed.seriesSlug) {
      throw Park.error('PARSE', '章节 ID 无效: ' + String(id || ''));
    }

    var seriesSlug = parsed.seriesSlug;
    var chapterSlug = parsed.chapterSlug;

    // 客户端若只传作品 ID（点「开始阅读」），自动定位第一章免费话
    if (!chapterSlug) {
      try {
        chapterSlug = await this.resolveFirstChapterSlug(seriesSlug);
      } catch (e) {
        chapterSlug = 'chapter-1';
      }
    }

    var images = [];
    var paywall = false;
    var title = chapterSlug;

    // A) API 优先（数据完整）
    try {
      var data = await this.apiGet(
        '/chapter/' + encodeURIComponent(seriesSlug) + '/' + encodeURIComponent(chapterSlug)
      );
      var extracted = imagesFromChapterPayload(data);
      paywall = extracted.paywall;
      if (extracted.images.length) {
        images = extracted.images;
        if (extracted.title) title = extracted.title;
      }
    } catch (e1) {}

    // B) 官网 HTML 兜底
    if (!images.length && !paywall) {
      try {
        var pageUrl = BASE + '/series/' + seriesSlug + '/' + chapterSlug;
        var response = await this.http.get(pageUrl);
        if (response && response.ok && response.body) {
          var html =
            typeof response.body === 'string' ? response.body : String(response.body || '');
          images = scrapeImages(html, seriesSlug);
        }
      } catch (e2) {}
    }

    if (paywall && !images.length) {
      throw Park.error('AUTH', '付费章节，请在官网解锁后阅读');
    }
    if (!images.length) {
      throw Park.error('PARSE', '未获取到章节图片: ' + seriesSlug + '/' + chapterSlug);
    }

    // 同时提供对象与纯 URL，兼容不同客户端解析
    var pages = [];
    for (var i = 0; i < images.length; i++) {
      pages.push({
        url: images[i],
        headers: {
          Referer: BASE + '/',
          Accept: 'image/webp,image/jpeg,image/png,image/*,*/*;q=0.8'
        }
      });
    }

    return {
      title: title,
      pages: pages
    };
  },

  async random() {
    var result = await this.feed('newest', { page: 1 });
    if (!result.items.length) throw Park.error('NOT_FOUND', '暂时没有可用作品');
    return result.items[Math.floor(Math.random() * result.items.length)].id;
  }
});
