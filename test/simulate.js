// Simulation automatique : N joueurs jouent une partie complète en mode démo
const { io } = require('socket.io-client');
const URL = 'http://localhost:' + (process.env.PORT || 3999);
const N = parseInt(process.argv[2] || '4', 10);
const SIZE = process.argv[3] || 'courte';
const call = (s, ev, data) => new Promise((r) => s.emit(ev, data, r));

(async () => {
  const clients = [];
  let code;
  for (let i = 0; i < N; i++) {
    const s = io(URL, { transports: ['websocket'] });
    const c = { s, state: null, votedFor: null, jokerTried: false, name: 'J' + (i + 1) };
    s.on('state', (st) => (c.state = st));
    clients.push(c);
    const res = i === 0 ? await call(s, 'create', { name: c.name, solo: N === 1 }) : await call(s, 'join', { code, name: c.name });
    if (res.error) throw new Error(res.error);
    code = res.code;
    const l = await call(s, 'addLink', { url: 'demo:' + String.fromCharCode(65 + i) });
    if (l.error) throw new Error(l.error);
  }
  await call(clients[0].s, 'settings', { size: SIZE });
  const st = await call(clients[0].s, 'start', {});
  if (st.error) throw new Error(st.error);

  let matches = 0, ties = 0, jokers = 0, podiums = 0;
  const seenRounds = new Set();
  const t0 = Date.now();
  while (Date.now() - t0 < 120000) {
    await new Promise((r) => setTimeout(r, 15));
    const s0 = clients[0].state;
    if (!s0) continue;
    if (s0.phase === 'end') {
      console.log('FIN ✔ champion:', s0.champion.title, '| scores:', s0.scores.map((x) => x.name + '=' + x.score).join(' '));
      console.log('tours:', [...seenRounds].join(' → '));
      console.log(`matchs: ${matches}, égalités revotées: ${ties}, jokers: ${jokers}, podiums votés: ${podiums}, révélation: ${s0.reveal.length} sons, tableau: ${s0.bracket.map((r) => r.duels.length).join('/')}`);
      clients.forEach((c) => c.s.close());
      process.exit(0);
    }
    for (const c of clients) {
      const S = c.state;
      if (!S || S.phase !== 'playing' || !S.match) continue;
      seenRounds.add(S.round.name);
      const m = S.match;
      const tag = m.id + (m.tiebreak ? 't' : '');
      if (m.status === 'voting' && c.votedFor !== tag && !m.voted.includes(S.you)) {
        c.votedFor = tag;
        if (c === clients[0]) { matches++; if (m.tiebreak) ties++; }
        if (!c.jokerTried && m.jokerable && m.jokerable.length && Math.random() < 0.3) {
          c.jokerTried = true;
          const j = await call(c.s, 'joker', { key: m.jokerable[0] });
          if (j && j.ok) jokers++;
          await new Promise((r) => setTimeout(r, 30));
        }
        const M = c.state.match;
        const saved = M.tiebreak ? [] : M.saved || [];
        const need = M.podium ? Math.max(1, M.candidates.length - 1) : M.tiebreak ? M.slots : M.keep - saved.length;
        if (M.podium && c === clients[0]) podiums++;
        const picks = [...M.candidates].filter((k) => !saved.includes(k)).sort(() => Math.random() - 0.5).slice(0, need);
        const r = await call(c.s, 'vote', { matchId: m.id, picks });
        if (r && r.error && !/terminé/.test(r.error)) throw new Error('vote: ' + r.error);
      }
    }
  }
  { const z = clients[0].state; console.log('TIMEOUT', z && z.phase, JSON.stringify(z && { round: z.round, intro: z.intro, match: z.match && { status: z.match.status, special: z.match.special, keys: z.match.songs.map((x) => x && x.key), cand: z.match.candidates, voted: z.match.voted } })); }
  process.exit(1);
})().catch((e) => { console.error('ERREUR', e); process.exit(1); });
