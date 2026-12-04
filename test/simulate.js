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
const votesBy = {}, checked = new Set(), podiumOf = [];
let audits = 0, errors = 0, barrages = 0;
const fail = (msg) => { errors++; console.log('ERREUR AUDIT :', msg); };
  const seenRounds = new Set();
  const t0 = Date.now();
  while (Date.now() - t0 < 120000) {
    await new Promise((r) => setTimeout(r, 15));
    const s0 = clients[0].state;
    if (!s0) continue;
    if (s0.phase === 'end') {
      console.log('FIN ✔ champion:', s0.champion.title, '| scores:', s0.scores.map((x) => x.name + '=' + x.score).join(' '));
      console.log('tours:', [...seenRounds].join(' → '));
      console.log(`audit : ${audits} résultats vérifiés, ${errors} erreur(s), barrages ${barrages}, plan ${(s0.plan || []).map((x) => x.label).join(' > ')}`);
      if (errors) process.exit(2);
      console.log(`matchs: ${matches}, égalités revotées: ${ties}, jokers: ${jokers}, podiums votés: ${podiums}, révélation: ${s0.reveal.length} sons, tableau: ${s0.bracket.map((r) => r.duels.length).join('/')}`);
      clients.forEach((c) => c.s.close());
      process.exit(0);
    }
    // ---- Audit : chaque résultat doit correspondre exactement aux votes envoyés ----
    if (s0.phase === 'playing' && s0.match && s0.match.status === 'result' && !checked.has(s0.match.id)) {
      const M = s0.match;
      checked.add(M.id);
      const V = votesBy[M.id] || {};
      const exp = {};
      for (const k of M.songs.map((x) => x.key)) exp[k] = 0;
      for (const [who, v] of Object.entries(V)) if (!who.endsWith('t')) v.picks.forEach((k, i) => (exp[k] += v.podium ? v.picks.length - i : 1));
      const hadTie = Object.keys(V).some((w) => w.endsWith('t'));
      for (const k of Object.keys(exp)) {
        const got = M.tally[k] || 0;
        if (!hadTie && Math.abs(got - exp[k]) > 1e-9) fail(`tally faux pour ${k}: ${got} au lieu de ${exp[k]}`);
        if (hadTie && Math.floor(got + 1e-9) !== exp[k]) fail(`tally (égalité) faux pour ${k}: ${got} / ${exp[k]}`);
      }
      const keep = s0.round.stage === 'duel' ? 1 : M.keep;
      if (M.winners.length !== keep) fail(`${M.winners.length} qualifiés au lieu de ${keep}`);
      const saved = M.saved || [];
      const free = M.winners.filter((k) => !saved.includes(k));
      for (const w of free) for (const l of M.losers) if ((M.tally[w] || 0) < (M.tally[l] || 0) - 1e-9) fail(`${w} qualifié avec moins de voix que ${l} éliminé`);
      if (M.podium) {
        if (M.order[0] !== M.winners[0] && (M.tally[M.order[0]] || 0) < (M.tally[M.winners[0]] || 0)) fail('ordre du podium incohérent');
        podiumOf.push(M.songs.map((x) => x.key));
      }
      if (s0.round.stage === 'duel' && /Quarts|Barrage/.test(s0.round.name)) {
        if (/Barrage/.test(s0.round.name)) barrages++;
        const pair = M.songs.map((x) => x.key);
        if (podiumOf.some((p) => pair.every((k) => p.includes(k)))) fail(s0.round.name + ' entre deux sons du même podium');
      }
      audits++;
    }
    for (const c of clients) {
      const S = c.state;
      if (!S || S.phase !== 'playing' || !S.match) continue;
      if ((S.match.podium || S.round.stage === 'duel') && Object.keys(S.match.picks || {}).length) fail('votes visibles au podium ou en duel');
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
        if (!r.error) { (votesBy[m.id] = votesBy[m.id] || {})[S.you + (M.tiebreak ? 't' : '')] = { picks, podium: M.podium }; }
        if (r && r.error && !/terminé/.test(r.error)) throw new Error('vote: ' + r.error);
      }
    }
  }
  { const z = clients[0].state; console.log('TIMEOUT', z && z.phase, JSON.stringify(z && { round: z.round, intro: z.intro, match: z.match && { status: z.match.status, special: z.match.special, keys: z.match.songs.map((x) => x && x.key), cand: z.match.candidates, voted: z.match.voted } })); }
  process.exit(1);
})().catch((e) => { console.error('ERREUR', e); process.exit(1); });
