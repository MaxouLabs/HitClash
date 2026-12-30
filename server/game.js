// Logique d'un salon et du tournoi de playlists
'use strict';

const { spotifyCover, deezerSearch } = require('./importers');

const MAX_PLAYERS = 4;
const SIZES = { courte: 64, moyenne: 128, longue: 256 };
const MIN_SONGS = 16; // minimum pour un tournoi
const BRACKET = 8; // taille du tableau final en duels (quarts, demies, finale)
const COLORS = ['#ff4d8d', '#3ddc97', '#ffb020', '#5b8cff', '#b98bff', '#ff7a45', '#35d0e6', '#e8e14a', '#ff9ec7', '#c9d2e3'];

const F = process.env.FAST === '1' ? Number(process.env.FAST_F || 0.02) : 1; // accéléré pour les tests automatiques
const RESULT_MS_GROUP = 3500 * F; // affichage du résultat d'une poule
const RESULT_MS_SMALL = 2600 * F; // résultat d'un carré ou d'un podium (4 sons, se lit vite)
const RESULT_MS_PODIUM = 4400 * F; // le podium se dévoile du 3e au 1er
const INTRO_MS = 3200 * F; // écran « étape suivante » entre deux tours
const GRACE_MS = 2500 * F; // quand tout le monde a voté : quelques secondes pour changer d'avis
const RESULT_MS_SOLO = 2200 * F;
const RESULT_MS_DUEL = 4000 * F;
const REVEAL_MS = 5000 * F; // chaque son joue 5 s pendant le défilement (synchronisé pour tous)
const REVEAL_MS_KNOWN = 3000 * F; // à partir de la 2e manche on connaît déjà les sons : défilement plus rapide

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

// Déroulé du tournoi : on garde toujours la moitié des sons, et on réfléchit de moins en moins dur.
// - Poules de 8 (on en garde 4) seulement au début, quand on découvre les sons : facile de trier.
// - Ensuite, des carrés de 4 (on en garde 2) : entre des sons qu'on aime déjà, c'est bien plus simple à départager.
// - Le dernier tour avant les duels est un Podium (on classe les 4), puis quarts, demies, finale.
// Exemple 128 sons : Poules 128 → 64, Carrés 64 → 32, Carrés 32 → 16, Podium 16 → 8, puis les duels.
function planFor(n) {
  const plan = [];
  let round = 0;
  const bigPoules = n >= 256 ? 2 : 1; // avec 256 sons, deux tours de poules de 8 (sinon la partie serait trop longue)
  while (n > BRACKET) {
    const podium = n === 16;
    const size = podium || round >= bigPoules ? 4 : 8, keep = size / 2;
    const label = podium ? 'Podium' : size === 4 ? 'Carrés' : 'Poules';
    plan.push({ stage: 'group', size, keep, label, podium, count: n, after: n / 2 });
    if (podium) {
      // Seconde chance : les 3es des podiums, on en sauve un. Il dispute en barrage la place d'un 2e
      // d'un AUTRE podium (jamais un son qu'il a déjà affronté). Le gagnant va en quarts.
      plan.push({ stage: 'group', size: 4, keep: 1, label: 'Repêchage', special: 'repechage', count: 4, after: 1 });
      plan.push({ stage: 'duel', size: 2, keep: 1, label: 'Barrage', special: 'barrage', count: 2, after: 1 });
    }
    n = n / 2;
    round++;
  }
  while (n > 1) {
    plan.push({ stage: 'duel', size: 2, keep: 1, label: roundName(n, 'duel'), count: n, after: n / 2 });
    n /= 2;
  }
  return plan;
}

// Podium : nombre de sons à classer (tous sauf le dernier, qui est implicite)
// seul : on classe juste ses 2 qualifiés (1er, 2e) ; à plusieurs : 1er, 2e, 3e (les points départagent)
const podiumNeed = (m) => Math.max(1, m.candidates.length - 1);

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
    clearTimeout(this.closeTimer);
    this.plan = null;
    this.step = null;
    this.intro = null;
    this.songStats = new Map();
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
    this.podiumPairs = []; // [1er, 2e] de chaque podium
    this.thirds = []; // 3es des podiums : ils vont au repêchage
    this.podiumPts = {};
    this.quarterKeys = null;
    this.barrage = null;
    this.roundWinners = [];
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
  get maxPlayers() { return MAX_PLAYERS; } // la Battle de Feat en accepte plus

  addPlayer(id, name) {
    if (this.players.has(id)) return this.players.get(id);
    if (this.phase !== 'lobby') throw new Error('La partie a déjà commencé');
    if (this.solo && this.players.size >= 1) throw new Error('Ce salon est en mode solo');
    if (this.players.size >= this.maxPlayers) throw new Error(`Salon complet (${this.maxPlayers} joueurs max)`);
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
      if (this.preset && p.id !== this.hostId) continue; // pack tout prêt : seuls ses sons comptent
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
      // seul dans un salon : la partie se joue comme en solo (pas de joker ni de pastilles)
      const withSongs = players.filter((p) => p.tracks.length);
      if (withSongs.length < players.length)
        throw new Error('Chaque joueur doit ajouter au moins une playlist');
    }

    this.fixSize();
    this.reset();
    this.phase = 'preparing';
    this.prep = { done: 0, target: 0, message: 'Mélange des playlists…' };
    this.emit(this);
    const gen = (this.gen = (this.gen || 0) + 1);

    try {
      // pack tout prêt : uniquement les sons du pack (ceux du maître du jeu)
      await this.buildPool(this.preset ? players.filter((p) => p.id === this.hostId) : players);
    } catch (e) {
      if (this.gen !== gen) return;
      this.phase = 'lobby';
      this.notice = { type: 'error', text: e.message };
      this.emit(this);
      return;
    }
    // retour au salon ou autre lancement pendant la préparation : on abandonne celle-ci
    if (this.gen !== gen || this.phase !== 'preparing') return;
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
    if (order.length < MIN_SONGS) throw new Error(`Pas assez de sons différents (${order.length}). Il en faut au moins ${MIN_SONGS}.`);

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
      const gen = this.gen;
      const res = await Promise.all(batch.map((t) => this.enrich(t)));
      if (this.gen !== gen || this.phase !== 'preparing') throw new Error('Préparation annulée');
      for (const t of res) if (t && ok.length < goal) ok.push(t);
      this.prep.done = ok.length;
      this.emit(this);
      if (batch.some((t) => t.source !== 'demo' && (!t.preview || !t.cover))) await sleep(250);
    }

    // Taille finale : puissance de 2 (16, 32, 64, 128, 256)
    let size = MIN_SONGS;
    while (size * 2 <= ok.length) size *= 2;
    if (ok.length < MIN_SONGS) throw new Error(`Seulement ${ok.length} sons avec un extrait audio. Il en faut au moins ${MIN_SONGS}.`);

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
    this.roundWinners = [];
    this.matchIndex = 0;
    if (!this.plan) this.plan = planFor(keys.length);
    const step = this.plan[this.rounds.length] || { stage: 'duel', size: 2, keep: 1, label: roundName(keys.length, 'duel') };
    this.step = step;
    this.stage = step.stage;
    this.matches = [];
    for (let i = 0; i < keys.length; i += step.size) this.matches.push(keys.slice(i, i + step.size));
    if (this.stage === 'duel' && !step.special) {
      this.bracket.push({ name: step.label, duels: this.matches.map(([a, b]) => ({ a, b, winner: null })) });
    }
    this.rounds.push({ name: this.stage === 'group' ? `${step.label} · ${keys.length} sons` : step.label, count: keys.length });
    // Écran « étape suivante » pour que tout le monde sache où on en est
    const n = keys.length;
    this.intro = {
      index: this.rounds.length,
      total: this.plan.length,
      title: this.rounds[this.rounds.length - 1].name,
      text: step.special === 'repechage'
        ? 'Seconde chance ! Les 3es des podiums reviennent, cachés. Sauvez-en un seul : il disputera une place en quarts.'
        : step.special === 'barrage'
        ? 'Barrage : le son repêché défie un 2e d\u2019un autre podium (un son qu\u2019il n\u2019a jamais affronté). Le gagnant va en quarts.'
        : step.podium
        ? (this.solo || this.activePlayers().length <= 1
            ? `${this.matches.length} podiums de 4 sons, cachés : survole-les pour les découvrir. Classe-les de 1 à 3 : les 2 premiers passent, le 3e part au repêchage.`
            : `${this.matches.length} podiums de 4 sons, cachés. Classez-les de 1 à 3 en secret : les 2 sons avec le plus de points passent, le 3e part au repêchage.`)
        : this.stage === 'group'
        ? `${this.matches.length} ${step.size === 4 ? 'carrés' : 'poules'} de ${step.size} sons : on en garde ${step.keep} à chaque fois. ${n} sons → ${(n / step.size) * step.keep} sons.`
        : (n === 2 ? 'Le dernier duel. Un seul son va gagner.' : `${this.matches.length} duels : un seul son passe à chaque fois.`),
      first: this.rounds.length === 1,
    };
    clearTimeout(this.timer);
    this.emit(this);
    this.timer = setTimeout(() => { this.intro = null; this.startMatch(); }, INTRO_MS);
  }

  startMatch() {
    const keys = this.matches[this.matchIndex];
    this.match = {
      id: `${this.rounds.length}-${this.matchIndex}-${Date.now()}`,
      keys,
      keep: this.step.keep,
      candidates: keys,
      slots: this.step.keep,
      tiebreak: false,
      votes: {},
      drafts: {}, // sélections en cours (avant validation), visibles par tous pour débattre
      tally: {},
      winners: [],
      losers: [],
      saved: [],
      podium: !!this.step.podium,
      special: this.step.special || null,
      status: 'reveal',
      revealIdx: 0,
      revealEnds: 0,
      resultEnds: 0,
    };
    if (this.match.podium || this.step.special === 'repechage') {
      // Podium et repêchage : sons déjà connus, ils apparaissent d'un coup, on vote directement
      clearTimeout(this.timer);
      this.match.status = 'voting';
      return this.emit(this);
    }
    this.startReveal(0);
  }

  // ---------- Défilement synchronisé : le maître du jeu mène, tout le monde voit le même son ----------
  startReveal(idx) {
    const m = this.match;
    clearTimeout(this.timer);
    m.revealIdx = idx;
    const ms = this.rounds.length > 1 ? REVEAL_MS_KNOWN : REVEAL_MS;
    m.revealEnds = Date.now() + ms;
    this.emit(this);
    this.timer = setTimeout(() => this.nextReveal(), ms);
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
    if (m.podium) {
      // Podium : un classement ordonné (1er, 2e, 3e…), le dernier est implicite
      const n = podiumNeed(m);
      if (uniq.length !== n) throw new Error(`Classe ${n} son${n > 1 ? 's' : ''}`);
    } else {
      const need = m.tiebreak ? m.slots : m.keep - m.saved.length;
      if (uniq.length !== need) throw new Error(`Choisis ${need} son${need > 1 ? 's' : ''}`);
    }
    m.votes[pid] = uniq;
    m.drafts[pid] = uniq;
    this.checkAllVoted();
    this.emit(this);
  }

  // un joueur est parti ou s'est déconnecté : la partie ne doit jamais rester bloquée
  onPlayersChanged() {
    if (this.match && this.match.status === 'voting') this.checkAllVoted();
  }

  checkAllVoted() {
    const m = this.match;
    if (!m || m.status !== 'voting') return;
    const active = this.activePlayers();
    if (!active.length) return;
    const all = active.every((p) => m.votes[p.id]);
    if (!all) return this.cancelClosing();
    if (this.solo || active.length === 1) return this.resolve();
    // tout le monde a validé : quelques secondes pour changer d'avis avant le résultat
    if (m.closingEnds) return;
    m.closingEnds = Date.now() + GRACE_MS;
    clearTimeout(this.closeTimer);
    this.closeTimer = setTimeout(() => {
      if (this.match === m && m.status === 'voting' && m.closingEnds) {
        m.closingEnds = 0;
        this.resolve();
      }
    }, GRACE_MS);
  }

  cancelClosing() {
    const m = this.match;
    clearTimeout(this.closeTimer);
    if (m) m.closingEnds = 0;
  }

  // Sélection en cours d'un joueur (pas encore validée) : affichée à tous
  draft(pid, picks) {
    const m = this.match;
    if (!m || m.status !== 'voting' || !this.players.has(pid) || !Array.isArray(picks)) return;
    m.drafts[pid] = [...new Set(picks)].filter((k) => m.candidates.includes(k)).slice(0, m.keys.length);
    this.emit(this);
  }

  // Annuler son vote pour le modifier
  unvote(pid) {
    const m = this.match;
    if (!m || m.status !== 'voting' || !m.votes[pid]) return;
    delete m.votes[pid];
    this.cancelClosing();
    this.emit(this);
  }

  // podium et duels : plus d'égalité à revoter, et votes cachés aux autres joueurs
  lateStage() {
    return this.stage === 'duel' || !!(this.match && (this.match.podium || this.match.special));
  }

  resolve() {
    const m = this.match;
    this.cancelClosing();
    if (!m.tiebreak && m.saved.length) {
      m.winners.push(...m.saved);
      m.candidates = m.candidates.filter((k) => !m.saved.includes(k));
      m.slots = m.keep - m.saved.length;
    }
    const count = {};
    for (const k of m.candidates) count[k] = 0;
    // Podium : 1er = 3 pts, 2e = 2 pts, 3e = 1 pt (le dernier 0). Sinon : 1 voix par son choisi.
    const ptsFor = (picks, i) => (m.podium ? picks.length - i : 1);
    for (const [pid, picks] of Object.entries(m.votes)) {
      if (!this.players.get(pid)?.connected) continue;
      picks.forEach((k, i) => { if (k in count) count[k] += ptsFor(picks, i); });
    }
    if (!m.tiebreak) {
      for (const k of m.keys) m.tally[k] = 0;
      for (const [pid, picks] of Object.entries(m.votes)) {
        if (!this.players.get(pid)?.connected) continue;
        picks.forEach((k, i) => { m.tally[k] = (m.tally[k] || 0) + ptsFor(picks, i); });
      }
    }
    else for (const k of m.candidates) m.tally[k] = (m.tally[k] || 0) + count[k] / 10;

    const sorted = [...m.candidates].sort((a, b) => count[b] - count[a]);
    const thr = count[sorted[m.slots - 1]];
    const above = sorted.filter((k) => count[k] > thr);
    const atThr = sorted.filter((k) => count[k] === thr);

    if (above.length + atThr.length === m.slots) {
      m.winners.push(...above, ...atThr);
    } else if (!m.tiebreak && !this.solo && !this.lateStage()) {
      // Égalité (poules et carrés) : on revote uniquement entre les sons à égalité
      m.winners.push(...above);
      m.tiebreak = true;
      m.candidates = atThr;
      m.slots = m.slots - above.length;
      m.votes = {};
      this.emit(this);
      return;
    } else {
      // À partir du podium, pas de revote (on recliquerait juste la même chose) :
      // au podium, le son qui a le plus de 1res places passe, puis de 2es places ; sinon tirage au sort.
      const rankCount = (k, r) => Object.entries(m.votes).filter(([pid, picks]) => this.players.get(pid)?.connected && picks[r] === k).length;
      const order = shuffle(atThr).sort((a, b) => (m.podium ? rankCount(b, 0) - rankCount(a, 0) || rankCount(b, 1) - rankCount(a, 1) : 0));
      const firstTwoSame = m.podium && atThr.length > 1 && rankCount(order[0], 0) === rankCount(order[1], 0) && rankCount(order[0], 1) === rankCount(order[1], 1);
      m.winners.push(...above, ...order.slice(0, m.slots - above.length));
      m.randomTie = !m.podium || firstTwoSame;
    }
    // ordre final du groupe (podium : 1er, 2e, 3e, 4e) calculé ici une fois pour toutes, le même pour tous
    if (m.podium) {
      // points, puis nombre de 1res places, puis de 2es places, puis hasard
      const rc = (k, r) => Object.entries(m.votes).filter(([pid, picks]) => this.players.get(pid)?.connected && picks[r] === k).length;
      const prof = (k) => [m.tally[k] || 0, rc(k, 0), rc(k, 1)];
      const cmp = (a, b) => { const A = prof(a), B = prof(b); return B[0] - A[0] || B[1] - A[1] || B[2] - A[2]; };
      const losersP = m.keys.filter((k) => !m.winners.includes(k));
      m.winners = shuffle(m.winners).sort(cmp);
      m.order = [...m.winners, ...shuffle(losersP).sort(cmp)];
      // tirage au sort seulement si le dernier qualifié et le premier éliminé sont parfaitement à égalité
      m.randomTie = !!losersP.length && cmp(m.winners[m.winners.length - 1], m.order[m.winners.length]) === 0;
    } else {
      m.order = [...m.winners, ...shuffle(m.keys.filter((k) => !m.winners.includes(k))).sort((a, b) => (m.tally[b] || 0) - (m.tally[a] || 0))];
    }
    m.losers = m.keys.filter((k) => !m.winners.includes(k));
    this.showResult();
  }

  showResult() {
    const m = this.match;
    m.status = 'result';
    const ms = this.stage === 'duel' ? RESULT_MS_DUEL : m.podium ? RESULT_MS_PODIUM : this.solo ? RESULT_MS_SOLO : m.keys.length <= 4 ? RESULT_MS_SMALL : RESULT_MS_GROUP;
    m.resultEnds = Date.now() + ms;
    if (this.stage === 'duel' && !m.special) {
      const round = this.bracket[this.bracket.length - 1];
      if (round && round.duels[this.matchIndex]) round.duels[this.matchIndex].winner = m.winners[0];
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
    if (!m || !p || this.solo || this.activePlayers().length <= 1 || !p.joker || this.stage !== 'group' || m.podium || m.special) return false;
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
    // Classement final : jusqu'où chaque son est allé, puis ses votes
    if (!this.songStats) this.songStats = new Map();
    for (const k of m.keys) {
      const st = this.songStats.get(k) || { reached: 0, votes: 0, last: 0 };
      const v = Math.floor(m.tally[k] || 0);
      st.votes += v;
      st.last = v;
      st.reached = this.rounds.length + (m.winners.includes(k) ? 1 : 0);
      this.songStats.set(k, st);
    }
    // Score caché
    const pts = this.stage === 'group' ? 1 : 2;
    for (const k of m.winners) for (const o of this.pool.get(k).owners) {
      const p = this.players.get(o);
      if (p) p.score += pts;
    }
    if (m.podium) {
      // le 1er et le 2e du podium (ordre décidé par les votes) : le 1er affrontera un 2e d'un autre podium
      const [first, second, third] = m.order;
      if (first && second) this.podiumPairs.push([first, second]);
      if (third) this.thirds.push({ key: third, podium: this.podiumPairs.length - 1 });
      for (const k of m.keys) this.podiumPts[k] = m.tally[k] || 0;
    }
    this.nextKeys.push(...m.winners);
    this.roundWinners.push([...m.winners]);
    this.matchIndex++;
    if (this.matchIndex < this.matches.length) return this.startMatch();

    const step = this.step;
    if (step.podium && this.podiumPairs.length === 4) {
      this.quarterKeys = this.seedQuarters();
      const next = this.plan[this.rounds.length];
      if (next && next.special === 'repechage' && this.thirds.length === 4) return this.startRound(shuffle(this.thirds.map((t) => t.key)));
      this.plan = this.plan.filter((x) => !x.special);
      return this.startRound(this.quarterKeys);
    }
    if (step.special === 'repechage') {
      const R = this.nextKeys[0];
      const X = (this.thirds.find((t) => t.key === R) || {}).podium;
      const ownFirst = this.podiumPairs[X] && this.podiumPairs[X][0];
      // adversaire : un 2e d'un autre podium, qui n'affronterait pas en quarts le 1er du podium du repêché
      const options = this.podiumPairs.map((p, i) => ({ i, k: p[1] })).filter(({ i, k }) => {
        if (i === X) return false;
        const pos = this.quarterKeys.indexOf(k);
        return this.quarterKeys[pos ^ 1] !== ownFirst;
      });
      // le 2e le plus fragile (le moins de points au podium), au hasard en cas d'égalité
      const opp = shuffle(options).sort((a, b) => (this.podiumPts[a.k] || 0) - (this.podiumPts[b.k] || 0))[0];
      if (!opp) { this.plan = this.plan.filter((x) => x.special !== 'barrage'); return this.startRound(this.quarterKeys); }
      this.barrage = { saved: R, opp: opp.k };
      return this.startRound([opp.k, R]);
    }
    if (step.special === 'barrage') {
      const w = this.nextKeys[0];
      if (this.barrage && w === this.barrage.saved) {
        const i = this.quarterKeys.indexOf(this.barrage.opp);
        if (i >= 0) this.quarterKeys[i] = w;
      }
      return this.startRound(this.quarterKeys);
    }
    if (this.nextKeys.length === 1) return this.finish(this.nextKeys[0]);
    const keys = this.stage === 'group' ? this.spread() : this.nextKeys;
    this.startRound(keys);
  }

  // Les sons qui se sont déjà affrontés dans un même groupe ne se retrouvent pas ensemble au tour suivant
  // (sinon on refait le même vote) : on répartit les qualifiés de chaque groupe dans des groupes différents.
  spread() {
    const lists = shuffle(this.roundWinners.map((w) => shuffle(w)));
    const out = [];
    const depth = Math.max(...lists.map((l) => l.length));
    for (let i = 0; i < depth; i++) for (const l of lists) if (l[i]) out.push(l[i]);
    return out;
  }

  // Quarts après les podiums : chaque 1er affronte le 2e d'un autre podium, et les deux sons d'un même
  // podium sont placés dans des moitiés de tableau opposées (ils ne peuvent se recroiser qu'en finale).
  seedQuarters() {
    const P = shuffle(this.podiumPairs);
    if (P.length !== 4) return this.spread();
    const [A, B, C, D] = P;
    return [A[0], B[1], C[0], D[1], B[0], A[1], D[0], C[1]];
  }

  // Les 16 sons du tableau final, du vainqueur au 16e (même ordre que l'écran de fin)
  finalRanking() {
    const stats = this.songStats || new Map();
    return [...this.pool.keys()]
      .map((k) => ({ k, s: stats.get(k) || { reached: 0, votes: 0, last: 0 } }))
      .sort((a, b) => (b.k === this.champion) - (a.k === this.champion) || b.s.reached - a.s.reached || b.s.last - a.s.last || b.s.votes - a.s.votes)
      .slice(0, 16);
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
      maxPlayers: this.maxPlayers,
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
    if (this.phase === 'playing' && this.plan) {
      st.plan = this.plan.map((x) => ({ label: x.label, stage: x.stage, count: x.count, after: x.after }));
      st.roundIndex = this.rounds.length - 1;
    }
    if (this.phase === 'playing' && this.intro) st.intro = this.intro;
    if (this.phase === 'playing' && this.match && !this.intro) {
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
        podium: m.podium,
        special: m.special,
        status: m.status,
        revealIdx: m.revealIdx,
        revealMs: m.status === 'reveal' ? Math.max(0, m.revealEnds - Date.now()) : 0,
        voted: Object.keys(m.votes),
        myVote: m.votes[pid] || null,
        // qui choisit quoi, en direct (caché à partir du podium : chacun vote sans calculer)
        picks: this.lateStage() ? {} : m.drafts,
        closingMs: m.closingEnds ? Math.max(0, m.closingEnds - Date.now()) : 0,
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
        st.match.order = m.order;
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
    if (this.phase === 'end' && this.mode === 'tournoi') {
      const champ = this.pool.get(this.champion);
      st.champion = { ...this.song(this.champion), owners: champ.owners };
      st.scores = [...this.players.values()]
        .map((p) => ({ id: p.id, name: p.name, color: p.color, score: p.score }))
        .sort((a, b) => b.score - a.score);
      // Classement final : le vainqueur, puis jusqu'où chaque son est allé et combien de votes il a eus
      st.reveal = this.finalRanking().map(({ k, s }, i) => ({ ...this.song(k), rank: i + 1, votes: s.votes, owners: this.pool.get(k).owners }));
      st.stats = { poolSize: this.pool.size };
    }
    return st;
  }
}

module.exports = { Room, audioRegistry, SIZES, shuffle, sleep, trackKey, F };
