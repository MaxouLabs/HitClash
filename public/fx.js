'use strict';
// Ressenti du site : petits sons fabriqués à la volée (rien à télécharger) et animations de validation.
// Tout passe par ici pour que les cinq jeux réagissent de la même façon.

const Sfx = {
  ctx: null,
  bus: null,
  get() {
    try {
      if (!this.ctx) {
        this.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
        // iPhone : le son doit sortir même avec le bouton silencieux, comme la musique
        try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
        const comp = this.ctx.createDynamicsCompressor();
        comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = 0.002; comp.release.value = 0.12;
        this.bus = this.ctx.createGain();
        this.bus.connect(comp).connect(this.ctx.destination);
        // bruit blanc réutilisé partout (l'attaque des impacts)
        const n = this.ctx.createBuffer(1, this.ctx.sampleRate * 0.5, this.ctx.sampleRate);
        const d = n.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        this.noiseBuf = n;
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
      this.bus.gain.value = Math.min(1, (typeof volume === 'number' ? volume : 0.8) * 1.1);
    } catch { return null; }
    return this.ctx;
  },
  env(at, dur, gain, attack = 0.003) {
    const c = this.ctx, g = c.createGain(), t = c.currentTime + at;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(this.bus);
    return g;
  },
  // corps : une note, avec une chute de hauteur éventuelle
  tone(freq, { at = 0, dur = 0.2, gain = 0.2, type = 'sine', to = 0, attack } = {}) {
    if (!this.get()) return;
    const o = this.ctx.createOscillator(), t = this.ctx.currentTime + at;
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur * 0.7);
    o.connect(this.env(at, dur, gain, attack));
    o.start(t); o.stop(t + dur + 0.03);
  },
  // impact : un souffle très court, filtré
  hit({ at = 0, dur = 0.04, gain = 0.2, freq = 2500, q = 0.8, to = 0, type = 'bandpass' } = {}) {
    if (!this.get()) return;
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), t = c.currentTime + at;
    s.buffer = this.noiseBuf;
    s.loop = true;
    f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
    s.connect(f).connect(this.env(at, dur, gain, Math.min(0.004, dur / 4)));
    s.start(t, Math.random() * 0.3); s.stop(t + dur + 0.03);
  },
  // cloche : fondamentale et harmoniques qui s'éteignent à des vitesses différentes
  bell(freq, at = 0, gain = 0.16, dur = 0.7) {
    this.tone(freq, { at, dur, gain, type: 'sine' });
    this.tone(freq * 2, { at, dur: dur * 0.5, gain: gain * 0.35, type: 'sine' });
    this.tone(freq * 3.01, { at, dur: dur * 0.22, gain: gain * 0.22, type: 'sine' });
    this.hit({ at, dur: 0.015, gain: gain * 0.5, freq: 5000 });
  },
  // ---- la palette du site ----
  key() { this.hit({ dur: 0.018, gain: 0.05, freq: 3200 + Math.random() * 900, q: 1.4 }); this.tone(210 + Math.random() * 30, { dur: 0.03, gain: 0.035, to: 140 }); },
  press() { this.hit({ dur: 0.022, gain: 0.13, freq: 2600, q: 1 }); this.tone(190, { dur: 0.07, gain: 0.2, to: 95 }); },
  soft() { this.hit({ dur: 0.016, gain: 0.06, freq: 3400, q: 1.2 }); this.tone(260, { dur: 0.045, gain: 0.07, to: 170 }); },
  // choix posé : deux temps, comme un tampon qui se verrouille
  lock() {
    this.tone(150, { dur: 0.13, gain: 0.42, to: 62 }); this.hit({ dur: 0.03, gain: 0.24, freq: 1800 });
    this.hit({ at: 0.055, dur: 0.02, gain: 0.14, freq: 4200, q: 2 }); this.tone(620, { at: 0.055, dur: 0.07, gain: 0.09, type: 'triangle' });
  },
  send() { this.hit({ dur: 0.13, gain: 0.3, freq: 700, to: 3800, q: 1.2 }); },
  part() { this.tone(120, { dur: 0.1, gain: 0.3, to: 60 }); this.bell(784, 0.01, 0.17, 0.5); },
  ok() {
    this.tone(140, { dur: 0.16, gain: 0.45, to: 52 }); this.hit({ dur: 0.04, gain: 0.2, freq: 2200 });
    this.bell(784, 0.03, 0.15, 0.55); this.bell(988, 0.095, 0.15, 0.6); this.bell(1319, 0.16, 0.17, 0.9);
    this.hit({ at: 0.16, dur: 0.35, gain: 0.03, freq: 8000, q: 0.6, type: 'highpass' });
  },
  ko() {
    for (const at of [0, 0.105]) { this.tone(at ? 98 : 124, { at, dur: 0.15, gain: 0.4, to: at ? 52 : 74 }); this.hit({ at, dur: 0.05, gain: 0.16, freq: 420, q: 0.9 }); }
  },
  close() { this.tone(494, { dur: 0.1, gain: 0.13, type: 'triangle' }); this.tone(587, { at: 0.09, dur: 0.16, gain: 0.13, type: 'triangle' }); },
  tick(hot) { this.hit({ dur: 0.014, gain: hot ? 0.26 : 0.15, freq: hot ? 3600 : 2400, q: 3 }); this.tone(hot ? 880 : 660, { dur: 0.045, gain: hot ? 0.15 : 0.09, type: 'triangle' }); },
  pass() { this.hit({ dur: 0.22, gain: 0.34, freq: 500, to: 2600, q: 1.6 }); },
  thud(k = 1) { this.tone(110, { dur: 0.22, gain: 0.45 * k, to: 45 }); this.hit({ dur: 0.05, gain: 0.16 * k, freq: 700 }); },
  fall() { [392, 330, 262].forEach((f, i) => this.tone(f, { at: i * 0.13, dur: 0.24, gain: 0.15, type: 'triangle', to: f * 0.94 })); this.tone(90, { at: 0.4, dur: 0.35, gain: 0.4, to: 42 }); },
  turn() { this.bell(659, 0, 0.12, 0.35); this.bell(880, 0.08, 0.13, 0.45); },
  win() {
    this.thud(1);
    [523, 659, 784, 1047].forEach((f, i) => this.bell(f, 0.05 + i * 0.085, 0.15, 0.7));
    [523, 659, 784].forEach((f) => this.tone(f, { at: 0.42, dur: 0.9, gain: 0.07, type: 'triangle', attack: 0.02 }));
    this.hit({ at: 0.4, dur: 0.7, gain: 0.04, freq: 7000, type: 'highpass', q: 0.5 });
  },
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
  // compte les 5 dernières secondes (son + chiffre), une seule horloge à la fois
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
      if (s <= 5 && s > 0) Sfx.tick(s <= 3);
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
  const strong = el.matches('.pill, .who-btn, .place, .tile, .side, .daily, .pcard, .random');
  if (strong) Sfx.press(); else Sfx.soft();
  Fx.ring(e.clientX, e.clientY, el.style.getPropertyValue('--c') || '');
}, { passive: true });
// Taper une réponse : chaque touche se sent
document.addEventListener('input', (e) => { if (e.target.matches && e.target.matches('.fx-type')) Sfx.key(); });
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
