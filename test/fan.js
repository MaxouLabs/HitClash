// Test de « Tracklist » : N joueurs (serveur FAST=1 DEMO=1). Discographie inventée.
const { io } = require('socket.io-client');
const PORT = process.env.PORT || 3999, URL = 'http://localhost:' + PORT, N = parseInt(process.argv[2] || '3', 10);
const call = (s, ev, d) => new Promise((r) => s.emit(ev, d, r));
const ALB = ['Destin', 'M.I.L.S 2.0', 'M.I.L.S 3', 'Jefe'];
const W = ['Father Stretch My Hands Pt. 1', 'Father Stretch My Hands Pt. 2', 'Siiiiilver Surffffer Intermission', 'Rouge', 'Le Vent', 'Or', 'Or noir', 'Maman ne le sait pas', 'Binks to Binks 6', 'Exit Music (For A Film)', 'L\'odeur de l\'essence'];
const albums = ALB.map((title, a) => ({ title, year: 2016 + a, cover: '/api/demo-cover/' + a, tracks: W.map((w, i) => ({ did: 'd' + a + i, title: a ? 'abcd'[a] + 'zq ' + w : w, rank: 1000 * (i + 1), preview: '/api/demo-tone/' + i, feats: i === 4 ? ['Niska', 'Jul'] : i === 7 ? ['Niska'] : [] })), extras: ['Saint Pablo ' + 'wxyz'[a], 'Rouge vif'] }));
(async () => {
  let errors = 0, code; const fail = (m) => { errors++; console.log('ERREUR :', m); }, cs = [];
  for (let i = 0; i < N; i++) {
    const s = io(URL, { transports: ['websocket'] }), c = { s, i }; s.on('state', (st) => { c.st = st; const f = st.fan; if (f && f.stage === 'album' && f.title && !(f.me && f.me.album)) fail('titre d’album envoyé avant la réponse'); if (f && f.stage === 'songs') f.rows.forEach((r) => { if (r.title && !r.got) fail('titre envoyé avant la réponse'); r.feats.forEach((x) => { if (x.name && !x.got) fail('feat envoyé avant la réponse'); }); }); });
    cs.push(c);
    const r = i ? await call(s, 'join', { code, name: 'J' + i }) : await call(s, 'create', { name: 'J0', mode: 'fan', solo: N === 1 });
    if (r.error) throw new Error(r.error); code = r.code;
  }
  const h = cs[0].s;
  if (!(await call(h, 'start', { albums })).error) fail('lancé sans artiste');
  await call(h, 'settings', { fan: { artist: { id: '5542343', name: 'Ninho', picture: '/api/demo-cover/3' }, albums: 3, pace: 'normal' } });
  if (!(await call(h, 'start', { albums: albums.slice(0, 1) })).error) fail('lancé avec un seul album');
  const st = await call(h, 'start', { albums }); if (st.error) throw new Error(st.error);
  const t0 = Date.now(), seen = new Set(); let expect = cs.map(() => 0);
  const g = async (c, id, text, auto) => { const r = await call(c.s, 'vGuess', { id, text, auto }); if (r.pts) expect[c.i] += r.pts + (r.full || 0); return r; };
  while (Date.now() - t0 < 60000) {
    await new Promise((r) => setTimeout(r, 5));
    const S = cs[0].st; if (S.phase === 'end') break;
    const f = S.fan; if (!f || seen.has(f.id + f.stage) || !cs.every((c) => c.st.fan && c.st.fan.id === f.id && c.st.fan.stage === f.stage)) continue;
    seen.add(f.id + f.stage);
    const sec = await fetch(`http://localhost:${PORT}/api/test-secret/${code}`).then((r) => r.json());
    if (f.stage === 'album') {
      const c = cs[0];
      if (/3$/.test(sec.album) && (await g(c, f.id, 'mils 4')).hit) fail('mauvais numéro accepté');
      if ((await g(c, f.id, 'nimporte quoi')).hit) fail('faux accepté');
      const r = await g(c, f.id, 'ninho ' + sec.album.toLowerCase().replace('2.0', '2').replace(/\./g, '')); if (r.hit !== 'album') fail('album refusé ' + sec.album + JSON.stringify(r));
      if ((await g(c, f.id, sec.album)).hit) fail('album compté deux fois');
      for (const o of cs.slice(1)) if (o.i % 2) await g(o, f.id, sec.album, true); else await call(o.s, 'vPass', { id: f.id });
    } else if (f.stage === 'songs') {
      const c = cs[0], T = sec.tracks, plain = T.some((t) => t.title === 'Or');
      if (plain) {
        if ((await g(c, f.id, 'Or', true)).hit) fail('« or » validé pendant la frappe alors que « Or noir » reste');
        if ((await g(c, f.id, 'or noir', true)).name !== 'Or noir') fail('or noir');
        if ((await g(c, f.id, 'or', true)).name !== 'Or') fail('or');
        if ((await g(c, f.id, 'binks to binks 5')).hit) fail('mauvais numéro de son');
        if ((await g(c, f.id, 'exit music')).name !== W[9]) fail('sans parenthèses');
        await call(c.s, 'vListen', { id: f.id, i: 3 }); const r = await g(c, f.id, 'rouge'); if (r.pts !== 1) fail('son écouté : ' + r.pts);
        if (!(await g(c, f.id, 'rouge')).already) fail('déjà trouvé');
        const hd = await g(c, f.id, 'father stretch my hands'); if (hd.rows.length !== 2) fail('les deux parties ' + JSON.stringify(hd));
        const sv = await g(c, f.id, 'silver surfer intermission'); if (sv.hit !== 'song') fail('silver ' + JSON.stringify(sv));
        const ex = await g(c, f.id, 'rouge vif', true); if (ex.hit !== 'extra' || ex.pts !== 1) fail('bonus ' + JSON.stringify(ex));
        if ((await g(c, f.id, 'rouge vif')).hit) fail('bonus compté deux fois');
        if ((await g(c, f.id, 'saint pablo w')).hit !== 'extra') fail('saint pablo');
      }
      const ni = await g(c, f.id, 'niska', true); if (ni.hit !== 'feat' || ni.pts !== 2) fail('feat ' + JSON.stringify(ni));
      await g(c, f.id, 'jul');
      let full = 0; for (const t of T) { const r = await g(c, f.id, t.title); full += r.full || 0; }
      if (full !== 5 && !(plain && full === 5)) fail('bonus album complet ' + full);
      for (const o of cs.slice(1)) { await g(o, f.id, T[o.i % T.length].title); if (o.i % 3 === 0) continue; await call(o.s, 'vPass', { id: f.id }); if ((await g(o, f.id, T[0].title)).hit) fail('joue après « j’ai fini »'); }
    } else if (f.stage === 'result') {
      if (f.rows.some((r) => !r.title)) fail('titres cachés au résultat');
      if (cs[1]) { await call(cs[1].s, 'vNext'); if (cs[0].st.fan.id !== f.id) fail('un invité a passé'); }
      await call(h, 'vNext');
    }
  }
  const S = cs[0].st;
  if (S.phase !== 'end') fail('la partie ne finit pas');
  else {
    for (const s of S.scores) { const c = cs.find((x) => x.st.you === s.id); if (s.score !== expect[c.i]) fail(`score ${s.name} ${s.score} au lieu de ${expect[c.i]}`); }
    const m = S.scores.find((x) => x.id === S.you); if (m.known !== 100) fail('connu ' + m.known);
    if (S.fanEnd.albums.length !== 3) fail('nombre d’albums');
    console.log(`fin fan ${N}j :`, S.scores.map((x) => `${x.name}=${x.score} (${x.known} %)`).join(' '), S.board ? 'classement ' + S.board.title + ' ' + S.board.rank : 'hors classement');
    if (N === 1 && !S.board) fail('pas de classement en solo');
  }
  if (N > 1) { // tout le monde part sauf un, en pleine partie
    await call(h, 'lobby'); await call(h, 'start', { albums }); for (const c of cs.slice(1)) await call(c.s, 'leave');
    await new Promise((r) => setTimeout(r, 100)); if (cs[0].st.phase !== 'playing') fail('partie coupée');
  }
  cs.forEach((c) => c.s.close()); console.log(errors ? errors + ' erreur(s)' : 'OK'); process.exit(errors ? 1 : 0);
})();
