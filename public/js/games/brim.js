// Brim client: canvas water-physics renderer. Physics sim, drawing and layout are unchanged from v1;
// only the networking/lobby moved into the shared shell (js/app.js).
(() => {
let c, dpr, W, HT, pc, INK, sfx;                       // set by mount()
const S = { me: 0, gl: new Map(), on: false };   // local game state (same shape the v1 code expected)
const G = { H: .11, r1: .028, r2: .040, gap: .16 };
const GR = 9.81, QM = 80e-6;
const rAt = y => G.r1 + (G.r2 - G.r1) * y / G.H;
const volAt = h => Math.PI / 3 * h * (G.r1 * G.r1 + G.r1 * rAt(h) + rAt(h) ** 2);
const CAP = volAt(G.H);
const levelOf = v => { let lo = 0, hi = G.H; for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; volAt(m) < v ? lo = m : hi = m; } return lo; };


// ---------- one glass ----------
class Glass {
  constructor(id) { this.id = id; this.name = ''; this.spec = false; this.N = 48; this.reset(); }
  reset() {
    Object.assign(this, { f: 0, disp: 0, o: 0, so: 0, st: 0, head: 0, tail: 0, hv: 0, tv: 0, v0: .4, r0: .004, puddle: 0, spT: 0, _s: 0, t: 0 });
    this.h = new Float32Array(this.N); this.v = new Float32Array(this.N); this.p = []; this.b = [];
  }
  get level() { return levelOf(Math.min(this.disp, 1) * CAP); }
  spawn(x, y, vx, vy, r, sp, out) { if (this.p.length < 120) this.p.push({ x, y, vx, vy, r, sp, out }); }
  step(dt, mine) {
    this.t += dt;
    this.disp += (this.f - this.disp) * Math.min(1, dt * 14);
    if (mine) this.o = Math.max(0, Math.min(1, this.o + (S.on ? dt : -dt * 4)));
    else this.o += (this.so - this.o) * Math.min(1, dt * 12);
    const o = this.o, L = this.level, y0 = G.H + G.gap, D = y0 - L, att = o >= .2, n = this.N;
    if (att) {
      this.tail = 0; this.tv = 0; this.v0 = .3 + o * .5;
      this.r0 = Math.sqrt(o * QM / (Math.PI * this.v0));
      if (this.head < D) { this.hv = Math.max(this.hv, this.v0) + GR * dt; this.head += this.hv * dt; }
    } else if (this.head > 0) {
      this.tv = Math.max(this.tv, this.v0) + GR * dt; this.tail += this.tv * dt;
      if (this.tail >= D) this.head = this.tail = this.tv = this.hv = 0;
    }
    const hit = this.head >= D && this.tail < D, inten = hit ? Math.max(o, .2) : 0;
    if (!att && o > .03 && Math.random() < o * 40 * dt) this.spawn(0, y0 - .004, 0, 0, .0022);
    for (let k = 0; k < 2; k++) if (inten && Math.random() < inten * 40 * dt)
      this.spawn((Math.random() - .5) * .008, L + .001, (Math.random() - .5) * .35, .15 + Math.random() * .5 * inten, .0008 + Math.random() * .0008);
    if (inten > .3 && L > .004 && this.b.length < 40 && Math.random() < inten * 20 * dt)
      this.b.push({ x: (Math.random() - .5) * .006, y: L - .003, vy: .03 + Math.random() * .05, r: .0004 + Math.random() * .0007 });
    if (this.st === 2 && !this._s) { this._s = 1; this.spT = 2.5; }
    if (this.spT > 0) { this.spT -= dt; for (const sd of [-1, 1]) if (Math.random() < dt * 60 * this.spT / 2.5) this.spawn(sd * (G.r2 + .0016), G.H, sd * .03, 0, .0016, true, true); }
    const rs = rAt(Math.min(L, G.H)), dx = 2 * rs / (n - 1), k = (.12 / dx) ** 2, h = this.h, v = this.v;
    // The surface wave is an explicit solver: it blows up when its sub-step exceeds ~0.01s. Phones run at 20-30fps
    // (dt up to 33ms), which used to give a 11ms sub-step and a diverging, streaky, off-screen surface. Keep it <= 4ms.
    const sub = Math.max(3, Math.ceil(dt / .004)), sd = dt / sub;
    if (inten) for (let i = 0; i < n; i++) { const x = (i / (n - 1) * 2 - 1) * rs; v[i] -= inten * .08 * Math.exp(-x * x / (2 * .006 * .006)) * dt; }
    for (let s = 0; s < sub; s++) {
      for (let i = 0; i < n; i++) { const a = h[Math.max(i - 1, 0)] + h[Math.min(i + 1, n - 1)] - 2 * h[i]; v[i] += (k * a - 1.5 * v[i] - 30 * h[i]) * sd; }
      for (let i = 0; i < n; i++) h[i] += v[i] * sd;
    }
    for (let i = 0; i < n; i++) { if (!(Math.abs(h[i]) < .02)) { h[i] = Math.max(-.02, Math.min(.02, h[i] || 0)); v[i] = 0; } }   // never let a bad frame leave the surface off-screen
    for (let i = this.p.length - 1; i >= 0; i--) {
      const q = this.p[i]; q.vy -= GR * dt; q.x += q.vx * dt; q.y += q.vy * dt;
      if (!q.out) {
        if (q.y <= G.H) { const rw = rAt(Math.max(q.y, 0)) - .0012; if (Math.abs(q.x) > rw) { q.x = Math.sign(q.x) * rw; q.vx *= -.3; } }
        else if (Math.abs(q.x) > G.r2) q.out = true;
        if (!q.out && q.y < L && q.vy < 0) {
          const idx = Math.max(0, Math.min(n - 1, Math.round((q.x / rs + 1) / 2 * (n - 1))));
          v[idx] -= .03 * q.r / .0015; this.p.splice(i, 1); continue;
        }
      }
      if (q.out && q.y <= 0) { if (q.sp) this.puddle = Math.min(.09, this.puddle + .0004); this.p.splice(i, 1); }
    }
    for (let i = this.b.length - 1; i >= 0; i--) {
      const q = this.b[i]; q.y += q.vy * dt; q.x += Math.sin(this.t * 9 + i) * .0001;
      q.x = Math.max(-rs + .002, Math.min(rs - .002, q.x)); if (q.y >= L) this.b.splice(i, 1);
    }
  }
  // Drawn directly in screen pixels: no scale/flip transform, no clip(), no tiny coordinates.
  // Phone GPU canvases mishandle all three (invisible water, vertical streaks), so the water polygon
  // is built to follow the glass walls exactly instead of being clipped to them.
  draw(s, cx, by, top, mine, label) {
    const { H, r1, r2 } = G, L = this.level, n = this.N, y0 = H + G.gap, col = pc(this.id);
    const X = x => cx + x * s, Y = y => by - y * s, R = r => Math.max(r * s, .8);
    const lw = v => Math.max(v * s, 1);
    const poly = pts => { c.beginPath(); pts.forEach(([x, y], i) => i ? c.lineTo(X(x), Y(y)) : c.moveTo(X(x), Y(y))); };
    const box = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.lineJoin = 'round'; c.lineCap = 'butt';
    if (this.puddle > 0) { c.fillStyle = 'rgba(120,225,255,.55)'; c.beginPath(); c.ellipse(X(0), Y(-.004), this.puddle * s, Math.max(this.puddle * .12 * s, .5), 0, 0, 7); c.fill(); }
    // shelf in the player's colour
    c.fillStyle = col; c.strokeStyle = INK; c.lineWidth = lw(.004); poly(box(-.095, -.016, .165, .016)); c.closePath(); c.fill(); c.stroke();
    // tap
    const pipeH = Math.max(.02, top / s - y0);
    c.fillStyle = '#dfe9f1'; c.strokeStyle = INK; c.lineWidth = lw(.003);
    for (const [x, y, w, h] of [[-.078, y0, .015, pipeH], [-.078, y0, .085, .016]]) { poly(box(x, y, w, h)); c.closePath(); c.fill(); c.stroke(); }
    poly(box(-.007, y0 - .005, .014, .006)); c.closePath(); c.fill();
    c.save(); c.translate(X(-.07), Y(y0 + .016)); c.rotate(this.o * 1.2);
    c.fillStyle = col; c.fillRect(-.003 * s, -.03 * s, .006 * s, .03 * s); c.beginPath(); c.arc(0, -.031 * s, R(.0075), 0, 7); c.fill(); c.stroke(); c.restore();
    // stream
    if (this.head > this.tail) {
      const d1 = this.tail, d2 = Math.min(this.head, y0 - L), pts = [];
      for (let d = d1; d <= d2; d += .004) pts.push([d, this.r0 * Math.sqrt(this.v0 / Math.sqrt(this.v0 ** 2 + 2 * GR * d))]);
      pts.push([d2, pts.length ? pts[pts.length - 1][1] : this.r0]);
      const hw = Math.max(1, .0006 * s);
      c.beginPath(); pts.forEach(([d, r], i) => { const x = X(-r) - hw / 2, y = Y(y0 - d); i ? c.lineTo(x, y) : c.moveTo(x, y); });
      for (let i = pts.length - 1; i >= 0; i--) c.lineTo(X(pts[i][1]) + hw / 2, Y(y0 - pts[i][0]));
      c.closePath(); c.fillStyle = 'rgba(160,235,255,.92)'; c.fill();
    }
    // glass body backing so the water reads on the vivid backdrop
    const body = [[-r1, 0], [-r2, H], [r2, H], [r1, 0]];
    poly(body); c.closePath(); c.fillStyle = 'rgba(20,8,60,.28)'; c.fill();
    // water: a polygon that follows the slanted walls up to the surface, so no clipping is needed
    const rs = rAt(Math.min(L, H));
    if (L > .0003) {
      const top2 = Math.min(L, H), surf = [];
      for (let i = 0; i < n; i++) { const x = (i / (n - 1) * 2 - 1) * rs, edge = Math.sqrt(Math.sin(Math.PI * i / (n - 1))); surf.push([x, Math.min(H, L + this.h[i] * edge)]); }
      surf[0][0] = -rs; surf[n - 1][0] = rs;
      poly([[-r1, 0], [-rs, top2], ...surf, [rs, top2], [r1, 0]]); c.closePath();
      const yb = Y(0), yt = Y(L);
      if (yb - yt > 2) { const wg = c.createLinearGradient(0, yt, 0, yb); wg.addColorStop(0, 'rgba(110,225,255,.95)'); wg.addColorStop(1, 'rgba(20,110,255,.97)'); c.fillStyle = wg; }
      else c.fillStyle = 'rgba(40,150,255,.97)';
      c.fill();
      poly(surf); c.strokeStyle = 'rgba(255,255,255,.8)'; c.lineWidth = lw(.0016); c.stroke();
      c.strokeStyle = 'rgba(255,255,255,.6)'; c.lineWidth = 1;
      for (const q of this.b) { c.beginPath(); c.arc(X(q.x), Y(q.y), R(q.r), 0, 7); c.stroke(); }
    }
    // brimming dome: a curved cap held by surface tension, anchored at the rim edges
    if (this.disp > 1.0005) {
      const dh = Math.min(1, (this.disp - 1) / .015) * .0045 + this.h[n >> 1] * .4;
      c.beginPath(); c.moveTo(X(-r2 - .0006), Y(H)); c.quadraticCurveTo(X(0), Y(H + 2 * dh), X(r2 + .0006), Y(H)); c.closePath();
      c.fillStyle = 'rgba(110,225,255,.95)'; c.fill();
      c.beginPath(); c.moveTo(X(-r2 - .0006), Y(H)); c.quadraticCurveTo(X(0), Y(H + 2 * dh), X(r2 + .0006), Y(H)); c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = lw(.0014); c.stroke();
    }
    // glass walls: ink outline under a white edge, bright rim lips, base
    const walls = () => { c.beginPath(); c.moveTo(X(-r1), Y(0)); c.lineTo(X(-r2), Y(H)); c.moveTo(X(r1), Y(0)); c.lineTo(X(r2), Y(H)); };
    walls(); c.strokeStyle = INK; c.lineWidth = Math.max(.005 * s, 3); c.stroke();
    walls(); c.strokeStyle = 'rgba(235,248,255,.9)'; c.lineWidth = Math.max(.002 * s, 1.2); c.stroke();
    c.fillStyle = 'rgba(235,248,255,.95)'; for (const sd of [-1, 1]) { c.beginPath(); c.arc(X(sd * r2), Y(H), R(.0022), 0, 7); c.fill(); }
    c.fillStyle = 'rgba(235,248,255,.5)'; poly([[-r1 - .004, -.007], [r1 + .004, -.007], [r1, 0], [-r1, 0]]); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(X(-r1 + .005), Y(.008)); c.lineTo(X(-r2 + .005), Y(H - .008)); c.strokeStyle = 'rgba(255,255,255,.45)'; c.lineWidth = lw(.003); c.stroke();
    c.fillStyle = 'rgba(190,240,255,.98)';
    for (const q of this.p) { c.beginPath(); c.arc(X(q.x), Y(q.y), R(q.r), 0, 7); c.fill(); }
    // label
    const fs = S.gl.size > 6 ? 11 : 15; c.font = `800 ${fs}px 'Bricolage Grotesque',system-ui`; c.textAlign = 'center'; c.lineJoin = 'round';
    c.lineWidth = 4; c.strokeStyle = INK;
    const nm = this.name + (mine ? ' (you)' : ''); c.strokeText(nm, cx, by + 14 + fs * .4); c.fillStyle = mine ? '#ffd23f' : '#fff'; c.fillText(nm, cx, by + 14 + fs * .4);
    if (label) { const y = by + 18 + fs * 1.4; c.strokeText(label, cx, y); c.fillStyle = this.st === 2 ? '#ff7aa5' : '#c9f5e6'; c.fillText(label, cx, y); }
  }
}

// ---------- layout: everyone fits, up to 30 glasses ----------
const TW = .13, TH = G.H + G.gap + .05, RES = 44;
function fit(w, h, k) {
  let b = null;
  for (let cols = 1; cols <= k; cols++) { const rows = Math.ceil(k / cols), cw = w / cols, ch = h / rows, s = Math.min(cw * .92 / TW, (ch - RES) / TH); if (!b || s > b.s) b = { cols, rows, cw, ch, s }; }
  return b;
}
function place(list, x, y, w, h, out) {
  const k = list.length; if (!k) return; const f = fit(w, h, k);
  list.forEach((g, i) => {
    const col = i % f.cols, row = Math.floor(i / f.cols), cnt = row === f.rows - 1 ? k - row * f.cols : f.cols, off = (f.cols - cnt) * f.cw / 2;
    out.push({ g, s: f.s, cx: x + off + col * f.cw + f.cw / 2 + .0175 * f.s, by: y + row * f.ch + f.ch - RES, top: f.ch - RES });
  });
}
function layout(list) {
  const out = [], me = list.find(g => g.id === S.me), top = 62, h = HT - top - 62;
  if (!me || list.length <= 5) place(list, 0, top, W, h, out);
  else {
    const rest = list.filter(g => g !== me);
    if (W >= HT * 1.1) { place([me], 0, top, W * .3, h, out); place(rest, W * .3, top, W * .7, h, out); }
    else { const mh = h * .4; place([me], 0, top, W, mh, out); place(rest, 0, top + mh, W, h - mh, out); }
  }
  return out;
}


// ---------- plug-in entry point ----------
window.GAMES.brim = {
  mount(api) {
    c = api.ctx; pc = api.color; INK = api.ink; sfx = api.sfx;
    S.me = api.me; S.gl = new Map(); S.on = false;
    const cv = api.cv;
    const hint = document.createElement('div'); hint.className = 'brim-hint';
    const lock = document.createElement('button'); lock.className = 'btn pink brim-lock'; lock.textContent = 'Lock in my glass'; lock.hidden = true;
    api.stage.append(hint, lock);

    const mine = () => S.gl.get(S.me);
    const canPlay = () => { const g = mine(); return api.phase() === 'game' && g && g.st === 0; };
    function tap(on) {
      if (!canPlay()) on = false;
      if (S.on === on) return; S.on = on; api.send({ k: 'tap', on }); sfx.tapOn && (on ? sfx.tapOn() : sfx.tapOff());
    }
    const down = () => tap(true), up = () => tap(false);
    const kd = e => { if (e.code === 'Space' && !e.repeat && document.activeElement.tagName !== 'INPUT') { e.preventDefault(); tap(true); } };
    const ku = e => { if (e.code === 'Space') tap(false); };
    const lk = () => { tap(false); api.send({ k: 'lock' }); };
    const pd = e => { e.preventDefault(); down(); }, cm = e => e.preventDefault();
    cv.addEventListener('pointerdown', pd); cv.addEventListener('contextmenu', cm); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    addEventListener('keydown', kd); addEventListener('keyup', ku); lock.addEventListener('click', lk);

    const ensure = id => { let g = S.gl.get(id); if (!g) { g = new Glass(id); S.gl.set(id, g); } return g; };
    const sync = () => {   // glasses = everyone who is playing this round and still here
      const part = api.part();
      for (const id of part) if (api.players.has(id)) ensure(id).name = api.players.get(id).name;
      for (const id of [...S.gl.keys()]) if (!part.has(id) || !api.players.has(id)) S.gl.delete(id);
    };

    let seen = false;
    return {
      keepOnResults: true,                       // glasses stay on screen behind the results panel
      room: sync,
      msg(m) {
        if (m.k !== 's') return;
        for (const [id, o, f, st] of m.ps) {
          if (!api.part().has(id)) continue; const g = ensure(id), prev = g.st; g.so = o; g.f = f; g.st = st;
          if (seen && st !== prev) { const v = id === S.me ? 1 : .3; if (st === 2) sfx.splash(v); else if (st === 1) sfx.lock(v); }
        }
        seen = true;                           // the first snapshot only syncs state, it shouldn't trigger sounds
      },
      onResults(rows) { for (const r of rows) { const g = S.gl.get(r.id); if (g) g.f = r.f; } },
      hud(now) { return Math.max(0, Math.ceil((api.end() - now) / 1000)) + 's'; },
      frame(dt) {
        ({ W, HT, dpr } = api.view()); sync();
        const phase = api.phase(), me = mine();
        let mineO = 0, mineL = 0, othO = 0;
        for (const { g, s, cx, by, top } of layout([...S.gl.values()])) {
          const isMe = g.id === S.me; g.step(dt, isMe);
          if (isMe) { mineO = g.o > .03 ? Math.min(1, g.o * 1.2) : 0; mineL = Math.min(1, g.disp); } else if (g.o > .03) othO += g.o;
          const label = phase === 'idle' ? (g.st === 2 ? 'spilled' : (g.f * 100).toFixed(2) + '%') : g.st === 2 ? 'spilled' : g.st === 1 ? 'locked' : '';
          g.draw(s, cx, by, top, isMe, label);
        }
        sfx.water(Math.min(1, mineO + Math.min(.3, othO * .06)), mineO ? mineL : .5);
        if (mineO > .3 && Math.random() < dt * 9) sfx.bubble();
        lock.hidden = !(phase === 'game' && me && me.st === 0);
        const spec = !api.part().has(S.me);
        hint.textContent = phase === 'game' ? (spec ? 'A round is in progress. Watch for now, you’ll play the next one.' : 'Hold the mouse, your finger or Space to open the tap. Release to close it.') : '';
      },
      unmount() {
        cv.removeEventListener('pointerdown', pd); cv.removeEventListener('contextmenu', cm);
         removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
        removeEventListener('keydown', kd); removeEventListener('keyup', ku);
        if (S.on) api.send({ k: 'tap', on: false }); S.on = false;
        sfx.water(0, 0);
      },
    };
  },
};
})();
