'use strict';
// Discographie d'un artiste, lue sur Deezer par le navigateur du maître du jeu (jeu « Vrai fan »).
// On garde les vrais albums studio : une seule édition par album, sans live, best of ni remix.
const Disco = {
  // 45 requêtes par tranche de 5 s au plus (Deezer en accepte 50)
  stamps: [],
  async get(url) {
    for (;;) {
      const now = Date.now();
      this.stamps = this.stamps.filter((t) => now - t < 5200);
      if (this.stamps.length < 45) { this.stamps.push(now); break; }
      await new Promise((ok) => setTimeout(ok, 5250 - (now - this.stamps[0])));
    }
    return Deezer.jsonp('https://api.deezer.com/' + url);
  },
  norm: (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, ' et ').replace(/\$/g, 's').replace(/['’`.]/g, '').replace(/[^a-z0-9]+/g, ' ').trim(),
  // titre d'album sans la mention d'édition : « NI (Extension) » donne « NI »
  bare: (t) => {
    const s = String(t || '').replace(/\s*[([][^)\]]*[)\]]/g, ' ').replace(/\s[-–:]\s.*$/, '').replace(/\s+((l['’])?[ée]dition|r[ée]{1,2}dition|deluxe|collector|bonus|extended|expanded|remaster(ed)?|version|extension|reloaded)\b.*$/i, '').replace(/\s*[:,–-]\s*$/, '').replace(/\s+/g, ' ').trim();
    return s || String(t || '').trim();
  },
  junkAlbum: /\b(live|en concert|au (stade|parc|palais|z[ée]nith)|parc des princes|stade de france|bercy|olympia|v[ée]lodrome|symphonique|symphonic|orchestra|best of|greatest|\w* ?hits|[ée]xitos|singles?|number ones|le concert|music (from|inspired)|reasons why|top gun|hunger games|shang-chi|iron man|coffret|\d+ titres|le tour de la question|anthologie|anthology|int[ée]grale|essentiel(le)?s?|essentials?|collection|compil\w*|raret[ée]s|rarities|b-sides|remix(es|ed)?|rmx|instrumentals?|instrumentaux|a cappella|acapella|acoustic|acoustique|drumless|karaok[ée]|commentary|soundtrack|bande originale|unplugged|sessions?|demos?|anniversary|anniversaire|mixtape vol|tour (19|20)\d\d)\b/i,
  junkTrack: /\b(live|remix(es)?|rmx|instrumental|a cappella|acoustic|acoustique|karaok[ée]|commentary|radio edit|sped up|slowed|interlude|skit|remaster(ed)? version)\b/i,
  groups(list, artistName) {
    const me = this.norm(artistName), by = new Map();
    for (const a of list) {
      if (a.record_type !== 'album' || this.junkAlbum.test(a.title)) continue;
      const base = this.bare(a.title), k = this.norm(base).replace(/ /g, '');
      if (!k || k === me.replace(/ /g, '')) continue; // album qui porte le nom de l'artiste : rien à deviner
      if (!by.has(k)) by.set(k, { title: base, key: k, words: this.norm(base), all: [] });
      by.get(k).all.push(a);
    }
    let l = [...by.values()];
    // « OK Computer OKNOTOK 1997 2017 » est une réédition de « OK Computer »
    l = l.filter((g) => {
      const p = l.find((o) => o !== g && o.words.length >= 9 && o.words.includes(' ') && g.words.startsWith(o.words + ' ') && !/^(vol(ume)?|part|pt|tome|chapitre|saison|[ivx]+$|\d{1,2}$)/.test(g.words.slice(o.words.length + 1)));
      if (p) p.all.push(...g.all);
      return !p;
    });
    return l.map((g) => {
      const plain = (a) => (this.norm(a.title).replace(/ /g, '') === g.key ? 0 : 1);
      const sorted = [...g.all].sort((a, b) => plain(a) - plain(b) || String(a.release_date).localeCompare(b.release_date) || (b.fans || 0) - (a.fans || 0));
      const a = sorted[0];
      return { id: a.id, title: g.title, cover: a.cover_big || a.cover_medium, fans: Math.max(...g.all.map((x) => x.fans || 0)), year: Math.min(...g.all.map((x) => parseInt(x.release_date, 10) || 9999)) };
    }).sort((a, b) => b.fans - a.fans);
  },
  // année de l'enregistrement, lue dans le code ISRC : Deezer donne parfois la date d'une ressortie
  isrcYear(tracks) {
    const n = {};
    for (const t of tracks) { const m = /^[A-Z]{2}[A-Z0-9]{3}(\d\d)\d{5}$/i.exec(t.isrc || ''); if (m) { const y = +m[1] > 40 ? 1900 + +m[1] : 2000 + +m[1]; n[y] = (n[y] || 0) + 1; } }
    const top = Object.entries(n).sort((a, b) => b[1] - a[1])[0];
    return top && top[1] >= tracks.length / 2 ? +top[0] : null;
  },
  // l'année n'est montrée que si on en est sûr
  year: (y, isrc) => (y < 2000 || (isrc && Math.abs(y - isrc) <= 1) ? y : isrc && isrc < y && isrc >= 2003 ? isrc : null),
  feat: /[([]\s*(?:feat|ft|featuring|avec|with)\.?\s+([^)\]]+)[)\]]/i,
  cleanTitle(t) {
    const s = String(t || '').replace(this.feat, ' ').replace(/\s(feat|ft)\.\s.*$/i, ' ').replace(/\s*[([](bonus( track)?|explicit|remaster[^)\]]*|[^)\]]*version|album[^)\]]*)[)\]]/gi, ' ').replace(/\s+/g, ' ').trim();
    return s || String(t || '').trim();
  },
  cats: new Map(), // id artiste -> catalogue en cours de lecture
  know: new Map(), // id du son -> ses artistes (ne change pas, gardé d'une partie à l'autre)
  cat(artist) {
    const id = String(artist.id), old = this.cats.get(id);
    if (old && Date.now() - old.at > 8 * 60 * 1000) this.cats.delete(id); // les liens d'extraits expirent
    if (!this.cats.has(id)) {
      const p = (async () => {
        const [r, top] = await Promise.all([this.get(`artist/${id}/albums?limit=300`), this.get(`artist/${id}/top?limit=100`).catch(() => ({}))]);
        const c = { artist, groups: this.groups(r.data || [], artist.name), albums: [], next: 0, busy: Promise.resolve() };
        for (const t of top.data || []) this.know.set(String(t.id), (t.contributors || []).map((x) => x.name));
        return c;
      })();
      p.at = Date.now();
      p.catch(() => this.cats.delete(id));
      this.cats.set(id, p);
      if (this.cats.size > 12) this.cats.delete(this.cats.keys().next().value);
    }
    return this.cats.get(id);
  },
  // les n albums les plus connus, avec leurs sons et leurs feats
  async albums(artist, n) {
    const c = await this.cat(artist);
    c.busy = c.busy.catch(() => {}).then(async () => {
      while (c.albums.length < n && c.next < c.groups.length) {
        const more = await Promise.all(c.groups.slice(c.next, c.next + n - c.albums.length).map((g) => this.album(c, g).catch(() => null)));
        c.next += more.length;
        c.albums.push(...more.filter(Boolean));
      }
    });
    await c.busy;
    return c.albums.slice(0, n);
  },
  async album(c, g) {
    const r = await this.get(`album/${g.id}/tracks?limit=60`);
    const me = this.norm(c.artist.name), seen = new Set();
    let tracks = (r.data || []).filter((t) => t.preview && !this.junkTrack.test(t.title)).map((t) => {
      const title = this.cleanTitle(t.title_short || t.title), named = (this.feat.exec(t.title) || [])[1];
      return { did: String(t.id), title, rank: t.rank || 0, preview: t.preview, isrc: t.isrc, named: named ? named.split(/,|&| et | and /i).map((x) => x.trim()) : [] };
    }).filter((t) => { const k = this.norm(t.title).replace(/ /g, ''); return k && !/^(intro|outro)$/.test(k) && !seen.has(k) && seen.add(k); });
    if (tracks.length < 6) return null;
    const year = this.year(g.year, this.isrcYear(tracks));
    // 18 sons au plus : on garde les plus connus, dans l'ordre de l'album
    if (tracks.length > 18) { const keep = new Set([...tracks].sort((a, b) => b.rank - a.rank).slice(0, 18)); tracks = tracks.filter((t) => keep.has(t)); }
    await Promise.all(tracks.map(async (t) => {
      let names = this.know.get(t.did);
      if (!names) { try { names = ((await this.get('track/' + t.did)).contributors || []).map((x) => x.name); this.know.set(t.did, names); } catch { names = []; } }
      const k = new Set([me]);
      t.feats = [...names, ...t.named].filter((x) => { const q = this.norm(x); return q && !k.has(q) && k.add(q); });
    }));
    // un nom présent sur presque tous les sons, c'est un album en duo, pas un feat
    const n = {};
    for (const t of tracks) for (const f of t.feats) n[this.norm(f)] = (n[this.norm(f)] || 0) + 1;
    for (const t of tracks) t.feats = t.feats.filter((f) => n[this.norm(f)] <= tracks.length * 0.6).slice(0, 3);
    return { id: String(g.id), title: g.title, cover: g.cover, year, tracks: tracks.map(({ did, title, rank, preview, feats }) => ({ did, title, rank, preview, feats })) };
  },
};
