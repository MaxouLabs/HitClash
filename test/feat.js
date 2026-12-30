// Test du Battle de Feat : N joueurs (serveur en FAST=1 DEMO=1). Des artistes et des preuves inventés.
const { io } = require('socket.io-client');
const URL = 'http://localhost:' + (process.env.PORT || 3999);
const N = parseInt(process.argv[2] || '3', 10), WINS = parseInt(process.argv[3] || '1', 10);
const call = (s, ev, data) => new Promise((r) => s.emit(ev, data, r));
const art = (i) => ({ id: 'a' + i, name: 'Artiste ' + i, picture: '/api/demo-cover/' + i });
const proof = (a, b, i) => ({ did: 'demo' + i, title: 'Morceau ' + i, artist: `${a.name}, ${b.name}`, preview: '/api/demo-tone/' + i, cover: '/api/demo-cover/' + i });
(async () => {
  let errors = 0, k = 100, code;
  const fail = (m) => { errors++; console.log('ERREUR :', m); };
  const cs = [];
  for (let i = 0; i < N; i++) {
    const s = io(URL, { transports: ['websocket'] });
    const c = { s, st: null, i }; s.on('state', (st) => { c.st = st; }); cs.push(c);
    const r = i ? await call(s, 'join', { code, name: 'J' + i }) : await call(s, 'create', { name: 'J0', mode: 'feat', solo: N === 1 });
    if (r.error) throw new Error(r.error); code = r.code;
  }
  await call(cs[0].s, 'settings', { feat: { time: 15, wins: WINS } });
  if (!(await call(cs[0].s, 'start', { starters: [] })).error) fail('lancé sans artiste de départ');
  const st = await call(cs[0].s, 'start', { starters: [0, 1, 2, 3, 4, 5].map(art) });
  if (st.error) throw new Error(st.error);
  const plays = {}, seen = new Set(), turns = []; let hits = 0;
  const t0 = Date.now();
  while (Date.now() - t0 < (+process.env.MAX_MS || 60000)) {
    await new Promise((r) => setTimeout(r, 5));
    const S = cs[0].st;
    if (S.phase === 'end') break;
    const f = S.feat;
    if (!f || f.status !== 'turn' || seen.has(f.id)) continue;
    const c = cs.find((x) => x.st.you === f.turn), o = cs.find((x) => x !== c);
    if (!c || !c.st.feat || c.st.feat.id !== f.id) continue;
    seen.add(f.id); turns.push(f.turn);
    if (!f.alive.includes(f.turn)) fail('un éliminé joue');
    const a = art(k++);
    if (o && !(await call(o.s, 'fPlay', { id: f.id, artist: a, proof: proof(a, f.cur, k) })).error) fail('un autre joueur a pu jouer');
    if (!(await call(c.s, 'fTry', { id: f.id, artist: f.cur })).error) fail('artiste déjà cité accepté');
    if (!(await call(c.s, 'fPlay', { id: f.id, artist: a, proof: { did: 'demo1', title: 'x', artist: 'Quelqu’un' } })).error) fail('fausse preuve acceptée');
    // au bout de quelques tours, on alterne : temps écoulé ou abandon
    if (hits && hits % 5 === 0 && !c.stop) { hits++; if (hits % 2) await call(c.s, 'fPass', { id: f.id }); continue; }
    await call(c.s, 'fTry', { id: f.id, artist: art(999) }); await call(c.s, 'fMiss', { id: f.id });
    await call(c.s, 'fTry', { id: f.id, artist: a });
    const r = await call(c.s, 'fPlay', { id: f.id, artist: a, proof: proof(a, f.cur, k) });
    if (r.error) fail('bon feat refusé : ' + r.error); else { hits++; plays[f.turn] = (plays[f.turn] || 0) + 1; }
  }
  const S = cs[0].st;
  if (S.phase !== 'end') fail('la partie ne finit pas ' + JSON.stringify(S.feat));
  else {
    for (const s of S.scores) if (s.score !== (plays[s.id] || 0)) fail(`score ${s.name} ${s.score} au lieu de ${plays[s.id]}`);
    if (N > 1 && (!S.featEnd.winner || S.scores[0].wins !== WINS)) fail('pas de vainqueur');
    console.log(`fin feat ${N}j : ${S.featEnd.rounds} manche(s), chaîne ${S.featEnd.length}, ${S.scores.map((x) => `${x.name}=${x.score} (${x.wins})`).join(' ')}`);
  }
  // rejouer, puis un joueur quitte en pleine partie
  if (N > 2) {
    await call(cs[0].s, 'lobby'); await call(cs[0].s, 'start', { starters: [0, 1, 2, 3].map(art) });
    await new Promise((r) => setTimeout(r, 30));
    for (const c of cs.slice(1)) { await call(c.s, 'leave'); await new Promise((r) => setTimeout(r, 20)); }
    await new Promise((r) => setTimeout(r, 300));
    if (cs[0].st.phase !== 'end' || cs[0].st.featEnd.winner !== cs[0].st.you) fail('dernier joueur restant : pas vainqueur');
  }
  cs.forEach((c) => c.s.close());
  console.log(errors ? errors + ' erreur(s)' : 'aucune erreur');
  process.exit(errors ? 1 : 0);
})().catch((e) => { console.error('ERREUR', e); process.exit(1); });
