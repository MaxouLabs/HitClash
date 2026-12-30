'use strict';
// Battle de Feat : recherche d'artistes, preuve du feat (vrai morceau sur Deezer) et écrans de jeu.
// Les briques communes (S, L, Player, Deezer, Fx, call, h, img…) viennent de app.js, fx.js et modes.js.

const Feat = {
  norm: (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, ' et ').replace(/[^a-z0-9]+/g, ' ').trim(),
  tops: new Map(), // id artiste -> ses titres les plus écoutés (avec la liste officielle des artistes)
  top(id) {
    if (!this.tops.has(id)) {
      const p = Deezer.jsonp(`https://api.deezer.com/artist/${id}/top?limit=100`).then((r) => r.data || []);
      p.catch(() => this.tops.delete(id));
      this.tops.set(id, p);
      if (this.tops.size > 80) this.tops.delete(this.tops.keys().next().value);
    }
    return this.tops.get(id);
  },
  names: (t) => {
    const c = (t.contributors || []).map((x) => ({ id: String(x.id), name: x.name }));
    if (t.artist && !c.some((x) => x.id === String(t.artist.id))) c.unshift({ id: String(t.artist.id), name: t.artist.name });
    return c;
  },
  // l'artiste est-il officiellement sur ce morceau ? (même identifiant, ou même nom : certains ont deux fiches)
  on(t, a) {
    const n = this.norm(a.name);
    return this.names(t).some((x) => x.id === String(a.id) || this.norm(x.name) === n);
  },
  inTitle(t, a) {
    const m = /[\(\[\s](?:feat|ft|featuring|avec|with)\.?\s+(.+)$/i.exec(t.title || '');
    return !!m && (' ' + this.norm(m[1]) + ' ').includes(' ' + this.norm(a.name) + ' ');
  },
  both(t, a, b) {
    return (this.on(t, a) || this.inTitle(t, a)) && (this.on(t, b) || this.inTitle(t, b));
  },
  junk: /karaok|tribute|made famous|originally performed|in the style of|cover version/i,
  proof(t, a, b) {
    // les deux artistes du feat d'abord, puis les autres présents sur le morceau
    const pair = [a.name, b.name].map((n) => this.norm(n));
    const names = [b.name, a.name, ...this.names(t).map((x) => x.name).filter((n) => !pair.includes(this.norm(n)))];
    return { did: String(t.id), title: t.title_short || t.title, artist: names.slice(0, 6).join(', '), preview: t.preview || null, cover: (t.album && (t.album.cover_big || t.album.cover_medium)) || null };
  },
  // Cherche un morceau où les deux artistes sont ensemble. Rend la preuve, ou null.
  async find(a, b) {
    const pickBest = (l) => l.filter((t) => t && !this.junk.test((t.title || '') + ' ' + ((t.album || {}).title || ''))).sort((x, y) => !!y.preview - !!x.preview || (y.rank || 0) - (x.rank || 0))[0];
    const [ta, tb] = await Promise.all([this.top(a.id).catch(() => []), this.top(b.id).catch(() => [])]);
    let hit = pickBest([...ta, ...tb].filter((t) => this.both(t, a, b)));
    if (hit) return this.proof(hit, a, b);
    // pas dans leurs plus gros titres : on cherche dans tout le catalogue
    const qs = [`${a.name} ${b.name}`, `artist:"${a.name}" track:"${b.name}"`, `artist:"${b.name}" track:"${a.name}"`];
    const lists = await Promise.all(qs.map((q) => Deezer.jsonp('https://api.deezer.com/search?limit=40&q=' + encodeURIComponent(q)).then((r) => r.data || []).catch(() => [])));
    const seen = new Set();
    const all = lists.flat().filter((t) => t && !seen.has(t.id) && seen.add(t.id));
    hit = pickBest(all.filter((t) => this.both(t, a, b)));
    if (hit) return this.proof(hit, a, b);
    // la recherche ne donne que l'artiste principal : on ouvre la fiche complète des morceaux de l'un ou de l'autre
    const cand = all.filter((t) => this.on(t, a) || this.on(t, b)).slice(0, 14);
    const full = await Promise.all(cand.map((t) => Deezer.jsonp(`https://api.deezer.com/track/${t.id}`).catch(() => null)));
    hit = pickBest(full.filter((t) => t && !t.error && this.both(t, a, b)));
    return hit ? this.proof(hit, a, b) : null;
  },
  async search(v) {
    const r = await Deezer.jsonp('https://api.deezer.com/search/artist?q=' + encodeURIComponent(v) + '&limit=6');
    return (r.data || []).map((a) => ({ id: String(a.id), name: a.name, picture: a.picture_big || a.picture_medium || null, fans: a.nb_fan || 0 }));
  },
};

// artistes de départ : des noms avec beaucoup de feats, tirés au hasard
const FEAT_STYLES = {
  fr: { label: 'Rap FR', names: ['Ninho', 'Booba', 'Jul', 'SCH', 'Damso', 'Niska', 'Gims', 'Aya Nakamura', 'PLK', 'Gazo', 'Tiakola', 'SDM', 'Naps', 'Soprano', 'Hamza', 'Leto', 'Koba LaD', 'Kaaris', 'Alonzo', 'Vald', 'Orelsan', 'Nekfeu', 'Dadju', 'Soolking', 'Lacrim', 'La Fouine', 'Rohff', 'Maes', 'Zola', 'Werenoi', 'Lomepal', 'Alpha Wann', 'Sofiane', 'Kalash', 'Disiz'] },
  us: { label: 'Rap US', names: ['Drake', 'Travis Scott', 'Future', 'Lil Wayne', 'Kanye West', 'Eminem', 'Kendrick Lamar', '21 Savage', 'Nicki Minaj', 'Young Thug', 'Rick Ross', 'Lil Baby', 'Post Malone', 'A$AP Rocky', 'Snoop Dogg', '2 Chainz', 'J. Cole', 'Chris Brown', 'Ty Dolla $ign', 'Gunna', 'DJ Khaled', 'Lil Uzi Vert', 'Pharrell Williams', 'JAY-Z', 'Cardi B'] },
  pop: { label: 'Pop et hits', names: ['Rihanna', 'David Guetta', 'Beyoncé', 'Bruno Mars', 'Justin Bieber', 'Dua Lipa', 'Calvin Harris', 'Shakira', 'Pitbull', 'Ed Sheeran', 'The Weeknd', 'Ariana Grande', 'Major Lazer', 'Bad Bunny', 'J Balvin', 'DJ Snake', 'Sean Paul', 'Akon', 'Stromae', 'Angèle', 'Coldplay', 'Selena Gomez', 'Lady Gaga', 'Sia', 'Black Eyed Peas'] },
};
Feat.starters = async function (style) {
  const names = [...(FEAT_STYLES[style] || FEAT_STYLES.fr).names].sort(() => Math.random() - 0.5).slice(0, S && S.players.length > 4 ? 24 : 12); // un nouvel artiste après chaque élimination : il en faut plus à 10
  const l = await Promise.all(names.map((n) => this.search(n).then((r) => r[0]).catch(() => null)));
  return l.filter(Boolean);
};
// quelques réponses qui auraient marché (affichées quand un joueur sèche)
Feat.ideas = async function (cur, used) {
  const t = await this.top(cur.id).catch(() => []);
  const n = new Map();
  for (const x of t) for (const c of this.names(x)) { const k = this.norm(c.name); if (k !== this.norm(cur.name) && !used.includes(k)) n.set(c.name, (n.get(c.name) || 0) + 1); }
  return [...n.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map((x) => x[0]);
};

// ---------- Salon : réglages ----------
function featPicker(host) {
  const f = S.featSet || { time: 30, wins: 1, style: 'fr' };
  const seg = (key, vals) => `<div class="seg rounds n${vals.length}">${vals.map(([v, l]) => `<button class="${f[key] === v ? 'on' : ''}" data-feat="${key}" data-v="${v}" ${host ? '' : 'disabled'}>${l}</button>`).join('')}</div>`;
  return `
    <div class="panel-block"><h2 class="h2">Artistes de départ</h2>${seg('style', Object.entries(FEAT_STYLES).map(([k, v]) => [k, v.label]))}
      <p class="help">C'est juste le premier nom. Ensuite, tous les artistes sont permis.</p></div>
    <div class="panel-block"><h2 class="h2">Temps par tour</h2>${seg('time', [15, 20, 30, 45].map((n) => [n, n + ' s']))}
      ${S.players.length === 1 && f.time > 30 ? '<p class="help">À 45 s, la partie ne compte pas pour le classement.</p>' : ''}</div>
    ${S.players.length > 1 ? `<div class="panel-block"><h2 class="h2">Manches à gagner</h2>${seg('wins', [1, 2, 3].map((n) => [n, n]))}</div>` : ''}
    ${host ? '' : '<p class="help">C\'est le maître du jeu qui choisit.</p>'}`;
}
function bindFeatPicker() {
  $app.querySelectorAll('[data-feat]').forEach((b) => (b.onclick = () => call('settings', { feat: { [b.dataset.feat]: b.dataset.feat === 'style' ? b.dataset.v : +b.dataset.v } })));
}

// ---------- La table ----------
// places autour de l'artiste, dans l'ordre des tours. Je suis toujours en bas à gauche.
// À partir de 5 joueurs : des places de chaque côté, et une rangée en haut. [x, y] en %.
const FEAT_SEATS = { 1: [], 2: [[13, 52], [87, 52]], 3: [[13, 66], [50, 15], [87, 66]], 4: [[13, 78], [13, 24], [87, 24], [87, 78]] };
function featPlaces(n, tel) {
  if (n <= 4) return FEAT_SEATS[n];
  // au téléphone la largeur manque : plus de monde sur les côtés ; sur PC, plus de monde en haut
  const side = tel ? (n >= 8 ? 3 : 2) : 2, top = n - side * 2;
  const x = tel ? 11 : 8, ys = side === 3 ? [88, 62, 36] : tel ? [84, 50] : [82, 46];
  const w = tel ? [0, 0, 36, 56, 76][top] || 0 : Math.min(74, 19 * (top - 1));
  return [...ys.map((y) => [x, y]), ...Array.from({ length: top }, (_, i) => [top === 1 ? 50 : 50 - w / 2 + (w * i) / (top - 1), 11]), ...[...ys].reverse().map((y) => [100 - x, y])];
}

function featSeats(f) {
  const n = f.order.length;
  if (n < 2) return '';
  const at = Math.max(0, f.order.indexOf(S.you));
  const pc = featPlaces(n, false), tel = featPlaces(n, true);
  return f.order.map((_, i) => f.order[(at + i) % n]).map((id, i) => {
    const p = playerById(id) || { name: '?', color: '#888' };
    return `<div class="ft-seat" data-seat="${h(id)}" style="--c:${p.color};--x:${pc[i][0]}%;--y:${pc[i][1]}%;--mx:${tel[i][0]}%;--my:${tel[i][1]}%"><span class="ft-ava">${initial(p.name)}</span><b class="ellipsis">${id === S.you ? 'Toi' : h(p.name)}</b><small></small></div>`;
  }).join('');
}

function renderFeat() {
  const f = S.feat;
  if (!f) return;
  const tableId = f.round + ':' + f.order.join();
  if (L.ftTable !== tableId || !document.getElementById('ftGame')) {
    L.ftTable = tableId;
    L.ftView = null;
    L.ftCur = null;
    $app.innerHTML = `
    <section class="ft n${f.order.length} ${f.order.length > 4 ? 'many' : ''} ${f.order.length > 7 ? 'full' : ''} ${S.board ? 'with-bd' : ''}" id="ftGame">
      <div class="who-top ft-top"><p class="dim" id="ftHead"></p><div id="ftBar"></div>${boardSlot()}</div>
      ${boardAside()}
      <div class="ft-col">
      <div class="ft-arena" id="ftArena">
        ${featSeats(f)}
        <i class="ft-ball" id="ftBall"></i>
        <div class="ft-center">
          <div class="ft-disc" id="ftDisc"></div>
          <h1 class="ft-name" id="ftName"></h1>
          <p class="ft-sub" id="ftSub"></p>
        </div>
      </div>
      <div class="ft-proof" id="ftProof"></div>
      <div class="ft-zone" id="ftZone"></div>
      <div class="ft-chain" id="ftChain"></div>
      </div>
    </section>`;
  }
  const view = f.id + ':' + f.status;
  const fresh = L.ftView !== view;
  L.ftView = view;
  const mine = f.turn === S.you, solo = f.order.length === 1;
  const turnP = playerById(f.turn) || { name: '?', color: '#fff' };
  const $ = (id) => document.getElementById(id);

  $('ftHead').innerHTML = `${solo ? 'Chaîne' : S.feat.target > 1 ? `Manche ${f.round}, premier à ${f.target}` : 'Battle de Feat'}<span class="sec-score">${f.length} feat${f.length > 1 ? 's' : ''}</span>`;

  // les joueurs
  $app.querySelectorAll('[data-seat]').forEach((el) => {
    const id = el.dataset.seat, alive = f.alive.includes(id);
    el.classList.toggle('on', id === f.turn && f.status !== 'round' && alive);
    el.classList.toggle('dead', !alive);
    el.querySelector('small').textContent = !alive ? 'éliminé' : f.target > 1 ? `${f.wins[id] || 0}/${f.target}` : '';
  });

  // l'artiste au centre
  const curKey = f.cur.id + f.chain.length;
  if (L.ftCur !== curKey) {
    L.ftCur = curKey;
    const disc = $('ftDisc');
    disc.style.setProperty('--c', (playerById((f.last || {}).by) || {}).color || '#fff');
    disc.innerHTML = `<img src="${img(f.cur.picture)}" alt="" onerror="this.src='${PH}'" />`;
    $('ftName').textContent = f.cur.name;
    $('ftName').classList.toggle('long', f.cur.name.length > 14);
    Backdrop.set(f.cur.picture);
    Fx.anim(disc, [{ transform: 'scale(1.5) rotate(-8deg)', opacity: 0 }, { transform: 'scale(.93)', opacity: 1, offset: 0.55 }, { transform: 'none', opacity: 1 }], { duration: 420, easing: 'cubic-bezier(.2,.9,.3,1)' });
    Fx.slam($('ftName'));
  }

  if (fresh) {
    if (f.status === 'turn') {
      $('ftBar').innerHTML = timeBar(f.endsMs, f.totalMs);
      Fx.countdown(f.endsMs, (s) => { const el = $('ftSub'); if (el && S.feat && S.feat.status === 'turn') { el.dataset.s = s; el.classList.toggle('hot', s <= 5); featSub(); } });
      // la balle change de mains
      const seat = $app.querySelector(`[data-seat="${CSS.escape(f.turn)}"]`), ball = $('ftBall');
      if (seat && ball) {
        ball.style.setProperty('--c', turnP.color);
        ball.style.left = seat.offsetLeft + 'px'; ball.style.top = seat.offsetTop + 'px';
        setTimeout(() => { if (seat.isConnected) Fx.pop(seat.querySelector('.ft-ava'), 1.18); }, 380);
        if (mine && !solo) Sfx.turn();
      }
      featZone(f, mine, turnP);
    } else {
      Fx.countdown(null);
      $('ftBar').innerHTML = '<div class="tbar"></div>';
    }
    if (f.status === 'hit') {
      const by = playerById(f.last.by) || turnP;
      Sfx.ok();
      Fx.burst($('ftDisc'), [by.color, '#fff'], 26, 1.4);
      if (f.last.proof.key) Player.play(f.last.proof.key, 26000, null, 8);
      $('ftZone').innerHTML = `<p class="ft-big ok">${f.last.by === S.you ? 'Validé !' : h(by.name) + ' passe la balle'}</p>`;
      Fx.slam($('ftZone').firstElementChild);
    }
    if (f.status === 'out') {
      const p = playerById(f.out.pid) || { name: 'Le joueur' };
      Player.stop();
      Sfx.fall();
      Fx.flash('ko');
      Fx.shake($('ftArena'));
      const me = f.out.pid === S.you;
      $('ftZone').innerHTML = `<p class="ft-big ko">${solo ? 'Fin de la chaîne' : me ? 'Tu es éliminé' : h(p.name) + ' est éliminé'}</p><p class="dim" id="ftIdeas">${f.out.why === 'temps' ? 'Temps écoulé.' : 'Il a séché.'.replace('Il a', me ? 'Tu as' : 'Il a')}</p>`;
      Fx.slam($('ftZone').firstElementChild);
      const tag = view;
      Feat.ideas(f.out.cur, f.used).then((l) => { const el = $('ftIdeas'); if (el && L.ftView === tag && l.length) el.innerHTML = `Avec ${h(f.out.cur.name)}, on pouvait dire <b>${l.map(h).join('</b>, <b>')}</b>.`; }).catch(() => {});
    }
    if (f.status === 'round') {
      const w = playerById(f.winner) || { name: '?' };
      Sfx.win();
      $('ftZone').innerHTML = `<p class="ft-big">${f.winner === S.you ? 'Tu gagnes la manche' : h(w.name) + ' gagne la manche'}</p><p class="dim">Manche suivante dans un instant.</p>`;
      Fx.slam($('ftZone').firstElementChild);
    }
    featProof(f);
    featChain(f);
  }

  // une proposition est en cours de vérification, ou vient d'être refusée
  const wrap = $('ftZone');
  wrap.classList.toggle('checking', !!f.trying && f.status === 'turn');
  if (f.status === 'turn' && !mine) {
    const live = $('ftLive');
    if (live && f.trying) live.innerHTML = `<img src="${img(f.trying.picture)}" alt="" /><b>${h(f.trying.name)}</b><span class="dim">on vérifie…</span>`;
    if (f.miss && L.ftMiss !== f.id + f.miss.n) {
      L.ftMiss = f.id + f.miss.n;
      Sfx.ko();
      if (live) { live.innerHTML = `<b class="ko">${h(f.miss.name)}</b><span class="dim">pas de feat trouvé</span>`; Fx.shake(live); }
    }
  }
  featSub();
  boardLive();
}

function featSub() {
  const el = document.getElementById('ftSub'), f = S && S.feat;
  if (!el || !f) return;
  el.innerHTML = f.status === 'turn' ? `<b>${el.dataset.s || ''}</b>` : '&nbsp;';
}

// la preuve : le morceau qui relie les deux derniers artistes
function featProof(f) {
  const el = document.getElementById('ftProof');
  if (!f.last) { el.innerHTML = `<p class="dim">Qui a fait un feat avec ${h(f.cur.name)} ?</p>`; return; }
  const p = f.last.proof;
  el.innerHTML = `<img src="${img(p.cover)}" alt="" onerror="this.src='${PH}'" /><div class="ellipsis"><b>${h(p.title)}</b><span class="dim">${h(p.artist)}</span></div><em>Preuve</em>`;
  if (f.status === 'hit') Fx.anim(el, [{ transform: 'translateY(26px) scale(.9)', opacity: 0 }, { transform: 'translateY(-4px) scale(1.02)', opacity: 1, offset: 0.6 }, { transform: 'none', opacity: 1 }], { duration: 420, delay: 120, fill: 'backwards', easing: 'cubic-bezier(.2,.9,.3,1)' });
}

function featChain(f) {
  const el = document.getElementById('ftChain');
  if (f.chain.length < 2) { el.innerHTML = ''; return; }
  el.innerHTML = f.chain.map((x) => {
    const p = x.start ? null : playerById(x.by);
    return `${x.start ? '<span class="ft-link start"></span>' : `<span class="ft-link" title="${h(x.proof.title)}"></span>`}<span class="ft-node" style="--c:${p ? p.color : 'rgba(255,255,255,.35)'}"><img src="${img(x.artist.picture)}" alt="" /><b class="ellipsis">${h(x.artist.name)}</b></span>`;
  }).join('');
  el.scrollLeft = el.scrollWidth;
}

// zone du bas : ma barre de recherche, ou ce que tape le joueur en direct
function featZone(f, mine, turnP) {
  const zone = document.getElementById('ftZone');
  if (!mine) {
    const dead = !f.alive.includes(S.you) && f.order.includes(S.you);
    zone.innerHTML = `<p class="ft-turn">${dead ? 'Tu es éliminé. ' : ''}Au tour de ${dot(turnP)}</p><div class="ft-live" id="ftLive"><span class="dim">réfléchit…</span></div>`;
    return;
  }
  zone.innerHTML = `
    <div class="ft-sug" id="ftSuggest"></div>
    <form class="sec-form ft-form" id="ftForm" autocomplete="off">
        <input class="field fx-type" id="ftInput" maxlength="60" placeholder="Un feat avec ${h(f.cur.name)}…" aria-label="Un artiste qui a fait un feat avec ${h(f.cur.name)}" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="send" />
      <button class="pill" type="submit">Valider</button>
    </form>
    <p class="sec-fb" id="ftFb" aria-live="polite"></p>
    <button class="textbtn sec-pass" id="ftPass" type="button">Je sèche</button>`;
  const input = document.getElementById('ftInput'), box = document.getElementById('ftSuggest'), form = document.getElementById('ftForm');
  const fb = (txt, cls) => { const el = document.getElementById('ftFb'); if (el) { el.textContent = txt; el.className = 'sec-fb ' + (cls || ''); Fx.slam(el); } };
  let list = [], sel = 0, timer = null, busy = false, asked = '';
  const draw = () => {
    box.innerHTML = list.map((a, i) => `<button class="ft-chip ${i === sel ? 'sel' : ''}" data-i="${i}" type="button"><img src="${img(a.picture)}" alt="" /><b>${h(a.name)}</b></button>`).join('');
    box.querySelectorAll('.ft-chip').forEach((b) => {
      b.onpointerdown = (e) => e.preventDefault(); // le clavier du téléphone reste ouvert
      b.onclick = () => submit(list[+b.dataset.i]);
    });
    const cur = box.querySelector('.sel');
    if (cur) box.scrollLeft = Math.max(0, cur.offsetLeft - 20);
  };
  const look = async (v) => {
    asked = v;
    try { const r = await Feat.search(v); if (asked !== v || !input.isConnected) return; list = r; sel = 0; draw(); return r; } catch { return []; }
  };
  input.oninput = () => {
    const v = input.value.trim();
    socket.emit('fType', { text: input.value });
    clearTimeout(timer);
    if (v.length < 2) { asked = ''; list = []; return draw(); }
    timer = setTimeout(() => look(v), 160);
  };
  input.onkeydown = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (!list.length) return; e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length; draw(); } // flèches : suggestion suivante
  };
  const refuse = (msg) => {
    Sfx.ko(); Fx.flash('ko'); Fx.shake(form);
    form.classList.remove('bad'); void form.offsetWidth; form.classList.add('bad');
    fb(msg, 'ko');
    input.value = '';
    input.focus({ preventScroll: true });
  };
  async function submit(a) {
    if (!a || busy) return;
    busy = true;
    list = []; asked = ''; clearTimeout(timer); draw();
    input.value = a.name;
    try {
      if (f.used.includes(Feat.norm(a.name))) return refuse(`${a.name} a déjà été cité.`);
      form.classList.add('wait');
      fb(`${f.cur.name} et ${a.name}, on cherche le morceau…`);
      const art = { id: a.id, name: a.name, picture: a.picture };
      const t = await call('fTry', { id: f.id, artist: art });
      if (t.error) return refuse(t.error);
      let proof = null;
      try { proof = await Feat.find(f.cur, a); } catch {}
      if (!proof) { call('fMiss', { id: f.id }); return refuse(`Aucun feat trouvé entre ${f.cur.name} et ${a.name}.`); }
      const r = await call('fPlay', { id: f.id, artist: art, proof });
      if (r.error) return refuse(r.error);
    } finally { busy = false; form.classList.remove('wait'); }
  }
  form.onsubmit = async (e) => {
    e.preventDefault();
    const v = input.value.trim();
    if (!v || busy) return;
    clearTimeout(timer);
    // tapé trop vite pour les suggestions : on va chercher l'artiste
    const l = asked === v && list.length ? list : (await look(v)) || [];
    const exact = l.find((x) => Feat.norm(x.name) === Feat.norm(v));
    submit(sel ? l[sel] : exact || l[0]);
    if (!l.length) refuse('Artiste introuvable.');
  };
  let sure = false;
  const pass = document.getElementById('ftPass');
  pass.onclick = async () => {
    if (!sure) { sure = true; pass.textContent = f.order.length > 1 ? 'Sûr ? Tu seras éliminé' : 'Sûr ? La chaîne s’arrête'; setTimeout(() => { sure = false; if (pass.isConnected) pass.textContent = 'Je sèche'; }, 2500); return; }
    const r = await call('fPass', { id: f.id });
    if (r.error) toast(r.error, 'error');
  };
  input.focus({ preventScroll: true });
}

socket.on('fTyping', ({ pid, text }) => {
  const el = document.getElementById('ftLive');
  if (!el || !S || !S.feat || S.feat.turn !== pid || S.feat.trying) return;
  el.innerHTML = text ? `<b>${h(text)}</b><i class="caret"></i>` : '<span class="dim">réfléchit…</span>';
});

function renderFeatEnd() {
  const E = S.featEnd || { chain: [], length: 0 };
  const scores = S.scores || [];
  const multi = scores.length > 1;
  const w = playerById(E.winner) || scores[0] || { name: '' };
  let record = 0;
  if (L.endFor !== S.code + 'feat') {
    L.endFor = S.code + 'feat';
    Fx.countdown(null);
    Player.stop();
    if (!multi) { record = store.get('hv-feat-record') || 0; L.featNew = E.length > record; if (L.featNew) store.set('hv-feat-record', E.length); L.featOld = record; }
    if (multi || E.length > 2) { confetti(); Sfx.win(); }
  }
  const last = E.chain[E.chain.length - 1];
  Backdrop.set(last ? last.artist.picture : null);
  $app.innerHTML = `
  <section class="mode-end">
    <p class="kicker">Battle de Feat</p>
    <h1 class="mega">${multi ? h(w.name) : `<span id="endCount">${E.length}</span> feat${E.length > 1 ? 's' : ''}`}</h1>
    <p class="lede">${multi ? `est le dernier debout. La chaîne a tenu ${E.length} feat${E.length > 1 ? 's' : ''}.` : L.featNew ? 'Nouveau record !' : `Ton record : ${Math.max(L.featOld || 0, E.length)}.`}</p>
    ${multi ? `<ol class="end-scores">${scores.map((s, i) => `<li><span class="rk">${i + 1}</span>${dot(playerById(s.id) || s)}${E.rounds > 1 ? `<span class="dim small">${s.wins} manche${s.wins > 1 ? 's' : ''}</span>` : ''}<b>${s.score} feat${s.score > 1 ? 's' : ''}</b></li>`).join('')}</ol>` : ''}
    ${boardEnd()}
    <h2 class="h2" style="margin-top:36px">La chaîne, morceau par morceau</h2>
    <ol class="ft-list">
      ${E.chain.map((x) => x.start
        ? `<li class="start"><img class="round" src="${img(x.artist.picture)}" alt="" /><div><b>${h(x.artist.name)}</b><span class="dim">artiste de départ</span></div></li>`
        : `<li><img src="${img(x.proof.cover)}" alt="" /><div class="ellipsis"><b>${h(x.from.name)} et ${h(x.artist.name)}</b><span class="dim">${h(x.proof.title)}</span></div>${multi && playerById(x.by) ? dot(playerById(x.by)) : ''}${x.proof.key ? `<button class="ft-listen" data-listen="${h(x.proof.key)}" aria-label="Écouter ${h(x.proof.title)}">▶</button>` : ''}</li>`).join('')}
    </ol>
    ${endButtons()}
  </section>`;
  if (!multi) Fx.count(document.getElementById('endCount'), 0, E.length, 700);
  $app.querySelectorAll('[data-listen]').forEach((b) => (b.onclick = () => { const k = b.dataset.listen; if (Player.curKey === k) Player.stop(); else Player.play(k, 28000, null, 0); }));
  bindModeEnd(() => shareCard({
    kicker: 'Battle de Feat', big: `${E.length} feats`, sub: multi ? `${w.name} est le dernier debout` : 'd’affilée, sans me tromper',
    rows: E.chain.filter((x) => !x.start).slice(-10).map((x) => ({ cover: x.proof.cover, title: `${x.from.name} et ${x.artist.name}`, artist: x.proof.title })),
    foot: 'Tu tiens combien de feats ?', text: `On a enchaîné ${E.length} feats sur HitVersus. Tu tiens combien ?`, path: '/?jeu=feat',
  }));
}
