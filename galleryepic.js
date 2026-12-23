/* galleryepic.uk — HentaiPark gallery source
 * Official CosplayTele-style: type comic + category gallery,
 * detail.chapters = null, detail.thumbnails = [urls] → 预览网格
 * v1.0.1 — 修复图片加载：强化请求头 / 域名 / AVIF 兼容
 */
const BASE = 'https://galleryepic.uk';
const MEDIA = 'https://static.galleryepic.xyz/image';
const LANG = 'zh';

const UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';

const IMG_HEADERS = {
  'User-Agent': UA,
  Referer: BASE + '/',
  Origin: BASE,
  Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
  'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8'
};

function txt(node) {
  return node ? Park.html.text(node).replace(/\s+/g, ' ').trim() : '';
}

function mediaUrl(uuid) {
  if (!uuid) return '';
  const id = String(uuid).trim().toLowerCase();
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(id)) return '';
  // 无扩展名 AVIF；部分客户端靠 Content-Type 识别
  return MEDIA + '/' + id;
}

function pageHeaders(url) {
  return {
    'User-Agent': UA,
    Referer: url || (BASE + '/'),
    Origin: BASE,
    Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
    'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8'
  };
}

function extractCards(html) {
  const out = [];
  const seen = new Set();
  const re = /\\"id\\":(\d+),\\"cover\\":\\"([a-f0-9\-]+)\\"/gi;
  let m;
  while ((m = re.exec(html))) {
    const id = m[1];
    if (seen.has(id)) continue;
    seen.add(id);
    const chunk = html.slice(m.index, m.index + 2800);
    const photoM = chunk.match(/\\"photo\\":(\d+)/);
    const selfieM = chunk.match(/\\"selfie\\":(\d+)/);
    const coverColM = chunk.match(/\\"coverColumn\\":\\"([a-f0-9\-]+)\\"/i);
    const coserM = chunk.match(/\\"coser\\":\{\\"id\\":\d+,\\"name\\":\\"([^\\"]+)\\"/);
    const charM = chunk.match(/\\"character\\":\\"([^\\"]+)\\"/);
    const photo = photoM ? Number(photoM[1]) : 0;
    const selfie = selfieM ? Number(selfieM[1]) : 0;
    const coser = coserM ? coserM[1] : '';
    const character = charM ? charM[1] : '';
    const parts = [];
    if (coser) parts.push(coser);
    if (character) parts.push(character);
    let title = parts.join(' ') || ('#' + id);
    if (photo > 0) title += ' ' + photo + 'P';
    if (selfie > 0) title += '+' + selfie + '自拍';
    const coverUuid = (coverColM && coverColM[1]) || m[2];
    const cover = mediaUrl(coverUuid);
    out.push({
      id,
      title,
      cover,
      url: BASE + '/' + LANG + '/cosplay/' + id,
      mediaKind: 'comic',
      pages: photo + selfie || undefined
    });
  }
  return out;
}

function paginationHasNextCosplays(html, page) {
  const pages = [];
  const re = /\/(?:zh|en)\/cosplays\/(\d+)/g;
  let m;
  while ((m = re.exec(html))) pages.push(Number(m[1]));
  if (!pages.length) return false;
  return Math.max.apply(null, pages) > page;
}

function scrapeAllImageUrls(html) {
  const out = [];
  const seen = new Set();
  const re = /static\.galleryepic\.xyz\/image\/([a-f0-9\-]{36})/gi;
  let m;
  while ((m = re.exec(html))) {
    const id = m[1].toLowerCase();
    if (seen.has(id)) continue;
    // skip avatar path if any slipped in
    const prev = html.slice(Math.max(0, m.index - 20), m.index);
    if (/avatar\//i.test(prev)) continue;
    seen.add(id);
    out.push(mediaUrl(id));
  }
  return out;
}

function parseCosplayDetail(html, id) {
  const marker = '\\"cosplay\\":{\\"id\\":' + id;
  let idx = html.indexOf(marker);
  if (idx < 0) {
    const m = html.match(new RegExp('\\\\"id\\\\":' + id + ',\\\\"cover\\\\":\\\\"([a-f0-9\\-]+)\\\\"', 'i'));
    if (!m) return null;
    idx = m.index;
  }
  const chunk = html.slice(idx, idx + 150000);

  const coverM = chunk.match(/\\"cover\\":\\"([a-f0-9\-]+)\\"/i);
  const coverColM = chunk.match(/\\"coverColumn\\":\\"([a-f0-9\-]+)\\"/i);
  const photoM = chunk.match(/\\"photo\\":(\d+)/);
  const selfieM = chunk.match(/\\"selfie\\":(\d+)/);
  const sizeM = chunk.match(/\\"size\\":(\d+)/);

  let images = [];
  const imgM = chunk.match(/\\"images\\":\[((?:\\"[a-f0-9\-]+\\",?)*)\]/i);
  if (imgM) {
    const ids = imgM[1].match(/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}/gi) || [];
    const seen = new Set();
    for (const u of ids) {
      const idu = u.toLowerCase();
      if (seen.has(idu)) continue;
      seen.add(idu);
      images.push(mediaUrl(idu));
    }
  }

  const cosers = [];
  const coserRe = /\\"coser\\":\{\\"id\\":(\d+),\\"name\\":\\"([^\\"]+)\\"/g;
  let cm;
  while ((cm = coserRe.exec(chunk))) {
    if (cosers.indexOf(cm[2]) < 0) cosers.push(cm[2]);
  }
  const characters = [];
  const charRe = /\\"character\\":\\"([^\\"]+)\\"/g;
  let ch;
  while ((ch = charRe.exec(chunk))) {
    if (characters.indexOf(ch[1]) < 0) characters.push(ch[1]);
  }
  const parodyM = chunk.match(/\\"parody\\":\\"([^\\"]+)\\"/);

  return {
    cover: mediaUrl((coverColM && coverColM[1]) || (coverM && coverM[1])),
    photo: photoM ? Number(photoM[1]) : 0,
    selfie: selfieM ? Number(selfieM[1]) : 0,
    sizeMb: sizeM ? Number(sizeM[1]) : 0,
    images,
    cosers,
    characters,
    parody: parodyM ? parodyM[1] : ''
  };
}

Park.register({
  key: 'galleryepic',
  name: 'Gallery Epic',
  version: '1.0.1',
  minAppVersion: '0.9.2',
  type: 'comic',
  category: 'gallery',
  description:
    'Gallery Epic Cosplay/写真。官方 gallery 预览。图片为 AVIF（建议 Android 12+）。',
  homepage: BASE + '/' + LANG,
  domains: [
    'galleryepic.uk',
    'www.galleryepic.uk',
    'static.galleryepic.xyz'
  ],
  language: 'zh',
  network: {
    mode: 'browser',
    origin: BASE,
    vpnHint: true
  },
  // 全局图片请求头（列表封面 + 阅读器）
  imageHeaders: IMG_HEADERS,
  browseLayout: 'grid',
  defaultFeed: 'newest',
  feeds: [
    { key: 'newest', label: '最新图集' },
    { key: 'cosers', label: 'Coser 列表' }
  ],
  searchHint: '搜索 Coser 名或作品数字 ID',
  linkPatterns: [
    'galleryepic\\.uk/(?:zh|en)/cosplay/(\\d+)',
    'galleryepic\\.uk/cosplay/(\\d+)'
  ],
  idPattern: '^\\d+$',
  BASE,

  async getHtml(url) {
    const response = await this.http.get(url, {
      headers: {
        'User-Agent': UA,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8'
      }
    });
    if (!response.ok) {
      if (response.status === 404) throw Park.error('NOT_FOUND', '页面不存在');
      throw Park.error('HTTP', '请求失败：' + response.status, { status: response.status });
    }
    if (!response.body) throw Park.error('PARSE', '页面为空');
    return response.body;
  },

  async getDoc(url) {
    return Park.html.parse(await this.getHtml(url));
  },

  async feed(key, { page = 1 } = {}) {
    const p = Math.max(1, Math.floor(Number(page) || 1));

    if (key === 'cosers') {
      const url = BASE + '/' + LANG + '/cosers/' + p;
      const html = await this.getHtml(url);
      const items = [];
      const seen = new Set();
      const re =
        /\\"id\\":(\d+),\\"name\\":\\"([^\\"]+)\\",\\"nameEnglish\\":\\"([^\\"]*)\\",\\"avatar\\":\\"([a-f0-9\-]+)\\"/gi;
      let m;
      while ((m = re.exec(html))) {
        const id = 'coser:' + m[1];
        if (seen.has(id)) continue;
        seen.add(id);
        items.push({
          id,
          title: m[2] + (m[3] && m[3] !== m[2] ? ' (' + m[3] + ')' : ''),
          cover: mediaUrl(m[4]),
          url: BASE + '/' + LANG + '/coser/' + m[1] + '/1',
          mediaKind: 'comic'
        });
      }
      const pages = [];
      const pre = /\/(?:zh|en)\/cosers\/(\d+)/g;
      let pm;
      while ((pm = pre.exec(html))) pages.push(Number(pm[1]));
      const hasNext = pages.length ? Math.max.apply(null, pages) > p : items.length >= 20;
      return { items, page: p, hasNext };
    }

    const url = BASE + '/' + LANG + '/cosplays/' + p;
    const html = await this.getHtml(url);
    const items = extractCards(html);
    return {
      items,
      page: p,
      hasNext: paginationHasNextCosplays(html, p) || items.length >= 20
    };
  },

  async search({ keyword, page = 1 } = {}) {
    const q = String(keyword || '').trim();
    const p = Math.max(1, Math.floor(Number(page) || 1));
    if (!q) return { items: [], page: p, hasNext: false };

    if (/^\d+$/.test(q)) {
      try {
        const d = await this.detail(q);
        return {
          items: [
            {
              id: d.id,
              title: d.title,
              cover: d.cover,
              url: d.url,
              mediaKind: 'comic'
            }
          ],
          page: 1,
          hasNext: false
        };
      } catch (_) {
        return { items: [], page: 1, hasNext: false };
      }
    }

    const items = [];
    const seen = new Set();
    const ql = q.toLowerCase();

    for (let i = 1; i <= 3 && items.length < 40; i++) {
      let html;
      try {
        html = await this.getHtml(BASE + '/' + LANG + '/cosers/' + i);
      } catch (_) {
        break;
      }
      const re =
        /\\"id\\":(\d+),\\"name\\":\\"([^\\"]+)\\",\\"nameEnglish\\":\\"([^\\"]*)\\",\\"avatar\\":\\"([a-f0-9\-]+)\\"/gi;
      let m;
      while ((m = re.exec(html))) {
        const name = m[2];
        const en = m[3] || '';
        if (name.toLowerCase().indexOf(ql) < 0 && en.toLowerCase().indexOf(ql) < 0) continue;
        const id = 'coser:' + m[1];
        if (seen.has(id)) continue;
        seen.add(id);
        items.push({
          id,
          title: name + (en && en !== name ? ' (' + en + ')' : ''),
          cover: mediaUrl(m[4]),
          url: BASE + '/' + LANG + '/coser/' + m[1] + '/1',
          mediaKind: 'comic'
        });
      }
    }

    if (items.length < 10) {
      for (let i = 1; i <= 2; i++) {
        let html;
        try {
          html = await this.getHtml(BASE + '/' + LANG + '/cosplays/' + i);
        } catch (_) {
          break;
        }
        for (const c of extractCards(html)) {
          if (c.title.toLowerCase().indexOf(ql) < 0) continue;
          if (seen.has(c.id)) continue;
          seen.add(c.id);
          items.push(c);
        }
      }
    }

    const start = (p - 1) * 24;
    const slice = items.slice(start, start + 24);
    return { items: slice, page: p, hasNext: start + 24 < items.length };
  },

  async detail(id) {
    const raw = String(id || '').trim();
    if (!raw) throw Park.error('NOT_FOUND', '作品标识无效');

    if (raw.startsWith('coser:')) {
      const coserId = raw.slice(6);
      const url = BASE + '/' + LANG + '/coser/' + coserId + '/1';
      const html = await this.getHtml(url);
      const albums = extractCards(html);
      const doc = Park.html.parse(html);
      let title =
        txt(doc.querySelector('h1')) ||
        txt(doc.querySelector('title')) ||
        'Coser ' + coserId;
      title = title.replace(/\s*\|\s*Gallery Epic\s*$/i, '').trim();
      return {
        id: raw,
        title,
        cover: (albums[0] && albums[0].cover) || '',
        url,
        pages: albums.length,
        description: '共 ' + albums.length + ' 套图集（请从列表进入具体图集）',
        authors: [title.split(/\s/)[0]],
        chapters: null,
        thumbnails: albums.map((a) => a.cover).filter(Boolean)
      };
    }

    if (!/^\d+$/.test(raw)) throw Park.error('NOT_FOUND', '作品 ID 无效');

    const url = BASE + '/' + LANG + '/cosplay/' + raw;
    const html = await this.getHtml(url);
    const doc = Park.html.parse(html);
    let meta = parseCosplayDetail(html, raw);

    if (!meta || !meta.images.length) {
      const scraped = scrapeAllImageUrls(html);
      if (!scraped.length) throw Park.error('PARSE', '未解析到图集图片');
      if (!meta) {
        meta = {
          cover: scraped[0],
          photo: scraped.length,
          selfie: 0,
          sizeMb: 0,
          images: scraped,
          cosers: [],
          characters: [],
          parody: ''
        };
      } else {
        meta.images = scraped;
      }
    }

    let title = txt(doc.querySelector('h1'));
    if (!title) {
      const parts = [];
      if (meta.cosers[0]) parts.push(meta.cosers[0]);
      if (meta.characters[0]) parts.push(meta.characters[0]);
      title = parts.join(' ') || raw;
      if (meta.parody) title += '（' + meta.parody + '）';
    }
    title = title.replace(/\s*\|\s*Gallery Epic\s*$/i, '').trim();

    const descParts = [];
    if (meta.photo) descParts.push(meta.photo + ' 张照片');
    if (meta.selfie) descParts.push(meta.selfie + ' 张自拍');
    if (meta.sizeMb) {
      descParts.push(
        meta.sizeMb >= 1024
          ? (meta.sizeMb / 1024).toFixed(2) + ' GB'
          : meta.sizeMb + ' MB'
      );
    }
    if (meta.parody) descParts.push(meta.parody);

    return {
      id: raw,
      title,
      cover: meta.cover || meta.images[0],
      url,
      pages: meta.images.length,
      description: descParts.join(' · '),
      authors: meta.cosers,
      chapters: null,
      thumbnails: meta.images.slice()
    };
  },

  async chapter(id) {
    const raw = String(id || '').trim();
    if (!raw || raw.startsWith('coser:')) {
      throw Park.error('PARSE', '请打开具体图集进行阅读');
    }
    if (!/^\d+$/.test(raw)) throw Park.error('NOT_FOUND', '作品 ID 无效');

    const url = BASE + '/' + LANG + '/cosplay/' + raw;
    const html = await this.getHtml(url);
    let meta = parseCosplayDetail(html, raw);
    let images = (meta && meta.images) || [];
    if (!images.length) images = scrapeAllImageUrls(html);
    if (!images.length) throw Park.error('PARSE', '未解析到图集图片');

    const headers = pageHeaders(url);
    return {
      pages: images.map((imageUrl) => ({
        url: imageUrl,
        headers
      }))
    };
  },

  async thumbnails(id, page = 1) {
    const raw = String(id || '').trim();
    if (!raw || raw.startsWith('coser:') || !/^\d+$/.test(raw)) {
      return { thumbnails: [], hasNext: false };
    }
    const url = BASE + '/' + LANG + '/cosplay/' + raw;
    const html = await this.getHtml(url);
    const meta = parseCosplayDetail(html, raw);
    let images = (meta && meta.images) || scrapeAllImageUrls(html);
    const p = Math.max(1, Math.floor(Number(page) || 1));
    const size = 40;
    const start = (p - 1) * size;
    const slice = images.slice(start, start + size);
    const headers = pageHeaders(url);
    return {
      thumbnails: slice.map((u) => ({ url: u, headers })),
      hasNext: start + size < images.length
    };
  },

  async random() {
    const result = await this.feed('newest', { page: 1 });
    if (!result.items.length) throw Park.error('NOT_FOUND', '暂时没有可用作品');
    return result.items[Math.floor(Math.random() * result.items.length)].id;
  }
});
