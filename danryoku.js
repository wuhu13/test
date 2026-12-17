Park.register({
  key: 'danryoku',
  name: 'Danryoku',
  version: '0.1.0',
  minAppVersion: '0.15.0',
  type: 'comic',
  category: 'gallery',
  color: '#111111',
  description: 'Danryoku 写真 / Cosplay / NSFW 图集',
  homepage: 'https://danryoku.com',
  domains: ['danryoku.com', 'img.danryoku.com'],
  linkPatterns: [
    'danryoku\\.com/([^/]+)/?',
    'danryoku\\.com/category/[^/]+/([^/]+)/?'
  ],
  idPattern: '^[a-zA-Z0-9\\-_%]+$',
  imageHeaders: {
    Referer: 'https://danryoku.com/'
  },
  network: { mode: 'auto' },
  defaultFeed: 'nsfw',
  feeds: [
    { key: 'nsfw', label: 'NSFW' },
    { key: 'cosplay', label: 'Cosplay' },
    { key: 'latest', label: '最新' }
  ],

  async feed(key, { page = 1 }) {
    let url;
    if (key === 'nsfw') {
      url = page === 1
        ? 'https://danryoku.com/category/nsfw/'
        : `https://danryoku.com/category/nsfw/page/${page}/`;
    } else if (key === 'cosplay') {
      url = page === 1
        ? 'https://danryoku.com/category/cosplay/'
        : `https://danryoku.com/category/cosplay/page/${page}/`;
    } else {
      // latest
      url = page === 1
        ? 'https://danryoku.com/'
        : `https://danryoku.com/page/${page}/`;
    }

    const html = await this.http.text(url);
    const doc = Park.html.parse(html);

    const items = [...doc.querySelectorAll('article.post')].map((el) => {
      const link = el.querySelector('h2 a, .gb-headline a, a[href*="danryoku.com/"]');
      const img = el.querySelector('img');
      if (!link) return null;

      const href = link.href || link.getAttribute('href') || '';
      const id = extractId(href);
      if (!id) return null;

      const title = Park.html.text(link) || img?.alt || id;
      let cover = img?.getAttribute('data-lazy-src')
        || img?.getAttribute('data-src')
        || img?.src
        || '';

      // 过滤掉占位 svg
      if (cover.startsWith('data:image/svg')) cover = '';

      return {
        id,
        title,
        cover: cover || undefined,
      };
    }).filter(Boolean);

    const hasNext = !!doc.querySelector('a.next, .next.page-numbers, a[href*="/page/"]');

    return {
      items,
      hasNext,
      page,
    };
  },

  async search({ keyword, page = 1 }) {
    const url = page === 1
      ? `https://danryoku.com/?s=${encodeURIComponent(keyword)}`
      : `https://danryoku.com/page/\( {page}/?s= \){encodeURIComponent(keyword)}`;

    const html = await this.http.text(url);
    const doc = Park.html.parse(html);

    const items = [...doc.querySelectorAll('article.post')].map((el) => {
      const link = el.querySelector('h2 a, .gb-headline a, a[href*="danryoku.com/"]');
      const img = el.querySelector('img');
      if (!link) return null;

      const href = link.href || link.getAttribute('href') || '';
      const id = extractId(href);
      if (!id) return null;

      const title = Park.html.text(link) || img?.alt || id;
      let cover = img?.getAttribute('data-lazy-src')
        || img?.getAttribute('data-src')
        || img?.src
        || '';
      if (cover.startsWith('data:image/svg')) cover = '';

      return { id, title, cover: cover || undefined };
    }).filter(Boolean);

    const hasNext = !!doc.querySelector('a.next, .next.page-numbers');

    return { items, hasNext, page };
  },

  async detail(id) {
    const url = `https://danryoku.com/${id}/`;
    const html = await this.http.text(url);
    const doc = Park.html.parse(html);

    const titleEl = doc.querySelector('h1, .entry-title, .gb-headline');
    const title = Park.html.text(titleEl) || id;

    // 封面
    let cover = '';
    const thumb = doc.querySelector('img.wp-post-image, .attachment-post-thumbnail');
    if (thumb) {
      cover = thumb.getAttribute('data-lazy-src')
        || thumb.getAttribute('data-src')
        || thumb.src
        || '';
    }

    // 收集正文图片（作为章节）
    const images = [];
    const imgNodes = doc.querySelectorAll(
      '.entry-content img, .post-content img, article img.aligncenter, article img.wp-image, img.size-full'
    );

    for (const img of imgNodes) {
      let src = img.getAttribute('data-lazy-src')
        || img.getAttribute('data-src')
        || img.src
        || '';
      if (!src || src.startsWith('data:image/svg') || !src.includes('danryoku.com')) continue;
      // 去掉可能的尺寸参数
      src = src.split('?')[0];
      if (!images.includes(src)) images.push(src);
    }

    // 如果封面也在列表里，保证封面在第一位
    if (cover && !images.includes(cover) && cover.includes('danryoku.com')) {
      images.unshift(cover);
    }

    return {
      id,
      title,
      cover: cover || (images[0] || undefined),
      chapters: images.length > 0
        ? [{ id: '1', title: '图集', pageCount: images.length }]
        : [],
    };
  },

  async chapter(id, chapterId) {
    // 本站一个作品只有一个章节（整本图集）
    // 本站一个作品只有一个章节（整本图集）
    const url = `https://danryoku.com/${id}/`;
    const html = await this.http.text(url);
    const doc = Park.html.parse(html);

    const images = [];
    const imgNodes = doc.querySelectorAll(
      '.entry-content img, .post-content img, article img.aligncenter, article img.wp-image, img.size-full'
    );

    for (const img of imgNodes) {
      let src = img.getAttribute('data-lazy-src')
        || img.getAttribute('data-src')
        || img.src
        || '';
      if (!src || src.startsWith('data:image/svg') || !src.includes('danryoku.com')) continue;
      src = src.split('?')[0];
      if (!images.includes(src)) images.push(src);
    }

    return {
      id: chapterId || '1',
      title: '图集',
      images: images.map((url) => ({ url })),
    };
  },
});

/** 从链接提取作品 ID（slug） */
function extractId(href) {
  if (!href) return null;
  try {
    const u = new URL(href, 'https://danryoku.com');
    const parts = u.pathname.split('/').filter(Boolean);
    // 排除 category、page、tag 等路径
    if (parts.length === 0) return null;
    if (['category', 'tag', 'page', 'author', 'video', 'article'].includes(parts[0])) {
      return null;
    }
    // 取最后一个有意义的 path 段作为 id
    return decodeURIComponent(parts[parts.length - 1]);
  } catch {
    return null;
  }
}