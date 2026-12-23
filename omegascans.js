/* omegascans.org — HentaiPark comic source
 * v1.0.6
 * - 章节 ID 使用 slug~chapter-N（避免 # 被当 URL fragment 截断）
 * - 简化 chapter()，恢复稳定取图
 * - 仅在无章节后缀时才默认第一话
 */
var BASE = 'https://omegascans.org';
var API = 'https://api.omegascans.org';
var SEP = '~'; // 不可使用 #（会被当成 hash 丢掉）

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

function chapterKey(seriesSlug, chapterSlug) {
  return String(seriesSlug) + SEP + String(chapterSlug);
}

/** 解析 id → { seriesSlug, chapterSlug } */
function parseId(id) {
  var raw = String(id == null ? '' : id).trim();
  try {
    raw = decodeURIComponent(raw);
  } catch (e) {}
  raw = raw.replace(/^series\//, '').trim();
  if (!raw) return null;

  // 优先 ~
  var idx = raw.indexOf(SEP);
  if (idx > 0) {
    return {
      seriesSlug: raw.substring(0, idx).trim(),
      chapterSlug: raw.substring(idx + SEP.length).trim()
    };
  }
  // 兼容旧格式
  var seps = ['__', '--', '|', '/', '#'];
  for (var i = 0; i < seps.length; i++) {
    var p = raw.indexOf(seps[i]);
    if (p > 0) {
      return {
        seriesSlug: raw.substring(0, p).trim(),
        chapterSlug: raw.substring(p + seps[i].length).trim()
      };
    }
  }
  return { seriesSlug: raw, chapterSlug: '' };
}

function imagesFromApiData(data) {
  if (!data) return { images: [], paywall: false, title: '' };
  if (data.paywall) {
    return {
      images: [],
      paywall: true,
      title: (data.chapter && data.chapter.chapter_name) || ''
    };
  }
  var ch = data.chapter || data;
  var list = [];
  if (ch && ch.chapter_data && Array.isArray(ch.chapter_data.images)) {
    list = ch.chapter_data.images;
  } else if (ch && typeof ch.chapter_data === 'string') {
    try {
      var p = JSON.parse(ch.chapter_data);
      if (p && Array.isArray(p.images)) list = p.images;
    } catch (e) {}
  }
  var images = [];
  for (var i = 0; i < list.length; i++) {
    var u = abs(list[i]);
    if (u) images.push(u);
  }
  return {
    images: images,
    paywall: false,
    title: (ch && (ch.chapter_name || ch.chapter_title)) || ''
  };
}

function scrapeImages(html, seriesSlug) {
  if (!html) return [];
  var text = String(html);
  var out = [];
  var seen = {};
  var re = /https:\/\/media\.omegascans\.org\/file\/[^"'\\\s<>]+/gi;
  var m;
  while ((m = re.exec(text))) {
    var u = abs(m[0].replace(/\\\//g, '/'));
    if (!u || seen[u]) continue;
    if (!/\.(jpe?g|png|webp)(?:$|\?)/i.test(u)) continue;
    seen[u] = true;
    out.push(u);
  }
  if (!seriesSlug) return out;
  var preferred = [];
  for (var i = 0; i < out.length; i++) {
    if (out[i].indexOf('/uploads/series/' + seriesSlug + '/') >= 0) {
      preferred.push(out[i]);
    }
  }
  return preferred.length ? preferred : out;
}

Park.register({
  key: 'omegascans',
  name: 'Omega Scans',
  version: '1.0.6',
  minAppVersion: '0.9.2',
  type: 'comic',
  description: 'Omega Scans 漫画。章节 ID 使用 ~ 分隔，避免错章。',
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
  idPattern: '^[\\w\\-.~|%/]+$',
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

  async listChapters(seriesSlug) {
    var raw = await this.apiGet('/chapter/all/' + encodeURIComponent(seriesSlug));
    if (!Array.isArray(raw)) return [];
    return raw.slice().reverse();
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
    var parsed = parseId(id);
    var raw = (parsed && parsed.seriesSlug) || String(id || '').trim();
    raw = raw.replace(/^series\//, '').trim();
    if (!raw) throw Park.error('NOT_FOUND', '作品标识无效');

    var series = await this.apiGet('/series/' + encodeURIComponent(raw));
    if (!series || !series.series_slug) throw Park.error('NOT_FOUND', '作品不存在');

    var ordered = [];
    try {
      ordered = await this.listChapters(series.series_slug);
    } catch (e) {
      ordered = [];
    }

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

  async chapter(id, second) {
    var seriesSlug = '';
    var chapterSlug = '';

    // 兼容 chapter(workId, chapterHint)
    if (second !== undefined && second !== null && String(second).length > 0) {
      var base = parseId(id);
      seriesSlug = (base && base.seriesSlug) || String(id).trim();
      chapterSlug = String(second).trim();
    } else {
      var parsed = parseId(id);
      if (!parsed || !parsed.seriesSlug) {
        throw Park.error('PARSE', '章节 ID 无效');
      }
      seriesSlug = parsed.seriesSlug;
      chapterSlug = parsed.chapterSlug || '';
    }

    seriesSlug = String(seriesSlug).replace(/^series\//, '').trim();

    // 规范化章节 slug
    if (chapterSlug) {
      var m = String(chapterSlug).match(/(?:chapter|ch|第)?\s*-?\s*(\d+(?:\.\d+)?)/i);
      if (/^\d+(\.\d+)?$/.test(chapterSlug)) {
        chapterSlug = 'chapter-' + chapterSlug;
      } else if (m && !/^chapter-/i.test(chapterSlug)) {
        // "Chapter 2" → chapter-2
        if (/chapter|ch|第/i.test(chapterSlug)) {
          chapterSlug = 'chapter-' + m[1];
        }
      }
    }

    // 仅无章节信息时，取第一话免费章
    if (!chapterSlug) {
      try {
        var ordered = await this.listChapters(seriesSlug);
        chapterSlug = 'chapter-1';
        for (var i = 0; i < ordered.length; i++) {
          if (ordered[i] && ordered[i].chapter_slug && !(Number(ordered[i].price) || 0)) {
            chapterSlug = ordered[i].chapter_slug;
            break;
          }
        }
      } catch (e) {
        chapterSlug = 'chapter-1';
      }
    }

    var images = [];
    var paywall = false;
    var title = chapterSlug;

    // API
    try {
      var data = await this.apiGet(
        '/chapter/' + encodeURIComponent(seriesSlug) + '/' + encodeURIComponent(chapterSlug)
      );
      var extracted = imagesFromApiData(data);
      paywall = extracted.paywall;
      if (extracted.images.length) {
        images = extracted.images;
        if (extracted.title) title = extracted.title;
      }
    } catch (e1) {}

    // HTML 兜底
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
      throw Park.error('AUTH', '付费章节，请在官网解锁: ' + chapterSlug);
    }
    if (!images.length) {
      throw Park.error('PARSE', '未获取到图片: ' + seriesSlug + ' ~ ' + chapterSlug);
    }

    return {
      title: title,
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
