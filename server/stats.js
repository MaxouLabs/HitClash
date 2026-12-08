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
  -- chaque son, toutes parties confondues : combien de fois il est passé, qualifié, ses votes, ses titres
  CREATE TABLE IF NOT EXISTS songs (
    id TEXT PRIMARY KEY, title TEXT, artist TEXT, cover TEXT,
    matches INTEGER DEFAULT 0, qualified INTEGER DEFAULT 0, picks INTEGER DEFAULT 0, voters INTEGER DEFAULT 0,
    duels INTEGER DEFAULT 0, duel_wins INTEGER DEFAULT 0, titles INTEGER DEFAULT 0, last INTEGER
  );
  -- chaque vote, pour des statistiques plus fines plus tard (manche, place au podium…)
  CREATE TABLE IF NOT EXISTS votes (
    ts INTEGER, game INTEGER, stage TEXT, song TEXT, picked INTEGER, rank INTEGER, players INTEGER
  );
  CREATE INDEX IF NOT EXISTS votes_song ON votes(song);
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
  songUp: db.prepare(`INSERT INTO songs (id, title, artist, cover, matches, qualified, picks, voters, duels, duel_wins, last)
    VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET matches = matches + 1, qualified = qualified + excluded.qualified, picks = picks + excluded.picks,
      voters = voters + excluded.voters, duels = duels + excluded.duels, duel_wins = duel_wins + excluded.duel_wins,
      last = excluded.last, cover = COALESCE(excluded.cover, cover)`),
  songTitle: db.prepare('UPDATE songs SET titles = titles + 1 WHERE id = ?'),
  vote: db.prepare('INSERT INTO votes (ts, game, stage, song, picked, rank, players) VALUES (?, ?, ?, ?, ?, ?, ?)'),
  getSetting: db.prepare('SELECT value FROM settings WHERE key = ?'),
  setSetting: db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'),
};

function safe(fn) {
  return (...a) => { try { return fn(...a); } catch (e) { console.error('stats :', e.message); return null; } };
}

const visit = safe((ip) => q.visit.run(day(), visitorId(ip)));
const event = safe((type) => q.event.run(now(), type));

// Appelé à chaque mise à jour d'un salon : repère le début et la fin des parties
// Résultat d'une manche du tournoi : chaque son, chaque vote
function recordMatch(room, st) {
  const m = room.match;
  const tag = m.id + (m.tiebreak ? 't' : '');
  if (st.lastMatch === tag) return;
  st.lastMatch = tag;
  const t = now();
  const players = [...room.players.values()].filter((p) => p.connected);
  const voters = Object.keys(m.votes || {}).filter((pid) => room.players.get(pid)?.connected);
  const duel = room.stage === 'duel';
  const stage = m.special || (m.podium ? 'podium' : duel ? 'duel' : m.keys.length <= 4 ? 'carre' : 'poule');
  db.exec('BEGIN');
  try {
    for (const k of m.keys) {
      const song = room.pool.get(k);
      if (!song) continue;
      const id = songId(song);
      let picks = 0;
      voters.forEach((pid) => {
        const arr = m.votes[pid] || [];
        const r = arr.indexOf(k);
        if (r >= 0) picks++;
        q.vote.run(t, st.id, stage, id, r >= 0 ? 1 : 0, m.podium && r >= 0 ? r + 1 : null, players.length);
      });
      const won = (m.winners || []).includes(k) ? 1 : 0;
      q.songUp.run(id, String(song.title || '').slice(0, 200), String(song.artist || '').slice(0, 200), song.cover || null,
        won, picks, voters.length, duel ? 1 : 0, duel ? won : 0, t);
    }
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
}

const track = safe((room) => {
  const st = room._stat || (room._stat = { phase: room.phase, id: null });
  if (room.phase === 'playing' && (room.mode || 'tournoi') === 'tournoi' && room.match && room.match.status === 'result' && room.pool && st.id) recordMatch(room, st);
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
      if (w) { title = String(w.title || '').slice(0, 200); artist = String(w.artist || '').slice(0, 200); q.songTitle.run(songId(w)); }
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
    sons: db.prepare(`SELECT title, artist, matches, qualified, picks, voters, duels, duel_wins, titles,
        ROUND(100.0 * qualified / matches) AS taux, ROUND(100.0 * picks / MAX(voters, 1)) AS choix
      FROM songs WHERE matches >= 1 ORDER BY titles DESC, qualified DESC, picks DESC LIMIT 30`).all(),
    sonsTotal: count('SELECT COUNT(*) n FROM songs'),
    votesTotal: count('SELECT COUNT(*) n FROM votes WHERE picked = 1'),
    dernieres: db.prepare('SELECT room, mode, started, ended, aborted, players, solo, pack, sources, songs, winner, winner_artist FROM games ORDER BY id DESC LIMIT 40').all(),
  };
});

module.exports = { visit, event, track, roomGone, summary, getSetting, setSetting };
