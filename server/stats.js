// Statistiques de HitVersus, enregistrées dans une petite base SQLite (intégrée à Node, rien à installer).
// Aucune donnée personnelle : pas d'adresse IP en clair, seulement une empreinte qui change chaque jour.
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

process.removeAllListeners('warning'); // évite le message « SQLite est expérimental » dans les journaux
const { DatabaseSync } = require('node:sqlite');

const DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
fs.mkdirSync(DIR, { recursive: true });
const db = new DatabaseSync(path.join(DIR, 'hitversus.db'));
db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS games (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    room TEXT, mode TEXT, started INTEGER, ended INTEGER, aborted INTEGER DEFAULT 0,
    players INTEGER, solo INTEGER, pack TEXT, sources TEXT, songs INTEGER,
    winner TEXT, winner_artist TEXT
  );
  CREATE INDEX IF NOT EXISTS games_started ON games(started);
  CREATE TABLE IF NOT EXISTS visits (day TEXT, vid TEXT, PRIMARY KEY (day, vid));
  CREATE TABLE IF NOT EXISTS events (ts INTEGER, type TEXT);
  CREATE INDEX IF NOT EXISTS events_ts ON events(ts);
  CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
  CREATE TABLE IF NOT EXISTS admin_sessions (hash TEXT PRIMARY KEY, expires INTEGER);
  -- classement des sons : à chaque tournoi terminé, les 16 sons du tableau final et leur place
  CREATE TABLE IF NOT EXISTS song_ranks (
    id TEXT PRIMARY KEY, title TEXT, artist TEXT, cover TEXT,
    games INTEGER DEFAULT 0, rank_sum INTEGER DEFAULT 0, titles INTEGER DEFAULT 0, top4 INTEGER DEFAULT 0, last INTEGER
  );
  -- même classement, mais séparé par catégorie (un pack, ou les playlists d'une partie) : jamais mélangé
  CREATE TABLE IF NOT EXISTS cat_ranks (
    cat TEXT, id TEXT, title TEXT, artist TEXT, cover TEXT,
    games INTEGER DEFAULT 0, rank_sum INTEGER DEFAULT 0, titles INTEGER DEFAULT 0, top4 INTEGER DEFAULT 0, last INTEGER,
    PRIMARY KEY (cat, id)
  );
  CREATE TABLE IF NOT EXISTS cats (cat TEXT PRIMARY KEY, kind TEXT, games INTEGER DEFAULT 0, last INTEGER);
  -- visiteurs uniques : un identifiant au hasard gardé dans le navigateur, et les pseudos choisis
  CREATE TABLE IF NOT EXISTS visitors (
    vid TEXT PRIMARY KEY, first INTEGER, last INTEGER, last_day TEXT, days INTEGER DEFAULT 1, games INTEGER DEFAULT 0, names TEXT
  );
  CREATE INDEX IF NOT EXISTS visitors_last ON visitors(last);
  DROP TABLE IF EXISTS songs;
  DROP TABLE IF EXISTS votes;
`);

const now = () => Date.now();
const day = (t = now()) => new Date(t).toISOString().slice(0, 10);

// Empreinte anonyme d'un visiteur : change chaque jour, impossible de retrouver l'IP
let salt = { day: '', value: '' };
function visitorId(ip) {
  const d = day();
  if (salt.day !== d) salt = { day: d, value: crypto.randomBytes(16).toString('hex') };
  return crypto.createHash('sha256').update(salt.value + '|' + (ip || '')).digest('hex').slice(0, 16);
}

// même son venu de Spotify ou de Deezer, avec ou sans « feat. » : une seule fiche
function songId(t) {
  const n = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/\s*[\(\[].*?[\)\]]/g, '').replace(/\s+(feat|ft)\.?\s.*$/, '').replace(/[^a-z0-9]+/g, ' ').trim();
  return (n(t.artist).split(' ').slice(0, 3).join(' ') + '|' + n(t.title)).slice(0, 200);
}

const q = {
  visit: db.prepare('INSERT OR IGNORE INTO visits (day, vid) VALUES (?, ?)'),
  event: db.prepare('INSERT INTO events (ts, type) VALUES (?, ?)'),
  start: db.prepare('INSERT INTO games (room, mode, started, players, solo, pack, sources, songs) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'),
  end: db.prepare('UPDATE games SET ended = ?, winner = ?, winner_artist = ? WHERE id = ? AND ended IS NULL'),
  abort: db.prepare('UPDATE games SET aborted = 1 WHERE id = ? AND ended IS NULL'),
  rankUp: db.prepare(`INSERT INTO song_ranks (id, title, artist, cover, games, rank_sum, titles, top4, last)
    VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET games = games + 1, rank_sum = rank_sum + excluded.rank_sum, titles = titles + excluded.titles,
      top4 = top4 + excluded.top4, last = excluded.last, title = excluded.title, artist = excluded.artist, cover = COALESCE(excluded.cover, cover)`),
  catRankUp: db.prepare(`INSERT INTO cat_ranks (cat, id, title, artist, cover, games, rank_sum, titles, top4, last)
    VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?)
    ON CONFLICT(cat, id) DO UPDATE SET games = games + 1, rank_sum = rank_sum + excluded.rank_sum, titles = titles + excluded.titles,
      top4 = top4 + excluded.top4, last = excluded.last, title = excluded.title, artist = excluded.artist, cover = COALESCE(excluded.cover, cover)`),
  catUp: db.prepare(`INSERT INTO cats (cat, kind, games, last) VALUES (?, ?, 1, ?)
    ON CONFLICT(cat) DO UPDATE SET games = games + 1, last = excluded.last`),
  vSeen: db.prepare(`INSERT INTO visitors (vid, first, last, last_day, days, games, names) VALUES (?, ?, ?, ?, 1, 0, NULL)
    ON CONFLICT(vid) DO UPDATE SET last = excluded.last, days = days + (last_day IS NOT excluded.last_day), last_day = excluded.last_day`),
  vNames: db.prepare('SELECT names FROM visitors WHERE vid = ?'),
  vSetNames: db.prepare('UPDATE visitors SET names = ? WHERE vid = ?'),
  vGame: db.prepare('UPDATE visitors SET games = games + 1 WHERE vid = ?'),
  vPurge: db.prepare('DELETE FROM visitors WHERE last < ?'),
  getSetting: db.prepare('SELECT value FROM settings WHERE key = ?'),
  setSetting: db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'),
};

function safe(fn) {
  return (...a) => { try { return fn(...a); } catch (e) { console.error('stats :', e.message); return null; } };
}

// identifiant de visiteur envoyé par le navigateur (tiré au hasard, gardé dans son stockage local)
const okVid = (v) => typeof v === 'string' && /^[a-f0-9]{16,32}$/.test(v) ? v : null;
const VISITOR_DAYS = 90; // un visiteur pas revenu depuis 90 jours est effacé
const visit = safe((ip, vid) => {
  const v = okVid(vid);
  q.visit.run(day(), v ? 'n' + v.slice(0, 15) : visitorId(ip));
  if (v) q.vSeen.run(v, now(), now(), day());
});
// pseudo choisi par ce visiteur (on garde les 5 derniers différents)
const visitorName = safe((vid, name) => {
  const v = okVid(vid);
  const n = String(name || '').trim().slice(0, 16);
  if (!v || !n) return;
  const r = q.vNames.get(v);
  if (!r) return;
  let list = [];
  try { list = JSON.parse(r.names || '[]'); } catch {}
  list = [n, ...list.filter((x) => x.toLowerCase() !== n.toLowerCase())].slice(0, 5);
  q.vSetNames.run(JSON.stringify(list), v);
});
const purge = safe(() => q.vPurge.run(now() - VISITOR_DAYS * 86400000));
purge();
setInterval(purge, 6 * 3600 * 1000).unref();

// catégorie d'une partie : le pack, ou les playlists et artistes des joueurs (triés, pour regrouper les mêmes)
function gameCat(room) {
  if (room.preset && room.preset.name) return { cat: String(room.preset.name).slice(0, 160), kind: 'pack' };
  const names = new Set();
  for (const p of room.players.values()) for (const l of p.links || []) if (l.name) names.add(String(l.name).trim());
  if (!names.size) return null;
  return { cat: [...names].sort((a, b) => a.localeCompare(b, 'fr')).join(' + ').slice(0, 160), kind: 'playlist' };
}
const event = safe((type) => q.event.run(now(), type));

// Appelé à chaque mise à jour d'un salon : repère le début et la fin des parties
const track = safe((room) => {
  const st = room._stat || (room._stat = { phase: room.phase, id: null });
  if (st.phase === room.phase) return;
  const prev = st.phase;
  st.phase = room.phase;
  if (room.phase === 'playing' && prev !== 'playing') {
    const players = [...room.players.values()].filter((p) => p.connected);
    const sources = new Set();
    for (const p of players) for (const l of p.links || []) sources.add(l.type === 'artist' ? 'artiste' : l.source);
    const songs = room.mode === 'aveugle' ? (room.bKeys || []).length : room.mode === 'seconde' ? (room.sKeys || []).length : room.mode === 'fan' ? (room.vAlbums || []).length : room.mode === 'plus' ? null : room.pool ? room.pool.size : null;
    const r = q.start.run(room.code, room.mode || 'tournoi', now(), players.length, room.solo ? 1 : 0,
      room.preset ? String(room.preset.name || '').slice(0, 120) : null, [...sources].join(',') || null, songs || null);
    st.id = Number(r.lastInsertRowid);
    for (const p of players) if (p.vid) q.vGame.run(p.vid);
  } else if (room.phase === 'end' && st.id) {
    let title = null, artist = null;
    if (room.mode === 'tournoi' && room.champion && room.pool) {
      const w = room.pool.get(room.champion);
      if (w) { title = String(w.title || '').slice(0, 200); artist = String(w.artist || '').slice(0, 200); }
      // les 16 du tableau final, avec leur place : sert au classement moyen de toutes les parties
      // rangé par catégorie : un pack, ou les playlists de la partie
      const t = now();
      const c = gameCat(room);
      if (c) {
        q.catUp.run(c.cat, c.kind, t);
        room.finalRanking().forEach(({ k }, i) => {
          const song = room.pool.get(k);
          if (!song) return;
          q.catRankUp.run(c.cat, songId(song), String(song.title || '').slice(0, 200), String(song.artist || '').slice(0, 200), song.cover || null,
            i + 1, i === 0 ? 1 : 0, i < 4 ? 1 : 0, t);
        });
      }
    }
    q.end.run(now(), title, artist, st.id);
    st.id = null;
  } else if (room.phase === 'lobby' && st.id) {
    q.abort.run(st.id);
    st.id = null;
  }
});

// Salon supprimé en pleine partie (tout le monde est parti)
const roomGone = safe((room) => { if (room._stat && room._stat.id) q.abort.run(room._stat.id); });

// sessions admin : gardées en base, pour rester connecté même après une mise à jour du serveur
const sessionAdd = safe((hash, expires) => db.prepare('INSERT OR REPLACE INTO admin_sessions (hash, expires) VALUES (?, ?)').run(hash, expires));
const sessionValid = safe((hash) => { const r = db.prepare('SELECT expires FROM admin_sessions WHERE hash = ?').get(hash); return !!r && r.expires > now(); });
const sessionDel = safe((hash) => db.prepare('DELETE FROM admin_sessions WHERE hash = ?').run(hash));

const getSetting = safe((k) => { const r = q.getSetting.get(k); return r ? r.value : null; });
const setSetting = safe((k, v) => q.setSetting.run(k, v));

// ---------- Tableau de bord ----------
function count(sql, ...a) { return Number(db.prepare(sql).get(...a)?.n || 0); }

const summary = safe(() => {
  const t = now();
  const D = 86400000;
  const since = { jour: t - D, semaine: t - 7 * D, mois: t - 30 * D };
  const block = (from) => ({
    parties: count('SELECT COUNT(*) n FROM games WHERE started >= ?', from),
    terminees: count('SELECT COUNT(*) n FROM games WHERE started >= ? AND ended IS NOT NULL', from),
    salons: count("SELECT COUNT(*) n FROM events WHERE type = 'salon' AND ts >= ?", from),
    visites: count('SELECT COUNT(*) n FROM visits WHERE day >= ?', day(from)),
    uniques: count('SELECT COUNT(*) n FROM visitors WHERE last >= ?', from),
    avecPseudo: count('SELECT COUNT(*) n FROM visitors WHERE last >= ? AND names IS NOT NULL', from),
  });
  const parJour = db.prepare(`
    SELECT d.day AS jour,
      (SELECT COUNT(*) FROM visits v WHERE v.day = d.day) AS visiteurs,
      (SELECT COUNT(*) FROM games g WHERE date(g.started / 1000, 'unixepoch') = d.day) AS parties
    FROM (SELECT DISTINCT day FROM visits WHERE day >= ? UNION SELECT DISTINCT date(started / 1000, 'unixepoch') FROM games WHERE started >= ?) d
    ORDER BY d.day DESC LIMIT 30`).all(day(t - 30 * D), t - 30 * D);
  return {
    totals: {
      jour: block(since.jour), semaine: block(since.semaine), mois: block(since.mois),
      toujours: {
        parties: count('SELECT COUNT(*) n FROM games'),
        terminees: count('SELECT COUNT(*) n FROM games WHERE ended IS NOT NULL'),
        salons: count("SELECT COUNT(*) n FROM events WHERE type = 'salon'"),
        visites: count('SELECT COUNT(*) n FROM visits'),
        uniques: count('SELECT COUNT(*) n FROM visitors'),
        avecPseudo: count('SELECT COUNT(*) n FROM visitors WHERE names IS NOT NULL'),
      },
    },
    parJour,
    modes: db.prepare('SELECT mode, COUNT(*) n FROM games WHERE started >= ? GROUP BY mode ORDER BY n DESC').all(since.mois),
    packs: db.prepare("SELECT COALESCE(pack, 'Playlists des joueurs') AS pack, COUNT(*) n FROM games WHERE started >= ? GROUP BY pack ORDER BY n DESC LIMIT 15").all(since.mois),
    gagnants: db.prepare('SELECT winner, winner_artist AS artiste, COUNT(*) n FROM games WHERE winner IS NOT NULL AND started >= ? GROUP BY winner, winner_artist ORDER BY n DESC LIMIT 15').all(since.mois),
    joueurs: db.prepare('SELECT players, COUNT(*) n FROM games WHERE started >= ? GROUP BY players ORDER BY players').all(since.mois),
    categories: [
      ...db.prepare("SELECT cat, kind, games FROM cats WHERE kind = 'pack' ORDER BY games DESC, cat").all(),
      // playlists des joueurs : seulement les 10 les plus jouées
      ...db.prepare("SELECT cat, kind, games FROM cats WHERE kind = 'playlist' ORDER BY games DESC, last DESC LIMIT 10").all(),
    ],
    visiteursListe: db.prepare('SELECT names, first, last, days, games FROM visitors ORDER BY last DESC LIMIT 150').all()
      .map((r) => ({ ...r, names: (() => { try { return JSON.parse(r.names || '[]'); } catch { return []; } })() })),
    tournois: count("SELECT COUNT(*) n FROM games WHERE mode = 'tournoi' AND winner IS NOT NULL"),
    dernieres: db.prepare('SELECT room, mode, started, ended, aborted, players, solo, pack, sources, songs, winner, winner_artist FROM games ORDER BY id DESC LIMIT 40').all(),
  };
});

// classement moyen des sons d'une seule catégorie
const songsOf = safe((cat) => ({
  cat,
  parties: Number(db.prepare('SELECT games FROM cats WHERE cat = ?').get(cat)?.games || 0),
  sons: db.prepare(`SELECT title, artist, games, titles, top4, ROUND(1.0 * rank_sum / games, 1) AS moyenne
    FROM cat_ranks WHERE cat = ? ORDER BY (games >= 2) DESC, 1.0 * rank_sum / games ASC, games DESC LIMIT 30`).all(cat),
}));

module.exports = { db, visit, visitorName, songsOf, event, track, roomGone, summary, getSetting, setSetting, sessionAdd, sessionValid, sessionDel };
