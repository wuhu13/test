/**
 * 飞鸟·轻音 MusicFree 音源插件
 * API 来源：用户提供的飞鸟·轻音网站源码
 * 功能：歌曲搜索、多来源聚合、音质解析、封面、歌词
 *
 * 注意：本插件通过网站 API 获取音频地址、封面 URL 和 LRC 歌词。
 * MusicFree 插件协议不提供把封面/LRC 强制写入下载音频 ID3/FLAC 标签的接口。
 */

const BASE_URLS = [
  "https://music.xn--q35am7h.site/",
  "http://music.xn--q35am7h.site/",
];

const SOURCES = ["酷我音乐", "QQ音乐", "网易云音乐"];
const PLATFORM = "飞鸟·轻音";

function encode(value) {
  return encodeURIComponent(String(value == null ? "" : value));
}

async function requestJson(api, params) {
  const query = Object.keys(params || {})
    .map((key) => encode(key) + "=" + encode(params[key]))
    .join("&");
  const urlPath = "?api=" + encode(api) + (query ? "&" + query : "");
  let lastError;

  for (const base of BASE_URLS) {
    const url = base + urlPath;
    try {
      // MusicFree 插件运行环境通常提供 axios；保留 fetch 作为兼容回退。
      if (typeof axios !== "undefined" && axios && typeof axios.get === "function") {
        const response = await axios.get(url, {
          timeout: 18000,
          headers: {
            Accept: "application/json, text/plain, */*",
            "User-Agent": "Mozilla/5.0 MusicFree/FeiNiaoPlugin",
          },
        });
        return response && response.data;
      }
      if (typeof fetch === "function") {
        const response = await fetch(url, {
          method: "GET",
          headers: { Accept: "application/json, text/plain, */*" },
        });
        if (!response.ok) throw new Error("HTTP " + response.status);
        return await response.json();
      }
      throw new Error("当前 MusicFree 插件环境没有可用的 HTTP 请求接口");
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error("飞鸟·轻音 API 请求失败");
}

function getSongId(item) {
  return item && (item.rid != null ? item.rid : item.id);
}

function getSourceName(item) {
  return (item && item._sourceName) || SOURCES[0];
}

function qualityRank(item) {
  const label = String((item && (item.ts || item.name || item.quality)) || "").toLowerCase();
  if (/his|无损/.test(label)) return 5;
  if (/sq|超品/.test(label)) return 4;
  if (/hq|高品/.test(label)) return 3;
  if (/mq|普通/.test(label)) return 2;
  if (/lq|标准/.test(label)) return 1;
  return 0;
}

function qualityTarget(quality) {
  switch (String(quality || "standard").toLowerCase()) {
    case "super": return 5;
    case "high": return 3;
    case "low": return 1;
    default: return 2;
  }
}

function chooseQuality(list, quality) {
  if (!Array.isArray(list) || !list.length) return null;
  const valid = list.filter((item) => item && item.url);
  if (!valid.length) return null;

  const target = qualityTarget(quality);
  valid.sort((a, b) => qualityRank(b) - qualityRank(a));

  // super/high/standard/low 分别优先匹配对应档位；档位缺失时选最接近的可用档。
  if (target === 5) return valid[0];
  if (target === 4) {
    return valid.find((x) => qualityRank(x) === 4) ||
      valid.find((x) => qualityRank(x) === 3) || valid[0];
  }
  if (target === 3) {
    return valid.find((x) => qualityRank(x) === 3) ||
      valid.find((x) => qualityRank(x) === 4) ||
      valid.find((x) => qualityRank(x) === 2) || valid[0];
  }
  if (target === 2) {
    return valid.find((x) => qualityRank(x) === 2) ||
      valid.find((x) => qualityRank(x) === 3) ||
      valid.find((x) => qualityRank(x) === 1) || valid[valid.length - 1];
  }
  return valid.find((x) => qualityRank(x) === 1) || valid[valid.length - 1];
}

function normalizeSong(song, sourceName) {
  if (!song) return null;
  const rid = song.rid != null ? song.rid : song.id;
  if (rid == null) return null;

  const title = song.name || song.title || "未知歌曲";
  const artist = song.artist || song.singer || song.artist_name || "未知歌手";
  const artwork = song.pic || song.cover || song.artwork || "";

  let duration;
  if (typeof song.duration === "number") {
    duration = song.duration > 1000 ? Math.floor(song.duration / 1000) : song.duration;
  } else if (typeof song.duration === "string") {
    const n = Number(song.duration);
    if (Number.isFinite(n)) duration = n > 1000 ? Math.floor(n / 1000) : n;
  }

  return {
    id: String(rid),
    rid: String(rid),
    title,
    artist,
    artwork,
    album: song.album || song.albumName || "",
    duration,
    platform: PLATFORM,
    _sourceName: sourceName,
    _rawPic: artwork,
  };
}

async function searchOneSource(query, page, sourceName) {
  const json = await requestJson("search_with_source", {
    key: query,
    pn: page,
    source: sourceName,
  });
  const payload = json && json.data;
  const songs = payload && Array.isArray(payload.songs) ? payload.songs : [];
  return {
    data: songs.map((song) => normalizeSong(song, sourceName)).filter(Boolean),
    hasMore: !!(payload && payload.hasMore),
  };
}

async function getSongQualities(item) {
  const id = getSongId(item);
  if (id == null) throw new Error("歌曲缺少 ID");
  const json = await requestJson("get_song_with_source", {
    id,
    source: getSourceName(item),
  });
  const list = json && Array.isArray(json.data) ? json.data : [];
  if (!list.length) throw new Error("该歌曲暂时没有可用音源");
  return { list, pic: json.pic || item.artwork || item._rawPic || "" };
}

module.exports = {
  platform: PLATFORM,
  author: "OpenAI",
  version: "1.0.0",
  description: "飞鸟·轻音多来源音乐插件，支持搜索、播放、封面和歌词。",
  supportedSearchType: ["music", "lyric"],

  async search(query, page, type) {
    if (type && type !== "music" && type !== "lyric") {
      return { isEnd: true, data: [] };
    }
    const keyword = String(query || "").trim();
    if (!keyword) return { isEnd: true, data: [] };

    const currentPage = Math.max(1, Number(page) || 1);
    const settled = await Promise.allSettled(
      SOURCES.map((sourceName) => searchOneSource(keyword, currentPage, sourceName))
    );

    const results = [];
    let anySourceHasMore = false;
    const seen = new Set();

    for (let i = 0; i < settled.length; i++) {
      const result = settled[i];
      if (result.status !== "fulfilled") continue;
      anySourceHasMore = anySourceHasMore || result.value.hasMore;
      for (const song of result.value.data) {
        // 同一平台同一 ID 去重；保留不同平台的同名歌曲供用户选择。
        const key = song._sourceName + "::" + song.id;
        if (seen.has(key)) continue;
        seen.add(key);
        results.push(song);
      }
    }

    return { isEnd: !anySourceHasMore, data: results };
  },

  async getMediaSource(mediaItem, quality) {
    const { list } = await getSongQualities(mediaItem);
    const selected = chooseQuality(list, quality);
    if (!selected || !selected.url) return null;
    const rank = qualityRank(selected);
    const actualQuality = rank >= 5 ? "super" : rank >= 3 ? "high" : rank === 2 ? "standard" : "low";
    return {
      url: selected.url,
      quality: actualQuality,
    };
  },

  async getMusicInfo(musicItem) {
    try {
      const { pic } = await getSongQualities(musicItem);
      return {
        artwork: pic || musicItem.artwork || "",
        title: musicItem.title,
        artist: musicItem.artist,
      };
    } catch (_) {
      // 详情接口暂时不可用时，保留搜索结果中已有的封面，不阻断播放。
      return musicItem.artwork ? { artwork: musicItem.artwork } : null;
    }
  },

  async getLyric(musicItem) {
    const id = getSongId(musicItem);
    if (id == null) return null;

    const json = await requestJson("get_lyrics_with_source", {
      id,
      source: getSourceName(musicItem),
    });

    const gc = json && json.gc;
    if (typeof gc === "string" && gc.trim()) {
      return { rawLrc: gc.trim() };
    }

    // 兼容站点将歌词放在对象字段中的情况。
    if (gc && typeof gc === "object") {
      const rawLrc = gc.rawLrc || gc.lrc || gc.lyric || gc.content;
      const translation = gc.translation || gc.tlyric || "";
      if (typeof rawLrc === "string" && rawLrc.trim()) {
        return {
          rawLrc: rawLrc.trim(),
          ...(typeof translation === "string" && translation.trim()
            ? { translation: translation.trim() }
            : {}),
        };
      }
    }
    return null;
  },
};
