/* omegascans.org — HentaiPark comic source
 * v1.0.4 — 修复「每章都是第一章」：章节 ID 使用 series#chapter-slug，禁止误回退
 */
var BASE = 'https://omegascans.org';
var API = 'https://api.omegascans.org';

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

/** 章节 ID：seriesSlug#chapterSlug （# 在多数客户端中不会被当路径截断） */
function chapterKey(seriesSlug, chapterSlug) {
  return String(seriesSlug) + '#' + String(chapterSlug);
}

/**
 * 解析章节 ID。支持：
 * - series#chapter-2
 * - series__chapter-2
 * - series--chapter-2
 * - series/chapter-2
 * - series|chapter-2
 * - 仅 series（表示自动第一章，仅用于开始阅读）
 */
function parseChapterId(id) {
  var raw = String(id || '').trim();
  if (!raw) return null;
  try {
    raw = decodeURIComponent(raw);
  } catch (e) {}
  raw = raw.replace(/^series\//, '').trim();

  var seriesSlug = '';
  var chapterSlug = '';
  var seps = ['#', '__', '--', '|', '/'];
  var found = false;
  for (var s = 0; s < seps.length; s++) {
    var sep = seps[s];
    var idx = raw.indexOf(sep);
    if (idx > 0) {
      seriesSlug = raw.substring(0, idx).trim();
      chapterSlug = raw.substring(idx + sep.length).trim();
      found = true;
      break;
    }
  }
  if (!found) {
    seriesSlug = raw;
    chapterSlug = '';
  }

  chapterSlug = chapterSlug.replace(/^chapter\//, '');
  // 防止把 "series#chapter-2#extra" 弄乱：只取第一段 chapter 部分
  if (chapterSlug.indexOf('#') >= 0) chapterSlug = chapterSlug.split('#')[0];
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
  if (!data) return { images: [], paywall: false, title: '', slug: '' };
  if (data.paywall) {
    var pch = data.chapter || {};
    return {
      images: [],
      paywall: true,
      title: pch.chapter_name || '',
      slug: pch.chapter_slug || ''
    };
  }
  var ch = data.chapter || data;
  if (!ch) return { images: [], paywall: false, title: '', slug: '' };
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
    title: ch.chapter_name || ch.chapter_title || '',
    slug: ch.chapter_slug || ''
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
    if (out[i].indexOf('/uploads/series/' + seriesSlug + '/') >= 0) preferred.push(out[i]);
  }
  return preferred.length ? preferred : out;
}

Park.register({
  key: 'omegascans',
  name: 'Omega Scans',
  version: '1.0.4',
  minAppVersion: '0.9.2',
  type: 'comic',
  description: 'Omega Scans 漫画。修复每章都显示第一章的问题。',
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
  idPattern: '^[\\w\\-.#|%/]+$',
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
    var chaptersRaw = await this.apiGet('/chapter/all/' + encodeURIComponent(seriesSlug));
    if (!Array.isArray(chaptersRaw)) return [];
    // API 新→旧，改为旧→新
    return chaptersRaw.slice().reverse();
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
    // 去掉可能附带的章节后缀
    var seps = ['#', '__', '--', '|', '/'];
    for (var s = 0; s < seps.length; s++) {
      if (raw.indexOf(seps[s]) > 0) {
        raw = raw.split(seps[s])[0];
        break;
      }
    }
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

  async chapter(id) {
    var parsed = parseChapterId(id);
    if (!parsed || !parsed.seriesSlug) {
      throw Park.error('PARSE', '章节 ID 无效: ' + String(id || ''));
    }

    var seriesSlug = parsed.seriesSlug;
    var chapterSlug = parsed.chapterSlug;

    // 仅当 ID 里完全没有章节部分时（点「开始阅读」），才回退到第一话
    // 注意：禁止在已指定章节时回退到 chapter-1
    if (!chapterSlug) {
      var ordered = [];
      try {
        ordered = await this.listChapters(seriesSlug);
      } catch (e) {
        ordered = [];
      }
      chapterSlug = 'chapter-1';
      for (var i = 0; i < ordered.length; i++) {
        if (ordered[i] && ordered[i].chapter_slug && !(Number(ordered[i].price) || 0)) {
          chapterSlug = ordered[i].chapter_slug;
          break;
        }
      }
    }

    // 规范化：确保是 chapter-N 形式；若传入数字则补全
    if (/^\d+(\.\d+)?$/.test(chapterSlug)) {
      chapterSlug = 'chapter-' + chapterSlug;
    }

    var images = [];
    var paywall = false;
    var title = chapterSlug;

    // API
    try {
      var data = await this.apiGet(
        '/chapter/' + encodeURIComponent(seriesSlug) + '/' + encodeURIComponent(chapterSlug)
      );
      var extracted = imagesFromChapterPayload(data);
      paywall = extracted.paywall;
      if (extracted.images.length) {
        images = extracted.images;
        if (extracted.title) title = extracted.title;
        // 校验 API 返回的 slug 与请求一致，防止错章
        if (extracted.slug && extracted.slug !== chapterSlug) {
          // 仍使用返回的图片，但更新标题提示
          title = (extracted.title || extracted.slug) + ' [' + chapterSlug + ']';
        }
      }
    } catch (e1) {}

    // HTML 兜底（必须带正确 chapterSlug 的 URL）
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
      throw Park.error('AUTH', '付费章节「' + chapterSlug + '」，请在官网解锁');
    }
    if (!images.length) {
      throw Park.error(
        'PARSE',
        '未获取到图片: ' + seriesSlug + ' / ' + chapterSlug
      );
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
