// Simulation des deux autres jeux : node test/modes.js qui 3   |   node test/modes.js aveugle 2
const { io } = require('socket.io-client');
const URL = 'http://localhost:' + (process.env.PORT || 3999);
const MODE = process.argv[2] || 'qui';
const N = parseInt(process.argv[3] || '3', 10);
const call = (s, ev, data) => new Promise((r) => s.emit(ev, data, r));

(async () => {
  const clients = [];
  let code;
  for (let i = 0; i < N; i++) {
    const s = io(URL, { transports: ['websocket'] });
    const c = { s, state: null, name: 'J' + (i + 1) };
    s.on('state', (st) => (c.state = st));
    clients.push(c);
    const res = i === 0 ? await call(s, 'create', { name: c.name, mode: MODE }) : await call(s, 'join', { code, name: c.name });
    if (res.error) throw new Error(res.error);
    code = res.code;
    if (MODE === 'qui' || i === 0) {
      const l = await call(s, 'addLink', { url: 'demo:' + String.fromCharCode(65 + i) });
      if (l.error) throw new Error(l.error);
    }
  }
  if (MODE === 'qui') await call(clients[0].s, 'settings', { rounds: 10 });
  const st = await call(clients[0].s, 'start', { decoys: [] });
  if (st.error) throw new Error(st.error);
  const done = new Set();
  let answers = 0, right = 0;
  const t0 = Date.now();
  while (Date.now() - t0 < 60000) {
    await new Promise((r) => setTimeout(r, 15));
    const S0 = clients[0].state;
    if (S0 && S0.phase === 'end') break;
    for (const c of clients) {
      const S = c.state;
      if (!S || S.phase !== 'playing') continue;
      if (MODE === 'qui' && S.who && S.who.status === 'listen' && !S.who.mine && !S.who.myGuess) {
        const tag = S.who.id + S.you;
        if (done.has(tag)) continue;
        done.add(tag);
        const others = S.players.filter((p) => p.id !== S.you).map((p) => p.id);
        const r = await call(c.s, 'guess', { id: S.who.id, target: others[Math.floor(Math.random() * others.length)] });
        if (r.error) console.log('err', r.error); else answers++;
      }
      if (MODE === 'aveugle' && S.blind && S.blind.mySlot == null) {
        const tag = S.blind.index + S.you;
        if (done.has(tag)) continue;
        done.add(tag);
        const free = S.blind.myBoard.map((k, i) => (k ? -1 : i)).filter((i) => i >= 0);
        const r = await call(c.s, 'place', { slot: free[Math.floor(Math.random() * free.length)] });
        if (r.error) console.log('err', r.error); else answers++;
      }
    }
  }
  const E = clients[0].state;
  if (!E || E.phase !== 'end') { console.log('TIMEOUT', E && E.phase, JSON.stringify(E && (E.who || E.blind))); process.exit(1); }
  if (MODE === 'qui') console.log('fin qui :', answers, 'réponses, scores', E.scores.map((s) => s.name + '=' + s.score).join(' '), 'piège :', E.whoEnd.tricky && E.whoEnd.tricky.song.title);
  else console.log('fin aveugle :', answers, 'placements, joueurs', E.blindEnd.boards.length, 'accords', JSON.stringify(E.blindEnd.pairs), 'complet :', E.blindEnd.boards.every((b) => b.board.every(Boolean)));
  process.exit(0);
})().catch((e) => { console.error('ERREUR', e.message); process.exit(1); });
