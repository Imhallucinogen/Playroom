// Playroom sound effects. Everything is synthesized with the Web Audio API, so there are no audio files to load.
// Games get this as api.sfx. Browsers only allow sound after a tap/click, so the engine wakes up on the first gesture.
(() => {
const AC = window.AudioContext || window.webkitAudioContext;
let ctx = null, master = null, noise = null, water = null, muted = false;
try { muted = localStorage.getItem('playroomMute') === '1'; } catch (e) {}

function init() {
  if (ctx || !AC) return;
  ctx = new AC();
  const comp = ctx.createDynamicsCompressor();
  master = ctx.createGain(); master.gain.value = muted ? 0 : .9;
  master.connect(comp); comp.connect(ctx.destination);
  noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
  const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
function unlock() { init(); if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {}); }
['pointerdown', 'keydown', 'touchend'].forEach(ev => addEventListener(ev, unlock, { capture: true, passive: true }));
document.addEventListener('visibilitychange', () => { if (!document.hidden) unlock(); });

const ok = () => ctx && !muted && ctx.state === 'running';

// one oscillator note with a quick attack and exponential decay
function tone(f, dur, o = {}) {
  if (!ok()) return;
  const t = ctx.currentTime + (o.at || 0), osc = ctx.createOscillator(), g = ctx.createGain();
  osc.type = o.type || 'sine'; osc.frequency.setValueAtTime(f, t);
  if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + dur);
  g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(o.vol ?? .2, t + (o.attack ?? .005)); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  osc.connect(g); g.connect(master); osc.start(t); osc.stop(t + dur + .05);
}
// a burst of filtered noise (taps, splashes, clicks)
function hiss(dur, o = {}) {
  if (!ok()) return;
  const t = ctx.currentTime + (o.at || 0), s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noise; f.type = o.type || 'bandpass'; f.Q.value = o.q ?? 1; f.frequency.setValueAtTime(o.f || 1000, t);
  if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + dur);
  g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(o.vol ?? .2, t + (o.attack ?? .004)); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random() * 2); s.stop(t + dur + .05);
}
const notes = (list, o = {}) => list.forEach((f, i) => tone(f, o.len || .16, { type: o.type || 'triangle', vol: o.vol ?? .18, at: i * (o.gap || .09) }));

// ---------- continuous water stream (Brim) ----------
function waterInit() {
  if (water || !ctx) return;
  const s = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noise; s.loop = true; bp.type = 'bandpass'; bp.Q.value = .7; bp.frequency.value = 900; lp.type = 'lowpass'; lp.frequency.value = 5000; g.gain.value = 0;
  s.connect(bp); bp.connect(lp); lp.connect(g); g.connect(master); s.start(); water = { g, bp };
}

const SFX = {
  isMuted: () => muted,
  setMuted(v) {
    muted = !!v; try { localStorage.setItem('playroomMute', muted ? '1' : '0'); } catch (e) {}
    if (master) master.gain.value = muted ? 0 : .9;
    if (muted) SFX.water(0, 0);
  },
  unlock,

  // --- shell ---
  click() { tone(660, .05, { type: 'triangle', vol: .12 }); hiss(.03, { f: 3500, vol: .05 }); },
  join() { notes([523, 784], { vol: .1, len: .14, gap: .08 }); },
  leave() { notes([659, 440], { vol: .1, len: .14, gap: .08 }); },
  tick(n) { tone(n === 1 ? 740 : 560, .12, { type: 'square', vol: .1 }); },
  go() { notes([660, 880, 1320], { type: 'square', vol: .1, len: .3, gap: .0 }); },
  win() { notes([523, 659, 784, 1047, 1319], { vol: .2, len: .24, gap: .1 }); hiss(.5, { f: 6000, q: .5, vol: .06, at: .35 }); },
  end() { notes([523, 659], { vol: .14, len: .2, gap: .12 }); },
  lose() { notes([392, 330, 262], { type: 'sine', vol: .18, len: .28, gap: .14 }); },
  draw() { notes([440, 440], { type: 'sine', vol: .15, len: .2, gap: .16 }); },

  // --- Brim ---
  tapOn() { tone(150, .09, { type: 'sine', to: 90, vol: .3 }); hiss(.05, { f: 2400, q: 2, vol: .15 }); },
  tapOff() { tone(120, .09, { type: 'sine', to: 70, vol: .25 }); hiss(.04, { f: 1800, q: 2, vol: .1 }); },
  // amount 0..1 = how open the tap is, level 0..1 = how full the glass is (the pitch rises as it fills)
  water(amount, level) {
    if (!ctx) return; waterInit(); if (!water) return;
    const t = ctx.currentTime, vol = muted || ctx.state !== 'running' ? 0 : Math.min(1, amount) * .3;
    water.g.gain.setTargetAtTime(vol, t, .06);
    water.bp.frequency.setTargetAtTime(500 + Math.max(0, Math.min(1, level)) * 2300, t, .1);
  },
  bubble() { const f = 380 + Math.random() * 700; tone(f, .07, { vol: .05, to: f * 1.7 }); },
  lock(v = 1) { tone(1318, .6, { vol: .16 * v }); tone(1760, .5, { vol: .09 * v, at: .06 }); },
  splash(v = 1) { hiss(.7, { f: 1800, to: 250, q: .8, vol: .5 * v }); tone(110, .35, { to: 45, vol: .35 * v }); hiss(.25, { f: 4000, q: .5, vol: .15 * v, at: .05 }); },

  // --- Typing Race ---
  key() { const f = 1500 + Math.random() * 500; tone(f, .025, { type: 'square', vol: .035 }); hiss(.025, { f: 3000, q: 1, vol: .06 }); },
  bad() { tone(150, .14, { type: 'sawtooth', vol: .1, to: 110 }); },
  word() { tone(880, .09, { type: 'triangle', vol: .13, to: 1180 }); },
  finish() { notes([784, 988, 1175, 1568], { vol: .16, len: .2, gap: .07 }); },
  blip() { tone(1000, .06, { type: 'sine', vol: .06 }); },

  // --- Marble Royale: glass-on-glass clicks built from short, high, slightly detuned partials ---
  clack(v = .5, mine) {
    const a = Math.min(1, .25 + v) * (mine ? 1 : .6), f = 2300 + Math.random() * 500;
    tone(f, .07, { vol: .22 * a, attack: .001 }); tone(f * 1.58, .05, { vol: .12 * a, attack: .001 });
    tone(f * 2.41, .03, { vol: .07 * a, attack: .001 }); hiss(.012, { f: 6500, q: 1.5, vol: .25 * a, attack: .001 });
  },
  knock(v = .5) { const a = Math.min(1, .2 + v); tone(420, .06, { vol: .12 * a, to: 300 }); hiss(.02, { f: 1500, q: 3, vol: .12 * a }); },
  flick() { hiss(.08, { f: 900, to: 2600, q: 2, vol: .12 }); },
  pocket() { tone(240, .22, { vol: .28, to: 80 }); [.1, .17, .22].forEach((at, i) => tone(1900 - i * 250, .04, { vol: .09 - i * .02, at, attack: .001 })); },

  // --- Tic-Tac-Toe ---
  mark(isX) { tone(isX ? 340 : 250, .1, { type: 'sine', to: isX ? 190 : 140, vol: .32 }); hiss(.05, { f: isX ? 1400 : 1000, q: 3, vol: .2 }); },
  chime() { notes([988, 1319], { vol: .1, len: .28, gap: .1 }); },
};
window.SFX = SFX;
})();
