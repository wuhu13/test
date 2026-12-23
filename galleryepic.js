/* galleryepic.uk — HentaiPark gallery source
 * Official CosplayTele-style: type comic + category gallery,
 * detail.chapters = null, detail.thumbnails = [urls] → 预览网格
 * v1.0.0
 */
const BASE = 'https://galleryepic.uk';
const MEDIA = 'https://static.galleryepic.xyz/image';
const LANG = 'zh'; // 中文路径；可改为 en

function txt(node) {
  return node ? Park.html.text(node).replace(/\s+/g, ' ').trim() : '';
}

function abs(value, base = BASE) {
  if (!value) return '';
  try {
    const u = new URL(String(value).trim(), base);
    if (u.protocol !== 'https:') return '';
    return u.href;
  } catch (_) { return ''; }
}

function mediaUrl(uuid) {
  if (!uuid) return '';
  const id = String(uuid).trim();
  if (!/^[a-f0-9-]{36}$/i.test(id)) return '';
  return MEDIA + '/' + id;
}

function cosplayInfo(value) {
  try {
    const u = new URL(value, BASE);
    if (!/^(www\.)?galleryepic\.uk$/i.test(u.hostname)) return null;
    const m = u.pathname.match(/\/(?:zh|en)\/cosplay\/(\d+)\/?/i) ||
      u.pathname.match(/\/cosplay\/(\d+)\/?/i);
    if (!m) return null;
    return { id: m[1] };
  } catch (_) { return null; }
}

/** Unescape a slice of Next.js RSC payload (quotes escaped as \"). */
function unescapeRsc(s) {
  return String(s || '')
    .replace(/\\"/g, '"')
    .replace(/\\\\/g, '\\');
}

/** Parse list cards from /zh/cosplays/{page} or /zh/coser/{id}/{page} HTML. */
function extractCards(html) {
  const out = [];
  const seen = new Set();
  const re = /\\"id\\":(\d+),\\"cover\\":\\"([a-f0-9\-]+)\\"/g;
  let m;
  while ((m = re.exec(html))) {
    const id = m[1];
    if (seen.has(id)) continue;
    seen.add(id);
    const chunk = html.slice(m.index, m.index + 2800);
    const photoM = chunk.match(/\\"photo\\":(\d+)/);
    const selfieM = chunk.match(/\\"selfie\\":(\d+)/);
    const coverColM = chunk.match(/\\"coverColumn\\":\\"([a-f0-9\-]+)\\"/);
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
    out.push({
      id,
      title,
      cover: mediaUrl(coverUuid),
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

function paginationHasNextCoser(html, coserId, page) {
  const re = new RegExp('/(?:zh|en)/coser/' + coserId + '/(\\d+)', 'g');
  const pages = [];
  let m;
  while ((m = re.exec(html))) pages.push(Number(m[1]));
  if (!pages.length) return false;
  return Math.max.apply(null, pages) > page;
}

/** Parse full cosplay detail from RSC payload. */
function parseCosplayDetail(html, id) {
  const marker = '\\"cosplay\\":{\\"id\\":' + id;
  let idx = html.indexOf(marker);
  if (idx < 0) {
    // fallback: any cosplay block with this id
    const m = html.match(new RegExp('\\\\"id\\\\":' + id + ',\\\\"cover\\\\":\\\\"([a-f0-9\\-]+)\\\\"'));
    if (!m) return null;
    idx = m.index;
  }
  const chunk = html.slice(idx, idx + 120000);

  const coverM = chunk.match(/\\"cover\\":\\"([a-f0-9\-]+)\\"/);
  const coverColM = chunk.match(/\\"coverColumn\\":\\"([a-f0-9\-]+)\\"/);
  const photoM = chunk.match(/\\"photo\\":(\d+)/);
  const selfieM = chunk.match(/\\"selfie\\":(\d+)/);
  const sizeM = chunk.match(/\\"size\\":(\d+)/);

  let images = [];
  const imgM = chunk.match(/\\"images\\":\[((?:\\"[a-f0-9\-]+\\",?)*)\]/);
  if (imgM) {
    const ids = imgM[1].match(/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}/g) || [];
    const seen = new Set();
    for (const u of ids) {
      if (seen.has(u)) continue;
      seen.add(u);
      images.push(mediaUrl(u));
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
  version: '1.0.0',
  minAppVersion: '0.9.2',
  type: 'comic',
  category: 'gallery',
  description: 'Gallery Epic Cosplay/写真图集。官方 gallery 预览（chapters:null + thumbnails）。',
  homepage: BASE + '/' + LANG,
  domains: ['galleryepic.uk', 'www.galleryepic.uk', 'static.galleryepic.xyz'],
  language: 'zh',
  network: { mode: 'browser', origin: BASE, vpnHint: true },
  imageHeaders: {
    Referer: BASE + '/',
    Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8'
  },
  browseLayout: 'grid',
  defaultFeed: 'newest',
  feeds: [
    { key: 'newest', label: '最新图集' },
    { key: 'cosers', label: 'Coser 列表' }
  ],
  searchHint: '搜索 Coser 名或作品 ID',
  linkPatterns: [
    'galleryepic\\.uk/(?:zh|en)/cosplay/(\\d+)',
    'galleryepic\\.uk/cosplay/(\\d+)'
  ],
  idPattern: '^\\d+$',
  BASE,

  async getHtml(url) {
    const response = await this.http.get(url);
    if (!response.ok) {
      if (response.status === 404) throw Park.error('NOT_FOUND', '页面不存在');
      throw Park.error('HTTP', '请求失败：' + response.status, { status: response.status });
    }
    if (!response.body) throw Park.error('PARSE', '页面为空');
    return response.body;
  },

  async getDoc(url) {
    const body = await this.getHtml(url);
    return Park.html.parse(body);
  },

  async feed(key, { page = 1 } = {}) {
    const p = Math.max(1, Math.floor(Number(page) || 1));

    if (key === 'cosers') {
      const url = BASE + '/' + LANG + '/cosers/' + p;
      const html = await this.getHtml(url);
      const doc = Park.html.parse(html);
      const items = [];
      const seen = new Set();
      // RSC: coser cards with id + name + avatar
      const re = /\\"id\\":(\d+),\\"name\\":\\"([^\\"]+)\\",\\"nameEnglish\\":\\"([^\\"]*)\\",\\"avatar\\":\\"([a-f0-9\-]+)\\"/g;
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
      // fallback: links
      if (!items.length) {
        for (const a of doc.querySelectorAll('a[href*="/coser/"]')) {
          const href = a.getAttribute('href') || '';
          const mm = href.match(/\/coser\/(\d+)/);
          if (!mm || seen.has('coser:' + mm[1])) continue;
          seen.add('coser:' + mm[1]);
          const name = txt(a);
          if (!name) continue;
          items.push({
            id: 'coser:' + mm[1],
            title: name,
            cover: '',
            url: BASE + '/' + LANG + '/coser/' + mm[1] + '/1',
            mediaKind: 'comic'
          });
        }
      }
      const pages = [];
      const pre = /\/(?:zh|en)\/cosers\/(\d+)/g;
      let pm;
      while ((pm = pre.exec(html))) pages.push(Number(pm[1]));
      const hasNext = pages.length ? Math.max.apply(null, pages) > p : items.length >= 20;
      return { items, page: p, hasNext };
    }

    // newest cosplays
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

    // numeric id → single work
    if (/^\d+$/.test(q)) {
      try {
        const d = await this.detail(q);
        return {
          items: [{
            id: d.id,
            title: d.title,
            cover: d.cover,
            url: d.url,
            mediaKind: 'comic'
          }],
          page: 1,
          hasNext: false
        };
      } catch (_) {
        return { items: [], page: 1, hasNext: false };
      }
    }

    // Match coser by name from coser directory pages (search API is gated)
    const items = [];
    const seen = new Set();
    const maxPages = 3;
    for (let i = 1; i <= maxPages && items.length < 40; i++) {
      const url = BASE + '/' + LANG + '/cosers/' + i;
      let html;
      try {
        html = await this.getHtml(url);
      } catch (_) { break; }
      const re = /\\"id\\":(\d+),\\"name\\":\\"([^\\"]+)\\",\\"nameEnglish\\":\\"([^\\"]*)\\",\\"avatar\\":\\"([a-f0-9\-]+)\\"/g;
      let m;
      const ql = q.toLowerCase();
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

    // Also try latest list titles containing keyword
    if (items.length < 10) {
      for (let i = 1; i <= 2; i++) {
        let html;
        try {
          html = await this.getHtml(BASE + '/' + LANG + '/cosplays/' + i);
        } catch (_) { break; }
        const cards = extractCards(html);
        for (const c of cards) {
          if (c.title.toLowerCase().indexOf(q.toLowerCase()) < 0) continue;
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

    // Coser directory → list their albums as thumbnails overview
    if (raw.startsWith('coser:')) {
      const coserId = raw.slice(6);
      const url = BASE + '/' + LANG + '/coser/' + coserId + '/1';
      const html = await this.getHtml(url);
      const albums = extractCards(html);
      const doc = Park.html.parse(html);
      let title = txt(doc.querySelector('h1')) || txt(doc.querySelector('title')) || ('Coser ' + coserId);
      title = title.replace(/\s*\|\s*Gallery Epic\s*$/i, '').trim();
      const cover = (albums[0] && albums[0].cover) || '';
      return {
        id: raw,
        title,
        cover,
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
    const meta = parseCosplayDetail(html, raw);
    if (!meta || !meta.images.length) {
      // fallback: scrape static.galleryepic.xyz/image/uuid from HTML
      const uuids = [];
      const seen = new Set();
      const ure = /static\.galleryepic\.xyz\/image\/([a-f0-9\-]{36})/g;
      let um;
      while ((um = ure.exec(html))) {
        if (seen.has(um[1])) continue;
        seen.add(um[1]);
        uuids.push(mediaUrl(um[1]));
      }
      if (!uuids.length) throw Park.error('PARSE', '未解析到图集图片');
      if (!meta) {
        return {
          id: raw,
          title: (txt(doc.querySelector('h1')) || txt(doc.querySelector('title')) || raw)
            .replace(/\s*\|\s*Gallery Epic\s*$/i, '').trim(),
          cover: uuids[0],
          url,
          pages: uuids.length,
          description: '',
          authors: [],
          chapters: null,
          thumbnails: uuids.slice()
        };
      }
      meta.images = uuids;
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
    if (meta.sizeMb) descParts.push((meta.sizeMb >= 1024 ? (meta.sizeMb / 1024).toFixed(2) + ' GB' : meta.sizeMb + ' MB'));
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
      // CosplayTele pattern → 详情预览网格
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
    const meta = parseCosplayDetail(html, raw);
    let images = (meta && meta.images) || [];
    if (!images.length) {
      const seen = new Set();
      const ure = /static\.galleryepic\.xyz\/image\/([a-f0-9\-]{36})/g;
      let um;
      while ((um = ure.exec(html))) {
        if (seen.has(um[1])) continue;
        seen.add(um[1]);
        images.push(mediaUrl(um[1]));
      }
    }
    if (!images.length) throw Park.error('PARSE', '未解析到图集图片');

    return {
      pages: images.map((url) => ({
        url,
        headers: {
          Referer: BASE + '/',
          Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8'
        }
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
    const images = (meta && meta.images) || [];
    const p = Math.max(1, Math.floor(Number(page) || 1));
    const size = 40;
    const start = (p - 1) * size;
    const slice = images.slice(start, start + size);
    return {
      thumbnails: slice.map((u) => ({ url: u })),
      hasNext: start + size < images.length
    };
  },

  async random() {
    const result = await this.feed('newest', { page: 1 });
    if (!result.items.length) throw Park.error('NOT_FOUND', '暂时没有可用作品');
    return result.items[Math.floor(Math.random() * result.items.length)].id;
  }
});
