'use strict';
// =====================================================================
// Tracklist (nom interne « fan »)
// Un artiste. Ses albums arrivent un par un (pochette floue, un extrait) : il faut trouver le nom de l'album,
// puis citer les sons qu'il y a dedans, et les feats. Tout le monde joue en même temps, chacun avec sa liste.
// On voit la forme des titres ; un peu après la moitié du temps, leurs premières lettres.
// =====================================================================
const crypto = require('crypto');
const { Room, audioRegistry, shuffle, F } = require('./game');
const board = require('./board');

const ALBUM_MS = 25000 * F; // trouver le nom de l'album
const OPEN_MS = 3200 * F; // la pochette se dévoile
const RESULT_MS = 20000 * F; // la liste complète (le maître du jeu peut passer)
const RESULT_SOLO_MS = 180000 * F; // seul, on prend son temps
const LETTERS_AT = 0.55; // part du temps après laquelle les premières lettres apparaissent
const MORE_MS = 8000 * F, MORE_MAX = 40000 * F; // trouver un son à la dernière seconde redonne un peu de temps
const DONE_MS = 900 * F;
const COUNTS = [3, 5, 8];
// temps pour citer les sons : une base, plus quelques secondes par son
const PACE = { rapide: [10, 3], normal: [20, 5], cool: [30, 8] };
const FULL_BONUS = 5; // tous les sons d'un album
const DEMO = process.env.DEMO === '1';

const str = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
const okUrl = (u) => (typeof u === 'string' && (/^https:\/\/[a-z0-9.-]+\.(dzcdn\.net|deezer\.com)\//i.test(u) || (DEMO && /^\/api\/demo-/.test(u))) ? u.slice(0, 600) : null);

// ---------- Comparer ce qui est tapé à un titre ----------
const ROMAN = { ii: '2', iii: '3', iv: '4', vi: '6', vii: '7', viii: '8', ix: '9' };
const nrm = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/œ/g, 'oe').replace(/æ/g, 'ae').replace(/ø/g, 'o').replace(/ß/g, 'ss')
  .replace(/(\d)\.0\b/g, '$1').replace(/&/g, ' et ').replace(/\$/g, 's').replace(/['’‘`´.]/g, '').replace(/[^a-z0-9*]+/g, ' ').trim()
  .split(' ').map((w, i) => (i && ROMAN[w]) || (w === 'and' ? 'et' : /^(part|partie|pts)$/.test(w) ? 'pt' : w === 'volume' ? 'vol' : w)).join(' ');
const sq = (x) => x.replace(/ /g, '');
const noArt = (x) => x.replace(/^(the|le|la|les|l|un|une|a|an) (?=.)/, '');
const squeeze = (x) => x.replace(/([a-z])\1+/g, '$1'); // « siiilver » et « silver », « halelujah » et « hallelujah »
// titre sans son numéro : « Father Stretch My Hands Pt. 1 » et « Pt. 2 » ont la même base
const baseOf = (t) => { const n = nrm(t.replace(/\s*[([][^)\]]*[)\]]/g, ' ')), b = n.replace(/( pt| vol| no)? \d+$/, ''); return b !== n ? sq(b) : null; };
const digits = (x) => (x.match(/\d+/g) || []).join('-');
function lev(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
// toutes les façons acceptées d'écrire un titre : entier, sans les parenthèses, un seul côté du tiret, sans l'article
const cacheV = new Map();
function variants(title) {
  let v = cacheV.get(title);
  if (v) return v;
  const out = new Set(), add = (t, min) => { const n = nrm(t).replace(/\*/g, ''); for (const x of [n, noArt(n)]) { const s = sq(x); if (s.length >= min) out.add(s); } const p = n.replace(/ (pt|vol) (?=\d)/, ' '); if (p !== n) out.add(sq(p)); };
  add(title, 1);
  add(title.replace(/\s*[([][^)\]]*[)\]]/g, ' '), 1);
  const parts = [...title.split(/\s[-–—/:|]\s|\s*[/|]\s*/), ...[...title.matchAll(/[([]([^)\]]+)[)\]]/g)].map((m) => m[1])];
  if (parts.length > 1) for (const p of parts) add(p, 4);
  v = { list: [...out], re: null };
  // titres censurés par Deezer (« F*****g Fans »)
  if (title.includes('*')) v.re = new RegExp('^' + sq(nrm(title)).replace(/\*+/g, '[a-z]{1,8}') + '$');
  cacheV.set(title, v);
  if (cacheV.size > 5000) cacheV.delete(cacheV.keys().next().value);
  return v;
}
const tolOf = (n) => (n <= 4 ? 0 : n <= 7 ? 1 : n <= 13 ? 2 : n <= 20 ? 3 : 4);
// 0 : exact ; 1 et plus : fautes ; null : ce n'est pas ça
function distance(guess, title) {
  const g = sq(nrm(guess).replace(/\*/g, '')), g2 = sq(noArt(nrm(guess).replace(/\*/g, '')));
  if (!g) return null;
  const v = variants(title);
  if (v.re && v.re.test(g)) return 0;
  let best = null;
  for (const t of v.list) {
    if (t === g || t === g2) return 0;
    const tol = tolOf(t.length);
    if (tol && digits(t) === digits(g)) { const d = Math.min(lev(g, t, tol), lev(g2, t, tol)); if (d <= tol && (best == null || d < best)) best = d; }
    if (g.length > 4 && digits(t) === digits(g) && squeeze(t) === squeeze(g)) best = best == null ? 1 : Math.min(best, 1);
  }
  return best;
}
// un morceau du titre suffit s'il en fait l'essentiel : « stretch my hands », « casseurs flowters »
function partOf(guess, title) {
  const g = nrm(guess), t = nrm(title), a = sq(g).length, b = sq(t).length;
  if (a < 6 || a >= b) return false;
  return ((t + ' ').startsWith(g + ' ') && a >= b * 0.4) || ((' ' + t + ' ').includes(' ' + g + ' ') && a >= b * 0.55);
}
function near(guess, title) {
  const g = sq(nrm(guess));
  if (g.length < 4) return false;
  return variants(title).list.some((t) => t.length >= 5 && ((digits(t) === digits(g) ? lev(g, t, tolOf(t.length) + 2) <= tolOf(t.length) + (t.length > 8 ? 2 : 1) : sq(t.replace(/\d+$/, '')) === sq(g.replace(/\d+$/, '')))));
}
// le meilleur candidat d'une liste : exact d'abord, sinon la plus petite faute
function pick(guess, list, titleOf) {
  let best = null, d = 99;
  for (const x of list) { const k = distance(guess, titleOf(x)); if (k != null && k < d) { best = x; d = k; } }
  return best && { x: best, d };
}

// ---------- Discographie envoyée par le navigateur du maître du jeu ----------
function cleanAlbums(list, max) {
  const out = [], names = new Set();
  for (const a of (Array.isArray(list) ? list : []).slice(0, 12)) {
    const title = str(a && a.title, 120), k = sq(nrm(title));
    if (!k || names.has(k)) continue;
    const seen = new Set(), tracks = [];
    for (const t of (Array.isArray(a.tracks) ? a.tracks : []).slice(0, 30)) {
      const tt = str(t && t.title, 140), tk = sq(nrm(tt)), preview = okUrl(t && t.preview);
      if (!tk || seen.has(tk) || !/^[a-z0-9]{1,20}$/i.test(String(t.did)) ) continue;
      seen.add(tk);
      const fs = new Set();
      const feats = (Array.isArray(t.feats) ? t.feats : []).slice(0, 4).map((f) => str(f, 60)).filter((f) => { const q = sq(nrm(f)); return q && !fs.has(q) && fs.add(q); });
      tracks.push({ did: String(t.did), title: tt, rank: Math.max(0, Math.min(1e6, Number(t.rank) || 0)), preview, feats });
    }
    if (tracks.length < 5) continue;
    names.add(k);
    // les sons les moins connus rapportent plus : 1, 2 ou 3 points
    [...tracks].sort((x, y) => y.rank - x.rank).forEach((t, i) => { t.pts = 1 + Math.floor((i * 3) / tracks.length); });
    const year = Number(a.year);
    out.push({ title, cover: okUrl(a.cover), extras: (Array.isArray(a.extras) ? a.extras : []).slice(0, 60).map((x) => str(x, 140)).filter((x) => nrm(x)), year: year > 1940 && year < 2100 ? Math.floor(year) : null, tracks });
    if (out.length >= max) break;
  }
  return out;
}
const cleanFanArtist = (a) => (a && /^[a-z0-9]{1,20}$/i.test(String(a.id)) && str(a.name, 80) ? { id: String(a.id), name: str(a.name, 80), picture: okUrl(a.picture) } : null);

class FanRoom extends Room {
  constructor(code, opts, emit) {
    super(code, opts, emit);
    this.mode = 'fan';
    this.settings = { artist: null, albums: 3, pace: 'normal' };
  }

  get maxPlayers() { return 10; }

  set(o) {
    if (COUNTS.includes(o.albums)) this.settings.albums = o.albums;
    if (Object.hasOwn(PACE, o.pace)) this.settings.pace = o.pace;
    if (o.artist !== undefined) this.settings.artist = cleanFanArtist(o.artist);
  }

  reset() {
    super.reset();
    this.vAlbums = [];
    this.vIndex = 0;
    this.v = null;
    clearTimeout(this.ltimer);
    this.vDone = []; // résultat de chaque album terminé
    this.vAudio = [];
  }

  async start(byId, { albums, suite } = {}) {
    if (byId !== this.hostId) throw new Error('Seul le maître du jeu peut lancer la partie');
    if (this.phase !== 'lobby') return;
    if (!this.settings.artist) throw new Error('Choisis d’abord un artiste');
    const list = cleanAlbums(albums, this.settings.albums);
    if (list.length < 2) throw new Error(`Pas assez d’albums trouvés pour ${this.settings.artist.name}`);
    this.reset();
    for (const p of this.players.values()) p.score = 0;
    this.vAlbums = shuffle(list);
    this.vSuite = !!suite; // ses albums suivants : la partie n'est pas classée
    // une clé audio opaque par son : rien à deviner en regardant le réseau
    for (const a of this.vAlbums) for (const t of a.tracks) {
      if (!t.preview) { t.audio = null; continue; }
      t.audio = 'x' + crypto.randomBytes(9).toString('hex');
      audioRegistry.set(t.audio, { preview: t.preview, did: DEMO && !/^\d+$/.test(t.did) ? null : t.did, source: DEMO && /^\/api\/demo/.test(t.preview) ? 'demo' : 'deezer' });
    }
    this.vPlayers = this.activePlayers().map((p) => p.id);
    const bd = board.boardOf(this);
    this.bBefore = {};
    if (bd) for (const p of this.players.values()) this.bBefore[p.id] = board.best(bd, p);
    this.phase = 'playing';
    this.nextAlbum();
  }

  nextAlbum() {
    clearTimeout(this.timer);
    if (this.vIndex >= this.vAlbums.length) return this.finish();
    const album = this.vAlbums[this.vIndex];
    // l'extrait vient d'un son de milieu de tableau : ni le tube, ni l'inconnu
    const mid = album.tracks.filter((t) => t.audio).sort((a, b) => b.rank - a.rank).slice(1, 6);
    const me = {};
    for (const id of this.vPlayers) if (this.players.has(id)) me[id] = { album: 0, t: {}, f: {}, x: [], heard: [], passed: false, full: false, pts: 0 };
    this.v = { id: crypto.randomBytes(5).toString('hex'), stage: 'album', album, clip: mid.length ? mid[Math.floor(Math.random() * mid.length)].audio : null, letters: false, more: 0, me, from: Date.now(), ends: Date.now() + ALBUM_MS, total: ALBUM_MS };
    this.emit(this);
    this.timer = setTimeout(() => this.open(), ALBUM_MS);
    this.lettersIn(ALBUM_MS);
  }

  // les premières lettres des titres, quand on commence à sécher
  lettersIn(total) {
    clearTimeout(this.ltimer);
    const v = this.v, stage = v.stage;
    v.letters = false;
    this.ltimer = setTimeout(() => { if (this.v === v && v.stage === stage) { v.letters = true; this.emit(this); } }, total * LETTERS_AT);
  }

  open() {
    clearTimeout(this.timer);
    const v = this.v;
    if (!v || v.stage !== 'album') return;
    v.stage = 'open';
    v.ends = Date.now() + OPEN_MS;
    v.total = OPEN_MS;
    for (const m of Object.values(v.me)) m.passed = false;
    this.emit(this);
    this.timer = setTimeout(() => {
      v.stage = 'songs';
      const [base, per] = PACE[this.settings.pace];
      v.total = (base + per * v.album.tracks.length) * 1000 * F;
      v.from = Date.now();
      v.ends = v.from + v.total;
      this.lettersIn(v.total);
      this.emit(this);
      this.timer = setTimeout(() => this.result(), v.total);
    }, OPEN_MS);
  }

  result() {
    clearTimeout(this.timer);
    const v = this.v;
    if (!v || v.stage !== 'songs') return;
    v.stage = 'result';
    const wait = this.vPlayers.length > 1 ? RESULT_MS : RESULT_SOLO_MS;
    v.ends = Date.now() + wait;
    v.total = wait;
    this.vDone.push(v);
    if (this.vDone.length === this.vAlbums.length) this.submitBoard();
    this.emit(this);
    this.timer = setTimeout(() => { this.vIndex++; this.nextAlbum(); }, wait);
  }

  submitBoard() {
    const b = board.boardOf(this);
    if (b) for (const p of this.players.values()) board.submit(b, p, p.score);
  }

  next(pid) {
    if (pid !== this.hostId || !this.v || this.v.stage !== 'result') return;
    clearTimeout(this.timer);
    this.vIndex++;
    this.nextAlbum();
  }

  finish() {
    clearTimeout(this.timer);
    clearTimeout(this.ltimer);
    this.v = null;
    this.phase = 'end';
    this.emit(this);
  }

  mine(pid, id) {
    const v = this.v;
    if (this.phase !== 'playing' || !v || v.id !== id || (v.stage !== 'album' && v.stage !== 'songs')) throw new Error('Trop tard');
    const m = v.me[pid];
    if (!m) throw new Error('Tu ne joues pas cette partie');
    return m;
  }
  gain(pid, m, n) {
    m.pts += n;
    const p = this.players.get(pid);
    if (p) p.score += n;
    // trouvé à la dernière seconde : le temps d'en écrire un autre
    const v = this.v, left = v.ends - Date.now();
    if (v.stage === 'songs' && !v.closing && left < MORE_MS && v.more < MORE_MAX) {
      v.more += MORE_MS - left;
      v.ends = Date.now() + MORE_MS;
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.result(), MORE_MS);
    }
  }

  // auto : envoyé pendant la frappe. On ne valide alors que ce qui est juste à la lettre, et jamais le début d'un autre titre.
  guess(pid, id, text, auto) {
    const m = this.mine(pid, id), v = this.v, a = v.album;
    const g = str(String(text || '').replace(/\s+\(?(feat|ft|featuring)\b.*$/i, ''), 100);
    if (!g || m.passed) return {};
    const artist = this.settings.artist.name;
    // « ninho destin » : on accepte aussi avec le nom de l'artiste
    const bare = str((' ' + nrm(g) + ' ').replace(' ' + nrm(artist) + ' ', ' '), 100);
    const tries = bare && bare !== nrm(g) ? [g, bare] : [g];
    const look = (list, titleOf) => { for (const t of tries) { const r = pick(t, list, titleOf); if (r && (!auto || r.d === 0)) return r; } return null; };

    if (v.stage === 'album') {
      if (m.album) return {};
      if (look([a], (x) => x.title)) {
        const left = Math.max(0, v.ends - Date.now()) / v.total;
        m.album = 1 + Math.min(4, Math.floor(left * 5));
        this.gain(pid, m, m.album);
        this.check();
        this.emit(this);
        return { hit: 'album', name: a.title, pts: m.album };
      }
      if (auto) return {};
      const other = pick(g, this.vAlbums.filter((x) => x !== a), (x) => x.title);
      if (other && other.d === 0) return { say: 'Bon album, mais pas celui-là.' };
      if (sq(nrm(g)) === sq(nrm(artist))) return { say: 'Ça, c’est l’artiste. Il faut le nom de l’album.' };
      const num = baseOf(a.title);
      if (num && num === sq(nrm(g))) return { say: 'Presque : lequel ? Il manque le numéro.', close: true };
      return { close: near(g, a.title) };
    }

    const songs = a.tracks.map((t, i) => ({ t, i }));
    const left = songs.filter((x) => !m.t[x.i]);
    const feats = [];
    for (const x of songs) x.t.feats.forEach((name, j) => feats.push({ key: x.i + ':' + j, i: x.i, j, name }));
    const fLeft = feats.filter((x) => !m.f[x.key]);
    if (auto) {
      // « or » est aussi le début de « Or noir » : on attend la touche Entrée
      const q = sq(nrm(g));
      if (q.length < 2) return {};
      const starts = (t) => variants(t).list.some((s) => s !== q && s.startsWith(q));
      if (left.some((x) => starts(x.t.title)) || fLeft.some((x) => starts(x.name))) return { wait: true };
    }
    let song = look(left, (x) => x.t.title);
    // sans numéro, on donne toutes les parties d'un coup ; sinon un bon morceau du titre suffit, s'il n'y a pas d'ambiguïté
    let group = null;
    if (!song && !auto) {
      const q = tries.map((t) => sq(nrm(t)));
      group = left.filter((x) => { const b = baseOf(x.t.title); return b && q.some((t) => b === t || (!/\d/.test(t) && (b.length > 6 && lev(t, b, 2) <= tolOf(b.length) - 1))); });
      if (!group.length) { const l = left.filter((x) => tries.some((t) => partOf(t, x.t.title))); group = l.length === 1 ? l : []; }
      if (group.length) song = { x: group[0], d: 1 };
    }
    const feat = look(fLeft, (x) => x.name);
    // écrit à la lettre dans une autre édition : on ne le confond pas avec un titre voisin
    if (song && song.d > 0 && look(a.extras, (x) => x)?.d === 0) song = null;
    if (song && (!feat || song.d <= feat.d)) {
      const won = group && group.length ? group : [song.x];
      let pts = 0;
      for (const { t, i } of won) { m.t[i] = v.letters || m.heard.includes(i) ? 1 : t.pts; pts += m.t[i]; }
      this.gain(pid, m, pts);
      const out = { hit: 'song', rows: won.map((x) => x.i), name: won.map((x) => x.t.title).join(' et '), pts };
      if (Object.keys(m.t).length === a.tracks.length) { m.full = true; this.gain(pid, m, FULL_BONUS); out.full = FULL_BONUS; }
      this.check();
      this.emit(this);
      return out;
    }
    if (feat) {
      // le même nom peut être sur plusieurs sons : il les remplit tous
      const same = fLeft.filter((x) => sq(nrm(x.name)) === sq(nrm(feat.x.name)));
      for (const x of same) m.f[x.key] = 1;
      this.gain(pid, m, same.length);
      this.check();
      this.emit(this);
      return { hit: 'feat', rows: same.map((x) => x.i), name: feat.x.name, pts: same.length };
    }
    // un son d'une autre édition de l'album : pas demandé, mais juste
    const ex = look(a.extras.filter((x) => !m.x.includes(x)), (x) => x);
    if (ex) {
      m.x.push(ex.x);
      this.gain(pid, m, 1);
      this.emit(this);
      return { hit: 'extra', rows: [], name: ex.x, pts: 1 };
    }
    if (auto) return {};
    if (pick(g, a.extras, (x) => x) || pick(g, songs, (x) => x.t.title) || pick(g, feats, (x) => x.name)) return { say: 'Déjà trouvé.', already: true };
    for (const o of this.vAlbums) if (o !== a) { const r = pick(g, o.tracks, (t) => t.title); if (r && r.d === 0) return { say: 'Bon son, mais pas sur cet album.' }; }
    return { close: left.some((x) => near(g, x.t.title)) || fLeft.some((x) => near(g, x.name)) };
  }

  // la forme d'un titre : la longueur de chaque mot, et sa première lettre une fois l'indice donné
  mask(t, letters) {
    return t.split(/\s+/).map((w) => w.replace(/[^\p{L}\p{N}]/gu, '')).filter(Boolean).slice(0, 9).map((w) => [Math.min(14, [...w].length), letters ? [...w][0].toUpperCase() : '']);
  }

  // écouter un son qu'on n'a pas trouvé : il ne vaut plus que 1 point
  listen(pid, id, i) {
    const m = this.mine(pid, id), t = this.v.album.tracks[i];
    if (this.v.stage !== 'songs' || !t || !t.audio) throw new Error('Son introuvable');
    if (!m.t[i] && !m.heard.includes(i)) { m.heard.push(i); this.emit(this); }
  }

  pass(pid, id) {
    const m = this.mine(pid, id);
    m.passed = true;
    this.check();
    this.emit(this);
  }

  isDone(m) {
    const v = this.v;
    if (m.passed) return true;
    if (v.stage === 'album') return !!m.album;
    return Object.keys(m.t).length === v.album.tracks.length && Object.keys(m.f).length === v.album.tracks.reduce((n, t) => n + t.feats.length, 0);
  }

  check() {
    const v = this.v;
    if (!v || (v.stage !== 'album' && v.stage !== 'songs') || v.closing) return;
    const on = Object.entries(v.me).filter(([id]) => this.players.get(id)?.connected);
    if (!on.length || !on.every(([, m]) => this.isDone(m))) return;
    clearTimeout(this.timer);
    v.closing = true;
    this.timer = setTimeout(() => { v.closing = false; if (v.stage === 'album') this.open(); else this.result(); }, DONE_MS);
  }

  setConnected(id, connected) { super.setConnected(id, connected); this.onPlayersChanged(); }
  onPlayersChanged() { if (this.phase === 'playing') this.check(); }

  scoreList() {
    return [...this.players.values()].map((p) => ({ id: p.id, name: p.name, color: p.color, score: p.score })).sort((a, b) => b.score - a.score);
  }

  // part de la discographie connue : albums, sons et feats
  known(pid) {
    let ok = 0, all = 0;
    for (const v of this.vDone) {
      const m = v.me[pid];
      all += 1 + v.album.tracks.length + v.album.tracks.reduce((n, t) => n + t.feats.length, 0);
      if (m) ok += (m.album ? 1 : 0) + Object.keys(m.t).length + Object.keys(m.f).length;
    }
    return all ? Math.round((100 * ok) / all) : 0;
  }

  stateFor(pid) {
    const st = super.stateFor(pid);
    st.fanSet = { ...this.settings };
    const bd = board.boardOf(this), bp = this.players.get(pid);
    if (bd && bp) {
      st.board = board.view(bd, bp, this.phase === 'playing' ? bp.score : undefined);
      if (this.phase === 'end') { st.board.game = bp.score; st.board.before = (this.bBefore || {})[pid] || 0; }
    }
    const v = this.v;
    if (this.phase === 'playing' && v) {
      const a = v.album, m = v.me[pid] || null, res = v.stage === 'result', shown = v.stage !== 'album';
      const all = Object.entries(v.me);
      st.fan = {
        id: v.id, stage: v.stage, artist: this.settings.artist, index: this.vIndex, total: this.vAlbums.length,
        past: this.vDone.filter((x) => x !== v).map((x) => ({ title: x.album.title, cover: x.album.cover, found: !!(x.me[pid] && x.me[pid].album), n: x.me[pid] ? Object.keys(x.me[pid].t).length : 0, of: x.album.tracks.length })),
        cover: a.cover, year: a.year, title: shown || (m && m.album) ? a.title : null, count: a.tracks.length, clip: v.stage === 'album' || v.stage === 'open' ? v.clip : null, letters: v.letters, mask: v.stage === 'album' ? this.mask(a.title, v.letters) : null,
        endsMs: Math.max(0, v.ends - Date.now()), totalMs: v.total,
        me: m ? { album: m.album, pts: m.pts, passed: m.passed, full: m.full, n: Object.keys(m.t).length, f: Object.keys(m.f).length, x: m.x } : null,
        players: all.map(([id, x]) => ({ id, album: !!x.album, n: Object.keys(x.t).length, f: Object.keys(x.f).length, passed: x.passed, pts: x.pts })),
      };
      if (shown) {
        st.fan.feats = a.tracks.reduce((n, t) => n + t.feats.length, 0);
        st.fan.rows = a.tracks.map((t, i) => ({
          title: res || (m && m.t[i]) ? t.title : null, got: m ? m.t[i] || 0 : 0, mask: res || (m && m.t[i]) ? null : this.mask(t.title, v.letters),
          heard: !!(m && m.heard.includes(i)), audio: v.stage === 'open' ? null : t.audio,
          feats: t.feats.map((name, j) => ({ name: res || (m && m.f[i + ':' + j]) ? name : null, got: !!(m && m.f[i + ':' + j]) })),
          by: all.length > 1 ? all.filter(([, x]) => x.t[i]).map(([id]) => id) : [],
        }));
      }
      st.scores = this.scoreList();
    }
    if (this.phase === 'end') {
      st.scores = this.scoreList().map((s) => ({ ...s, known: this.known(s.id) }));
      st.fanEnd = {
        artist: this.settings.artist, suite: this.vSuite,
        albums: this.vDone.map(({ album: a, me }) => ({
          title: a.title, cover: a.cover, year: a.year,
          by: Object.keys(me).filter((id) => me[id].album),
          tracks: a.tracks.map((t, i) => ({ title: t.title, audio: t.audio, by: Object.keys(me).filter((id) => me[id].t[i]), feats: t.feats.map((name, j) => ({ name, by: Object.keys(me).filter((id) => me[id].f[i + ':' + j]) })) })),
        })),
      };
    }
    return st;
  }
}

module.exports = { FanRoom, distance, near, partOf, baseOf, cleanAlbums };
