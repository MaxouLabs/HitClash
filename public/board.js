'use strict';
// Classement en direct : panneau à droite sur PC, une ligne sous la barre de temps au téléphone (on la touche pour tout voir).
const BD_UNIT = () => (S && S.mode === 'feat' ? ['feat', 'feats'] : S && S.mode === 'plus' ? ['bonne', 'bonnes'] : ['pt', 'pts']);
const bdPts = (n) => `${n} ${BD_UNIT()[n > 1 ? 1 : 0]}`;
const bdRank = (n) => (n === 1 ? '1er' : n + 'e');

function boardRows(b) {
  if (!b.rows.length) return '<li class="bd-empty">Personne pour l’instant. Prends la première place !</li>';
  return b.rows.map((r) => (r.gap ? '<li class="bd-gap" data-b="gap"></li>'
    : `<li class="${r.me ? 'me' : ''} ${r.rank <= 3 ? 'top' : ''}" data-b="${h(r.id || r.rank)}"><span class="rk">${r.rank}</span><b class="ellipsis">${h(r.name)}</b><em>${r.score}</em></li>`)).join('');
}
const boardGoal = (b) => (b.rank === 1 ? (b.total > 1 ? 'Tu es en tête !' : 'Tu ouvres le classement') : b.ahead ? `Encore ${bdPts(b.ahead.gap)} pour passer ${h(b.ahead.name)}` : '');

// panneau complet (salon, fin de partie, colonne PC)
function boardPanel(b, title) {
  if (!b) return '';
  return `<aside class="bd"><h2 class="h2">${title || 'Classement ' + h(b.title)}</h2><ol class="bd-list">${boardRows(b)}</ol>
    ${b.live ? `<p class="bd-goal">${boardGoal(b)}</p>${b.best ? `<p class="dim small">Ton record : ${bdPts(b.best)}</p>` : ''}` : b.total > b.rows.length ? `<p class="dim small">${b.total} joueurs classés</p>` : ''}</aside>`;
}
// salon : à gauche sur PC ; sous le bouton « Lancer » au téléphone, pour qu'il reste visible
const boardLobby = (where) => (S.board ? `<div class="bd-lobby ${where}">${boardPanel(S.board)}<p class="help">${S.mode === 'seconde' ? 'Les 10 premiers sons comptent. ' : S.mode === 'fan' ? 'En solo, sur 3 albums. ' : 'En solo. '}Ton pseudo et ton meilleur score s’affichent dans ce classement public.</p></div>` : '');
// emplacements à mettre dans l'écran de jeu
const boardSlot = () => (S.board ? '<button class="bd-strip" id="bdStrip" type="button"></button>' : '');
const boardAside = () => (S.board ? `<div class="bd-side" id="bdSide">${boardPanel(S.board)}</div>` : '');

let bdPrev = null; // { key, rank } : pour voir qu'on vient de doubler quelqu'un
let bdSay = 0;
function boardLive() {
  const b = S && S.board, strip = document.getElementById('bdStrip'), side = document.getElementById('bdSide');
  if (!b || (!strip && !side)) return;
  const key = S.code + b.title;
  const up = bdPrev && bdPrev.key === key && b.rank < bdPrev.rank;
  if (side) {
    // les lignes glissent vers leur nouvelle place
    const old = {};
    side.querySelectorAll('[data-b]').forEach((el) => { old[el.dataset.b] = el.getBoundingClientRect().top; });
    side.innerHTML = boardPanel(b);
    if (up) side.querySelectorAll('[data-b]').forEach((el) => { const d = (old[el.dataset.b] ?? el.getBoundingClientRect().top + 60) - el.getBoundingClientRect().top; if (d) Fx.anim(el, [{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 520, easing: 'cubic-bezier(.2,.9,.3,1)' }); });
  }
  if (strip) {
    const i = b.rows.findIndex((r) => r.me), beaten = up && b.rows[i + 1] && !b.rows[i + 1].gap ? b.rows[i + 1].name : null;
    if (beaten) bdSay = Date.now() + 2200;
    if (beaten || Date.now() > bdSay) {
      strip.innerHTML = `<b>${bdRank(b.rank)}</b><span class="ellipsis">${beaten ? `Tu passes devant ${h(beaten)} !` : boardGoal(b)}</span><i>▾</i>`;
      strip.classList.toggle('hot', !!beaten);
      if (beaten) { Fx.pop(strip, 1.03); setTimeout(boardLive, 2300); }
    }
    strip.onclick = () => openBoard();
  }
  bdPrev = { key, rank: b.rank };
  const sheet = document.getElementById('bdSheet');
  if (sheet) sheet.querySelector('.bd-hold').innerHTML = boardPanel(b);
}
function openBoard() {
  if (document.getElementById('bdSheet')) return;
  const el = document.createElement('div');
  el.id = 'bdSheet';
  el.className = 'bd-sheet';
  el.innerHTML = `<div class="bd-card"><div class="bd-hold">${boardPanel(S.board)}</div><button class="pill" type="button">Fermer</button></div>`;
  const close = () => el.remove();
  el.onclick = (e) => { if (e.target === el || e.target.closest('.pill')) close(); };
  document.body.appendChild(el);
  Fx.anim(el.firstElementChild, [{ transform: 'translateY(100%)' }, { transform: 'none' }], { duration: 280, easing: 'cubic-bezier(.2,.8,.2,1)' });
}

// fin de partie : ma place, et si je viens de battre mon record
function boardEnd() {
  const b = S.board;
  if (!b) return '';
  const rec = b.game > b.before;
  const line = !b.rank ? 'Pas encore de score classé.' : rec ? (b.before ? `Nouveau record : ${bdPts(b.game)}, contre ${bdPts(b.before)} avant.` : `Tu entres au classement avec ${bdPts(b.game)}.`) : `Ton record reste ${bdPts(b.best)}.`;
  const next = b.ahead ? (b.ahead.gap > 1 ? ` ${h(b.ahead.name)} est ${bdPts(b.ahead.gap - 1)} devant.` : ` ${h(b.ahead.name)} a le même score, mais l’a fait avant.`) : '';
  return `<div class="bd-end"><h2 class="h2">${b.rank ? `${bdRank(b.rank)} du classement ${h(b.title)}` : `Classement ${h(b.title)}`}</h2><p class="${rec && b.rank ? 'ok' : 'dim'}">${line}${next}</p><ol class="bd-list">${boardRows(b)}</ol></div>`;
}

// accueil : le haut du classement, pour donner envie
async function boardHome(host, mode, cat) {
  const el = document.getElementById(host);
  if (!el) return;
  try {
    const b = await fetch(`/api/classement?mode=${mode}&cat=${encodeURIComponent(cat)}`).then((r) => (r.ok ? r.json() : null));
    if (!b || !el.isConnected) return;
    el.innerHTML = `<div class="bd bd-home"><h2 class="h2">Classement ${h(b.title)}</h2><ol class="bd-list">${boardRows(b)}</ol>${b.total > b.rows.length ? `<p class="dim small">${b.total} joueurs classés</p>` : ''}</div>`;
  } catch {}
}
