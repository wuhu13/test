
'use strict';

/**
 * 小芸音乐（修复版）— MusicFree 插件
 * 保留网易云搜索/歌词/歌单基础能力；播放地址采用多接口顺序尝试。
 * 备用接口来自原插件中已有的 share.duanx.cn 地址结构，
 * 未能保证第三方服务持续可用。
 */
const axios = require('axios');
const CryptoJS = require('crypto-js');
const qs = require('qs');
const bigInt = require('big-integer');

const PAGE_SIZE = 30;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36';

const NETEASE_HEADERS = {
  'User-Agent': UA,
  'Content-Type': 'application/x-www-form-urlencoded',
  'Referer': 'https://music.163.com/',
  'Origin': 'https://music.163.com',
  'Accept': '*/*'
};

const QUALITY = {
  low: '128k',
  standard: '320k',
  high: '320k',
  super: '320k'
};

function randomKey() {
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let out = '';
  for (let i = 0; i < 16; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function aes(text, key) {
  const keyWord = CryptoJS.enc.Utf8.parse(key);
  const iv = CryptoJS.enc.Utf8.parse('0102030405060708');

  return CryptoJS.AES.encrypt(text, keyWord, {
    iv,
    mode: CryptoJS.mode.CBC,
    padding: CryptoJS.pad.Pkcs7
  }).toString();
}

function rsa(text) {
  const pubKey = '00e0b509f6259df8642dbc35662901477df22677ec152b5ff68ace615bb7b725152b3ab17a876aea8a5aa76d2e417629ec4ee341f56135fccf695280104e0312ecbda92557c93870114af6c9d05c4f7f0c3685b7a46bee255932575cce10b424d813cfe4875d3e82047b97ddef52741d546b8e289dc6935b3ece0462db0a22b8e7';

  const reversed = text.split('').reverse().join('');
  const hex = Array.from(reversed)
    .map(c => c.charCodeAt(0).toString(16).padStart(2, '0'))
    .join('');

  return bigInt(hex, 16)
    .modPow(bigInt('010001', 16), bigInt(pubKey, 16))
    .toString(16)
    .padStart(256, '0');
}

function encryptedParams(data) {
  const first = aes(JSON.stringify(data), '0CoJUm6Qyw8W8jud');
  const key = randomKey();

  return qs.stringify({
    params: aes(first, key),
    encSecKey: rsa(key)
  });
}

function songItem(song) {
  const album = song.al || song.album || {};
  const artists = song.ar || song.artists || [];

  return {
    id: String(song.id),
    title: song.name || '未知歌曲',
    artist: artists.map(x => x.name).join(' / ') || '未知歌手',
    album: album.name || '',
    artwork: album.picUrl || album.blurPicUrl || '',
    url: `https://share.duanx.cn/url/wy/${song.id}/128k`,
    qualities: {
      low: { size: song.l && song.l.size },
      standard: { size: song.m && song.m.size },
      high: { size: song.h && song.h.size },
      super: { size: song.sq && song.sq.size }
    }
  };
}

async function postNetease(path, data) {
  const response = await axios.post(
    `https://music.163.com${path}`,
    encryptedParams(data),
    {
      headers: NETEASE_HEADERS,
      timeout: 15000
    }
  );

  return response.data;
}

async function search(query, page, type) {
  const types = {
    music: 1,
    album: 10,
    artist: 100,
    sheet: 1000,
    lyric: 1006
  };

  const res = await postNetease('/weapi/search/get', {
    s: query,
    limit: PAGE_SIZE,
    type: types[type] || 1,
    offset: (page - 1) * PAGE_SIZE,
    csrf_token: ''
  });

  const result = res && res.result ? res.result : {};

  if (type === 'music') {
    const data = (result.songs || []).map(songItem);
    return {
      isEnd: (result.songCount || 0) <= page * PAGE_SIZE,
      data
    };
  }

  if (type === 'album') {
    const data = (result.albums || []).map(a => ({
      id: String(a.id),
      title: a.name,
      artist: a.artist && a.artist.name,
      artwork: a.picUrl,
      date: a.publishTime
        ? new Date(a.publishTime).toISOString().slice(0, 10)
        : ''
    }));

    return {
      isEnd: (result.albumCount || 0) <= page * PAGE_SIZE,
      data
    };
  }

  if (type === 'artist') {
    const data = (result.artists || []).map(a => ({
      id: String(a.id),
      name: a.name,
      avatar: a.img1v1Url,
      worksNum: a.albumSize
    }));

    return {
      isEnd: (result.artistCount || 0) <= page * PAGE_SIZE,
      data
    };
  }

  if (type === 'sheet') {
    const data = (result.playlists || []).map(p => ({
      id: String(p.id),
      title: p.name,
      artist: p.creator && p.creator.nickname,
      coverImg: p.coverImgUrl,
      artwork: p.coverImgUrl,
      playCount: p.playCount,
      worksNum: p.trackCount
    }));

    return {
      isEnd: (result.playlistCount || 0) <= page * PAGE_SIZE,
      data
    };
  }

  if (type === 'lyric') {
    const data = (result.songs || []).map(s => ({
      id: String(s.id),
      title: s.name,
      artist: (s.ar || []).map(a => a.name).join(' / '),
      artwork: s.al && s.al.picUrl,
      album: s.al && s.al.name
    }));

    return {
      isEnd: (result.songCount || 0) <= page * PAGE_SIZE,
      data
    };
  }

  return {
    isEnd: true,
    data: []
  };
}

function extractPlayableUrl(payload) {
  if (!payload) return '';

  if (
    typeof payload === 'string' &&
    /^https?:\/\//i.test(payload)
  ) {
    return payload;
  }

  const candidates = [
    payload.url,
    payload.data && payload.data.url,
    payload.data && payload.data.playUrl,
    payload.playUrl,
    payload.data && payload.data.src,
    payload.src
  ];

  return candidates.find(
    x => typeof x === 'string' && /^https?:\/\//i.test(x)
  ) || '';
}

async function tryJsonEndpoint(url, headers) {
  const response = await axios.get(url, {
    headers: headers || {},
    timeout: 12000,
    maxRedirects: 5
  });

  const result = extractPlayableUrl(response.data);

  if (!result) {
    throw new Error(
      `接口未返回有效音频 URL（HTTP ${response.status}）`
    );
  }

  return result;
}

/**
 * 播放地址获取：
 * 1. 优先使用 lxmusicapi
 * 2. 失败后尝试 share.duanx.cn
 */
async function getMediaSource(musicItem, quality) {
  if (!musicItem || !musicItem.id) {
    throw new Error('歌曲缺少网易云歌曲 ID');
  }

  const id = encodeURIComponent(String(musicItem.id));
  const level = QUALITY[quality] || '320k';
  const errors = [];

  // 主接口
  try {
    const url = await tryJsonEndpoint(
      `https://lxmusicapi.onrender.com/url/wy/${id}/${level}`,
      {
        'X-Request-Key': 'share-v3',
        'User-Agent': UA
      }
    );

    return { url };
  } catch (e) {
    errors.push(`主接口：${e.message || e}`);
  }

  // 备用接口
  const fallback =
    `https://share.duanx.cn/url/wy/${id}/` +
    (level === '128k' ? '128k' : '320k');

  try {
    const response = await axios.get(fallback, {
      headers: {
        'User-Agent': UA,
        'Referer': 'https://music.163.com/'
      },
      timeout: 12000,
      maxRedirects: 5,
      responseType: 'text',
      validateStatus: s => s >= 200 && s < 400
    });

    const finalUrl =
      response.request &&
      response.request.res &&
      response.request.res.responseUrl;

    const contentType =
      (response.headers && response.headers['content-type']) || '';

    if (
      finalUrl &&
      /^https?:\/\//i.test(finalUrl) &&
      !/json|text\/html/i.test(contentType)
    ) {
      return { url: finalUrl };
    }

    if (/audio|mpeg|mp4|ogg|octet-stream/i.test(contentType)) {
      return { url: fallback };
    }

    // 兼容 JSON 格式的备用接口响应
    try {
      const text = typeof response.data === 'string'
        ? response.data
        : JSON.stringify(response.data);

      const parsed = JSON.parse(text);
      const parsedUrl = extractPlayableUrl(parsed);

      if (parsedUrl) {
        return { url: parsedUrl };
      }
    } catch (_) {}

    throw new Error(
      `备用接口响应不是可识别的音频流（${contentType || '未知类型'}）`
    );
  } catch (e) {
    errors.push(`备用接口：${e.message || e}`);
  }

  throw new Error(
    `歌曲暂时无法获取播放地址。${errors.join('；')}`
  );
}

async function getLyric(musicItem) {
  const res = await postNetease(
    '/weapi/song/lyric?csrf_token=',
    {
      id: musicItem.id,
      lv: -1,
      tv: -1,
      csrf_token: ''
    }
  );

  return {
    rawLrc:
      (res.lrc && res.lrc.lyric) ||
      (res.tlyric && res.tlyric.lyric) ||
      ''
  };
}

async function getMusicInfo(musicItem) {
  const res = await axios.get(
    'https://music.163.com/api/song/detail/',
    {
      params: {
        id: musicItem.id,
        ids: `[${musicItem.id}]`
      },
      headers: NETEASE_HEADERS,
      timeout: 15000
    }
  );

  const song = res.data && res.data.songs && res.data.songs[0];

  return {
    artwork:
      song && song.album && song.album.picUrl ||
      musicItem.artwork ||
      ''
  };
}

async function getSheetMusicById(id) {
  const res = await axios.get(
    'https://music.163.com/api/v3/playlist/detail',
    {
      params: {
        id,
        n: 5000
      },
      headers: NETEASE_HEADERS,
      timeout: 20000
    }
  );

  const tracks =
    res.data &&
    res.data.playlist &&
    res.data.playlist.tracks ||
    [];

  return tracks.map(songItem);
}

async function getMusicSheetInfo(sheet, page) {
  const all = await getSheetMusicById(sheet.id);
  const start = (page - 1) * 40;
  const list = all.slice(start, start + 40);

  return {
    isEnd: all.length <= page * 40,
    musicList: list,
    ...(page === 1
      ? { _trackIds: all.map(x => x.id) }
      : {})
  };
}

async function importMusicSheet(input) {
  const match = String(input).match(
    /(?:playlist\?id=|playlist\/)(\d+)|^\s*(\d+)\s*$/
  );

  const id = match && (match[1] || match[2]);

  if (!id) {
    throw new Error('无法识别网易云歌单链接或 ID');
  }

  return getSheetMusicById(id);
}

async function getTopLists() {
  const html = (
    await axios.get(
      'https://music.163.com/discover/toplist',
      {
        headers: NETEASE_HEADERS,
        timeout: 15000
      }
    )
  ).data;

  const cheerio = require('cheerio');
  const $ = cheerio.load(html);
  const groups = [];

  $('.n-minelst').children().each((_, el) => {
    const node = $(el);

    if (el.tagName === 'h2') {
      groups.push({
        title: node.text(),
        data: []
      });
    }

    if (el.tagName === 'ul' && groups.length) {
      node.children().each((__, item) => {
        const e = $(item);
        const id = e.attr('data-res-id');

        if (id) {
          groups[groups.length - 1].data.push({
            id,
            title: e.find('p.name').text(),
            coverImg: e.find('img').attr('src') || ''
          });
        }
      });
    }
  });

  return groups;
}

async function getTopListDetail(item) {
  return Object.assign({}, item, {
    musicList: await getSheetMusicById(item.id)
  });
}

async function getRecommendSheetTags() {
  const res = await postNetease(
    '/weapi/playlist/catalogue',
    { csrf_token: '' }
  );

  const categories = res.categories || {};

  const groups = Object.entries(categories).map(
    ([id, title]) => ({
      id,
      title,
      data: []
    })
  );

  const byId = {};

  groups.forEach(g => {
    byId[g.id] = g;
  });

  const pinned = [];

  (res.sub || []).forEach(tag => {
    const item = {
      id: tag.name,
      title: tag.name
    };

    if (tag.hot) {
      pinned.push(item);
    }

    if (byId[tag.category]) {
      byId[tag.category].data.push(item);
    }
  });

  return {
    pinned,
    data: groups
  };
}

async function getRecommendSheetsByTag(tag, page) {
  const size = 20;

  const res = await postNetease(
    '/weapi/playlist/list',
    {
      cat: tag.id || '全部',
      order: 'hot',
      limit: size,
      offset: (page - 1) * size,
      total: true,
      csrf_token: ''
    }
  );

  const data = (res.playlists || []).map(p => ({
    id: String(p.id),
    title: p.name,
    artist: p.creator && p.creator.nickname,
    artwork: p.coverImgUrl,
    playCount: p.playCount,
    createUserId: p.userId,
    createTime: p.createTime,
    description: p.description
  }));

  return {
    isEnd: res.more !== true,
    data
  };
}

module.exports = {
  platform: '小芸音乐（修复版）',
  author: 'ChatGPT',
  version: '1.0.0',
  appVersion: '>0.1.0-alpha.0',
  srcUrl: 'https://fastly.jsdelivr.net/gh/Huibq/keep-alive/Music_Free/xiaoyun.js',
  cacheControl: 'no-store',

  supportedSearchType: [
    'music',
    'album',
    'sheet',
    'artist',
    'lyric'
  ],

  async search(query, page, type) {
    return search(query, page, type);
  },

  getMediaSource,
  getMusicInfo,
  getLyric,
  getMusicSheetInfo,
  importMusicSheet,
  getTopLists,
  getTopListDetail,

  async getAlbumInfo(album) {
    const res = await postNetease(
      `/weapi/v1/album/${album.id}?csrf_token=`,
      { csrf_token: '' }
    );

    return {
      albumItem: {
        description:
          res.album && res.album.description || ''
      },
      musicList: (res.songs || []).map(songItem)
    };
  },

  async getArtistWorks(artist, page, type) {
    const path = type === 'album'
      ? `/weapi/artist/albums/${artist.id}?csrf_token=`
      : `/weapi/v1/artist/${artist.id}?csrf_token=`;

    const res = await postNetease(
      path,
      { csrf_token: '' }
    );

    const data = type === 'album'
      ? (res.hotAlbums || []).map(a => ({
          id: String(a.id),
          title: a.name,
          artist: a.artist && a.artist.name,
          artwork: a.picUrl
        }))
      : (res.hotSongs || []).map(songItem);

    return {
      isEnd: true,
      data
    };
  },

  getRecommendSheetTags,
  getRecommendSheetsByTag
};
