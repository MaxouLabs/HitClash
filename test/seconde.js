// Test du jeu « 1 seconde » : N joueurs (serveur en FAST=1 DEMO=1)
// Chaque joueur trouve certains sons (après 0 à 3 « +1 s »), en rate d'autres, ou passe.
const { io } = require('socket.io-client');
const URL = 'http://localhost:' + (process.env.PORT || 3999);
const N = parseInt(process.argv[2] || '3', 10);
const call = (s, ev, data) => new Promise((r) => s.emit(ev, data, r));
const { checkGuess } = require('../server/modes');

(async () => {
  const clients = [];
  let code;
  for (let i = 0; i < N; i++) {
    const s = io(URL, { transports: ['websocket'] });
    const c = { s, st: null, done: new Set(), plan: {} };
    s.on('state', (st) => { c.st = st; c.at = Date.now(); });
    clients.push(c);
    const r = i === 0 ? await call(s, 'create', { name: 'J' + (i + 1), mode: 'seconde', solo: N === 1 }) : await call(s, 'join', { code, name: 'J' + (i + 1) });
    if (r.error) throw new Error(r.error);
    code = r.code;
    const l = await call(s, 'addLink', { url: 'demo:' + String.fromCharCode(65 + i) });
    if (l.error) throw new Error(l.error);
  }
  await call(clients[0].s, 'settings', { rounds: 10 });
  const st = await call(clients[0].s, 'start', {});
  if (st.error) throw new Error(st.error);
  let errors = 0;
  const fail = (m) => { errors++; console.log('ERREUR :', m); };
  const expected = {}; // id joueur -> points attendus
  const t0 = Date.now();
  while (Date.now() - t0 < 180000) {
    await new Promise((r) => setTimeout(r, 10));
    const s0 = clients[0].st;
    if (s0 && s0.phase === 'end') break;
    for (const [i, c] of clients.entries()) {
      const S = c.st;
      if (!S || !S.sec) continue;
      const q = S.sec;
      if (q.status === 'listen' && q.song) fail('le titre est envoyé avant la réponse !');
      if (q.status !== 'listen' || Date.now() - c.at < q.startsInMs || c.done.has(q.id)) continue;
      c.done.add(q.id);
      // 1 réponse fausse, puis selon le joueur : trouve après i « +1 s », ou passe
      const bad = await call(c.s, 'sGuess', { id: q.id, text: 'zzzz pas ça' });
      if (bad.result) fail('mauvaise réponse acceptée');
      if ((q.index + i) % 4 === 3) { await call(c.s, 'sPass', { id: q.id }); continue; }
      let sec = 1;
      for (let k = 0; k < i; k++) sec = (await call(c.s, 'sExtend', { id: q.id })).sec;
      c.pending = { id: q.id, sec };
    }
    // la réponse est vérifiée par le serveur : on « triche » en lisant le titre côté test via l'API démo
    for (const c of clients) {
      if (!c.pending) continue;
      const { id, sec } = c.pending;
      c.pending = null;
      const title = await titleOf(c);
      const r = await call(c.s, 'sGuess', { id, text: title });
      if (r.result !== 'ok') fail('bonne réponse refusée : ' + title + ' ' + JSON.stringify(r));
      else expected[c.st.you] = (expected[c.st.you] || 0) + r.pts;
      const base = Math.max(1, 12 - 2 * sec);
      if (r.pts !== base && r.pts !== base + 1) fail(`points faux : ${r.pts} pour ${sec} s`);
    }
  }
  const s0 = clients[0].st;
  if (!s0 || s0.phase !== 'end') fail('la partie ne se termine pas');
  else {
    for (const sc of s0.scores) if ((expected[sc.id] || 0) !== sc.score) fail(`score de ${sc.name} : ${sc.score} au lieu de ${expected[sc.id] || 0}`);
    console.log(`fin 1 seconde : ${s0.secEnd.songs.length} sons, scores ${s0.scores.map((x) => x.name + '=' + x.score).join(' ')}, ${Math.round((Date.now() - t0) / 1000)} s`);
  }
  clients.forEach((c) => c.s.close());
  console.log(errors ? `${errors} erreur(s)` : 'aucune erreur');
  process.exit(errors ? 1 : 0);
})();

// En test, on retrouve le titre via la route interne de test (uniquement en mode démo)
async function titleOf(c) {
  const r = await fetch(URL + '/api/test-secret/' + c.st.code);
  return (await r.json()).title;
}
