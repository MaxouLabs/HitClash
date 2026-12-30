// Test de « Plus ou moins » : N joueurs (serveur FAST=1 DEMO=1). Le joueur 0 répond toujours juste.
const { io } = require('socket.io-client');
const PORT = process.env.PORT || 3999, URL = 'http://localhost:' + PORT, N = parseInt(process.argv[2] || '3', 10), PACK = process.argv[3] === 'pack';
const call = (s, ev, d) => new Promise((r) => s.emit(ev, d, r));
(async () => {
  let errors = 0, code; const fail = (m) => { errors++; console.log('ERREUR :', m); }, cs = [];
  for (let i = 0; i < N; i++) {
    const s = io(URL, { transports: ['websocket'] }), c = { s, i }; s.on('state', (st) => { c.st = st; if (st.plus && st.plus.status === 'turn' && st.plus.right.value != null) fail('chiffre envoyé avant la réponse'); }); cs.push(c);
    const r = i ? await call(s, 'join', { code, name: 'J' + i }) : await call(s, 'create', { name: 'J0', mode: 'plus', solo: N === 1 });
    if (r.error) throw new Error(r.error); code = r.code;
  }
  const h = cs[0].s;
  if (PACK) { const r = await call(h, 'addTracks', { source: 'deezer', type: 'playlist', id: '1', name: 'Rap FR', preset: true, tracks: Array.from({ length: 60 }, (_, i) => ({ did: String(i + 1), title: 'Son ' + i, artist: 'A' + i, preview: 'https://cdn-preview.dzcdn.net/x.mp3', rank: 300000 + i * 11000 })) }); if (r.error) throw new Error(r.error); }
  const st = await call(h, 'start', {}); if (st.error) throw new Error(st.error);
  const seen = new Set(), t0 = Date.now(), good = cs.map(() => 0); let n = 0, gaps = [], ups = 0;
  while (Date.now() - t0 < 60000) {
    await new Promise((r) => setTimeout(r, 4));
    const S = cs[0].st; if (S.phase === 'end') break;
    const u = S.plus; if (!u) continue;
    if (u.status === 'show' && !seen.has('s' + u.id)) { seen.add('s' + u.id); const a = u.left.value, b = u.right.value; gaps.push(PACK ? Math.abs(a - b) / 1e4 : Math.max(a, b) / Math.min(a, b)); ups += u.up; if (u.left.id === u.right.id) fail('même artiste'); }
    if (u.status !== 'turn' || seen.has(u.id)) continue;
    seen.add(u.id); n++;
    const { up } = await fetch(`http://localhost:${PORT}/api/test-secret/${code}`).then((r) => r.json());
    for (const c of cs) {
      const m = c.st.plus && c.st.plus.id === u.id ? c.st.plus.me : null; if (!m || !m.playing) continue;
      if (c.i && n % 5 === 4 && c.i === 1) continue; // ne répond pas : perd une vie
      const ok = N === 1 ? n < 15 : c.i === 0 || Math.random() < 0.6; const r = await call(c.s, 'uPick', { id: u.id, up: ok ? up : !up }); if (!r.error && ok) good[c.i]++;
    }
  }
  const S = cs[0].st;
  if (S.phase !== 'end') fail('la partie ne finit pas');
  else {
    for (const s of S.scores) { const c = cs.find((x) => x.st.you === s.id); if (s.score !== good[c.i]) fail(`score ${s.name} ${s.score}/${good[c.i]}`); }
    if (N > 1 && S.plusEnd.winner !== S.you) fail('mauvais vainqueur'); if (N === 1 && (S.scores[0].score !== 14 || !S.board || S.board.game !== 14)) fail('série solo ' + JSON.stringify(S.board));
    console.log(`fin plus ${N}j${PACK ? ' (sons)' : ''} : ${n} questions, ${ups} plus, écart mini ${Math.min(...gaps).toFixed(2)}, ${S.scores.map((x) => x.name + '=' + x.score).join(' ')}`);
  }
  cs.forEach((c) => c.s.close()); console.log(errors ? errors + ' erreur(s)' : 'OK'); process.exit(errors ? 1 : 0);
})();
