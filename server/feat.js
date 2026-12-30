'use strict';
// =====================================================================
// Battle de Feat
// Un artiste de départ. Chacun son tour, il faut citer un artiste qui a fait un feat avec le précédent.
// Chaque réponse est prouvée par un vrai morceau. Celui qui sèche est éliminé, le dernier debout gagne.
// =====================================================================
const { Room, audioRegistry, shuffle, F } = require('./game');
const board = require('./board');

const HIT_MS = 2300 * F; // la preuve s'affiche avant de passer la balle
const OUT_MS = 4200 * F; // élimination (on montre aussi des réponses possibles)
const ROUND_MS = 5200 * F; // fin de manche
const TRY_GRACE = 7000; // une réponse envoyée avant la fin du temps a le droit d'être vérifiée
const TIMES = [15, 20, 30, 45];
const WINS = [1, 2, 3];
const STYLES = ['fr', 'us', 'pop'];

const str = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
const okUrl = (u) => (typeof u === 'string' && (/^https:\/\/[a-z0-9.-]+\.(dzcdn\.net|deezer\.com)\//i.test(u) || (process.env.DEMO === '1' && /^\/api\/demo-/.test(u))) ? u.slice(0, 600) : null);
const norm = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, ' et ').replace(/[^a-z0-9]+/g, ' ').trim();
const cleanArtist = (a) => {
  if (!a || !/^[a-z0-9]{1,20}$/i.test(String(a.id)) || !str(a.name, 80)) return null;
  return { id: String(a.id), name: str(a.name, 80), picture: okUrl(a.picture) };
};

// Double vérification par le serveur quand Deezer lui répond. true / false, ou null si on ne peut pas savoir.
async function serverCheck(did, a, b) {
  if (process.env.DEMO === '1') return null;
  try {
    const r = await fetch('https://api.deezer.com/track/' + did, { signal: AbortSignal.timeout(1500) });
    const t = await r.json();
    if (!t || t.error || !Array.isArray(t.contributors) || !t.contributors.length) return null;
    const on = (x) => t.contributors.some((c) => String(c.id) === x.id || norm(c.name) === norm(x.name)) || (' ' + norm(t.title) + ' ').includes(' ' + norm(x.name) + ' ');
    return on(a) && on(b);
  } catch {
    return null;
  }
}

// Titre sans la liste des invités : « Bande organisée (feat. SCH, Naps…) » donnerait les réponses suivantes.
function bareTitle(t) {
  const s = t
    .replace(/\s*[([][^)\]]*\b(?:feat|ft|featuring|avec|with|w\/)(?:\.|\b)[^)\]]*[)\]]/gi, '')
    .replace(/\s+[-–]?\s*(?:feat|ft|featuring)\b\.?\s.*$/i, '')
    .trim();
  return s || t.split(/[([]/)[0].trim() || 'Leur morceau ensemble';
}

class FeatRoom extends Room {
  constructor(code, opts, emit) {
    super(code, opts, emit);
    this.mode = 'feat';
    this.settings = { time: 30, wins: 1, style: 'fr' };
  }

  get maxPlayers() { return 10; }

  reset() {
    super.reset();
    clearTimeout(this.ftimer);
    this.f = null; // manche en cours
    this.fRound = 0;
    this.fWins = {};
    this.fRounds = [];
    this.starters = [];
    this.starterIdx = 0;
  }

  set(o) {
    if (TIMES.includes(o.time)) this.settings.time = o.time;
    if (WINS.includes(o.wins)) this.settings.wins = o.wins;
    if (STYLES.includes(o.style)) this.settings.style = o.style;
  }

  // les artistes de départ sont trouvés sur Deezer par le navigateur du maître du jeu
  async start(byId, { starters } = {}) {
    if (byId !== this.hostId) throw new Error('Seul le maître du jeu peut lancer la partie');
    if (this.phase !== 'lobby') return;
    const list = (Array.isArray(starters) ? starters : []).slice(0, 40).map(cleanArtist).filter(Boolean);
    if (list.length < 3) throw new Error('Impossible de charger les artistes de départ, réessaie dans un instant');
    this.reset();
    this.starters = shuffle(list);
    for (const p of this.players.values()) p.score = 0;
    this.phase = 'playing';
    this.bBefore = {};
    this.newRound();
    const bd = board.boardOf(this);
    if (bd) { for (const p of this.players.values()) this.bBefore[p.id] = board.best(bd, p); this.emit(this); }
  }

  alone() { return this.f ? this.f.order.length === 1 : this.activePlayers().length === 1; }

  // artiste de départ : jamais un artiste déjà cité dans la manche
  pickStarter(used) {
    for (let i = 0; i < this.starters.length; i++) {
      const a = this.starters[this.starterIdx++ % this.starters.length];
      if (!used || !used.has(norm(a.name))) return a;
    }
    return this.starters[0];
  }

  newRound() {
    clearTimeout(this.ftimer);
    const players = this.activePlayers();
    if (!players.length || (this.fRounds.length && players.length < 2)) return this.finish();
    const order = shuffle(players.map((p) => p.id));
    this.fRound++;
    this.f = { id: '', order, alive: new Set(order), outs: [], used: new Set(), chain: [], turn: order[order.length - 1], cur: null, status: 'turn', trying: null, last: null };
    this.newStart();
    this.nextTurn();
  }

  newStart() {
    const f = this.f;
    f.cur = this.pickStarter(f.used);
    f.used.add(norm(f.cur.name));
    f.chain.push({ artist: f.cur, start: true });
    f.last = null;
  }

  nextTurn() {
    clearTimeout(this.ftimer);
    const f = this.f;
    // joueur suivant encore en jeu, dans l'ordre de la table
    let i = f.order.indexOf(f.turn);
    let guard = 0;
    do { i = (i + 1) % f.order.length; } while (!f.alive.has(f.order[i]) && guard++ < f.order.length);
    f.turn = f.order[i];
    f.id = Math.random().toString(36).slice(2, 9);
    f.status = 'turn';
    f.trying = null;
    f.busy = false;
    f.total = this.settings.time * 1000 * F;
    f.ends = Date.now() + f.total;
    this.emit(this);
    this.ftimer = setTimeout(() => this.timeUp(f.id), f.total);
  }

  timeUp(id) {
    const f = this.f;
    if (!f || f.id !== id || f.status !== 'turn') return;
    // une réponse est en cours de vérification : on attend son résultat
    if (f.busy || (f.trying && Date.now() - f.trying.at < TRY_GRACE)) { this.ftimer = setTimeout(() => this.timeUp(id), 150); return; }
    this.eliminate(f.turn, 'temps');
  }

  mine(pid, id) {
    const f = this.f;
    if (this.phase !== 'playing' || !f || f.status !== 'turn' || (id && f.id !== id)) throw new Error('Trop tard');
    if (f.turn !== pid) throw new Error("Ce n'est pas ton tour");
    return f;
  }

  // le joueur vient de proposer un artiste : son navigateur cherche la preuve
  tryArtist(pid, id, artist) {
    const f = this.mine(pid, id);
    if (Date.now() > f.ends) throw new Error('Trop tard');
    const a = cleanArtist(artist);
    if (!a) throw new Error('Artiste invalide');
    if (f.used.has(norm(a.name))) throw new Error(`${a.name} a déjà été cité`);
    f.trying = { ...a, at: Date.now() };
    this.emit(this);
  }

  missArtist(pid, id) {
    const f = this.mine(pid, id);
    if (!f.trying) return;
    f.miss = { name: f.trying.name, n: ((f.miss && f.miss.n) || 0) + 1, cur: f.cur.name };
    f.trying = null;
    this.emit(this);
  }

  async playArtist(pid, id, artist, proof) {
    const f = this.mine(pid, id);
    const a = cleanArtist(artist);
    if (!a || f.busy) throw new Error('Artiste invalide');
    if (f.used.has(norm(a.name))) throw new Error(`${a.name} a déjà été cité`);
    if (Date.now() > f.ends && !(f.trying && f.trying.id === a.id)) throw new Error('Trop tard');
    const demo = process.env.DEMO === '1';
    const did = String((proof || {}).did || '');
    const title = str((proof || {}).title, 200), by = str((proof || {}).artist, 240);
    if (!(demo ? /^[a-z0-9]{1,20}$/i : /^\d{1,20}$/).test(did) || !title) throw new Error('Preuve invalide');
    // les deux artistes doivent figurer sur le morceau
    const names = ' ' + norm(by) + ' ' + norm(title) + ' ';
    if (!names.includes(' ' + norm(a.name) + ' ') || !names.includes(' ' + norm(f.cur.name) + ' ')) throw new Error('Preuve invalide');
    f.busy = true;
    const ok = await serverCheck(did, a, f.cur);
    f.busy = false;
    if (this.f !== f || f.id !== id || f.status !== 'turn') throw new Error('Trop tard');
    if (ok === false) { this.missArtist(pid, id); throw new Error('Pas de feat trouvé'); }

    clearTimeout(this.ftimer);
    const key = 'dz-' + did;
    const preview = okUrl(proof.preview);
    if (preview) audioRegistry.set(key, { preview, did, source: demo ? 'demo' : 'deezer' });
    const link = { artist: a, by: pid, from: f.cur, proof: { key: preview ? key : null, title: bareTitle(title), artist: `${f.cur.name} et ${a.name}`, cover: okUrl(proof.cover) } };
    f.chain.push(link);
    f.used.add(norm(a.name));
    f.cur = a;
    f.last = link;
    f.trying = null;
    f.miss = null;
    f.status = 'hit';
    const p = this.players.get(pid);
    if (p) p.score++;
    // seul à la table : chaque feat compte pour le classement, même si on quitte juste après
    const bd = board.boardOf(this);
    if (bd && p) board.submit(bd, p, f.chain.filter((x) => !x.start).length);
    this.emit(this);
    this.ftimer = setTimeout(() => this.nextTurn(), HIT_MS);
  }

  giveUp(pid, id) {
    this.mine(pid, id);
    this.eliminate(pid, 'passe');
  }

  eliminate(pid, why) {
    clearTimeout(this.ftimer);
    const f = this.f;
    f.alive.delete(pid);
    f.outs.push(pid);
    f.status = 'out';
    f.trying = null;
    f.miss = null;
    f.out = { pid, why, cur: f.cur };
    this.emit(this);
    this.ftimer = setTimeout(() => this.afterOut(), OUT_MS);
  }

  afterOut() {
    const f = this.f;
    if (!f) return;
    const left = [...f.alive];
    if (left.length > 1 || (left.length === 1 && f.order.length === 1)) {
      this.newStart(); // nouvel artiste après une élimination : personne ne récupère un cul-de-sac
      return this.nextTurn();
    }
    const winner = f.order.length > 1 ? left[0] || null : null;
    if (winner) this.fWins[winner] = (this.fWins[winner] || 0) + 1;
    this.fRounds.push({ winner, chain: f.chain });
    // victoire, ou plus personne en face
    if (!winner || this.fWins[winner] >= this.settings.wins || this.activePlayers().length < 2) return this.finish();
    f.status = 'round';
    f.winner = winner;
    this.emit(this);
    this.ftimer = setTimeout(() => this.newRound(), ROUND_MS);
  }

  finish() {
    clearTimeout(this.ftimer);
    this.phase = 'end';
    this.emit(this);
  }

  backToLobby(pid) {
    clearTimeout(this.ftimer);
    return super.backToLobby(pid);
  }

  // un joueur a quitté la table
  onPlayersChanged() {
    const f = this.f;
    if (this.phase !== 'playing' || !f) return;
    let changed = false;
    for (const id of [...f.alive]) if (!this.players.has(id)) { f.alive.delete(id); f.outs.push(id); changed = true; }
    if (!changed || f.status === 'round') return;
    if (f.alive.size <= 1 && f.order.length > 1) {
      if (f.status !== 'out') { clearTimeout(this.ftimer); this.afterOut(); }
    } else if (!f.alive.size) this.finish();
    else if (f.status === 'turn' && !f.alive.has(f.turn)) this.nextTurn();
  }

  scoreList() {
    return [...this.players.values()].map((p) => ({ id: p.id, name: p.name, color: p.color, score: p.score, wins: this.fWins[p.id] || 0 }))
      .sort((a, b) => b.wins - a.wins || b.score - a.score);
  }

  stateFor(pid) {
    const st = super.stateFor(pid);
    st.featSet = { ...this.settings };
    const f = this.f;
    const bd = board.boardOf(this), bp = this.players.get(pid);
    if (bd && bp) {
      const n = f ? f.chain.filter((x) => !x.start).length : 0;
      st.board = board.view(bd, bp, this.phase === 'playing' ? n : undefined);
      if (this.phase === 'end') { st.board.game = n; st.board.before = (this.bBefore || {})[pid] || 0; }
    }
    if (this.phase === 'playing' && f) {
      st.feat = {
        id: f.id, round: this.fRound, wins: this.fWins, target: this.settings.wins,
        status: f.status, order: f.order, alive: [...f.alive], turn: f.turn, cur: f.cur,
        trying: f.trying ? { name: f.trying.name, picture: f.trying.picture } : null,
        miss: f.miss || null, last: f.last, out: f.status === 'out' ? f.out : null, winner: f.winner || null,
        chain: f.chain.slice(-40), length: f.chain.filter((x) => !x.start).length,
        used: [...f.used],
        endsMs: Math.max(0, f.ends - Date.now()), totalMs: f.total,
      };
      st.scores = this.scoreList();
    }
    if (this.phase === 'end') {
      st.scores = this.scoreList();
      const best = [...this.fRounds].sort((a, b) => b.chain.length - a.chain.length)[0];
      st.featEnd = { rounds: this.fRounds.length, chain: best ? best.chain : [], length: best ? best.chain.filter((x) => !x.start).length : 0, winner: this.fRounds.length ? this.fRounds[this.fRounds.length - 1].winner : null };
    }
    return st;
  }
}

module.exports = { FeatRoom, bareTitle };
