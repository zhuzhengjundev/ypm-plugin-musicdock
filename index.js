// MusicDock for YesPlayMusic / JMusic.
//
// Catalog: NetEase Cloud Music's anonymous endpoints (home, search, album,
// artist, playlist, lyrics). Audio: GDStudio's public mirror for NetEase ids and
// two Kuwo routes for Kuwo ids, each candidate verified before playback. Track
// search additionally merges Kuwo, 5sing, Audius, ccMixter, Jamendo and
// Wikimedia Commons, and each of those plays from itself.
//
// Every id carries its source ("ne:347230", "kw:51685512", "cc:71572"…), which
// is all stream() and lyrics() need to route the call. Local playlists and
// Liked Songs live in host.storage (see lib/store.js).

import * as ne from './lib/netease.js';
import * as kw from './lib/kuwo.js';
import * as extra from './lib/extra.js';
import * as store from './lib/store.js';
import { streamNetease, streamKuwo, resetRoutes } from './lib/gateway.js';
import { unavailable } from './lib/http.js';

const EXTRA_SEARCH = {
  '5sing': extra.search5sing,
  audius: extra.searchAudius,
  ccmixter: extra.searchCCMixter,
  jamendo: extra.searchJamendo,
  wikimedia: extra.searchWikimedia,
};

/** Which extra sources the user allowed in Settings → this plugin. */
function enabledExtras() {
  const pref = host.setting('extra');
  if (pref === 'off') return [];
  if (pref === 'cn') return ['5sing'];
  // Wikimedia Commons is unreachable from mainland China and costs a full
  // deadline to time out, so it is opt-in only.
  if (pref === 'with-wiki') return ['5sing', 'audius', 'ccmixter', 'jamendo', 'wikimedia'];
  return ['5sing', 'audius', 'ccmixter', 'jamendo'];
}

const QUALITIES = ['standard', 'high', 'lossless'];

/** The plugin setting wins over the quality the player asked for. */
function qualityOf(requested) {
  const pref = host.setting('quality');
  if (QUALITIES.includes(pref)) return pref;
  return QUALITIES.includes(requested) ? requested : 'high';
}

function split(id) {
  const at = String(id).indexOf(':');
  return at < 0 ? [String(id), ''] : [String(id).slice(0, at), String(id).slice(at + 1)];
}

/**
 * Caps how long an optional source may hold up the search page. A host that
 * cannot reach a service usually hangs on connect instead of failing, and
 * `AbortSignal` is not honoured everywhere.
 */
function bounded(promise, ms) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms)),
  ]);
}

// ───────────── Discovery ─────────────

export async function home() {
  const browse = await ne.home();
  return {
    sections: browse.sections.map((section) => ({
      ...section,
      title: section.title ? host.t(section.title) : undefined,
    })),
  };
}

export async function search({ query, kind = 'tracks', offset = 0 }) {
  const text = String(query || '').trim();
  if (!text) return { tracks: [] };

  if (kind === 'albums' || kind === 'artists' || kind === 'playlists') {
    return ne.search(text, kind, offset);
  }

  let main;
  try {
    main = await ne.search(text, 'tracks', offset);
  } catch {
    main = { tracks: [], more: false };
  }
  // Kuwo and the extra sources only have a first page; paging stays NetEase-only.
  if (offset > 0) {
    store.indexTracks(main.tracks);
    return main;
  }

  const names = enabledExtras();
  const [kuwo, ...others] = await Promise.all([
    bounded(kw.search(text, 8), 5000).catch(() => []),
    ...names.map((name) => bounded(EXTRA_SEARCH[name](text, 6), 5000).catch(() => [])),
  ]);
  const tracks = [...main.tracks, ...kuwo, ...others.flat()];
  store.indexTracks(tracks);
  return { tracks, more: main.more };
}

// ───────────── Detail pages ─────────────

export async function album({ id }) {
  const detail = await ne.album(id);
  store.indexTracks(detail.tracks);
  return detail;
}

export async function artist({ id }) {
  const detail = await ne.artist(id);
  store.indexTracks(detail.tracks);
  return detail;
}

export async function playlist({ id }) {
  if (id === store.LIKED_ID || String(id).startsWith('lp:')) {
    const local = store.detail(id);
    if (!local) throw unavailable('这个歌单已经不存在了');
    return local;
  }
  const detail = await ne.playlist(id);
  store.indexTracks(detail.tracks);
  return detail;
}

// ───────────── Local playlists and likes ─────────────

export function playlists() {
  const liked = store.likedPlaylist();
  return [...(liked ? [liked] : []), ...store.all().map(store.toPublic)];
}

export const createPlaylist = ({ name }) => store.create(name);
export const renamePlaylist = ({ id, name }) => store.rename(id, name);
export const deletePlaylist = ({ id }) => store.remove(id);
export const addToPlaylist = ({ id, trackIds }) => store.addTracks(id, trackIds);
export const removeFromPlaylist = ({ id, trackIds }) => store.removeTracks(id, trackIds);
export const movePlaylistTrack = ({ id, from, to }) => store.moveTrack(id, from, to);

export const liked = ({ offset = 0 }) => store.likedPage(offset);
export const isLiked = ({ ids }) => store.isLiked(ids);
export const like = ({ id, on }) => store.setLiked(id, on);

// ───────────── Playback ─────────────

export async function stream({ id, quality }) {
  const [scheme, rest] = split(id);
  const q = qualityOf(quality);
  switch (scheme) {
    case 'ne':
      return streamNetease(rest, q);
    case 'kw':
      return streamKuwo(rest, q);
    case '5s':
      return extra.stream5sing(id);
    case 'au':
      return extra.streamAudius(id);
    case 'cc':
      return extra.streamCCMixter(id, q);
    case 'jm':
      return extra.streamJamendo(id);
    case 'wm':
      return extra.streamWikimedia(id);
    default:
      throw unavailable('未知音源');
  }
}

export async function lyrics({ id }) {
  const [scheme, rest] = split(id);
  switch (scheme) {
    case 'ne':
      return ne.lyrics(rest);
    case 'kw':
      return kw.lyrics(rest);
    case '5s':
      return extra.lyrics5sing(id);
    default:
      return {};
  }
}

// ───────────── Self-test ─────────────

// Fixed samples so "no playable source on this track" never looks like a broken
// endpoint. Both were verified by hand against the live services.
const SAMPLES = { '网易云': 'ne:347230', '酷我': 'kw:51685512' };

export async function testConnection({ settings } = {}) {
  const quality = settings?.quality || 'high';
  const results = [];
  // The self-test doubles as a reset, so a route stuck in cool-down recovers.
  resetRoutes();
  for (const [label, id] of Object.entries(SAMPLES)) {
    try {
      await stream({ id, quality });
      results.push(`${label} ✓`);
    } catch {
      results.push(`${label} ✗`);
    }
  }
  const extras = enabledExtras();
  return `${results.join(' · ')} · 额外音源 ${extras.length} 个`;
}
