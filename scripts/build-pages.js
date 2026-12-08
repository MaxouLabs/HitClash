// Génère les pages de présentation (SEO) dans public/, plus sitemap.xml.
// Lancer après chaque modification du texte :  node scripts/build-pages.js
'use strict';
const fs = require('fs');
const path = require('path');

const SITE = 'https://hitversus.com';
const OUT = path.join(__dirname, '..', 'public');
const today = new Date().toISOString().slice(0, 10);

const PAGES = [
  {
    slug: 'tournoi-de-playlists',
    nav: 'Tournoi de playlists',
    title: 'Tournoi de playlists entre amis : quel son va gagner ? · HitVersus',
    desc: "Mélangez vos playlists Spotify ou Deezer et votez à l'aveugle, de poule en duel, jusqu'au dernier son debout. Gratuit, en ligne, jusqu'à 4 joueurs ou en solo.",
    h1: 'Le tournoi de vos playlists',
    lede: "Chacun colle sa playlist. Tout se mélange. Vous votez pour vos sons préférés, manche après manche, jusqu'à ce qu'il n'en reste qu'un.",
    cta: { label: 'Lancer un tournoi', href: '/?jeu=tournoi' },
    body: `
<h2>Comment ça marche</h2>
<ol class="steps">
  <li><b>Créez un salon.</b> Jusqu'à 4 joueurs, avec un code à partager. Vous pouvez aussi jouer seul.</li>
  <li><b>Ajoutez vos sons.</b> Une playlist Spotify ou Deezer chacun, ou un pack tout prêt : Rap FR, Pop, Rock, Années 2000, Disney, Jeux vidéo…</li>
  <li><b>Votez.</b> Les sons s'affrontent par groupes. Les mieux votés passent, les autres sortent.</li>
  <li><b>Découvrez le vainqueur.</b> Le dernier son debout est votre son n°1, avec une image à partager.</li>
</ol>

<h2>Le déroulé d'un tournoi</h2>
<p>Une partie compte 64, 128 ou 256 sons. On garde toujours au moins la moitié de chaque groupe, pour ne jamais perdre trop vite ses classiques.</p>
<ul class="list">
  <li><b>Poules de 8 :</b> on écoute 8 sons, les 4 préférés passent.</li>
  <li><b>Carrés de 4 :</b> les 2 meilleurs se qualifient.</li>
  <li><b>Podium :</b> vous classez 3 sons. Les 2 premiers passent, le 3ᵉ part au repêchage.</li>
  <li><b>Repêchage et barrage :</b> un seul 3ᵉ revient, à condition de gagner son barrage.</li>
  <li><b>Quarts, demies, finale :</b> des duels, un son contre un son.</li>
</ul>
<p>Les votes deviennent anonymes à partir du podium, pour que chacun vote vraiment pour son son préféré.</p>

<h2>Le classement des joueurs</h2>
<p>À la fin, chaque joueur marque des points avec les sons qu'il a apportés : 1 point par son qualifié en poule, 2 par duel gagné et 5 pour le vainqueur. Le meilleur goût musical gagne.</p>

<h2>Questions fréquentes</h2>
<details><summary>Faut-il un compte Spotify ou Deezer ?</summary><p>Non. Il suffit du lien d'une playlist publique. Sans playlist, choisissez un pack tout prêt.</p></details>
<details><summary>C'est gratuit ?</summary><p>Oui, rien à installer, tout se passe dans le navigateur, sur téléphone comme sur ordinateur.</p></details>
<details><summary>On peut jouer à combien ?</summary><p>Jusqu'à 4 joueurs dans un salon, chacun sur son téléphone ou son ordinateur. Ou seul, en mode solo.</p></details>`,
  },
  {
    slug: 'c-est-le-son-de-qui',
    nav: "C'est le son de qui ?",
    title: "C'est le son de qui ? Le jeu musical pour deviner les goûts de tes potes · HitVersus",
    desc: "Chacun met sa playlist, un son passe : devine à qui il appartient. Jeu musical gratuit en ligne entre amis, avec des intrus pour piéger tout le monde.",
    h1: "C'est le son de qui ?",
    lede: "Chacun ajoute sa playlist. Un son passe. À toi de deviner de quelle playlist il vient. Tu vas découvrir ce que tes potes écoutent vraiment.",
    cta: { label: 'Jouer à « C’est le son de qui ? »', href: '/?jeu=qui' },
    body: `
<h2>Comment ça marche</h2>
<ol class="steps">
  <li><b>Chacun ajoute ses sons.</b> Une playlist Spotify ou Deezer, ou simplement ses artistes préférés. Il faut au moins 2 joueurs.</li>
  <li><b>Un son passe.</b> Tu devines à quel joueur il appartient.</li>
  <li><b>Méfie-toi des intrus.</b> Certains sons ne sont dans la playlist de personne.</li>
</ol>

<h2>Les points</h2>
<ul class="list">
  <li><b>2 points</b> quand tu trouves le bon joueur.</li>
  <li><b>1 point</b> chaque fois que ton son piège quelqu'un.</li>
</ul>
<p>Une partie se joue en 10, 15, 20 ou 30 sons, soit de 5 à 15 minutes environ.</p>

<h2>Idéal pour</h2>
<p>Une soirée entre amis, un appel en visio, un trajet en voiture, ou pour savoir enfin qui écoute du Céline Dion en cachette.</p>`,
  },
  {
    slug: 'classement-a-l-aveugle',
    nav: "Classement à l'aveugle",
    title: "Classement à l'aveugle : classe 10 sons sans savoir la suite · HitVersus",
    desc: "10 sons arrivent un par un. Place chacun de 1 à 10 sans savoir ce qui vient après. Un nouveau thème chaque jour, ou tes propres playlists. Gratuit, en ligne.",
    h1: "Le classement à l'aveugle",
    lede: "10 sons arrivent un par un. Tu dois placer chacun de 1 à 10, tout de suite, sans savoir ce qui vient après. Une fois placé, on ne revient pas en arrière.",
    cta: { label: 'Jouer le thème du jour', href: '/?jeu=aveugle' },
    body: `
<h2>Comment ça marche</h2>
<ol class="steps">
  <li><b>Choisis un thème.</b> Le thème du jour, un genre, une décennie, ou tes propres playlists et artistes.</li>
  <li><b>Écoute le son.</b> Place-le à une position libre, de 1 à 10.</li>
  <li><b>Recommence 10 fois.</b> Le piège : ton n°1 arrive peut-être au dernier son.</li>
</ol>

<h2>Entre amis</h2>
<p>Jouez à plusieurs sur les mêmes sons. À la fin, vous comparez vos classements et le jeu calcule votre pourcentage d'accord : qui a les mêmes goûts que toi ?</p>

<h2>Un thème chaque jour</h2>
<p>Rap FR, années 80, Disney, musiques de films… Le thème change tous les jours. Reviens demain pour un nouveau classement.</p>`,
  },
  {
    slug: 'comment-ajouter-sa-playlist',
    nav: 'Ajouter sa playlist',
    title: 'Comment ajouter sa playlist Spotify ou Deezer · HitVersus',
    desc: "Copier le lien d'une playlist Spotify ou Deezer pour jouer avec tes propres sons sur HitVersus, sur téléphone ou ordinateur. Et créer une playlist de ton top.",
    h1: 'Jouer avec tes propres sons',
    lede: "Tous les jeux de HitVersus marchent avec tes playlists. Il suffit d'en copier le lien.",
    cta: { label: 'Créer un salon', href: '/' },
    body: `
<h2>Depuis Spotify</h2>
<ol class="steps">
  <li>Ouvre ta playlist.</li>
  <li>Appuie sur les trois points, puis <b>Partager</b> et <b>Copier le lien</b>.</li>
  <li>Colle le lien dans le salon HitVersus.</li>
</ol>
<p>La playlist doit être publique. Si elle est privée, rends-la publique depuis le même menu.</p>

<h2>Depuis Deezer</h2>
<ol class="steps">
  <li>Ouvre ta playlist.</li>
  <li>Appuie sur <b>Partager</b>, puis <b>Copier le lien</b>.</li>
  <li>Colle le lien dans le salon.</li>
</ol>

<h2>Jouer avec tes sons les plus écoutés</h2>
<p>Des applis comme Stats for Spotify créent une playlist de ton top en quelques secondes. Colle ensuite son lien dans le salon : c'est le meilleur moyen de jouer avec les sons que tu aimes vraiment.</p>

<h2>Pas de playlist ?</h2>
<p>Choisis un pack tout prêt (Rap FR, Pop, Rock, Chanson française, Jeux vidéo, Disney…), ou tape simplement tes artistes préférés.</p>`,
  },
];

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function nav(current) {
  return PAGES.map((p) => `<a href="/${p.slug}"${p.slug === current ? ' aria-current="page"' : ''}>${esc(p.nav)}</a>`).join('');
}

function page(p) {
  const url = `${SITE}/${p.slug}`;
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: p.h1,
    description: p.desc,
    url,
    inLanguage: 'fr',
    isPartOf: { '@type': 'WebSite', name: 'HitVersus', url: SITE + '/' },
  };
  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${esc(p.title)}</title>
  <meta name="description" content="${esc(p.desc)}" />
  <link rel="canonical" href="${url}" />
  <meta name="theme-color" content="#000000" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="HitVersus" />
  <meta property="og:locale" content="fr_FR" />
  <meta property="og:title" content="${esc(p.title)}" />
  <meta property="og:description" content="${esc(p.desc)}" />
  <meta property="og:url" content="${url}" />
  <meta property="og:image" content="${SITE}/og.png" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta name="twitter:card" content="summary_large_image" />
  <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
  <link rel="preload" href="/fonts/bricolage-grotesque-latin-wdth-normal.woff2" as="font" type="font/woff2" crossorigin />
  <link rel="stylesheet" href="/pages.css" />
  <script type="application/ld+json">${JSON.stringify(ld)}</script>
</head>
<body>
  <header class="bar">
    <a class="logo" href="/">hitversus</a>
    <a class="play" href="/">Jouer</a>
  </header>
  <main class="doc">
    <h1>${esc(p.h1)}</h1>
    <p class="lede">${esc(p.lede)}</p>
    <p><a class="cta" href="${p.cta.href}">${esc(p.cta.label)}</a></p>
    ${p.body.trim()}
    <p class="again"><a class="cta" href="${p.cta.href}">${esc(p.cta.label)}</a></p>
  </main>
  <footer class="foot">
    <nav aria-label="Les jeux">${nav(p.slug)}</nav>
    <p>HitVersus, des jeux musicaux gratuits à jouer entre amis. Les extraits viennent de Deezer et Spotify.</p>
  </footer>
</body>
</html>
`;
}

for (const p of PAGES) fs.writeFileSync(path.join(OUT, p.slug + '.html'), page(p));

const urls = ['', ...PAGES.map((p) => p.slug)];
fs.writeFileSync(path.join(OUT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${SITE}/${u}</loc><lastmod>${today}</lastmod></url>`).join('\n')}
</urlset>
`);

console.log(`${PAGES.length} pages et sitemap.xml générés.`);
