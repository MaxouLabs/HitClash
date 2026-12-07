'use strict';
// Les autres jeux de HitVersus. Ils réutilisent le salon du tournoi (joueurs, playlists, extraits audio)
// et ne remplacent que la partie « jeu ».
const { Room, audioRegistry, shuffle, sleep, trackKey, F } = require('./game');

const LISTEN_MS = 25000 * F; // « C'est le son de qui ? » : temps pour répondre
const WHO_RESULT_MS = 5500 * F;
const PLACE_MS = 30000 * F; // classement à l'aveugle : temps pour placer un son
const PLACE_PAUSE_MS = 1400 * F; // petit temps pour voir où le son a atterri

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
    const voters = this.activePlayers().filter((p) => !owners.includes(p.id)).map((p) => p.id);
    if (!voters.length) { this.qIndex++; return this.nextQuestion(); }
    this.q = { id: Math.random().toString(36).slice(2, 9), key, owners, voters, guesses: {}, times: {}, status: 'listen', started: Date.now(), ends: Date.now() + LISTEN_MS };
    this.emit(this);
    this.timer = setTimeout(() => this.resolveWho(), LISTEN_MS);
  }

  guess(pid, target) {
    const q = this.q;
    if (!q || q.status !== 'listen') throw new Error('Trop tard');
    if (!q.voters.includes(pid)) throw new Error("C'est ton son : laisse les autres chercher");
    const valid = target === 'intrus' || (this.players.has(target) && target !== pid);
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
      else fooled++;
    }
    // le propriétaire gagne 1 point par joueur qui ne l'a pas reconnu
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
        mine: q.owners.includes(pid),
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

module.exports = { WhoRoom, BlindRoom };
