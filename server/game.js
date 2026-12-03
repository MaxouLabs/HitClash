// Logique d'un salon et du tournoi de playlists
'use strict';

const { spotifyCover, deezerSearch } = require('./importers');

const MAX_PLAYERS = 4;
const SIZES = { courte: 64, moyenne: 128, longue: 256 };
const GROUP = 8; // sons par poule
const KEEP = 4; // sons gardés par poule
const BRACKET = 16; // taille du tableau final
const COLORS = ['#ff4d8d', '#3ddc97', '#ffb020', '#5b8cff'];

const F = process.env.FAST === '1' ? 0.02 : 1; // accéléré pour les tests automatiques
const RESULT_MS_GROUP = 3500 * F; // affichage du résultat d'une poule
const RESULT_MS_SOLO = 2200 * F;
const RESULT_MS_DUEL = 4000 * F;
const REVEAL_MS = 5000 * F; // chaque son joue 5 s pendant le défilement (synchronisé pour tous)

// Registre audio global : clé du son -> infos pour retrouver l'extrait
const audioRegistry = new Map();

function shuffle(a) {
  const arr = [...a];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function trackKey(t) {
  if (t.source === 'spotify') return 'sp-' + t.sid;
  return (t.source === 'demo' ? 'demo-' : 'dz-') + t.did;
}

function roundName(n, stage) {
  if (stage === 'group') return `Poules · ${n} sons`;
  return { 16: 'Huitièmes de finale', 8: 'Quarts de finale', 4: 'Demi-finales', 2: 'Finale' }[n] || `Tour à ${n}`;
}

class Room {
  constructor(code, { solo = false } = {}, emit) {
    this.code = code;
    this.solo = solo;
    this.emit = emit; // emit(room) -> diffuse l'état
    this.players = new Map();
    this.hostId = null;
    this.settings = { size: 'courte' };
    this.phase = 'lobby'; // lobby | preparing | playing | end
    this.mode = 'tournoi'; // prévu : 'son-de-qui', 'classement-aveugle'
    this.reset();
    this.lastActivity = Date.now();
  }

  reset() {
    clearTimeout(this.timer);
    this.pool = new Map(); // key -> son
    this.prep = null;
    this.stage = null; // group | duel
    this.roundKeys = [];
    this.roundIndex = 0;
    this.matches = [];
    this.matchIndex = 0;
    this.match = null;
    this.nextKeys = [];
    this.bracket = []; // [{name, duels:[{a,b,winner}]}]
    this.champion = null;
    this.rounds = [];
    this.notice = null;
    for (const p of this.players.values()) {
      p.joker = true;
      p.score = 0;
    }
  }

  touch() {
    this.lastActivity = Date.now();
  }

  // ---------- Joueurs ----------
  addPlayer(id, name) {
    if (this.players.has(id)) return this.players.get(id);
    if (this.phase !== 'lobby') throw new Error('La partie a déjà commencé');
    if (this.solo && this.players.size >= 1) throw new Error('Ce salon est en mode solo');
    if (this.players.size >= MAX_PLAYERS) throw new Error('Salon complet (4 joueurs max)');
    const used = new Set([...this.players.values()].map((p) => p.color));
    const p = {
      id,
      name: String(name || 'Joueur').trim().slice(0, 16) || 'Joueur',
      color: COLORS.find((c) => !used.has(c)) || COLORS[0],
      connected: true,
      links: [],
      tracks: [],
      joker: true,
      score: 0,
    };
    this.players.set(id, p);
    if (!this.hostId) this.hostId = id;
    return p;
  }

  removePlayer(id) {
    this.players.delete(id);
    if (this.hostId === id) this.hostId = [...this.players.keys()][0] || null;
  }

  setConnected(id, connected) {
    const p = this.players.get(id);
    if (!p) return;
    p.connected = connected;
    if (!connected && this.phase === 'lobby') this.removePlayer(id);
    if (this.hostId === id && !connected) {
      const other = [...this.players.values()].find((x) => x.connected);
      if (other) this.hostId = other.id;
    }
    if (connected && this.hostId && !this.players.get(this.hostId)?.connected) this.hostId = id;
    if (this.match && this.match.status === 'voting') this.checkAllVoted();
  }

  activePlayers() {
    return [...this.players.values()].filter((p) => p.connected);
  }

  addLink(pid, imported) {
    const p = this.players.get(pid);
    if (!p) return;
    if (p.links.some((l) => l.source === imported.source && l.id === imported.id && (l.type || 'playlist') === (imported.type || 'playlist')))
      throw new Error(imported.type === 'artist' ? 'Cet artiste est déjà ajouté' : 'Cette playlist est déjà ajoutée');
    p.links.push({
      source: imported.source,
      type: imported.type || 'playlist',
      id: imported.id,
      name: imported.name,
      count: imported.tracks.length,
      partial: imported.partial,
      tracks: imported.tracks,
    });
    this.rebuildTracks(p);
  }

  removeLink(pid, idx) {
    const p = this.players.get(pid);
    if (!p || !p.links[idx] || this.phase !== 'lobby') return;
    p.links.splice(idx, 1);
    this.rebuildTracks(p);
  }

  // Nombre de sons DIFFÉRENTS disponibles (doublons entre joueurs comptés une seule fois)
  availableCount() {
    const seen = new Set();
    for (const p of this.players.values()) {
      if (!p.connected && this.phase === 'lobby') continue;
      for (const t of p.tracks) seen.add(t.dkey);
    }
    return seen.size;
  }

  // Une durée n'est proposée que s'il y a assez de sons ; sinon on prend la plus longue possible
  sizeAllowed(size) {
    return this.availableCount() >= (SIZES[size] || Infinity);
  }
  fixSize() {
    if (this.sizeAllowed(this.settings.size)) return;
    const ok = ['longue', 'moyenne', 'courte'].find((k) => this.sizeAllowed(k));
    this.settings.size = ok || 'courte';
  }

  rebuildTracks(p) {
    const seen = new Set();
    p.tracks = [];
    for (const l of p.links) for (const t of l.tracks) {
      if (seen.has(t.dkey)) continue;
      seen.add(t.dkey);
      p.tracks.push(t);
    }
  }

  // ---------- Préparation de la partie ----------
  async start(byId) {
    if (byId !== this.hostId) throw new Error("Seul le maître du jeu peut lancer la partie");
    if (this.phase !== 'lobby') return;
    const players = this.activePlayers();
    if (this.preset) {
      // tournoi tout prêt : les sons viennent du maître du jeu, on peut jouer seul ou à plusieurs
      if (!this.players.get(this.hostId)?.tracks.length) throw new Error('Le tournoi n\u2019est pas encore chargé');
    } else {
      if (!this.solo && players.length < 2) throw new Error('Il faut au moins 2 joueurs (ou lance une partie solo)');
      const withSongs = players.filter((p) => p.tracks.length);
      if (withSongs.length < players.length)
        throw new Error('Chaque joueur doit ajouter au moins une playlist');
    }

    this.fixSize();
    this.reset();
    this.phase = 'preparing';
    this.prep = { done: 0, target: 0, message: 'Mélange des playlists…' };
    this.emit(this);

    try {
      await this.buildPool(players);
    } catch (e) {
      this.phase = 'lobby';
      this.notice = { type: 'error', text: e.message };
      this.emit(this);
      return;
    }
    this.phase = 'playing';
    this.startRound(shuffle([...this.pool.keys()]));
  }

  async buildPool(players) {
    const target = SIZES[this.settings.size] || 64;
    // Ordre « tour de table » : chaque joueur fournit une part égale
    const queues = players.filter((p) => p.tracks.length).map((p) => shuffle(p.tracks));
    const order = [];
    const seen = new Set();
    let progress = true;
    while (progress) {
      progress = false;
      for (const q of queues) {
        while (q.length) {
          const t = q.shift();
          if (seen.has(t.dkey)) continue;
          seen.add(t.dkey);
          order.push(t);
          progress = true;
          break;
        }
      }
    }
    if (order.length < BRACKET) throw new Error(`Pas assez de sons différents (${order.length}). Il en faut au moins ${BRACKET}.`);

    // Qui possède quoi (les doublons rapportent des points aux deux joueurs)
    const owners = new Map();
    for (const p of players) for (const t of p.tracks) {
      if (!owners.has(t.dkey)) owners.set(t.dkey, new Set());
      owners.get(t.dkey).add(p.id);
    }

    const goal = Math.min(target, order.length);
    this.prep = { done: 0, target: goal, message: 'Récupération des extraits…' };
    this.emit(this);

    const ok = [];
    let i = 0;
    while (ok.length < goal && i < order.length) {
      const batch = order.slice(i, i + Math.min(8, goal - ok.length + 2));
      i += batch.length;
      const res = await Promise.all(batch.map((t) => this.enrich(t)));
      for (const t of res) if (t && ok.length < goal) ok.push(t);
      this.prep.done = ok.length;
      this.emit(this);
      if (batch.some((t) => t.source !== 'demo' && (!t.preview || !t.cover))) await sleep(250);
    }

    // Taille finale : puissance de 2 (16, 32, 64, 128, 256)
    let size = BRACKET;
    while (size * 2 <= ok.length) size *= 2;
    if (ok.length < BRACKET) throw new Error(`Seulement ${ok.length} sons avec un extrait audio. Il en faut au moins ${BRACKET}.`);

    if (size < goal && size < target) {
      this.notice = { type: 'info', text: `${ok.length} sons avaient un extrait audio : la partie se joue avec ${size} sons.` };
    }
    for (const t of ok.slice(0, size)) {
      const key = trackKey(t);
      this.pool.set(key, {
        key,
        title: t.title,
        artist: t.artist,
        cover: t.cover,
        source: t.source,
        owners: [...(owners.get(t.dkey) || [])],
      });
      audioRegistry.set(key, { preview: t.preview, did: t.source !== 'spotify' ? t.did : t.altDid || null, source: t.source });
    }
  }

  async enrich(t) {
    if (t.source === 'demo') return t;
    const out = { ...t };
    if (out.source === 'spotify' && !out.cover) out.cover = await spotifyCover(out.sid);
    if (!out.preview || !out.cover) {
      const d = await deezerSearch(out.title, out.artist);
      if (d) {
        if (!out.preview) {
          out.preview = d.preview;
          out.altDid = String(d.id);
        }
        if (!out.cover && d.album) out.cover = d.album.cover_big || d.album.cover_medium;
      }
    }
    return out.preview ? out : null;
  }

  // ---------- Tournoi ----------
  startRound(keys) {
    this.roundKeys = keys;
    this.nextKeys = [];
    this.matchIndex = 0;
    if (keys.length > BRACKET) {
      this.stage = 'group';
      this.matches = [];
      for (let i = 0; i < keys.length; i += GROUP) this.matches.push(keys.slice(i, i + GROUP));
    } else {
      this.stage = 'duel';
      this.matches = [];
      for (let i = 0; i < keys.length; i += 2) this.matches.push(keys.slice(i, i + 2));
      this.bracket.push({ name: roundName(keys.length, 'duel'), duels: this.matches.map(([a, b]) => ({ a, b, winner: null })) });
    }
    this.rounds.push({ name: roundName(keys.length, this.stage), count: keys.length });
    this.startMatch();
  }

  startMatch() {
    const keys = this.matches[this.matchIndex];
    this.match = {
      id: `${this.rounds.length}-${this.matchIndex}-${Date.now()}`,
      keys,
      keep: this.stage === 'group' ? KEEP : 1,
      candidates: keys,
      slots: this.stage === 'group' ? KEEP : 1,
      tiebreak: false,
      votes: {},
      tally: {},
      winners: [],
      losers: [],
      saved: [],
      status: 'reveal',
      revealIdx: 0,
      revealEnds: 0,
      resultEnds: 0,
    };
    this.startReveal(0);
  }

  // ---------- Défilement synchronisé : le maître du jeu mène, tout le monde voit le même son ----------
  startReveal(idx) {
    const m = this.match;
    clearTimeout(this.timer);
    m.revealIdx = idx;
    m.revealEnds = Date.now() + REVEAL_MS;
    this.emit(this);
    this.timer = setTimeout(() => this.nextReveal(), REVEAL_MS);
  }

  nextReveal() {
    const m = this.match;
    if (!m || m.status !== 'reveal') return;
    if (m.revealIdx >= m.keys.length - 1) return this.openVote();
    this.startReveal(m.revealIdx + 1);
  }

  openVote() {
    const m = this.match;
    if (!m || m.status !== 'reveal') return;
    clearTimeout(this.timer);
    m.status = 'voting';
    this.emit(this);
  }

  hostReveal(pid, action) {
    const m = this.match;
    if (pid !== this.hostId) throw new Error('Seul le maître du jeu peut passer les sons');
    if (!m || m.status !== 'reveal') return;
    if (action === 'vote') this.openVote();
    else this.nextReveal();
  }

  vote(pid, picks) {
    const m = this.match;
    if (!m || m.status !== 'voting' || this.phase !== 'playing') return;
    if (!this.players.has(pid)) return;
    if (!Array.isArray(picks)) return;
    const uniq = [...new Set(picks)].filter((k) => m.candidates.includes(k) && (m.tiebreak || !m.saved.includes(k)));
    // un son qualifié par un joker n'a plus besoin de votes : il reste une place de moins à choisir
    const need = m.tiebreak ? m.slots : m.keep - m.saved.length;
    if (uniq.length < need || uniq.length > m.slots) throw new Error(`Choisis ${need} son${need > 1 ? 's' : ''}`);
    m.votes[pid] = uniq;
    this.checkAllVoted();
    this.emit(this);
  }

  checkAllVoted() {
    const m = this.match;
    if (!m || m.status !== 'voting') return;
    const active = this.activePlayers();
    if (!active.length) return;
    if (active.every((p) => m.votes[p.id])) this.resolve();
  }

  resolve() {
    const m = this.match;
    if (!m.tiebreak && m.saved.length) {
      m.winners.push(...m.saved);
      m.candidates = m.candidates.filter((k) => !m.saved.includes(k));
      m.slots = m.keep - m.saved.length;
    }
    const count = {};
    for (const k of m.candidates) count[k] = 0;
    for (const [pid, picks] of Object.entries(m.votes)) {
      if (!this.players.get(pid)?.connected) continue;
      for (const k of picks) count[k]++;
    }
    if (!m.tiebreak) {
      for (const k of m.keys) m.tally[k] = 0;
      for (const [pid, picks] of Object.entries(m.votes)) {
        if (!this.players.get(pid)?.connected) continue;
        for (const k of picks) m.tally[k] = (m.tally[k] || 0) + 1;
      }
    }
    else for (const k of m.candidates) m.tally[k] = (m.tally[k] || 0) + count[k] / 10;

    const sorted = [...m.candidates].sort((a, b) => count[b] - count[a]);
    const thr = count[sorted[m.slots - 1]];
    const above = sorted.filter((k) => count[k] > thr);
    const atThr = sorted.filter((k) => count[k] === thr);

    if (above.length + atThr.length === m.slots) {
      m.winners.push(...above, ...atThr);
    } else if (!m.tiebreak && !this.solo) {
      // Égalité : on revote uniquement entre les sons à égalité
      m.winners.push(...above);
      m.tiebreak = true;
      m.candidates = atThr;
      m.slots = m.slots - above.length;
      m.votes = {};
      this.emit(this);
      return;
    } else {
      // Toujours égalité après le revote : tirage au sort
      m.winners.push(...above, ...shuffle(atThr).slice(0, m.slots - above.length));
      m.randomTie = true;
    }
    m.losers = m.keys.filter((k) => !m.winners.includes(k));
    this.showResult();
  }

  showResult() {
    const m = this.match;
    m.status = 'result';
    const ms = this.stage === 'duel' ? RESULT_MS_DUEL : this.solo ? RESULT_MS_SOLO : RESULT_MS_GROUP;
    m.resultEnds = Date.now() + ms;
    if (this.stage === 'duel') {
      const round = this.bracket[this.bracket.length - 1];
      round.duels[this.matchIndex].winner = m.winners[0];
    }
    this.emit(this);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.finishMatch(), ms);
  }

  // Joker (1 par partie, en poules) : pendant le vote, il qualifie directement un son.
  // Avec ses playlists : seulement un de ses propres sons. Tournoi tout prêt : n'importe quel son.
  canJoker(pid, key) {
    const m = this.match;
    const p = this.players.get(pid);
    if (!m || !p || this.solo || !p.joker || this.stage !== 'group') return false;
    if (m.status !== 'voting' || m.tiebreak || !m.keys.includes(key) || m.saved.includes(key)) return false;
    if (m.saved.length >= m.keep - 1) return false; // le vote doit toujours compter
    return this.preset ? true : this.pool.get(key).owners.includes(pid);
  }

  useJoker(pid, key) {
    const m = this.match;
    const p = this.players.get(pid);
    if (!this.canJoker(pid, key)) {
      if (p && !p.joker) throw new Error('Tu as déjà utilisé ton joker');
      throw new Error('Joker impossible sur ce son');
    }
    p.joker = false;
    m.saved.push(key);
    this.emit(this);
  }

  finishMatch() {
    const m = this.match;
    if (!m || m.status !== 'result') return;
    // Score caché
    const pts = this.stage === 'group' ? 1 : 2;
    for (const k of m.winners) for (const o of this.pool.get(k).owners) {
      const p = this.players.get(o);
      if (p) p.score += pts;
    }
    this.nextKeys.push(...m.winners);
    this.matchIndex++;
    if (this.matchIndex < this.matches.length) return this.startMatch();

    if (this.nextKeys.length === 1) return this.finish(this.nextKeys[0]);
    const keys = this.stage === 'group' ? shuffle(this.nextKeys) : this.nextKeys;
    this.startRound(keys);
  }

  finish(key) {
    this.champion = key;
    for (const o of this.pool.get(key).owners) {
      const p = this.players.get(o);
      if (p) p.score += 5;
    }
    this.match = null;
    this.phase = 'end';
    this.emit(this);
  }

  backToLobby(byId) {
    if (byId !== this.hostId) return;
    this.reset();
    this.phase = 'lobby';
    for (const [id, p] of this.players) if (!p.connected) this.players.delete(id);
    this.emit(this);
  }

  // ---------- État envoyé à chaque joueur ----------
  song(k) {
    const s = this.pool.get(k);
    if (!s) return null;
    return { key: s.key, title: s.title, artist: s.artist, cover: s.cover };
  }

  stateFor(pid) {
    const me = this.players.get(pid);
    const st = {
      code: this.code,
      solo: this.solo,
      mode: this.mode,
      preset: this.preset || null,
      phase: this.phase,
      hostId: this.hostId,
      you: pid,
      settings: this.settings,
      available: this.phase === 'lobby' ? this.availableCount() : undefined,
      sizes: SIZES,
      notice: this.notice,
      players: [...this.players.values()].map((p) => ({
        id: p.id,
        name: p.name,
        color: p.color,
        connected: p.connected,
        songs: p.tracks.length,
        playlists: p.links.length,
      })),
    };
    if (me) {
      st.myLinks = me.links.map(({ tracks, ...l }) => l);
      st.myJoker = me.joker;
    }
    if (this.phase === 'preparing') st.prep = this.prep;
    if (this.phase === 'playing' && this.match) {
      const m = this.match;
      st.round = {
        name: this.rounds[this.rounds.length - 1].name,
        stage: this.stage,
        index: this.rounds.length,
        matchIndex: this.matchIndex,
        matchCount: this.matches.length,
        remaining: this.roundKeys.length,
        poolSize: this.pool.size,
      };
      st.match = {
        id: m.id,
        songs: m.keys.map((k) => this.song(k)),
        keep: m.keep,
        candidates: m.candidates,
        slots: m.slots,
        tiebreak: m.tiebreak,
        status: m.status,
        revealIdx: m.revealIdx,
        revealMs: m.status === 'reveal' ? Math.max(0, m.revealEnds - Date.now()) : 0,
        voted: Object.keys(m.votes),
        myVote: m.votes[pid] || null,
        saved: m.saved,
        // pendant un revote d'égalité : les sons déjà qualifiés (les autres non candidats sont éliminés)
        qualified: m.status === 'voting' ? m.winners.slice() : [],
        // sons sur lesquels JE peux poser mon joker (personne d'autre ne voit cette liste)
        jokerable: m.keys.filter((k) => this.canJoker(pid, k)),
      };
      if (m.status === 'result') {
        st.match.tally = m.tally;
        st.match.winners = m.winners;
        st.match.losers = m.losers;
        st.match.saved = m.saved;

        st.match.randomTie = !!m.randomTie;
        st.match.resultMs = Math.max(0, m.resultEnds - Date.now());
      }
    }
    if (this.bracket.length && (this.phase === 'playing' || this.phase === 'end')) {
      st.bracket = this.bracket.map((r) => ({
        name: r.name,
        duels: r.duels.map((d) => ({ a: this.song(d.a), b: this.song(d.b), winner: d.winner })),
      }));
    }
    if (this.phase === 'end') {
      const champ = this.pool.get(this.champion);
      st.champion = { ...this.song(this.champion), owners: champ.owners };
      st.scores = [...this.players.values()]
        .map((p) => ({ id: p.id, name: p.name, color: p.color, score: p.score }))
        .sort((a, b) => b.score - a.score);
      // Révélation : d'où venaient les sons du tableau final
      const firstRound = this.bracket[0];
      st.reveal = firstRound
        ? firstRound.duels.flatMap((d) => [d.a, d.b]).map((k) => ({ ...this.song(k), owners: this.pool.get(k).owners }))
        : [];
      st.stats = { poolSize: this.pool.size };
    }
    return st;
  }
}

module.exports = { Room, audioRegistry, SIZES };
