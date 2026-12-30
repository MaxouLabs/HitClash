/* HitVersus — client */
'use strict';

// identifiant anonyme tiré au hasard, gardé dans ce navigateur : sert seulement à compter les visiteurs uniques
const VID = (() => {
  try {
    let v = localStorage.getItem('sc-vid');
    if (!/^[a-f0-9]{16,32}$/.test(v || '')) {
      const b = new Uint8Array(12);
      crypto.getRandomValues(b);
      v = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
      localStorage.setItem('sc-vid', v);
    }
    return v;
  } catch { return null; }
})();
const socket = io({ transports: ['websocket', 'polling'], auth: VID ? { vid: VID } : {} });
const $app = document.getElementById('app');
const REEL_MS = 5000; // durée d'écoute de chaque son pendant le défilement
const PH =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='300' height='300'%3E%3Crect width='300' height='300' fill='%231a1a1a'/%3E%3Ctext x='150' y='185' font-size='120' text-anchor='middle'%3E%F0%9F%8E%B5%3C/text%3E%3C/svg%3E";

let S = null; // état reçu du serveur
const L = {
  sig: null,
  matchKey: null,
  stage: 'reel', // reel | vote | result
  reelIdx: 0,
  reelStart: 0,
  picks: new Set(),
  submitted: false,
  resultAt: 0,
  confettiFor: null,
  importing: false,
  duelAuto: false,
  resultMs: 0,
};

// ---------- Utilitaires ----------
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};
const h = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const initial = (n) => h((n || '?').trim().charAt(0).toUpperCase());
const call = (ev, data) => new Promise((r) => socket.emit(ev, data || {}, (res) => r(res || {})));
function toast(msg, type) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.className = 'toast show ' + (type || '');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (t.className = 'toast'), 3200);
}
const me = () => S && S.players.find((p) => p.id === S.you);
const isHost = () => S && S.hostId === S.you;
const playerById = (id) => S && S.players.find((p) => p.id === id);
const img = (u) => h(u || PH);

// ---------- Audio ----------
let volume = store.get('sc-vol') ?? 0.8;
const volInput = document.getElementById('volume');
volInput.value = volume;
volInput.addEventListener('input', () => {
  volume = +volInput.value;
  if (Sfx.bus) Sfx.get();
  store.set('sc-vol', volume);
  if (Player.cur) Player.cur.volume = volume;
});

// ---------- Deezer : lu directement par le navigateur (Deezer bloque les serveurs d'hébergement) ----------
const Deezer = {
  // Deezer limite à 50 requêtes / 5 s : si on dépasse, on attend un peu et on réessaie
  async jsonp(url, tries = 3) {
    const r = await this.jsonpOnce(url);
    if (r && r.error && /quota/i.test(r.error.message || r.error.type || '') && tries > 1) {
      await new Promise((ok) => setTimeout(ok, 1500));
      return this.jsonp(url, tries - 1);
    }
    return r;
  },
  jsonpOnce(url) {
    return new Promise((res, rej) => {
      const cb = 'dz' + Math.random().toString(36).slice(2);
      const sc = document.createElement('script');
      const done = () => { delete window[cb]; sc.remove(); clearTimeout(t); };
      const t = setTimeout(() => { done(); rej(new Error('Deezer ne répond pas')); }, 10000);
      window[cb] = (d) => { done(); res(d); };
      sc.onerror = () => { done(); rej(new Error('Deezer ne répond pas')); };
      sc.src = url + (url.includes('?') ? '&' : '?') + 'output=jsonp&callback=' + cb;
      document.head.appendChild(sc);
    });
  },
  async importList(type, id) {
    const head = await this.jsonp(`https://api.deezer.com/${type}/${id}`);
    if (head.error) throw new Error('Playlist Deezer introuvable (est-elle bien publique ?)');
    const tracks = [];
    let next = `https://api.deezer.com/${type}/${id}/tracks?limit=100`;
    for (let guard = 0; next && guard < 15; guard++) {
      const page = await this.jsonp(next);
      if (page.error) break;
      for (const t of page.data || []) {
        if (t.readable === false || !t.preview) continue;
        tracks.push({
          did: String(t.id),
          title: t.title_short || t.title,
          artist: (t.artist && t.artist.name) || '',
          preview: t.preview,
          cover: (t.album && (t.album.cover_big || t.album.cover_medium)) || head.cover_big || null,
          rank: t.rank || 0,
        });
      }
      next = page.next || null;
    }
    return { name: head.title || 'Playlist Deezer', tracks };
  },
  // les liens d'extraits Deezer expirent : on en redemande un frais avant de jouer
  async preview(did) {
    const j = await this.jsonp(`https://api.deezer.com/track/${did}`);
    if (!j.preview) throw new Error('pas d\u2019extrait');
    return j.preview;
  },
};


// ---------- Tournois tout prêts (sons Deezer, lus par le navigateur) ----------
const DAILY_ARTISTS = ['Michael Jackson', 'Daft Punk', 'Rihanna', 'Booba', 'Beyoncé', 'Eminem', 'Queen', 'Stromae', 'Drake', 'Aya Nakamura', 'The Weeknd', 'Johnny Hallyday', 'Taylor Swift', 'PNL', 'Bruno Mars', 'Coldplay', 'Ninho', 'Madonna', 'Kanye West', 'Jul', 'Lady Gaga', 'Orelsan', 'ABBA', 'Angèle', 'Linkin Park', 'Nekfeu', 'Dua Lipa', 'Céline Dion', 'Kendrick Lamar', 'Indochine', 'Ed Sheeran', 'Damso', 'Adele', 'Bob Marley', 'SCH', 'Billie Eilish', 'David Guetta', 'Mylène Farmer', 'Travis Scott', 'Gims', 'Prince', 'Ariana Grande', "Sexion d'Assaut", 'The Beatles', 'Justin Bieber', 'IAM', 'Whitney Houston', 'Lomepal', 'Imagine Dragons', 'Shakira', 'Tiakola', 'Elvis Presley', 'Bad Bunny', 'Calogero', 'Nirvana', 'Post Malone', 'Soprano', 'Gazo', 'Phil Collins', 'Daddy Yankee'];
// q / re : recherche des playlists officielles Deezer du même style, pour varier les sons à chaque partie
const DECADES = [
  { label: 'Années 70', id: '1470022445', q: ['70s', 'années 70'], re: /70/ },
  { label: 'Années 80', id: '867825522', q: ['80s', 'années 80'], re: /80/ },
  { label: 'Années 90', id: '878989033', q: ['90s', 'années 90'], re: /90/ },
  { label: 'Années 2000', id: '248297032', q: ['00s', '2000s'], re: /00s|2000/ },
  { label: 'Années 2010', id: '14917741483', q: ['10s', '2010s'], re: /10s|2010/ },
  { label: 'Années 2020', id: '13650084141', q: ['20s', '2020s'], re: /20s|202\d/ },
];
const PACK_COVERS = {
  'genre-0': 'cover/a7f9bae0243c512059298a68d09f45a1',
  'genre-116': 'artist/7601c5c0e2bd16cb585898316fd0dfec',
  'genre-rapus': 'artist/8d8316146026d7e6ce377e314536df62',
  'genre-132': 'artist/877872aaf75694f11d53c318700ab2b5',
  'genre-165': 'artist/8ced041da2bed70d5715f0860956169b',
  'genre-152': 'artist/71eeb9e2eeb375df35a3c0654a5a01ab',
  'genre-113': 'artist/2d527fa03e106ed82a28f161694278d3',
  'genre-106': 'artist/638e69b9caaf9f9f3f8826febea7b543',
  'genre-52': 'artist/3634186855460543a9476870a912a31a',
  'genre-197': 'artist/044a3f315b041864887a8dd8709e6926',
  'genre-169': 'artist/b8138428e7b0ce78843106b4b83d4e77',
  'genre-2': 'artist/ad15b7f03325752d60db9e4d39c079ae',
  'genre-144': 'artist/c8241e15efdefa9465c7b470643efb3b',
  'genre-rapfrold': 'artist/b9c2f09d7fd9dc2fd0030048b897cdeb',
  'genre-kpop': 'artist/89675729453893a91be35bde691050ff',
  'genre-464': 'artist/056578a9c2007f69ce198c81875eca41',
  'genre-85': 'artist/879015e713cc6ad6ffaeec154c027505',
  'genre-466': 'artist/4970da41372f40bb2d85b71d41c359e8',
  'genre-129': 'artist/4183bdf530dc33a0c3d82af440bb6f8d',
  'genre-153': 'artist/973c19d3b87d4f253c0df8f1808f3705',
  'genre-84': 'artist/97b9a6e85e0efc1e6a991a033a1e25bf',
  'genre-disney': 'playlist/920cc80711a7b819623ac29f98bf9a65',
  'genre-films': 'playlist/5a9f1675b32224454f440f2c16aa2442',
  'genre-gaming': 'cover/a40e91c5283a5bde6a567a820a6b0467',
  'genre-soiree': 'playlist/eff7ffa170b61a6df1d4e9242e7980dd',
  'genre-love': 'playlist/696a965dafbd6816c0517eafb674a8f5',
  'genre-tiktok': 'playlist/4197aaf7b6dad00450439bbb1f5771a9',
  'decade-1470022445': 'playlist/a6c90564396ad359fd080095d10f0bae',
  'decade-867825522': 'playlist/9103f288c270025230263354f24bfd0d',
  'decade-878989033': 'playlist/2a49b51da3274d054f112cf06de50ffe',
  'decade-248297032': 'playlist/3e4cdc7e18c4ac1163bc7247f151731c',
  'decade-14917741483': 'playlist/7b49d2e7feeb3c90a458707703e2f7cb',
  'decade-13650084141': 'playlist/7b3bc79a4f45a3962669c03660ccb7f3',
};

const GENRES = [
  { label: 'Le top du moment', id: 0, q: ['hits'], re: /hit/i },
  // Rap séparé en deux : beaucoup de joueurs ne veulent que du rap français
  { label: 'Rap FR', id: 116, coverArtist: 'Ninho', q: ['rap français', 'rap fr'], re: /rap/i, not: /\b(us|uk|usa|américain|americain)\b|hip.?hop us/i },
  // Rap US & UK : pas de classement Deezer dédié, on part des grands noms (tirés au hasard à chaque partie)
  { label: 'Rap US & UK', id: 'rapus', chart: false, coverArtist: 'Travis Scott', q: ['uk rap', 'hip hop hits'], re: /\buk rap\b|hip.?hop hits|rap hits|drill/i, not: /\bfr\b|français|francais|france|lo.?fi|beats|jazzy|chill|skate|instrumental/i,
    artists: ['Drake', 'Kendrick Lamar', 'Travis Scott', 'Eminem', '50 Cent', 'Kanye West', 'JAY-Z', '2Pac', 'The Notorious B.I.G.', 'Snoop Dogg', 'Dr. Dre', 'Lil Wayne', 'J. Cole', 'Future', '21 Savage', 'Post Malone', 'Lil Baby', 'Nicki Minaj', 'Cardi B', 'A$AP Rocky', 'Tyler, The Creator', 'Pop Smoke', 'Juice WRLD', 'XXXTENTACION', 'Central Cee', 'Dave', 'Stormzy', 'Skepta', 'Headie One', 'Metro Boomin', 'Playboi Carti', 'Megan Thee Stallion', 'Lil Uzi Vert', 'Nas', 'OutKast', 'Wu-Tang Clan', 'Missy Elliott', 'Warren G', 'Coolio', 'Mac Miller', 'Childish Gambino', 'Migos', 'Gunna', 'Young Thug', 'Travis Scott', 'Don Toliver', 'Jack Harlow', 'Doechii', 'Little Simz', 'Aitch'] },
  { label: 'Pop', id: 132, coverArtist: 'Dua Lipa', q: ['pop'], re: /pop/i },
  { label: 'R&B', id: 165, coverArtist: 'SZA', q: ['r&b'], re: /r&b|rnb/i },
  { label: 'Rock', id: 152, coverArtist: 'Queen', q: ['rock'], re: /rock/i },
  { label: 'Dance', id: 113, coverArtist: 'David Guetta', q: ['dance'], re: /dance/i },
  { label: 'Électro', id: 106, coverArtist: 'Daft Punk', q: ['electro', 'electronic'], re: /electr|french touch/i },
  { label: 'Chanson française', id: 52, coverArtist: 'Stromae', q: ['chanson française', 'variété française'], re: /chanson|variét|bleu blanc/i },
  { label: 'Latino', id: 197, foreignOk: true, coverArtist: 'Bad Bunny', q: ['latino', 'reggaeton'], re: /latin|reggaeton/i },
  { label: 'Soul & Funk', id: 169, coverArtist: 'Stevie Wonder', q: ['soul', 'funk'], re: /soul|funk/i },
  { label: 'Afro', id: 2, foreignOk: true, coverArtist: 'Burna Boy', q: ['afro'], re: /afro/i },
  { label: 'Reggae', id: 144, coverArtist: 'Bob Marley', q: ['reggae'], re: /reggae/i },
  { label: 'Rap FR old school', id: 'rapfrold', chart: false, coverArtist: 'IAM', q: ['rapstars années 1990', 'rapstars années 2000'], re: /rapstars\s*:\s*années (1990|2000)|old school/i,
    artists: ['IAM', 'Suprême NTM', 'MC Solaar', 'Booba', 'Rohff', 'Lunatic', 'Diam\'s', 'Oxmo Puccino', '113', 'Mafia K\'1 Fry', 'Psy 4 de la Rime', 'Sniper', 'Kery James', 'La Fouine', 'Sefyu', 'Sexion d\'Assaut', 'Assassin', 'Ärsenik', 'Fonky Family', 'Disiz', 'Akhenaton', 'Passi', 'Ministère A.M.E.R.', 'Tandem', 'Médine', 'Youssoupha', 'Soprano', 'Keny Arkana', 'Busta Flex', 'Doc Gynéco'] },
  { label: 'K-pop', id: 'kpop', foreignOk: true, chart: false, coverArtist: 'BLACKPINK', q: ['k-pop'], re: /k-pop/i, not: /chill|workout|xmas|ost|ballad/i,
    artists: ['BTS', 'BLACKPINK', 'Stray Kids', 'TWICE', 'NewJeans', 'aespa', 'EXO', 'SEVENTEEN', 'ITZY', 'IVE', 'LE SSERAFIM', '(G)I-DLE', 'Jung Kook', 'PSY', 'BIGBANG', 'Red Velvet', 'ATEEZ', 'ENHYPEN', 'TOMORROW X TOGETHER', 'NCT 127', 'Jennie', 'LISA', 'ROSÉ', 'ILLIT', 'BABYMONSTER'] },
  { label: 'Métal', id: 464, coverArtist: 'Metallica', q: ['metal'], re: /metal/i },
  { label: 'Indé', id: 85, coverArtist: 'Tame Impala', q: ['indie', 'alternative'], re: /indie|indé|alternati/i },
  { label: 'Folk', id: 466, coverArtist: 'Hozier', q: ['folk'], re: /folk/i },
  { label: 'Jazz', id: 129, coverArtist: 'Louis Armstrong', q: ['jazz'], re: /jazz/i, not: /lo.?fi|chill|noël|xmas|christmas/i },
  { label: 'Blues', id: 153, coverArtist: 'B.B. King', q: ['blues'], re: /blues/i },
  { label: 'Country', id: 84, coverArtist: 'Johnny Cash', q: ['country'], re: /country/i, not: /noël|xmas|christmas/i },
];
// Thèmes : des playlists officielles Deezer autour d'un univers (tirées au hasard à chaque partie)
const THEMES = [
  { label: 'Disney', id: 'disney', chart: false, q: ['disney'], re: /disney|version française/i, not: /noël|christmas|xmas|deutschland|español|italiano/i },
  // uniquement des playlists de musiques de films (pas de séries, pas de Noël, pas de Disney)
  { label: 'Musiques de films', id: 'films', chart: false, q: ['film hits', 'film classics', 'epic soundtracks', 'soundtrack classics', 'piano films', 'bande originale film'], re: /film|soundtrack|cinéma|movie/i, not: /xmas|noël|christmas|disney|série|series|stranger|peaky|wednesday|bridgerton|big little|gta|radar|ghibli|odyssey|euphoria|serie/i },
  // les vraies musiques de jeux vidéo : on cherche les thèmes connus un par un
  { label: 'Jeux vidéo', id: 'gaming', chart: false, q: [], re: /^$/, cover: 'Super Mario Bros theme',
    tracksQ: ['Super Mario Bros theme', 'Zelda main theme', 'Tetris theme', 'Megalovania Toby Fox', 'Minecraft Sweden C418', 'Halo theme', 'Skyrim Dragonborn', 'Still Alive Portal', 'Pokemon theme', 'Sonic green hill zone', 'Mario Kart theme', 'Zelda song of storms', 'Final Fantasy prelude', 'Final Fantasy victory fanfare', 'Kingdom Hearts Simple and Clean', 'Assassin\'s Creed Ezio\'s Family', 'Red Dead Redemption Far Away', 'GTA San Andreas theme', 'The Last of Us Santaolalla', 'Witcher 3 Geralt of Rivia', 'Halo Mjolnir', 'Doom E1M1', 'Street Fighter Guile theme', 'Pac-Man theme', 'Donkey Kong Country Aquatic Ambience', 'Crash Bandicoot theme', 'Animal Crossing theme', 'Wii Shop Channel', 'Super Smash Bros Brawl theme', 'Metal Gear Solid theme', 'Castlevania Bloody Tears', 'Hollow Knight theme', 'Undertale Hopes and Dreams', 'Celeste Resurrections', 'Cuphead Floral Fury', 'Elden Ring theme', 'Mass Effect Vigil', 'League of Legends Legends Never Die', 'Fortnite default dance', 'Among Us theme', 'Overwatch theme', 'Pokemon Center theme', 'Super Mario 64 Dire Dire Docks', 'Zelda Gerudo Valley', 'Mario underground theme', 'Tetris Korobeiniki', 'Sonic Chemical Plant Zone', 'Halo Infinite theme', 'God of War theme', 'Uncharted Nate\'s Theme', 'Persona 5 Life Will Change', 'Genshin Impact theme', 'Rayman theme', 'Dark Souls Gwyn', 'Bioshock theme',
      'Zelda Breath of the Wild theme', 'Mario Galaxy Gusty Garden', 'Pokemon battle theme', 'Kirby Green Greens', 'Metroid theme', 'Star Fox Corneria', 'Banjo Kazooie Spiral Mountain', 'Chrono Trigger Corridors of Time', 'Sonic His World', 'Halo 3 One Final Effort', 'Call of Duty Modern Warfare 2 theme', 'Battlefield theme', 'Diablo Tristram', 'World of Warcraft Seasons of War', 'Age of Empires theme', 'The Sims theme', 'Angry Birds theme', 'Plants vs Zombies Grasswalk', 'Terraria theme', 'Stardew Valley Spring', 'Journey Apotheosis', 'Ori Light of Nibel', 'Destiny The Traveler', 'Spider-Man PS4 theme', 'Batman Arkham Knight theme', 'Mortal Kombat theme', 'Wii Sports theme', 'Mii Channel theme', 'Zelda Lost Woods', 'Pokemon Lavender Town', 'Super Mario World overworld', 'Splatoon Splattack', 'Hades No Escape', 'Doom Eternal BFG Division', 'Minecraft Wet Hands', 'Tomb Raider theme', 'Silent Hill Theme of Laura', 'Resident Evil save room', 'Need for Speed Most Wanted theme'],
    // bandes originales officielles : quelques morceaux de chacune
    albumsQ: ['Undertale soundtrack Toby Fox', 'Minecraft Volume Alpha', 'Minecraft Volume Beta', 'Celeste original soundtrack', 'Hollow Knight original soundtrack', 'Hades original soundtrack', 'Skyrim original game soundtrack', 'The Legend of Zelda Breath of the Wild original soundtrack', 'Final Fantasy VII original soundtrack', 'Red Dead Redemption 2 original soundtrack', 'Witcher 3 Wild Hunt soundtrack', 'Cuphead original soundtrack', 'Stardew Valley original soundtrack', 'Super Mario Odyssey original soundtrack', 'Ori and the Blind Forest original soundtrack', 'Journey original soundtrack', 'Doom original game soundtrack Mick Gordon', 'Persona 5 original soundtrack', 'NieR Automata original soundtrack', 'Animal Crossing New Horizons soundtrack', 'Kingdom Hearts original soundtrack', 'Assassin\'s Creed II original game soundtrack', 'The Last of Us original score', 'God of War original soundtrack', 'Mass Effect original soundtrack', 'Terraria soundtrack', 'Sonic Mania soundtrack', 'Super Mario Galaxy original soundtrack', 'Bioshock original soundtrack', 'Fallout 4 original soundtrack', 'Ghost of Tsushima soundtrack', 'Elden Ring original soundtrack', 'Dark Souls III original soundtrack', 'Halo 3 original soundtrack', 'Pokemon Sword Shield soundtrack', 'Spider-Man original video game soundtrack'],
    // compilations de musiques de jeux (Nintendo : Mario, Zelda, DK, Pokémon…)
    playlists: ['2221238426'] },
  { label: 'Soirée', id: 'soiree', chart: false, q: ['soirée', 'party hits'], re: /soirée au top|party hits|dance party|carré vip|soirée/i, not: /chicha|lounge|piano bar/i },
  { label: 'Love songs', id: 'love', chart: false, q: ['love songs', 'ballads'], re: /love classics|love ballads|love songs|ballads|all you need is love/i, not: /piano|xmas|noël/i },
  { label: 'Hits TikTok', id: 'tiktok', chart: false, q: ['tiktok', 'viral'], re: /tiktok|viral|t'as capté|trends/i, not: /instrumental|booktok/i },
];
const ALL_GENRES = [...GENRES, ...THEMES];
function dailyArtist() {
  const day = Math.floor((Date.now() + 3600e3) / 864e5); // jour à Paris
  return DAILY_ARTISTS[day % DAILY_ARTISTS.length];
}
// Les recherches Deezer renvoient aussi des playlists d'autres pays (Japon, Corée, Allemagne…) :
// on écarte ces playlists et les sons écrits dans un autre alphabet, sauf pour les styles où c'est voulu (K-pop…).
const NON_LATIN = /[\u0400-\u04FF\u0590-\u06FF\u0900-\u097F\u0E00-\u0E7F\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]/;
const FOREIGN_PL = /deutsch|deutschland|español|espanol|en español|italian|italiano|portugu|brasil|brazil|japan|japon|japanese|korea|corée|coréen|türk|turk|polsk|polska|nederland|svensk|norsk|dansk|suomi|thai|indonesia|bahasa|hindi|bollywood|desi|arab|mandarin|c-?pop|j-?pop|chinese|chinois|vietnam|pinoy|filipino|malaysia|россия|русск/i;
// éditeurs Deezer d'autres pays (ex. « Editora Deezer Brasil », « Deezer Japan »)
const FOREIGN_EDITOR = /brasil|brazil|japan|korea|asia|deutschland|germany|españa|spain|latam|méxico|mexico|italia|türkiye|turkey|indonesia|thailand|india|philippines|polska|arab|mena|africa/i;
const latinOk = (t) => !NON_LATIN.test(t.title || '') && !NON_LATIN.test(t.artist || '');
const keepTracks = (list, def) => (def && def.foreignOk ? list : list.filter(latinOk));

const mapDz = (t, fallbackCover) => ({
  did: String(t.id),
  title: t.title_short || t.title,
  artist: (t.artist && t.artist.name) || '',
  preview: t.preview,
  cover: (t.album && (t.album.cover_big || t.album.cover_medium)) || fallbackCover || null,
  rank: t.rank || 0, // popularité sur Deezer (« Plus ou moins »)
});
const Presets = {
  // pochettes des packs livrées avec le site : affichage instantané, sans interroger Deezer à chaque visite
  covers: Object.fromEntries(Object.entries(PACK_COVERS).map(([k, v]) => [k, 'https://cdn-images.dzcdn.net/images/' + v + '/500x500-000000-80-0-0.jpg'])),
  async daily() {
    const name = dailyArtist();
    const r = await Deezer.jsonp('https://api.deezer.com/search/artist?q=' + encodeURIComponent(name) + '&limit=1');
    const a = r.data && r.data[0];
    if (!a) throw new Error('Artiste introuvable');
    return a;
  },
  async load(kind, id) {
    if (kind === 'random') return this.random();
    if (kind === 'daily') {
      const a = await this.daily();
      const top = await Deezer.jsonp(`https://api.deezer.com/artist/${a.id}/top?limit=100`);
      return { id: String(a.id), name: 'Bracket du jour : ' + a.name, cover: a.picture_xl, tracks: (top.data || []).filter((t) => t.preview).map((t) => mapDz(t)) };
    }
    if (kind === 'decade') {
      const d = DECADES.find((x) => x.id === id);
      const base = (await Deezer.importList('playlist', id)).tracks;
      return { id, name: d.label, cover: this.covers['decade-' + id], tracks: await this.vary(base, d, id) };
    }
    const g = ALL_GENRES.find((x) => String(x.id) === String(id));
    let base = [];
    if (g.tracksQ) {
      // Deezer limite à ~50 requêtes / 5 s : on envoie par petits paquets pour ne rien perdre
      const inBatches = async (items, fn, size = 9) => {
        const out = [];
        for (let i = 0; i < items.length; i += size) {
          if (i) await new Promise((r) => setTimeout(r, 1050));
          out.push(...(await Promise.all(items.slice(i, i + size).map(fn))));
        }
        return out;
      };
      const junk = /remix|slowed|sped|hardtekk|lo.?fi|reverb|nightcore|8.?bit cover|ringtone|karaoke/i;
      const mixd = (a) => [...a].sort(() => Math.random() - 0.5);
      // 1) un son par thème connu (une seule version), 2) quelques morceaux de vraies bandes originales,
      // 3) des compilations de musiques de jeux. Tout est tiré au hasard à chaque partie.
      const themes = await inBatches(mixd(g.tracksQ).slice(0, 40), async (q) => {
        try {
          const r = await Deezer.jsonp('https://api.deezer.com/search/track?q=' + encodeURIComponent(q) + '&limit=5');
          return (r.data || []).filter((t) => t.preview && !junk.test(t.title + ' ' + t.album.title)).slice(0, 1).map((t) => mapDz(t));
        } catch { return []; }
      }, 10);
      const albums = await inBatches(mixd(g.albumsQ || []).slice(0, 15), async (q) => {
        try {
          const r = await Deezer.jsonp('https://api.deezer.com/search/album?q=' + encodeURIComponent(q) + '&limit=3');
          const al = (r.data || []).find((a) => a.nb_tracks >= 8 && /soundtrack|ost|original|volume|score|music/i.test(a.title));
          if (!al) return [];
          const tr = await Deezer.jsonp(`https://api.deezer.com/album/${al.id}/tracks?limit=100`);
          return mixd((tr.data || []).filter((t) => t.preview && !junk.test(t.title))).slice(0, 3).map((t) => mapDz(t, al.cover_big));
        } catch { return []; }
      }, 5);
      const comps = Promise.all((g.playlists || []).map((id) => Deezer.importList('playlist', id).then((l) => mixd(l.tracks.filter((t) => !junk.test(t.title))).slice(0, 25)).catch(() => [])));
      const [a, b, c] = [themes, albums, await comps];
      base = keepTracks([...a.flat(), ...b.flat(), ...c.flat()], g);
    } else if (g.artists) {
      // une quinzaine d'artistes tirés au hasard, leurs titres les plus connus
      const names = [...new Set(g.artists)].sort(() => Math.random() - 0.5).slice(0, 16);
      const lists = await Promise.all(names.map(async (n) => {
        try {
          const a = await Deezer.jsonp('https://api.deezer.com/search/artist?q=' + encodeURIComponent(n) + '&limit=1');
          if (!a.data || !a.data[0]) return [];
          const top = await Deezer.jsonp(`https://api.deezer.com/artist/${a.data[0].id}/top?limit=10`);
          return (top.data || []).filter((t) => t.preview).map((t) => mapDz(t));
        } catch { return []; }
      }));
      base = lists.flat();
    } else if (g.chart !== false) {
      const c = await Deezer.jsonp(`https://api.deezer.com/chart/${id}/tracks?limit=100`);
      base = (c.data || []).filter((t) => t.preview).map((t) => mapDz(t));
    }
    return { id: String(id), name: g.label, cover: this.covers['genre-' + id], tracks: await this.vary(base, g, 'p' + id) };
  },
  // Pour qu'un même style ne donne pas toujours les mêmes sons : on ajoute 3 playlists officielles
  // Deezer du même style, tirées au hasard, et on pioche une partie de chaque liste
  editorialCache: {},
  async vary(base, def, skipId) {
    const mix = (a) => { const r = [...a]; for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; };
    let found = this.editorialCache[def.label];
    if (!found) {
      found = new Map();
      for (const q of def.q) {
        try {
          const r = await Deezer.jsonp('https://api.deezer.com/search/playlist?q=' + encodeURIComponent(q) + '&limit=50');
          for (const pl of r.data || []) {
            const byDeezer = /deezer/i.test((pl.user && pl.user.name) || '');
            const foreign = !def.foreignOk && (FOREIGN_PL.test(pl.title) || NON_LATIN.test(pl.title) || FOREIGN_EDITOR.test((pl.user && pl.user.name) || ''));
            if (byDeezer && !foreign && pl.nb_tracks >= 30 && def.re.test(pl.title) && !(def.not && def.not.test(pl.title)) && String(pl.id) !== String(skipId)) found.set(String(pl.id), pl.title);
          }
        } catch {}
      }
      this.editorialCache[def.label] = found;
    }
    // sans classement de base (ex. rap US), on pioche dans plus de playlists
    const picks = mix([...found.keys()]).slice(0, base.length ? 3 : 5);
    const extra = await Promise.all(picks.map((pid) => Deezer.importList('playlist', pid).then((l) => keepTracks(l.tracks, def)).catch(() => [])));
    base = keepTracks(base, def);
    const seen = new Set();
    const out = [];
    for (const list of [base, ...extra]) {
      for (const t of mix(list).slice(0, base.length ? 45 : 70)) {
        const k = (t.title + '|' + t.artist).toLowerCase();
        if (seen.has(k)) continue;
        seen.add(k);
        out.push(t);
      }
    }
    // si la recherche n'a rien donné, on garde au moins toute la liste de base
    return out.length >= 64 || !base.length ? mix(out) : mix(base);
  },
  // Mélange aléatoire : des sons piochés au hasard dans plein de sources différentes, jamais les mêmes
  async random() {
    const mix = (a) => { const r = [...a]; for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; };
    const sources = mix([
      ...DECADES.map((d) => ({ kind: 'playlist', id: d.id })),
      ...GENRES.filter((g) => g.chart !== false).map((g) => ({ kind: 'chart', id: g.id })),
      ...mix(DAILY_ARTISTS).slice(0, 6).map((name) => ({ kind: 'artist', name })),
    ]).slice(0, 10);
    const lists = await Promise.all(sources.map(async (src) => {
      try {
        if (src.kind === 'playlist') return (await Deezer.importList('playlist', src.id)).tracks;
        if (src.kind === 'chart') {
          const c = await Deezer.jsonp(`https://api.deezer.com/chart/${src.id}/tracks?limit=100`);
          return (c.data || []).filter((t) => t.preview).map((t) => mapDz(t));
        }
        const a = await Deezer.jsonp('https://api.deezer.com/search/artist?q=' + encodeURIComponent(src.name) + '&limit=1');
        if (!a.data || !a.data[0]) return [];
        const top = await Deezer.jsonp(`https://api.deezer.com/artist/${a.data[0].id}/top?limit=50`);
        return (top.data || []).filter((t) => t.preview).map((t) => mapDz(t));
      } catch { return []; }
    })).then((ls) => ls.map((l) => l.filter(latinOk)));
    const seen = new Set();
    const tracks = [];
    // on prend un peu de chaque source, puis on mélange tout
    for (const list of lists) {
      for (const t of mix(list).slice(0, 36)) {
        const k = (t.title + '|' + t.artist).toLowerCase();
        if (seen.has(k)) continue;
        seen.add(k);
        tracks.push(t);
      }
    }
    const all = mix(tracks).slice(0, 320);
    return { id: String(Date.now()), name: 'Playlist aléatoire', cover: all[0] && all[0].cover, tracks: all };
  },
  // Tous les sons d'un artiste : ses titres les plus écoutés, puis ceux de ses albums
  async artistTracks(id) {
    const norm = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s*[\(\[].*?[\)\]]\s*/g, ' ').replace(/\s+-\s+.*$/, '').replace(/[^a-z0-9]+/g, ' ').trim();
    const skip = /karaok|instrumental|commentary|interview/i;
    const [top, albums] = await Promise.all([
      Deezer.jsonp(`https://api.deezer.com/artist/${id}/top?limit=100`),
      Deezer.jsonp(`https://api.deezer.com/artist/${id}/albums?limit=60`),
    ]);
    const seen = new Set();
    const out = [];
    const push = (t, cover) => {
      if (!t.preview || skip.test(t.title)) return;
      const k = norm(t.title_short || t.title);
      if (!k || seen.has(k)) return; // évite les doublons (live, remaster, version radio…)
      seen.add(k);
      out.push(mapDz(t, cover));
    };
    for (const t of top.data || []) push(t);
    // albums les plus récents d'abord, singles en dernier
    const list = (albums.data || []).sort((a, b) => (a.record_type === 'single') - (b.record_type === 'single')).slice(0, 30);
    for (let i = 0; i < list.length && out.length < 300; i += 6) {
      const batch = await Promise.all(list.slice(i, i + 6).map((al) =>
        Deezer.jsonp(`https://api.deezer.com/album/${al.id}/tracks?limit=100`).then((r) => ({ al, tracks: r.data || [] })).catch(() => ({ al, tracks: [] }))));
      for (const { al, tracks } of batch) for (const t of tracks) push(t, al.cover_big || al.cover_medium);
    }
    return out.slice(0, 300);
  },
  // pochettes des cartes : celles des packs sont déjà connues ; seules celles qui changent chaque jour
  // (le bracket du jour et le top du moment) sont demandées à Deezer, une seule fois par jour et par appareil
  fillCovers() {
    const set = (key, url) => {
      if (!url) return;
      this.covers[key] = url;
      document.querySelectorAll(`[data-cover-key="${key}"]`).forEach((im) => { if (im.src !== url) im.src = url; im.classList.add('on'); });
    };
    const showName = (n) => { const el = document.getElementById('dailyName'); if (el && n) el.textContent = n; };
    for (const [k, url] of Object.entries(this.covers)) set(k, url);
    const today = new Date().toISOString().slice(0, 10);
    const c = store.get('sc-covers-day');
    if (c && c.day === today) { set('daily', c.daily); set('genre-0', c.top); showName(c.name); return; }
    if (this.fetching) return;
    this.fetching = true;
    (async () => {
      const out = { day: today };
      try { const a = await this.daily(); out.daily = a.picture_xl; out.name = a.name; set('daily', out.daily); showName(a.name); } catch {}
      try {
        const top = await Deezer.jsonp('https://api.deezer.com/chart/0/tracks?limit=1');
        const t = top.data && top.data[0];
        if (t && t.album) { out.top = t.album.cover_big; set('genre-0', out.top); }
      } catch {}
      if (out.daily) store.set('sc-covers-day', out);
      this.fetching = false;
    })();
  },
};

const Player = {
  cache: new Map(),
  cur: null,
  curKey: null,
  timer: null,
  onEnd: null,
  url: (k) => '/api/audio/' + encodeURIComponent(k),
  get(k) {
    let a = this.cache.get(k);
    if (!a) {
      a = new Audio();
      a.preload = 'auto';
      this.ensureSrc(k, a);
      a.addEventListener('error', () => {
        if (this.curKey === k && this.onEnd) {
          const cb = this.onEnd;
          this.stop();
          setTimeout(cb, 600);
        }
      });
      this.cache.set(k, a);
      if (this.cache.size > 48) {
        const old = this.cache.keys().next().value;
        if (old !== this.curKey) {
          this.cache.get(old).src = '';
          this.cache.delete(old);
        }
      }
    }
    return a;
  },
  ensureSrc(k, a) {
    if (!k.startsWith('dz-')) {
      if (!a.src) a.src = this.url(k);
      return Promise.resolve();
    }
    if (a.dataset.at && Date.now() - +a.dataset.at < 8 * 60 * 1000) return Promise.resolve();
    if (a._pending) return a._pending;
    a._pending = Deezer.preview(k.slice(3))
      .then((u) => { a.src = u; })
      .catch(() => { a.src = this.url(k); })
      .finally(() => { a.dataset.at = Date.now(); a._pending = null; });
    return a._pending;
  },
  preload(keys) { keys.forEach((k) => this.get(k)); },
  // Téléphones : les navigateurs mobiles (iPhone surtout) n'acceptent de jouer un son qu'après un toucher.
  // On « déverrouille » un seul lecteur au premier toucher, puis on joue tous les sons avec lui.
  main: null,
  mainUnlocked: false,
  touch: !matchMedia('(hover: hover)').matches,
  getMain() {
    if (!this.main) {
      this.main = new Audio();
      this.main.preload = 'auto';
      this.main.setAttribute('playsinline', '');
      this.main.addEventListener('error', () => {
        if (this.cur === this.main && this.onEnd) { const cb = this.onEnd; this.stop(); setTimeout(cb, 600); }
      });
    }
    return this.main;
  },
  unlockMain() {
    if (this.mainUnlocked) return;
    const m = this.getMain();
    if (m.src && !m.paused) { this.mainUnlocked = true; return; }
    const prevSrc = m.src;
    m.muted = true;
    if (!prevSrc) m.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=';
    const p = m.play();
    const done = () => { m.muted = false; if (!prevSrc && this.cur !== m) m.pause(); };
    if (p && p.then) p.then(() => { this.mainUnlocked = true; done(); }).catch(done); else done();
  },
  play(k, ms, onEnd, start) {
    // même son déjà en cours (ex. le maître du jeu a déjà lancé le suivant en touchant l'écran) : on ne le relance pas
    if (this.curKey === k && this.cur && !this.cur.paused) {
      clearTimeout(this.timer);
      this.onEnd = onEnd || null;
      if (ms) this.timer = setTimeout(() => { const cb = this.onEnd; this.stop(); cb && cb(); }, ms);
      return;
    }
    this.stop();
    const src = this.get(k);
    const a = this.touch ? this.getMain() : src;
    this.cur = a;
    this.curKey = k;
    this.onEnd = onEnd || null;
    a.volume = volume;
    const from = start == null ? extractStart() : start;
    this.ensureSrc(k, src).then(() => {
      if (this.curKey !== k) return;
      if (a !== src && a.src !== src.src) a.src = src.src;
      // on se place sur le passage de la manche (un extrait fait ~30 s)
      const seek = () => {
        try {
          let t = from;
          if (isFinite(a.duration) && a.duration > 0 && t + 6 > a.duration) t = Math.max(0, a.duration - 6);
          a.currentTime = t;
        } catch {}
      };
      if (a.readyState >= 1) seek(); else { try { a.currentTime = 0; } catch {} a.addEventListener('loadedmetadata', seek, { once: true }); }
      const p = a.play();
      if (p && p.catch) p.catch((e) => { if (e.name === 'NotAllowedError') showUnlock(); });
    });
    if (ms) this.timer = setTimeout(() => { const cb = this.onEnd; this.stop(); cb && cb(); }, ms);
    markPlaying(k);
  },
  stop() {
    clearTimeout(this.timer);
    if (this.cur) this.cur.pause();
    this.cur = null;
    this.curKey = null;
    this.onEnd = null;
    markPlaying(null);
  },
};
// Seul dans la salle (solo, ou tournoi tout prêt lancé tout seul) : pas de pastilles ni de jokers
const alone = () => S.solo || S.players.filter((p) => p.connected).length <= 1;
// Podium et repêchage : sons cachés jusqu'au survol, pour garder la surprise
const masked = (m) => (m.podium || m.special === 'repechage') && m.status === 'voting';

// Chaque manche fait entendre un autre passage du son : on ne réentend jamais les mêmes 5 secondes
function extractStart() {
  if (!S || S.phase !== 'playing' || !S.plan || S.roundIndex == null) return 0;
  const step = S.plan[S.roundIndex];
  if (!step) return 0;
  if (step.stage === 'duel') return 19; // souvent le refrain
  if (step.podium) return 13;
  const g = S.plan.slice(0, S.roundIndex).filter((x) => x.stage === 'group' && !x.podium).length;
  return [0, 9, 18, 5][g % 4];
}
function markPlaying(k) {
  document.querySelectorAll('[data-key]').forEach((el) => el.classList.toggle('playing', !!k && el.dataset.key === k));
}
function showUnlock() {
  const u = document.getElementById('unlock');
  u.classList.remove('hidden');
  u.querySelector('button').onclick = () => {
    u.classList.add('hidden');
    if (S && S.mode === 'seconde') { Sfx.get(); return Snip.again(); }
    if (L.stage === 'reel' && S && S.match) Player.play(S.match.songs[L.reelIdx].key, 5000);
  };
}

// ---------- Fond : la pochette en cours teinte tout l'écran ----------
const Backdrop = {
  layers: [...document.querySelectorAll('.bd-layer')],
  i: 0,
  z: 1,
  cur: undefined,
  set(url) {
    if (url === this.cur) return;
    this.cur = url;
    const show = () => {
      if (this.cur !== url) return; // une autre image a été demandée entre-temps
      const next = this.layers[1 - this.i];
      const prev = this.layers[this.i];
      if (this.z > 500) { this.z = 1; prev.style.zIndex = 1; }
      next.style.zIndex = ++this.z;
      next.classList.remove('on');
      if (!url || url === 'dark') {
        next.style.backgroundImage = '';
        next.className = 'bd-layer ' + (url === 'dark' ? 'dark' : 'idle');
      } else {
        next.className = 'bd-layer';
        next.style.backgroundImage = `url("${String(url).replace(/"/g, '%22')}")`;
      }
      void next.offsetWidth;
      next.classList.add('on');
      this.i = 1 - this.i;
      // l'ancien fond reste visible dessous jusqu'à ce que le nouveau soit entièrement affiché
      clearTimeout(this.t);
      this.t = setTimeout(() => { if (this.layers[1 - this.i] === prev) prev.classList.remove('on'); }, 1200);
      setAccent(url);
    };
    if (!url || url === 'dark') return show();
    const pre = new Image();
    let done = false;
    const go = () => { if (!done) { done = true; show(); } };
    pre.onload = pre.onerror = go;
    setTimeout(go, 700);
    pre.src = url;
  },
};
// Couleur dominante de la pochette (sert à la lueur de la ligne de temps)
const accentCache = new Map();
function setAccent(url) {
  const root = document.documentElement.style;
  if (!url || url === 'dark') return root.setProperty('--accent', '#b9a6ff');
  if (accentCache.has(url)) return root.setProperty('--accent', accentCache.get(url));
  const i = new Image();
  i.crossOrigin = 'anonymous';
  i.onload = () => {
    try {
      const c = document.createElement('canvas');
      c.width = c.height = 8;
      const x = c.getContext('2d');
      x.drawImage(i, 0, 0, 8, 8);
      const d = x.getImageData(0, 0, 8, 8).data;
      let r = 0, g = 0, b = 0;
      for (let k = 0; k < d.length; k += 4) { r += d[k]; g += d[k + 1]; b += d[k + 2]; }
      const n = d.length / 4;
      const col = `rgb(${Math.min(255, (r / n) * 1.4) | 0},${Math.min(255, (g / n) * 1.4) | 0},${Math.min(255, (b / n) * 1.4) | 0})`;
      accentCache.set(url, col);
      if (Backdrop.cur === url) root.setProperty('--accent', col);
    } catch {}
  };
  i.src = /^https?:/.test(url) ? '/api/img?u=' + encodeURIComponent(url) : url;
}
const Timeline = {
  el: document.getElementById('timeline'),
  run(ms) {
    this.el.style.transition = 'none';
    this.el.style.width = '0%';
    if (!ms) return;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      this.el.style.transition = `width ${ms}ms linear`;
      this.el.style.width = '100%';
    }));
  },
  stop() { this.run(0); },
};

// ---------- Connexion / session ----------
const urlRoom = new URLSearchParams(location.search).get('r');
// Lien direct vers un jeu depuis les pages de présentation : /?jeu=qui
const urlGame = new URLSearchParams(location.search).get('jeu');
const urlArtist = new URLSearchParams(location.search).get('artiste'); // /?jeu=fan&artiste=Ninho
const urlPack = new URLSearchParams(location.search).get('pack');
if (['tournoi', 'qui', 'aveugle', 'seconde', 'feat', 'fan', 'plus'].includes(urlGame)) {
  L.homeMode = urlGame;
  history.replaceState(null, '', '/');
}
// Lien direct vers un pack depuis les pages « Tournoi Rap FR », etc. : /?pack=rap-fr
const packSlug = (label) => label.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/&/g, ' et ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
if (urlPack) {
  const found = DECADES.map((d) => ({ kind: 'decade', id: d.id, label: d.label }))
    .concat(ALL_GENRES.map((g) => ({ kind: 'genre', id: g.id, label: g.label })))
    .find((x) => packSlug(x.label) === urlPack);
  if (found) { L.homePack = found; if (!['aveugle', 'seconde', 'plus'].includes(urlGame)) L.homeMode = 'tournoi'; }
  history.replaceState(null, '', '/');
}

socket.on('connect', async () => {
  const sess = store.get('sc-session');
  if (sess && (!urlRoom || urlRoom.toUpperCase() === sess.code)) {
    const r = await call('resume', sess);
    if (r.ok) return;
    store.del('sc-session');
  }
  if (!S) render();
});
socket.on('disconnect', () => toast('Connexion perdue, reconnexion en cours', 'error'));
// Pochettes préchargées dès que le serveur les annonce : elles s'affichent instantanément ensuite
const ImgCache = {
  seen: new Set(),
  keep: [],
  scan(o, depth = 0) {
    if (!o || depth > 5) return;
    if (Array.isArray(o)) { for (const x of o) this.scan(x, depth + 1); return; }
    if (typeof o !== 'object') return;
    for (const [k, v] of Object.entries(o)) {
      if (k === 'cover' && typeof v === 'string' && v && !this.seen.has(v)) {
        this.seen.add(v);
        const im = new Image();
        im.decoding = 'async';
        im.src = v;
        this.keep.push(im);
        if (this.keep.length > 400) this.keep.splice(0, 100);
      } else if (v && typeof v === 'object') this.scan(v, depth + 1);
    }
  },
};

socket.on('state', (st) => {
  const prevPhase = S && S.phase;
  S = st;
  ImgCache.scan(st);
  if (st.notice) toast(st.notice.text, st.notice.type);
  if (prevPhase !== st.phase) {
    L.sig = null;
    Fx.countdown(null);
    document.getElementById('bdSheet')?.remove();
    L.enter = true;
    if (!st.notice) document.getElementById('toast').className = 'toast';
    if (st.phase !== 'playing') { Player.stop(); Timeline.stop(); }
  }
  if (location.search.includes('r=') && st.code) history.replaceState(null, '', '/?r=' + st.code);
  render();
  if (L.enter) { L.enter = false; Fx.enter($app.firstElementChild); }
});

function render() {
  document.getElementById('siteFoot')?.classList.toggle('hidden', !!S);
  if (!S) return renderHome();
  if (S.phase === 'lobby') return renderLobby();
  if (S.phase === 'preparing') return renderPrep();
  if (S.mode === 'qui') return S.phase === 'end' ? renderWhoEnd() : renderWho();
  if (S.mode === 'aveugle') return S.phase === 'end' ? renderBlindEnd() : renderBlind();
  if (S.mode === 'feat') return S.phase === 'end' ? renderFeatEnd() : renderFeat();
  if (S.mode === 'fan') return S.phase === 'end' ? renderFanEnd() : renderFan();
  if (S.mode === 'plus') return S.phase === 'end' ? renderPlusEnd() : renderPlus();
  if (S.mode === 'seconde') return S.phase === 'end' ? renderSecondEnd() : renderSecond();
  if (S.phase === 'playing') return renderGame();
  if (S.phase === 'end') return renderEnd();
}

document.getElementById('logo').addEventListener('click', (e) => {
  if (!S) return;
  e.preventDefault();
  if (confirm('Quitter le salon ?')) leave();
});
// ce que le navigateur du maître du jeu doit préparer avant de lancer (intrus, artistes de départ)
async function startData() {
  if (S.mode === 'qui') { toast('Préparation des intrus…'); return { decoys: await loadDecoys() }; }
  if (S.mode === 'feat') { toast('On choisit les artistes…'); return { starters: await Feat.starters((S.featSet || {}).style).catch(() => []) }; }
  if (S.mode === 'fan' && (S.fanSet || {}).artist) {
    const st = Fan.state;
    if (!st || !st.done) toast('On ouvre sa discographie…');
    return { albums: await Disco.albums(S.fanSet.artist, S.fanSet.albums).catch(() => []) };
  }
  return {};
}
async function leave() {
  await call('leave');
  store.del('sc-session');
  S = null;
  Player.stop();
  history.replaceState(null, '', '/');
  render();
}

// ---------- Accueil ----------
// Rejouer : même salon, mêmes joueurs, même pack ou mêmes playlists, on relance directement
async function replay(btn) {
  if (btn) btn.disabled = true;
  Player.stop();
  const l = await call('lobby');
  if (l && l.error) { toast(l.error, 'error'); if (btn) btn.disabled = false; return; }
  const data = await startData();
  unlockAudio();
  const r = await call('start', data);
  if (r && r.error) toast(r.error, 'error');
}

// Charge un pack tout prêt (bracket du jour, décennie, genre, thème…).
// Dans un salon : il remplace le pack actuel. Depuis l'accueil : on crée d'abord le salon.
async function loadPack(kind, id, create) {
  if (L.presetLoading) return;
  L.presetLoading = true;
  toast('Chargement du pack…');
  try {
    const data = await Presets.load(kind, id);
    if (data.tracks.length < 16) throw new Error('Pas assez de sons pour ce thème');
    if (create) {
      const c = await call('create', create);
      if (c.error) throw new Error(c.error);
      store.set('sc-session', { code: c.code, pid: c.pid, secret: c.secret });
    }
    const r = await call('addTracks', { source: 'deezer', type: 'playlist', id: String(data.id).slice(0, 40), name: data.name, cover: data.cover, tracks: data.tracks, preset: true });
    if (r.error) throw new Error(r.error);
    closePackPicker();
  } catch (e) {
    toast(e.message || 'Impossible de charger ce pack', 'error');
  }
  L.presetLoading = false;
}

// Liste des packs (réutilisée à l'accueil et dans le salon)
function packCards() {
  const card = (kind, id, label, key) => `<button class="pcard" data-pack-kind="${kind}" data-pack-id="${id}"><span class="pimg"><img data-cover-key="${key}" alt="" /></span><span class="plabel">${h(label)}</span></button>`;
  return `
    <div class="pack-quick">
      <button class="pill" data-pack-kind="daily" data-pack-id="daily">Bracket du jour</button>
      <button class="pill ghost" data-pack-kind="random" data-pack-id="random">Playlist aléatoire</button>
    </div>
    <h2 class="h2 presets-title">Par décennie</h2>
    <div class="pcards">${DECADES.map((d) => card('decade', d.id, d.label, 'decade-' + d.id)).join('')}</div>
    <h2 class="h2 presets-title">Par genre</h2>
    <div class="pcards">${GENRES.map((g) => card('genre', g.id, g.label, 'genre-' + g.id)).join('')}</div>
    <h2 class="h2 presets-title">Par thème</h2>
    <div class="pcards">${THEMES.map((g) => card('genre', g.id, g.label, 'genre-' + g.id)).join('')}</div>`;
}
function openPackPicker() {
  closePackPicker();
  const el = document.createElement('div');
  el.className = 'pack-picker';
  el.id = 'packPicker';
  el.innerHTML = `<div class="pack-sheet" role="dialog" aria-label="Choisir un pack">
    <div class="pack-head"><h2 class="h2">Choisir un pack</h2><button class="pill ghost" id="packClose">Fermer</button></div>
    ${packCards()}
  </div>`;
  document.body.appendChild(el);
  el.addEventListener('click', (e) => { if (e.target === el) closePackPicker(); });
  document.getElementById('packClose').onclick = closePackPicker;
  el.querySelectorAll('[data-pack-kind]').forEach((b) => (b.onclick = () => loadPack(b.dataset.packKind, b.dataset.packId)));
  Presets.fillCovers();
}
function closePackPicker() {
  const el = document.getElementById('packPicker');
  if (el) el.remove();
}

// Thème du jour du classement à l'aveugle (change chaque jour, différent du bracket du jour)
function dailyTheme(mode = 'aveugle') {
  const all = [...DECADES.map((d) => ({ kind: 'decade', id: d.id, label: d.label })), ...ALL_GENRES.map((g) => ({ kind: 'genre', id: g.id, label: g.label }))];
  const day = Math.floor((Date.now() + 3600e3) / 864e5);
  // « 1 seconde » a son propre thème du jour, différent du classement à l'aveugle
  return all[(day * 7 + (mode === 'seconde' ? 11 : mode === 'plus' ? 19 : 3)) % all.length];
}
// jeux qui se lancent directement sur un pack (thème du jour, genres…)
const PACK_MODES = ['aveugle', 'seconde', 'plus'];
const HOME_TEXT = {
  tournoi: { t: ['Vos playlists.', 'Un seul son.'], l: "Tout se mélange à l'aveugle. Votez jusqu'au dernier son debout." },
  qui: { t: ["C'est le son", 'de qui ?'], l: 'Chacun met sa playlist. Un son passe : devine à qui il appartient.' },
  aveugle: { t: ['Classe-les', "à l'aveugle."], l: '10 sons arrivent un par un. Place chacun de 1 à 10 sans savoir ce qui vient après.' },
  seconde: { t: ['0,2 seconde.', 'Trouve le son.'], l: "Un son passe, à peine le temps de cligner des yeux. Trouve l'artiste, le titre, ou les deux." },
  feat: { t: ['Battle', 'de Feat.'], l: "Un artiste. Trouve quelqu'un qui a fait un feat avec lui, et passe la balle. Celui qui sèche est éliminé." },
  fan: { t: ['Vrai fan ?', 'Prouve-le.'], l: "Un artiste. Retrouve ses albums à la pochette floue, puis les sons et les feats qu'il y a dedans." },
  plus: { t: ['Plus', 'ou moins ?'], l: "Le deuxième artiste a plus ou moins de fans que le premier ? Et ce son, plus ou moins populaire ? Une erreur et c'est fini." },
};

function renderHome() {
  Backdrop.set(null);
  const name = store.get('sc-name') || '';
  const mode = L.homeMode || store.get('sc-mode') || 'tournoi';
  L.homeMode = HOME_TEXT[mode] ? mode : 'tournoi';
  const T = HOME_TEXT[L.homeMode];
  const theme = dailyTheme(L.homeMode);
  const packHome = PACK_MODES.includes(L.homeMode);
  $app.innerHTML = `
  <nav class="modes" aria-label="Choisir un jeu">
    ${Object.entries(MODES).map(([k, m]) => `<button class="${k === L.homeMode ? 'on' : ''}" data-mode="${k}" type="button">${h(m.label)}</button>`).join('')}
  </nav>
  <section class="home">
    <div>
      <h1 class="mega home-title"><span>${h(T.t[0])}</span><span>${h(T.t[1])}</span></h1>
      <p class="lede home-lede">${h(T.l)}</p>
    </div>
    <form class="home-form" id="homeForm" autocomplete="off">
      <input class="field" id="name" maxlength="16" placeholder="Ton pseudo" value="${h(name)}" aria-label="Ton pseudo" />
      <div class="row">
        <button class="pill huge" id="create" type="submit">Créer un salon</button>
        ${L.homeMode !== 'qui' ? '<button class="pill ghost huge" id="solo" type="button">Jouer en solo</button>' : ''}
      </div>
      <p class="or">Un pote t'a donné un code ?</p>
      <div class="join">
        <input class="field" id="code" maxlength="4" placeholder="Code" value="${h(urlRoom || '')}" aria-label="Code du salon" />
        <button class="pill ghost" id="join" type="button">Rejoindre</button>
      </div>
    </form>
  </section>
  ${L.homeMode === 'qui' ? `
  <section class="presets mode-info">
    <div class="steps">
      <div><b>1</b><p>Chacun ajoute sa playlist, ou tape ses artistes préférés. Il faut au moins 2 joueurs.</p></div>
      <div><b>2</b><p>Un son passe. Tout le monde devine de quelle playlist il vient, même la sienne : rien n'indique à qui il est. Attention aux intrus, ils ne sont chez personne.</p></div>
      <div><b>3</b><p>2 points par bonne réponse. Et 1 point chaque fois que ton son piège quelqu'un.</p></div>
    </div>
    ${howToPlaylists()}
  </section>` : L.homeMode === 'feat' ? `
  <section class="presets mode-info">
    <div class="steps">
      <div><b>Ninho</b><p>Le jeu donne un artiste de départ : rap FR, rap US ou pop.</p></div>
      <div><b>Niska</b><p>À toi de citer quelqu'un qui a fait un feat avec lui. Le jeu trouve le morceau et le joue : c'est la preuve.</p></div>
      <div><b>Booba</b><p>Au joueur suivant de trouver un feat avec Niska, et ainsi de suite. Trop lent ou à sec, tu sors. Le dernier debout gagne.</p></div>
    </div>
    <p class="help" style="margin-top:18px">De 2 à 10 joueurs, chacun sur son téléphone. En solo, tu enchaînes le plus de feats possible et tu entres au classement.</p>
    <div class="bd-homes"><div id="bdHome1"></div><div id="bdHome2"></div><div id="bdHome3"></div></div>
  </section>` : L.homeMode === 'fan' ? fanHome() : packHome ? `
  <section class="presets ${L.homeMode === 'plus' ? 'mode-info' : ''}">
    ${L.homeMode === 'plus' ? `
    <div class="steps">
      <div><b>Plus ?</b><p>Tu vois le nombre de fans du premier artiste. Le deuxième en a plus, ou moins ?</p></div>
      <div><b>Encore</b><p>Le chiffre tombe, un nouvel artiste arrive. Les écarts se resserrent au fil de la partie.</p></div>
      <div><b>3 vies</b><p>De 2 à 10 joueurs, tout le monde répond en même temps et le dernier debout gagne. En solo, une erreur et c'est fini.</p></div>
    </div>
    <h2 class="h2 presets-title">Avec des artistes</h2>
    <div class="pl-whos">${Object.entries(PLUS_WHO).map(([k, l]) => `<button class="pill ghost" type="button" data-who="${k}">${k === 'tout' ? 'Tous les artistes' : l}</button>`).join('')}</div>
    <div id="bdPlus"></div>
    <h2 class="h2 presets-title">Avec des sons</h2>` : ''}
    ${L.homeMode === 'seconde' ? `
    <div class="steps sec-steps">
      <div><b>0,2 s</b><p>C'est tout ce que tu entends au début. Ensuite tu peux écouter 1, 2, 4, 8 puis 15 secondes.</p></div>
      <div><b>1, 1, 3</b><p>L'artiste vaut 1 point, le titre 1 point, les deux 3 points. Les petites fautes passent.</p></div>
      <div><b>×6</b><p>Tes points sont multipliés par 6 à 0,2 seconde, puis de moins en moins : ×5, ×4, ×3, ×2, ×1.</p></div>
    </div>` : ''}
    <button class="daily" data-kind="${theme.kind}" data-id="${theme.id}">
      <img class="daily-img" data-cover-key="${theme.kind === 'decade' ? 'decade-' : 'genre-'}${theme.id}" alt="" />
      <span class="daily-text">
        <span class="daily-kicker">Thème du jour</span>
        <span class="mega daily-name">${h(theme.label)}</span>
        <span class="lede">${L.homeMode === 'seconde' ? '10 sons de ce thème à reconnaître en 0,2 seconde. Un nouveau thème chaque jour.' : L.homeMode === 'plus' ? 'Quel son est le plus populaire en ce moment ? Un nouveau thème chaque jour.' : '10 sons de ce thème, un par un. Un nouveau thème chaque jour.'}</span>
        <span class="pill daily-go">Jouer ce thème</span>
      </span>
    </button>
    ${L.homeMode === 'plus' ? '' : `<button class="random own-artist" id="ownArtist" type="button">
      <span class="dice" aria-hidden="true">♫</span>
      <span class="random-text"><b>Avec vos playlists ou vos artistes</b><span class="dim">Collez vos playlists Spotify ou Deezer, ou tapez vos artistes préférés dans le salon. ${L.homeMode === 'seconde' ? 'Les sons à trouver' : 'Les 10 sons'} sont tirés de tout ça.</span></span>
      <span class="pill ghost random-go">Choisir mes sons</span>
    </button>`}
    ${L.homeMode === 'seconde' ? '<div id="bdHome"></div>' : ''}
    <h2 class="h2 presets-title">Par décennie</h2>
    <div class="pcards">${DECADES.map((d) => `
      <button class="pcard" data-kind="decade" data-id="${d.id}"><span class="pimg"><img data-cover-key="decade-${d.id}" alt="" /></span><span class="plabel">${h(d.label)}</span></button>`).join('')}
    </div>
    <h2 class="h2 presets-title">Par genre</h2>
    <div class="pcards">${GENRES.map((g) => `
      <button class="pcard" data-kind="genre" data-id="${g.id}"><span class="pimg"><img data-cover-key="genre-${g.id}" alt="" /></span><span class="plabel">${h(g.label)}</span></button>`).join('')}
    </div>
    <h2 class="h2 presets-title">Par thème</h2>
    <div class="pcards">${THEMES.map((g) => `
      <button class="pcard" data-kind="genre" data-id="${g.id}"><span class="pimg"><img data-cover-key="genre-${g.id}" alt="" /></span><span class="plabel">${h(g.label)}</span></button>`).join('')}
    </div>
  </section>` : `
  <section class="presets">
    <button class="daily" data-kind="daily" data-id="daily">
      <img class="daily-img" data-cover-key="daily" alt="" />
      <span class="daily-text">
        <span class="daily-kicker">Bracket du jour</span>
        <span class="mega daily-name" id="dailyName">${h(dailyArtist())}</span>
        <span class="lede">Ses 100 plus gros titres s'affrontent. Un nouvel artiste chaque jour.</span>
        <span class="pill daily-go">Jouer ce tournoi</span>
      </span>
    </button>
    <button class="random own-artist" id="ownArtist" type="button">
      <span class="dice" aria-hidden="true">♫</span>
      <span class="random-text"><b>Choisis ton artiste</b><span class="dim">Tape le nom de n'importe quel artiste dans le salon : ses plus gros titres s'ajoutent tout seuls. Tes potes peuvent ajouter le leur.</span></span>
      <span class="pill ghost random-go">Choisir un artiste</span>
    </button>
    <button class="random" data-kind="random" data-id="random">
      <span class="dice" aria-hidden="true">⚄</span>
      <span class="random-text"><b>Playlist aléatoire</b><span class="dim">Une playlist de sons au hasard, tous styles et toutes époques. Elle est différente à chaque fois.</span></span>
      <span class="pill ghost random-go">Lancer au hasard</span>
    </button>
    <h2 class="h2 presets-title">Par décennie</h2>
    <div class="pcards">${DECADES.map((d) => `
      <button class="pcard" data-kind="decade" data-id="${d.id}"><span class="pimg"><img data-cover-key="decade-${d.id}" alt="" /></span><span class="plabel">${h(d.label)}</span></button>`).join('')}
    </div>
    <h2 class="h2 presets-title">Par genre</h2>
    <div class="pcards">${GENRES.map((g) => `
      <button class="pcard" data-kind="genre" data-id="${g.id}"><span class="pimg"><img data-cover-key="genre-${g.id}" alt="" /></span><span class="plabel">${h(g.label)}</span></button>`).join('')}
    </div>
    <h2 class="h2 presets-title">Par thème</h2>
    <div class="pcards">${THEMES.map((g) => `
      <button class="pcard" data-kind="genre" data-id="${g.id}"><span class="pimg"><img data-cover-key="genre-${g.id}" alt="" /></span><span class="plabel">${h(g.label)}</span></button>`).join('')}
    </div>
  </section>`}`;
  $app.querySelectorAll('[data-mode]').forEach((b) => (b.onclick = () => {
    L.homeMode = b.dataset.mode;
    store.set('sc-mode', L.homeMode);
    renderHome();
  }));
  Presets.fillCovers();
  if (L.homeMode === 'plus') boardHome('bdPlus', 'plus', 'tout');
  if (L.homeMode === 'seconde') boardHome('bdHome', 'seconde', theme.label);
  if (L.homeMode === 'feat') ['fr', 'us', 'pop'].forEach((c, i) => boardHome('bdHome' + (i + 1), 'feat', c));
  for (const [k, url] of Object.entries(Presets.covers)) document.querySelectorAll(`[data-cover-key="${k}"]`).forEach((im) => { im.src = url; im.classList.add('on'); });
  $app.querySelectorAll('[data-kind]').forEach((b) => (b.onclick = () => startPreset(b.dataset.kind, b.dataset.id)));
  // « Choisis ton artiste » : salon normal, puis on met le curseur directement dans le champ artiste
  const own = document.getElementById('ownArtist');
  if (own) own.onclick = () => {
    const n = getName();
    if (!n) return;
    L.focusArtist = true;
    enter('create', { name: n, mode: PACK_MODES.includes(L.homeMode) ? L.homeMode : 'tournoi' });
  };
  const $name = document.getElementById('name');
  const getName = () => {
    const n = $name.value.trim();
    if (!n) { toast('Choisis un pseudo', 'error'); $name.focus(); return null; }
    store.set('sc-name', n);
    return n;
  };
  const enter = async (ev, data) => {
    const r = await call(ev, data);
    if (r.error) { toast(r.error, 'error'); return false; }
    store.set('sc-session', { code: r.code, pid: r.pid, secret: r.secret });
    return true;
  };
  if (L.homeMode === 'fan') bindFanHome(async () => { const n = getName(); return !!n && enter('create', { name: n, mode: 'fan' }); });
  $app.querySelectorAll('[data-who]').forEach((b) => (b.onclick = async () => { const n = getName(); if (n && await enter('create', { name: n, mode: 'plus' })) call('settings', { plus: { who: b.dataset.who } }); }));
  const startPreset = (kind, id) => { const n = getName(); if (n) loadPack(kind, id, { name: n, mode: PACK_MODES.includes(L.homeMode) ? L.homeMode : 'tournoi' }); };
  const join = () => {
    const n = getName();
    const c = document.getElementById('code').value.trim().toUpperCase();
    if (!n) return;
    if (c.length !== 4) return toast('Le code fait 4 lettres', 'error');
    enter('join', { name: n, code: c });
  };
  document.getElementById('homeForm').onsubmit = (e) => {
    e.preventDefault();
    if (document.getElementById('code').value.trim().length === 4) return join();
    if ((L.homeMode === 'tournoi' || PACK_MODES.includes(L.homeMode)) && L.homePack) { const pk = L.homePack; L.homePack = null; return startPreset(pk.kind, String(pk.id)); }
    const n = getName();
    if (n) enter('create', { name: n, mode: L.homeMode });
  };
  const soloBtn = document.getElementById('solo');
  if (soloBtn) soloBtn.onclick = () => { const n = getName(); if (n) enter('create', { name: n, solo: true, mode: L.homeMode }); };
  document.getElementById('join').onclick = join;
  if (L.homePack && (L.homeMode === 'tournoi' || PACK_MODES.includes(L.homeMode))) document.getElementById('create').textContent = (L.homeMode === 'tournoi' ? 'Tournoi ' : 'Jouer : ') + L.homePack.label;
  if (urlRoom) document.getElementById('create').textContent = 'Rejoindre le salon ' + urlRoom.toUpperCase();
  if (!name) $name.focus();
}

// ---------- Salon ----------
const SIZE_INFO = { courte: { label: 'Courte', time: 'env. 12 min' }, moyenne: { label: 'Moyenne', time: 'env. 22 min' }, longue: { label: 'Longue', time: 'env. 35 min' } };
const SRC_ICON = { spotify: 'S', deezer: 'D', demo: '♪' };

function renderLobby() {
  Backdrop.set(null);
  const prev = document.getElementById('link');
  const keep = prev ? { v: prev.value, f: document.activeElement === prev } : null;
  const prevA = document.getElementById('artistQ');
  const keepA = prevA ? { v: prevA.value, f: document.activeElement === prevA } : null;
  const host = isHost();
  const total = S.players.reduce((a, p) => a + p.songs, 0);
  const meP = me();
  const mode = S.mode || 'tournoi';
  const ready = mode === 'qui' ? S.players.length >= 2 && S.players.every((p) => p.songs > 0)
    : mode === 'feat' ? true
    : mode === 'fan' ? !!(S.fanSet || {}).artist
    : mode === 'plus' ? !S.preset || (S.plusSet || {}).usable >= 10
    : mode === 'aveugle' ? total >= 10
    : mode === 'seconde' ? total >= (S.secCount || 10)
    : (S.preset ? total > 0 : S.players.every((p) => p.songs > 0)) && (S.available || 0) >= 16;
  const free4 = mode === 'feat' || mode === 'fan' || mode === 'plus'; // jeux sans playlist à ajouter
  const prevF = document.getElementById('fanQ');
  const keepF = prevF ? { v: prevF.value, f: document.activeElement === prevF } : null;
  const enough = true; // on peut lancer seul : la partie se joue alors comme en solo
  const invite = location.origin + '/?r=' + S.code;
  const free = (S.maxPlayers || 4) - S.players.length;

  $app.innerHTML = `
  <section class="lobby">
    <div>
      ${S.solo
        ? `<h1 class="big">Partie solo</h1><p class="lede" style="margin-top:16px">${mode === 'feat' ? 'Enchaîne le plus de feats possible avant de sécher.' : mode === 'fan' ? 'Choisis un artiste, puis prouve que tu connais ses albums.' : mode === 'plus' ? 'Enchaîne les bonnes réponses. La première erreur arrête tout.' : mode === 'tournoi' ? 'Ajoute une ou plusieurs playlists, puis lance le tournoi.' : 'Choisis un pack tout prêt, ou ajoute tes playlists et tes artistes, puis lance la partie.'}</p>`
        : `<p class="dim">Code du salon</p>
           <div class="lobby-code">${h(S.code)}</div>
           <button class="textbtn" id="copy">Copier le lien d'invitation</button>`}
      <ul class="roster ${S.players.length > 5 ? 'lots' : ''}">
        ${S.players.map((p) => `
          <li class="${p.connected ? '' : 'off'}" style="--c:${p.color}">
            <span class="swatch"></span>
            <b>${h(p.name)}</b>${p.id === S.you && !S.solo ? '<span class="dim small">toi</span>' : ''}${p.id === S.hostId && !S.solo ? '<span class="dim small">maître du jeu</span>' : ''}
            <span class="n">${S.preset || free4 ? (p.connected ? 'prêt' : '') : p.songs ? `${p.songs} sons` : 'pas encore de playlist'}</span>
          </li>`).join('')}
      </ul>
      ${!S.solo && free > 0 ? `<p class="help">Encore ${free} place${free > 1 ? 's' : ''}.</p>` : ''}
      ${boardLobby('pc')}
    </div>

    <div>
      ${host && !S.solo ? `
      <div class="panel-block game-switch">
        <div class="modes in-lobby">${Object.entries(MODES).map(([k, m]) => `<button class="${k === mode ? 'on' : ''}" data-switch="${k}" type="button">${h(m.label)}</button>`).join('')}</div>
        ${mode !== 'qui' && mode !== 'feat' && mode !== 'fan' ? `<div class="pack-actions">
          <button class="textbtn" id="pickPack">${S.preset ? 'Changer de pack' : mode === 'plus' ? 'Jouer plutôt avec des sons' : 'Choisir un pack tout prêt'}</button>
          ${S.preset ? `<button class="textbtn" id="clearPack">${mode === 'plus' ? 'Revenir aux artistes' : 'Mettre nos propres playlists'}</button>` : ''}
        </div>` : ''}
      </div>` : !S.solo ? `<p class="dim game-label">${h(MODES[mode].label)}</p>` : `
      <div class="panel-block game-switch">
        <p class="dim game-label">${h(MODES[mode].label)}</p>
        ${mode === 'feat' || mode === 'fan' ? '' : `<div class="pack-actions">
          <button class="textbtn" id="pickPack">${S.preset ? 'Changer de pack' : mode === 'plus' ? 'Jouer plutôt avec des sons' : 'Choisir un pack tout prêt'}</button>
          ${S.preset ? `<button class="textbtn" id="clearPack">${mode === 'plus' ? 'Revenir aux artistes' : 'Mettre mes propres playlists'}</button>` : ''}
        </div>`}
      </div>`}
      ${mode === 'feat' ? featPicker(host) : mode === 'fan' ? fanPicker(host) : mode === 'plus' ? plusPicker(host) : S.preset ? `
      <div class="panel-block preset-block">
        ${S.preset.cover ? `<img src="${img(S.preset.cover)}" alt="" />` : ''}
        <div>
          <p class="dim">${mode === 'aveugle' ? "Classement à l'aveugle" : mode === 'seconde' ? '0,2 seconde' : 'Tournoi tout prêt'}</p>
          <h2 class="big">${h(S.preset.name.replace('Bracket du jour : ', ''))}</h2>
          <p class="dim">${mode === 'aveugle' ? `10 sons tirés parmi ${total}. ${S.solo ? 'Classe-les de 1 à 10.' : 'Chacun fait son classement, puis on compare.'}` : mode === 'seconde' ? `${S.secCount || 10} sons tirés parmi ${total}, à reconnaître en 0,2 seconde.` : `${total} sons${S.preset.name.startsWith('Bracket du jour') ? ', le bracket du jour' : ''}.`}${S.solo ? '' : ' Invite tes potes avec le code, ou lance tout seul.'}</p>
        </div>
      </div>` : `
      <div class="panel-block">
        <h2 class="h2">Tes playlists ${meP && meP.songs ? `<span class="dim" style="font-weight:500">· ${meP.songs} sons</span>` : ''}</h2>
        <div class="add-row">
          <input class="field" id="link" placeholder="Colle un lien Spotify ou Deezer" aria-label="Lien de playlist" />
          <button class="pill" id="add" ${L.importing ? 'disabled' : ''}>${L.importing ? '<span class="spinner"></span>' : 'Ajouter'}</button>
        </div>
        <p class="help">La playlist doit être publique. Sur Spotify : les trois points, Partager, Copier le lien.</p>
        <div class="artist-pick">
          <input class="field" id="artistQ" placeholder="Ou tape un artiste : Radiohead, Damso…" autocomplete="off" aria-label="Ajouter les sons d'un artiste" />
          <div class="suggest" id="suggest"></div>
        </div>
        ${mode === 'qui' ? howToPlaylists() : ''}
        ${(S.myLinks || []).length ? `<ul class="links">
          ${S.myLinks.map((l, i) => `
            <li>
              <span class="src ${l.source}">${l.type === 'artist' ? '★' : SRC_ICON[l.source] || '♪'}</span>
              <div class="meta"><div class="ellipsis" style="font-weight:600">${h(l.name)}</div>
              <div class="dim small">${l.type === 'artist' ? 'Artiste, ' : ''}${l.count} sons${l.partial ? ', liste peut-être incomplète' : ''}</div></div>
              <button class="x" data-rm="${i}" aria-label="Retirer ${h(l.name)}">Retirer</button>
            </li>`).join('')}
        </ul>` : ''}
      </div>`}

      ${mode === 'aveugle' || free4 ? '' : `<div class="panel-block">
        <h2 class="h2">${mode === 'qui' || mode === 'seconde' ? 'Nombre de sons' : 'Durée de la partie'}</h2>
        ${mode === 'qui' ? whoRoundsPicker(host) : mode === 'seconde' ? secCountPicker(host) : sizePicker(host)}
      </div>`}

      <div class="start-zone">
        ${host
          ? `<button class="pill huge" id="start" ${ready && enough ? '' : 'disabled'}>${mode === 'tournoi' ? 'Lancer le tournoi' : 'Lancer la partie'}</button>
             <span class="dim">${mode === 'qui' && S.players.length < 2 ? 'Il faut au moins 2 joueurs : donne le code à tes potes.' : !ready && mode === 'fan' ? 'Choisis d’abord un artiste.' : !ready && mode === 'plus' ? 'Pas assez de sons dans ce pack pour ce jeu.' : !ready ? ((S.available || 0) < 16 && S.players.every((p) => p.songs > 0) ? 'Pas encore assez de sons différents.' : 'Chaque joueur doit ajouter une playlist.') : S.players.length === 1 && !S.solo ? 'Seul, tu joues en solo. Ou donne le code à tes potes.' : ''}</span>`
          : `<span class="dim">Le maître du jeu lancera la partie quand tout le monde sera prêt.</span>`}
      </div>
    </div>
    ${boardLobby('tel')}
  </section>`;

  const $link = document.getElementById('link');
  if ($link && keep) { $link.value = keep.v; if (keep.f) $link.focus(); }
  const add = async () => {
    const url = $link.value.trim();
    if (!url || L.importing) return;
    L.importing = true;
    renderLobby();
    let r = await call('addLink', { url });
    if (r.needClient) {
      try {
        const list = await Deezer.importList(r.type, r.id);
        if (!list.tracks.length) throw new Error('Aucun morceau avec extrait dans cette playlist');
        r = await call('addTracks', { source: 'deezer', type: r.type, id: r.id, name: list.name, tracks: list.tracks });
      } catch (e) {
        r = { error: e.message };
      }
    }
    L.importing = false;
    if (r.error) { toast(r.error, 'error'); renderLobby(); return; }
    document.getElementById('link').value = '';
    toast(`${r.name} : ${r.count} sons ajoutés`);
    renderLobby();
  };
  if ($link) {
    document.getElementById('add').onclick = add;
    $link.addEventListener('keydown', (e) => e.key === 'Enter' && add());
  }
  bindArtistPicker(keepA);
  if (host && mode === 'feat') bindFeatPicker();
  if (host && mode === 'plus') bindPlusPicker();
  if (host && mode === 'fan') { bindFanPicker(keepF); Fan.prepare(); Fan.status(); }
  $app.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = () => call('removeLink', { idx: +b.dataset.rm })));
  if (host) $app.querySelectorAll('[data-size]').forEach((b) => (b.onclick = () => call('settings', { size: b.dataset.size })));
  if (host) $app.querySelectorAll('[data-rounds]').forEach((b) => (b.onclick = () => call('settings', { rounds: +b.dataset.rounds })));
  // changer de jeu ou de pack sans quitter le salon
  $app.querySelectorAll('[data-switch]').forEach((b) => (b.onclick = async () => {
    const r = await call('switchMode', { mode: b.dataset.switch });
    if (r.error) toast(r.error, 'error');
  }));
  const pick = document.getElementById('pickPack');
  if (pick) pick.onclick = openPackPicker;
  const clr = document.getElementById('clearPack');
  if (clr) clr.onclick = () => call('clearPreset');
  const copy = document.getElementById('copy');
  if (copy) copy.onclick = () => {
    navigator.clipboard?.writeText(invite).then(() => toast('Lien copié, envoie-le à tes potes'), () => prompt('Copie ce lien :', invite));
  };
  const start = document.getElementById('start');
  if (start) start.onclick = async () => {
    start.disabled = true;
    unlockAudio();
    const data = await startData();
    const r = await call('start', data);
    if (r.error) { toast(r.error, 'error'); start.disabled = false; }
  };
}
// Durées proposées : une durée n'est cliquable que s'il y a assez de sons différents pour la remplir
function sizePicker(host) {
  const avail = S.available || 0;
  const opts = Object.entries(S.sizes);
  let html;
  if (avail < 16) {
    html = `<p class="help">Il faut au moins 16 sons différents pour lancer un tournoi${avail ? ` (il y en a ${avail})` : ''}.</p>`;
  } else if (avail < opts[0][1]) {
    const n = bestSize(avail);
    html = `<div class="seg one"><button class="on" disabled><b>Express</b><span>${n} sons, env. ${n === 32 ? '8' : '4'} min</span></button></div>
      <p class="help">${avail} sons différents disponibles : la partie se joue avec ${n} sons. Ajoute des playlists pour des parties plus longues.</p>`;
  } else {
    html = `<div class="seg" role="radiogroup">
      ${opts.map(([k, n]) => {
        const ok = avail >= n;
        return `<button class="${S.settings.size === k ? 'on' : ''} ${ok ? '' : 'off'}" data-size="${k}" ${host && ok ? '' : 'disabled'} role="radio" aria-checked="${S.settings.size === k}">
          <b>${SIZE_INFO[k].label}</b><span>${ok ? `${n} sons, ${SIZE_INFO[k].time}` : `il faut ${n} sons`}</span>
        </button>`;
      }).join('')}
    </div>
    <p class="help">${avail} sons différents disponibles${S.preset ? '' : '. Chaque joueur fournit la même part'}.${host ? '' : " C'est le maître du jeu qui choisit."}</p>`;
  }
  return html;
}
// Ajouter un artiste : suggestions pendant la frappe, puis tous ses sons
function bindArtistPicker(keepA) {
  const q = document.getElementById('artistQ');
  const box = document.getElementById('suggest');
  if (!q) return;
  if (keepA) { q.value = keepA.v; if (keepA.f) q.focus(); }
  if (L.focusArtist) {
    L.focusArtist = false;
    q.focus();
    q.classList.add('pulse');
    q.scrollIntoView({ block: 'center', behavior: 'smooth' });
    setTimeout(() => q.classList.remove('pulse'), 2600);
  }
  const draw = () => {
    const list = L.suggest || [];
    box.innerHTML = list.map((a, i) => `
      <button class="sg" data-i="${i}" type="button">
        <img src="${img(a.picture_medium)}" alt="" />
        <span><b>${h(a.name)}</b><small>${new Intl.NumberFormat('fr-FR', { notation: 'compact' }).format(a.nb_fan || 0)} fans</small></span>
      </button>`).join('');
    box.classList.toggle('open', list.length > 0 && document.activeElement === q);
    box.querySelectorAll('.sg').forEach((b) => (b.onmousedown = (e) => { e.preventDefault(); pickArtist(L.suggest[+b.dataset.i]); }));
  };
  q.oninput = () => {
    clearTimeout(L.suggestT);
    const v = q.value.trim();
    if (v.length < 2) { L.suggest = []; return draw(); }
    L.suggestT = setTimeout(async () => {
      try {
        const r = await Deezer.jsonp('https://api.deezer.com/search/artist?q=' + encodeURIComponent(v) + '&limit=6');
        if (q.value.trim() !== v) return;
        L.suggest = r.data || [];
        draw();
      } catch {}
    }, 220);
  };
  q.onfocus = draw;
  q.onblur = () => setTimeout(() => box.classList.remove('open'), 150);
  q.onkeydown = (e) => { if (e.key === 'Enter' && (L.suggest || [])[0]) { e.preventDefault(); pickArtist(L.suggest[0]); } };
  draw();
}

async function pickArtist(a) {
  if (!a || L.importing) return;
  L.importing = true;
  L.suggest = [];
  const q = document.getElementById('artistQ');
  if (q) q.value = '';
  renderLobby();
  toast(`On récupère les sons de ${a.name}…`);
  let r;
  try {
    const tracks = await Presets.artistTracks(a.id);
    if (tracks.length < 5) throw new Error(`Pas assez de sons trouvés pour ${a.name}`);
    r = await call('addTracks', { source: 'deezer', type: 'artist', id: String(a.id), name: a.name, tracks });
  } catch (e) {
    r = { error: e.message || 'Impossible de récupérer cet artiste' };
  }
  L.importing = false;
  if (r.error) toast(r.error, 'error');
  else toast(`${a.name} : ${r.count} sons ajoutés`);
  renderLobby();
}

function bestSize(n) { let s = 16; while (s * 2 <= n) s *= 2; return s; }
// Débloque l'audio du navigateur grâce au clic (politique d'autoplay)
function unlockAudio() {
  try { const a = new Audio(); a.muted = true; a.play().catch(() => {}); } catch {}
  try { Player.unlockMain(); } catch {}
}
document.addEventListener('click', unlockAudio, { once: true });
// téléphones : chaque toucher garde le lecteur déverrouillé
document.addEventListener('touchend', () => { try { Player.unlockMain(); } catch {} }, { passive: true });

// Défilement : un toucher N'IMPORTE OÙ sur l'écran passe au son suivant (pas seulement sur la pochette)
document.addEventListener('pointerdown', (e) => {
  if (L.stage !== 'reel' || !S || S.phase !== 'playing' || !S.match || S.match.status !== 'reveal') return;
  if (e.target.closest('button, a, input, header, .vol, #toVote')) return;
  e.preventDefault();
  nextReel();
});

// ---------- Préparation ----------
function renderPrep() {
  const p = S.prep || { done: 0, target: 0 };
  $app.innerHTML = `
  <section class="prep">
    <div class="count">${p.done}<span>/${p.target || '…'}</span></div>
    <p class="lede" style="margin-top:22px">${p.target ? 'Sons prêts. On récupère les extraits et les pochettes.' : 'On mélange les playlists.'}</p>
  </section>`;
}

// ---------- Jeu ----------
function renderIntro() {
  const it = S.intro;
  const sig = 'intro|' + it.index;
  if (L.sig === sig) return;
  L.sig = sig;
  L.matchKey = null;
  Player.stop();
  Timeline.stop();
  Backdrop.set(null);
  $app.innerHTML = `
  <section class="intro">
    <p class="intro-step">${it.first ? 'C\u2019est parti' : 'Étape suivante'} · ${it.index} sur ${it.total}</p>
    <h1 class="mega intro-title">${h(it.title.replace(' · ', ', '))}</h1>
    <p class="lede intro-text">${h(it.text)}</p>
    ${planView()}
  </section>`;
}

// Le déroulé du tournoi, étape par étape : où on en est et ce qui reste
function planView(compact) {
  if (!S.plan) return '';
  const cur = S.roundIndex;
  return `<ol class="plan ${compact ? 'compact' : ''}">${S.plan.map((x, i) => `
    <li class="${i < cur ? 'done' : i === cur ? 'now' : ''}">
      <b>${h(x.label)}</b><span>${x.count} → ${x.after}</span>
    </li>`).join('')}</ol>`;
}

function renderGame() {
  if (S.intro) return renderIntro();
  const m = S.match;
  if (!m) return;
  const duel = S.round.stage === 'duel';
  const key = m.id + (m.tiebreak ? '-t' : '');
  if (L.matchKey !== key) {
    L.matchKey = key;
    L.picks = new Set(m.myVote || []);
    if (L.maskFor !== m.id) { L.maskFor = m.id; L.unmasked = new Set(); }
    L.submitted = !!m.myVote;
    L.revealShown = null;
    Timeline.stop();
  }
  // Défilement synchronisé : c'est le serveur (et le maître du jeu) qui décide du son affiché
  if (m.status === 'reveal') {
    const tag = key + ':' + m.revealIdx;
    if (L.revealShown !== tag) {
      L.revealShown = tag;
      L.stage = 'reel';
      L.reelIdx = m.revealIdx;
      const s = m.songs[m.revealIdx];
      Player.preload(m.songs.slice(m.revealIdx + 1, m.revealIdx + 3).map((x) => x.key));
      Timeline.run(m.revealMs);
      Player.play(s.key, m.revealMs);
    }
  } else if (m.status === 'voting' && L.stage !== 'vote') {
    L.stage = 'vote';
    Player.stop();
    Timeline.stop();
  }
  if (m.status === 'result' && L.stage !== 'result') {
    L.stage = 'result';
    Player.stop();
    Timeline.stop();
  }
  if (m.status === 'result') L.resultMs = m.resultMs;

  if (!m.tiebreak) for (const k of m.saved || []) if (L.picks.delete(k)) L.submitted = false;
  const sig = [key, L.stage, m.status, (m.saved || []).join(), (m.jokerable || []).length, L.jokerArm || ''].join('|');
  if (sig === L.sig) {
    if (L.stage === 'reel') updateReel(m);
    return updateDynamic();
  }
  L.sig = sig;

  const r = S.round;
  const sub = duel
    ? (m.special === 'barrage' ? 'Barrage : le son repêché contre le 2e d\u2019un autre podium, le gagnant va en quarts' : `Duel ${r.matchIndex + 1} sur ${r.matchCount} · ${r.remaining} sons encore en lice`)
    : m.special === 'repechage'
    ? `Repêchage · une seule place : choisis le son à sauver`
    : m.podium
    ? `Podium ${r.matchIndex + 1} sur ${r.matchCount} · classe-les, les 2 meilleurs passent · ${r.remaining} sons encore en lice`
    : `${m.songs.length === 4 ? 'Carré' : 'Poule'} ${r.matchIndex + 1} sur ${r.matchCount} · on en garde ${m.keep} sur ${m.songs.length} · ${r.remaining} sons encore en lice`;

  let body;
  if (L.stage === 'reel') body = reelView(m);
  else if (duel) body = duelView(m);
  else body = gridView(m);

  $app.innerHTML = `
  <div class="hud">
    <div><div class="round">${h(r.name.replace(' · ', ', '))}</div><div class="sub">${sub}</div>${planView(true)}</div>
    <div class="right">
      ${!alone() && r.stage === 'group' && !m.podium && !m.special ? `<span class="joker ${S.myJoker ? '' : 'used'}" title="Qualifie directement un son, une fois par partie">Joker ${S.myJoker ? 'disponible' : 'utilisé'}</span>` : ''}
      ${alone() ? '' : `<div class="voters" id="voters"></div>`}
    </div>
  </div>
  ${body}
  ${S.bracket && duel ? bracketView() : ''}`;
  L.mouseMoved = false;
  bindGame(m);
  updateDynamic();
  if (L.stage === 'result' && L.resultFx !== key) {
    L.resultFx = key;
    if (m.podium) podiumFx();
    else {
      // mes choix sont passés ? le son n'est pas le même
      const mineOk = [...L.picks].some((k) => m.winners.includes(k));
      if (duel && mineOk) Sfx.ok();
      $app.querySelectorAll('.tile.win .art, .side.win .art').forEach((el, i) => setTimeout(() => { Fx.pop(el, 1.07); if (duel) Fx.burst(el, ['#fff', '#7dffb2'], 26, 1.4); }, i * 70));
    }
  }
}

// Défilement : les sons se posent un par un dans la grille ;
// le son en cours s'affiche en grand par-dessus, avec un flou qui cache les autres
function reelSlots(m) {
  return m.songs.map((x, i) => {
    if (i < L.reelIdx) return `
      <div class="tile static ${i === L.reelIdx - 1 ? 'landed' : ''}">
        <div class="art"><img src="${img(x.cover)}" alt="" onerror="this.src='${PH}'" /></div>
        <div class="t ellipsis">${h(x.title)}</div>
        <div class="a ellipsis">${h(x.artist)}</div>
      </div>`;
    return `<div class="tile slot ${i === L.reelIdx ? 'now' : ''}"><div class="art"></div></div>`;
  }).join('');
}
const titleClass = (t) => ((t || '').length <= 16 ? 'mega' : 'big');

function reelView(m) {
  const s = m.songs[L.reelIdx];
  Backdrop.set(s.cover);
  L.reelDrawn = L.reelIdx;
  return `
  <div class="tiles" id="reelGrid">${reelSlots(m)}</div>
  <div class="spotlight ${isHost() ? '' : 'passive'}" id="spot">
    <div class="spot-inner">
      <img class="spot-cover" id="spotCover" src="${img(s.cover)}" alt="" onerror="this.src='${PH}'" />
      <div class="idx" id="spotIdx">${L.reelIdx + 1} sur ${m.songs.length}</div>
      <h1 class="${titleClass(s.title)} spot-title" id="spotTitle">${h(s.title)}</h1>
      <p class="spot-artist" id="spotArtist">${h(s.artist)}</p>
    </div>
    ${isHost()
      ? `<p class="spot-hint">${S.solo ? '' : 'Tu es le maître du jeu. '}${W().tap} l'écran pour passer au son suivant</p>
         <button class="pill spot-vote" id="toVote">Passer au vote</button>`
      : `<p class="spot-hint">${h((playerById(S.hostId) || {}).name || 'Le maître du jeu')} fait défiler les sons</p>`}
  </div>`;
}

// Passage au son suivant sans reconstruire l'écran (pas de flash)
function updateReel(m) {
  if (L.reelDrawn === L.reelIdx) return;
  L.reelDrawn = L.reelIdx;
  const s = m.songs[L.reelIdx];
  Backdrop.set(s.cover);
  const grid = document.getElementById('reelGrid');
  if (grid) grid.innerHTML = reelSlots(m);
  const replay = (el) => { if (!el) return; el.style.animation = 'none'; void el.offsetWidth; el.style.animation = ''; };
  const apply = () => {
    if (L.reelDrawn !== L.reelIdx || !S.match || S.match.id !== m.id) return;
    const cov = document.getElementById('spotCover');
    const t = document.getElementById('spotTitle');
    const ar = document.getElementById('spotArtist');
    const ix = document.getElementById('spotIdx');
    if (cov) { cov.src = s.cover || PH; replay(cov); }
    if (t) { t.textContent = s.title; t.className = titleClass(s.title) + ' spot-title'; replay(t); }
    if (ar) { ar.textContent = s.artist; replay(ar); }
    if (ix) ix.textContent = `${L.reelIdx + 1} sur ${m.songs.length}`;
  };
  // on attend que la pochette soit chargée avant de l'afficher (sinon un carré vide apparaît)
  const pre = new Image();
  let done = false;
  const go = () => { if (!done) { done = true; apply(); } };
  pre.onload = pre.onerror = go;
  setTimeout(go, 600);
  pre.src = s.cover || PH;
}

// nombre de sons à choisir : un son qualifié par un joker libère une place
// podium : seul on classe ses 2 qualifiés, à plusieurs 1er/2e/3e (les points départagent)
const needPicks = (m) => (m.podium ? Math.max(1, m.candidates.length - 1) : m.tiebreak ? m.slots : m.keep - (m.saved || []).length);
const RANK_TXT = ['1er', '2e', '3e', '4e'];
// Podium : classement d'un résultat, par points
// ordre final du podium : celui calculé par le serveur (le même pour tous, égalités comprises)
const podiumOrder = (m) => m.order || [...m.songs.map((x) => x.key)].sort((a, b) => (m.tally[b] || 0) - (m.tally[a] || 0));

function tileView(s, m) {
  const res = m.status === 'result';
  const saved = (m.saved || []).includes(s.key);
  const isCand = m.candidates.includes(s.key) && !(saved && !m.tiebreak);
  let cls = 'tile';
  let foot = '';
  let corner = '';
  if (res) {
    const win = m.winners.includes(s.key);
    cls += win ? ' win' : ' out';
    const n = Math.floor(m.tally[s.key] || 0);
    const tag = saved ? '<span class="tag saved">Qualifié par un joker</span>' : win ? '<span class="tag win">Qualifié</span>' : '<span class="tag out">Éliminé</span>';
    if (m.podium) {
      const r = podiumOrder(m).indexOf(s.key);
      corner = `<span class="check" style="transform:none">${r + 1}</span>`;
      const t3 = r === 2 && !win ? '<span class="tag saved">Au repêchage</span>' : tag;
      foot = `<div>${t3}<span class="votes">${RANK_TXT[r]}${alone() ? '' : ` · ${n} pt${n > 1 ? 's' : ''}`}</span></div>`;
    } else foot = `<div>${tag}${alone() || saved ? '' : `<span class="votes">${n} vote${n > 1 ? 's' : ''}</span>`}</div>`;
  } else if (saved && !m.tiebreak) {
    cls += ' locked jokered';
    corner = '<span class="joker-tag">Qualifié par un joker</span>';
  } else if (!isCand) {
    // revote d'égalité : déjà qualifié (icône verte) ou déjà éliminé (quasi effacé)
    if ((m.qualified || []).includes(s.key)) {
      cls += ' locked qualified';
      corner = '<span class="q-badge" title="Déjà qualifié">✓</span>';
    } else cls += ' locked gone';
  } else {
    if (m.tiebreak) cls += ' contender';
    if (L.picks.has(s.key)) cls += ' sel';
    if ((m.jokerable || []).includes(s.key)) {
      corner = `<button class="joker-btn ${L.jokerArm === s.key ? 'armed' : ''}" data-joker="${h(s.key)}" title="Qualifie directement ce son (une fois par partie)">${L.jokerArm === s.key ? 'Confirmer le joker' : 'Joker'}</button>`;
    }
  }
  if (masked(m) && !(L.unmasked && L.unmasked.has(s.key))) cls += ' masked';
  return `
  <div class="${cls}" data-key="${h(s.key)}" data-cover="${h(s.cover || '')}" ${!res && isCand ? 'data-pick="1"' : ''}>
    <div class="art">
      <img src="${img(s.cover)}" alt="" loading="lazy" onerror="this.src='${PH}'" />
      <span class="check" data-check="${h(s.key)}">✓</span>
      ${corner}
      <span class="eq"><i></i><i></i><i></i></span>
      <button class="play" data-play="${h(s.key)}" aria-label="Écouter">▶</button>
      <span class="pickers" data-pickers="${h(s.key)}"></span>
      <span class="mask-q"><b>?</b><small>${W().see} pour découvrir</small></span>
    </div>
    <div class="t ellipsis">${h(s.title)}</div>
    <div class="a ellipsis">${h(s.artist)}</div>
    ${foot}
  </div>`;
}

function voteBar(m) {
  if (m.status === 'result') {
    let note = '';
    if (m.randomTie) note = '<p class="notice">Égalité parfaite même après le revote : tirage au sort.</p>';
    return `${note}<div class="result-line"><div id="cd"></div></div>`;
  }
  const tie = m.tiebreak ? `<p class="notice">Égalité ! Départagez les sons en surbrillance : ${m.slots === 1 ? 'il reste 1 place' : `il reste ${m.slots} places`}.</p>`
    : m.podium ? `<p class="podium-help">Les sons sont cachés : ${W().seel}-les un par un pour les découvrir, puis ${canHover() ? 'clique' : 'retouche-les'} dans l'ordre, du 1er au 3e${alone() ? '' : '. Personne ne voit tes choix'}. Le 3e part au repêchage.</p>`
    : m.special === 'repechage' ? `<p class="podium-help">Seconde chance : les 3es des podiums. ${W().see}-les pour les découvrir, puis sauve-en un.</p>`
    : '';
  return `${tie}
  <div class="vote-bar">
    <div class="count" id="pickCount"></div>
    <button class="pill" id="submit">Valider</button>
  </div>`;
}

// Résultat du podium : trois marches qui montent du 3e au 1er, le 4e à côté. Toutes les pochettes restent en couleur.
function podiumView(m) {
  const order = podiumOrder(m).map((k) => m.songs.find((x) => x.key === k)).filter(Boolean);
  const col = (s, r) => {
    if (!s) return '';
    const win = m.winners.includes(s.key), n = Math.floor(m.tally[s.key] || 0);
    const st = win ? '<span class="pd-tag win">Qualifié</span>' : r === 2 ? '<span class="pd-tag saved">Repêchage</span>' : '<span class="pd-tag">Éliminé</span>';
    return `<div class="pd-col p${r + 1} ${win ? 'win' : ''}" data-key="${h(s.key)}" style="--img:url('${img(s.cover).replace(/'/g, '%27')}')">
      <img src="${img(s.cover)}" alt="" onerror="this.src='${PH}'" />
      <div class="pd-step"><b class="pd-n">${r + 1}</b><span class="pd-t">${h(s.title)}</span><span class="pd-a ellipsis">${h(s.artist)}</span>${st}${alone() ? '' : `<small>${n} pt${n > 1 ? 's' : ''}</small>`}</div>
    </div>`;
  };
  return `${m.randomTie ? '<p class="notice">Égalité parfaite : tirage au sort.</p>' : ''}
  <div class="pd">${col(order[1], 1)}${col(order[0], 0)}${col(order[2], 2)}${col(order[3], 3)}</div>
  <div class="result-line pd-line"><div id="cd"></div></div>`;
}
function podiumFx() {
  [['.p4', 0], ['.p3', 120], ['.p2', 620], ['.p1', 1180]].forEach(([q, d]) => {
    const el = $app.querySelector('.pd-col' + q);
    if (!el) return;
    Fx.anim(el, [{ transform: 'translateY(70%)', opacity: 0 }, { transform: 'translateY(-3%)', opacity: 1, offset: 0.7 }, { transform: 'none', opacity: 1 }], { duration: 460, delay: d, fill: 'backwards', easing: 'cubic-bezier(.2,.9,.3,1)' });
    if (q !== '.p4') setTimeout(() => { if (el.isConnected) q === '.p1' ? Sfx.ok() : Sfx.thud(q === '.p2' ? 0.9 : 0.7); }, d + 180);
    if (q === '.p1') setTimeout(() => { if (el.isConnected) Fx.burst(el.querySelector('img'), ['#fff', 'var(--accent)'], 24, 1.3); }, d + 260);
  });
}

function gridView(m) {
  if (m.podium && m.status === 'result') {
    const top = m.songs.find((s) => s.key === podiumOrder(m)[0]);
    if (top) Backdrop.set(top.cover);
    return podiumView(m);
  }
  const first = m.songs.find((s) => m.candidates.includes(s.key)) || m.songs[0];
  if (L.stage !== 'reel' && !Player.curKey) Backdrop.set(first.cover);
  return `${voteBar(m)}<div class="tiles ${m.podium || m.special === 'repechage' ? 'podium' : ''}">${m.songs.map((s) => tileView(s, m)).join('')}</div><p class="waiting" id="waiting"></p>`;
}

function duelView(m) {
  const res = m.status === 'result';
  Backdrop.set('dark');
  const side = (s) => {
    let cls = 'side';
    if (res) cls += m.winners.includes(s.key) ? ' win' : ' lose';
    else if (L.picks.has(s.key)) cls += ' sel';
    return `
    <div class="${cls}" data-key="${h(s.key)}" ${res ? '' : 'data-pick="1"'} style="--img:url('${img(s.cover).replace(/'/g, '%27')}')">
      ${m.special === 'barrage' ? `<div class="side-tag">${s.key === m.songs[1].key ? 'Repêché' : '2e d\u2019un autre podium'}</div>` : ''}
      <div class="art"><img src="${img(s.cover)}" alt="" onerror="this.src='${PH}'" />${res ? '' : `<button class="side-play" data-play="${h(s.key)}" aria-label="Réécouter">▶</button>`}</div>
      <div class="t">${h(s.title)}</div>
      <div class="a">${h(s.artist)}</div>
      ${res && !S.solo ? `<div class="dim small" style="margin-top:8px">${Math.floor(m.tally[s.key] || 0)} vote${Math.floor(m.tally[s.key] || 0) > 1 ? 's' : ''}</div>` : ''}
    </div>`;
  };
  const [a, b] = m.songs;
  return `
  ${res ? `${m.randomTie ? '<p class="notice">Égalité parfaite : tirage au sort.</p>' : ''}` : m.tiebreak ? '<p class="notice">Égalité. On revote.</p>' : ''}
  <section class="duel">${side(a)}<div class="vs">VS</div>${side(b)}</section>
  ${res ? '<div class="result-line"><div id="cd"></div></div>' : `<p class="duel-note" id="pickCount"></p>`}
  <p class="waiting" id="waiting" style="text-align:center"></p>`;
}

function bracketView() {
  const cur = S.bracket.length - 1;
  return `
  <section class="bracket-wrap">
    <h2 class="h2" style="margin-bottom:18px">Tableau final</h2>
    <div class="bracket">
      ${S.bracket.map((r, ri) => `
        <div class="bround"><h4>${h(r.name)}</h4><div class="bcol">
          ${r.duels.map((d, di) => `
            <div class="bduel ${S.phase === 'playing' && ri === cur && di === S.round.matchIndex ? 'now' : ''}">
              ${[d.a, d.b].map((s) => `<div class="bline ${d.winner ? (d.winner === s.key ? 'w' : 'l') : ''}"><img src="${img(s.cover)}" alt="" onerror="this.src='${PH}'"/><span class="ellipsis">${h(s.title)}</span></div>`).join('')}
            </div>`).join('')}
        </div></div>`).join('')}
    </div>
  </section>`;
}

const canHover = () => matchMedia('(hover: hover)').matches;
// les mots changent selon l'appareil : « clique / survole » à la souris, « touche » au doigt
const W = () => canHover()
  ? { tap: 'Clique', tapl: 'clique', retap: 'reclique', see: 'Survole', seel: 'survole' }
  : { tap: 'Touche', tapl: 'touche', retap: 'retouche', see: 'Touche', seel: 'touche' };
// après un rafraîchissement de l'écran, la souris « entre » dans un son sans avoir bougé :
// on ne rejoue le son que si la souris a vraiment bougé depuis
document.addEventListener('mousemove', () => { L.mouseMoved = true; }, { passive: true });

function bindGame(m) {
  if (L.stage === 'reel') {
    // le passage au son suivant se fait au toucher n'importe où (voir « pointerdown » plus haut)
    const tv = document.getElementById('toVote');
    if (tv) tv.onclick = goVote;
    return;
  }
  $app.querySelectorAll('[data-key]').forEach((el) => {
    const k = el.dataset.key;
    el.addEventListener('mouseenter', () => {
      if (!canHover() || !L.mouseMoved) return;
      // vote envoyé ou résultat affiché : on ne rejoue plus les sons au survol
      if (L.submitted || (S.match && S.match.status !== 'voting')) return;
      unmask(el);
      if (Player.curKey === k) return; // déjà en train de jouer : on ne relance pas
      Player.play(k);
      if (el.dataset.cover) Backdrop.set(el.dataset.cover);
    });
    el.addEventListener('mouseleave', () => { if (Player.curKey === k && canHover()) Player.stop(); });
    if (el.dataset.pick) el.addEventListener('click', (e) => {
      if (e.target.closest('[data-play]') || e.target.closest('[data-joker]')) return;
      // au doigt, un son caché se découvre (et s'écoute) au premier toucher, et se choisit au deuxième
      if (!canHover() && el.classList.contains('masked')) {
        unmask(el);
        if (!L.submitted && S.match && S.match.status === 'voting') {
          Player.play(k, 15000);
          if (el.dataset.cover) Backdrop.set(el.dataset.cover);
        }
        return;
      }
      unmask(el);
      togglePick(k);
    });
  });
  $app.querySelectorAll('[data-play]').forEach((b) => (b.onclick = (e) => {
    e.stopPropagation();
    const k = b.dataset.play;
    const tile = b.closest('[data-cover]');
    if (tile) unmask(tile);
    if (tile && tile.dataset.cover) Backdrop.set(tile.dataset.cover);
    Player.curKey === k ? Player.stop() : Player.play(k, 15000);
  }));
  $app.querySelectorAll('[data-joker]').forEach((b) => (b.onclick = async (e) => {
    e.stopPropagation();
    const k = b.dataset.joker;
    if (L.jokerArm !== k) {
      L.jokerArm = k;
      clearTimeout(L.jokerTimer);
      L.jokerTimer = setTimeout(() => { L.jokerArm = null; if (S && S.phase === 'playing') renderGame(); }, 3000);
      return renderGame();
    }
    L.jokerArm = null;
    clearTimeout(L.jokerTimer);
    const r = await call('joker', { key: k });
    if (r.error) toast(r.error, 'error');
  }));
  const sub = document.getElementById('submit');
  if (sub) sub.onclick = submitVote;
  if (L.stage === 'result') runResultLine();
}

function sendDraft() {
  clearTimeout(L.draftT);
  L.draftT = setTimeout(() => { if (S && S.match) call('pick', { matchId: S.match.id, picks: [...L.picks] }); }, 120);
}

function togglePick(k) {
  const m = S.match;
  if (L.submitted) {
    // on modifie son vote : il est vraiment retiré côté serveur (sinon le résultat partirait quand même)
    L.submitted = false;
    call('unvote', { matchId: m.id });
  }
  if (L.picks.has(k)) L.picks.delete(k);
  else {
    if (needPicks(m) === 1) L.picks.clear();
    else if (L.picks.size >= needPicks(m)) return toast(m.podium ? `Ton podium est complet : ${W().retap} sur un son pour le retirer` : `Tu as déjà choisi ${needPicks(m)} sons, retire-en un d'abord`);
    L.picks.add(k);
    const el = $app.querySelector(`[data-key="${CSS.escape(k)}"] .art`);
    Fx.pop(el, 1.06);
    if (S.round.stage !== 'duel') Sfx.lock();
  }
  sendDraft();
  // Duel : un clic suffit pour voter
  if (S.round.stage === 'duel' && m.slots === 1 && L.picks.size === 1) {
    $app.querySelectorAll('.side[data-pick]').forEach((el) => el.classList.toggle('sel', L.picks.has(el.dataset.key)));
    return submitVote();
  }
  updateDynamic();
}

async function submitVote() {
  const m = S.match;
  if (L.picks.size !== needPicks(m)) return toast(m.podium ? `Classe ${needPicks(m)} sons` : `Choisis ${needPicks(m)} son${needPicks(m) > 1 ? 's' : ''}`);
  L.submitted = true;
  Player.stop();
  Fx.burst(S.round.stage === 'duel' ? $app.querySelector('.side.sel .art') : document.getElementById('submit'), ['#fff', '#ffd166'], 20);
  updateDynamic();
  const r = await call('vote', { matchId: m.id, picks: [...L.picks] });
  if (r.error) { L.submitted = false; toast(r.error, 'error'); updateDynamic(); }
}

function runResultLine() {
  const cd = document.getElementById('cd');
  if (!cd) return;
  const total = Math.max(1, L.resultMs || 1);
  cd.style.transition = 'none';
  cd.style.width = '100%';
  requestAnimationFrame(() => requestAnimationFrame(() => {
    cd.style.transition = `width ${total}ms linear`;
    cd.style.width = '0%';
  }));
}

function updateDynamic() {
  const m = S.match;
  if (!m) return;
  const v = document.getElementById('voters');
  if (v) v.innerHTML = S.players.filter((p) => p.connected).map((p) =>
    `<div class="voter ${m.voted.includes(p.id) ? 'done' : ''}" style="--c:${p.color}" title="${h(p.name)}${m.voted.includes(p.id) ? ' a voté' : ''}">${initial(p.name)}</div>`).join('');
  $app.querySelectorAll('.tile[data-pick]').forEach((el) => el.classList.toggle('sel', L.picks.has(el.dataset.key)));
  if (m.podium && m.status === 'voting') {
    // rang 1, 2, 3 dans l'ordre des clics
    const order = [...L.picks];
    $app.querySelectorAll('[data-check]').forEach((el) => {
      const i = order.indexOf(el.dataset.check);
      el.textContent = i >= 0 ? String(i + 1) : '';
      el.dataset.rank = i >= 0 ? String(i + 1) : '';
    });
  }
  const duel = S.round.stage === 'duel';
  const pc = document.getElementById('pickCount');
  if (pc) pc.innerHTML = duel
    ? (L.submitted ? 'Vote envoyé. Tu peux encore changer d’avis.' : (canHover() ? 'Clique sur ton son préféré. Survole pour réécouter.' : 'Touche ton son préféré. ▶ pour réécouter.'))
    : m.podium
    ? `${L.picks.size}/${needPicks(m)}<small>${L.picks.size >= needPicks(m) ? 'Podium complet' : `Choisis ton ${RANK_TXT[L.picks.size]}`}</small>`
    : `${L.picks.size}/${needPicks(m)}<small class="hover-hint">${canHover() ? 'Survole un son pour le réécouter' : '▶ pour réécouter un son'}</small>`;
  const sub = document.getElementById('submit');
  if (sub) {
    sub.disabled = L.picks.size !== needPicks(m) || L.submitted;
    sub.textContent = L.submitted ? 'Vote envoyé' : 'Valider';
  }
  const w = document.getElementById('waiting');
  if (w) {
    const active = S.players.filter((p) => p.connected).length;
    w.textContent = m.status !== 'voting' || S.solo ? ''
      : m.closingMs ? `Tout le monde a validé : résultat dans quelques secondes. ${W().tap} un son pour changer d'avis.`
      : L.submitted ? `En attente des autres, ${m.voted.length} vote${m.voted.length > 1 ? 's' : ''} sur ${active}. Tu peux encore changer d'avis.` : '';
  }
  // pastilles des joueurs sur les sons qu'ils choisissent (même avant de valider)
  if (!alone() && m.status === 'voting') {
    const picks = m.picks || {};
    $app.querySelectorAll('[data-pickers]').forEach((el) => {
      const k = el.dataset.pickers;
      el.innerHTML = S.players.filter((p) => p.connected && (picks[p.id] || []).includes(k)).map((p) => {
        const r = m.podium ? (picks[p.id] || []).indexOf(k) : -1;
        const col = p.color;
        return `<i class="${m.voted.includes(p.id) ? 'ok' : ''} ${r >= 0 ? 'medal-pick' : ''}" style="--c:${col}" title="${h(p.name)}${r >= 0 ? ' : ' + RANK_TXT[r] : ''}${m.voted.includes(p.id) ? ' (validé)' : ''}">${initial(p.name)}</i>`;
      }).join('');
    });
    $app.querySelectorAll('.side[data-key]').forEach((el) => {
      let box = el.querySelector('.pickers');
      if (!box) { box = document.createElement('span'); box.className = 'pickers side-pickers'; el.querySelector('.art').appendChild(box); }
      const k = el.dataset.key;
      box.innerHTML = S.players.filter((p) => p.connected && (picks[p.id] || []).includes(k)).map((p) =>
        `<i class="${m.voted.includes(p.id) ? 'ok' : ''}" style="--c:${p.color}" title="${h(p.name)}">${initial(p.name)}</i>`).join('');
    });
  }
}

function unmask(el) {
  if (!el.classList.contains('masked')) return;
  el.classList.remove('masked');
  (L.unmasked = L.unmasked || new Set()).add(el.dataset.key);
}

// Défilement : seul le maître du jeu fait avancer, pour que tout le monde réagisse en même temps
function nextReel() {
  if (L.stage !== 'reel') return;
  if (!isHost()) { if (!L.hostHintShown) { L.hostHintShown = true; toast("C'est le maître du jeu qui fait défiler les sons"); } return; }
  const now = Date.now();
  if (now - (L.lastSkip || 0) < 250) return; // double toucher involontaire
  L.lastSkip = now;
  // on lance le son suivant tout de suite, sans attendre la réponse du serveur
  const m = S.match;
  const next = m && m.songs[L.reelIdx + 1];
  if (next) Player.play(next.key, 5000);
  call('reveal', { action: 'next' });
}
function goVote() {
  if (!isHost()) return;
  call('reveal', { action: 'vote' });
}

// Clavier : Espace ou flèche droite = son suivant, Entrée = valider
document.addEventListener('keydown', (e) => {
  if (!S || S.phase !== 'playing' || e.target.tagName === 'INPUT') return;
  if (L.stage === 'reel' && (e.key === ' ' || e.key === 'ArrowRight')) { e.preventDefault(); nextReel(); }
  else if (L.stage === 'vote' && e.key === 'Enter' && S.match.status === 'voting') submitVote();
});

// ---------- Fin ----------
function renderEnd() {
  const c = S.champion;
  Backdrop.set(c.cover);
  const owners = c.owners.map(playerById).filter(Boolean);
  const short = (c.title || '').length <= 14;
  $app.innerHTML = `
  <section class="end-hero">
    <div class="art"><img src="${img(c.cover)}" alt="" onerror="this.src='${PH}'" /></div>
    <div>
      <p class="kicker">${S.solo ? 'Ton son numéro un' : 'Votre son numéro un'}</p>
      <h1 class="${short ? 'mega' : 'big'} title">${h(c.title)}</h1>
      <p class="artist">${h(c.artist)}</p>
      ${S.solo || S.preset ? '' : `<p class="from"><span class="dim">Il venait de la playlist de </span>${owners.map((p) => `<span class="who" style="--c:${p.color}"><i></i>${h(p.name)}</span>`).join('')}</p>`}
      <div class="end-actions">
        <button class="pill" id="share">Partager</button>
        <button class="pill ghost" id="replay2" aria-label="Pause">❚❚<span class="lbl"> Pause</span></button>
        ${isHost() ? '<button class="pill" id="again">Rejouer</button>' : '<span class="dim">Le maître du jeu peut relancer une partie.</span>'}
        <button class="pill ghost" id="quit">Accueil</button>
      </div>
    </div>
  </section>
  <section class="end-body">
    ${S.solo || S.preset ? '' : `<div>
      <h2 class="h2">Meilleur DJ</h2>
      <p class="help">1 point par son qualifié en poule, 2 par duel gagné, 5 pour le vainqueur.</p>
      <ol class="scores">${S.scores.map((p, i) => `<li><span class="rk">${i + 1}</span><b>${h(p.name)}</b><span class="pts">${p.score}</span></li>`).join('')}</ol>
    </div>`}
    <div style="${S.solo || S.preset ? 'grid-column:1/-1' : ''}">
      <h2 class="h2">${S.solo || S.preset ? 'Classement final' : 'Classement final, et de qui venait chaque son'}</h2>
      <ol class="reveal ranking">${S.reveal.map((s) => `<li><span class="rank">${s.rank}</span><img src="${img(s.cover)}" alt="" onerror="this.src='${PH}'"/><div class="meta"><div class="ellipsis" style="font-weight:700">${h(s.title)}</div><div class="ellipsis dim">${h(s.artist)}${S.solo ? '' : ` · ${s.votes} vote${s.votes > 1 ? 's' : ''}`}</div></div>
        ${S.solo || S.preset ? '' : `<span class="dots">${s.owners.map(playerById).filter(Boolean).map((p) => `<i style="--c:${p.color}" title="${h(p.name)}"></i>`).join('')}</span>`}</li>`).join('')}</ol>
    </div>
  </section>
  <section class="end-global">
    <hr />
    <h2 class="h2">Classement des joueurs</h2>
    <p class="help">Bientôt : le classement moyen de tous les joueurs de HitVersus, pour comparer avec le tien.</p>
  </section>`;
  document.getElementById('share').onclick = shareImage;
  // la musique du vainqueur se lance toute seule, avec un bouton pause
  const btn = document.getElementById('replay2');
  const label = () => {
    const on = Player.curKey === c.key;
    btn.innerHTML = on ? '❚❚<span class="lbl"> Pause</span>' : '▶<span class="lbl"> Écouter</span>';
    btn.setAttribute('aria-label', on ? 'Pause' : 'Écouter');
  };
  const playChamp = () => { Player.play(c.key, 30000, () => label(), 0); label(); };
  btn.onclick = () => { if (Player.curKey === c.key) { Player.stop(); label(); } else playChamp(); };
  const again = document.getElementById('again');
  if (again) again.onclick = () => call('lobby');
  const rp = document.getElementById('replay');
  if (rp) rp.onclick = () => replay(rp);
  const quit = document.getElementById('quit');
  if (quit) quit.onclick = () => leave();
  if (L.confettiFor !== c.key) { L.confettiFor = c.key; confetti(); Sfx.win(); playChamp(); }
  else label();
}

function confetti() {
  const colors = ['#ffffff', '#ffd166', '#7dffb2', '#ff5c8a', '#8fd3ff'];
  for (let i = 0; i < 90; i++) {
    const d = document.createElement('div');
    d.className = 'confetti';
    d.style.left = Math.random() * 100 + 'vw';
    d.style.background = colors[i % colors.length];
    d.style.animationDuration = 2.5 + Math.random() * 2.5 + 's';
    d.style.animationDelay = Math.random() * 0.8 + 's';
    d.style.transform = `rotate(${Math.random() * 360}deg)`;
    document.body.appendChild(d);
    setTimeout(() => d.remove(), 6000);
  }
}

// ---------- Image partageable ----------
function loadImg(u) {
  return new Promise((res) => {
    const i = new Image();
    i.crossOrigin = 'anonymous';
    i.onload = () => res(i);
    i.onerror = () => res(null);
    i.src = !u ? PH : /^https?:/.test(u) ? '/api/img?u=' + encodeURIComponent(u) : u;
  });
}
function roundRect(ctx, x, y, w, h2, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h2, r);
  ctx.arcTo(x + w, y + h2, x, y + h2, r);
  ctx.arcTo(x, y + h2, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function fitText(ctx, text, max, size, font) {
  let s = size;
  do { ctx.font = `${font} ${s}px "Bricolage Grotesque", sans-serif`; s -= 2; } while (ctx.measureText(text).width > max && s > 20);
  let t = text;
  while (ctx.measureText(t).width > max && t.length > 3) t = t.slice(0, -2);
  return t === text ? t : t + '…';
}
// Sujet du tournoi pour l'image : l'artiste (ou le tournoi tout prêt) mis en avant en haut
const mainArtist = (a) => (a || '').split(/,| feat\.? | ft\.? | & | x | avec /i)[0].trim();
function tourneySubject() {
  const pre = S.preset && S.preset.name;
  if (pre && /^Bracket du jour : /.test(pre)) return { kicker: 'Bracket du jour', title: pre.replace(/^Bracket du jour : /, ''), artist: pre.replace(/^Bracket du jour : /, '') };
  const counts = new Map();
  for (const x of S.reveal) { const a = mainArtist(x.artist); counts.set(a, (counts.get(a) || 0) + 1); }
  const [top, n] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0] || ['', 0];
  if (top && n >= S.reveal.length * 0.5) return { kicker: pre ? pre : 'Le classement', title: top, artist: top };
  if (pre) return { kicker: 'Tournoi', title: pre, artist: null };
  if (!S.solo) return { kicker: 'Le classement de', title: S.players.map((p) => p.name).join(' & '), artist: null, byTitle: true };
  return { kicker: 'Mon classement', title: 'Mon top 10', artist: null, byTitle: true };
}
function wrapLines(ctx, text, max, maxLines) {
  const words = String(text || '').split(/\s+/);
  const lines = [];
  let cur = '';
  for (const w of words) {
    const t = cur ? cur + ' ' + w : w;
    if (ctx.measureText(t).width <= max || !cur) cur = t;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    const keep = lines.slice(0, maxLines);
    let last = keep[maxLines - 1] + ' ' + lines.slice(maxLines).join(' ');
    while (ctx.measureText(last + '…').width > max && last.length > 3) last = last.slice(0, -1);
    keep[maxLines - 1] = last.trim() + '…';
    return keep;
  }
  return lines.map((l) => { let t = l; while (ctx.measureText(t).width > max && t.length > 3) t = t.slice(0, -1); return t === l ? t : t + '…'; });
}
async function drawCover(ctx, url, x, y, size, r) {
  const im = await loadImg(url);
  ctx.save(); roundRect(ctx, x, y, size, size, r); ctx.clip();
  ctx.fillStyle = '#222'; ctx.fillRect(x, y, size, size);
  if (im) ctx.drawImage(im, x, y, size, size);
  ctx.restore();
}
async function shareImage() {
  const btn = document.getElementById('share');
  btn.disabled = true;
  try {
    await document.fonts.ready;
    const W = 1080, H = 1350, X = 72;
    const FONT = '"Bricolage Grotesque", sans-serif';
    const RANK_C = ['#ffd166', '#e4e8ef', '#e0975a'];
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d');
    const c = S.champion;
    const subj = tourneySubject();

    // Fond : la pochette du vainqueur, floutée et assombrie
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    const bg = await loadImg(c.cover);
    if (bg) {
      ctx.save(); ctx.filter = 'blur(90px) saturate(1.7) brightness(0.75)';
      ctx.drawImage(bg, -250, -250, W + 500, H + 500); ctx.restore();
    }
    const sh = ctx.createLinearGradient(0, 0, 0, H);
    sh.addColorStop(0, 'rgba(0,0,0,.35)'); sh.addColorStop(0.45, 'rgba(0,0,0,.45)'); sh.addColorStop(1, 'rgba(0,0,0,.9)');
    ctx.fillStyle = sh; ctx.fillRect(0, 0, W, H);

    // En-tête : marque + nombre de sons
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left'; ctx.fillStyle = '#fff';
    ctx.font = `900 34px ${FONT}`;
    ctx.fillText('hitversus', X, 92);
    ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(255,255,255,.6)';
    ctx.font = `600 24px ${FONT}`;
    ctx.fillText(`${S.stats.poolSize} sons en compétition`, W - X, 90);

    // L'artiste / le tournoi, en très grand
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffd166';
    ctx.font = `700 28px ${FONT}`;
    ctx.fillText(subj.kicker, X, 178);
    ctx.fillStyle = '#fff';
    ctx.font = `900 120px ${FONT}`;
    let size = 132;
    do { size -= 6; ctx.font = `900 ${size}px ${FONT}`; } while (ctx.measureText(subj.title).width > W - 2 * X && size > 54);
    ctx.fillText(fitText(ctx, subj.title, W - 2 * X, size, '900'), X - 4, 178 + size * 0.95);
    let y = 178 + size * 0.95 + 46;
    ctx.fillStyle = 'rgba(255,255,255,.62)';
    ctx.font = `500 26px ${FONT}`;
    ctx.fillText(subj.byTitle ? `Le tournoi de playlists, ${S.stats.poolSize} sons` : S.solo ? 'Tournoi solo' : 'Classé par ' + S.players.map((p) => p.name).join(', '), X, y);

    // Numéro 1 : grande pochette + gros chiffre
    y += 40;
    const cs = 380;
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.7)'; ctx.shadowBlur = 70; ctx.shadowOffsetY = 20;
    roundRect(ctx, X, y, cs, cs, 14); ctx.fillStyle = '#222'; ctx.fill(); ctx.restore();
    await drawCover(ctx, c.cover, X, y, cs, 14);
    const tx = X + cs + 44, tw = W - X - tx;
    ctx.fillStyle = RANK_C[0];
    ctx.font = `900 190px ${FONT}`;
    ctx.fillText('1', tx - 8, y + 160);
    ctx.fillStyle = '#fff';
    ctx.font = `800 54px ${FONT}`;
    const tl = wrapLines(ctx, c.title, tw, 3);
    tl.forEach((l, i) => ctx.fillText(l, tx, y + 238 + i * 58));
    if (!subj.artist || mainArtist(c.artist) !== subj.artist) {
      ctx.fillStyle = 'rgba(255,255,255,.65)';
      ctx.font = `500 28px ${FONT}`;
      ctx.fillText(fitText(ctx, c.artist, tw, 28, '500'), tx, y + 238 + tl.length * 58 + 10);
    }

    // De 2 à 11 : deux colonnes numérotées
    const rest = S.reveal.slice(1, 11);
    const top0 = y + cs + 56, rowH = (H - 70 - top0) / 5, colW = (W - 2 * X - 40) / 2;
    for (let i = 0; i < rest.length; i++) {
      const s = rest[i];
      const col = i < 5 ? 0 : 1, row = i % 5;
      const x = X + col * (colW + 40), ry = top0 + row * rowH;
      const cov = Math.min(84, rowH - 14);
      ctx.textAlign = 'right';
      ctx.fillStyle = RANK_C[s.rank - 1] || 'rgba(255,255,255,.85)';
      ctx.font = `900 44px ${FONT}`;
      ctx.fillText(String(s.rank), x + 54, ry + cov / 2 + 16);
      ctx.textAlign = 'left';
      await drawCover(ctx, s.cover, x + 70, ry, cov, 8);
      const lx = x + 70 + cov + 18, lw = colW - (70 + cov + 18);
      const showArtist = !subj.artist || mainArtist(s.artist) !== subj.artist;
      ctx.fillStyle = '#fff';
      ctx.font = `700 26px ${FONT}`;
      ctx.fillText(fitText(ctx, s.title, lw, 26, '700'), lx, ry + cov / 2 + (showArtist ? -2 : 9));
      if (showArtist) {
        ctx.fillStyle = 'rgba(255,255,255,.55)';
        ctx.font = `500 20px ${FONT}`;
        ctx.fillText(fitText(ctx, s.artist, lw, 20, '500'), lx, ry + cov / 2 + 28);
      }
    }

    // Pied de page
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,255,255,.45)';
    ctx.font = `500 22px ${FONT}`;
    ctx.fillText('hitversus.com', W / 2, H - 30);

    const blob = await new Promise((r) => cv.toBlob(r, 'image/png'));
    const file = new File([blob], 'hitversus-vainqueur.png', { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] }) && matchMedia('(hover: none)').matches) {
      await navigator.share({ files: [file], title: 'HitVersus', text: `${subj.title} : notre n°1, ${c.title}` }).catch(() => {});
    } else {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'hitversus-vainqueur.png';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      toast('Image téléchargée');
    }
  } catch (e) {
    toast("Impossible de créer l'image", 'error');
  }
  btn.disabled = false;
}

// Carte à partager (story) des autres jeux : un gros résultat, la liste, et l'adresse du site
async function shareCard({ kicker, big, sub, rows = [], foot, text, path }) {
  try {
    await document.fonts.ready;
    const W = 1080, H = 1920, X = 84, FONT = '"Bricolage Grotesque", sans-serif';
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    const bg = await loadImg((rows.find((r) => r.cover) || {}).cover);
    if (bg && rows.some((r) => r.cover)) { ctx.save(); ctx.filter = 'blur(110px) saturate(1.7) brightness(0.8)'; ctx.drawImage(bg, -500, -200, W + 1000, H + 400); ctx.restore(); }
    else for (const [x, y, r, c] of [[200, 500, 800, '#ff2e63'], [900, 1400, 900, '#3d2bff'], [850, 250, 600, '#ff9e1b']]) { const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, c + 'aa'); g.addColorStop(1, c + '00'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
    const sh = ctx.createLinearGradient(0, 0, 0, H);
    sh.addColorStop(0, 'rgba(0,0,0,.35)'); sh.addColorStop(1, 'rgba(0,0,0,.82)');
    ctx.fillStyle = sh; ctx.fillRect(0, 0, W, H);
    ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
    // les stories couvrent le haut et le bas : tout tient entre 220 et 1660
    ctx.fillStyle = '#ffd166'; ctx.font = `700 42px ${FONT}`; ctx.fillText(fitText(ctx, kicker, W - 2 * X, 42, '700'), X, 270);
    let size = 190;
    do { size -= 6; ctx.font = `900 ${size}px ${FONT}`; } while (ctx.measureText(big).width > W - 2 * X && size > 60);
    ctx.fillStyle = '#fff'; ctx.fillText(fitText(ctx, big, W - 2 * X, size, '900'), X - 6, 280 + size);
    let y = 280 + size + 62;
    ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.fillText(fitText(ctx, sub || '', W - 2 * X, 40, '500'), X, y);
    y += 60;
    const n = Math.max(1, rows.length), rh = Math.min(104, (1470 - y) / n), cs = rh - 18;
    for (const r of rows) {
      let x = X;
      if (r.rank) { ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.font = `900 ${Math.round(cs * 0.62)}px ${FONT}`; ctx.fillText(String(r.rank), x, y + cs * 0.72); x += 74; }
      if (r.cover) { await drawCover(ctx, r.cover, x, y, cs, 12); x += cs + 24; }
      let right = W - X;
      if (r.tag) { ctx.textAlign = 'right'; ctx.fillStyle = r.good ? '#7dffb2' : 'rgba(255,255,255,.55)'; ctx.font = `800 34px ${FONT}`; ctx.fillText(r.tag, right, y + cs / 2 + 12); right -= ctx.measureText(r.tag).width + 24; ctx.textAlign = 'left'; }
      ctx.fillStyle = '#fff';
      ctx.fillText(fitText(ctx, r.title || '', right - x, 36, '700'), x, y + cs / 2 + (r.artist ? -2 : 12));
      if (r.artist) { ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.fillText(fitText(ctx, r.artist, right - x, 27, '500'), x, y + cs / 2 + 34); }
      y += rh;
    }
    ctx.textAlign = 'center'; ctx.fillStyle = '#fff';
    ctx.fillText(fitText(ctx, foot || '', W - 2 * X, 50, '800'), W / 2, 1572);
    ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.font = `700 40px ${FONT}`; ctx.fillText('hitversus.com', W / 2, 1636);
    const blob = await new Promise((r) => cv.toBlob(r, 'image/png'));
    const file = new File([blob], 'hitversus.png', { type: 'image/png' }), url = location.origin + (path || '/');
    if (navigator.canShare && navigator.canShare({ files: [file] }) && matchMedia('(hover: none)').matches) {
      await navigator.share({ files: [file], title: 'HitVersus', text: `${text || ''} ${url}` }).catch(() => {});
    } else {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = 'hitversus.png'; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      toast('Image téléchargée');
    }
  } catch { toast("Impossible de créer l'image", 'error'); }
}

// premier affichage une fois modes.js chargé (écrans des autres jeux)
window.addEventListener('DOMContentLoaded', () => render());

// Pas de glisser-déposer des pochettes (évite les images « fantômes » quand on clique en bougeant)
document.addEventListener('dragstart', (e) => { if (e.target && e.target.tagName === 'IMG') e.preventDefault(); });
