/* omegascans.org — HentaiPark comic source (本子)
 * API: https://api.omegascans.org
 * v1.0.0
 */
var BASE = 'https://omegascans.org';
var API = 'https://api.omegascans.org';
var MEDIA = 'https://media.omegascans.org';

function abs(url) {
  if (!url) return '';
  try {
    var u = new URL(String(url).trim(), BASE);
    if (u.protocol !== 'https:') return '';
    return u.href;
  } catch (e) {
    return '';
  }
}

function seriesFromLink(value) {
  try {
    var u = new URL(value, BASE);
    if (!/omegascans\.org$/i.test(u.hostname.replace(/^www\./, ''))) return null;
    var m = u.pathname.match(/\/series\/([^/]+)(?:\/([^/]+))?/i);
    if (!m) return null;
    return { slug: decodeURIComponent(m[1]), chapterSlug: m[2] ? decodeURIComponent(m[2]) : null };
  } catch (e) {
    return null;
  }
}

function itemFromSeries(s) {
  if (!s || !s.series_slug) return null;
  return {
    id: s.series_slug,
    title: s.title || s.series_slug,
    cover: abs(s.thumbnail),
    url: BASE + '/series/' + s.series_slug,
    mediaKind: 'comic'
  };
}

var IMG_HEADERS = {
  Referer: BASE + '/',
  Accept: 'image/webp,image/jpeg,image/png,image/*,*/*;q=0.8'
};

Park.register({
  key: 'omegascans',
  name: 'Omega Scans',
  version: '1.0.0',
  minAppVersion: '0.9.2',
  type: 'comic',
  category: 'manga',
  description: 'Omega Scans 高清漫画。API 直连，支持最新/搜索/章节阅读。',
  homepage: BASE + '/',
  domains: ['omegascans.org', 'www.omegascans.org', 'api.omegascans.org', 'media.omegascans.org'],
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
  linkPatterns: [
    'omegascans\\.org/series/([^/]+)(?:/([^/]+))?'
  ],
  idPattern: '^[\\w\\-./]+$',
  BASE: BASE,

  async apiGet(path) {
    var url = path.indexOf('http') === 0 ? path : API + path;
    var response = await this.http.get(url);
    if (!response.ok) {
      if (response.status === 401) throw Park.error('AUTH', '需要登录或章节未解锁');
      if (response.status === 404) throw Park.error('NOT_FOUND', '资源不存在');
      throw Park.error('HTTP', '请求失败：' + response.status, { status: response.status });
    }
    if (!response.body) throw Park.error('PARSE', '响应为空');
    try {
      return JSON.parse(response.body);
    } catch (e) {
      throw Park.error('PARSE', 'JSON 解析失败');
    }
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
    return {
      items: items,
      page: page,
      hasNext: page < last
    };
  },

  async search(opts) {
    opts = opts || {};
    var q = String(opts.keyword || '').trim();
    var page = Math.max(1, Math.floor(Number(opts.page) || 1));
    if (!q) return { items: [], page: page, hasNext: false };

    // 直接 slug
    if (/^[\w\-]+$/.test(q) && q.indexOf(' ') < 0) {
      try {
        var s = await this.apiGet('/series/' + encodeURIComponent(q));
        if (s && s.series_slug) {
          return {
            items: [itemFromSeries(s)],
            page: 1,
            hasNext: false
          };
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

    // 若传入 series/chapter 形式，只取 series
    var slash = raw.indexOf('/');
    var slug = slash >= 0 ? raw.substring(0, slash) : raw;
    slug = slug.replace(/^series\//, '');

    var series = await this.apiGet('/series/' + encodeURIComponent(slug));
    if (!series || !series.series_slug) throw Park.error('NOT_FOUND', '作品不存在');

    var chaptersRaw = [];
    try {
      chaptersRaw = await this.apiGet('/chapter/all/' + encodeURIComponent(slug));
    } catch (e) {
      chaptersRaw = [];
    }
    if (!Array.isArray(chaptersRaw)) chaptersRaw = [];

    // API 默认新→旧，阅读列表改为旧→新（第 1 话在前）
    var ordered = chaptersRaw.slice().reverse();
    var chapters = [];
    for (var i = 0; i < ordered.length; i++) {
      var c = ordered[i];
      if (!c || !c.chapter_slug) continue;
      var title = c.chapter_name || c.chapter_slug;
      if (c.chapter_title) title += ' · ' + c.chapter_title;
      chapters.push({
        id: series.series_slug + '/' + c.chapter_slug,
        title: title,
        cover: abs(c.chapter_thumbnail) || ''
      });
    }

    var authors = [];
    if (series.author) authors.push(String(series.author));
    if (series.studio && authors.indexOf(series.studio) < 0) authors.push(String(series.studio));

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
    var raw = String(id || '').trim();
    if (!raw) throw Park.error('NOT_FOUND', '章节标识无效');

    var seriesSlug = '';
    var chapterSlug = '';
    if (raw.indexOf('/') >= 0) {
      var parts = raw.split('/');
      seriesSlug = parts[0];
      chapterSlug = parts.slice(1).join('/');
    } else {
      // 仅章节 slug 无法定位
      throw Park.error('PARSE', '章节 ID 格式应为 series-slug/chapter-slug');
    }

    seriesSlug = seriesSlug.replace(/^series\//, '');
    chapterSlug = chapterSlug.replace(/^chapter\//, '');

    var data = await this.apiGet(
      '/chapter/' + encodeURIComponent(seriesSlug) + '/' + encodeURIComponent(chapterSlug)
    );
    var ch = data.chapter || data;
    if (!ch) throw Park.error('PARSE', '章节数据为空');

    var images = [];
    if (ch.chapter_data && Array.isArray(ch.chapter_data.images)) {
      images = ch.chapter_data.images;
    }
    if (!images.length) {
      throw Park.error('PARSE', '未解析到图片（可能为付费章节）');
    }

    return {
      pages: images.map(function (u) {
        return {
          url: abs(u) || u,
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
