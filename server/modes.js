'use strict';
// Les autres jeux de HitVersus. Ils réutilisent le salon du tournoi (joueurs, playlists, extraits audio)
// et ne remplacent que la partie « jeu ».
const { Room, audioRegistry, shuffle, sleep, trackKey, F } = require('./game');

const LISTEN_MS = 25000 * F; // « C'est le son de qui ? » : temps pour répondre
const WHO_RESULT_MS = 5500 * F;
const PLACE_MS = 30000 * F; // classement à l'aveugle : temps pour placer un son
const PLACE_PAUSE_MS = 1400 * F; // petit temps pour voir où le son a atterri
const SEC_COUNTDOWN_MS = 0; // « 1 seconde » : l'extrait part tout de suite, sans décompte
const SEC_ROUND_MS = 25000 * F; // temps maximum pour trouver un son
const SEC_REVEAL_MS = 3200 * F; // réponse affichée avant le son suivant (court : ça s'enchaîne)
// paliers d'écoute : 0,2 seconde pour commencer, puis de plus en plus long
const SEC_LEVELS = [0.2, 1, 2, 4, 8, 15];
const SEC_MULT = [6, 5, 4, 3, 2, 1]; // plus on trouve tôt, plus ça rapporte

// Prépare des sons (extraits audio + pochettes) et les range dans le pool de la partie
async function prepareSongs(room, tracks, ownersOf) {
  const out = [];
  let i = 0;
  room.prep = { done: 0, target: tracks.length, message: 'Récupération des extraits…' };
  room.emit(room);
  while (i < tracks.length) {
    const batch = tracks.slice(i, i + 8);
    i += batch.length;
    const res = await Promise.all(batch.map((t) => room.enrich(t)));
    for (const t of res) {
      if (!t) continue;
      const key = trackKey(t);
      room.pool.set(key, { key, title: t.title, artist: t.artist, cover: t.cover, source: t.source, owners: ownersOf(t) });
      audioRegistry.set(key, { preview: t.preview, did: t.source !== 'spotify' ? t.did : t.altDid || null, source: t.source });
      out.push(key);
    }
    room.prep.done = out.length;
    room.emit(room);
    if (batch.some((t) => t.source !== 'demo' && (!t.preview || !t.cover))) await sleep(250);
  }
  return out;
}

// =====================================================================
// C'est le son de qui ?
// Un son passe, chacun devine de quelle playlist il vient (ou si c'est un intrus).
// =====================================================================
class WhoRoom extends Room {
  constructor(code, opts, emit) {
    super(code, opts, emit);
    this.mode = 'qui';
    this.settings = { rounds: 15 };
  }

  reset() {
    super.reset();
    this.q = null;
    this.qKeys = [];
    this.qIndex = 0;
    this.history = [];
  }

  async start(byId, { decoys = [] } = {}) {
    if (byId !== this.hostId) throw new Error('Seul le maître du jeu peut lancer la partie');
    if (this.phase !== 'lobby') return;
    const players = this.activePlayers();
    if (players.length < 2) throw new Error('Il faut au moins 2 joueurs : chacun devine les sons des autres');
    if (players.some((p) => !p.tracks.length)) throw new Error('Chaque joueur doit ajouter au moins une playlist');
    // à 2, sans intrus, la réponse serait toujours « l'autre joueur » : il faut des intrus
    if (players.length === 2 && decoys.length < 5 && !players.every((p) => p.tracks.every((t) => t.source === 'demo'))) throw new Error('Impossible de charger les intrus, réessaie dans un instant');

    const rounds = this.settings.rounds;
    this.reset();
    this.phase = 'preparing';
    this.prep = { done: 0, target: rounds, message: 'Mélange des playlists…' };
    this.emit(this);

    try {
      // à qui appartient chaque son (un son présent chez deux joueurs compte pour les deux)
      const owners = new Map();
      for (const p of players) for (const t of p.tracks) {
        if (!owners.has(t.dkey)) owners.set(t.dkey, new Set());
        owners.get(t.dkey).add(p.id);
      }
      // environ 1 son sur 5 est un intrus (il ne vient de personne) : ça marche même à 2 joueurs
      const nDecoys = Math.min(decoys.length, Math.round(rounds * 0.2));
      const per = Math.ceil((rounds - nDecoys) / players.length) + 2;
      const picked = [];
      for (const p of players) {
        // en priorité les sons qui ne sont QUE chez ce joueur
        const mine = shuffle(p.tracks.filter((t) => owners.get(t.dkey).size === 1));
        picked.push(...mine.slice(0, per));
      }
      const intrus = shuffle(decoys.filter((t) => !owners.has(t.dkey))).slice(0, nDecoys + 2);
      const tracks = shuffle([...picked, ...intrus]);
      const keys = await prepareSongs(this, tracks, (t) => [...(owners.get(t.dkey) || [])]);
      if (keys.length < 5) throw new Error('Pas assez de sons avec un extrait audio');
      // on garde le bon nombre de manches en équilibrant intrus et sons des joueurs
      const dec = keys.filter((k) => !this.pool.get(k).owners.length).slice(0, nDecoys);
      const own = keys.filter((k) => this.pool.get(k).owners.length).slice(0, rounds - dec.length);
      if (this.phase !== 'preparing') return; // retour au salon pendant la préparation
      this.qKeys = shuffle([...own, ...dec]);
    } catch (e) {
      if (this.phase !== 'preparing') return;
      this.phase = 'lobby';
      this.notice = { type: 'error', text: e.message };
      this.emit(this);
      return;
    }
    this.phase = 'playing';
    this.nextQuestion();
  }

  nextQuestion() {
    clearTimeout(this.timer);
    if (this.qIndex >= this.qKeys.length) return this.finishWho();
    const key = this.qKeys[this.qIndex];
    const owners = this.pool.get(key).owners;
    // le propriétaire a quitté la partie : personne ne pourrait trouver la bonne réponse
    if (owners.length && !owners.some((o) => this.players.has(o))) { this.qIndex++; return this.nextQuestion(); }
    // tout le monde répond, même le propriétaire du son : il ne sait pas forcément que c'est le sien,
    // et personne ne doit pouvoir le deviner en voyant qui ne répond pas
    const voters = this.activePlayers().map((p) => p.id);
    if (!voters.length) { this.qIndex++; return this.nextQuestion(); }
    this.q = { id: Math.random().toString(36).slice(2, 9), key, owners, voters, guesses: {}, times: {}, status: 'listen', started: Date.now(), ends: Date.now() + LISTEN_MS };
    this.emit(this);
    this.timer = setTimeout(() => this.resolveWho(), LISTEN_MS);
  }

  guess(pid, target) {
    const q = this.q;
    if (!q || q.status !== 'listen') throw new Error('Trop tard');
    if (!q.voters.includes(pid)) throw new Error('Tu ne joues pas ce son');
    const valid = target === 'intrus' || this.players.has(target);
    if (!valid) throw new Error('Réponse invalide');
    q.guesses[pid] = target;
    q.times[pid] = Date.now() - q.started;
    const waiting = q.voters.filter((v) => this.players.get(v)?.connected && !(v in q.guesses));
    if (!waiting.length) {
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.resolveWho(), 600 * F);
    }
    this.emit(this);
  }

  resolveWho() {
    clearTimeout(this.timer);
    const q = this.q;
    if (!q || q.status !== 'listen') return;
    q.status = 'result';
    q.points = {};
    const add = (pid, n) => { const p = this.players.get(pid); if (p) { p.score += n; q.points[pid] = (q.points[pid] || 0) + n; } };
    let fooled = 0;
    for (const v of q.voters) {
      const g = q.guesses[v];
      if (!g) continue; // pas de réponse : ni point, ni « piégé »
      const right = q.owners.length ? q.owners.includes(g) : g === 'intrus';
      if (right) add(v, 2);
      else if (!q.owners.includes(v)) fooled++; // le propriétaire qui ne reconnaît pas son son ne compte pas comme « piégé »
    }
    // le propriétaire gagne 1 point par autre joueur qui ne l'a pas reconnu
    for (const o of q.owners) if (fooled) add(o, fooled);
    this.history.push({ key: q.key, owners: q.owners, fooled, voters: q.voters.length });
    q.resultEnds = Date.now() + WHO_RESULT_MS;
    this.emit(this);
    this.timer = setTimeout(() => { this.qIndex++; this.nextQuestion(); }, WHO_RESULT_MS);
  }

  finishWho() {
    clearTimeout(this.timer);
    this.q = null;
    this.phase = 'end';
    this.emit(this);
  }

  onPlayersChanged() {
    this.setConnected('', true);
  }

  setConnected(id, connected) {
    if (id) super.setConnected(id, connected);
    const q = this.q;
    if (q && q.status === 'listen' && !q.voters.filter((v) => this.players.get(v)?.connected && !(v in q.guesses)).length) {
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.resolveWho(), 600 * F);
    }
  }

  stateFor(pid) {
    const st = super.stateFor(pid);
    st.whoRounds = this.settings.rounds;
    const q = this.q;
    if (this.phase === 'playing' && q) {
      st.who = {
        id: q.id,
        index: this.qIndex,
        total: this.qKeys.length,
        song: this.song(q.key),
        status: q.status,
        voters: q.voters,
        answered: Object.keys(q.guesses),
        myGuess: q.guesses[pid] || null,
        hasDecoys: this.qKeys.some((k) => !this.pool.get(k).owners.length),
        endsMs: Math.max(0, q.ends - Date.now()),
        totalMs: LISTEN_MS,
      };
      if (q.status === 'result') {
        st.who.owners = q.owners;
        st.who.guesses = q.guesses;
        st.who.points = q.points;
        st.who.resultMs = Math.max(0, q.resultEnds - Date.now());
      }
      st.scores = this.scoreList();
    }
    if (this.phase === 'end') {
      st.scores = this.scoreList();
      // le son qui a le plus piégé les autres
      const best = [...this.history].filter((x) => x.owners.length).sort((a, b) => b.fooled - a.fooled)[0];
      st.whoEnd = {
        rounds: this.history.length,
        tricky: best && best.fooled ? { song: this.song(best.key), owners: best.owners, fooled: best.fooled } : null,
        songs: this.history.map((x) => ({ ...this.song(x.key), owners: x.owners, fooled: x.fooled })),
      };
    }
    return st;
  }

  scoreList() {
    return [...this.players.values()].map((p) => ({ id: p.id, name: p.name, color: p.color, score: p.score })).sort((a, b) => b.score - a.score);
  }
}

// =====================================================================
// Classement à l'aveugle
// 10 sons arrivent un par un : on place chacun de 1 à 10 sans savoir lesquels viendront après.
// =====================================================================
class BlindRoom extends Room {
  constructor(code, opts, emit) {
    super(code, opts, emit);
    this.mode = 'aveugle';
    this.settings = { count: 10 };
  }

  reset() {
    super.reset();
    this.bKeys = [];
    this.bIndex = 0;
    this.boards = {}; // pid -> [key|null] x 10
    this.bStatus = null;
  }

  async start(byId) {
    if (byId !== this.hostId) throw new Error('Seul le maître du jeu peut lancer la partie');
    if (this.phase !== 'lobby') return;
    const n = this.settings.count;
    // pack tout prêt : ses sons ; sinon les playlists de tout le monde, mélangées
    const src = this.preset ? [this.players.get(this.hostId)] : this.activePlayers();
    const seen = new Set();
    const all = [];
    for (const p of src) for (const t of (p ? p.tracks : [])) if (!seen.has(t.dkey)) { seen.add(t.dkey); all.push(t); }
    if (all.length < n) throw new Error(this.preset ? 'Le thème n’est pas encore chargé' : `Il faut au moins ${n} sons différents`);
    this.reset();
    this.phase = 'preparing';
    this.emit(this);
    try {
      const keys = await prepareSongs(this, shuffle(all).slice(0, n + 6), () => []);
      if (this.phase !== 'preparing') return;
      if (keys.length < n) throw new Error('Pas assez de sons avec un extrait audio');
      this.bKeys = keys.slice(0, n);
    } catch (e) {
      if (this.phase !== 'preparing') return;
      this.phase = 'lobby';
      this.notice = { type: 'error', text: e.message };
      this.emit(this);
      return;
    }
    for (const p of this.activePlayers()) this.boards[p.id] = Array(n).fill(null);
    this.phase = 'playing';
    this.nextSong();
  }

  nextSong() {
    clearTimeout(this.timer);
    if (this.bIndex >= this.bKeys.length) return this.finishBlind();
    this.bStatus = { key: this.bKeys[this.bIndex], ends: Date.now() + PLACE_MS, placed: {} };
    this.emit(this);
    this.timer = setTimeout(() => this.autoPlace(), PLACE_MS);
  }

  place(pid, slot) {
    const b = this.bStatus;
    if (!b || this.phase !== 'playing') throw new Error('Trop tard');
    const board = this.boards[pid];
    if (!board) throw new Error('Tu ne joues pas cette partie');
    if (pid in b.placed) throw new Error('Déjà placé');
    if (!Number.isInteger(slot) || slot < 0 || slot >= board.length || board[slot]) throw new Error('Cette place est déjà prise');
    board[slot] = b.key;
    b.placed[pid] = slot;
    this.checkAllPlaced();
    this.emit(this);
  }

  checkAllPlaced() {
    const b = this.bStatus;
    const waiting = Object.keys(this.boards).filter((id) => this.players.get(id)?.connected && !(id in b.placed));
    if (!waiting.length) {
      clearTimeout(this.timer);
      this.timer = setTimeout(() => { this.bIndex++; this.nextSong(); }, PLACE_PAUSE_MS);
    }
  }

  // temps écoulé : le son va dans une place libre au hasard
  autoPlace() {
    const b = this.bStatus;
    for (const [id, board] of Object.entries(this.boards)) {
      if (id in b.placed) continue;
      const free = board.map((k, i) => (k ? -1 : i)).filter((i) => i >= 0);
      const slot = free[Math.floor(Math.random() * free.length)];
      board[slot] = b.key;
      b.placed[id] = slot;
    }
    this.emit(this);
    this.timer = setTimeout(() => { this.bIndex++; this.nextSong(); }, PLACE_PAUSE_MS);
  }

  setConnected(id, connected) {
    super.setConnected(id, connected);
    this.onPlayersChanged();
  }

  onPlayersChanged() {
    if (this.phase === 'playing' && this.bStatus) this.checkAllPlaced();
  }

  finishBlind() {
    clearTimeout(this.timer);
    this.bStatus = null;
    this.phase = 'end';
    this.emit(this);
  }

  stateFor(pid) {
    const st = super.stateFor(pid);
    st.blindCount = this.settings.count;
    const b = this.bStatus;
    const ids = Object.keys(this.boards);
    if (this.phase === 'playing' && b) {
      st.blind = {
        index: this.bIndex,
        total: this.bKeys.length,
        song: this.song(b.key),
        endsMs: Math.max(0, b.ends - Date.now()),
        totalMs: PLACE_MS,
        myBoard: (this.boards[pid] || []).map((k) => (k ? this.song(k) : null)),
        mySlot: pid in b.placed ? b.placed[pid] : null,
        placed: Object.keys(b.placed),
        playing: ids,
      };
    }
    if (this.phase === 'end') {
      const boards = ids.map((id) => {
        const p = this.players.get(id);
        return { id, name: p ? p.name : '?', color: p ? p.color : '#fff', board: this.boards[id].map((k) => this.song(k)) };
      });
      // accord entre joueurs : 100 % = exactement le même classement
      const n = this.bKeys.length;
      const maxDist = Math.floor((n * n) / 2);
      const pairs = [];
      for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
        const A = this.boards[ids[i]], B = this.boards[ids[j]];
        let d = 0;
        for (const k of this.bKeys) d += Math.abs(A.indexOf(k) - B.indexOf(k));
        pairs.push({ a: ids[i], b: ids[j], pct: Math.round(100 * (1 - d / maxDist)) });
      }
      st.blindEnd = { boards, pairs, order: this.bKeys.map((k) => this.song(k)) };
    }
    return st;
  }
}

// =====================================================================
// 0,2 seconde (mode « seconde »)
// Un son passe pendant 0,2 seconde : on tape l'artiste, le titre, ou les deux. Bloqué ? On écoute plus long.
// =====================================================================
const crypto = require('crypto');

// Titre « nettoyé » pour comparer : sans accents, parenthèses, « feat. », « - Remastered »…
function normTitle(x) {
  return String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/\s*[\(\[].*?[\)\]]/g, ' ')
    .replace(/\s+-\s+.*$/, ' ')
    .replace(/\s+(feat|ft|featuring|avec|with)\.?\s.*$/, ' ')
    .replace(/&/g, ' et ')
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/^(the|le|la|les|l) /, '')
    .trim();
}
function lev(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (!m || !n) return m || n;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
// 'ok' : bonne réponse ; 'close' : presque ; 'artist' : c'est l'artiste, pas le titre ; null : non
function checkGuess(guess, song) {
  const g = normTitle(guess);
  const t = normTitle(song.title);
  if (!g || !t) return null;
  const nospace = (x) => x.replace(/ /g, '');
  if (g === t || nospace(g) === nospace(t)) return 'ok';
  const tol = t.length <= 4 ? 0 : t.length <= 8 ? 1 : t.length <= 15 ? 2 : 3;
  if (lev(nospace(g), nospace(t)) <= tol) return 'ok';
  // le titre complet est dans ce qui a été tapé (ex. « despacito luis fonsi »)
  if (t.length >= 4 && (' ' + g + ' ').includes(' ' + t + ' ')) return 'ok';
  // titre long : les premiers mots suffisent s'ils font l'essentiel (« bohemian rhapsody » pour un titre à rallonge)
  if (t.length > 18 && g.length >= 10 && t.startsWith(g)) return 'ok';
  if (lev(nospace(g), nospace(t)) <= tol + 2 || (g.length >= 4 && t.includes(g))) return 'close';
  const a = normTitle(song.artist);
  if (a && (g === a || lev(nospace(g), nospace(a)) <= 1)) return 'artist';
  return null;
}
// Nom d'artiste « nettoyé »
function normArtist(x) {
  return String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/&/g, ' et ').replace(/\$/g, 's').replace(/['’`.]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').replace(/^(the|le|la|les) /, '').trim();
}
// tous les noms acceptés : le nom complet, et chaque artiste d'un morceau à plusieurs
function artistNames(artist) {
  const out = new Set([normArtist(artist)]);
  for (const a of String(artist || '').split(/,|;| & | x | feat\.? | ft\.? /i)) { const n = normArtist(a); if (n.length >= 2) out.add(n); }
  out.delete('');
  return [...out];
}
const squash = (x) => x.replace(/ /g, '');
function sameName(g, n) {
  if (squash(g) === squash(n)) return true;
  const tol = n.length <= 4 ? 0 : n.length <= 8 ? 1 : 2;
  return tol > 0 && lev(squash(g), squash(n)) <= tol;
}
// Ce qui a été tapé contient-il l'artiste, le titre, ou les deux ?
function matchParts(guess, song) {
  const g = normArtist(guess);
  const out = { artist: false, title: false, close: false };
  if (!g) return out;
  const names = artistNames(song.artist);
  const t = normTitle(song.title);
  let rest = null; // ce qui reste une fois l'artiste retiré
  for (const n of names) {
    if (sameName(g, n)) { out.artist = true; rest = ''; break; }
    if (n.length >= 3 && (' ' + g + ' ').includes(' ' + n + ' ')) { out.artist = true; rest = (' ' + g + ' ').replace(' ' + n + ' ', ' ').trim(); break; }
  }
  // titre et artiste identiques (album éponyme) : les deux d'un coup
  if (t && squash(g) === squash(t)) { out.title = true; return out; }
  const r = checkGuess(guess, song);
  // un artiste exact ne compte pas pour un titre « à peu près »
  if (r === 'ok' && rest !== '') out.title = true;
  if (!out.title && rest) {
    const r2 = checkGuess(rest.replace(/^(de|par|by) | (de|par|by)$/g, ''), song);
    if (r2 === 'ok') out.title = true;
    else if (r2 === 'close') out.close = true;
  }
  // les deux tapés, avec une faute dans l'artiste : on retire le titre et on regarde ce qui reste
  if (out.title && !out.artist && t && (' ' + g + ' ').includes(' ' + t + ' ')) {
    const left = (' ' + g + ' ').replace(' ' + t + ' ', ' ').trim().replace(/^(de|par|by) | (de|par|by)$/g, '');
    if (left && names.some((n) => sameName(left, n))) out.artist = true;
  }
  if (!out.artist && !out.title) out.close = out.close || r === 'close' || names.some((n) => n.length >= 5 && lev(squash(g), squash(n)) <= (n.length <= 8 ? 2 : 3));
  return out;
}
const SEC_FIRST_BONUS = 2; // à plusieurs, le premier qui trouve l'artiste ET le titre

const board = require('./board');

class SecondRoom extends Room {
  constructor(code, opts, emit) {
    super(code, opts, emit);
    this.mode = 'seconde';
    this.settings = { count: 10 };
  }

  reset() {
    super.reset();
    this.sKeys = [];
    this.sIndex = 0;
    this.sr = null; // manche en cours
    this.sHistory = [];
    this.aliases = new Map(); // clé audio opaque -> clé du son (le titre ne doit pas fuiter avant la réponse)
  }

  async start(byId) {
    if (byId !== this.hostId) throw new Error('Seul le maître du jeu peut lancer la partie');
    if (this.phase !== 'lobby') return;
    const n = this.settings.count;
    const src = this.preset ? [this.players.get(this.hostId)] : this.activePlayers();
    const seen = new Set();
    const all = [];
    for (const p of src) for (const t of (p ? p.tracks : [])) if (!seen.has(t.dkey)) { seen.add(t.dkey); all.push(t); }
    if (all.length < n) throw new Error(this.preset ? 'Le thème n’est pas encore chargé' : `Il faut au moins ${n} sons différents`);
    this.reset();
    for (const p of this.players.values()) p.score = 0;
    this.phase = 'preparing';
    this.emit(this);
    try {
      const keys = await prepareSongs(this, shuffle(all).slice(0, n + 6), () => []);
      if (this.phase !== 'preparing') return;
      if (keys.length < n) throw new Error('Pas assez de sons avec un extrait audio');
      this.sKeys = keys.slice(0, n);
      // une clé audio opaque par son : impossible de deviner le titre en regardant le réseau
      for (const k of this.sKeys) {
        const alias = 'x' + crypto.randomBytes(9).toString('hex');
        this.aliases.set(alias, k);
        audioRegistry.set(alias, audioRegistry.get(k));
      }
    } catch (e) {
      if (this.phase !== 'preparing') return;
      this.phase = 'lobby';
      this.notice = { type: 'error', text: e.message };
      this.emit(this);
      return;
    }
    const bd = board.boardOf(this);
    this.bBefore = {};
    if (bd) for (const p of this.players.values()) this.bBefore[p.id] = board.best(bd, p);
    this.phase = 'playing';
    this.nextRound();
  }

  aliasOf(key) {
    for (const [a, k] of this.aliases) if (k === key) return a;
    return null;
  }

  nextRound() {
    clearTimeout(this.timer);
    if (this.sIndex >= this.sKeys.length) return this.finishSecond();
    const key = this.sKeys[this.sIndex];
    const now = Date.now();
    const players = {};
    for (const p of this.activePlayers()) players[p.id] = { lvl: 0, artist: false, title: false, found: false, passed: false, at: null, tries: 0, pts: 0 };
    this.sr = {
      id: Math.random().toString(36).slice(2, 9),
      key,
      // passage de l'extrait (~30 s) : on évite le tout début, souvent un fondu
      offset: 2 + Math.floor(Math.random() * 8),
      status: 'listen',
      starts: now + SEC_COUNTDOWN_MS,
      ends: now + SEC_COUNTDOWN_MS + SEC_ROUND_MS,
      players,
      firstId: null,
    };
    this.emit(this);
    this.timer = setTimeout(() => this.revealRound(), SEC_COUNTDOWN_MS + SEC_ROUND_MS);
  }

  playerOf(pid) {
    const r = this.sr;
    if (!r || r.status !== 'listen' || this.phase !== 'playing') throw new Error('Trop tard');
    const me = r.players[pid];
    if (!me) throw new Error('Tu ne joues pas cette manche');
    return me;
  }

  extend(pid) {
    const me = this.playerOf(pid);
    if (me.found || me.passed) return me.lvl;
    me.lvl = Math.min(SEC_LEVELS.length - 1, me.lvl + 1);
    this.emit(this);
    return me.lvl;
  }

  // Artiste seul : 1 point. Titre seul : 1 point. Les deux : 3 points. Le tout multiplié selon le palier d'écoute.
  guessSecond(pid, text) {
    const me = this.playerOf(pid);
    if (me.found || me.passed) return { artist: false, title: false, done: true, gained: 0 };
    const t = String(text || '').slice(0, 100);
    if (!t.trim()) return { artist: false, title: false, gained: 0 };
    me.tries++;
    const song = this.pool.get(this.sr.key);
    const res = matchParts(t, song);
    const newArtist = res.artist && !me.artist;
    const newTitle = res.title && !me.title;
    const mult = SEC_MULT[me.lvl];
    let gained = 0;
    if (newArtist) { me.artist = true; gained += mult; }
    if (newTitle) { me.title = true; gained += mult; }
    let first = false;
    if (me.artist && me.title && !me.found) {
      me.found = true;
      me.at = Date.now() - this.sr.starts;
      gained += mult;
      if (!this.sr.firstId && Object.keys(this.sr.players).length > 1) { this.sr.firstId = pid; gained += SEC_FIRST_BONUS; first = true; }
    }
    if (gained) {
      me.pts += gained;
      const p = this.players.get(pid);
      if (p) p.score += gained;
      this.checkRoundDone();
    }
    this.emit(this);
    return { artist: newArtist, title: newTitle, done: me.found, gained, pts: me.pts, first,
      already: !newArtist && !newTitle && (res.artist || res.title), close: !newArtist && !newTitle && res.close };
  }

  pass(pid) {
    const me = this.playerOf(pid);
    if (me.found) return;
    me.passed = true;
    this.checkRoundDone();
    this.emit(this);
  }

  checkRoundDone() {
    const r = this.sr;
    if (!r || r.status !== 'listen') return;
    const waiting = Object.entries(r.players).filter(([id, x]) => this.players.get(id)?.connected && !x.found && !x.passed);
    if (!waiting.length) {
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.revealRound(), 400 * F);
    }
  }

  revealRound() {
    clearTimeout(this.timer);
    const r = this.sr;
    if (!r || r.status !== 'listen') return;
    r.status = 'reveal';
    r.revealEnds = Date.now() + SEC_REVEAL_MS;
    this.sHistory.push({ key: r.key, players: JSON.parse(JSON.stringify(r.players)), firstId: r.firstId });
    // les 10 premiers sons sont joués : les scores entrent au classement du pack
    if (this.sHistory.length === board.SONGS) {
      const b = board.boardOf(this);
      if (b) for (const p of this.players.values()) board.submit(b, p, this.boardScore(p.id));
    }
    this.emit(this);
    this.timer = setTimeout(() => { this.sIndex++; this.nextRound(); }, SEC_REVEAL_MS);
  }

  finishSecond() {
    clearTimeout(this.timer);
    this.sr = null;
    this.phase = 'end';
    this.emit(this);
  }

  setConnected(id, connected) {
    super.setConnected(id, connected);
    this.onPlayersChanged();
  }

  onPlayersChanged() {
    if (this.phase === 'playing' && this.sr && this.sr.status === 'listen') this.checkRoundDone();
  }

  scoreList() {
    return [...this.players.values()].map((p) => ({ id: p.id, name: p.name, color: p.color, score: p.score })).sort((a, b) => b.score - a.score);
  }

  // score pour le classement : les 10 premiers sons, sans le bonus « premier à trouver » (il n'existe pas en solo)
  boardScore(pid) {
    const rounds = this.sHistory.slice(0, board.SONGS);
    if (this.sr && this.sr.status === 'listen' && this.sHistory.length < board.SONGS) rounds.push(this.sr);
    return rounds.reduce((n, x) => { const y = x.players[pid]; return n + (y ? y.pts - (x.firstId === pid ? SEC_FIRST_BONUS : 0) : 0); }, 0);
  }

  stateFor(pid) {
    const st = super.stateFor(pid);
    const bd = board.boardOf(this), bp = this.players.get(pid);
    if (bd && bp) {
      const live = this.phase === 'playing';
      st.board = board.view(bd, bp, live ? this.boardScore(pid) : undefined);
      if (this.phase === 'end') { st.board.game = this.boardScore(pid); st.board.before = (this.bBefore || {})[pid] || 0; }
    }
    st.secCount = this.settings.count;
    const r = this.sr;
    if (this.phase === 'playing' && r) {
      const now = Date.now();
      const next = this.sKeys[this.sIndex + 1];
      st.sec = {
        id: r.id,
        index: this.sIndex,
        total: this.sKeys.length,
        status: r.status,
        audio: this.aliasOf(r.key),
        nextAudio: next ? this.aliasOf(next) : null,
        offset: r.offset,
        startsInMs: Math.max(0, r.starts - now),
        endsMs: Math.max(0, r.ends - now),
        totalMs: SEC_ROUND_MS,
        levels: SEC_LEVELS,
        mults: SEC_MULT,
        me: r.players[pid] || null,
        // ce que J'AI déjà trouvé, et seulement ça
        got: { artist: r.players[pid]?.artist ? this.pool.get(r.key).artist : null, title: r.players[pid]?.title ? this.pool.get(r.key).title : null },
        players: Object.entries(r.players).map(([id, x]) => ({ id, found: x.found, artist: x.artist, title: x.title, passed: x.passed, lvl: x.lvl, pts: x.pts, first: r.firstId === id })),
      };
      if (r.status === 'reveal') {
        st.sec.song = this.song(r.key);
        st.sec.revealMs = Math.max(0, r.revealEnds - now);
      }
      st.scores = this.scoreList();
    }
    if (this.phase === 'end') {
      st.scores = this.scoreList();
      st.secEnd = {
        levels: SEC_LEVELS,
        songs: this.sHistory.map((x) => ({
          ...this.song(x.key),
          results: Object.entries(x.players).map(([id, y]) => ({ id, found: y.found, artist: y.artist, title: y.title, lvl: y.lvl, pts: y.pts, first: x.firstId === id })),
        })),
      };
    }
    return st;
  }
}

module.exports = { WhoRoom, BlindRoom, SecondRoom, checkGuess, normTitle, matchParts };
