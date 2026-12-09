'use strict';
// Écrans des autres jeux : « C'est le son de qui ? », « Classement à l'aveugle » et « 1 seconde ».
// Les briques communes (S, L, Player, Backdrop, call, h, img…) viennent de app.js.

const MODES = {
  tournoi: { label: 'HitVersus' },
  qui: { label: "C'est le son de qui ?" },
  aveugle: { label: "Classement à l'aveugle" },
  seconde: { label: '1 seconde' },
};

// Barre de temps qui se vide (repart au bon endroit si l'écran est redessiné)
function timeBar(endsMs, totalMs) {
  const done = Math.max(0, totalMs - endsMs);
  return `<div class="tbar"><i style="animation-duration:${totalMs}ms;animation-delay:-${done}ms"></i></div>`;
}

const dot = (p) => `<span class="who" style="--c:${p.color}"><i></i>${h(p.name)}</span>`;

// =====================================================================
// Salon : réglages propres aux deux jeux
// =====================================================================
function howToPlaylists() {
  return `
  <details class="howto">
    <summary>Comment ajouter mes propres sons ?</summary>
    <ol>
      <li><b>Spotify :</b> ouvre ta playlist, appuie sur les trois points, puis Partager et Copier le lien. Colle-le ici. La playlist doit être publique.</li>
      <li><b>Deezer :</b> ouvre ta playlist, Partager, puis Copier le lien.</li>
      <li><b>Tes sons les plus écoutés :</b> une appli comme Stats for Spotify peut créer une playlist de ton top. Colle ensuite son lien ici.</li>
    </ol>
  </details>`;
}

function whoRoundsPicker(host) {
  const cur = S.whoRounds || 15;
  return `<div class="seg rounds">${[10, 15, 20, 30].map((n) => `
    <button class="${n === cur ? 'on' : ''}" data-rounds="${n}" ${host ? '' : 'disabled'}>${n} sons</button>`).join('')}</div>
    <p class="help">Environ ${Math.round((cur * 32) / 60)} minutes.${host ? '' : " C'est le maître du jeu qui choisit."}</p>`;
}

function secCountPicker(host) {
  const cur = S.secCount || 10;
  return `<div class="seg rounds">${[10, 15, 20].map((n) => `
    <button class="${n === cur ? 'on' : ''}" data-rounds="${n}" ${host ? '' : 'disabled'}>${n} sons</button>`).join('')}</div>
    <p class="help">Environ ${Math.max(2, Math.round((cur * 18) / 60))} minutes.${host ? '' : " C'est le maître du jeu qui choisit."}</p>`;
}

// Intrus : des sons connus qui ne sont dans la playlist de personne (choisis par le navigateur du maître du jeu)
async function loadDecoys() {
  try {
    const data = await Presets.random();
    return data.tracks.slice(0, 120);
  } catch {
    return [];
  }
}

// =====================================================================
// C'est le son de qui ?
// =====================================================================
function renderWho() {
  const w = S.who;
  if (!w) return;
  Backdrop.set(w.song.cover);
  const first = L.whoId !== w.id;
  if (first) {
    L.whoId = w.id;
    Player.play(w.song.key, w.totalMs + 4000, null, 6);
  }
  // tout le monde répond, toi compris : le son est peut-être dans ta playlist sans que tu le saches
  const choices = S.players;
  const res = w.status === 'result';
  const answered = new Set(w.answered);

  let body;
  if (res) {
    const owners = (w.owners || []).map(playerById).filter(Boolean);
    body = `
      <p class="who-verdict">${owners.length ? `C'était le son de ${owners.map(dot).join(' et ')}` : '<b>Intrus !</b> Ce son n’était dans la playlist de personne.'}</p>
      <ul class="who-answers">
        ${w.voters.map((id) => {
          const p = playerById(id);
          if (!p) return '';
          const g = w.guesses[id];
          const gp = g === 'intrus' ? { name: 'Intrus', color: '#888' } : playerById(g);
          const ok = owners.length ? (w.owners || []).includes(g) : g === 'intrus';
          const isOwner = (w.owners || []).includes(id);
          // les points du propriétaire (sons piégés) sont affichés sur sa ligne à part
          const pts = ok ? 2 : 0;
          const said = !g ? "n'a pas répondu" : g === id ? 'a dit « c’est à moi »' : `a dit ${h(gp ? gp.name : '?')}`;
          return `<li class="${ok ? 'ok' : 'ko'}">${dot(p)}<span class="dim">${said}${isOwner && !ok && g ? ', sans reconnaître son propre son' : ''}</span><b>${pts ? '+' + pts : ''}</b></li>`;
        }).join('')}
        ${owners.map((o) => {
          const trap = ((w.points || {})[o.id] || 0) - ((w.owners || []).includes(w.guesses[o.id]) ? 2 : 0);
          return trap > 0 ? `<li class="ok">${dot(o)}<span class="dim">a piégé ${trap} joueur${trap > 1 ? 's' : ''}</span><b>+${trap}</b></li>` : '';
        }).join('')}
      </ul>`;
  } else {
    body = `
      <p class="who-ask">${w.myGuess ? 'Réponse envoyée. Tu peux encore changer d’avis.' : 'À qui est ce son ?'}</p>
      <div class="who-choices">
        ${choices.map((p) => `<button class="who-btn ${w.myGuess === p.id ? 'on' : ''}" data-guess="${h(p.id)}" style="--c:${p.color}"><i></i>${p.id === S.you ? 'Moi' : h(p.name)}</button>`).join('')}
        ${w.hasDecoys ? `<button class="who-btn intrus ${w.myGuess === 'intrus' ? 'on' : ''}" data-guess="intrus" style="--c:#9a9a9a"><i></i>Intrus</button>` : ''}
      </div>`;
  }

  $app.innerHTML = `
  <section class="whogame">
    <div class="who-top">
      <p class="dim">Son ${w.index + 1} sur ${w.total}</p>
      ${res ? '' : timeBar(w.endsMs, w.totalMs)}
    </div>
    <div class="who-main">
      <div class="who-song">
        <div class="art"><img src="${img(w.song.cover)}" alt="" onerror="this.src='${PH}'" /></div>
        <h1 class="big who-title">${h(w.song.title)}</h1>
        <p class="artist">${h(w.song.artist)}</p>
      </div>
      <div class="who-side">
        ${body}
        <ul class="who-scores">
          ${(S.scores || []).map((s) => {
            const p = playerById(s.id) || s;
            const waiting = !res && w.voters.includes(s.id) && !answered.has(s.id);
            return `<li>${dot(p)}<span class="dim small">${res || !w.voters.includes(s.id) ? '' : waiting ? 'cherche…' : 'a répondu'}</span><b>${s.score}</b></li>`;
          }).join('')}
        </ul>
      </div>
    </div>
  </section>`;
  $app.querySelectorAll('[data-guess]').forEach((b) => (b.onclick = async () => {
    const r = await call('guess', { id: w.id, target: b.dataset.guess });
    if (r.error) toast(r.error, 'error');
  }));
}

function renderWhoEnd() {
  const E = S.whoEnd || {};
  const scores = S.scores || [];
  const top = scores[0];
  Backdrop.set(E.tricky ? E.tricky.song.cover : null);
  if (L.endFor !== S.code + 'qui') { L.endFor = S.code + 'qui'; Player.stop(); confetti(); }
  $app.innerHTML = `
  <section class="mode-end">
    <p class="kicker">C'est le son de qui ?</p>
    <h1 class="mega">${top ? h(top.name) : ''}</h1>
    <p class="lede">${top ? `connaît le mieux vos goûts, avec ${top.score} points.` : ''}</p>
    <ol class="end-scores">
      ${scores.map((s, i) => `<li><span class="rk">${i + 1}</span>${dot(playerById(s.id) || s)}<b>${s.score} pts</b></li>`).join('')}
    </ol>
    ${E.tricky ? `
    <div class="tricky">
      <img src="${img(E.tricky.song.cover)}" alt="" />
      <div><p class="dim">Le son le plus piégeux</p><h2 class="h2">${h(E.tricky.song.title)}</h2>
      <p class="dim">${h(E.tricky.song.artist)}, de ${E.tricky.owners.map((id) => playerById(id)).filter(Boolean).map(dot).join(' et ')} : ${E.tricky.fooled} joueur${E.tricky.fooled > 1 ? 's' : ''} piégé${E.tricky.fooled > 1 ? 's' : ''}</p></div>
    </div>` : ''}
    <h2 class="h2" style="margin-top:40px">Tous les sons de la partie</h2>
    <ul class="whose">
      ${(E.songs || []).map((s) => `<li><img src="${img(s.cover)}" alt="" /><div class="ellipsis"><b>${h(s.title)}</b><span class="dim">${h(s.artist)}</span></div><span>${s.owners.length ? s.owners.map((id) => playerById(id)).filter(Boolean).map(dot).join(' ') : '<span class="dim">Intrus</span>'}</span></li>`).join('')}
    </ul>
    <div class="end-actions">
      ${isHost() ? '<button class="pill" id="again">Rejouer</button>' : '<span class="dim">Le maître du jeu peut relancer une partie.</span>'}
      <button class="pill ghost" id="quit">Accueil</button>
    </div>
  </section>`;
  bindModeEnd();
}

// =====================================================================
// Classement à l'aveugle
// =====================================================================
function renderBlind() {
  const b = S.blind;
  if (!b) return;
  Backdrop.set(b.song.cover);
  const key = b.index + ':' + b.song.key;
  if (L.blindKey !== key) {
    L.blindKey = key;
    Player.play(b.song.key, b.totalMs + 4000, null, 8);
  }
  const placed = b.mySlot != null;
  const others = S.players.filter((p) => p.id !== S.you && b.playing.includes(p.id));
  $app.innerHTML = `
  <section class="blind">
    <div class="who-top">
      <p class="dim">Son ${b.index + 1} sur ${b.total}${S.preset ? ' · ' + h(S.preset.name) : ''}</p>
      ${timeBar(b.endsMs, b.totalMs)}
    </div>
    <div class="blind-main">
      <div class="who-song">
        <div class="art"><img src="${img(b.song.cover)}" alt="" onerror="this.src='${PH}'" /></div>
        <h1 class="big who-title">${h(b.song.title)}</h1>
        <p class="artist">${h(b.song.artist)}</p>
        <p class="blind-hint">${placed ? (others.some((p) => !b.placed.includes(p.id)) ? 'Placé ! On attend les autres…' : 'Placé !') : 'Choisis sa place. Impossible de la changer ensuite, et tu ne sais pas ce qui arrive après.'}</p>
        ${others.length ? `<p class="blind-others">${others.map((p) => `<span class="who ${b.placed.includes(p.id) ? '' : 'wait'}" style="--c:${p.color}"><i></i>${h(p.name)}</span>`).join('')}</p>` : ''}
      </div>
      <ol class="slots">
        ${b.myBoard.map((s, i) => s
          ? `<li class="slot full ${b.mySlot === i ? 'new' : ''}"><span class="rk">${i + 1}</span><img src="${img(s.cover)}" alt="" /><span class="ellipsis"><b>${h(s.title)}</b><small>${h(s.artist)}</small></span></li>`
          : `<li class="slot"><span class="rk">${i + 1}</span>${placed ? '<span class="dim small">libre</span>' : `<button class="place" data-slot="${i}">Placer ici</button>`}</li>`).join('')}
      </ol>
    </div>
  </section>`;
  $app.querySelectorAll('[data-slot]').forEach((btn) => (btn.onclick = async () => {
    $app.querySelectorAll('[data-slot]').forEach((x) => (x.disabled = true));
    const r = await call('place', { slot: +btn.dataset.slot });
    if (r.error) { toast(r.error, 'error'); renderBlind(); }
  }));
}

function renderBlindEnd() {
  const E = S.blindEnd || { boards: [], pairs: [], order: [] };
  const mine = E.boards.find((x) => x.id === S.you) || E.boards[0];
  const rest = E.boards.filter((x) => x !== mine);
  Backdrop.set(mine && mine.board[0] && mine.board[0].cover);
  if (L.endFor !== S.code + 'aveugle') {
    L.endFor = S.code + 'aveugle';
    confetti();
    if (mine && mine.board[0]) Player.play(mine.board[0].key, 30000, null, 0);
  }
  const col = (bd, big) => `
    <div class="bcol ${big ? 'mine' : ''}">
      <h2 class="h2">${big ? 'Ton classement' : dot(bd)}</h2>
      <ol>${bd.board.map((s, i) => `<li><span class="rk">${i + 1}</span><img src="${img(s && s.cover)}" alt="" /><span class="ellipsis"><b>${h(s ? s.title : '')}</b><small>${h(s ? s.artist : '')}</small></span></li>`).join('')}</ol>
    </div>`;
  const name = (id) => (playerById(id) || { name: '?' }).name;
  $app.innerHTML = `
  <section class="mode-end">
    <p class="kicker">Classement à l'aveugle${S.preset ? ' · ' + h(S.preset.name) : ''}</p>
    ${E.pairs.length ? `<div class="agree">${E.pairs.map((p) => `<p><b>${p.pct} %</b> d'accord entre ${h(name(p.a))} et ${h(name(p.b))}</p>`).join('')}</div>` : ''}
    <div class="bcols">${mine ? col(mine, true) : ''}${rest.map((x) => col(x, false)).join('')}</div>
    <details class="howto"><summary>L'ordre dans lequel les sons sont arrivés</summary>
      <ol>${E.order.map((s) => `<li>${h(s.title)} <span class="dim">· ${h(s.artist)}</span></li>`).join('')}</ol>
    </details>
    <div class="end-actions">
      ${isHost() ? '<button class="pill" id="again">Rejouer</button>' : '<span class="dim">Le maître du jeu peut relancer une partie.</span>'}
      <button class="pill ghost" id="quit">Accueil</button>
    </div>
  </section>`;
  bindModeEnd();
}

function bindModeEnd() {
  const again = document.getElementById('again');
  if (again) again.onclick = () => call('lobby');
  const rp = document.getElementById('replay');
  if (rp) rp.onclick = () => replay(rp);
  const quit = document.getElementById('quit');
  if (quit) quit.onclick = () => leave();
}

// =====================================================================
// 1 seconde
// =====================================================================
// Lecteur d'extrait précis : joue exactement « sec » secondes à partir de « offset », puis coupe net.
const Snip = {
  token: null,
  playing: false,
  async play(key, offset, sec) {
    if (!key) return;
    const token = {};
    this.token = token;
    Player.stop();
    const src = Player.get(key);
    const a = Player.touch ? Player.getMain() : src;
    await Player.ensureSrc(key, src);
    if (this.token !== token) return;
    if (a !== src && a.src !== src.src) a.src = src.src;
    a.volume = volume;
    Player.cur = a;
    Player.curKey = key;
    // on attend que le fichier soit prêt et placé au bon endroit avant de lancer : la seconde doit être entière
    if (a.readyState < 1) await new Promise((res) => { a.addEventListener('loadedmetadata', res, { once: true }); setTimeout(res, 4000); });
    if (this.token !== token) return;
    let from = offset;
    if (isFinite(a.duration) && a.duration > 0 && from + sec > a.duration) from = Math.max(0, a.duration - sec);
    try { a.currentTime = from; } catch {}
    if (a.seeking || a.readyState < 3) await new Promise((res) => { const done = () => res(); a.addEventListener('canplay', done, { once: true }); a.addEventListener('seeked', done, { once: true }); setTimeout(res, 2500); });
    if (this.token !== token) return;
    try { await a.play(); } catch (e) { if (e.name === 'NotAllowedError') showUnlock(); return; }
    if (this.token !== token) return;
    // la durée se compte depuis la position réelle de départ (le navigateur ne se place pas toujours pile)
    const startPos = a.currentTime;
    const end = startPos + sec;
    const startedAt = performance.now();
    this.playing = true;
    secProgress(0, sec);
    // coupe pile à la fin : selon la position du son, ou selon l'horloge si le son avance mal.
    // Un minuteur fait la coupure (les animations peuvent être ralenties par le navigateur), l'anneau suit à part.
    let over = false;
    const check = () => {
      if (over) return true;
      if (this.token !== token) { over = true; clearInterval(iv); return true; }
      const t = a.currentTime;
      const elapsed = (performance.now() - startedAt) / 1000;
      if (t >= end || elapsed >= sec + 0.05 || a.paused) {
        over = true;
        clearInterval(iv);
        a.pause();
        this.playing = false;
        secProgress(1, sec, true);
        return true;
      }
      return false;
    };
    const iv = setInterval(check, 20);
    const tick = () => {
      if (check()) return;
      const elapsed = (performance.now() - startedAt) / 1000;
      secProgress(Math.min(1, Math.max(a.currentTime - startPos, elapsed) / sec), sec);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  },
  stop() {
    this.token = null;
    this.playing = false;
    Player.stop();
  },
};

// barre de l'extrait : 10 cases (une par seconde), la lecture avance sur les cases débloquées
function secProgress(f, sec, done) {
  const el = document.getElementById('secStrip');
  if (!el) return;
  const max = Number(el.dataset.max) || 10;
  el.style.setProperty('--p', done ? 0 : (f * sec) / max);
  el.classList.toggle('on', !done);
}

const secPts = (sec) => Math.max(2, 22 - 2 * sec);

// petits sons de jeu, fabriqués à la volée (rien à télécharger)
const Sfx = {
  ctx: null,
  get() {
    try {
      if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (this.ctx.state === 'suspended') this.ctx.resume();
    } catch { return null; }
    return this.ctx;
  },
  tone(freq, start, dur, type, gain, slideTo) {
    const c = this.get();
    if (!c) return;
    const o = c.createOscillator();
    const g = c.createGain();
    const t = c.currentTime + start;
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const v = Math.max(0.0001, gain * (typeof volume === 'number' ? volume : 0.8));
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(c.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  },
  ok() { this.tone(784, 0, 0.14, 'triangle', 0.22); this.tone(1175, 0.09, 0.26, 'triangle', 0.22); },
  ko() { this.tone(220, 0, 0.2, 'square', 0.06, 140); },
  close() { this.tone(523, 0, 0.12, 'triangle', 0.14); },
};

// éclair de couleur sur tout l'écran (rouge si faux, vert si juste)
function secFlash(kind) {
  const el = document.createElement('div');
  el.className = 'sec-flash ' + kind;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 700);
}

function secPlayers(q, res) {
  const byId = Object.fromEntries(q.players.map((x) => [x.id, x]));
  return `<ul class="sec-list">${(S.scores || []).map((sc) => {
    const p = playerById(sc.id) || sc;
    const x = byId[sc.id];
    const st = !x ? '' : x.found ? `<span class="ok">✓ trouvé en ${x.sec} s${x.first ? ', le premier' : ''}</span>` : x.passed ? '<span class="dim">a passé</span>' : res ? '<span class="dim">pas trouvé</span>' : `<span class="dim">cherche… ${x.sec > 1 ? `(${x.sec} s)` : ''}</span>`;
    return `<li>${dot(p)}<span class="small">${st}</span><b>${sc.score}${x && x.found && res ? ` <small class="ok">+${x.pts}</small>` : ''}</b></li>`;
  }).join('')}</ul>`;
}

function renderSecond() {
  const q = S.sec;
  if (!q) return;
  const view = q.id + ':' + q.status;
  const me = q.me || { sec: 1, found: false, passed: false };
  // préchargement : le son en cours et le suivant
  Player.preload([q.audio, q.nextAudio].filter(Boolean));

  // même manche, même étape : on met juste à jour les infos qui bougent (la barre de saisie ne bouge pas)
  if (L.secView === view && document.getElementById('secGame')) return secPatch(q, me);
  L.secView = view;

  if (q.status === 'reveal') {
    Snip.stop();
    Backdrop.set(q.song.cover);
    Player.play(q.audio, 5000, null, q.offset);
    $app.innerHTML = `
    <section class="secgame sec-answer" id="secGame">
      <div class="who-top"><p class="dim">Son ${q.index + 1} sur ${q.total}</p></div>
      <div class="sec-reveal">
        <img class="sec-cover" src="${img(q.song.cover)}" alt="" onerror="this.src='${PH}'" />
        <div>
          <p class="dim">${me.found ? `Bien joué, trouvé en ${me.sec} s · +${me.pts} points` : 'C’était'}</p>
          <h1 class="big">${h(q.song.title)}</h1>
          <p class="artist">${h(q.song.artist)}</p>
          ${q.players.length > 1 ? secPlayers(q, true) : ''}
          <p class="dim small">${q.index + 1 < q.total ? 'Son suivant dans un instant…' : 'Résultats dans un instant…'}</p>
        </div>
      </div>
    </section>`;
    return;
  }

  Backdrop.set(null);
  $app.innerHTML = `
  <section class="secgame" id="secGame">
    <div class="who-top">
      <p class="dim">Son ${q.index + 1} sur ${q.total}${S.preset ? ' · ' + h(S.preset.name) : ''}</p>
      <div id="secBar"></div>
    </div>
    <div class="sec-main">
      <div class="sec-head">
        <span class="sec-num" id="secNum">${me.sec}<small>s</small></span>
        <span class="sec-sub" id="secSub">vaut ${secPts(me.sec)} pts</span>
      </div>
      <button class="sec-strip" id="secStrip" data-max="${q.max}" type="button" aria-label="Réécouter l'extrait">
        ${Array.from({ length: q.max }, (_, i) => `<span class="${i < me.sec ? 'on' : ''}"></span>`).join('')}
        <i class="sec-head-play"></i>
      </button>
      <div class="sec-tools" id="secTools">
        <button class="pill ghost" id="secReplay" type="button">▶ Réécouter</button>
        <button class="pill" id="secMore" type="button">+1 s</button>
      </div>
      <form class="sec-form" id="secForm" autocomplete="off">
        <input class="field" id="secInput" maxlength="80" placeholder="Tape le titre du son…" aria-label="Titre du son" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="send" />
        <button class="pill" type="submit">OK</button>
      </form>
      <p class="sec-fb" id="secFb" aria-live="polite"></p>
      <button class="textbtn sec-pass" id="secPass" type="button">Je passe</button>
      <div id="secPlayers"></div>
    </div>
  </section>`;

  const input = document.getElementById('secInput');
  const form = document.getElementById('secForm');
  const fb = (txt, cls) => {
    const el = document.getElementById('secFb');
    if (!el) return;
    el.textContent = txt;
    el.className = 'sec-fb ' + (cls || '');
    void el.offsetWidth; // relance l'animation même si le message est le même
    el.classList.add('pop');
  };
  const replay = () => { const m = (S.sec && S.sec.me) || me; Snip.play(q.audio, q.offset, m.sec); input.focus({ preventScroll: true }); };
  document.getElementById('secStrip').onclick = replay;
  document.getElementById('secReplay').onclick = replay;
  document.getElementById('secMore').onclick = async () => {
    const r = await call('sExtend', { id: q.id });
    if (r.error) return toast(r.error, 'error');
    Snip.play(q.audio, q.offset, r.sec);
    input.focus({ preventScroll: true });
  };
  document.getElementById('secPass').onclick = async () => {
    const r = await call('sPass', { id: q.id });
    if (r.error) toast(r.error, 'error');
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    Sfx.get(); // le son du jeu se débloque sur ce geste
    const r = await call('sGuess', { id: q.id, text });
    if (r.error) return fb(r.error, 'ko');
    form.classList.remove('shake', 'good', 'near');
    void form.offsetWidth;
    if (r.result === 'ok') {
      Sfx.ok();
      secFlash('ok');
      form.classList.add('good');
      fb(`Trouvé ! +${r.pts} points`, 'ok');
      return;
    }
    if (r.result === 'close') {
      // presque : on garde le texte pour corriger l'orthographe
      Sfx.close();
      form.classList.add('near');
      fb('Presque ! Vérifie l’orthographe.', 'close');
      return;
    }
    // faux : le texte s'efface, petit bruit, ça tremble et ça rougit
    Sfx.ko();
    secFlash('ko');
    form.classList.add('shake');
    input.value = '';
    fb(r.result === 'artist' ? 'C’est l’artiste ! Il faut le titre du son.' : 'Non, essaie encore.', r.result === 'artist' ? 'close' : 'ko');
  };

  // l'extrait part tout de suite, pas de décompte
  L.secStartAt = 0;
  clearInterval(L.secCount);
  if (!me.found && !me.passed) Snip.play(q.audio, q.offset, me.sec);
  document.getElementById('secBar').innerHTML = timeBar(q.endsMs, q.totalMs);
  if (Player.touch) input.focus({ preventScroll: true }); else input.focus();
  secPatch(q, me);
}

// mise à jour sans redessiner (on garde ce qui est tapé dans la barre)
function secPatch(q, me) {
  const done = me.found || me.passed;
  const num = document.getElementById('secNum');
  if (num) num.innerHTML = `${me.sec}<small>s</small>`;
  const sub = document.getElementById('secSub');
  if (sub) sub.textContent = me.found ? `+${me.pts} points` : me.passed ? 'Passé' : `vaut ${secPts(me.sec)} pts`;
  const strip = document.getElementById('secStrip');
  if (strip) [...strip.querySelectorAll('span')].forEach((x, i) => x.classList.toggle('on', i < me.sec));
  const more = document.getElementById('secMore');
  if (more) {
    more.disabled = done || me.sec >= q.max;
    more.textContent = me.sec >= q.max ? 'Maximum' : `+1 s · ${secPts(me.sec + 1)} pts`;
  }
  const form = document.getElementById('secForm');
  if (form) form.classList.toggle('hidden', done);
  const pass = document.getElementById('secPass');
  if (pass) pass.classList.toggle('hidden', done);
  if (me.found) { const fbEl = document.getElementById('secFb'); if (fbEl && !fbEl.classList.contains('ok')) { fbEl.textContent = `Trouvé ! +${me.pts} points`; fbEl.className = 'sec-fb ok'; } }
  const wait = q.players.filter((x) => !x.found && !x.passed && x.id !== S.you).length;
  if (done) {
    const fbEl = document.getElementById('secFb');
    if (fbEl && me.passed) { fbEl.textContent = wait ? 'On attend les autres…' : ''; fbEl.className = 'sec-fb'; }
    else if (fbEl && me.found && wait) fbEl.textContent = `Trouvé ! +${me.pts} points. On attend les autres…`;
  }
  const pl = document.getElementById('secPlayers');
  if (pl) pl.innerHTML = q.players.length > 1 || (S.scores || []).length > 1 ? secPlayers(q, false) : '';
}

function renderSecondEnd() {
  const E = S.secEnd || { songs: [] };
  const scores = S.scores || [];
  const top = scores[0];
  const multi = scores.length > 1;
  Snip.stop();
  const found = (sid) => E.songs.filter((s) => (s.results.find((r) => r.id === sid) || {}).found).length;
  const meId = S.you;
  Backdrop.set(E.songs[0] && E.songs[0].cover);
  if (L.endFor !== S.code + 'seconde') { L.endFor = S.code + 'seconde'; confetti(); }
  $app.innerHTML = `
  <section class="mode-end">
    <p class="kicker">1 seconde${S.preset ? ' · ' + h(S.preset.name) : ''}</p>
    <h1 class="mega">${multi ? h(top.name) : `${top ? top.score : 0} points`}</h1>
    <p class="lede">${multi ? `a la meilleure oreille, avec ${top.score} points.` : `${found(meId)} son${found(meId) > 1 ? 's' : ''} trouvé${found(meId) > 1 ? 's' : ''} sur ${E.songs.length}.`}</p>
    ${multi ? `<ol class="end-scores">
      ${scores.map((s, i) => `<li><span class="rk">${i + 1}</span>${dot(playerById(s.id) || s)}<span class="dim small">${found(s.id)}/${E.songs.length} trouvés</span><b>${s.score} pts</b></li>`).join('')}
    </ol>` : ''}
    <h2 class="h2" style="margin-top:36px">Les sons de la partie</h2>
    <ul class="whose sec-songs">
      ${E.songs.map((s) => `<li><img src="${img(s.cover)}" alt="" /><div class="ellipsis"><b>${h(s.title)}</b><span class="dim">${h(s.artist)}</span></div><span class="sec-res">${s.results.map((r) => {
        const p = playerById(r.id) || { name: '?', color: '#888' };
        return `<span class="who ${r.found ? '' : 'miss'}" style="--c:${p.color}" title="${h(p.name)}"><i></i>${multi ? h(p.name) + ' ' : ''}${r.found ? `${r.sec} s` : '✗'}</span>`;
      }).join('')}</span></li>`).join('')}
    </ul>
    <div class="end-actions">
      ${isHost() ? '<button class="pill" id="again">Rejouer</button>' : '<span class="dim">Le maître du jeu peut relancer une partie.</span>'}
      <button class="pill ghost" id="quit">Accueil</button>
    </div>
  </section>`;
  bindModeEnd();
}
