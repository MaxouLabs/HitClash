// Import de playlists / albums Spotify et Deezer (+ mode démo pour tester sans réseau)
'use strict';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

const DEMO = process.env.DEMO === '1';

async function getText(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, 'Accept-Language': 'fr-FR,fr;q=0.9,en;q=0.8' },
    redirect: 'follow',
  });
  return { status: res.status, url: res.url, text: await res.text() };
}

async function getJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA }, redirect: 'follow' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// ---------- Normalisation (détection des doublons) ----------
function norm(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s*[\(\[].*?[\)\]]\s*/g, ' ') // (feat. X), [Remastered]...
    .replace(/\s+-\s+.*(remaster|version|live|edit|mix|radio).*$/i, '')
    .replace(/feat\.?.*$/i, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}
function firstArtist(artist) {
  return norm(String(artist || '').split(/,|&| et | x | feat/i)[0]);
}
function dedupeKey(t) {
  return norm(t.title) + '|' + firstArtist(t.artist);
}

// ---------- Analyse du lien collé ----------
async function parseLink(input) {
  let s = String(input || '').trim();
  if (!s) throw new Error('Lien vide');
  if (DEMO && /^demo/i.test(s)) return { source: 'demo', type: 'playlist', id: s.slice(5) || 'A' };

  let m = s.match(/^spotify:(playlist|album):([A-Za-z0-9]+)/);
  if (m) return { source: 'spotify', type: m[1], id: m[2] };

  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  let u;
  try {
    u = new URL(s);
  } catch {
    throw new Error("Ce lien n'est pas valide");
  }

  // Liens courts : spotify.link, link.deezer.com, deezer.page.link
  if (/(^|\.)spotify\.link$|link\.deezer\.com$|deezer\.page\.link$/i.test(u.hostname)) {
    const r = await fetch(u.href, { headers: { 'User-Agent': UA }, redirect: 'follow' });
    u = new URL(r.url);
    if (/deezer/.test(u.hostname) && !/\/(playlist|album)\//.test(u.pathname)) {
      // certaines redirections Deezer passent l'URL finale en paramètre
      const inner = u.searchParams.get('link') || u.searchParams.get('dest');
      if (inner) u = new URL(inner);
    }
  }

  if (/spotify\.com$/i.test(u.hostname)) {
    m = u.pathname.match(/\/(playlist|album)\/([A-Za-z0-9]+)/);
    if (m) return { source: 'spotify', type: m[1], id: m[2] };
  }
  if (/deezer\.com$/i.test(u.hostname)) {
    m = u.pathname.match(/\/(playlist|album)\/(\d+)/);
    if (m) return { source: 'deezer', type: m[1], id: m[2] };
  }
  throw new Error('Colle un lien de playlist (ou d’album) Spotify ou Deezer');
}

// ---------- Spotify : lecteur public (page "embed") ----------
function findDeep(obj, pred, depth = 0) {
  if (!obj || typeof obj !== 'object' || depth > 12) return null;
  if (pred(obj)) return obj;
  for (const k of Object.keys(obj)) {
    const r = findDeep(obj[k], pred, depth + 1);
    if (r) return r;
  }
  return null;
}

function bestImage(sources) {
  if (!Array.isArray(sources) || !sources.length) return null;
  const sorted = [...sources].sort((a, b) => (a.width || 0) - (b.width || 0));
  return (sorted.find((x) => (x.width || 0) >= 250) || sorted[sorted.length - 1]).url || null;
}

async function importSpotify(type, id) {
  const { status, text } = await getText(`https://open.spotify.com/embed/${type}/${id}`);
  if (status === 404) throw new Error('Playlist Spotify introuvable (est-elle bien publique ?)');
  const m = text.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) throw new Error('Spotify ne renvoie pas la liste (réessaie dans un instant)');
  const data = JSON.parse(m[1]);
  const entity =
    findDeep(data, (o) => Array.isArray(o.trackList)) ||
    findDeep(data, (o) => Array.isArray(o.tracks));
  if (!entity) throw new Error('Playlist vide ou privée');
  const list = entity.trackList || entity.tracks;
  const entityCover =
    bestImage(entity.coverArt && entity.coverArt.sources) ||
    bestImage(entity.visualIdentity && entity.visualIdentity.image);

  const tracks = [];
  for (const t of list) {
    const uri = t.uri || '';
    const sid = (uri.match(/spotify:track:([A-Za-z0-9]+)/) || [])[1];
    if (!sid) continue; // épisodes de podcast, etc.
    if (t.isPlayable === false) continue;
    tracks.push({
      source: 'spotify',
      sid,
      title: t.title || t.name || '',
      artist: t.subtitle || (t.artists || []).map((a) => a.name).join(', '),
      preview: (t.audioPreview && t.audioPreview.url) || null,
      // pochette par morceau : connue pour un album, sinon complétée plus tard
      cover: type === 'album' ? entityCover : null,
    });
  }
  return { name: entity.name || entity.title || 'Playlist Spotify', tracks, partial: list.length >= 100 };
}

// Pochette d'un morceau Spotify via oEmbed (public)
async function spotifyCover(sid) {
  try {
    const j = await getJson(
      `https://open.spotify.com/oembed?url=${encodeURIComponent('https://open.spotify.com/track/' + sid)}`
    );
    return j.thumbnail_url || null;
  } catch {
    return null;
  }
}

// ---------- Deezer : API publique ----------
async function importDeezer(type, id) {
  const head = await getJson(`https://api.deezer.com/${type}/${id}`);
  if (head.error) throw new Error('Playlist Deezer introuvable (est-elle bien publique ?)');
  const tracks = [];
  let url = `https://api.deezer.com/${type}/${id}/tracks?limit=100`;
  let guard = 0;
  while (url && guard++ < 15) {
    const page = await getJson(url);
    if (page.error) break;
    for (const t of page.data || []) {
      if (t.readable === false) continue;
      tracks.push({
        source: 'deezer',
        did: String(t.id),
        title: t.title_short || t.title,
        artist: (t.artist && t.artist.name) || '',
        preview: t.preview || null,
        cover: (t.album && (t.album.cover_big || t.album.cover_medium)) || head.cover_big || null,
      });
    }
    url = page.next || null;
  }
  return { name: head.title || 'Playlist Deezer', tracks, partial: false };
}

// Recherche Deezer : sert à trouver un extrait / une pochette quand Spotify n'en donne pas
async function deezerSearch(title, artist) {
  const tryQ = async (q) => {
    const j = await getJson(`https://api.deezer.com/search?limit=5&q=${encodeURIComponent(q)}`);
    return (j.data || []).find((d) => d.preview) || null;
  };
  try {
    const t = norm(title);
    const a = firstArtist(artist);
    return (await tryQ(`artist:"${a}" track:"${t}"`)) || (await tryQ(`${a} ${t}`));
  } catch {
    return null;
  }
}

async function deezerFreshPreview(did) {
  const j = await getJson(`https://api.deezer.com/track/${did}`);
  return j.preview || null;
}

// ---------- Mode démo (DEMO=1) ----------
const DEMO_WORDS = [
  'Lumière', 'Minuit', 'Océan', 'Comète', 'Vertige', 'Néon', 'Orage', 'Velours', 'Mirage', 'Boréal',
  'Asphalte', 'Satellite', 'Fièvre', 'Cristal', 'Sirène', 'Horizon', 'Écho', 'Tempête', 'Soleil noir', 'Paradis',
];
const DEMO_ARTISTS = ['Nova', 'Les Ombres', 'Kali', 'DJ Pépite', 'Aya', 'Zéphyr', 'Mona Lisa', 'Big Lou', 'Iris', 'Tom & Léo'];
function importDemo(id) {
  // Chaque lien démo produit 60 morceaux ; "demo:A" et "demo:B" partagent quelques doublons
  const seed = id.charCodeAt(0) || 65;
  const tracks = [];
  for (let i = 0; i < 60; i++) {
    const k = i < 6 ? i : 6 + ((seed * 37 + i * 7) % 300);
    tracks.push({
      source: 'demo',
      did: 'demo' + k,
      title: DEMO_WORDS[k % DEMO_WORDS.length] + (k >= DEMO_WORDS.length ? ' ' + Math.floor(k / DEMO_WORDS.length) : ''),
      artist: DEMO_ARTISTS[k % DEMO_ARTISTS.length],
      preview: `/api/demo-tone/${k}`,
      cover: `/api/demo-cover/${k}`,
    });
  }
  return { name: 'Playlist démo ' + id, tracks, partial: false };
}

async function importLink(input) {
  const ref = await parseLink(input);
  let res;
  if (ref.source === 'demo') res = importDemo(ref.id);
  else if (ref.source === 'spotify') res = await importSpotify(ref.type, ref.id);
  else res = await importDeezer(ref.type, ref.id);
  for (const t of res.tracks) t.dkey = dedupeKey(t);
  return { ...ref, ...res };
}

// Morceaux Deezer lus par le navigateur d'un joueur : on vérifie tout avant de les accepter
function cleanClientTracks(tracks) {
  const str = (v, n) => String(v == null ? '' : v).slice(0, n);
  const okUrl = (u) => (typeof u === 'string' && /^https:\/\/[a-z0-9.-]+\.(dzcdn\.net|deezer\.com)\//i.test(u) ? u.slice(0, 600) : null);
  const clean = [];
  for (const t of (Array.isArray(tracks) ? tracks : []).slice(0, 2000)) {
    if (!t || !/^\d{1,20}$/.test(String(t.did))) continue;
    const tr = { source: 'deezer', did: String(t.did), title: str(t.title, 200), artist: str(t.artist, 200), preview: okUrl(t.preview), cover: okUrl(t.cover), rank: Math.max(0, Math.min(1e6, Number(t.rank) || 0)) };
    if (!tr.title || !tr.preview) continue;
    tr.dkey = dedupeKey(tr);
    clean.push(tr);
  }
  return clean;
}

module.exports = {
  cleanClientTracks,
  importLink,
  parseLink,
  dedupeKey,
  spotifyCover,
  deezerSearch,
  deezerFreshPreview,
  DEMO,
};
