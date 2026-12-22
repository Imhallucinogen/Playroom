// Marble Royale client: draws the board and glass marbles, sends flicks.
(() => {
const HUES = ['#ff2d55', '#ff9500', '#ffe100', '#34e04a', '#00d9c8', '#1e90ff', '#8b5cff', '#ff4fd8', '#f2f6ff', '#a5642a'];
const POCKETS = [[30, 30, 50], [1570, 30, 50], [30, 970, 50], [1570, 970, 50], [800, 22, 43], [800, 978, 43]], R = 26;
const sprites = [];
// one glass marble per seat: 10 colours x 3 inner patterns (plain, stripe, cross) + its number
function sprite(n) {
  if (sprites[n]) return sprites[n];
  const s = document.createElement('canvas'); s.width = s.height = 128;
  const c = s.getContext('2d'), col = HUES[(n - 1) % 10], style = Math.floor((n - 1) / 10);
  const disc = (x, y, r, f) => { c.fillStyle = f; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
  const rad = (x, y, r0, r1, a, b) => { const g = c.createRadialGradient(x, y, r0, x, y, r1); g.addColorStop(0, a); g.addColorStop(1, b); return g; };
  disc(64, 64, 62, col);
  c.save(); c.clip();
  c.strokeStyle = style === 1 ? '#111' : '#fff'; c.lineWidth = 20; c.beginPath();
  if (style) { c.moveTo(0, 64); c.bezierCurveTo(40, 20, 90, 110, 128, 64); }
  if (style === 2) { c.moveTo(64, 0); c.bezierCurveTo(20, 40, 110, 90, 64, 128); }
  c.stroke();
  disc(64, 64, 62, rad(48, 44, 10, 84, 'rgba(0,0,0,0)', 'rgba(0,0,20,.6)'));          // glass depth
  disc(78, 92, 36, rad(78, 92, 0, 36, 'rgba(255,255,255,.55)', 'rgba(255,255,255,0)')); // light through the glass
  c.restore();
  disc(64, 64, 25, 'rgba(8,10,20,.82)');
  c.fillStyle = '#fff'; c.font = '800 34px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(n, 64, 66);
  c.fillStyle = 'rgba(255,255,255,.92)'; c.beginPath(); c.ellipse(42, 30, 18, 11, -.6, 0, 7); c.fill();
  disc(98, 48, 5, '#fff');
  c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = 3; c.beginPath(); c.arc(64, 64, 61, 0, 7); c.stroke();
  return sprites[n] = s;
}

window.GAMES.marbles = {
  mount(api) {
    const { sfx } = api;
    const hit = document.createElement('div');
    hit.style.cssText = 'position:fixed;left:0;right:0;top:70px;bottom:0;touch-action:none;cursor:crosshair';
    api.stage.appendChild(hit);
    const balls = new Map(), seat = new Map();
    let ups = [], bits = [], banner = null, shake = 0, falls = [], sparks = [], drag = null, z = 1, cool = 1200, ready = 0, deadline = 0, note = 'Get ready…';
    const power = () => {
      const { W, HT } = api.view(), dx = drag.x0 - drag.x, dy = drag.y0 - drag.y, len = Math.hypot(dx, dy) || 1;
      return { p: Math.min(1, len / (Math.min(W, HT) * .3)), ux: dx / len, uy: dy / len };
    };
    hit.onpointerdown = e => { e.preventDefault(); hit.setPointerCapture(e.pointerId); drag = { x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY }; };
    hit.onpointermove = e => { if (drag) { drag.x = e.clientX; drag.y = e.clientY; } };
    hit.onpointercancel = () => { drag = null; };
    hit.onpointerup = () => {
      if (!drag) return;
      const { p, ux, uy } = power(); drag = null;
      const tall = api.view().HT > api.view().W;       // board is turned on upright screens
      if (p > .08 && balls.has(api.me)) api.send({ k: 'f', x: (tall ? uy : ux) * p, y: (tall ? -ux : uy) * p });
    };
    const name = id => (api.players.get(id) || { name: '?' }).name;
    const burst = (x, y, col, count) => { for (let i = 0; i < count; i++) { const a = Math.random() * 7, v = 120 + Math.random() * 480; bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, col, t: 0 }); } };

    return {
      msg(m) {
        if (m.k === 'go') {
          for (const [id, n] of m.ps) seat.set(id, n);
          cool = m.cool; deadline = performance.now() + m.left;
          note = seat.has(api.me) ? `You are marble ${seat.get(api.me)}. Drag back and release to strike.` : 'Watching this round. You’ll play the next one.';
        } else if (m.k === 's') {
          z = m.z; ups = m.u;
          const next = new Map();
          for (const [id, x, y, fl] of m.b) { const o = balls.get(id); next.set(id, { fl, x: o ? o.x : x, y: o ? o.y : y, tx: x, ty: y }); }
          balls.clear(); for (const [k, v] of next) balls.set(k, v);
          for (const [x, y, v, wall, a, b] of m.h) {
            const mine = a === api.me || b === api.me;
            if (wall) sfx.knock(v / 900); else sfx.clack(v / 1200, mine);
            sparks.push({ x, y, t: 0, s: Math.min(1, v / 1000) });
          }
        } else if (m.k === 'up') {
          burst(m.x, m.y, '#ffd23f', 14); sfx.chime();
          if (m.id === api.me) banner = { text: m.type ? 'Heavy marble for 8 seconds' : 'Next strike is supercharged', t: 0 };
        } else if (m.k === 'ok') { ready = performance.now() + cool; sfx.flick(); }
        else if (m.k === 'out') {
          const o = balls.get(m.id);
          if (o) falls.push({ n: seat.get(m.id), x: o.x, y: o.y, px: m.x, py: m.y, t: 0 });
          balls.delete(m.id); sfx.pocket();
          burst(m.x, m.y, HUES[((seat.get(m.id) || 1) - 1) % 10], 36); shake = 1;
          banner = { text: m.id === api.me ? 'You’re out!' : m.by === api.me ? `You knocked out ${name(m.id)}!` : `${name(m.id)} is out!`, t: 0 };
          if (m.id === api.me) { drag = null; note = 'You were pocketed. Watch who survives.'; }
          else note = m.by ? `${name(m.by)} pocketed ${name(m.id)}` : `${name(m.id)} fell in`;
        }
      },
      frame(dt, now) {
        const { W, HT, dpr } = api.view(), c = api.ctx;
        const tall = HT > W, top = 70, aw = W - 8, ah = HT - top - 58;
        const k = Math.min(aw / (tall ? 1048 : 1648), ah / (tall ? 1648 : 1048));
        const upright = () => { if (tall) c.rotate(-Math.PI / 2); };   // keeps numbers and names readable
        c.save(); c.setTransform(dpr, 0, 0, dpr, 0, 0);
        c.fillStyle = '#0d0820'; c.fillRect(0, 0, W, HT);
        shake = Math.max(0, shake - dt * 4);
        c.translate(W / 2 + (Math.random() - .5) * shake * 10, top + ah / 2 + (Math.random() - .5) * shake * 10);
        c.scale(k, k); if (tall) c.rotate(Math.PI / 2); c.translate(-800, -500);
        const disc = (x, y, r, f) => { c.fillStyle = f; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
        const ring = (x, y, r, col, w) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.arc(x, y, r, 0, 7); c.stroke(); };
        c.fillStyle = '#8a5a2e'; c.fillRect(-24, -24, 1648, 1048);      // wooden frame
        c.fillStyle = '#12302e'; c.fillRect(0, 0, 1600, 1000);          // dark matte felt for contrast
        ring(800, 500, 250, 'rgba(255,255,255,.12)', 4);
        for (const [x, y, r] of POCKETS) { disc(x, y, r * z, '#000'); ring(x, y, r * z, '#d9a85c', 7); }
        c.textAlign = 'center'; c.textBaseline = 'middle';
        for (const [x, y, type] of ups) {
          disc(x, y, 32 + Math.sin(now / 200) * 4, type ? '#4cc9f0' : '#ffd23f');
          c.save(); c.translate(x, y); upright(); c.font = '34px system-ui'; c.fillText(type ? '🛡️' : '⚡', 0, 2); c.restore();
        }
        for (const [id, b] of balls) {
          const f = Math.min(1, dt * 22); b.x += (b.tx - b.x) * f; b.y += (b.ty - b.y) * f;
          disc(b.x + 6, b.y + 9, R, 'rgba(0,0,0,.45)');
          c.save(); c.translate(b.x, b.y); upright(); c.drawImage(sprite(seat.get(id) || 1), -R, -R, R * 2, R * 2); c.restore();
          if (b.fl & 1) ring(b.x, b.y, R + 4, '#ffd23f', 6);
          if (b.fl & 2) ring(b.x, b.y, R + 10, '#4cc9f0', 8);
          const me = id === api.me;
          if (me) ring(b.x, b.y, R + 8 + Math.sin(now / 180) * 3, '#fff', 5);
          c.font = `800 ${Math.max(20, 11 / k)}px system-ui`; c.textAlign = 'center'; c.fillStyle = me ? '#fff' : 'rgba(255,255,255,.7)';
          c.save(); c.translate(b.x, b.y); upright(); c.fillText(me ? 'YOU' : name(id).slice(0, 8), 0, R + Math.max(18, 11 / k)); c.restore();
        }
        falls = falls.filter(f => (f.t += dt * 2.5) < 1);
        for (const f of falls) { const r = R * (1 - f.t); c.drawImage(sprite(f.n), f.x + (f.px - f.x) * f.t - r, f.y + (f.py - f.y) * f.t - r, r * 2, r * 2); }
        sparks = sparks.filter(s => (s.t += dt * 4) < 1);
        for (const s of sparks) ring(s.x, s.y, 8 + s.t * 60 * s.s, `rgba(255,255,255,${1 - s.t})`, 4);
        bits = bits.filter(q => (q.t += dt * 1.6) < 1);
        for (const q of bits) { q.x += q.vx * dt; q.y += q.vy * dt; c.globalAlpha = 1 - q.t; disc(q.x, q.y, 9 * (1 - q.t) + 2, q.col); }
        c.globalAlpha = 1;
        const mine = balls.get(api.me), wait = Math.max(0, ready - now) / cool;
        if (mine && wait) { c.strokeStyle = '#ffd23f'; c.lineWidth = 6; c.beginPath(); c.arc(mine.x, mine.y, R + 16, -1.57, -1.57 + 6.28 * (1 - wait)); c.stroke(); }
        const aim = drag && mine ? power() : null;
        if (aim) {
          c.strokeStyle = `hsl(${120 - aim.p * 120},100%,60%)`; c.lineWidth = 8; c.setLineDash([18, 12]); c.beginPath();
          const len = 50 + aim.p * 230, wx = tall ? aim.uy : aim.ux, wy = tall ? -aim.ux : aim.uy;   // screen -> board, same as the strike
          c.moveTo(mine.x, mine.y); c.lineTo(mine.x + wx * len, mine.y + wy * len); c.stroke(); c.setLineDash([]);
        }
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        const bw = Math.min(320, W - 40), bx = (W - bw) / 2, by = HT - 30;
        c.fillStyle = 'rgba(255,255,255,.18)'; c.fillRect(bx, by, bw, 12);
        if (aim) { c.fillStyle = `hsl(${120 - aim.p * 120},100%,55%)`; c.fillRect(bx, by, bw * aim.p, 12); }
        c.fillStyle = '#fff'; c.font = '14px system-ui'; c.textAlign = 'center';
        c.fillText(`${note}  (${balls.size} left)`, W / 2, HT - 44, W - 20);
        if (banner && (banner.t += dt) < 1.8) {
          c.globalAlpha = Math.min(1, (1.8 - banner.t) * 3);
          c.font = `800 ${Math.round(Math.min(42, W / 13) * (1 + Math.max(0, .2 - banner.t)))}px 'Bricolage Grotesque',system-ui`;
          c.lineWidth = 7; c.strokeStyle = '#1b0f3a'; c.lineJoin = 'round'; c.textBaseline = 'middle';
          c.strokeText(banner.text, W / 2, HT * .24, W - 24); c.fillStyle = '#ffd23f'; c.fillText(banner.text, W / 2, HT * .24, W - 24);
        }
        c.restore();
      },
      hud(now) { const s = Math.max(0, Math.ceil((deadline - now) / 1000)); return deadline ? Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') : ''; },
      unmount() { hit.remove(); },
    };
  },
};
})();
