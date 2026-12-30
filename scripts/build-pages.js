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
    nav: '0,2 seconde',
    title: 'Trouve le son en 1 seconde (et même en 0,2) : blind test gratuit · HitVersus',
    desc: "Le son passe pendant 0,2 seconde : trouve l'artiste, le titre, ou les deux. Bloqué ? Écoute 1, 2, 4 secondes. Blind test gratuit, seul ou jusqu'à 4.",
    h1: 'Trouve le son en 1 seconde. Ou en 0,2.',
    lede: "Le défi vu sur TikTok, en plus dur : au départ, tu n'entends que 0,2 seconde du morceau. Tape l'artiste, le titre, ou les deux. Plus tu trouves tôt, plus ça rapporte.",
    cta: { label: 'Jouer à « 0,2 seconde »', href: '/?jeu=seconde' },
    faq: [
      ['Comment marchent les points ?', "L'artiste seul vaut 1 point, le titre seul 1 point, les deux 3 points. Ce total est multiplié selon ce que tu as écouté : ×6 à 0,2 seconde, ×5 à 1 seconde, ×4 à 2 secondes, ×3 à 4 secondes, ×2 à 8 secondes et ×1 à 15 secondes. Trouver l'artiste et le titre en 0,2 seconde rapporte donc 18 points."],
      ['Peut-on vraiment reconnaître un son en 0,2 seconde ?', "Oui, plus souvent qu'on ne le croit : un timbre de voix, une caisse claire ou un accord de synthé suffisent parfois. L'extrait démarre toujours sur un moment fort du morceau, jamais sur un silence."],
      ['Faut-il écrire le titre parfaitement ?', "Non. Les petites fautes, les accents, les majuscules et les mentions comme « feat. » ou « Remastered » ne comptent pas. Si tu es tout près, le jeu te dit « presque »."],
      ['Combien de temps dure une partie ?', 'Au plus 25 secondes par son, et on passe au suivant dès que tout le monde a fini. Une partie de 10 sons dure environ 3 minutes.'],
      ['Avec quels sons peut-on jouer ?', "Un thème différent chaque jour, des packs par genre ou par décennie (Rap FR, Années 2000, Disney…), vos playlists Spotify et Deezer, ou vos artistes préférés."],
    ],
    body: `
<h2>Comment ça marche</h2>
<ol class="steps">
  <li><b>Écoute 0,2 seconde.</b> C'est tout. Tu peux la réécouter autant que tu veux.</li>
  <li><b>Tape ce que tu reconnais.</b> L'artiste, le titre, ou les deux d'un coup. Ce n'est pas un QCM.</li>
  <li><b>Bloqué ?</b> Débloque 1 seconde, puis 2, 4, 8 et 15 secondes. À chaque palier, les points baissent.</li>
</ol>

<h2>Le barème</h2>
<table>
  <tr><th>Écoute</th><th>Artiste ou titre</th><th>Les deux</th></tr>
  <tr><td>0,2 seconde</td><td>6 points</td><td>18 points</td></tr>
  <tr><td>1 seconde</td><td>5 points</td><td>15 points</td></tr>
  <tr><td>2 secondes</td><td>4 points</td><td>12 points</td></tr>
  <tr><td>4 secondes</td><td>3 points</td><td>9 points</td></tr>
  <tr><td>8 secondes</td><td>2 points</td><td>6 points</td></tr>
  <tr><td>15 secondes</td><td>1 point</td><td>3 points</td></tr>
</table>
<p>À plusieurs, le premier qui a l'artiste et le titre gagne 2 points de plus.</p>

<h2>Seul ou jusqu'à 4</h2>
<p>Joue seul pour battre ton score, ou crée un salon et donne le code à tes potes : chacun joue sur son téléphone, en même temps, sur les mêmes extraits. À la fin, une image de ton score est prête pour ta story.</p>
<h2>Choisis ton blind test</h2>
@@BLIND@@`,
  },
  {
    slug: 'battle-de-feat',
    nav: 'Battle de Feat',
    title: 'Battle de Feat : le jeu des featurings, en ligne entre potes · HitVersus',
    desc: "Un artiste est donné : cite quelqu'un qui a fait un feat avec lui, puis au suivant. Chaque feat est prouvé par le morceau. Jeu gratuit, de 1 à 10 joueurs.",
    h1: 'Battle de Feat',
    lede: "Un artiste de départ. Chacun son tour, il faut citer un artiste qui a fait un feat avec le précédent. Celui qui sèche est éliminé. Le dernier debout gagne.",
    cta: { label: 'Lancer une Battle de Feat', href: '/?jeu=feat' },
    faq: [
      ["C'est quoi une battle de feat ?", "Un jeu de culture musicale : on part d'un artiste, et chaque joueur doit citer à son tour un artiste qui a collaboré avec le dernier nommé. Sa réponse devient la question du joueur suivant. On ne peut pas citer deux fois le même artiste."],
      ["C'est comme le Roland Gamos de Rap Jeu ?", "Le principe est le même que cette épreuve de l'émission Rap Jeu, qui a rendu le concept populaire. HitVersus n'a aucun lien avec l'émission ni avec Red Bull : c'est un jeu indépendant, qui se joue jusqu'à 10 et accepte tous les styles, pas seulement le rap."],
      ['Comment le jeu sait-il que le feat existe ?', "Il cherche en direct, dans le catalogue de Deezer, un morceau où les deux artistes sont crédités ensemble. S'il en trouve un, il l'affiche avec sa pochette et le joue : c'est la preuve. Sinon, la réponse est refusée et tu peux en tenter une autre tant qu'il te reste du temps."],
      ['On peut jouer seul ?', "Oui. En solo, tu enchaînes le plus de feats possible avant de sécher, et le jeu garde ton record."],
      ['Combien de temps a-t-on pour répondre ?', 'Au choix : 15, 20, 30 ou 45 secondes par tour. À plusieurs, on peut aussi jouer en 2 ou 3 manches gagnantes.'],
    ],
    body: `
<h2>Comment ça marche</h2>
<ol class="steps">
  <li><b>Le jeu donne un artiste.</b> Rap FR, rap US ou pop, au choix du maître du jeu. Par exemple Ninho.</li>
  <li><b>Le premier joueur répond.</b> Il tape Niska : le jeu trouve « Maman ne le sait pas », l'affiche et le lance. Validé.</li>
  <li><b>La balle passe.</b> Au joueur suivant de trouver un feat avec Niska. Et ainsi de suite.</li>
  <li><b>Tu sèches, tu sors.</b> Quand le temps est écoulé, le jeu montre les réponses qui auraient marché.</li>
</ol>

<h2>Les règles</h2>
<ul class="list">
  <li>Un artiste ne peut être cité qu'une fois par manche.</li>
  <li>Une mauvaise réponse n'élimine pas : tu peux retenter jusqu'à la fin du temps.</li>
  <li>Les morceaux à plusieurs comptent : tous les artistes crédités ensemble sont en feat.</li>
  <li>Après une élimination, un nouvel artiste est tiré au sort, pour que personne n'hérite d'un cul-de-sac.</li>
</ul>

<h2>Trois astuces pour tenir</h2>
<ul class="list">
  <li><b>Garde les gros carnets d'adresses pour la fin.</b> Jul, Gims ou DJ Khaled ouvrent des dizaines de portes : ne les offre pas à ton adversaire.</li>
  <li><b>Pense aux morceaux collectifs.</b> « Bande organisée » relie à lui seul une bonne partie de Marseille.</li>
  <li><b>Change de style.</b> Un détour par la pop ou l'électro peut coincer un puriste du rap.</li>
</ul>

<h2>À la fin</h2>
<p>Toute la chaîne s'affiche, morceau par morceau, et chaque feat peut se réécouter. De quoi régler les débats et remplir une playlist.</p>`,
  },
  {
    slug: 'trouve-les-albums',
    nav: 'Tracklist',
    title: "Tracklist : trouve les albums d'un artiste, ses sons et ses feats · HitVersus",
    desc: "Un artiste, ses pochettes floues : retrouve le nom des albums, puis cite les sons et les feats de chacun. Jeu gratuit, de 1 à 10 joueurs.",
    h1: 'Tracklist : trouve ses albums et tous leurs sons',
    lede: "Tu dis que tu connais un artiste par cœur ? Ses albums arrivent un par un, pochette floue et extrait à l'appui. Trouve le nom, puis tous les sons qu'il y a dedans, et les invités.",
    cta: { label: 'Jouer à « Tracklist »', href: '/?jeu=fan' },
    faq: [
      ['Avec quels artistes peut-on jouer ?', "N'importe lequel, du moment qu'il a sorti au moins deux albums. Tu tapes son nom et sa discographie se charge toute seule depuis Deezer. Le jeu propose aussi un artiste du jour."],
      ['Comment marchent les points ?', "Le nom de l'album vaut de 5 à 1 point selon ta vitesse. Chaque son vaut 1, 2 ou 3 points : les moins connus rapportent le plus. Chaque feat vaut 1 point, et un album complet donne 5 points de plus."],
      ['Et si je ne trouve pas ?', "Tu vois dès le départ la longueur de chaque mot. Un peu après la moitié du temps, les premières lettres apparaissent. Tu peux aussi écouter 8 secondes d'un son en touchant son numéro. Avec un indice, un son ne vaut plus qu'1 point. À la fin, tout ce qui manquait s'affiche."],
      ["Faut-il écrire les titres parfaitement ?", "Non. Les accents, la ponctuation et les petites fautes passent. Un bon morceau d'un titre à rallonge suffit. Les sons des rééditions sont acceptés aussi."],
      ['On peut jouer à plusieurs ?', "Oui, jusqu'à 10. Tout le monde cherche en même temps, chacun avec sa liste, et on voit qui a trouvé quelles lignes sans voir les titres."],
    ],
    body: `
<h2>Comment ça marche</h2>
<ol class="steps">
  <li><b>Choisis un artiste.</b> 3, 5 ou 8 de ses albums les plus connus sont tirés de sa discographie, sans les live ni les best of.</li>
  <li><b>Trouve l'album.</b> La pochette est floue et devient plus nette, un extrait passe. Tu as 25 secondes.</li>
  <li><b>Cite les sons.</b> L'album s'ouvre avec toutes ses lignes vides, en silence. Tape les titres, ils se rangent tout seuls à leur place. Plus l'album est long, plus tu as de temps.</li>
  <li><b>Trouve les feats.</b> Une marque jaune indique qu'il y a un invité sur le son.</li>
</ol>

<h2>Le barème</h2>
<table>
  <tr><th>Trouvé</th><th>Points</th></tr>
  <tr><td>Le nom de l'album</td><td>de 5 à 1 point selon la vitesse</td></tr>
  <tr><td>Un son</td><td>1, 2 ou 3 points selon sa popularité</td></tr>
  <tr><td>Un son après un indice (lettres ou écoute)</td><td>1 point</td></tr>
  <tr><td>Un son d'une réédition</td><td>1 point en bonus</td></tr>
  <tr><td>Un feat</td><td>1 point</td></tr>
  <tr><td>Tous les sons d'un album</td><td>5 points de plus</td></tr>
</table>

<h2>À la fin</h2>
<p>Le jeu calcule le pourcentage que tu connais, de « Touriste » à « Par cœur », et prépare une image à partager. En solo, chaque artiste connu a son propre classement.</p>

<h2>Commencer avec un artiste</h2>
<ul class="list links">${['Ninho', 'Booba', 'Jul', 'Damso', 'Orelsan', 'PNL', 'Aya Nakamura', 'Stromae', 'Eminem', 'Drake', 'Rihanna', 'Taylor Swift'].map((n) => `<li><a href="/?jeu=fan&amp;artiste=${encodeURIComponent(n)}">La tracklist de ${n}</a></li>`).join('')}</ul>`,
  },
  {
    slug: 'plus-ou-moins-musique',
    nav: 'Plus ou moins',
    title: 'Plus ou moins musique : qui a le plus d’auditeurs Spotify ? · HitVersus',
    desc: "Deux artistes, leurs auditeurs par mois sur Spotify : le deuxième en a plus ou moins ? Enchaîne sans te tromper. Jeu gratuit, de 1 à 10 joueurs.",
    h1: 'Plus ou moins, version musique',
    lede: "Un artiste s'affiche avec ses auditeurs par mois sur Spotify. Un deuxième arrive : il en a plus, ou moins ? Réponds, le chiffre tombe, et on enchaîne. Ça a l'air facile, jusqu'à ce que ça ne le soit plus.",
    cta: { label: 'Jouer à « Plus ou moins »', href: '/?jeu=plus' },
    faq: [
      ["D'où viennent les chiffres ?", "De Spotify, relevés chaque jour par le site kworb.net. Pour les artistes, ce sont leurs auditeurs par mois. Pour les sons, c'est leur nombre total d'écoutes."],
      ['On peut jouer avec des sons plutôt que des artistes ?', "Oui. Dans ce cas, on compare le nombre total d'écoutes de deux sons sur Spotify. Dans les deux cas, on peut choisir rap français, rap US, pop, ou tout mélanger."],
      ['Comment ça marche à plusieurs ?', "Tout le monde répond en même temps, en 12 secondes. Chacun a 3 vies, et le dernier debout gagne. On peut jouer jusqu'à 10."],
      ['Est-ce que ça devient plus dur ?', "Oui. Au début les écarts sont larges, puis ils se resserrent au fil des questions."],
    ],
    body: `
<h2>Comment ça marche</h2>
<ol class="steps">
  <li><b>Regarde le premier.</b> Son chiffre est affiché.</li>
  <li><b>Plus ou moins ?</b> Dis si le deuxième est au-dessus ou en dessous.</li>
  <li><b>On enchaîne.</b> Le deuxième prend la place du premier, et un nouveau arrive.</li>
</ol>
<h2>Seul ou à plusieurs</h2>
<p>En solo, la première erreur arrête tout : ta série entre au classement du thème. À plusieurs, chacun a 3 vies et il faut être le dernier debout.</p>
<h2>Quatre listes d'artistes</h2>
<p>Tous styles mélangés, rap français, rap US ou pop. Et si tu préfères prouver que tu connais un artiste à fond, essaie <a href="/trouve-les-albums">Tracklist</a>.</p>`,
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
  desc: "7 jeux musicaux gratuits entre potes : tournoi de playlists, blind test en 0,2 seconde, Battle de Feat, Tracklist, Plus ou moins… Seul ou jusqu'à 10.",
  h1: 'Jeux musicaux à jouer entre amis',
  lede: "HitVersus réunit sept jeux musicaux gratuits, sans inscription, à jouer dans le navigateur. Chacun rejoint le salon avec un code, sur son téléphone ou son ordinateur.",
  cta: { label: 'Jouer maintenant', href: '/' },
  faq: [
    ["C'est quoi HitVersus ?", "HitVersus est un site de jeux musicaux en ligne gratuit. On y joue avec ses propres playlists Spotify ou Deezer, ou avec des packs tout prêts, seul ou à plusieurs : jusqu'à 10 joueurs pour Battle de Feat, Tracklist et Plus ou moins, 4 pour les autres jeux."],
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

// ---------------------------------------------------------------------------
// Pages « blind test » par thème : le jeu 0,2 seconde lancé directement sur un pack
// ---------------------------------------------------------------------------
const BLIND = [
  { label: 'Rap FR', name: 'rap français', slug: 'blind-test-rap-francais',
    intro: "De Ninho à Jul, de SCH à Gazo : les sons du rap français du moment, en version ultra courte. Au début, tu n'entends que 0,2 seconde.",
    tip: "Écoute la voix avant la prod. Un ad-lib suffit souvent à reconnaître l'artiste, et l'artiste seul rapporte déjà des points.",
    more: "Le pack se renouvelle tout seul avec les titres les plus écoutés : une partie jouée ce mois-ci n'aura pas les mêmes sons que le mois prochain. Pour les classiques, il y a aussi le pack Rap FR old school, avec IAM, NTM, Lunatic ou Diam's." },
  { label: 'Années 80', name: 'années 80', slug: 'blind-test-annees-80',
    intro: "Synthés, batteries qui claquent et refrains de boum : les tubes des années 80 se reconnaissent parfois à un seul coup de caisse claire. Vérifie.",
    tip: "Les sons des années 80 ont des introductions très marquées. Beaucoup se jouent sur le premier synthé : fais confiance à ta première idée.",
    more: "C'est le blind test parfait en famille : les parents partent avec une longueur d'avance, et les plus jeunes connaissent plus de titres qu'ils ne le croient grâce aux films, aux séries et aux reprises." },
  { label: 'Années 90', name: 'années 90', slug: 'blind-test-annees-90',
    intro: "Eurodance, boys bands, grunge et rap de la grande époque : tout se mélange dans ce blind test années 90. Et tu n'as que 0,2 seconde pour commencer.",
    tip: "Repère d'abord le genre. Un piano d'eurodance, une guitare saturée ou un sample de soul réduisent tout de suite les possibilités.",
    more: "Un bon choix pour une soirée entre trentenaires et quarantenaires, où tout le monde a grandi avec les mêmes compilations." },
  { label: 'Années 2000', name: 'années 2000', slug: 'blind-test-annees-2000',
    intro: "Les sons des sonneries de portable, des clips du matin et des soirées de lycée. Tu les connais par cœur, mais les reconnais-tu en 0,2 seconde ?",
    tip: "Beaucoup de tubes de ces années-là ont un son de production très reconnaissable. Si le titre ne vient pas, tape l'artiste : c'est déjà un point, multiplié par 6 au premier palier.",
    more: "C'est le pack le plus équilibré quand les joueurs n'ont pas tous le même âge : presque tout le monde a une base commune." },
  { label: 'Années 2010', name: 'années 2010', slug: 'blind-test-annees-2010',
    intro: "Des hymnes de festival aux premiers cartons du streaming, les tubes des années 2010 passent en accéléré. Reconnais-les avant tes potes.",
    tip: "Attention aux morceaux d'électro-pop, qui partagent souvent les mêmes sonorités : attends le palier d'une seconde si tu hésites entre deux titres.",
    more: "Un pack qui marche bien avec les 20-35 ans, et qui réserve quelques surprises : on oublie vite ce qui passait partout il y a dix ans." },
  { label: 'Disney', name: 'Disney', slug: 'blind-test-disney',
    intro: "Les chansons Disney, celles que tout le monde chante sans réfléchir. Sauf que là, tu n'as que 0,2 seconde pour savoir laquelle c'est.",
    tip: "Le titre compte autant que l'interprète. Dans ce pack, vise d'abord le titre : c'est lui que tout le monde connaît.",
    more: "On peut y jouer avec les enfants : les fautes de frappe sont acceptées, et on peut écouter jusqu'à 15 secondes. En équipe parent-enfant sur un même téléphone, ça marche très bien." },
  { label: 'Musiques de films', name: 'musiques de films', slug: 'blind-test-musiques-de-films',
    intro: "Thèmes épiques, mélodies au piano, génériques cultes : reconnais la musique de film avant même que l'image te revienne.",
    tip: "L'orchestration trahit le film. Des cuivres puissants, un piano seul ou un chœur orientent déjà vers un genre et une époque.",
    more: "Ici, le compositeur compte comme artiste : si tu reconnais la patte de Hans Zimmer ou de John Williams, tape son nom, tu prends les points." },
  { label: 'Jeux vidéo', name: 'jeux vidéo', slug: 'blind-test-jeux-video',
    intro: "Mario, Zelda, Tetris, Pokémon, Minecraft, Undertale, Skyrim… Les thèmes que tu as entendus des centaines d'heures. En 0,2 seconde, ça donne quoi ?",
    tip: "Les vieux jeux se reconnaissent au timbre de la console. Un son 8 bits et une mélodie qui saute : tu as déjà la bonne époque.",
    more: "Ce sont de vraies musiques de jeux, pas des chansons utilisées dans des bandes-annonces. Le pack mélange thèmes principaux, musiques de niveau et bandes originales de jeux indépendants." },
  { label: 'Chanson française', name: 'chanson française', slug: 'blind-test-chanson-francaise',
    intro: "Variété, classiques et artistes d'aujourd'hui : un blind test 100 % chanson française, à jouer avec plusieurs générations autour de la table.",
    tip: "Les grandes voix se reconnaissent à une syllabe. Si tu as l'interprète, valide-le tout de suite et cherche le titre ensuite : les deux réponses peuvent venir l'une après l'autre.",
    more: "Pour un repas de famille, crée un salon : jusqu'à 4 téléphones, un par équipe." },
  { label: 'Rock', name: 'rock', slug: 'blind-test-rock',
    intro: "Un riff, une frappe de batterie, un cri : les classiques du rock n'ont pas besoin de plus. Voyons si 0,2 seconde te suffit.",
    tip: "Écoute le son de la guitare. Chaque groupe a le sien, et il se reconnaît souvent avant la mélodie.",
    more: "Si tu veux plus lourd, les packs Métal et Indé se lancent de la même façon." },
  { label: 'K-pop', name: 'K-pop', slug: 'blind-test-k-pop',
    intro: "BTS, BLACKPINK, Stray Kids, TWICE, NewJeans, aespa… Le blind test pour les vrais fans de K-pop : 0,2 seconde pour reconnaître le groupe.",
    tip: "Le nom du groupe rapporte déjà des points. Commence par lui, puis cherche le titre : les titres en anglais et les titres romanisés sont acceptés s'ils correspondent à ceux de Deezer.",
    more: "Pas besoin d'écrire (G)I-DLE avec les parenthèses : la ponctuation et les majuscules ne comptent pas." },
  { label: 'Hits TikTok', name: 'sons TikTok', slug: 'blind-test-tiktok',
    intro: "Tu les as entendus mille fois en scrollant, mais connais-tu leur titre ? Les sons devenus viraux sur TikTok, en 0,2 seconde.",
    tip: "Le piège de ce pack : on connaît le refrain par cœur sans connaître l'artiste. Le titre se devine souvent avec les paroles.",
    more: "Après la partie, la liste complète s'affiche avec les artistes. Pratique pour mettre enfin un nom sur ce son qui te reste en tête." },
];
const blindLinks = (except) => `<ul class="chips">${BLIND.filter((k) => k.slug !== except).map((k) => `<li><a href="/${k.slug}">Blind test ${esc(k.name)}</a></li>`).join('')}</ul>`;
for (const k of BLIND) {
  const pack = packSlug(k.label);
  Object.assign(k, {
    nav: 'Blind test ' + k.name,
    title: `Blind test ${k.name} en ligne, gratuit et sans inscription · HitVersus`,
    desc: `Blind test ${k.name} à jouer seul ou jusqu'à 4 : reconnais l'artiste et le titre dès 0,2 seconde d'écoute. Gratuit, sans inscription, sur téléphone et PC.`,
    h1: `Blind test ${k.name}`,
    lede: k.intro,
    cta: { label: `Lancer le blind test ${k.name}`, href: `/?jeu=seconde&pack=${pack}` },
    body: `
<h2>Comment se joue ce blind test</h2>
<ol class="steps">
  <li><b>Lance la partie.</b> Le pack ${esc(k.label)} se charge tout seul : 10, 15 ou 20 sons tirés au hasard.</li>
  <li><b>Écoute 0,2 seconde</b> et tape l'artiste, le titre, ou les deux.</li>
  <li><b>Débloque plus long si besoin :</b> 1, 2, 4, 8 puis 15 secondes, pour moins de points.</li>
</ol>
<h2>Le conseil pour gagner</h2>
<p>${k.tip}</p>
<h2>Bon à savoir</h2>
<p>${k.more}</p>
<p>Tu préfères voter plutôt que deviner ? Le même pack existe en <a href="/tournoi-${pack}">tournoi ${esc(k.label)}</a>, où les sons s'affrontent jusqu'au dernier.</p>
<h2>Les autres blind tests</h2>
${blindLinks(k.slug)}`,
    faq: [
      [`Le blind test ${k.name} est-il gratuit ?`, "Oui, gratuit, sans inscription et sans application à installer. Il se joue dans le navigateur, sur téléphone ou ordinateur."],
      ['Peut-on y jouer à plusieurs ?', "Oui, jusqu'à 4 joueurs dans un même salon, chacun sur son appareil. Il suffit de partager le code à 4 lettres."],
      ['Les sons changent-ils à chaque partie ?', 'Oui. Les sons sont tirés au hasard dans une grande liste, qui se renouvelle.'],
    ],
  });
}

// Tous les jeux autour du rap, au même endroit
const RAP = {
  slug: 'jeux-rap',
  nav: 'Jeux de rap',
  title: 'Jeux de rap en ligne : feats, blind test et tournoi de sons · HitVersus',
  desc: "Teste ta culture rap avec tes potes : Battle de Feat, blind test rap français dès 0,2 seconde et tournoi du meilleur son. Gratuit, sans inscription.",
  h1: 'Les jeux pour tester ta culture rap',
  lede: "Tu penses être le plus calé de la bande ? Cinq jeux gratuits pour le prouver, en solo ou entre potes, chacun sur son téléphone.",
  cta: { label: 'Commencer par une Battle de Feat', href: '/?jeu=feat' },
  faq: [
    ['Quel jeu choisir pour départager deux fans de rap ?', "La Battle de Feat : elle demande de connaître les collaborations, pas seulement les tubes. À 2 joueurs, choisissez 2 ou 3 manches gagnantes."],
    ['Y a-t-il du rap US ?', "Oui. La Battle de Feat peut partir d'artistes américains, et il existe un pack Rap US & UK pour le tournoi et le blind test."],
  ],
  body: `
<h2>Battle de Feat</h2>
<p>Un rappeur est donné, tu cites quelqu'un qui a fait un feat avec lui, et la balle passe. Le jeu affiche le morceau à chaque fois : impossible de bluffer. <a href="/battle-de-feat">Voir les règles de la Battle de Feat</a>.</p>
<h2>Blind test rap français</h2>
<p>0,2 seconde pour reconnaître l'artiste et le titre. Un ad-lib peut suffire. <a href="/blind-test-rap-francais">Lancer le blind test rap français</a>.</p>
<h2>Tournoi du meilleur son de rap</h2>
<p>Les sons s'affrontent en poules puis en duels, et vos votes désignent le vainqueur. Trois packs : <a href="/tournoi-rap-fr">Rap FR</a>, <a href="/tournoi-rap-fr-old-school">Rap FR old school</a> et <a href="/tournoi-rap-us-et-uk">Rap US & UK</a>.</p>
<h2>Tracklist</h2>
<p>Choisis un rappeur : ses albums arrivent un par un, pochette floue. Trouve le nom, puis cite les sons et les feats. <a href="/trouve-les-albums">Voir les règles de Tracklist</a>.</p>
<h2>Plus ou moins</h2>
<p>Jul a-t-il plus d'auditeurs par mois que Booba ? Et Ninho ? <a href="/plus-ou-moins-musique">Jouer à Plus ou moins</a>.</p>
<h2>Avec vos propres sons</h2>
<p>Collez vos playlists Spotify ou Deezer : <a href="/c-est-le-son-de-qui">C'est le son de qui ?</a> vous fait deviner qui écoute quoi, et le <a href="/tournoi-de-playlists">tournoi de playlists</a> désigne votre son commun préféré.</p>`,
};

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
<p>Tu peux aussi jouer avec tes propres playlists Spotify ou Deezer.${BLIND.some((b) => b.label === k.label) ? ` Et si tu préfères deviner plutôt que voter, essaie le <a href="/${BLIND.find((b) => b.label === k.label).slug}">blind test ${esc(BLIND.find((b) => b.label === k.label).name)}</a>.` : ''}</p>
<h2>Les autres tournois</h2>
${packLinks(k.slug)}`,
    faq: [
      [`Comment savoir quel est le meilleur son ${k.label} ?`, `Lance le tournoi ${k.label} sur HitVersus : les sons s'affrontent en poules puis en duels, et vos votes désignent le vainqueur.`],
      ['Le tournoi est-il gratuit ?', 'Oui, gratuit et sans inscription, dans le navigateur.'],
    ],
  });
}

HUB.body = `
<h2>Les 7 jeux</h2>
<ul class="list">
  <li><b><a href="/tournoi-de-playlists">Le tournoi de playlists</a> :</b> chacun colle sa playlist, tout se mélange, et vous votez jusqu'au dernier son debout.</li>
  <li><b><a href="/c-est-le-son-de-qui">C'est le son de qui ?</a> :</b> un son passe, devine de quelle playlist il vient.</li>
  <li><b><a href="/classement-a-l-aveugle">Le classement à l'aveugle</a> :</b> 10 sons arrivent un par un, classe-les de 1 à 10 sans savoir la suite.</li>
  <li><b><a href="/trouve-le-son-en-1-seconde">0,2 seconde</a> :</b> le son passe pendant 0,2 seconde, trouve l'artiste, le titre, ou les deux.</li>
  <li><b><a href="/battle-de-feat">Battle de Feat</a> :</b> cite un artiste qui a fait un feat avec le précédent. Celui qui sèche est éliminé.</li>
  <li><b><a href="/trouve-les-albums">Tracklist</a> :</b> retrouve les albums d'un artiste à la pochette floue, puis les sons et les feats qu'il y a dedans.</li>
  <li><b><a href="/plus-ou-moins-musique">Plus ou moins</a> :</b> quel artiste a le plus d'auditeurs par mois sur Spotify, quel son est le plus écouté ? Enchaîne sans te tromper.</li>
</ul>
<h2>Les blind tests par thème</h2>
${blindLinks('')}
<p>Fan de rap ? Tous les <a href="/jeux-rap">jeux de rap</a> sont réunis sur une page.</p>
<h2>Les tournois tout prêts</h2>
<p>Pas de playlist sous la main ? Lance directement un tournoi par genre ou par époque :</p>
${packLinks('')}
<h2>Pour quelles occasions ?</h2>
<p>Une soirée entre amis, un apéro, un appel en visio, un trajet en voiture, un repas de famille, ou un moment à tuer en solo. Il suffit d'un téléphone par joueur.</p>`;

// ---------------------------------------------------------------------------
// Rendu
// ---------------------------------------------------------------------------
for (const p of PAGES) p.body = p.body.replace('@@BLIND@@', () => blindLinks(''));
const MAIN_NAV = [HUB, ...PAGES, RAP];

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
const UPDATED = '30 décembre 2026';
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
<p>Pour signaler un contenu ou exercer un droit, écris à <a href="mailto:contact@hitversus.com">contact@hitversus.com</a>. Les pseudos sont visibles des autres joueurs du salon, et de tout le monde dans les classements publics. Un pseudo déplacé ou un score peut être retiré sur simple demande.</p>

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
<p><b>Les classements publics.</b> En jouant à « 0,2 seconde » avec un pack du site, ou à Battle de Feat, Tracklist et Plus ou moins en solo, ton pseudo et ton meilleur score sont affichés publiquement dans le classement. Ils y restent un an au plus après ce score. Rien d'autre n'est montré : choisis un pseudo qui ne permet pas de t'identifier. Pour faire retirer un score, écris-nous en indiquant le pseudo et le classement.</p>
<p><b>Les playlists et artistes</b> que tu ajoutes servent à constituer la partie. Seules leurs informations publiques (titres, artistes, pochettes, extraits) sont récupérées auprès de Deezer ou Spotify.</p>

<h2>Statistiques anonymes</h2>
<p>Pour améliorer le jeu, nous enregistrons des informations sur les parties : jeu choisi, nombre de joueurs, pack ou noms des playlists utilisés, durée, et le classement final des sons (par exemple pour savoir quels sons gagnent le plus souvent dans un pack).</p>
<p>Pour compter les visiteurs uniques, ton navigateur tire au hasard un numéro de visiteur et le garde dans son stockage local. Ce numéro ne contient rien sur toi. Avec lui, nous enregistrons la date de ta première et de ta dernière visite, le nombre de jours de visite, le nombre de parties jouées et les pseudos que tu as choisis. Ces informations servent uniquement à mesurer la fréquentation du site et à retrouver ton record dans les classements, ne sont jamais partagées (hors pseudo et score des classements publics), et sont effacées après 90 jours sans visite. Tu peux effacer ce numéro à tout moment en vidant les données du site dans ton navigateur. Si ton navigateur ne l'envoie pas, une empreinte calculée à partir de l'adresse IP et d'une valeur aléatoire qui change chaque jour est utilisée à la place : elle ne permet pas de retrouver l'adresse IP, qui n'est pas conservée.</p>

<h2>Stockage dans ton navigateur</h2>
<p>Le site garde dans ton navigateur (stockage local) ton dernier pseudo, ton numéro de visiteur, ton réglage de volume, le dernier jeu choisi, les informations pour te reconnecter à ton salon si la page se recharge, et les pochettes du jour. Ces informations restent sur ton appareil et sont nécessaires au fonctionnement du jeu.</p>

<h2>Services tiers</h2>
<p>Les extraits audio et les pochettes sont chargés depuis les serveurs de Deezer et Spotify, et certaines recherches (packs, artistes) sont envoyées directement à Deezer par ton navigateur. Ces services reçoivent donc ton adresse IP, comme pour toute ressource chargée depuis leur site, selon leurs propres règles de confidentialité.</p>

<h2>Hébergement et durée de conservation</h2>
<p>Le site est hébergé par OVH, dans l'Union européenne (Allemagne). Les statistiques sur les parties sont conservées tant que le site existe. Les informations liées à un numéro de visiteur (dates de visite, pseudos) sont effacées après 90 jours sans visite. Les scores des classements sont effacés au bout d'un an. Les salons disparaissent de la mémoire du serveur à la fin de la partie ou après quelques minutes d'inactivité.</p>

<h2>Tes droits</h2>
<p>Conformément au RGPD, tu peux demander l'accès, la rectification ou la suppression de données te concernant en écrivant à <a href="mailto:contact@hitversus.com">contact@hitversus.com</a>. Nous ne conservons ni nom, ni adresse e-mail, ni adresse IP : indique-nous le pseudo utilisé pour que nous retrouvions les informations correspondantes. Tu peux aussi adresser une réclamation à la CNIL (cnil.fr).</p>`,
  },
];

const ALL = [HUB, ...PAGES, RAP, ...BLIND, ...PACKS, ...LEGAL];
for (const p of ALL) fs.writeFileSync(path.join(OUT, p.slug + '.html'), page(p));

// Sitemap
const urls = ['', ...[HUB, ...PAGES, RAP, ...BLIND, ...PACKS].map((p) => p.slug)];
fs.writeFileSync(path.join(OUT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${SITE}/${u}</loc><lastmod>${today}</lastmod></url>`).join('\n')}
</urlset>
`);

// llms.txt : résumé du site pour les assistants IA (ChatGPT, Perplexity, Claude…)
fs.writeFileSync(path.join(OUT, 'llms.txt'), `# HitVersus

> HitVersus (${SITE}) est un site français de jeux musicaux en ligne, gratuit et sans inscription. On y joue dans le navigateur, seul ou à plusieurs (4 à 10 joueurs selon le jeu), avec ses propres playlists Spotify ou Deezer, ou avec des packs tout prêts (genres, décennies, thèmes).

## Les jeux

- [Tournoi de playlists](${SITE}/tournoi-de-playlists): les sons de toutes les playlists se mélangent et s'affrontent en poules, podium puis duels ; les joueurs votent jusqu'au dernier son debout.
- [C'est le son de qui ?](${SITE}/c-est-le-son-de-qui): un son passe, il faut deviner de quelle playlist de joueur il vient ; des intrus piègent les joueurs.
- [Classement à l'aveugle](${SITE}/classement-a-l-aveugle): 10 sons arrivent un par un, il faut les classer de 1 à 10 sans connaître la suite ; un thème différent chaque jour.
- [0,2 seconde](${SITE}/trouve-le-son-en-1-seconde): blind test où le son ne passe d'abord que pendant 0,2 seconde ; on tape l'artiste (1 point), le titre (1 point) ou les deux (3 points), multipliés de ×6 à ×1 selon la durée écoutée (0,2, 1, 2, 4, 8 ou 15 secondes).
- [Battle de Feat](${SITE}/battle-de-feat): de 1 à 10 joueurs ; à tour de rôle, on cite un artiste qui a fait un feat avec le précédent ; chaque réponse est vérifiée et prouvée par un vrai morceau ; celui qui sèche est éliminé.
- [Tracklist](${SITE}/trouve-les-albums): de 1 à 10 joueurs ; un artiste au choix, ses albums arrivent un par un avec une pochette floue et un extrait ; il faut trouver le nom de l'album, puis citer ses sons et ses feats ; le jeu donne le pourcentage connu.
- [Plus ou moins](${SITE}/plus-ou-moins-musique): de 1 à 10 joueurs ; dire si un artiste a plus ou moins d'auditeurs par mois que le précédent, ou si un son a été plus ou moins écouté (chiffres Spotify) ; une erreur arrête la série en solo, 3 vies à plusieurs.

## Blind tests par thème

${BLIND.map((k) => `- [${k.nav}](${SITE}/${k.slug})`).join('\n')}

## Tournois tout prêts

${PACKS.map((k) => `- [Tournoi ${k.label}](${SITE}/${k.slug}): ${k.h1}`).join('\n')}

## Aide

- [Ajouter sa playlist Spotify ou Deezer](${SITE}/comment-ajouter-sa-playlist)
- [Tous les jeux musicaux entre amis](${SITE}/${HUB.slug})
`);

console.log(`${ALL.length} pages, sitemap.xml et llms.txt générés.`);
