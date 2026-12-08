// Panneau d'admin : /admin, protégé par un mot de passe.
// Le mot de passe n'est jamais stocké en clair : seulement son empreinte (scrypt), dans admin.json
// ou, après un changement depuis le panneau, dans la base de données.
'use strict';

const crypto = require('crypto');
const express = require('express');
const fs = require('fs');
const path = require('path');

const FILE_HASH = (() => {
  try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'admin.json'), 'utf8')).hash; } catch { return null; }
})();

function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  const h = crypto.scryptSync(pw, salt, 64).toString('hex');
  return `scrypt:${salt}:${h}`;
}
function checkPassword(pw, stored) {
  if (!stored || typeof pw !== 'string') return false;
  const [kind, salt, h] = stored.split(':');
  if (kind !== 'scrypt' || !salt || !h) return false;
  const got = crypto.scryptSync(pw, salt, 64);
  const want = Buffer.from(h, 'hex');
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}

const sessions = new Map(); // jeton -> expiration
const SESSION_MS = 7 * 24 * 3600 * 1000;
const attempts = new Map(); // ip -> {n, until}

function cookie(req, name) {
  const m = String(req.headers.cookie || '').match(new RegExp('(?:^|;\\s*)' + name + '=([^;]+)'));
  return m ? decodeURIComponent(m[1]) : null;
}
function isAdmin(req) {
  const t = cookie(req, 'hv_admin');
  const exp = t && sessions.get(t);
  if (!exp) return false;
  if (exp < Date.now()) { sessions.delete(t); return false; }
  return true;
}

function mount(app, { rooms, stats }) {
  const currentHash = () => stats.getSetting('admin_hash') || FILE_HASH;
  const json = express.json({ limit: '4kb' });
  const noCache = (res) => res.set('Cache-Control', 'no-store');

  app.post('/api/admin/login', json, (req, res) => {
    noCache(res);
    const ip = req.ip || '';
    const a = attempts.get(ip) || { n: 0, until: 0 };
    if (a.until > Date.now()) return res.status(429).json({ error: 'Trop d’essais. Réessaie dans quelques minutes.' });
    if (!checkPassword(String(req.body?.password || ''), currentHash())) {
      a.n += 1;
      if (a.n >= 5) { a.n = 0; a.until = Date.now() + 15 * 60 * 1000; }
      attempts.set(ip, a);
      return res.status(401).json({ error: 'Mot de passe incorrect' });
    }
    attempts.delete(ip);
    const token = crypto.randomBytes(32).toString('hex');
    sessions.set(token, Date.now() + SESSION_MS);
    res.set('Set-Cookie', `hv_admin=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_MS / 1000}${req.secure ? '; Secure' : ''}`);
    res.json({ ok: true });
  });

  app.post('/api/admin/logout', (req, res) => {
    const t = cookie(req, 'hv_admin');
    if (t) sessions.delete(t);
    res.set('Set-Cookie', 'hv_admin=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0');
    res.json({ ok: true });
  });

  app.post('/api/admin/password', json, (req, res) => {
    noCache(res);
    if (!isAdmin(req)) return res.status(401).json({ error: 'Non connecté' });
    const { current, next } = req.body || {};
    if (!checkPassword(String(current || ''), currentHash())) return res.status(400).json({ error: 'Mot de passe actuel incorrect' });
    if (typeof next !== 'string' || next.length < 12) return res.status(400).json({ error: 'Le nouveau mot de passe doit faire au moins 12 caractères' });
    stats.setSetting('admin_hash', hashPassword(next));
    sessions.clear();
    res.json({ ok: true });
  });

  app.get('/api/admin/stats', (req, res) => {
    noCache(res);
    if (!isAdmin(req)) return res.status(401).json({ error: 'Non connecté' });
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

module.exports = { mount, hashPassword };
