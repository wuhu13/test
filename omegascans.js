/* omegascans.org — HentaiPark comic source
 * v1.0.5 — 修复跨章节内容相同：解析章节序号/第二参数，按 slug 精确取图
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

/**
 * 从任意字符串里拆出 seriesSlug + 章节线索
 * 支持: slug#chapter-2 | slug__chapter-2 | slug/chapter-2 | 仅 slug | 仅 chapter-2
 */
function splitId(id) {
  var raw = String(id == null ? '' : id).trim();
  try {
    raw = decodeURIComponent(raw);
  } catch (e) {}
  raw = raw.replace(/^series\//, '').trim();
  if (!raw) return { seriesSlug: '', hint: '' };

  var seps = ['#', '__', '--', '|', '/'];
  for (var i = 0; i < seps.length; i++) {
    var sep = seps[i];
    var idx = raw.indexOf(sep);
    if (idx > 0) {
      return {
        seriesSlug: raw.substring(0, idx).trim(),
        hint: raw.substring(idx + sep.length).trim()
      };
    }
  }
  // 纯章节线索？
  if (/^chapter[-\s]?\d+/i.test(raw) || /^ch[-\s]?\d+/i.test(raw) || /^\d+$/.test(raw)) {
    return { seriesSlug: '', hint: raw };
  }
  return { seriesSlug: raw, hint: '' };
}

/**
 * 把 hint 解析成真正的 chapter_slug，对照章节列表
 * ordered: 旧→新 的章节数组
 */
function resolveChapterSlug(hint, ordered) {
  var h = String(hint || '').trim();
  if (!h) {
    // 默认第一话免费
    for (var i = 0; i < ordered.length; i++) {
      if (ordered[i] && ordered[i].chapter_slug && !(Number(ordered[i].price) || 0)) {
        return ordered[i].chapter_slug;
      }
    }
    return ordered.length && ordered[0] ? ordered[0].chapter_slug : 'chapter-1';
  }

  // 已是 chapter-2 形式
  var m = h.match(/^chapter-(\d+(?:\.\d+)?)$/i);
  if (m) return 'chapter-' + m[1];

  // Chapter 2 / Ch 2 / 第2话
  m = h.match(/(?:chapter|ch|第)\s*(\d+(?:\.\d+)?)/i);
  if (m) return 'chapter-' + m[1];

  // 纯数字：可能是章节号或 0/1-based 下标
  if (/^\d+$/.test(h)) {
    var num = parseInt(h, 10);
    // 1) 精确匹配 chapter_slug
    var want = 'chapter-' + num;
    for (var a = 0; a < ordered.length; a++) {
      if (ordered[a] && ordered[a].chapter_slug === want) return want;
    }
    // 2) 1-based 下标
    if (num >= 1 && num <= ordered.length && ordered[num - 1] && ordered[num - 1].chapter_slug) {
      return ordered[num - 1].chapter_slug;
    }
    // 3) 0-based 下标
    if (num >= 0 && num < ordered.length && ordered[num] && ordered[num].chapter_slug) {
      return ordered[num].chapter_slug;
    }
    return want;
  }

  // 与 chapter_slug / chapter_name 精确或模糊匹配
  var lower = h.toLowerCase();
  for (var b = 0; b < ordered.length; b++) {
    var c = ordered[b];
    if (!c) continue;
    if (c.chapter_slug && c.chapter_slug.toLowerCase() === lower) return c.chapter_slug;
    if (c.chapter_name && c.chapter_name.toLowerCase() === lower) return c.chapter_slug;
  }
  for (var d = 0; d < ordered.length; d++) {
    var c2 = ordered[d];
    if (!c2) continue;
    if (c2.chapter_name && c2.chapter_name.toLowerCase().indexOf(lower) >= 0) {
      return c2.chapter_slug;
    }
  }

  // 按 API 数字 id
  if (/^\d+$/.test(h)) {
    for (var e = 0; e < ordered.length; e++) {
      if (ordered[e] && String(ordered[e].id) === h) return ordered[e].chapter_slug;
    }
  }

  return h;
}

Park.register({
  key: 'omegascans',
  name: 'Omega Scans',
  version: '1.0.5',
  minAppVersion: '0.9.2',
  type: 'comic',
  description: 'Omega Scans 漫画。按章节精确取图。',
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
    return chaptersRaw.slice().reverse(); // 旧→新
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
    var parts = splitId(id);
    var raw = parts.seriesSlug || String(id || '').trim();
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
      // 复合 ID：保证客户端传入时能还原系列 + 章节
      // 同时把序号写进 id，便于只传数字时解析
      chapters.push({
        id: series.series_slug + '#' + c.chapter_slug,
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

  /**
   * 兼容：
   * - chapter('slug#chapter-2')
   * - chapter('slug', 'chapter-2')
   * - chapter('slug', 2) / chapter('slug', '2')
   * - chapter('slug') → 第一话
   */
  async chapter(id, second) {
    var seriesSlug = '';
    var hint = '';

    if (second !== undefined && second !== null && String(second).length > 0) {
      // 两参数形式：chapter(workId, chapterIdOrIndex)
      var base = splitId(id);
      seriesSlug = base.seriesSlug || String(id).trim();
      hint = String(second).trim();
    } else {
      var parts = splitId(id);
      seriesSlug = parts.seriesSlug;
      hint = parts.hint;
    }

    seriesSlug = String(seriesSlug || '')
      .replace(/^series\//, '')
      .trim();
    if (!seriesSlug) {
      throw Park.error('PARSE', '无法确定作品: ' + String(id || ''));
    }

    var ordered = [];
    try {
      ordered = await this.listChapters(seriesSlug);
    } catch (e) {
      ordered = [];
    }

    var chapterSlug = resolveChapterSlug(hint, ordered);
    if (!chapterSlug) {
      throw Park.error('PARSE', '无法确定章节: ' + String(id) + ' / ' + String(second));
    }

    var images = [];
    var paywall = false;
    var title = chapterSlug;

    // 1) API 精确取该章
    try {
      var data = await this.apiGet(
        '/chapter/' + encodeURIComponent(seriesSlug) + '/' + encodeURIComponent(chapterSlug)
      );
      var extracted = imagesFromChapterPayload(data);
      paywall = extracted.paywall;
      if (extracted.images.length) {
        images = extracted.images;
        title = extracted.title || chapterSlug;
        // 若 API 返回了不同 slug，以请求为准再校验一次
        if (extracted.slug && extracted.slug !== chapterSlug) {
          // 重新请求 extracted.slug 不应发生；若发生则改用返回图并标注
          title = (extracted.title || extracted.slug) + ' (req:' + chapterSlug + ')';
        }
      }
    } catch (e1) {}

    // 2) HTML 精确 URL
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
      throw Park.error('AUTH', '付费章节 ' + chapterSlug + '，请在官网解锁');
    }
    if (!images.length) {
      throw Park.error('PARSE', '未获取到图片: ' + seriesSlug + ' / ' + chapterSlug);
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
