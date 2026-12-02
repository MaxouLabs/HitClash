// Teste l'import d'un lien : node scripts/test-import.js <lien Spotify ou Deezer>
const { importLink } = require('../server/importers');
(async () => {
  const url = process.argv[2];
  if (!url) return console.log('Usage : npm run test-import -- <lien de playlist>');
  const t0 = Date.now();
  const r = await importLink(url);
  const withPreview = r.tracks.filter((t) => t.preview).length;
  console.log(`\n✓ ${r.name} (${r.source}) — ${r.tracks.length} morceaux en ${Date.now() - t0} ms`);
  console.log(`  avec extrait audio direct : ${withPreview}/${r.tracks.length}${r.partial ? '  (liste peut-être incomplète)' : ''}`);
  for (const t of r.tracks.slice(0, 8)) console.log(`  · ${t.title} — ${t.artist}${t.preview ? '' : '  [pas d’extrait → recherche Deezer]'}`);
})().catch((e) => console.error('✗ Erreur :', e.message));
