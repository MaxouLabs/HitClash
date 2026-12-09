// Génère les pages de présentation (SEO) dans public/, plus sitemap.xml.
// Lancer après chaque modification du texte :  node scripts/build-pages.js
'use strict';
const fs = require('fs');
const path = require('path');

const SITE = 'https://hitversus.com';
const OUT = path.join(__dirname, '..', 'public');
const today = new Date().toISOString().slice(0, 10);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const PAGES = [
  {
    slug: 'tournoi-de-playlists',
    nav: 'Tournoi de playlists',
    title: 'Tournoi de playlists entre amis : quel son va gagner ? · HitVersus',
    desc: "Mélangez vos playlists Spotify ou Deezer et votez à l'aveugle, de poule en duel, jusqu'au dernier son debout. Gratuit, en ligne, jusqu'à 4 joueurs ou en solo.",
    h1: 'Le tournoi de vos playlists',
    lede: "Chacun colle sa playlist. Tout se mélange. Vous votez pour vos sons préférés, manche après manche, jusqu'à ce qu'il n'en reste qu'un.",
    cta: { label: 'Lancer un tournoi', href: '/?jeu=tournoi' },
    faq: [
      ['Faut-il un compte Spotify ou Deezer pour jouer ?', "Non. Il suffit du lien d'une playlist publique Spotify ou Deezer. Sans playlist, on choisit un pack tout prêt : Rap FR, Pop, Années 2000, Disney, Jeux vidéo…"],
      ['HitVersus est-il gratuit ?', 'Oui. Le jeu est gratuit, sans inscription et sans rien à installer : il se joue dans le navigateur, sur téléphone comme sur ordinateur.'],
      ['On peut jouer à combien ?', "Jusqu'à 4 joueurs dans un même salon, chacun sur son appareil, ou seul en mode solo."],
      ['Combien de temps dure un tournoi ?', 'Environ 12 minutes pour une partie courte de 64 sons, 22 minutes pour 128 sons et 35 minutes pour 256 sons.'],
    ],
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
`,
  },
  {
    slug: 'c-est-le-son-de-qui',
    nav: "C'est le son de qui ?",
    title: "C'est le son de qui ? Le jeu musical pour deviner les goûts de tes potes · HitVersus",
    desc: "Chacun met sa playlist, un son passe : devine à qui il appartient. Jeu musical gratuit en ligne entre amis, avec des intrus pour piéger tout le monde.",
    h1: "C'est le son de qui ?",
    lede: "Chacun ajoute sa playlist. Un son passe. À toi de deviner de quelle playlist il vient. Tu vas découvrir ce que tes potes écoutent vraiment.",
    cta: { label: 'Jouer à « C’est le son de qui ? »', href: '/?jeu=qui' },
    faq: [
      ['Combien de joueurs faut-il ?', "Au moins 2 joueurs, jusqu'à 4. Chacun joue sur son téléphone ou son ordinateur."],
      ["Et si je n'ai pas de playlist ?", 'Tape simplement tes artistes préférés : le jeu va chercher leurs sons les plus connus.'],
      ['Comment gagne-t-on des points ?', "2 points quand tu trouves à qui appartient le son, et 1 point chaque fois qu'un de tes sons piège un autre joueur. Tout le monde répond à chaque son, même quand c'est le sien : impossible de savoir à qui il est en regardant qui joue."],
    ],
    body: `
<h2>Comment ça marche</h2>
<ol class="steps">
  <li><b>Chacun ajoute ses sons.</b> Une playlist Spotify ou Deezer, ou simplement ses artistes préférés. Il faut au moins 2 joueurs.</li>
  <li><b>Un son passe.</b> Tout le monde devine à quel joueur il appartient, même son propriétaire : rien ne dit à qui il est, et parfois tu ne reconnais pas ton propre son.</li>
  <li><b>Méfie-toi des intrus.</b> Certains sons ne sont dans la playlist de personne.</li>
</ol>

<h2>Les points</h2>
<ul class="list">
  <li><b>2 points</b> quand tu trouves le bon joueur (toi compris, si c'est ton son).</li>
  <li><b>1 point</b> chaque fois que ton son piège un autre joueur.</li>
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
    faq: [
      ["C'est quoi un classement à l'aveugle ?", "Un jeu où 10 sons arrivent un par un : il faut placer chacun de 1 à 10 tout de suite, sans connaître les sons suivants ni pouvoir revenir en arrière."],
      ['Le thème change tous les jours ?', 'Oui, un nouveau thème est proposé chaque jour. On peut aussi choisir un genre, une décennie, ou ses propres playlists et artistes.'],
      ['On peut y jouer à plusieurs ?', "Oui. Tout le monde classe les mêmes sons, puis le jeu affiche le pourcentage d'accord entre les joueurs."],
    ],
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
    slug: 'trouve-le-son-en-1-seconde',
    nav: '1 seconde',
    title: 'Trouve le son en 1 seconde : le blind test le plus rapide · HitVersus',
    desc: "Le son passe pendant 1 seconde : tape son titre. Pas d'idée ? +1 seconde, mais moins de points. Blind test gratuit en ligne, seul ou jusqu'à 4.",
    h1: 'Trouve le son en 1 seconde',
    lede: "Le défi de TikTok, en vrai jeu : un son passe pendant une seule seconde, et tu tapes son titre. Pas d'idée ? Rallonge d'une seconde, mais ça te coûte des points.",
    cta: { label: 'Jouer à « 1 seconde »', href: '/?jeu=seconde' },
    faq: [
      ['Comment marchent les points ?', "Trouver le son en 1 seconde rapporte 20 points. Chaque seconde ajoutée en enlève 2 : 18 points à 2 secondes, 16 à 3 secondes, et ainsi de suite jusqu'à 2 points à 10 secondes, le maximum. À plusieurs, le premier qui trouve gagne 2 points de plus."],
      ['Faut-il écrire le titre parfaitement ?', "Non. Les petites fautes, les majuscules, les accents et les mentions comme « feat. » ou « Remastered » ne comptent pas. Si tu tapes l'artiste au lieu du titre, le jeu te le signale."],
      ['Combien de temps dure une partie ?', 'Au plus 20 secondes par son, et on passe au suivant dès que tout le monde a trouvé ou passé. Une partie de 10 sons dure environ 3 minutes.'],
      ['Avec quels sons peut-on jouer ?', "Un thème du jour différent chaque jour, des packs par genre ou par décennie (Rap FR, Années 2000, Disney…), ou vos propres playlists Spotify et Deezer, ou vos artistes préférés."],
    ],
    body: `
<h2>Comment ça marche</h2>
<ol class="steps">
  <li><b>Le son passe pendant 1 seconde.</b> Une seule seconde d'un morceau, choisie au hasard dans l'extrait.</li>
  <li><b>Tape son titre</b> dans la barre, autant d'essais que tu veux. Ce n'est pas un QCM : il faut vraiment le trouver.</li>
  <li><b>Bloqué ?</b> Appuie sur « +1 s » pour réentendre le son une seconde de plus. Tu peux aussi réécouter la même durée gratuitement.</li>
</ol>

<h2>Un jeu qui va vite</h2>
<p>Chaque son dure au plus 20 secondes. Dès que tout le monde a trouvé ou passé, la réponse s'affiche et le son suivant arrive. Parfait pour enchaîner les parties entre potes, en soirée ou en appel vidéo.</p>

<h2>Seul ou jusqu'à 4</h2>
<p>Joue seul pour battre ton record, ou crée un salon et donne le code à tes potes : chacun joue sur son téléphone, et le classement s'affiche à la fin.</p>`,
  },
  {
    slug: 'comment-ajouter-sa-playlist',
    nav: 'Ajouter sa playlist',
    title: 'Comment ajouter sa playlist Spotify ou Deezer · HitVersus',
    desc: "Copier le lien d'une playlist Spotify ou Deezer pour jouer avec tes propres sons sur HitVersus, sur téléphone ou ordinateur. Et créer une playlist de ton top.",
    h1: 'Jouer avec tes propres sons',
    lede: "Tous les jeux de HitVersus marchent avec tes playlists. Il suffit d'en copier le lien.",
    cta: { label: 'Créer un salon', href: '/' },
    faq: [
      ['Pourquoi ma playlist Spotify ne marche pas ?', "Elle doit être publique. Dans Spotify, ouvre le menu de la playlist (les trois points) et vérifie qu'elle est bien publique, puis copie à nouveau le lien."],
      ['Quelles playlists sont acceptées ?', 'Les playlists Spotify et Deezer publiques. On peut aussi taper des noms d’artistes à la place.'],
    ],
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


// ---------------------------------------------------------------------------
// Page carrefour : tous les jeux et tous les tournois
// ---------------------------------------------------------------------------
const HUB = {
  slug: 'jeux-musicaux-entre-amis',
  nav: 'Tous les jeux',
  title: 'Jeux musicaux en ligne entre amis, gratuits et sans inscription · HitVersus',
  desc: "4 jeux musicaux gratuits entre potes : tournoi de playlists, « C'est le son de qui ? », classement à l'aveugle et blind test en 1 seconde. Sans inscription.",
  h1: 'Jeux musicaux à jouer entre amis',
  lede: "HitVersus réunit quatre jeux musicaux gratuits, sans inscription, à jouer dans le navigateur. Chacun rejoint le salon avec un code, sur son téléphone ou son ordinateur.",
  cta: { label: 'Jouer maintenant', href: '/' },
  faq: [
    ["C'est quoi HitVersus ?", "HitVersus est un site de jeux musicaux en ligne gratuit. On y joue avec ses propres playlists Spotify ou Deezer, ou avec des packs tout prêts, seul ou jusqu'à 4 joueurs."],
    ['Faut-il créer un compte ?', 'Non. On choisit un pseudo, on crée un salon et on partage le code ou le lien.'],
    ['Ça marche sur téléphone ?', 'Oui, sur téléphone, tablette et ordinateur, directement dans le navigateur.'],
  ],
};

// ---------------------------------------------------------------------------
// Pages « tournoi » par pack (ce que les gens cherchent : « meilleur son de rap français »…)
// slug = même règle que packSlug() dans public/app.js
// ---------------------------------------------------------------------------
const PACKS = [
  { label: 'Rap FR', h1: 'Le meilleur son de rap français, c’est lequel ?',
    intro: "Les plus gros sons du rap français du moment s'affrontent, en poules puis en duels. Chacun vote pour ses préférés, jusqu'à ce qu'il n'en reste qu'un. Le genre de débat qui finit en dispute entre potes, mais cette fois avec un vainqueur officiel." },
  { label: 'Rap FR old school', h1: 'Le classique du rap français old school',
    intro: "IAM, NTM, MC Solaar, Booba, Rohff, Lunatic, Diam's, Oxmo Puccino, 113, Mafia K'1 Fry… Les classiques des années 90 et 2000 reviennent pour un tournoi. Quel morceau mérite vraiment sa place au sommet ?" },
  { label: 'Rap US & UK', h1: 'Le meilleur son de rap US et UK',
    intro: "Drake, Kendrick Lamar, Travis Scott, Eminem, 2Pac, The Notorious B.I.G., Snoop Dogg… Les plus grands noms du rap américain et anglais, tirés au hasard à chaque partie. À vous de désigner le classique ultime." },
  { label: 'Pop', h1: 'Le meilleur son pop du moment',
    intro: "Les hits pop les plus écoutés du moment, réunis dans un tournoi. Écoutez, votez, éliminez : le refrain qui reste en tête à la fin est votre tube n°1." },
  { label: 'Années 80', h1: 'La meilleure chanson des années 80',
    intro: "Synthés, tubes de boum et refrains cultes : les hits des années 80 s'affrontent. Un tournoi parfait pour une soirée où toutes les générations jouent ensemble." },
  { label: 'Années 90', h1: 'La meilleure chanson des années 90',
    intro: "Eurodance, boys bands, rap et rock : les tubes des années 90 reviennent pour un tournoi. Lequel a le mieux vieilli ? Votez pour le savoir." },
  { label: 'Années 2000', h1: 'Le meilleur tube des années 2000',
    intro: "Les hits des années 2000, ceux qu'on chantait à fond en soirée et qu'on connaît encore par cœur. Un tournoi pour désigner LE son de la décennie." },
  { label: 'Années 2010', h1: 'Le meilleur son des années 2010',
    intro: "Les tubes des années 2010 s'affrontent en poules puis en duels. Un concentré de nostalgie récente, pour savoir quel morceau a vraiment marqué la décennie." },
  { label: 'Chanson française', h1: 'La plus belle chanson française',
    intro: "La chanson française dans un tournoi : variété, classiques et artistes d'aujourd'hui. Idéal pour jouer en famille, chacun défend ses favoris." },
  { label: 'Disney', h1: 'La meilleure chanson Disney',
    intro: "Les chansons Disney s'affrontent dans un tournoi. Celle que tout le monde chante en chœur va-t-elle aller au bout ? Un jeu parfait avec les enfants comme entre adultes." },
  { label: 'Musiques de films', h1: 'La meilleure musique de film',
    intro: "Les grandes bandes originales de cinéma réunies dans un tournoi. Thèmes épiques, mélodies au piano, scènes cultes : laquelle donne le plus de frissons ?" },
  { label: 'Jeux vidéo', h1: 'La meilleure musique de jeu vidéo',
    intro: "Super Mario, Zelda, Tetris, Pokémon, Minecraft, Undertale, Halo, Skyrim, Celeste, Hollow Knight… Les vraies musiques de jeux vidéo s'affrontent. Quel thème est le plus culte ?" },
  { label: 'Hits TikTok', h1: 'Le meilleur son TikTok',
    intro: "Les sons devenus viraux sur TikTok réunis dans un tournoi. Lequel mérite vraiment son succès ? Votez entre potes." },
  { label: 'Soirée', h1: 'Le meilleur son de soirée',
    intro: "Les sons qui font danser tout le monde en soirée s'affrontent. Le gagnant est tout trouvé pour lancer la prochaine fête." },
  { label: 'Love songs', h1: 'La plus belle chanson d’amour',
    intro: "Les plus belles chansons d'amour s'affrontent dans un tournoi. Ballades, classiques et tubes romantiques : laquelle vous touche le plus ?" },
  { label: 'Rock', h1: 'Le meilleur son de rock',
    intro: "Les classiques du rock réunis dans un tournoi. Riffs cultes et refrains de stade : quel morceau mérite le titre ?" },
  { label: 'K-pop', h1: 'Le meilleur son de K-pop',
    intro: "BTS, BLACKPINK, Stray Kids, TWICE, NewJeans, aespa, SEVENTEEN… Les groupes de K-pop s'affrontent dans un tournoi. Quel titre va remporter vos votes ?" },
  { label: 'Électro', h1: 'Le meilleur son électro',
    intro: "French touch, house et électro réunis dans un tournoi. Quel morceau mérite de faire vibrer la piste jusqu'au bout ?" },
  { label: 'Le top du moment', h1: 'Le meilleur hit du moment',
    intro: "Les titres les plus écoutés en ce moment s'affrontent dans un tournoi. Le classement change chaque semaine : relance une partie pour voir si ton favori tient toujours." },
  { label: 'Années 70', h1: 'La meilleure chanson des années 70',
    intro: "Disco, rock, soul et grands classiques de la chanson : les tubes des années 70 reviennent pour un tournoi. Lequel traverse encore le mieux les générations ?" },
  { label: 'Années 2020', h1: 'Le meilleur son des années 2020',
    intro: "Les hits de la décennie en cours, des titres qui ont tourné partout aux sons devenus viraux. Un tournoi pour désigner le morceau qui marque vraiment les années 2020." },
  { label: 'R&B', h1: 'Le meilleur son R&B',
    intro: "Ballades, grooves et voix qui font frissonner : le R&B, de SZA aux grands classiques, s'affronte dans un tournoi. Quel titre mérite la couronne ?" },
  { label: 'Latino', h1: 'Le meilleur son latino',
    intro: "Reggaeton, latin pop et tubes de l'été, de Bad Bunny aux classiques qui font danser : les sons latinos s'affrontent dans un tournoi." },
  { label: 'Afro', h1: 'Le meilleur son afro',
    intro: "Afrobeats, amapiano et afro-pop, de Burna Boy aux nouveaux noms qui explosent : un tournoi pour trouver le son afro qui met tout le monde d'accord." },
  { label: 'Reggae', h1: 'Le meilleur son reggae',
    intro: "De Bob Marley aux classiques qui ont traversé les décennies, les sons reggae s'affrontent dans un tournoi. Lequel garde la meilleure vibe jusqu'à la finale ?" },
  { label: 'Métal', h1: 'Le meilleur son de métal',
    intro: "Riffs lourds, solos et refrains à hurler en chœur, de Metallica aux grands noms du genre : le métal dans un tournoi, sans pitié." },
  { label: 'Dance', h1: 'Le meilleur son dance',
    intro: "Les tubes dance qui font lever les bras en soirée, de David Guetta aux hymnes des clubs. Quel morceau mérite de faire danser tout le monde jusqu'à la finale ?" },
  { label: 'Soul & Funk', h1: 'Le meilleur son soul et funk',
    intro: "Lignes de basse, cuivres et voix légendaires, de Stevie Wonder aux pépites funk : la soul et le funk s'affrontent dans un tournoi plein de groove." },
  { label: 'Jazz', h1: 'Le meilleur morceau de jazz',
    intro: "De Louis Armstrong aux standards éternels, les morceaux de jazz s'affrontent dans un tournoi. Un jeu parfait pour (re)découvrir les classiques en jouant." },
  { label: 'Indé', h1: 'Le meilleur son indé',
    intro: "Rock indé, pop alternative et pépites qu'on se partage entre connaisseurs, de Tame Impala aux nouveaux talents : un tournoi pour les oreilles curieuses." },
  { label: 'Folk', h1: 'Le meilleur son folk',
    intro: "Guitares acoustiques, voix posées et histoires qui touchent, de Hozier aux classiques du genre : les sons folk s'affrontent dans un tournoi tout en douceur." },
  { label: 'Blues', h1: 'Le meilleur morceau de blues',
    intro: "De B.B. King aux grands noms du blues, les morceaux qui ont inspiré le rock et la soul s'affrontent dans un tournoi. Lequel a le plus d'âme ?" },
  { label: 'Country', h1: 'Le meilleur son country',
    intro: "De Johnny Cash aux tubes country d'aujourd'hui, guitares et grands espaces s'affrontent dans un tournoi. Quel morceau mérite le titre ?" },
];
const packSlug = (label) => label.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/&/g, ' et ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

for (const k of PACKS) {
  k.pack = packSlug(k.label);
  k.slug = 'tournoi-' + k.pack;
}
const packLinks = (except) => `<ul class="chips">${PACKS.filter((k) => k.slug !== except)
  .map((k) => `<li><a href="/${k.slug}">${esc(k.label)}</a></li>`).join('')}</ul>`;

for (const k of PACKS) {
  Object.assign(k, {
    nav: 'Tournoi ' + k.label,
    title: `Tournoi ${k.label} : ${k.h1.charAt(0).toLowerCase() + k.h1.slice(1).replace(/ \?$/, '')} ? · HitVersus`,
    desc: `${k.intro.split('. ')[0]}. Tournoi musical gratuit à jouer en ligne entre amis ou en solo.`.slice(0, 158),
    lede: k.intro,
    cta: { label: `Lancer le tournoi ${k.label}`, href: `/?pack=${k.pack}` },
    body: `
<h2>Comment se joue le tournoi ${esc(k.label)}</h2>
<ol class="steps">
  <li><b>Lance le tournoi.</b> Choisis ton pseudo : le pack ${esc(k.label)} est déjà prêt.</li>
  <li><b>Invite tes potes</b> avec le code du salon (jusqu'à 4 joueurs), ou joue seul.</li>
  <li><b>Vote</b> manche après manche : poules, podium, puis duels jusqu'à la finale.</li>
</ol>
<p>Tu peux aussi ajouter tes propres playlists Spotify ou Deezer pour mélanger leurs sons avec ceux du pack.</p>
<h2>Les autres tournois</h2>
${packLinks(k.slug)}`,
    faq: [
      [`Comment savoir quel est le meilleur son ${k.label} ?`, `Lance le tournoi ${k.label} sur HitVersus : les sons s'affrontent en poules puis en duels, et vos votes désignent le vainqueur.`],
      ['Le tournoi est-il gratuit ?', 'Oui, gratuit et sans inscription, dans le navigateur.'],
    ],
  });
}

HUB.body = `
<h2>Les 4 jeux</h2>
<ul class="list">
  <li><b><a href="/tournoi-de-playlists">Le tournoi de playlists</a> :</b> chacun colle sa playlist, tout se mélange, et vous votez jusqu'au dernier son debout.</li>
  <li><b><a href="/c-est-le-son-de-qui">C'est le son de qui ?</a> :</b> un son passe, devine de quelle playlist il vient.</li>
  <li><b><a href="/classement-a-l-aveugle">Le classement à l'aveugle</a> :</b> 10 sons arrivent un par un, classe-les de 1 à 10 sans savoir la suite.</li>
  <li><b><a href="/trouve-le-son-en-1-seconde">1 seconde</a> :</b> le son passe pendant 1 seconde, tape son titre. +1 seconde si tu bloques, mais moins de points.</li>
</ul>
<h2>Les tournois tout prêts</h2>
<p>Pas de playlist sous la main ? Lance directement un tournoi par genre ou par époque :</p>
${packLinks('')}
<h2>Pour quelles occasions ?</h2>
<p>Une soirée entre amis, un apéro, un appel en visio, un trajet en voiture, un repas de famille, ou un moment à tuer en solo. Il suffit d'un téléphone par joueur.</p>`;

// ---------------------------------------------------------------------------
// Rendu
// ---------------------------------------------------------------------------
const MAIN_NAV = [HUB, ...PAGES];

function nav(current) {
  return MAIN_NAV.map((p) => `<a href="/${p.slug}"${p.slug === current ? ' aria-current="page"' : ''}>${esc(p.nav)}</a>`).join('');
}

function faqHtml(faq) {
  if (!faq || !faq.length) return '';
  return `<h2>Questions fréquentes</h2>\n${faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('\n')}`;
}

function page(p) {
  const url = `${SITE}/${p.slug}`;
  const graph = [
    { '@type': 'WebPage', '@id': url, name: p.title, description: p.desc, url, inLanguage: 'fr',
      isPartOf: { '@id': SITE + '/#site' } },
    { '@type': 'WebSite', '@id': SITE + '/#site', name: 'HitVersus', url: SITE + '/', inLanguage: 'fr' },
    { '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'HitVersus', item: SITE + '/' },
      { '@type': 'ListItem', position: 2, name: p.nav, item: url },
    ] },
  ];
  if (p.faq && p.faq.length) {
    graph.push({ '@type': 'FAQPage', mainEntity: p.faq.map(([q, a]) => ({
      '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) });
  }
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
  <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
  <link rel="preload" href="/fonts/bricolage-grotesque-latin-wdth-normal.woff2" as="font" type="font/woff2" crossorigin />
  <link rel="stylesheet" href="/pages.css" />
  <script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': graph })}</script>
</head>
<body>
  <header class="bar">
    <a class="logo" href="/">hitversus</a>
    <a class="play" href="/">Jouer</a>
  </header>
  <main class="doc">
    <nav class="crumbs" aria-label="Fil d'Ariane"><a href="/">HitVersus</a> / <span>${esc(p.nav)}</span></nav>
    <h1>${esc(p.h1)}</h1>
    <p class="lede">${esc(p.lede)}</p>
    ${p.cta ? `<p><a class="cta" href="${p.cta.href}">${esc(p.cta.label)}</a></p>` : ''}
    ${p.body.trim()}
    ${faqHtml(p.faq)}
    ${p.cta ? `<p class="again"><a class="cta" href="${p.cta.href}">${esc(p.cta.label)}</a></p>` : ''}
  </main>
  <footer class="foot">
    <nav aria-label="Les jeux">${nav(p.slug)}</nav>
    <p>HitVersus, des jeux musicaux gratuits à jouer entre amis. Les extraits viennent de Deezer et Spotify.</p>
    <p class="legal"><a href="/mentions-legales">Mentions légales</a> · <a href="/confidentialite">Confidentialité</a></p>
  </footer>
</body>
</html>
`;
}

// ---------------------------------------------------------------------------
// Pages légales (sans nom : éditeur non professionnel, art. 1-1 II de la LCEN)
// ---------------------------------------------------------------------------
const UPDATED = '8 décembre 2026';
const LEGAL = [
  {
    slug: 'mentions-legales',
    nav: 'Mentions légales',
    title: 'Mentions légales · HitVersus',
    desc: 'Mentions légales du site HitVersus : éditeur, hébergeur, contact et propriété des contenus.',
    h1: 'Mentions légales',
    lede: `Dernière mise à jour : ${UPDATED}.`,
    body: `
<h2>Éditeur</h2>
<p>Le site HitVersus (hitversus.com) est édité à titre non professionnel par un particulier. Conformément à l'article 1-1, II de la loi n° 2004-575 du 21 juin 2004 pour la confiance dans l'économie numérique, son identité n'est pas publiée ici : elle a été communiquée à l'hébergeur ci-dessous.</p>
<p>Contact : <a href="mailto:contact@hitversus.com">contact@hitversus.com</a></p>

<h2>Hébergeur</h2>
<p>OVH SAS, 2 rue Kellermann, 59100 Roubaix, France. Téléphone : 1007. Les serveurs du site sont situés dans l'Union européenne (Allemagne).</p>

<h2>Contenus musicaux</h2>
<p>Les extraits audio, pochettes et informations sur les morceaux sont fournis par Deezer et Spotify et restent la propriété de leurs ayants droit. HitVersus ne stocke aucun fichier audio : les extraits sont lus directement depuis les serveurs de ces services. Les noms d'artistes, de titres et les marques cités appartiennent à leurs titulaires respectifs.</p>

<h2>Signaler un contenu</h2>
<p>Pour signaler un contenu ou exercer un droit, écris à <a href="mailto:contact@hitversus.com">contact@hitversus.com</a>. Les pseudos choisis par les joueurs ne sont visibles que des autres joueurs du même salon, le temps de la partie.</p>

<h2>Données personnelles</h2>
<p>Voir la <a href="/confidentialite">politique de confidentialité</a>.</p>`,
  },
  {
    slug: 'confidentialite',
    nav: 'Confidentialité',
    title: 'Politique de confidentialité · HitVersus',
    desc: "Quelles données HitVersus utilise : pas de compte, pas de publicité, pas de cookie de suivi, statistiques de fréquentation.",
    h1: 'Confidentialité',
    lede: `HitVersus se joue sans compte, sans publicité et sans cookie de suivi. Dernière mise à jour : ${UPDATED}.`,
    body: `
<h2>En bref</h2>
<ul class="list">
  <li>Pas d'inscription, pas d'adresse e-mail demandée.</li>
  <li>Pas de publicité, pas d'outil de suivi (ni Google Analytics, ni pixel publicitaire), donc pas de bandeau de cookies.</li>
  <li>Ton adresse IP n'est jamais enregistrée. Pour compter les visiteurs, ton navigateur garde un numéro tiré au hasard, et nous gardons les pseudos utilisés avec ce numéro pendant 90 jours au plus.</li>
</ul>

<h2>Ce qui est utilisé pendant une partie</h2>
<p><b>Ton pseudo</b> est affiché aux autres joueurs du salon. Il est aussi enregistré dans nos statistiques de fréquentation, rattaché au numéro de visiteur décrit plus bas, pour savoir combien de personnes différentes jouent.</p>
<p><b>Les playlists et artistes</b> que tu ajoutes servent à constituer la partie. Seules leurs informations publiques (titres, artistes, pochettes, extraits) sont récupérées auprès de Deezer ou Spotify.</p>

<h2>Statistiques anonymes</h2>
<p>Pour améliorer le jeu, nous enregistrons des informations sur les parties : jeu choisi, nombre de joueurs, pack ou noms des playlists utilisés, durée, et le classement final des sons (par exemple pour savoir quels sons gagnent le plus souvent dans un pack).</p>
<p>Pour compter les visiteurs uniques, ton navigateur tire au hasard un numéro de visiteur et le garde dans son stockage local. Ce numéro ne contient rien sur toi. Avec lui, nous enregistrons la date de ta première et de ta dernière visite, le nombre de jours de visite, le nombre de parties jouées et les pseudos que tu as choisis. Ces informations servent uniquement à mesurer la fréquentation du site, ne sont jamais partagées, et sont effacées après 90 jours sans visite. Tu peux effacer ce numéro à tout moment en vidant les données du site dans ton navigateur. Si ton navigateur ne l'envoie pas, une empreinte calculée à partir de l'adresse IP et d'une valeur aléatoire qui change chaque jour est utilisée à la place : elle ne permet pas de retrouver l'adresse IP, qui n'est pas conservée.</p>

<h2>Stockage dans ton navigateur</h2>
<p>Le site garde dans ton navigateur (stockage local) ton dernier pseudo, ton numéro de visiteur, ton réglage de volume, le dernier jeu choisi, les informations pour te reconnecter à ton salon si la page se recharge, et les pochettes du jour. Ces informations restent sur ton appareil et sont nécessaires au fonctionnement du jeu.</p>

<h2>Services tiers</h2>
<p>Les extraits audio et les pochettes sont chargés depuis les serveurs de Deezer et Spotify, et certaines recherches (packs, artistes) sont envoyées directement à Deezer par ton navigateur. Ces services reçoivent donc ton adresse IP, comme pour toute ressource chargée depuis leur site, selon leurs propres règles de confidentialité.</p>

<h2>Hébergement et durée de conservation</h2>
<p>Le site est hébergé par OVH, dans l'Union européenne (Allemagne). Les statistiques sur les parties sont conservées tant que le site existe. Les informations liées à un numéro de visiteur (dates de visite, pseudos) sont effacées après 90 jours sans visite. Les salons disparaissent de la mémoire du serveur à la fin de la partie ou après quelques minutes d'inactivité.</p>

<h2>Tes droits</h2>
<p>Conformément au RGPD, tu peux demander l'accès, la rectification ou la suppression de données te concernant en écrivant à <a href="mailto:contact@hitversus.com">contact@hitversus.com</a>. Nous ne conservons ni nom, ni adresse e-mail, ni adresse IP : indique-nous le pseudo utilisé pour que nous retrouvions les informations correspondantes. Tu peux aussi adresser une réclamation à la CNIL (cnil.fr).</p>`,
  },
];

const ALL = [HUB, ...PAGES, ...PACKS, ...LEGAL];
for (const p of ALL) fs.writeFileSync(path.join(OUT, p.slug + '.html'), page(p));

// Sitemap
const urls = ['', ...[HUB, ...PAGES, ...PACKS].map((p) => p.slug)];
fs.writeFileSync(path.join(OUT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${SITE}/${u}</loc><lastmod>${today}</lastmod></url>`).join('\n')}
</urlset>
`);

// llms.txt : résumé du site pour les assistants IA (ChatGPT, Perplexity, Claude…)
fs.writeFileSync(path.join(OUT, 'llms.txt'), `# HitVersus

> HitVersus (${SITE}) est un site français de jeux musicaux en ligne, gratuit et sans inscription. On y joue dans le navigateur, seul ou jusqu'à 4 joueurs, avec ses propres playlists Spotify ou Deezer, ou avec des packs tout prêts (genres, décennies, thèmes).

## Les jeux

- [Tournoi de playlists](${SITE}/tournoi-de-playlists): les sons de toutes les playlists se mélangent et s'affrontent en poules, podium puis duels ; les joueurs votent jusqu'au dernier son debout.
- [C'est le son de qui ?](${SITE}/c-est-le-son-de-qui): un son passe, il faut deviner de quelle playlist de joueur il vient ; des intrus piègent les joueurs.
- [Classement à l'aveugle](${SITE}/classement-a-l-aveugle): 10 sons arrivent un par un, il faut les classer de 1 à 10 sans connaître la suite ; un thème différent chaque jour.
- [1 seconde](${SITE}/trouve-le-son-en-1-seconde): blind test où le son ne passe que pendant 1 seconde ; on tape le titre, chaque seconde ajoutée coûte des points (20 points à 1 s, 18 à 2 s, 16 à 3 s… jusqu'à 10 s).

## Tournois tout prêts

${PACKS.map((k) => `- [Tournoi ${k.label}](${SITE}/${k.slug}): ${k.h1}`).join('\n')}

## Aide

- [Ajouter sa playlist Spotify ou Deezer](${SITE}/comment-ajouter-sa-playlist)
- [Tous les jeux musicaux entre amis](${SITE}/${HUB.slug})
`);

console.log(`${ALL.length} pages, sitemap.xml et llms.txt générés.`);
