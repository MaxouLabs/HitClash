'use strict';
// Ressenti du site : quelques vrais sons (percussions, claps, applaudissements) et les animations de validation.
// Sons : SFX Kit by Wyzowl, licence CC0 (domaine public). Peu de sons, uniquement quand il se passe quelque chose :
// rien quand on clique ou qu'on tape.

const Sfx = {
  ctx: null,
  bus: null,
  files: { ok1: 'ok1.wav', ok2: 'ok2.wav', ok3: 'ok3.wav', part: 'part.wav', ko: 'ko.wav', pose: 'pose.wav', tour: 'tour.wav', chute: 'chute.wav', coup: 'coup.wav', tic: 'tic.wav', victoire: 'victoire.mp3' },
  bufs: {},
  get() {
    try {
      if (!this.ctx) {
        this.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
        // iPhone : le son doit sortir même avec le bouton silencieux, comme la musique
        try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
        this.bus = this.ctx.createGain();
        this.bus.connect(this.ctx.destination);
        this.load();
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
      this.bus.gain.value = typeof volume === 'number' ? volume : 0.8;
    } catch { return null; }
    return this.ctx;
  },
  load() {
    for (const [k, f] of Object.entries(this.files)) {
      fetch('/sfx/' + f).then((r) => r.arrayBuffer()).then((d) => this.ctx.decodeAudioData(d, (b) => { this.bufs[k] = b; }, () => {})).catch(() => {});
    }
  },
  // vary : hauteur légèrement différente à chaque fois, comme un vrai geste
  play(k, gain = 0.6, vary = 0.04) {
    if (!this.get() || !this.bufs[k]) return;
    const s = this.ctx.createBufferSource(), g = this.ctx.createGain();
    s.buffer = this.bufs[k];
    s.playbackRate.value = 1 + (Math.random() * 2 - 1) * vary;
    g.gain.value = gain;
    s.connect(g).connect(this.bus);
    s.start();
  },
  // ---- la palette ----
  okN: Math.floor(Math.random() * 3),
  ok() { this.okN = (this.okN + 1) % 3; this.play('ok' + (this.okN + 1), 0.7); }, // trouvé : grosse caisse et clap, trois versions qui tournent
  part() { this.play('part', 0.5); }, // une moitié trouvée : claquement de doigts
  ko() { this.play('ko', 0.55, 0.02); }, // faux : deux coups sur du bois
  lock() { this.play('pose', 0.4); }, // choix posé : une carte sur la table
  turn() { this.play('tour', 0.6); }, // à toi de jouer
  thud(k = 1) { this.play('coup', 0.7 * k, 0.02); }, // marche du podium
  fall() { this.play('chute', 0.8, 0); }, // éliminé
  tick() { this.play('tic', 0.3, 0); }, // 3 dernières secondes
  win() { this.play('victoire', 0.65, 0); }, // canon à confettis et applaudissements
};

const Fx = {
  calm: matchMedia('(prefers-reduced-motion: reduce)').matches,
  anim(el, frames, opt) { if (el && el.animate && !this.calm) return el.animate(frames, opt); return null; },
  // onde sous le doigt ou la souris
  ring(x, y, color) {
    if (this.calm) return;
    const r = document.createElement('i');
    r.className = 'fx-ring';
    r.style.cssText = `left:${x}px;top:${y}px;${color ? `--c:${color}` : ''}`;
    document.body.appendChild(r);
    setTimeout(() => r.remove(), 480);
  },
  center(el) { const b = el.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; },
  // éclats qui partent d'un élément quand quelque chose est validé
  burst(el, colors = ['#fff'], n = 16, spread = 1) {
    if (!el || this.calm) return;
    const b = el.getBoundingClientRect();
    for (let i = 0; i < n; i++) {
      const p = document.createElement('i');
      p.className = 'fx-bit';
      p.style.background = colors[i % colors.length];
      // ils partent du bord de l'élément, pas de son centre : le texte reste lisible
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.4;
      const x = b.left + b.width / 2 + Math.cos(a) * b.width * 0.5, y = b.top + b.height / 2 + Math.sin(a) * b.height * 0.5;
      p.style.left = x + 'px'; p.style.top = y + 'px';
      document.body.appendChild(p);
      const d = (34 + Math.random() * 60) * spread;
      const an = p.animate([
        { transform: `translate(-50%,-50%) rotate(${a}rad) scaleX(1)`, opacity: 1 },
        { transform: `translate(calc(-50% + ${Math.cos(a) * d}px), calc(-50% + ${Math.sin(a) * d}px)) rotate(${a}rad) scaleX(.2)`, opacity: 0 },
      ], { duration: 420 + Math.random() * 260, easing: 'cubic-bezier(.1,.8,.3,1)' });
      an.onfinish = () => p.remove();
      setTimeout(() => p.remove(), 900);
    }
  },
  // l'écran encaisse le coup
  flash(kind) {
    const el = document.createElement('div');
    el.className = 'fx-flash ' + kind;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 700);
  },
  pop(el, k = 1.08) { this.anim(el, [{ transform: 'scale(1)' }, { transform: `scale(${2 - k})`, offset: 0.18 }, { transform: `scale(${k})`, offset: 0.5 }, { transform: 'scale(1)' }], { duration: 380, easing: 'cubic-bezier(.2,.9,.3,1)' }); },
  shake(el) { this.anim(el, [0, -9, 8, -6, 4, -2, 0].map((x) => ({ transform: `translateX(${x}px)` })), { duration: 380, easing: 'ease-out' }); },
  // un mot qui s'écrase sur l'écran (« +18 », « Trouvé »…)
  slam(el) { this.anim(el, [{ transform: 'scale(1.9)', opacity: 0 }, { transform: 'scale(.94)', opacity: 1, offset: 0.55 }, { transform: 'scale(1)', opacity: 1 }], { duration: 300, easing: 'cubic-bezier(.2,.9,.3,1)' }); },
  count(el, from, to, ms = 500) {
    if (!el) return;
    if (this.calm || from === to) { el.textContent = to; return; }
    const t0 = performance.now();
    const step = (t) => {
      const k = Math.min(1, (t - t0) / ms);
      el.textContent = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3)));
      if (k < 1 && el.isConnected) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  },
  // compte à rebours : chiffre, et un petit son sur les 3 dernières secondes
  clock: null,
  countdown(endsMs, onSec) {
    clearInterval(this.clock);
    if (endsMs == null) return;
    const end = performance.now() + endsMs;
    let last = null;
    const run = () => {
      const s = Math.ceil((end - performance.now()) / 1000);
      if (s === last) return;
      last = s;
      if (onSec) onSec(Math.max(0, s));
      if (s <= 3 && s > 0) Sfx.tick();
      if (s <= 0) clearInterval(this.clock);
    };
    run();
    this.clock = setInterval(run, 100);
  },
  // nouvel écran : le contenu arrive avec un léger élan
  enter(el) { this.anim(el, [{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 340, easing: 'cubic-bezier(.2,.8,.2,1)' }); },
};

// Tout ce qui se clique répond tout de suite, au doigt comme à la souris
const PRESSABLE = 'button, .pill, .tile[data-pick], .side[data-pick], summary';
document.addEventListener('pointerdown', (e) => {
  if (e.button) return;
  const el = e.target.closest && e.target.closest(PRESSABLE);
  if (!el || el.disabled) return;
  Sfx.get(); // aucun son au clic : on prépare juste l'audio
  Fx.ring(e.clientX, e.clientY, el.style.getPropertyValue('--c') || '');
}, { passive: true });
// Téléphone : quand le clavier est ouvert, les jeux où l'on tape se resserrent pour tout garder à l'écran
if (window.visualViewport) {
  const vv = window.visualViewport;
  vv.addEventListener('resize', () => {
    const on = vv.height < window.screen.height * 0.68 && matchMedia('(hover: none)').matches && document.activeElement && document.activeElement.matches('.fx-type');
    if (document.body.classList.contains('kb') === on) return;
    document.body.classList.toggle('kb', on);
    if (on) setTimeout(() => window.scrollTo(0, 0), 60);
  });
}
