// Test de charge : R salons de 4 joueurs jouent un tournoi complet en même temps (serveur en FAST=1 DEMO=1).
// node test/load.js 75   → 300 joueurs
const { io } = require('socket.io-client');
const URL = 'http://localhost:' + (process.env.PORT || 3999);
const R = parseInt(process.argv[2] || '75', 10);
const P = 4;
const call = (s, ev, data) => new Promise((r) => s.emit(ev, data, r));
const lat = [];
let errors = 0, finished = 0;
const errSample = new Set();

async function timed(s, ev, data) {
  const t = Date.now();
  const r = await call(s, ev, data);
  lat.push(Date.now() - t);
  if (r && r.error && !/terminé|déjà/.test(r.error)) { errors++; errSample.add(ev + ': ' + r.error); }
  return r;
}

async function room(i) {
  const clients = [];
  let code;
  for (let j = 0; j < P; j++) {
    const s = io(URL, { transports: ['websocket'], forceNew: true });
    const c = { s, st: null, voted: null };
    s.on('state', (st) => (c.st = st));
    clients.push(c);
    const r = j === 0 ? await timed(s, 'create', { name: 'H' + i }) : await timed(s, 'join', { code, name: 'P' + i + j });
    code = r.code;
    await timed(s, 'addLink', { url: 'demo:' + String.fromCharCode(65 + j) });
  }
  await timed(clients[0].s, 'start', {});
  const t0 = Date.now();
  while (Date.now() - t0 < 600000) {
    await new Promise((r) => setTimeout(r, 40 + Math.random() * 40));
    const s0 = clients[0].st;
    if (s0 && s0.phase === 'end') { finished++; break; }
    for (const c of clients) {
      const S = c.st;
      if (!S || S.phase !== 'playing' || !S.match) continue;
      const m = S.match;
      const tag = m.id + (m.tiebreak ? 't' : '');
      if (m.status === 'voting' && c.voted !== tag && !m.voted.includes(S.you)) {
        c.voted = tag;
        const saved = m.tiebreak ? [] : m.saved || [];
        const need = m.podium ? Math.max(1, m.candidates.length - 1) : m.tiebreak ? m.slots : m.keep - saved.length;
        const picks = [...m.candidates].filter((k) => !saved.includes(k)).sort(() => Math.random() - 0.5).slice(0, need);
        timed(c.s, 'vote', { matchId: m.id, picks });
      }
    }
  }
  clients.forEach((c) => c.s.close());
}

(async () => {
  const t0 = Date.now();
  const mem = setInterval(async () => {
    const r = await fetch(URL + '/sante').catch(() => null);
    if (!r || !r.ok) { errors++; errSample.add('santé KO'); }
  }, 2000);
  await Promise.all(Array.from({ length: R }, (_, i) => new Promise((ok) => setTimeout(ok, i * 40)).then(() => room(i))));
  clearInterval(mem);
  lat.sort((a, b) => a - b);
  const q = (p) => lat[Math.min(lat.length - 1, Math.floor(lat.length * p))];
  console.log(`${R * P} joueurs, ${R} salons : ${finished}/${R} tournois terminés en ${Math.round((Date.now() - t0) / 1000)} s`);
  console.log(`${lat.length} actions, temps de réponse médian ${q(0.5)} ms, 95 % sous ${q(0.95)} ms, 99 % sous ${q(0.99)} ms, max ${lat[lat.length - 1]} ms`);
  console.log(`erreurs : ${errors}`, [...errSample].slice(0, 5).join(' | '));
  process.exit(errors ? 1 : 0);
})();
