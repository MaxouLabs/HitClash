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

const q = {
  visit: db.prepare('INSERT OR IGNORE INTO visits (day, vid) VALUES (?, ?)'),
  event: db.prepare('INSERT INTO events (ts, type) VALUES (?, ?)'),
  start: db.prepare('INSERT INTO games (room, mode, started, players, solo, pack, sources, songs) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'),
  end: db.prepare('UPDATE games SET ended = ?, winner = ?, winner_artist = ? WHERE id = ? AND ended IS NULL'),
  abort: db.prepare('UPDATE games SET aborted = 1 WHERE id = ? AND ended IS NULL'),
  getSetting: db.prepare('SELECT value FROM settings WHERE key = ?'),
  setSetting: db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'),
};

function safe(fn) {
  return (...a) => { try { return fn(...a); } catch (e) { console.error('stats :', e.message); return null; } };
}

const visit = safe((ip) => q.visit.run(day(), visitorId(ip)));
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
    const songs = room.mode === 'aveugle' ? (room.bKeys || []).length : room.pool ? room.pool.size : null;
    const r = q.start.run(room.code, room.mode || 'tournoi', now(), players.length, room.solo ? 1 : 0,
      room.preset ? String(room.preset.name || '').slice(0, 120) : null, [...sources].join(',') || null, songs || null);
    st.id = Number(r.lastInsertRowid);
  } else if (room.phase === 'end' && st.id) {
    let title = null, artist = null;
    if (room.mode === 'tournoi' && room.champion && room.pool) {
      const w = room.pool.get(room.champion);
      if (w) { title = String(w.title || '').slice(0, 200); artist = String(w.artist || '').slice(0, 200); }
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
    visiteurs: count('SELECT COUNT(*) n FROM visits WHERE day >= ?', day(from)),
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
        visiteurs: count('SELECT COUNT(*) n FROM visits'),
      },
    },
    parJour,
    modes: db.prepare('SELECT mode, COUNT(*) n FROM games WHERE started >= ? GROUP BY mode ORDER BY n DESC').all(since.mois),
    packs: db.prepare("SELECT COALESCE(pack, 'Playlists des joueurs') AS pack, COUNT(*) n FROM games WHERE started >= ? GROUP BY pack ORDER BY n DESC LIMIT 15").all(since.mois),
    gagnants: db.prepare('SELECT winner, winner_artist AS artiste, COUNT(*) n FROM games WHERE winner IS NOT NULL AND started >= ? GROUP BY winner, winner_artist ORDER BY n DESC LIMIT 15').all(since.mois),
    joueurs: db.prepare('SELECT players, COUNT(*) n FROM games WHERE started >= ? GROUP BY players ORDER BY players').all(since.mois),
    dernieres: db.prepare('SELECT room, mode, started, ended, aborted, players, solo, pack, sources, songs, winner, winner_artist FROM games ORDER BY id DESC LIMIT 40').all(),
  };
});

module.exports = { visit, event, track, roomGone, summary, getSetting, setSetting };
