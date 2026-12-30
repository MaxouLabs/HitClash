'use strict';
// Écrans des autres jeux : « C'est le son de qui ? », « Classement à l'aveugle » et « 0,2 seconde ».
// Les briques communes (S, L, Player, Backdrop, call, h, img…) viennent de app.js.

const MODES = {
  tournoi: { label: 'HitVersus' },
  seconde: { label: '0,2 seconde' },
  feat: { label: 'Battle de Feat' },
  fan: { label: 'Tracklist' },
  plus: { label: 'Plus ou moins' },
  qui: { label: "C'est le son de qui ?" },
  aveugle: { label: "Classement à l'aveugle" },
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
    <p class="help">Environ ${Math.max(2, Math.round((cur * 20) / 60))} minutes.${host ? '' : " C'est le maître du jeu qui choisit."}</p>`;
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

  // même question : on met à jour sans redessiner, pour ne pas couper les animations
  const whoView = w.id + ':' + w.status;
  if (L.whoView === whoView && document.getElementById('whoGame') && !res) return whoPatch(w);
  const entering = L.whoView !== whoView;
  L.whoView = whoView;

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
      <p class="who-ask" id="whoAsk">${w.myGuess ? 'Réponse envoyée. Tu peux encore changer d’avis.' : 'À qui est ce son ?'}</p>
      <div class="who-choices">
        ${choices.map((p) => `<button class="who-btn ${w.myGuess === p.id ? 'on' : ''}" data-guess="${h(p.id)}" style="--c:${p.color}"><i></i><span>${p.id === S.you ? 'Moi' : h(p.name)}</span><em>✓</em></button>`).join('')}
        ${w.hasDecoys ? `<button class="who-btn intrus ${w.myGuess === 'intrus' ? 'on' : ''}" data-guess="intrus" style="--c:#b9b9b9"><i></i><span>Intrus</span><em>✓</em></button>` : ''}
      </div>`;
  }

  $app.innerHTML = `
  <section class="whogame" id="whoGame">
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
        <ul class="who-scores" id="whoScores">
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
    if (b.classList.contains('on')) return;
    // la réponse se pose tout de suite, sans attendre le serveur
    $app.querySelectorAll('[data-guess]').forEach((x) => x.classList.toggle('on', x === b));
    Sfx.lock();
    Fx.pop(b, 1.05);
    Fx.burst(b, [getComputedStyle(b).getPropertyValue('--c').trim() || '#fff', '#fff'], 18);
    const r = await call('guess', { id: w.id, target: b.dataset.guess });
    if (r.error) toast(r.error, 'error');
  }));
  if (!res) Fx.countdown(w.endsMs);
  else if (entering) {
    Fx.countdown(null);
    const g = w.guesses[S.you];
    const good = g && ((w.owners || []).length ? w.owners.includes(g) : g === 'intrus');
    if (good) { Sfx.ok(); Fx.flash('ok'); } else if (w.voters.includes(S.you)) { Sfx.ko(); if (g) Fx.flash('ko'); }
    const v = $app.querySelector('.who-verdict');
    Fx.slam(v);
    if (good) Fx.burst(v, ['#7dffb2', '#fff'], 20);
    $app.querySelectorAll('.who-answers li').forEach((li, i) => Fx.anim(li, [{ opacity: 0, transform: 'translateX(-16px)' }, { opacity: 1, transform: 'none' }], { duration: 300, delay: 140 + i * 90, fill: 'backwards', easing: 'cubic-bezier(.2,.8,.2,1)' }));
  }
}

function whoPatch(w) {
  const ask = document.getElementById('whoAsk');
  if (ask) ask.textContent = w.myGuess ? 'Réponse envoyée. Tu peux encore changer d’avis.' : 'À qui est ce son ?';
  if (w.myGuess) $app.querySelectorAll('[data-guess]').forEach((x) => x.classList.toggle('on', x.dataset.guess === w.myGuess));
  const box = document.getElementById('whoScores');
  if (box) box.innerHTML = (S.scores || []).map((s) => `<li>${dot(playerById(s.id) || s)}<span class="dim small">${!w.voters.includes(s.id) ? '' : w.answered.includes(s.id) ? 'a répondu' : 'cherche…'}</span><b>${s.score}</b></li>`).join('');
}

function renderWhoEnd() {
  const E = S.whoEnd || {};
  const scores = S.scores || [];
  const top = scores[0];
  Backdrop.set(E.tricky ? E.tricky.song.cover : null);
  if (L.endFor !== S.code + 'qui') { L.endFor = S.code + 'qui'; Player.stop(); confetti(); Sfx.win(); }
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
    ${endButtons()}
  </section>`;
  bindModeEnd(() => shareCard({
    kicker: "C'est le son de qui ?", big: top ? top.name : '', sub: top ? `connaît le mieux nos goûts, avec ${top.score} points` : '',
    rows: scores.map((s, k) => ({ rank: k + 1, title: s.name, tag: s.score + ' pts', good: k === 0 })),
    foot: 'Et vous, vous vous connaissez vraiment ?', text: 'On a joué à « C’est le son de qui ? » sur HitVersus.', path: '/?jeu=qui',
  }));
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
  const landed = placed && L.blindLanded !== key; // le son vient de se poser : une seule animation
  if (landed) L.blindLanded = key;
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
          ? `<li class="slot full ${b.mySlot === i ? 'new' : ''} ${b.mySlot === i && landed ? 'drop' : ''}"><span class="rk">${i + 1}</span><img src="${img(s.cover)}" alt="" /><span class="ellipsis"><b>${h(s.title)}</b><small>${h(s.artist)}</small></span></li>`
          : `<li class="slot"><span class="rk">${i + 1}</span>${placed ? '<span class="dim small">libre</span>' : `<button class="place" data-slot="${i}">Placer ici</button>`}</li>`).join('')}
      </ol>
    </div>
  </section>`;
  $app.querySelectorAll('[data-slot]').forEach((btn) => (btn.onclick = async () => {
    $app.querySelectorAll('[data-slot]').forEach((x) => (x.disabled = true));
    Sfx.lock();
    const r = await call('place', { slot: +btn.dataset.slot });
    if (r.error) { toast(r.error, 'error'); renderBlind(); }
  }));
  if (landed) Fx.burst($app.querySelector('.slot.drop'), ['#fff', '#ffd166'], 18);
  if (!placed) Fx.countdown(b.endsMs); else Fx.countdown(null);
}

function renderBlindEnd() {
  const E = S.blindEnd || { boards: [], pairs: [], order: [] };
  const mine = E.boards.find((x) => x.id === S.you) || E.boards[0];
  const rest = E.boards.filter((x) => x !== mine);
  Backdrop.set(mine && mine.board[0] && mine.board[0].cover);
  if (L.endFor !== S.code + 'aveugle') {
    L.endFor = S.code + 'aveugle';
    confetti(); Sfx.win();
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
    ${endButtons()}
  </section>`;
  bindModeEnd(() => shareCard({
    kicker: "Classement à l'aveugle", big: S.preset ? S.preset.name : 'Mon top 10', sub: 'Classé sans savoir ce qui venait après',
    rows: (mine ? mine.board : []).map((s, k) => ({ rank: k + 1, cover: s && s.cover, title: s ? s.title : '', artist: s ? s.artist : '' })),
    foot: 'Tu aurais mis quoi en premier ?', text: 'Mon classement à l’aveugle sur HitVersus. Tu aurais mis quoi en premier ?', path: '/?jeu=aveugle',
  }));
}

// Boutons de fin de partie, les mêmes pour tous les jeux
function endButtons() {
  return `
    <div class="end-actions">
      <button class="pill" id="shareMode">Partager</button>
      ${isHost() ? '<button class="pill" id="replay">Rejouer</button><button class="pill ghost" id="again">Salon</button>' : '<span class="dim">Le maître du jeu peut relancer une partie.</span>'}
      <button class="pill ghost" id="quit">Accueil</button>
    </div>`;
}
function bindModeEnd(share) {
  const again = document.getElementById('again');
  if (again) again.onclick = () => call('lobby');
  const rp = document.getElementById('replay');
  if (rp) rp.onclick = () => replay(rp);
  const quit = document.getElementById('quit');
  if (quit) quit.onclick = () => leave();
  const sh = document.getElementById('shareMode');
  if (sh && share) sh.onclick = async () => { sh.disabled = true; try { await share(); } finally { sh.disabled = false; } };
}
