'use strict';
// =====================================================================
// Classements publics : un par pack pour « 0,2 seconde », un par style pour la Battle de Feat en solo.
// On garde le meilleur score de chaque joueur (navigateur + pseudo). Tout est en mémoire, et sauvegardé en base.
// =====================================================================
const crypto = require('crypto');
const { db } = require('./stats');
const { ARTISTS, byId } = require('./artists');

db.exec(`CREATE TABLE IF NOT EXISTS scores (
  board TEXT, k TEXT, name TEXT, score INTEGER, at INTEGER, PRIMARY KEY (board, k)
)`);
const q = {
  all: db.prepare('SELECT board, k, name, score, at FROM scores'),
  put: db.prepare('INSERT INTO scores (board, k, name, score, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(board, k) DO UPDATE SET name = excluded.name, score = excluded.score, at = excluded.at'),
  del: db.prepare('DELETE FROM scores WHERE board = ? AND k = ?'),
  purge: db.prepare('DELETE FROM scores WHERE at < ?'),
};
const KEEP_DAYS = 365;

// seuls les packs du site ont un classement (pas les playlists des joueurs, impossibles à comparer)
const PACKS = new Set(['Années 70', 'Années 80', 'Années 90', 'Années 2000', 'Années 2010', 'Années 2020', 'Le top du moment', 'Rap FR', 'Rap US & UK', 'Pop', 'R&B', 'Rock', 'Dance', 'Électro', 'Chanson française', 'Latino', 'Soul & Funk', 'Afro', 'Reggae', 'Rap FR old school', 'K-pop', 'Métal', 'Indé', 'Folk', 'Jazz', 'Blues', 'Country', 'Disney', 'Musiques de films', 'Jeux vidéo', 'Soirée', 'Love songs', 'Hits TikTok']);
const WHO = { tout: '', fr: ' rap FR', us: ' rap US', pop: ' pop' }; // « Plus ou moins »
const STYLES = { fr: 'Rap FR', us: 'Rap US', pop: 'Pop et hits' };
const FANS = new Set(ARTISTS.filter((a) => a.disco).map((a) => a.name));
const SONGS = 10; // « 0,2 seconde » : seuls les 10 premiers sons comptent, quelle que soit la longueur de la partie
const MAX_TIME = 30; // Battle de Feat : au-delà de 30 s par tour, la partie n'est pas classée

const boards = new Map(); // nom -> [{ k, name, score, at }], du meilleur au moins bon
const sort = (l) => l.sort((a, b) => b.score - a.score || a.at - b.at);
function load() {
  try { q.purge.run(Date.now() - KEEP_DAYS * 86400000); } catch {}
  boards.clear();
  for (const r of q.all.all()) { if (!boards.has(r.board)) boards.set(r.board, []); boards.get(r.board).push({ k: r.k, name: r.name, score: Number(r.score), at: Number(r.at) }); }
  for (const l of boards.values()) sort(l);
}
load();
setInterval(load, 24 * 3600 * 1000).unref();

// pseudos insultants : le score reste, le nom est masqué
const BAD = /(n[e3]gr|n[i1]gg|b[o0]ugn|b[i1]c[o0]t|y[o0]up[i1]n|h[i1]tl[e3]r|n[a4]z[i1]|p[e3]d[o0]|p[e3]d[e3]$|t[a4]pett|s[a4]l[o0]pe|encul|^nique|niqu(er|ta|ton)|f[a4]gg|put[e3]$|putain|v[i1][o0]l(eur)?$)/;
function cleanName(n) {
  const s = String(n || '').replace(/[\u0000-\u001f\u200b-\u200f\u202a-\u202e]/g, '').trim().slice(0, 16);
  const flat = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return !s || BAD.test(flat) ? 'Joueur' : s;
}

const keyOf = (p) => (p && /^[a-f0-9]{16,32}$/.test(p.vid || '') ? crypto.createHash('sha256').update(p.vid + '|' + String(p.name).toLowerCase()).digest('hex').slice(0, 20) : null);

// à quel classement appartient ce salon, dans son état actuel ?
function boardOf(room) {
  if (room.mode === 'seconde') return room.preset && PACKS.has(room.preset.name) ? 'seconde|' + room.preset.name : null;
  if (room.mode === 'feat') {
    const n = room.f && room.phase !== 'lobby' ? room.f.order.length : room.players.size;
    return n === 1 && room.settings.time <= MAX_TIME && STYLES[room.settings.style] ? 'feat|' + room.settings.style : null;
  }
  // « Plus ou moins » : la série sans faute, en solo
  if (room.mode === 'plus') {
    const n = room.phase !== 'lobby' && room.uOrder ? room.uOrder.length : room.players.size;
    return n === 1 ? (room.settings.what === 'sons' ? 'ecoutes|' : 'mensuel|') + room.settings.who : null;
  }
  // « Tracklist » : un classement par artiste connu, en solo, sur ses 3 albums les plus connus, au rythme normal
  if (room.mode === 'fan') {
    const n = room.phase !== 'lobby' && room.vPlayers ? room.vPlayers.length : room.players.size;
    const a = room.settings.artist && byId.get(room.settings.artist.id), k = room.phase === 'lobby' ? 3 : room.vAlbums.length;
    return n === 1 && a && a.disco && room.settings.albums === 3 && k === 3 && room.settings.pace === 'normal' && !(room.phase !== 'lobby' && room.vSuite) ? 'titres|' + a.name : null;
  }
  return null;
}
const titleOf = (b) => { const [m, c] = b.split('|'); return m === 'feat' ? STYLES[c] : m === 'mensuel' ? 'Artistes' + WHO[c] : m === 'ecoutes' ? 'Sons' + WHO[c] : c; };

function best(board, player) {
  const k = keyOf(player), e = k && (boards.get(board) || []).find((x) => x.k === k);
  return e ? e.score : 0;
}

// garde le score s'il bat le record du joueur
function submit(board, player, score) {
  const k = keyOf(player);
  score = Math.round(score);
  if (!board || !k || !(score > 0) || score > 5000) return false;
  if (!boards.has(board)) boards.set(board, []);
  const l = boards.get(board), e = l.find((x) => x.k === k);
  if (e && e.score >= score) return false;
  const row = { k, name: cleanName(player.name), score, at: Date.now() };
  if (e) Object.assign(e, row); else l.push(row);
  sort(l);
  try { q.put.run(board, k, row.name, score, row.at); } catch (err) { console.error('classement :', err.message); }
  return true;
}

// Ce qu'un joueur voit. live = son score en ce moment ; sans live, c'est son record.
function view(board, player, live) {
  const l = boards.get(board) || [];
  const k = keyOf(player);
  const mine = k ? l.find((x) => x.k === k) : null;
  const score = live != null ? live : mine ? mine.score : null;
  const others = l.filter((x) => x !== mine);
  const out = { title: titleOf(board), total: others.length + (score != null ? 1 : 0), best: mine ? mine.score : 0, live: live != null };
  const row = (x, rank) => ({ id: x.k.slice(0, 8), rank, name: x.name, score: x.score });
  if (score == null) return { ...out, rows: others.slice(0, 8).map((x, i) => row(x, i + 1)) };
  // à égalité, celui qui a fait le score en premier reste devant
  let pos = 0;
  while (pos < others.length && (others[pos].score > score || (others[pos].score === score && (live != null || others[pos].at <= mine.at)))) pos++;
  const all = [...others.slice(0, pos).map((x, i) => row(x, i + 1)), { id: 'moi', rank: pos + 1, name: cleanName(player.name), score, me: true }, ...others.slice(pos, pos + 8).map((x, i) => row(x, pos + 2 + i))];
  const rows = pos < 8 ? all.slice(0, 8) : [...all.slice(0, 4), { gap: true }, ...all.slice(pos - 1, pos + 2)];
  const up = pos > 0 ? others[pos - 1] : null;
  return { ...out, rows, rank: pos + 1, ahead: up ? { name: up.name, gap: up.score - score + (live != null ? 1 : 1) } : null };
}

const top = (board, n = 5) => ({ title: titleOf(board), total: (boards.get(board) || []).length, rows: (boards.get(board) || []).slice(0, n).map((x, i) => ({ rank: i + 1, name: x.name, score: x.score })) });
const valid = (mode, cat) => (mode === 'seconde' && PACKS.has(cat)) || (mode === 'feat' && !!STYLES[cat]) || ((mode === 'mensuel' || mode === 'ecoutes') && Object.hasOwn(WHO, cat)) || (mode === 'fan' && FANS.has(cat)) ? (mode === 'fan' ? 'titres' : mode) + '|' + cat : null;

// admin
const list = () => [...boards.entries()].filter(([, l]) => l.length).map(([b, l]) => ({ board: b, mode: b.split('|')[0], title: titleOf(b), n: l.length })).sort((a, b) => b.n - a.n);
const rowsOf = (b) => (boards.get(b) || []).slice(0, 200).map((x) => ({ k: x.k, name: x.name, score: x.score, at: x.at }));
function remove(b, k) {
  const l = boards.get(b), i = l ? l.findIndex((x) => x.k === k) : -1;
  if (i < 0) return false;
  l.splice(i, 1);
  q.del.run(b, k);
  return true;
}

module.exports = { boardOf, best, submit, view, top, valid, list, rowsOf, remove, cleanName, SONGS };
