// Panneau d'admin, invisible pour tout le monde sauf toi.
// Pas de mot de passe : un lien secret (/admin/acces/<code>) connecte l'appareil pour un an.
// Sans cette connexion, /admin répond « page introuvable », comme si elle n'existait pas.
// Seule l'empreinte du code secret est stockée (admin.json), jamais le code lui-même.
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const board = require('./board');

const sha = (x) => crypto.createHash('sha256').update(String(x)).digest('hex');
const LINK_HASH = (() => {
  try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'admin.json'), 'utf8')).linkHash; } catch { return null; }
})();
const PAGE = path.join(__dirname, 'admin-page.html');
const YEAR = 365 * 24 * 3600 * 1000;

function cookie(req, name) {
  const m = String(req.headers.cookie || '').match(new RegExp('(?:^|;\\s*)' + name + '=([^;]+)'));
  return m ? decodeURIComponent(m[1]) : null;
}

function mount(app, { rooms, stats }) {
  const isAdmin = (req) => { const t = cookie(req, 'hv_admin'); return !!t && stats.sessionValid(sha(t)); };
  const notFound = (res) => res.status(404).type('text').send('Cannot GET');
  const attempts = new Map(); // ip -> {n, until} : freine qui essaierait de deviner le lien

  app.get('/admin/acces/:code', (req, res) => {
    res.set('Cache-Control', 'no-store');
    const ip = req.ip || '';
    const a = attempts.get(ip) || { n: 0, until: 0 };
    if (a.until > Date.now()) return notFound(res);
    const got = Buffer.from(sha(req.params.code), 'hex');
    const want = Buffer.from(LINK_HASH || '', 'hex');
    if (!LINK_HASH || got.length !== want.length || !crypto.timingSafeEqual(got, want)) {
      a.n += 1;
      if (a.n >= 5) { a.n = 0; a.until = Date.now() + 3600 * 1000; }
      attempts.set(ip, a);
      return notFound(res);
    }
    const token = crypto.randomBytes(32).toString('hex');
    stats.sessionAdd(sha(token), Date.now() + YEAR);
    res.set('Set-Cookie', `hv_admin=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${YEAR / 1000}${req.secure ? '; Secure' : ''}`);
    res.redirect(302, '/admin');
  });

  app.get('/admin', (req, res) => {
    if (!isAdmin(req)) return notFound(res);
    res.set('Cache-Control', 'no-store');
    res.sendFile(PAGE);
  });

  app.post('/api/admin/logout', (req, res) => {
    const t = cookie(req, 'hv_admin');
    if (t) stats.sessionDel(sha(t));
    res.set('Set-Cookie', 'hv_admin=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
    res.json({ ok: true });
  });

  // classement moyen des sons d'une catégorie (un pack, ou des playlists)
  app.get('/api/admin/sons', (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!isAdmin(req)) return notFound(res);
    res.json(stats.songsOf(String(req.query.cat || '').slice(0, 200)) || { sons: [] });
  });

  // classements des joueurs : voir, et retirer un score (triche, pseudo déplacé)
  app.get('/api/admin/classement', (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!isAdmin(req)) return notFound(res);
    const b = String(req.query.b || '');
    res.json({ boards: board.list(), rows: b ? board.rowsOf(b) : [] });
  });
  app.post('/api/admin/classement/retirer', (req, res) => {
    if (!isAdmin(req) || req.headers['x-hv'] !== '1') return notFound(res);
    res.json({ ok: board.remove(String(req.query.b || ''), String(req.query.k || '')) });
  });

  app.get('/api/admin/stats', (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!isAdmin(req)) return notFound(res);
    const live = [...rooms.values()].map((r) => {
      const players = [...r.players.values()];
      return {
        code: r.code,
        mode: r.mode || 'tournoi',
        phase: r.phase,
        solo: !!r.solo,
        connectes: players.filter((p) => p.connected).length,
        joueurs: players.length,
        pack: r.preset ? r.preset.name : null,
        sons: r.pool ? r.pool.size : null,
        inactifDepuis: Math.round((Date.now() - (r.lastActivity || Date.now())) / 1000),
      };
    }).sort((a, b) => b.connectes - a.connectes);
    const mem = process.memoryUsage();
    res.json({
      live,
      enLigne: live.reduce((n, r) => n + r.connectes, 0),
      serveur: { demarreIlYa: Math.round(process.uptime()), memoireMo: Math.round(mem.rss / 1048576) },
      ...(stats.summary() || {}),
    });
  });
}

module.exports = { mount, sha };
