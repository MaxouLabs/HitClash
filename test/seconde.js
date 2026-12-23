// Test du jeu « 1 seconde » : N joueurs (serveur en FAST=1 DEMO=1)
// Chaque joueur écoute 0 à 3 paliers de plus, puis tape le titre, l'artiste, les deux d'un coup, ou l'un après l'autre.
const { io } = require('socket.io-client');
const URL = 'http://localhost:' + (process.env.PORT || 3999);
const N = parseInt(process.argv[2] || '3', 10);
const call = (s, ev, data) => new Promise((r) => s.emit(ev, data, r));
const MULT = [6, 5, 4, 3, 2, 1];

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
      if (q.status === 'listen' && (q.song || (q.got.title && !q.me.title) || (q.got.artist && !q.me.artist))) fail('la réponse est envoyée trop tôt !');
      if (q.status !== 'listen' || Date.now() - c.at < q.startsInMs || c.done.has(q.id)) continue;
      c.done.add(q.id);
      // 1 réponse fausse, puis selon le joueur : trouve après i « +1 s », ou passe
      const bad = await call(c.s, 'sGuess', { id: q.id, text: 'zzzz pas ça' });
      if (bad.gained || bad.artist || bad.title) fail('mauvaise réponse acceptée');
      if ((q.index + i) % 4 === 3) { await call(c.s, 'sPass', { id: q.id }); continue; }
      let lvl = 0;
      for (let k = 0; k < i; k++) lvl = (await call(c.s, 'sExtend', { id: q.id })).lvl;
      if (lvl !== i) fail('palier faux ' + lvl);
      c.pending = { id: q.id, lvl, how: (q.index + i) % 3 };
    }
    // la réponse est vérifiée par le serveur : on « triche » en lisant le titre côté test via l'API démo
    for (const c of clients) {
      if (!c.pending) continue;
      const { id, lvl, how } = c.pending;
      c.pending = null;
      const { title, artist } = await secretOf(c);
      const m = MULT[lvl];
      const say = async (text, want) => {
        const r = await call(c.s, 'sGuess', { id, text });
        if (r.gained !== want && r.gained !== want + 2) fail(`« ${text} » : ${JSON.stringify(r)} au lieu de ${want}`);
        expected[c.st.you] = (expected[c.st.you] || 0) + (r.gained || 0);
        return r;
      };
      if (how === 0) { const r = await say(`${artist} ${title}`, 3 * m); if (!r.done) fail('les deux non reconnus'); }
      if (how === 1) { await say(title, m); const r = await say(artist, 2 * m); if (!r.done) fail('pas terminé'); }
      if (how === 2) { await say(artist, m); const r = await call(c.s, 'sGuess', { id, text: artist }); if (r.gained) fail('artiste compté deux fois'); await call(c.s, 'sPass', { id }); }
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
async function secretOf(c) {
  const r = await fetch(URL + '/api/test-secret/' + c.st.code);
  return r.json();
}
