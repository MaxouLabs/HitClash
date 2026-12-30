// HitVersus — serveur (Express + Socket.IO)
'use strict';

const path = require('path');
const crypto = require('crypto');
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { importLink, parseLink, dedupeKey, deezerFreshPreview, cleanClientTracks, DEMO } = require('./importers');
const { Room, audioRegistry } = require('./game');
const { FanRoom } = require('./fan');
const { PlusRoom } = require('./plus');
const { WhoRoom, BlindRoom, SecondRoom } = require('./modes');
const { FeatRoom } = require('./feat');
const MODE_CLASS = { qui: WhoRoom, aveugle: BlindRoom, seconde: SecondRoom, feat: FeatRoom, fan: FanRoom, plus: PlusRoom };
const stats = require('./stats');
const admin = require('./admin');

const PORT = process.env.PORT || 3000;
const app = express();
app.set('trust proxy', 'loopback'); // derrière Caddy : la vraie IP du visiteur est dans X-Forwarded-For
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: false } });

app.get('/sante', (req, res) => res.type('text').send('ok'));
// L'ancienne adresse Render renvoie vers le vrai site (une seule adresse pour Google)
app.use((req, res, next) => {
  if (/\.onrender\.com$/i.test(req.hostname || '')) return res.redirect(301, 'https://hitversus.com' + req.originalUrl);
  next();
});
// Pas de cache long pour le site (sinon les joueurs gardent l'ancienne version après une mise à jour) ;
// seules les polices, qui ne changent jamais, sont gardées longtemps.
app.use(express.static(path.join(__dirname, '..', 'public'), {
  extensions: ['html'], // /tournoi-de-playlists sert tournoi-de-playlists.html
  setHeaders(res, file) {
    res.set('Cache-Control', /\/fonts\//.test(file.replace(/\\/g, '/')) ? 'public, max-age=31536000, immutable' : 'no-cache');
  },
}));

// ---------- Audio : redirige vers un extrait toujours valide ----------
// Les liens d'extraits Deezer expirent (paramètre « exp » dans l'adresse). On ne redemande un lien à Deezer
// que s'il est expiré ou presque, et jamais plus de 40 fois toutes les 5 secondes (limite Deezer : 50),
// pour tenir des centaines de parties en même temps.
const freshCache = new Map(); // did -> {url, until}
const expiresAt = (url) => { const m = /exp=(\d{9,11})/.exec(url || ''); return m ? Number(m[1]) * 1000 : 0; };
const stillValid = (url) => { const e = expiresAt(url); return e === 0 ? null : e > Date.now() + 90 * 1000; };
const deezerBudget = { start: 0, n: 0 };
function deezerAllowed() {
  const now = Date.now();
  if (now - deezerBudget.start > 5000) { deezerBudget.start = now; deezerBudget.n = 0; }
  return ++deezerBudget.n <= 40;
}
setInterval(() => { const now = Date.now(); for (const [k, v] of freshCache) if (v.until < now) freshCache.delete(k); }, 10 * 60 * 1000).unref();

app.get('/api/audio/:key', async (req, res) => {
  const info = audioRegistry.get(req.params.key);
  if (!info) return res.status(404).end();
  try {
    if (info.did && info.source !== 'demo') {
      const c = freshCache.get(info.did);
      if (c && c.until > Date.now()) return res.redirect(302, c.url);
      // lien d'origine encore valable (ou sans date d'expiration) : pas besoin de Deezer
      if (info.preview && stillValid(info.preview) !== false) return res.redirect(302, info.preview);
      if (deezerAllowed()) {
        const url = await deezerFreshPreview(info.did);
        if (url) {
          const e = expiresAt(url);
          freshCache.set(info.did, { url, until: e ? e - 90 * 1000 : Date.now() + 8 * 60 * 1000 });
          return res.redirect(302, url);
        }
      }
    }
    if (info.preview) return res.redirect(302, info.preview);
  } catch (e) {
    if (info.preview) return res.redirect(302, info.preview);
  }
  res.status(404).end();
});

// ---------- Proxy d'images (pour générer l'image partageable sans blocage navigateur) ----------
const IMG_HOSTS = /(^|\.)(scdn\.co|spotifycdn\.com|dzcdn\.net)$/i;
app.get('/api/img', async (req, res) => {
  try {
    const u = new URL(String(req.query.u || ''));
    if (u.protocol !== 'https:' || !IMG_HOSTS.test(u.hostname)) return res.status(400).end();
    const r = await fetch(u.href);
    if (!r.ok) return res.status(502).end();
    res.set('Content-Type', r.headers.get('content-type') || 'image/jpeg');
    res.set('Cache-Control', 'public, max-age=86400');
    res.send(Buffer.from(await r.arrayBuffer()));
  } catch {
    res.status(400).end();
  }
});

// ---------- Mode démo : sons et pochettes générés (pour tester sans Spotify/Deezer) ----------
if (DEMO) {
  app.get('/api/demo-tone/:n', (req, res) => {
    const n = parseInt(req.params.n, 10) || 0;
    const rate = 22050, secs = 30, len = rate * secs;
    const buf = Buffer.alloc(44 + len * 2);
    buf.write('RIFF', 0); buf.writeUInt32LE(36 + len * 2, 4); buf.write('WAVE', 8);
    buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
    buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
    buf.write('data', 36); buf.writeUInt32LE(len * 2, 40);
    const scale = [0, 2, 4, 7, 9, 12, 14, 16];
    const base = 196 * Math.pow(2, (n % 12) / 12);
    for (let i = 0; i < len; i++) {
      const t = i / rate;
      const step = Math.floor(t * 4) % 8;
      const f = base * Math.pow(2, scale[(step + n) % 8] / 12);
      const env = Math.exp(-((t * 4) % 1) * 3);
      buf.writeInt16LE(Math.round(Math.sin(2 * Math.PI * f * t) * env * 9000), 44 + i * 2);
    }
    res.set('Content-Type', 'audio/wav').send(buf);
  });
  app.get('/api/demo-cover/:n', (req, res) => {
    const n = parseInt(req.params.n, 10) || 0;
    const h1 = (n * 47) % 360, h2 = (h1 + 60) % 360;
    res.set('Content-Type', 'image/svg+xml').send(
      `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${h1},80%,55%)"/><stop offset="1" stop-color="hsl(${h2},70%,25%)"/></linearGradient></defs><rect width="300" height="300" fill="url(#g)"/><circle cx="${80 + (n * 37) % 140}" cy="${80 + (n * 53) % 140}" r="${40 + (n % 5) * 12}" fill="rgba(255,255,255,.18)"/><text x="24" y="270" font-family="Arial" font-weight="bold" font-size="44" fill="rgba(255,255,255,.85)">#${n}</text></svg>`
    );
  });
}

// ---------- Salons ----------
const rooms = new Map();
admin.mount(app, { rooms, stats });

// ---------- Classements publics (accueil) ----------
const board = require('./board');
app.get('/api/classement', (req, res) => {
  const b = board.valid(String(req.query.mode || ''), String(req.query.cat || ''));
  if (!b) return res.status(404).json({ error: 'Classement inconnu' });
  res.set('Cache-Control', 'public, max-age=20');
  res.json(board.top(b));
});
// Artistes proposés dans « Tracklist »
const { showcase } = require('./artists');
app.get('/api/artistes', (req, res) => res.set('Cache-Control', 'public, max-age=3600').json(showcase()));
// Tests automatiques uniquement (mode démo) : titre du son en cours de « 1 seconde »
if (process.env.DEMO === '1') {
  app.get('/api/test-secret/:code', (req, res) => {
    const r = rooms.get(req.params.code);
    if (r && r.v) return res.json({ album: r.v.album.title, tracks: r.v.album.tracks.map((t) => ({ title: t.title, feats: t.feats })) });
    if (r && r.u) return res.json({ up: r.u.right.value > r.u.left.value });
    const s = r && r.sr && r.pool.get(r.sr.key);
    res.json({ title: s ? s.title : null, artist: s ? s.artist : null });
  });
}
const sockets = new Map(); // pid -> socket

// Nombre de parties en cours : la mise à jour automatique du serveur attend qu'il soit à 0.
// Réservé au serveur lui-même (les visiteurs passent par Caddy, qui ajoute X-Forwarded-For).
app.get('/interne/parties-en-cours', (req, res) => {
  if (req.headers['x-forwarded-for'] || !/^(::1|127\.0\.0\.1|::ffff:127\.0\.0\.1)$/.test(req.socket.remoteAddress || '')) return res.status(404).end();
  let n = 0;
  for (const room of rooms.values()) {
    const live = [...room.players.values()].some((p) => p.connected);
    // une partie abandonnée dans un onglet ouvert (rien depuis 3 minutes) ne bloque pas les mises à jour
    const recent = Date.now() - (room.lastActivity || 0) < 3 * 60 * 1000;
    if (live && recent && (room.phase === 'preparing' || room.phase === 'playing')) n++;
  }
  res.type('text').send(String(n));
});

function newCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let c;
  do c = Array.from({ length: 4 }, () => A[Math.floor(Math.random() * A.length)]).join('');
  while (rooms.has(c));
  return c;
}

function broadcast(room) {
  room.touch();
  stats.track(room);
  if (room.phase === 'lobby') room.fixSize();
  for (const pid of room.players.keys()) {
    const s = sockets.get(pid);
    if (s && s.data.code === room.code) s.emit('state', room.stateFor(pid));
  }
  room.notice = null;
}

function attach(socket, room, pid) {
  const old = sockets.get(pid);
  // on enregistre le nouveau socket AVANT de couper l'ancien : sinon sa déconnexion retirerait le joueur
  sockets.set(pid, socket);
  socket.data.code = room.code;
  socket.data.pid = pid;
  if (old && old.id !== socket.id) { old.data.pid = null; old.disconnect(true); }
  socket.join(room.code);
  room.setConnected(pid, true);
}

const secrets = new Map(); // pid -> secret

io.on('connection', (socket) => {
  const xff = String(socket.handshake.headers['x-forwarded-for'] || '').split(',')[0].trim();
  const vid = typeof (socket.handshake.auth || {}).vid === 'string' ? socket.handshake.auth.vid.slice(0, 32) : null;
  stats.visit(xff || socket.handshake.address, vid);
  // relie le joueur à son visiteur (pseudos et parties dans l'admin)
  const tagPlayer = (r, pid, name) => { const p = r.players.get(pid); if (p && vid) p.vid = vid; stats.visitorName(vid, name); };
  const room = () => rooms.get(socket.data.code);
  const safe = (fn) => async (data, ack) => {
    let acked = false;
    const once = (v) => {
      if (!acked && typeof ack === 'function') {
        acked = true;
        ack(v);
      }
    };
    try {
      await fn(data || {}, once);
      once({ ok: true });
    } catch (e) {
      once({ error: e.message || 'Erreur' });
    }
  };

  socket.on('create', safe(({ name, solo, mode }, ack) => {
    const code = newCode();
    // trois jeux : le tournoi, « C'est le son de qui ? » et le classement à l'aveugle
    const Cls = MODE_CLASS[mode] || Room;
    const r = new Cls(code, { solo: !!solo && mode !== 'qui' }, broadcast);
    rooms.set(code, r);
    stats.event('salon');
    const pid = crypto.randomUUID();
    const secret = crypto.randomBytes(12).toString('hex');
    secrets.set(pid, secret);
    r.addPlayer(pid, name);
    tagPlayer(r, pid, name);
    attach(socket, r, pid);
    ack && ack({ ok: true, code, pid, secret });
    broadcast(r);
  }));

  socket.on('join', safe(({ code, name }, ack) => {
    const r = rooms.get(String(code || '').toUpperCase().trim());
    if (!r) throw new Error('Salon introuvable');
    const pid = crypto.randomUUID();
    const secret = crypto.randomBytes(12).toString('hex');
    r.addPlayer(pid, name);
    tagPlayer(r, pid, name);
    secrets.set(pid, secret);
    attach(socket, r, pid);
    ack && ack({ ok: true, code: r.code, pid, secret });
    broadcast(r);
  }));

  // Reconnexion après un rafraîchissement de page
  socket.on('resume', safe(({ code, pid, secret }, ack) => {
    const r = rooms.get(String(code || '').toUpperCase());
    if (!r || !r.players.has(pid) || secrets.get(pid) !== secret) throw new Error('Session expirée');
    attach(socket, r, pid);
    ack && ack({ ok: true, code: r.code });
    broadcast(r);
  }));

  socket.on('addLink', safe(async ({ url }, ack) => {
    const r = room();
    if (!r || r.phase !== 'lobby') throw new Error("Impossible d'ajouter une playlist maintenant");
    if (socket.data.importing) throw new Error('Un import est déjà en cours');
    if (r.preset) throw new Error('Ce salon joue un tournoi tout prêt');
    socket.data.importing = true;
    try {
      // Deezer bloque les serveurs d'hébergement : c'est le navigateur du joueur qui lit la playlist
      const ref = await parseLink(url);
      if (ref.source === 'deezer') {
        ack && ack({ needClient: true, type: ref.type, id: ref.id });
        return;
      }
      const imported = await importLink(url);
      if (!imported.tracks.length) throw new Error('Aucun morceau trouvé dans cette playlist');
      r.addLink(socket.data.pid, imported);
      ack && ack({ ok: true, name: imported.name, count: imported.tracks.length, partial: imported.partial });
      broadcast(r);
    } catch (e) {
      throw new Error(e.message && !/fetch failed|ENOTFOUND|ECONN/.test(e.message) ? e.message : 'Impossible de joindre Spotify / Deezer');
    } finally {
      socket.data.importing = false;
    }
  }));

  // Morceaux Deezer lus par le navigateur du joueur, vérifiés ici avant d'être acceptés
  socket.on('addTracks', safe(({ source, type, id, name, tracks, preset, cover }, ack) => {
    const r = room();
    if (!r || r.phase !== 'lobby') throw new Error("Impossible d'ajouter une playlist maintenant");
    if (preset && socket.data.pid !== r.hostId) throw new Error('Seul le maître du jeu choisit le tournoi');
    if (r.preset && !preset) throw new Error('Ce salon joue un tournoi tout prêt');
    if (source !== 'deezer' || !/^[a-z0-9-]{1,40}$/i.test(String(id)) || !Array.isArray(tracks)) throw new Error('Playlist invalide');
    const str = (v, n) => String(v == null ? '' : v).slice(0, n);
    const okUrl = (u) => (typeof u === 'string' && /^https:\/\/[a-z0-9.-]+\.(dzcdn\.net|deezer\.com)\//i.test(u) ? u.slice(0, 600) : null);
    const clean = cleanClientTracks(tracks);
    if (!clean.length) throw new Error('Aucun morceau avec extrait trouvé dans cette playlist');
    if (preset) {
      // un tournoi tout prêt remplace les playlists du maître du jeu
      const host = r.players.get(r.hostId);
      host.links = [];
      r.rebuildTracks(host);
      r.preset = { name: str(name, 120), cover: okUrl(cover) };
    }
    const kind = ['album', 'artist'].includes(type) ? type : 'playlist';
    r.addLink(socket.data.pid, { source: 'deezer', type: kind, id: String(id), name: str(name, 120) || 'Playlist Deezer', tracks: clean, partial: false });
    ack && ack({ ok: true, name: str(name, 120) || 'Playlist Deezer', count: clean.length });
    broadcast(r);
  }));

  socket.on('removeLink', safe(({ idx }) => {
    const r = room();
    if (!r) return;
    r.removeLink(socket.data.pid, idx);
    broadcast(r);
  }));

  socket.on('settings', safe(({ size, rounds, feat, fan, plus }) => {
    const r = room();
    if (!r || r.hostId !== socket.data.pid || r.phase !== 'lobby') return;
    if (r.mode === 'qui') {
      if ([10, 15, 20, 30].includes(rounds)) r.settings.rounds = rounds;
    } else if (r.mode === 'seconde') {
      if ([10, 15, 20].includes(rounds)) r.settings.count = rounds;
    } else if (r.mode === 'feat') {
      r.set(feat || {});
    } else if (r.mode === 'fan') {
      r.set(fan || {});
    } else if (r.mode === 'plus') {
      r.set(plus || {});
    } else if (['courte', 'moyenne', 'longue'].includes(size) && r.sizeAllowed(size)) r.settings.size = size;
    broadcast(r);
  }));

  socket.on('start', safe(async (data, ack) => {
    const r = room();
    if (!r) throw new Error('Salon introuvable');
    // « C'est le son de qui ? » : les intrus (sons de personne) sont choisis par le navigateur du maître du jeu
    const p = r.mode === 'qui' ? r.start(socket.data.pid, { decoys: cleanClientTracks((data || {}).decoys).slice(0, 300) })
      : r.mode === 'feat' ? r.start(socket.data.pid, { starters: (data || {}).starters })
      : r.mode === 'fan' ? r.start(socket.data.pid, { albums: (data || {}).albums, suite: !!(data || {}).suite })
      : r.start(socket.data.pid);
    // les erreurs de vérification (avant la préparation) arrivent tout de suite : on les renvoie au joueur
    const early = await Promise.race([p.then(() => null, (e) => e), new Promise((res) => setTimeout(() => res(null), 40))]);
    if (early) throw early;
    ack && ack({ ok: true });
    await p.catch(() => {});
  }));

  socket.on('vote', safe(({ matchId, picks }, ack) => {
    const r = room();
    if (!r || !r.match || r.match.id !== matchId) throw new Error('Ce vote est terminé');
    r.vote(socket.data.pid, picks);
    ack && ack({ ok: true });
  }));

  // sélection en cours (avant validation), visible par tous pour débattre
  socket.on('pick', safe(({ matchId, picks }) => {
    const r = room();
    if (!r || !r.match || r.match.id !== matchId) return;
    r.draft(socket.data.pid, picks);
  }));

  socket.on('unvote', safe(({ matchId }) => {
    const r = room();
    if (!r || !r.match || r.match.id !== matchId) return;
    r.unvote(socket.data.pid);
  }));

  socket.on('reveal', safe(({ action }) => {
    const r = room();
    if (!r) return;
    r.hostReveal(socket.data.pid, action === 'vote' ? 'vote' : 'next');
  }));

  // C'est le son de qui ? : ma réponse (un joueur ou « intrus »)
  socket.on('guess', safe(({ id, target }, ack) => {
    const r = room();
    if (!r || r.mode !== 'qui' || !r.q || r.q.id !== id) throw new Error('Cette question est terminée');
    r.guess(socket.data.pid, String(target));
    ack && ack({ ok: true });
  }));

  // Classement à l'aveugle : je place le son à la place n
  socket.on('place', safe(({ slot }, ack) => {
    const r = room();
    if (!r || r.mode !== 'aveugle') throw new Error('Partie introuvable');
    r.place(socket.data.pid, Number(slot));
    ack && ack({ ok: true });
  }));

  // 1 seconde : ma réponse, +1 s, je passe
  const secRoom = (id) => {
    const r = room();
    if (!r || r.mode !== 'seconde' || !r.sr || r.sr.id !== id) throw new Error('Ce son est terminé');
    return r;
  };
  socket.on('sGuess', safe(({ id, text }, ack) => {
    const res = secRoom(id).guessSecond(socket.data.pid, text);
    ack && ack({ ok: true, ...res });
  }));
  socket.on('sExtend', safe(({ id }, ack) => {
    const lvl = secRoom(id).extend(socket.data.pid);
    ack && ack({ ok: true, lvl });
  }));
  socket.on('sPass', safe(({ id }, ack) => {
    secRoom(id).pass(socket.data.pid);
    ack && ack({ ok: true });
  }));

  // Battle de Feat : je propose un artiste, la preuve suit (trouvée par mon navigateur, revérifiée ici)
  const featRoom = () => {
    const r = room();
    if (!r || r.mode !== 'feat') throw new Error('Partie introuvable');
    return r;
  };
  socket.on('fTry', safe(({ id, artist }) => featRoom().tryArtist(socket.data.pid, id, artist)));
  socket.on('fMiss', safe(({ id }) => featRoom().missArtist(socket.data.pid, id)));
  socket.on('fPlay', safe(({ id, artist, proof }) => featRoom().playArtist(socket.data.pid, id, artist, proof)));
  socket.on('fPass', safe(({ id }) => featRoom().giveUp(socket.data.pid, id)));
  // ce que tape le joueur dont c'est le tour, visible en direct par les autres
  socket.on('fType', (d) => {
    const r = room();
    const now = Date.now();
    if (!r || r.mode !== 'feat' || !r.f || r.f.turn !== socket.data.pid || now - (socket.data.typedAt || 0) < 60) return;
    socket.data.typedAt = now;
    socket.to(r.code).emit('fTyping', { pid: socket.data.pid, text: String((d || {}).text || '').slice(0, 40) });
  });

  // Tracklist : ce que je tape, un son que j'écoute, j'ai fini, album suivant
  const fanRoom = () => {
    const r = room();
    if (!r || r.mode !== 'fan') throw new Error('Partie introuvable');
    return r;
  };
  socket.on('vGuess', safe(({ id, text, auto }, ack) => { const res = fanRoom().guess(socket.data.pid, id, text, !!auto); ack && ack({ ok: true, ...res }); }));
  socket.on('vListen', safe(({ id, i }) => fanRoom().listen(socket.data.pid, id, Number(i))));
  socket.on('vPass', safe(({ id }) => fanRoom().pass(socket.data.pid, id)));
  socket.on('vNext', safe(() => fanRoom().next(socket.data.pid)));

  // Plus ou moins : ma réponse
  socket.on('uPick', safe(({ id, up }) => {
    const r = room();
    if (!r || r.mode !== 'plus') throw new Error('Partie introuvable');
    r.answer(socket.data.pid, id, !!up);
  }));

  socket.on('joker', safe(({ key }, ack) => {
    const r = room();
    if (!r) return;
    r.useJoker(socket.data.pid, key);
    ack && ack({ ok: true });
  }));

  // Changer de jeu sans quitter le salon (mêmes joueurs, mêmes playlists)
  socket.on('switchMode', safe(({ mode }, ack) => {
    const r = room();
    if (!r || r.hostId !== socket.data.pid || r.phase !== 'lobby') throw new Error('Seul le maître du jeu peut changer de jeu');
    const Cls = MODE_CLASS[mode] || Room;
    if (r.mode === (MODE_CLASS[mode] ? mode : 'tournoi')) return ack && ack({ ok: true });
    const nr = new Cls(r.code, { solo: r.solo && mode !== 'qui' }, broadcast);
    if (r.players.size > nr.maxPlayers) throw new Error(`Ce jeu se joue à ${nr.maxPlayers} maximum, vous êtes ${r.players.size}`);
    clearTimeout(r.timer);
    clearTimeout(r.closeTimer);
    nr.players = r.players;
    nr.hostId = r.hostId;
    nr.preset = r.preset;
    // « C'est le son de qui ? » se joue avec les playlists de chacun : on retire le pack tout prêt
    if ((nr.mode === 'qui' || nr.mode === 'feat' || nr.mode === 'fan' || nr.mode === 'plus') && nr.preset) {
      const host = nr.players.get(nr.hostId);
      host.links = [];
      nr.rebuildTracks(host);
      nr.preset = null;
    }
    nr.reset();
    rooms.set(r.code, nr);
    ack && ack({ ok: true });
    broadcast(nr);
  }));

  // Retirer le pack tout prêt : le salon redevient libre (chacun ajoute ses playlists)
  socket.on('clearPreset', safe((_, ack) => {
    const r = room();
    if (!r || r.hostId !== socket.data.pid || r.phase !== 'lobby') throw new Error('Seul le maître du jeu peut changer de pack');
    if (r.preset) {
      const host = r.players.get(r.hostId);
      host.links = [];
      r.rebuildTracks(host);
      r.preset = null;
    }
    ack && ack({ ok: true });
    broadcast(r);
  }));

  socket.on('lobby', safe(() => {
    const r = room();
    if (r) r.backToLobby(socket.data.pid);
  }));

  socket.on('leave', safe(() => {
    const r = room();
    if (!r) return;
    r.removePlayer(socket.data.pid);
    sockets.delete(socket.data.pid);
    socket.data.code = null;
    if (!r.players.size) { clearTimeout(r.ftimer); clearTimeout(r.ltimer); stats.roomGone(r); rooms.delete(r.code); }
    else { r.onPlayersChanged(); broadcast(r); }
  }));

  socket.on('disconnect', () => {
    const r = room();
    if (!r || sockets.get(socket.data.pid) !== socket) return;
    r.setConnected(socket.data.pid, false);
    r.onPlayersChanged();
    if (![...r.players.values()].some((p) => p.connected) && r.phase === 'lobby') rooms.delete(r.code);
    else broadcast(r);
  });
});

// Nettoyage des salons inactifs
setInterval(() => {
  const now = Date.now();
  for (const [code, r] of rooms) {
    const anyone = [...r.players.values()].some((p) => p.connected);
    if ((!anyone && now - r.lastActivity > 15 * 60 * 1000) || now - r.lastActivity > 6 * 3600 * 1000) {
      clearTimeout(r.timer);
      clearTimeout(r.ftimer); clearTimeout(r.ltimer);
      stats.roomGone(r);
      rooms.delete(code);
    }
  }
}, 60 * 1000);

server.listen(PORT, process.env.HOST || undefined, () => {
  console.log(`HitVersus prêt sur http://localhost:${PORT}${DEMO ? '  (mode démo actif)' : ''}`);
});
