'use strict';
// Écrans de « Vrai fan » : trouver les albums d'un artiste, puis les sons et les feats de chaque album.
// La discographie vient de disco.js ; les briques communes viennent de app.js, fx.js, modes.js et board.js.

const Fan = {
  list: null, // artistes proposés, par style
  async showcase() {
    if (!this.list) { this.list = fetch('/api/artistes').then((r) => r.json()); this.list.catch(() => { this.list = null; }); }
    return this.list;
  },
  // l'artiste du jour : le même pour tout le monde
  async daily() {
    const all = (await this.showcase()).flatMap((x) => x.artists);
    return all[(Math.floor((Date.now() + 3600e3) / 864e5) * 11) % all.length];
  },
  // le maître du jeu lit la discographie dès que l'artiste est choisi : la partie démarre sans attendre
  state: null, // { key, n, done }
  prepare() {
    const s = S && S.fanSet;
    if (!s || !s.artist || !isHost()) return;
    const key = s.artist.id + ':' + s.albums;
    if (this.state && this.state.key === key) return;
    const st = (this.state = { key, n: 0, done: false });
    Disco.albums(s.artist, s.albums).then((l) => { st.n = l.length; st.done = true; }, () => { st.done = true; this.state = null; toast('Deezer ne répond pas, réessaie dans un instant', 'error'); })
      .finally(() => { if (this.state === st && S && S.phase === 'lobby' && S.mode === 'fan') this.status(); });
  },
  status() {
    const el = document.getElementById('fanStatus'), st = this.state, s = S.fanSet, go = document.getElementById('start');
    if (!el || !s.artist) return;
    const short = st && st.done && st.n < 2;
    el.className = 'help ' + (short ? 'warn' : '');
    el.innerHTML = !isHost() ? '' : !st || !st.done ? '<span class="spinner"></span> On ouvre sa discographie…' : short ? 'Pas assez d’albums pour jouer avec cet artiste. Choisis-en un autre.' : `${st.n} albums prêts${st.n < s.albums ? ', c’est tout ce qu’on a trouvé pour lui' : ''}.`;
    if (go) go.disabled = short;
  },
  async pick(a) {
    const r = await call('settings', { fan: { artist: { id: String(a.id), name: a.name, picture: a.picture || a.picture_big || a.picture_medium || null } } });
    if (r.error) toast(r.error, 'error');
  },
};

// ---------- Salon ----------
function fanPicker(host) {
  const s = S.fanSet || { albums: 3, time: 60 }, a = s.artist;
  const seg = (key, vals, unit) => `<div class="seg rounds n3">${vals.map((v) => `<button class="${s[key] === v ? 'on' : ''}" data-fan="${key}" data-v="${v}" ${host ? '' : 'disabled'}>${v}${unit}</button>`).join('')}</div>`;
  return `
    <div class="panel-block fan-pick">
      ${a ? `<div class="fan-chosen"><img src="${img(a.picture)}" alt="" onerror="this.src='${PH}'" /><div><p class="dim">L'artiste</p><h2 class="big">${h(a.name)}</h2><p class="help" id="fanStatus"></p></div></div>` : `<h2 class="h2">${host ? 'Choisis l’artiste' : 'Le maître du jeu choisit l’artiste'}</h2>`}
      ${host ? `<div class="artist-pick"><input class="field" id="fanQ" placeholder="${a ? 'Changer d’artiste' : 'Tape un nom : Damso, Rihanna…'}" autocomplete="off" aria-label="Chercher un artiste" /><div class="suggest" id="fanSuggest"></div></div>
      <div class="fan-chips" id="fanChips"></div>` : ''}
    </div>
    <div class="panel-block"><h2 class="h2">Albums à trouver</h2>${seg('albums', [3, 5, 8], '')}</div>
    <div class="panel-block"><h2 class="h2">Temps par album pour citer les sons</h2>${seg('time', [45, 60, 90], ' s')}
      ${S.players.length === 1 && (s.albums !== 3 || s.time > 60) ? '<p class="help">Le classement se joue sur 3 albums, à 60 s au plus.</p>' : ''}</div>
    ${host ? '' : '<p class="help">C\'est le maître du jeu qui choisit.</p>'}`;
}
function bindFanPicker(keep) {
  $app.querySelectorAll('[data-fan]').forEach((b) => (b.onclick = () => call('settings', { fan: { [b.dataset.fan]: +b.dataset.v } })));
  const q = document.getElementById('fanQ'), box = document.getElementById('fanSuggest');
  if (!q) return;
  if (keep) { q.value = keep.v; if (keep.f) q.focus(); }
  let list = [], timer = null;
  const go = (a) => { if (!a) return; list = []; q.value = ''; q.blur(); Fan.pick(a); };
  const draw = () => {
    box.innerHTML = list.map((a, i) => `<button class="sg" data-i="${i}" type="button"><img src="${img(a.picture)}" alt="" /><span><b>${h(a.name)}</b></span></button>`).join('');
    box.classList.toggle('open', list.length > 0 && document.activeElement === q);
    box.querySelectorAll('.sg').forEach((b) => (b.onmousedown = (e) => { e.preventDefault(); go(list[+b.dataset.i]); }));
  };
  const look = async (v) => { try { const r = await Feat.search(v); if (q.isConnected && q.value.trim() === v) { list = r; draw(); } return r; } catch { return []; } };
  q.oninput = () => { clearTimeout(timer); const v = q.value.trim(); if (v.length < 2) { list = []; return draw(); } timer = setTimeout(() => look(v), 200); };
  q.onfocus = draw;
  q.onblur = () => setTimeout(() => box.classList.remove('open'), 150);
  q.onkeydown = async (e) => { if (e.key !== 'Enter') return; e.preventDefault(); clearTimeout(timer); const v = q.value.trim(); if (v.length > 1) go(list[0] || (await look(v))[0]); };
  if (L.focusArtist) { L.focusArtist = false; q.focus(); }
  // quelques idées, d'un seul geste
  Fan.showcase().then((g) => {
    const el = document.getElementById('fanChips');
    if (!el) return;
    if (!L.fanIdeas) L.fanIdeas = g.flatMap((x) => [...x.artists].sort(() => Math.random() - 0.5).slice(0, x.style === 'us' ? 2 : 3));
    el.innerHTML = L.fanIdeas.map((a, i) => `<button class="ft-chip" type="button" data-i="${i}"><img src="${img(a.picture)}" alt="" /><b>${h(a.name)}</b></button>`).join('');
    el.querySelectorAll('.ft-chip').forEach((b) => (b.onclick = () => Fan.pick(L.fanIdeas[+b.dataset.i])));
  }).catch(() => {});
}

// ---------- Accueil ----------
function fanHome() {
  return `
  <section class="presets mode-info">
    <div class="steps">
      <div><b>L'album</b><p>Une pochette floue, un extrait. Trouve le nom de l'album : plus tu es rapide, plus ça rapporte, de 5 à 1 point.</p></div>
      <div><b>Les sons</b><p>L'album s'ouvre. Cite tous les titres dont tu te souviens. Les moins connus valent jusqu'à 3 points.</p></div>
      <div><b>Les feats</b><p>Et les invités : 1 point par nom. Bloqué ? Écoute le son, mais il ne vaudra plus qu'1 point.</p></div>
    </div>
    <button class="daily" id="fanDaily" type="button">
      <img class="daily-img" id="fanDailyImg" alt="" />
      <span class="daily-text">
        <span class="daily-kicker">Artiste du jour</span>
        <span class="mega daily-name" id="fanDailyName">&nbsp;</span>
        <span class="lede">Tu connais vraiment ses albums ? Un nouvel artiste chaque jour.</span>
        <span class="pill daily-go">Jouer cet artiste</span>
      </span>
    </button>
    <button class="random own-artist" id="fanOwn" type="button">
      <span class="dice" aria-hidden="true">♫</span>
      <span class="random-text"><b>N'importe quel artiste</b><span class="dim">Tape son nom dans le salon : ses albums sont chargés tout seuls. De 1 à 10 joueurs, chacun sur son téléphone.</span></span>
      <span class="pill ghost random-go">Choisir un artiste</span>
    </button>
    <div id="fanBoard"></div>
    <div id="fanCards"></div>
  </section>`;
}
function bindFanHome(create) {
  const play = async (a) => { if (await create()) Fan.pick(a); };
  document.getElementById('fanOwn').onclick = async () => { L.focusArtist = true; if (!(await create())) L.focusArtist = false; };
  Promise.all([Fan.showcase(), Fan.daily()]).then(([g, d]) => {
    const all = g.flatMap((x) => x.artists), asked = urlArtist && all.find((a) => Disco.norm(a.name) === Disco.norm(urlArtist));
    if (asked) d = asked;
    const name = document.getElementById('fanDailyName'), cards = document.getElementById('fanCards');
    if (!name || !cards) return;
    name.textContent = d.name;
    if (asked) document.querySelector('#fanDaily .daily-kicker').textContent = 'Ton artiste';
    const im = document.getElementById('fanDailyImg');
    im.src = d.picture; im.classList.add('on');
    document.getElementById('fanDaily').onclick = () => play(d);
    boardHome('fanBoard', 'fan', d.name);
    cards.innerHTML = g.map((x) => `<h2 class="h2 presets-title">${h(x.label)}</h2><div class="pcards">${x.artists.map((a) => `<button class="pcard" data-fan-a="${h(a.id)}" type="button"><span class="pimg"><img class="on" src="${img(a.picture)}" alt="" loading="lazy" /></span><span class="plabel">${h(a.name)}</span></button>`).join('')}</div>`).join('');
    cards.querySelectorAll('[data-fan-a]').forEach((b) => (b.onclick = () => play(all.find((a) => a.id === b.dataset.fanA))));
  }).catch(() => {});
}

// ---------- La partie ----------
const fanRowName = (r) => (r.title ? h(r.title) : '');
function fanRow(r, i, res) {
  const cls = [r.title && r.got ? 'got' : '', res && !r.got ? 'missed' : '', r.heard && !r.got ? 'heard' : ''].join(' ');
  return `<li class="fr ${cls}" data-row="${i}">
    <button type="button" data-hear="${i}" aria-label="Écouter le son ${i + 1}"><span class="fr-n">${i + 1}</span><span class="fr-p">▶</span></button>
    <div class="fr-t"><b class="ellipsis">${fanRowName(r)}</b>${r.feats.length ? `<small class="ellipsis">feat ${r.feats.map((f) => (f.name ? `<span class="${f.got ? 'got' : 'missed'}">${h(f.name)}</span>` : '<i></i>')).join(', ')}</small>` : ''}</div>
    ${r.by.length ? `<span class="fr-by">${r.by.map((id) => `<i style="--c:${(playerById(id) || {}).color || '#888'}" title="${h((playerById(id) || {}).name || '')}"></i>`).join('')}</span>` : ''}
    ${r.got ? `<em>+${r.got}</em>` : res ? '' : `<em class="dim">${r.pts} pt${r.pts > 1 ? 's' : ''}</em>`}
  </li>`;
}
function fanPlayers(f) {
  if (f.players.length < 2) return '';
  const by = Object.fromEntries(f.players.map((x) => [x.id, x]));
  return `<ul class="sec-list fan-players">${(S.scores || []).map((s) => {
    const x = by[s.id], p = playerById(s.id) || s;
    if (!x) return '';
    const st = f.stage === 'album' ? (x.album ? '<span class="ok">a l’album</span>' : `<span class="dim">${x.passed ? 'sèche' : 'cherche…'}</span>`) : `<span>${x.n} son${x.n > 1 ? 's' : ''}${x.f ? `, ${x.f} feat${x.f > 1 ? 's' : ''}` : ''}${x.passed && f.stage === 'songs' ? ' <span class="dim">a fini</span>' : ''}</span>`;
    return `<li>${dot(p)}<span class="small">${st}</span><b>${s.score}</b></li>`;
  }).join('')}</ul>`;
}
const fanScore = () => ((S.scores || []).find((x) => x.id === S.you) || {}).score || 0;
const fanCount = (f) => `<b>${f.me ? f.me.n : 0}</b> son${f.me && f.me.n > 1 ? 's' : ''} sur ${f.count}${f.feats ? `, <b>${f.me ? f.me.f : 0}</b> feat${f.me && f.me.f > 1 ? 's' : ''} sur ${f.feats}` : ''}`;

function renderFan() {
  const f = S.fan;
  if (!f) return;
  const view = f.id + ':' + f.stage;
  if (L.fanView === view && document.getElementById('fanGame')) { boardLive(); return fanPatch(f); }
  const was = L.fanView;
  L.fanView = view;
  const top = `
    <div class="who-top">
      <p class="dim fan-head"><img src="${img(f.artist.picture)}" alt="" onerror="this.src='${PH}'" /><span class="ellipsis">${h(f.artist.name)}, album ${f.index + 1} sur ${f.total}</span><span class="sec-score">${fanScore()} pts</span></p>
      <div>${f.stage === 'open' ? '<div class="tbar"></div>' : timeBar(f.endsMs, f.totalMs)}</div>
      ${boardSlot()}
    </div>${boardAside()}`;
  const form = (ph, pass) => `
      <form class="sec-form" id="fanForm" autocomplete="off">
        <input class="field fx-type" id="fanInput" maxlength="100" placeholder="${ph}" aria-label="${ph}" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="send" />
        <button class="pill" type="submit">Valider</button>
      </form>
      <p class="sec-fb" id="fanFb" aria-live="polite"></p>
      <button class="textbtn sec-pass" id="fanPass" type="button">${pass}</button>`;
  Backdrop.set(f.cover);

  if (f.stage === 'album') {
    $app.innerHTML = `
    <section class="secgame fan ${S.board ? 'with-bd' : ''}" id="fanGame">${top}
      <div class="sec-main fan-album">
        <div class="fan-cover" id="fanCover"><img src="${img(f.cover)}" alt="Pochette floutée" style="animation-duration:${f.totalMs}ms;animation-delay:-${Math.max(0, f.totalMs - f.endsMs)}ms" /></div>
        <p class="fan-hint">${f.year ? `Sorti en ${f.year}, ` : ''}${f.count} sons</p>
        <h1 class="big fan-title" id="fanTitle"></h1>
        ${form('Le nom de l’album', 'Je sèche')}
        <div id="fanPlayers"></div>
      </div>
    </section>`;
    Player.play(f.clip, 32000, null, 0);
    Fx.anim(document.getElementById('fanCover'), [{ transform: 'scale(.7) rotate(-6deg)', opacity: 0 }, { transform: 'scale(1.03)', opacity: 1, offset: 0.6 }, { transform: 'none', opacity: 1 }], { duration: 460, easing: 'cubic-bezier(.2,.8,.2,1)' });
    Fx.countdown(f.endsMs);
    fanBind(f);
  } else if (f.stage === 'open') {
    Fx.countdown(null);
    const ok = f.me && f.me.album;
    $app.innerHTML = `
    <section class="secgame fan ${S.board ? 'with-bd' : ''}" id="fanGame">${top}
      <div class="sec-main fan-album open">
        <div class="fan-cover" id="fanCover"><img src="${img(f.cover)}" alt="" /></div>
        <p class="fan-hint ${ok ? 'ok' : ''}">${ok ? `Trouvé, +${f.me.album} point${f.me.album > 1 ? 's' : ''}` : 'C’était'}${f.year ? `<span class="dim"> · ${f.year}</span>` : ''}</p>
        <h1 class="big fan-title">${h(f.title)}</h1>
        <p class="lede">Maintenant, cite les ${f.count} sons${f.feats ? ` et les ${f.feats > 1 ? f.feats + ' feats' : 'invités'}` : ''}.</p>
      </div>
    </section>`;
    Fx.anim(document.getElementById('fanCover'), [{ transform: 'rotateY(80deg) scale(.86)' }, { transform: 'rotateY(-8deg) scale(1.04)', offset: 0.6 }, { transform: 'none' }], { duration: 520, easing: 'cubic-bezier(.2,.8,.2,1)' });
    Fx.slam($app.querySelector('.fan-title'));
    if (ok) Fx.burst(document.getElementById('fanCover'), ['#7dffb2', '#fff'], 22, 1.4);
  } else {
    const res = f.stage === 'result', last = f.index + 1 >= f.total;
    if (res) { Fx.countdown(null); Player.stop(); }
    $app.innerHTML = `
    <section class="secgame fan ${S.board ? 'with-bd' : ''}" id="fanGame">${top}
      <div class="sec-main fan-open ${res ? 'res' : ''}">
        <div class="fan-side">
          <div class="fan-id"><img src="${img(f.cover)}" alt="" /><div><h1 class="${f.title.length > 16 ? 'long' : ''}">${h(f.title)}</h1><p class="dim" id="fanCount">${fanCount(f)}</p></div></div>
          ${res ? `<p class="sec-fb ${f.me && f.me.full ? 'ok' : ''}">${f.me && f.me.full ? 'Album complet, +5 !' : f.me ? `+${f.me.pts} point${f.me.pts > 1 ? 's' : ''} sur cet album` : ''}</p>
            ${isHost() ? `<button class="pill" id="fanNext" type="button">${last ? 'Voir le résultat' : 'Album suivant'}</button>` : '<p class="dim">La suite dans un instant.</p>'}` : form('Un son, un feat…', 'J’ai fini')}
        </div>
        <ol class="fan-rows ${f.rows.length > 12 ? 'lots' : ''}" id="fanRows" style="--half:${Math.ceil(f.rows.length / 2)}">${f.rows.map((r, i) => fanRow(r, i, res)).join('')}</ol>
        <div id="fanPlayers"></div>
      </div>
    </section>`;
    if (res) {
      if (f.me && f.me.full) { confetti(); Sfx.win(); }
      $app.querySelectorAll('.fr.missed .fr-t').forEach((el, i) => Fx.anim(el, [{ opacity: 0, transform: 'translateX(-14px)' }, { opacity: 1, transform: 'none' }], { duration: 320, delay: 60 + i * 45, fill: 'backwards', easing: 'cubic-bezier(.2,.8,.2,1)' }));
      const nx = document.getElementById('fanNext');
      if (nx) nx.onclick = () => { nx.disabled = true; call('vNext'); };
    } else { Fx.countdown(f.endsMs); fanBind(f); }
    fanHear(f);
  }
  if (!was) Fx.enter($app.firstElementChild);
  boardLive();
  fanPatch(f);
}

function fanHear(f) {
  const rows = document.getElementById('fanRows');
  rows.onpointerdown = (e) => { if (e.target.closest('[data-hear]') && document.activeElement && document.activeElement.id === 'fanInput') e.preventDefault(); }; // le clavier reste ouvert
  rows.onclick = (e) => {
    const b = e.target.closest('[data-hear]');
    const cur = S.fan;
    if (!b || !cur || !cur.rows) return;
    const i = +b.dataset.hear, k = cur.rows[i].audio;
    if (Player.curKey === k) { Player.stop(); return fanPlaying(); }
    if (cur.stage === 'songs' && !cur.rows[i].got && !cur.rows[i].heard) call('vListen', { id: cur.id, i });
    Player.play(k, 29000, () => fanPlaying(), 0);
    fanPlaying();
  };
}
function fanPlaying() {
  const f = S && S.fan;
  if (!f || !f.rows) return;
  document.querySelectorAll('#fanRows .fr').forEach((el) => el.classList.toggle('play', !!Player.curKey && f.rows[+el.dataset.row].audio === Player.curKey));
}

function fanBind(f) {
  const input = document.getElementById('fanInput'), form = document.getElementById('fanForm');
  const album = f.stage === 'album';
  const fb = (txt, cls) => { const el = document.getElementById('fanFb'); if (!el) return; el.textContent = txt; el.className = 'sec-fb ' + (cls || ''); Fx.slam(el); };
  const good = (r) => {
    input.value = '';
    form.classList.remove('bad');
    Sfx.ok();
    if (r.hit === 'album') { Fx.flash('ok'); Fx.burst(document.getElementById('fanCover'), ['#7dffb2', '#fff'], 24, 1.4); fb(`Oui ! +${r.pts}`, 'ok'); return; }
    fb(`${r.name}, +${r.pts}${r.full ? `. Album complet, +${r.full} !` : ''}`, 'ok');
    for (const i of r.rows) {
      const el = document.querySelector(`[data-row="${i}"]`);
      if (!el) continue;
      Fx.anim(el, [{ transform: 'rotateX(0)' }, { transform: 'rotateX(88deg)', offset: 0.35 }, { transform: 'rotateX(-12deg) scale(1.04)', offset: 0.7 }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' });
      Fx.burst(el, ['#7dffb2', '#fff'], 14);
    }
    if (r.full) Fx.flash('ok');
  };
  let timer = null, seq = 0;
  // la bonne réponse se valide toute seule pendant la frappe
  input.oninput = () => {
    clearTimeout(timer);
    const v = input.value, n = ++seq;
    if (v.trim().length < 2) return;
    timer = setTimeout(async () => {
      const r = await call('vGuess', { id: f.id, text: v, auto: true });
      if (r.hit && input.isConnected) { if (n !== seq) { const rest = input.value; good(r); input.value = rest.startsWith(v) ? rest.slice(v.length).trimStart() : rest; } else good(r); }
    }, 130);
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    clearTimeout(timer); seq++;
    const text = input.value.trim();
    if (!text) return input.focus({ preventScroll: true });
    Fx.pop(form, 0.985);
    const r = await call('vGuess', { id: f.id, text });
    if (!input.isConnected) return;
    if (r.error) return fb(r.error, 'ko');
    if (r.hit) return good(r);
    if (r.already) { input.value = ''; return fb(r.say, 'close'); }
    if (r.close) { input.select(); Fx.shake(form); return fb('Presque. Vérifie l’orthographe, ou le numéro.', 'close'); }
    Sfx.ko(); Fx.shake(form);
    form.classList.remove('bad'); void form.offsetWidth; form.classList.add('bad');
    input.value = '';
    fb(r.say || (album ? 'Non.' : 'Pas sur cet album.'), r.say ? 'close' : 'ko');
  };
  let sure = album;
  const pass = document.getElementById('fanPass');
  pass.onclick = async () => {
    if (!sure) { sure = true; pass.textContent = 'Sûr ? Tu ne pourras plus répondre'; setTimeout(() => { sure = album; if (pass.isConnected) pass.textContent = 'J’ai fini'; }, 2500); return; }
    const r = await call('vPass', { id: f.id });
    if (r.error) toast(r.error, 'error');
  };
  input.focus({ preventScroll: true });
}

// mise à jour sans redessiner : ce qui est en train d'être tapé ne bouge pas
function fanPatch(f) {
  const set = (id, fn) => { const el = document.getElementById(id); if (el) fn(el); };
  const sc = document.querySelector('.sec-score'), v = fanScore();
  if (sc && parseInt(sc.textContent, 10) !== v) { sc.textContent = v + ' pts'; Fx.pop(sc, 1.3); }
  set('fanPlayers', (el) => { el.innerHTML = fanPlayers(f); });
  const done = !f.me || f.me.passed || (f.stage === 'album' && !!f.me.album);
  if (f.stage === 'album') set('fanTitle', (el) => { if (f.title && !el.textContent) { el.textContent = f.title; Fx.slam(el); } });
  if (f.stage === 'album' || f.stage === 'songs') {
    set('fanForm', (el) => el.classList.toggle('hidden', done));
    set('fanPass', (el) => el.classList.toggle('hidden', done));
    if (done && f.players.some((x) => x.id !== S.you && !x.passed && !(f.stage === 'album' && x.album))) set('fanFb', (el) => { el.className = 'sec-fb'; el.textContent = 'On attend les autres…'; });
  }
  if (f.rows) {
    set('fanCount', (el) => { el.innerHTML = fanCount(f); });
    f.rows.forEach((r, i) => {
      const el = document.querySelector(`[data-row="${i}"]`), html = fanRow(r, i, f.stage === 'result');
      if (el && el._html !== html) { const t = document.createElement('template'); t.innerHTML = html.trim(); const n = t.content.firstElementChild; el.className = n.className; el.innerHTML = n.innerHTML; el._html = html; }
    });
    fanPlaying();
  }
}

// ---------- Fin ----------
const FAN_RANKS = [[80, 'Vrai fan'], [60, 'Gros fan'], [40, 'Bon connaisseur'], [20, 'Auditeur du dimanche'], [0, 'Touriste']];
const fanRank = (p) => FAN_RANKS.find(([m]) => p >= m)[1];
function renderFanEnd() {
  const E = S.fanEnd || { albums: [], artist: { name: '' } };
  const scores = S.scores || [], multi = scores.length > 1, w = scores[0] || { name: '', score: 0, known: 0 };
  const mine = scores.find((x) => x.id === S.you) || w;
  Backdrop.set(E.artist.picture);
  if (L.endFor !== S.code + 'fan') { L.endFor = S.code + 'fan'; Fx.countdown(null); Player.stop(); if (multi || mine.known >= 40) { confetti(); Sfx.win(); } }
  L.fanView = null;
  const got = (l) => l.includes(S.you);
  $app.innerHTML = `
  <section class="mode-end fan-end">
    <p class="kicker">Vrai fan de ${h(E.artist.name)} ?</p>
    <h1 class="mega">${multi ? h(w.name) : fanRank(mine.known)}</h1>
    <p class="lede">${multi ? `connaît le mieux ${h(E.artist.name)}, avec ${w.score} points.` : `Tu connais <b><span id="endCount">${mine.known}</span> %</b> de ces ${E.albums.length} albums. ${mine.score} points.`}</p>
    ${multi ? `<ol class="end-scores">${scores.map((s, i) => `<li><span class="rk">${i + 1}</span>${dot(playerById(s.id) || s)}<span class="dim small">${s.known} %, ${fanRank(s.known).toLowerCase()}</span><b>${s.score} pts</b></li>`).join('')}</ol>` : ''}
    ${boardEnd()}
    <div class="fan-recap">${E.albums.map((a) => `
      <div class="fan-disc">
        <div class="fan-id"><img src="${img(a.cover)}" alt="" /><div><h2 class="h2">${h(a.title)}</h2><p class="${got(a.by) ? 'ok' : 'dim'}">${got(a.by) ? 'Album trouvé' : 'Album raté'}, ${a.tracks.filter((t) => got(t.by)).length} sons sur ${a.tracks.length}</p></div></div>
        <ol>${a.tracks.map((t) => `<li class="${got(t.by) ? 'got' : ''}"><button class="ft-listen" data-listen="${h(t.audio)}" aria-label="Écouter ${h(t.title)}">▶</button><span class="ellipsis"><b>${h(t.title)}</b>${t.feats.length ? ` <small>feat ${t.feats.map((x) => `<span class="${got(x.by) ? 'got' : ''}">${h(x.name)}</span>`).join(', ')}</small>` : ''}</span>${multi ? `<span class="fr-by">${t.by.map((id) => `<i style="--c:${(playerById(id) || {}).color || '#888'}"></i>`).join('')}</span>` : ''}</li>`).join('')}</ol>
      </div>`).join('')}
    </div>
    ${endButtons()}
  </section>`;
  if (!multi) Fx.count(document.getElementById('endCount'), 0, mine.known, 900);
  $app.querySelectorAll('[data-listen]').forEach((b) => (b.onclick = () => { const k = b.dataset.listen; if (Player.curKey === k) Player.stop(); else Player.play(k, 28000, null, 0); }));
  bindModeEnd(() => shareCard({
    kicker: 'Vrai fan · ' + E.artist.name, big: `${mine.known} %`, sub: fanRank(mine.known),
    rows: E.albums.map((a) => { const n = a.tracks.filter((t) => got(t.by)).length; return { cover: a.cover, title: a.title, artist: `${n} sons cités sur ${a.tracks.length}`, tag: got(a.by) ? 'trouvé' : 'raté', good: got(a.by) }; }),
    foot: `Et toi, vrai fan de ${E.artist.name} ?`, text: `Je connais ${mine.known} % des albums de ${E.artist.name} sur HitVersus. Et toi ?`, path: '/?jeu=fan',
  }));
}
