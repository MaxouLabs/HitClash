'use strict';
// Écrans de « Plus ou moins » : le deuxième artiste (ou son) est-il plus ou moins écouté que le premier ?

const PLUS_WHO = { tout: 'Tous', fr: 'Rap FR', us: 'Rap US', pop: 'Pop' };
const plusNum = (kind, v) => (kind === 'sons' ? (v / 10000).toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : Math.round(v).toLocaleString('fr-FR'));
const plusUnit = (kind) => (kind === 'sons' ? 'de popularité sur 100' : 'fans sur Deezer');

function plusPicker(host) {
  const s = S.plusSet || { who: 'tout' };
  if (S.preset) return `
    <div class="panel-block preset-block">
      ${S.preset.cover ? `<img src="${img(S.preset.cover)}" alt="" />` : ''}
      <div><p class="dim">Plus ou moins, avec des sons</p><h2 class="big">${h(S.preset.name)}</h2><p class="dim">Lequel des deux sons est le plus populaire en ce moment ?</p></div>
    </div>`;
  return `
    <div class="panel-block"><h2 class="h2">Quels artistes ?</h2>
      <div class="seg rounds">${Object.entries(PLUS_WHO).map(([k, l]) => `<button class="${s.who === k ? 'on' : ''}" data-plus="${k}" ${host ? '' : 'disabled'}>${l}</button>`).join('')}</div>
      <p class="help">On compare leur nombre de fans sur Deezer. ${S.players.length > 1 ? 'Chacun a 3 vies, le dernier debout gagne.' : 'En solo, la première erreur arrête tout.'}</p></div>
    ${host ? '' : '<p class="help">C\'est le maître du jeu qui choisit.</p>'}`;
}
function bindPlusPicker() { $app.querySelectorAll('[data-plus]').forEach((b) => (b.onclick = () => call('settings', { plus: { who: b.dataset.plus } }))); }

// l'extrait du son affiché, ou le titre le plus connu de l'artiste
const PlusSound = {
  tops: new Map(),
  top(id) {
    if (!this.tops.has(id)) this.tops.set(id, Deezer.jsonp(`https://api.deezer.com/artist/${id}/top?limit=1`).then((r) => (r.data && r.data[0] ? 'dz-' + r.data[0].id : null)).catch(() => null));
    return this.tops.get(id);
  },
  async play(x, tag) {
    const k = x.audio || (await this.top(x.id));
    if (k && L.plusTag === tag && S && S.plus) Player.play(k, 16000, null, x.audio ? 8 : 6);
  },
};

const plusLives = (n, max) => (max > 1 ? `<span class="pl-lives" aria-label="${n} vies">${Array.from({ length: max }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</span>` : '');
function plusPlayers(u) {
  if (u.players.length < 2) return '';
  const sc = Object.fromEntries((S.scores || []).map((x) => [x.id, x.score]));
  return `<ul class="pl-players">${u.players.map((x) => { const p = playerById(x.id) || { name: '?', color: '#888' };
    return `<li class="${x.lives ? '' : 'dead'} ${u.status === 'show' && x.in ? (x.ok ? 'good' : 'bad') : x.done && x.in ? 'done' : ''}" style="--c:${p.color}"><b class="ellipsis">${x.id === S.you ? 'Toi' : h(p.name)}</b>${plusLives(x.lives, u.max)}<em>${sc[x.id] || 0}</em></li>`; }).join('')}</ul>`;
}

function plusSide(u, x, side) {
  return `<div class="pl-side ${side}" id="pl${side}">
    <img src="${img(x.picture)}" alt="" onerror="this.src='${PH}'" />
    <div class="pl-txt"><h2 class="${(x.name || '').length > 15 ? 'long' : ''}">${h(x.name)}</h2>${x.sub ? `<p class="pl-sub ellipsis">${h(x.sub)}</p>` : ''}
      ${side === 'left' ? `<p class="pl-num"><b>${plusNum(u.kind, x.value)}</b><span>${plusUnit(u.kind)}</span></p>` : '<div id="plAsk"></div>'}
    </div></div>`;
}

function renderPlus() {
  const u = S.plus;
  if (!u) return;
  const view = u.id + ':' + u.status, fresh = L.plusView !== view;
  L.plusView = view;
  let el = document.getElementById('plGame');
  if (!el) {
    $app.innerHTML = `<section class="pl ${S.board ? 'with-bd' : ''}" id="plGame">
      <div class="who-top"><p class="dim" id="plHead"></p><div id="plBar"></div>${boardSlot()}</div>${boardAside()}
      <div class="pl-col"><div class="pl-duel" id="plDuel"></div><div id="plPlayers"></div></div></section>`;
    L.plusDuel = null;
  }
  const mine = (S.scores || []).find((x) => x.id === S.you) || { score: 0 };
  const head = document.getElementById('plHead');
  head.innerHTML = `${u.max > 1 ? `Question ${u.n}` : 'Sans faute'}${u.max > 1 ? ' ' + plusLives(u.me.lives, u.max) : ''}<span class="sec-score">${mine.score} bonne${mine.score > 1 ? 's' : ''}</span>`;
  const duel = document.getElementById('plDuel');
  if (L.plusDuel !== u.id) {
    // le deuxième prend la place du premier, un nouveau arrive
    const old = document.getElementById('plright'), slide = !!old && !!L.plusDuel, tall = duel.clientWidth < duel.clientHeight;
    const from = old ? old.getBoundingClientRect() : null;
    L.plusDuel = u.id;
    duel.innerHTML = plusSide(u, u.left, 'left') + plusSide(u, u.right, 'right');
    if (slide) {
      const a = document.getElementById('plleft'), to = a.getBoundingClientRect();
      Fx.anim(a, [{ transform: `translate(${from.left - to.left}px, ${from.top - to.top}px)` }, { transform: 'none' }], { duration: 460, easing: 'cubic-bezier(.3,.9,.3,1)' });
    }
    Fx.anim(document.getElementById('plright'), [{ transform: tall ? 'translateY(60%)' : 'translateX(60%)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 460, easing: 'cubic-bezier(.3,.9,.3,1)' });
    Backdrop.set(u.right.picture);
    L.plusTag = u.id;
    PlusSound.play(u.right, u.id);
  }
  if (fresh) {
    if (u.status === 'turn') { document.getElementById('plBar').innerHTML = timeBar(u.endsMs, u.totalMs); Fx.countdown(u.endsMs); }
    else {
      Fx.countdown(null);
      document.getElementById('plBar').innerHTML = '<div class="tbar"></div>';
    }
  }
  plusAsk(u, fresh);
  document.getElementById('plPlayers').innerHTML = plusPlayers(u);
  boardLive();
}

function plusAsk(u, fresh) {
  const ask = document.getElementById('plAsk'), what = u.kind === 'sons' ? '' : ' de fans';
  if (u.status === 'turn') {
    const lock = u.me.pick != null || !u.me.playing;
    const key = u.id + lock + u.me.pick;
    if (ask.dataset.key === key) return;
    ask.dataset.key = key;
    ask.innerHTML = !u.me.playing ? '<p class="dim">Tu es éliminé, regarde la suite.</p>' : `
      <p class="pl-q">${u.kind === 'sons' ? 'plus ou moins populaire que' : 'plus ou moins de fans que'} <b>${h(u.left.name)}</b> ?</p>
      <div class="pl-btns"><button class="pill ${u.me.pick === true ? 'sel' : ''}" data-up="1" ${lock ? 'disabled' : ''} aria-label="Plus${what}"><i>▲</i>Plus</button><button class="pill ${u.me.pick === false ? 'sel' : ''}" data-up="0" ${lock ? 'disabled' : ''} aria-label="Moins${what}"><i>▼</i>Moins</button></div>
      ${lock && u.players.length > 1 ? '<p class="dim small">On attend les autres…</p>' : ''}`;
    ask.querySelectorAll('[data-up]').forEach((b) => (b.onclick = async () => {
      ask.querySelectorAll('[data-up]').forEach((x) => { x.disabled = true; });
      b.classList.add('sel'); Fx.pop(b, 1.1); Sfx.lock();
      const r = await call('uPick', { id: u.id, up: b.dataset.up === '1' });
      if (r.error) toast(r.error, 'error');
    }));
    return;
  }
  if (!fresh) return;
  const played = u.me.playing, ok = u.ok;
  ask.dataset.key = '';
  ask.innerHTML = `<p class="pl-num ${played ? (ok ? 'ok' : 'ko') : ''}"><b id="plVal">0</b><span>${plusUnit(u.kind)}</span></p><p class="pl-verdict" id="plVerdict">&nbsp;</p>`;
  // le chiffre monte, puis le verdict tombe
  const val = document.getElementById('plVal'), end = u.right.value, t0 = performance.now(), ms = Fx.calm ? 1 : 900, tag = L.plusView;
  const say = () => {
    if (L.plusView !== tag || !val.isConnected) return;
    val.textContent = plusNum(u.kind, end);
    val.parentNode.classList.add('end');
    const v = document.getElementById('plVerdict');
    v.className = 'pl-verdict ' + (played ? (ok ? 'ok' : 'ko') : '');
    v.textContent = u.saved ? 'Tout le monde s’est trompé, personne ne sort.' : !played ? '' : ok ? 'Oui !' : u.max > 1 ? (u.out.includes(S.you) ? 'Raté, tu es éliminé.' : u.me.pick == null ? 'Trop lent, une vie en moins.' : 'Raté, une vie en moins.') : u.me.pick == null ? 'Trop lent.' : 'Raté.';
    Fx.slam(v);
    if (!played) return;
    if (ok) { Sfx.ok(); Fx.burst(val, ['#7dffb2', '#fff'], 22, 1.3); } else { Sfx.ko(); Fx.flash('ko'); Fx.shake(document.getElementById('plright')); }
  };
  const step = (t) => { const k = Math.min(1, (t - t0) / ms); if (L.plusView !== tag || !val.isConnected) return; val.textContent = plusNum(u.kind, end * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(step); else say(); };
  requestAnimationFrame(step);
}

function renderPlusEnd() {
  const E = S.plusEnd || { log: [] };
  const scores = S.scores || [], multi = scores.length > 1, mine = scores.find((x) => x.id === S.you) || { score: 0 };
  const w = playerById(E.winner) || scores[0] || { name: '' };
  L.plusView = null; L.plusTag = null;
  if (L.endFor !== S.code + 'plus') { L.endFor = S.code + 'plus'; Fx.countdown(null); Player.stop(); if (multi || mine.score >= 5) { confetti(); Sfx.win(); } }
  Backdrop.set(E.last ? E.last.right.picture : null);
  const theme = S.preset ? S.preset.name : { tout: 'Tous les artistes', fr: 'Artistes rap FR', us: 'Artistes rap US', pop: 'Artistes pop' }[(S.plusSet || {}).who] || '';
  $app.innerHTML = `
  <section class="mode-end">
    <p class="kicker">Plus ou moins, ${h(theme)}</p>
    <h1 class="mega">${multi ? h(w.name) : `<span id="endCount">${mine.score}</span> sans faute`}</h1>
    <p class="lede">${multi ? 'est le dernier debout.' : E.last ? `${h(E.last.right.name)} : ${plusNum(E.kind, E.last.right.value)}. ${h(E.last.left.name)} : ${plusNum(E.kind, E.last.left.value)}.` : ''}</p>
    ${multi ? `<ol class="end-scores">${scores.map((s, i) => `<li><span class="rk">${i + 1}</span>${dot(playerById(s.id) || s)}<b>${s.score} bonne${s.score > 1 ? 's' : ''}</b></li>`).join('')}</ol>` : ''}
    ${boardEnd()}
    <h2 class="h2" style="margin-top:36px">Les réponses</h2>
    <ol class="ft-list">${[...E.log].reverse().map((x) => `<li><img src="${img(x.right.picture)}" alt="" /><div class="ellipsis"><b>${h(x.right.name)}</b><span class="dim">${plusNum(E.kind, x.right.value)}, ${x.up ? 'plus' : 'moins'} que ${h(x.left.name)} (${plusNum(E.kind, x.left.value)})</span></div><em class="${x.ok.includes(S.you) ? 'ok' : 'ko'}">${x.ok.includes(S.you) ? 'bon' : 'raté'}</em></li>`).join('')}</ol>
    ${endButtons()}
  </section>`;
  if (!multi) Fx.count(document.getElementById('endCount'), 0, mine.score, 700);
  bindModeEnd(() => shareCard({
    kicker: 'Plus ou moins · ' + theme, big: `${mine.score} sans faute`, sub: E.kind === 'sons' ? 'Quel son est le plus populaire ?' : 'Quel artiste a le plus de fans ?',
    rows: E.log.slice(-10).map((x) => ({ cover: x.right.picture, title: x.right.name, artist: `${plusNum(E.kind, x.right.value)} ${E.kind === 'sons' ? 'sur 100' : 'fans'}`, tag: x.ok.includes(S.you) ? 'bon' : 'raté', good: x.ok.includes(S.you) })),
    foot: 'Tu vas plus loin ?', text: `${mine.score} bonnes réponses d'affilée à Plus ou moins sur HitVersus. Tu vas plus loin ?`, path: '/?jeu=plus',
  }));
}
