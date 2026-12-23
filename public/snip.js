'use strict';
// =====================================================================
// 0,2 seconde (mode « seconde »)
// =====================================================================
// Lecteur d'extrait : le son est chargé en entier puis joué au millième près, 0,2 s font vraiment 0,2 s.
// Si le navigateur refuse (rare), on retombe sur le lecteur classique, un peu moins précis.
const Snip = {
  bufs: new Map(), // clé -> promesse du son décodé (on n'en garde que 3 : c'est lourd)
  token: null,
  node: null,
  last: null,
  load(key) {
    if (!key) return Promise.resolve(null);
    if (!this.bufs.has(key)) {
      const p = (async () => {
        const c = Sfx.get();
        if (!c || !c.decodeAudioData) return null;
        const r = await fetch(Player.url(key));
        if (!r.ok) return null;
        const data = await r.arrayBuffer();
        return new Promise((ok) => { const q = c.decodeAudioData(data, ok, () => ok(null)); if (q && q.catch) q.catch(() => ok(null)); });
      })().catch(() => null);
      this.bufs.set(key, p);
      while (this.bufs.size > 3) this.bufs.delete(this.bufs.keys().next().value);
    }
    return this.bufs.get(key);
  },
  // Un départ qui accroche : dans les 3 secondes qui suivent, le moment où le son frappe le plus fort.
  // Sans ça, 0,2 seconde peut tomber sur un silence. Même calcul chez tout le monde, donc même extrait.
  hook(buf, offset) {
    if (buf._hook != null) return buf._hook;
    const d = buf.getChannelData(0), sr = buf.sampleRate, w = Math.floor(sr * 0.05);
    const from = Math.floor(Math.min(offset, Math.max(0, buf.duration - 20)) * sr);
    const e = [];
    for (let i = 0; i < 60 && from + (i + 1) * w < d.length; i++) {
      let s = 0;
      for (let k = from + i * w; k < from + (i + 1) * w; k += 4) s += d[k] * d[k];
      e.push(Math.sqrt(s / (w / 4)));
    }
    let best = 0, score = -1;
    for (let i = 1; i + 3 < e.length; i++) {
      const rise = e[i] - e[i - 1], body = (e[i] + e[i + 1] + e[i + 2] + e[i + 3]) / 4;
      const sc = body + rise * 0.8;
      if (sc > score) { score = sc; best = i; }
    }
    buf._hook = Math.max(0, from / sr + best * 0.05 - 0.012);
    return buf._hook;
  },
  halt() {
    if (this.node) { try { this.node.onended = null; this.node.stop(); } catch {} this.node = null; }
    cancelAnimationFrame(this.raf);
    clearInterval(this.iv);
  },
  async play(key, offset, sec) {
    if (!key) return;
    const token = (this.token = {});
    this.last = [key, offset, sec];
    this.halt();
    Player.stop();
    const c = Sfx.get();
    const buf = await Promise.race([this.load(key), new Promise((r) => setTimeout(() => r(undefined), 6000))]);
    if (this.token !== token) return;
    if (!c || !buf) return this.playTag(token, key, offset, sec);
    if (c.state !== 'running') { try { await Promise.race([c.resume(), new Promise((r) => setTimeout(r, 400))]); } catch {} }
    if (this.token !== token) return;
    if (c.state !== 'running') { showUnlock(); return; }
    const start = this.hook(buf, offset), dur = Math.min(sec, buf.duration - start);
    const n = c.createBufferSource(), g = c.createGain(), t = c.currentTime + 0.02;
    n.buffer = buf;
    // coupe nette, mais sans « clic »
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), t + 0.004);
    g.gain.setValueAtTime(Math.max(0.0002, volume), t + Math.max(0.005, dur - 0.006));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    n.connect(g).connect(c.destination);
    n.start(t, start, dur + 0.01);
    this.node = n;
    this.gain = g;
    secPlaying(sec, () => c.currentTime - t, () => this.token === token);
  },
  async playTag(token, key, offset, sec) {
    const src = Player.get(key);
    const a = Player.touch ? Player.getMain() : src;
    await Player.ensureSrc(key, src);
    if (this.token !== token) return;
    if (a !== src && a.src !== src.src) a.src = src.src;
    a.volume = volume;
    Player.cur = a;
    Player.curKey = key;
    if (a.readyState < 1) await new Promise((res) => { a.addEventListener('loadedmetadata', res, { once: true }); setTimeout(res, 4000); });
    if (this.token !== token) return;
    try { a.currentTime = offset; } catch {}
    if (a.seeking || a.readyState < 3) await new Promise((res) => { a.addEventListener('canplay', res, { once: true }); a.addEventListener('seeked', res, { once: true }); setTimeout(res, 2500); });
    if (this.token !== token) return;
    try { await a.play(); } catch (e) { if (e.name === 'NotAllowedError') showUnlock(); return; }
    if (this.token !== token) return a.pause();
    const p0 = a.currentTime, t0 = performance.now();
    const at = () => Math.max(a.currentTime - p0, (performance.now() - t0) / 1000 - 0.05);
    this.iv = setInterval(() => { if (this.token !== token) return clearInterval(this.iv); if (at() >= sec) { clearInterval(this.iv); a.pause(); } }, 8);
    secPlaying(sec, at, () => this.token === token);
  },
  again() { if (this.last) this.play(...this.last); },
  stop() { this.token = null; this.halt(); Player.stop(); },
};

const secFmt = (s) => String(s).replace('.', ',') + ' s';

// ---- la frise : un bloc par palier, fait de petites barres comme une onde sonore ----
const SEC_BARS = [3, 5, 6, 8, 11, 15];
function secStrip(q, lvl) {
  let seed = [...q.id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
  let k = 0;
  return q.levels.map((s, i) => `
    <span class="sec-seg ${i <= lvl ? 'on' : ''} ${i === lvl ? 'cur' : ''}" data-seg="${i}" style="flex:${SEC_BARS[i]}">
      <span class="sec-wave">${Array.from({ length: SEC_BARS[i] }, () => { k++; const v = 0.28 + 0.72 * Math.abs(Math.sin(k * 0.55 + rnd() * 1.6)) * (0.55 + rnd() * 0.45); return `<i style="--h:${v.toFixed(2)}"></i>`; }).join('')}</span>
      <small>${secFmt(s)}</small>
    </span>`).join('');
}
// la lecture avance sur les barres
function secPlaying(sec, at, alive) {
  const el = document.getElementById('secStrip');
  if (!el || !S || !S.sec) return;
  const levels = S.sec.levels;
  const segs = [...el.querySelectorAll('.sec-seg')];
  const bars = [];
  segs.forEach((sg, i) => { const a = i ? levels[i - 1] : 0, b = levels[i]; const l = [...sg.querySelectorAll('.sec-wave i')]; l.forEach((x, k) => bars.push([a + ((b - a) * k) / l.length, x])); });
  bars.forEach(([, x]) => x.classList.remove('hit'));
  el.classList.add('live');
  const disc = document.getElementById('secDisc');
  if (disc) Fx.anim(disc, [{ transform: 'scale(1)' }, { transform: 'scale(1.16)', offset: 0.25 }, { transform: 'scale(1)' }], { duration: Math.max(260, Math.min(520, sec * 1000)), easing: 'ease-out' });
  const step = () => {
    if (!alive() || !el.isConnected) return;
    const t = at();
    for (const [b, x] of bars) if (b <= t && b < sec) x.classList.add('hit');
    if (t < sec) Snip.raf = requestAnimationFrame(step);
    else { el.classList.remove('live'); setTimeout(() => { if (alive()) bars.forEach(([, x]) => x.classList.remove('hit')); }, 260); }
  };
  step();
}

function secPlayers(q, res) {
  const byId = Object.fromEntries(q.players.map((x) => [x.id, x]));
  return `<ul class="sec-list">${(S.scores || []).map((sc) => {
    const p = playerById(sc.id) || sc;
    const x = byId[sc.id];
    const at = x ? secFmt(q.levels[x.lvl]) : '';
    const st = !x ? '' : x.found ? `<span class="ok">les deux à ${at}${x.first ? ', le premier' : ''}</span>`
      : `<span class="${x.artist || x.title ? '' : 'dim'}">${x.artist ? 'a l’artiste' : x.title ? 'a le titre' : x.passed ? 'a passé' : res ? 'pas trouvé' : 'cherche…'}${!res && !x.passed ? ` <span class="dim">${at}</span>` : ''}</span>`;
    return `<li>${dot(p)}<span class="small">${st}</span><b>${sc.score}${x && x.pts && res ? ` <small class="ok">+${x.pts}</small>` : ''}</b></li>`;
  }).join('')}</ul>`;
}

function secSlots(q) {
  const one = (k, label) => `<div class="sec-slot ${q.got[k] ? 'found' : ''}" data-slot-k="${k}"><small>${label}</small><b>${q.got[k] ? h(q.got[k]) : '?'}</b></div>`;
  return one('artist', 'Artiste') + one('title', 'Titre');
}

function renderSecond() {
  const q = S.sec;
  if (!q) return;
  const view = q.id + ':' + q.status;
  const me = q.me || { lvl: 0, found: false, passed: false, pts: 0 };
  Snip.load(q.audio).then(() => { if (S && S.sec && S.sec.id === q.id && q.nextAudio) Snip.load(q.nextAudio); });

  // même manche, même étape : on met juste à jour ce qui bouge (la barre de saisie ne bouge pas)
  if (L.secView === view && document.getElementById('secGame')) { boardLive(); return secPatch(q, me); }
  L.secView = view;

  if (q.status === 'reveal') {
    Snip.stop();
    Fx.countdown(null);
    Backdrop.set(q.song.cover);
    Player.play(q.audio, 6000, null, q.offset);
    const half = !me.found && (me.artist || me.title);
    $app.innerHTML = `
    <section class="secgame sec-answer ${S.board ? 'with-bd' : ''}" id="secGame">
      <div class="who-top"><p class="dim">Son ${q.index + 1} sur ${q.total}</p>${boardSlot()}</div>
      ${boardAside()}
      <div class="sec-reveal">
        <img class="sec-cover" src="${img(q.song.cover)}" alt="" onerror="this.src='${PH}'" />
        <div>
          <p class="${me.found ? 'ok' : 'dim'} sec-verdict">${me.found ? `Trouvé à ${secFmt(q.levels[me.lvl])}, +${me.pts} points` : half ? `Tu avais ${me.artist ? 'l’artiste' : 'le titre'}, +${me.pts} point${me.pts > 1 ? 's' : ''}` : 'C’était'}</p>
          <h1 class="big">${h(q.song.title)}</h1>
          <p class="artist">${h(q.song.artist)}</p>
          ${q.players.length > 1 ? secPlayers(q, true) : ''}
        </div>
      </div>
    </section>`;
    const cov = $app.querySelector('.sec-cover');
    Fx.anim(cov, [{ transform: 'rotateY(80deg) scale(.86)', opacity: 0 }, { transform: 'rotateY(-7deg) scale(1.03)', opacity: 1, offset: 0.6 }, { transform: 'none', opacity: 1 }], { duration: 520, easing: 'cubic-bezier(.2,.8,.2,1)' });
    Fx.enter($app.querySelector('.sec-reveal h1'));
    boardLive();
    return;
  }

  Backdrop.set(null);
  $app.innerHTML = `
  <section class="secgame ${S.board ? 'with-bd' : ''}" id="secGame">
    <div class="who-top">
      <p class="dim">Son ${q.index + 1} sur ${q.total}${S.preset ? ' · ' + h(S.preset.name) : ''}<span class="sec-score">${(S.scores.find((x) => x.id === S.you) || {}).score || 0} pts</span></p>
      <div id="secBar">${timeBar(q.endsMs, q.totalMs)}</div>
      ${boardSlot()}
    </div>
    ${boardAside()}
    <div class="sec-main">
      <button class="sec-disc" id="secDisc" type="button" aria-label="Réécouter l'extrait"><span id="secNum">${secFmt(q.levels[me.lvl])}</span><small>Réécouter</small></button>
      <div class="sec-strip" id="secStrip" aria-hidden="true">${secStrip(q, me.lvl)}</div>
      <div class="sec-slots" id="secSlots">${secSlots(q)}</div>
      <form class="sec-form" id="secForm" autocomplete="off">
        <input class="field fx-type" id="secInput" maxlength="100" placeholder="Artiste, titre, ou les deux" aria-label="Artiste, titre, ou les deux" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="send" />
        <button class="pill" type="submit">Valider</button>
      </form>
      <p class="sec-fb" id="secFb" aria-live="polite"></p>
      <div class="sec-tools" id="secTools">
        <button class="pill ghost" id="secMore" type="button"></button>
        <button class="pill ghost" id="secPass" type="button">Passer</button>
      </div>
      <div id="secPlayers"></div>
    </div>
  </section>`;

  const input = document.getElementById('secInput');
  const form = document.getElementById('secForm');
  const focus = () => input.focus({ preventScroll: true });
  const fb = (txt, cls) => {
    const el = document.getElementById('secFb');
    if (!el) return;
    el.textContent = txt;
    el.className = 'sec-fb ' + (cls || '');
    Fx.slam(el);
  };
  const lvl = () => ((S.sec && S.sec.me) || me).lvl;
  document.getElementById('secDisc').onclick = () => { Snip.play(q.audio, q.offset, q.levels[lvl()]); focus(); };
  document.getElementById('secMore').onclick = async () => {
    const r = await call('sExtend', { id: q.id });
    if (r.error) return toast(r.error, 'error');
    Fx.pop(document.getElementById('secNum'), 1.25);
    Snip.play(q.audio, q.offset, q.levels[r.lvl]);
    focus();
  };
  document.getElementById('secPass').onclick = async () => {
    const r = await call('sPass', { id: q.id });
    if (r.error) toast(r.error, 'error');
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return focus();
    Fx.pop(form, 0.985);
    const r = await call('sGuess', { id: q.id, text });
    if (r.error) return fb(r.error, 'ko');
    if (r.gained) {
      input.value = '';
      form.classList.remove('bad');
      for (const k of ['artist', 'title']) if (r[k]) {
        const el = document.querySelector(`[data-slot-k="${k}"]`);
        if (el) { Fx.anim(el, [{ transform: 'rotateX(0)' }, { transform: 'rotateX(88deg)', offset: 0.35 }, { transform: 'rotateX(-12deg) scale(1.06)', offset: 0.7 }, { transform: 'none' }], { duration: 460, easing: 'cubic-bezier(.2,.8,.2,1)' }); Fx.burst(el, ['#7dffb2', '#fff'], r.done ? 22 : 14); }
      }
      if (r.done) { Sfx.ok(); Fx.flash('ok'); fb(`Les deux ! +${r.gained}${r.first ? ', premier à trouver' : ''}`, 'ok'); }
      else { Sfx.part(); fb(r.artist ? `Oui, c’est l’artiste. +${r.gained}. Et le titre ?` : `Oui, c’est le titre. +${r.gained}. Et l’artiste ?`, 'ok'); }
      return;
    }
    if (r.already) { input.value = ''; return fb('Déjà trouvé, il manque l’autre.', 'close'); }
    if (r.close) { input.select(); Fx.shake(form); return fb('Presque, vérifie l’orthographe.', 'close'); }
    Sfx.ko();
    Fx.flash('ko');
    Fx.shake(form);
    form.classList.remove('bad'); void form.offsetWidth; form.classList.add('bad');
    input.value = '';
    fb('Non.', 'ko');
  };

  if (!me.found && !me.passed) Snip.play(q.audio, q.offset, q.levels[me.lvl]);
  Fx.countdown(q.endsMs);
  focus();
  boardLive();
  secPatch(q, me);
}

// mise à jour sans redessiner (on garde ce qui est tapé dans la barre)
function secPatch(q, me) {
  const done = me.found || me.passed;
  const set = (id, fn) => { const el = document.getElementById(id); if (el) fn(el); };
  set('secNum', (el) => { el.textContent = secFmt(q.levels[me.lvl]); });
  document.querySelectorAll('#secStrip .sec-seg').forEach((x, i) => { x.classList.toggle('on', i <= me.lvl); x.classList.toggle('cur', i === me.lvl); });
  for (const k of ['artist', 'title']) {
    const el = document.querySelector(`[data-slot-k="${k}"]`);
    if (el && q.got[k] && !el.classList.contains('found')) { el.classList.add('found'); el.querySelector('b').textContent = q.got[k]; }
  }
  set('secMore', (el) => {
    const next = q.levels[me.lvl + 1];
    el.disabled = done || next == null;
    el.innerHTML = next == null ? 'Extrait complet' : `Écouter ${secFmt(next)} <small>points ×${q.mults[me.lvl + 1]}</small>`;
  });
  set('secPass', (el) => { el.disabled = done; el.textContent = me.artist || me.title ? 'Suivant' : 'Passer'; });
  set('secForm', (el) => el.classList.toggle('hidden', done));
  const wait = q.players.filter((x) => !x.found && !x.passed && x.id !== S.you).length;
  if (done && wait) set('secFb', (el) => { el.textContent = me.found ? `Les deux ! +${me.pts} points. On attend les autres…` : 'On attend les autres…'; });
  const sc = document.querySelector('.sec-score'), v = ((S.scores || []).find((x) => x.id === S.you) || {}).score || 0;
  if (sc && parseInt(sc.textContent, 10) !== v) { sc.textContent = v + ' pts'; Fx.pop(sc, 1.3); }
  set('secPlayers', (el) => { el.innerHTML = q.players.length > 1 ? secPlayers(q, false) : ''; });
}

function renderSecondEnd() {
  const E = S.secEnd || { songs: [], levels: [] };
  const scores = S.scores || [];
  const top = scores[0];
  const multi = scores.length > 1;
  Snip.stop();
  const found = (sid) => E.songs.filter((s) => (s.results.find((r) => r.id === sid) || {}).found).length;
  const best = (sid) => E.songs.filter((s) => { const r = s.results.find((x) => x.id === sid); return r && r.found && r.lvl === 0; }).length;
  Backdrop.set(E.songs[0] && E.songs[0].cover);
  if (L.endFor !== S.code + 'seconde') { L.endFor = S.code + 'seconde'; confetti(); Sfx.win(); }
  const meScore = scores.find((x) => x.id === S.you) || top || { score: 0 };
  $app.innerHTML = `
  <section class="mode-end">
    <p class="kicker">0,2 seconde${S.preset ? ' · ' + h(S.preset.name) : ''}</p>
    <h1 class="mega">${multi ? h(top.name) : `<span id="endCount">${top ? top.score : 0}</span> points`}</h1>
    <p class="lede">${multi ? `a la meilleure oreille, avec ${top.score} points.` : `${found(S.you)} son${found(S.you) > 1 ? 's' : ''} trouvé${found(S.you) > 1 ? 's' : ''} sur ${E.songs.length}${best(S.you) ? `, dont ${best(S.you)} en 0,2 seconde` : ''}.`}</p>
    ${multi ? `<ol class="end-scores">
      ${scores.map((s, i) => `<li><span class="rk">${i + 1}</span>${dot(playerById(s.id) || s)}<span class="dim small">${found(s.id)}/${E.songs.length} complets</span><b>${s.score} pts</b></li>`).join('')}
    </ol>` : ''}
    ${boardEnd()}
    <h2 class="h2" style="margin-top:36px">Les sons de la partie</h2>
    <ul class="whose sec-songs">
      ${E.songs.map((s) => `<li><img src="${img(s.cover)}" alt="" /><div class="ellipsis"><b>${h(s.title)}</b><span class="dim">${h(s.artist)}</span></div><span class="sec-res">${s.results.map((r) => {
        const p = playerById(r.id) || { name: '?', color: '#888' };
        return `<span class="who ${r.pts ? '' : 'miss'}" style="--c:${p.color}" title="${h(p.name)}"><i></i>${multi ? h(p.name) + ' ' : ''}${r.found ? secFmt(E.levels[r.lvl]) : r.artist ? 'artiste' : r.title ? 'titre' : 'raté'}</span>`;
      }).join('')}</span></li>`).join('')}
    </ul>
    ${endButtons()}
  </section>`;
  if (!multi) Fx.count(document.getElementById('endCount'), 0, top ? top.score : 0, 900);
  bindModeEnd(() => shareCard({
    kicker: '0,2 seconde' + (S.preset ? ' · ' + S.preset.name : ''),
    big: `${meScore.score} points`,
    sub: `${found(S.you)} son${found(S.you) > 1 ? 's' : ''} trouvé${found(S.you) > 1 ? 's' : ''} sur ${E.songs.length}`,
    rows: E.songs.slice(0, 10).map((s) => { const r = s.results.find((x) => x.id === S.you) || {}; return { cover: s.cover, title: s.title, artist: s.artist, tag: r.found ? secFmt(E.levels[r.lvl]) : r.pts ? 'à moitié' : 'raté', good: !!r.found }; }),
    foot: 'Tu fais mieux ?', text: `J’ai fait ${meScore.score} points au blind test en 0,2 seconde. Tu fais mieux ?`, path: '/?jeu=seconde',
  }));
}
