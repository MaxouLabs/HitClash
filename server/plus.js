'use strict';
// =====================================================================
// Plus ou moins
// Deux artistes (ou deux sons) : le deuxième est-il plus ou moins écouté que le premier ?
// Le deuxième devient le premier, et ainsi de suite. Seul, la première erreur arrête tout. À plusieurs, 3 vies.
// =====================================================================
const crypto = require('crypto');
const { Room, shuffle, F } = require('./game');
const board = require('./board');
const { ARTISTS } = require('./artists');

const TURN_MS = 12000 * F;
const SHOW_MS = 3400 * F; // le chiffre défile, puis on voit qui a eu bon
const LIVES = 3;
const MAX_ROUNDS = 60;
const WHO = ['tout', 'fr', 'us', 'pop'];

class PlusRoom extends Room {
  constructor(code, opts, emit) {
    super(code, opts, emit);
    this.mode = 'plus';
    this.settings = { who: 'tout' };
  }

  get maxPlayers() { return 10; }

  set(o) { if (WHO.includes(o.who)) this.settings.who = o.who; }

  reset() {
    super.reset();
    this.u = null;
    this.uPool = [];
    this.uUsed = new Set();
    this.uLives = {};
    this.uLog = [];
    this.uWinner = null;
  }

  items() {
    if (!this.preset) return ARTISTS.filter((a) => this.settings.who === 'tout' || a.style === this.settings.who).map((a) => ({ id: a.id, name: a.name, sub: '', picture: a.picture, value: a.fans }));
    const host = this.players.get(this.hostId);
    return (host ? host.tracks : []).filter((t) => t.rank > 0).map((t) => ({ id: t.did, name: t.title, sub: t.artist, picture: t.cover, value: t.rank, audio: 'dz-' + t.did }));
  }

  async start(byId) {
    if (byId !== this.hostId) throw new Error('Seul le maître du jeu peut lancer la partie');
    if (this.phase !== 'lobby') return;
    const pool = shuffle(this.items());
    if (pool.length < 10) throw new Error('Pas assez de sons dans ce pack pour ce jeu');
    this.reset();
    this.uPool = pool;
    this.uOrder = this.activePlayers().map((p) => p.id);
    const solo = this.uOrder.length === 1;
    for (const p of this.players.values()) p.score = 0;
    for (const id of this.uOrder) this.uLives[id] = solo ? 1 : LIVES;
    this.uSolo = solo;
    const bd = board.boardOf(this);
    this.bBefore = {};
    if (bd) for (const p of this.players.values()) this.bBefore[p.id] = board.best(bd, p);
    this.phase = 'playing';
    this.uRound = 0;
    this.uUsed.add(pool[0].id);
    this.turn(pool[0]);
  }

  alive() { return this.uOrder.filter((id) => this.uLives[id] > 0 && this.players.has(id)); }

  // l'écart demandé rétrécit : facile au début, serré ensuite. Jamais assez serré pour se jouer à rien.
  rival(left) {
    const n = this.uRound;
    const need = this.preset ? (n < 4 ? 200000 : n < 9 ? 110000 : 45000) : n < 4 ? 2 : n < 9 ? 1.45 : 1.15;
    const gap = (x) => (this.preset ? Math.abs(x.value - left.value) : Math.max(x.value, left.value) / Math.min(x.value, left.value));
    let free = this.uPool.filter((x) => !this.uUsed.has(x.id));
    if (free.length < 4) { this.uUsed = new Set([left.id]); free = this.uPool.filter((x) => x.id !== left.id); }
    const ok = free.filter((x) => gap(x) >= need && !(x.name === left.name && x.sub === left.sub));
    if (!ok.length) return [...free].sort((a, b) => gap(b) - gap(a))[0];
    // autant de « plus » que de « moins » quand c'est possible
    const up = ok.filter((x) => x.value > left.value), down = ok.filter((x) => x.value < left.value);
    const side = !up.length ? down : !down.length ? up : Math.random() < 0.5 ? up : down;
    // plus tard dans la partie, on prend parmi les plus proches
    const l = n < 4 ? side : [...side].sort((a, b) => gap(a) - gap(b)).slice(0, Math.max(6, Math.ceil(side.length / 2)));
    return l[Math.floor(Math.random() * l.length)];
  }

  turn(left) {
    clearTimeout(this.timer);
    const right = this.rival(left);
    this.uUsed.add(right.id);
    this.uRound++;
    this.u = { id: crypto.randomBytes(5).toString('hex'), status: 'turn', left, right, picks: {}, ends: Date.now() + TURN_MS, total: TURN_MS, in: this.alive() };
    this.emit(this);
    this.timer = setTimeout(() => this.show(), TURN_MS);
  }

  answer(pid, id, up) {
    const u = this.u;
    if (this.phase !== 'playing' || !u || u.id !== id || u.status !== 'turn') throw new Error('Trop tard');
    if (!u.in.includes(pid)) throw new Error('Tu es éliminé');
    if (u.picks[pid] != null) return;
    u.picks[pid] = !!up;
    this.check();
    this.emit(this);
  }

  check() {
    const u = this.u;
    if (!u || u.status !== 'turn' || u.closing) return;
    const wait = u.in.filter((id) => this.players.get(id)?.connected && u.picks[id] == null);
    if (wait.length || !Object.keys(u.picks).length) return;
    u.closing = true;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.show(), (this.uSolo ? 60 : 350) * F);
  }

  show() {
    clearTimeout(this.timer);
    const u = this.u;
    if (!u || u.status !== 'turn') return;
    u.status = 'show';
    u.up = u.right.value > u.left.value;
    u.ok = u.in.filter((id) => u.picks[id] === u.up);
    for (const id of u.ok) { const p = this.players.get(id); if (p) p.score++; }
    const bad = u.in.filter((id) => !u.ok.includes(id));
    // tout le monde se trompe et ce serait la fin pour tous : on ne finit pas sur un match nul
    u.saved = !this.uSolo && !u.ok.length && bad.every((id) => this.uLives[id] <= 1);
    if (!u.saved) for (const id of bad) this.uLives[id]--;
    u.out = u.saved ? [] : bad.filter((id) => this.uLives[id] <= 0);
    this.uLog.push({ left: u.left, right: u.right, up: u.up, ok: u.ok });
    u.ends = Date.now() + SHOW_MS;
    this.emit(this);
    this.timer = setTimeout(() => {
      const n = this.alive().length;
      if (!n || (!this.uSolo && n < 2) || this.uRound >= MAX_ROUNDS) return this.finish();
      this.turn(u.right);
    }, SHOW_MS);
  }

  finish() {
    clearTimeout(this.timer);
    const left = this.alive();
    this.uWinner = left.length === 1 ? left[0] : null;
    const b = board.boardOf(this);
    if (b) for (const p of this.players.values()) board.submit(b, p, p.score);
    this.u = null;
    this.phase = 'end';
    this.emit(this);
  }

  setConnected(id, connected) { super.setConnected(id, connected); this.onPlayersChanged(); }
  onPlayersChanged() {
    if (this.phase !== 'playing' || !this.u || this.u.status !== 'turn') return;
    this.u.in = this.u.in.filter((id) => this.players.has(id));
    if (!this.u.in.length || (!this.uSolo && this.alive().length < 2)) return this.finish();
    this.check();
  }

  scoreList() {
    return [...this.players.values()].map((p) => ({ id: p.id, name: p.name, color: p.color, score: p.score, lives: Math.max(0, this.uLives[p.id] || 0) }))
      .sort((a, b) => (b.id === this.uWinner) - (a.id === this.uWinner) || b.score - a.score);
  }

  stateFor(pid) {
    const st = super.stateFor(pid);
    st.plusSet = { ...this.settings, usable: this.phase === 'lobby' && this.preset ? this.items().length : undefined };
    const bd = board.boardOf(this), bp = this.players.get(pid);
    if (bd && bp) {
      st.board = board.view(bd, bp, this.phase === 'playing' ? bp.score : undefined);
      if (this.phase === 'end') { st.board.game = bp.score; st.board.before = (this.bBefore || {})[pid] || 0; }
    }
    const u = this.u, card = (x, v) => ({ id: x.id, name: x.name, sub: x.sub, picture: x.picture, audio: x.audio || null, value: v ? x.value : null });
    if (this.phase === 'playing' && u) {
      const show = u.status === 'show';
      st.plus = {
        id: u.id, n: this.uRound, status: u.status, kind: this.preset ? 'sons' : 'artistes',
        left: card(u.left, true), right: card(u.right, show),
        endsMs: Math.max(0, u.ends - Date.now()), totalMs: u.total, max: this.uSolo ? 1 : LIVES,
        me: { pick: u.picks[pid] == null ? null : u.picks[pid], lives: this.uLives[pid] || 0, playing: u.in.includes(pid) },
        players: this.uOrder.filter((id) => this.players.has(id)).map((id) => ({ id, lives: Math.max(0, this.uLives[id]), in: u.in.includes(id), done: u.picks[id] != null, pick: show ? u.picks[id] ?? null : null, ok: show ? u.ok.includes(id) : null })),
      };
      if (show) Object.assign(st.plus, { up: u.up, ok: u.ok.includes(pid), out: u.out, saved: u.saved });
      st.scores = this.scoreList();
    }
    if (this.phase === 'end') {
      st.scores = this.scoreList();
      const last = this.uLog[this.uLog.length - 1];
      st.plusEnd = {
        kind: this.preset ? 'sons' : 'artistes', winner: this.uWinner, rounds: this.uLog.length,
        last: last ? { left: card(last.left, true), right: card(last.right, true), up: last.up } : null,
        log: this.uLog.slice(-60).map((x) => ({ left: card(x.left, true), right: card(x.right, true), up: x.up, ok: x.ok })),
      };
    }
    return st;
  }
}

module.exports = { PlusRoom };
