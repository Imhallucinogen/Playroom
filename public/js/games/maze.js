// Maze Race client: the whole maze is visible. Steer with arrow keys / WASD, or hold the mouse (or a finger) and
// drag toward where you want to go. There is no auto-pathing: you read the maze yourself. The server validates
// every step; this file only draws and asks for steps.
(() => {
const KEYS = { ArrowUp: 0, w: 0, W: 0, ArrowRight: 1, d: 1, D: 1, ArrowDown: 2, s: 2, S: 2, ArrowLeft: 3, a: 3, A: 3 };
const SEND_GAP = 90;                                           // a little slower than the server's limit, so steps are never refused

window.GAMES.maze = {
  mount(api) {
    const { esc, sfx } = api;
    const root = document.createElement('div'); root.className = 'mz-root';
    root.innerHTML = '<div class="mz-hit"></div><div class="mz-fin sheet" hidden></div><div class="mz-msg">Get ready…</div>';
    api.stage.appendChild(root);
    const hit = root.querySelector('.mz-hit'), finEl = root.querySelector('.mz-fin'), msgEl = root.querySelector('.mz-msg');

    let n = 0, mask = null, startIdx = -1, exitIdx = -1;
    let pos = { x: 0, y: 0 }, disp = { x: 0, y: 0 }, trail = new Set(), others = new Map(), fins = [];
    let deadline = 0, started = false, finished = false, spec = false, waiting = false, sentAt = 0, lastSend = 0, ptr = null;
    let lay = { ox: 0, oy: 0, cs: 20 };
    const held = [];

    function showFin() {
      finEl.hidden = !fins.length;
      finEl.innerHTML = '<b>🏁 Escaped</b>' + fins.slice(0, 3).map(f => `<div>${f.place}. ${esc((api.players.get(f.id) || { name: '?' }).name)} · ${esc(f.time)}</div>`).join('');
    }
    // steering: head toward the pointer along the longer axis; if a wall blocks that, try the other axis.
    // (No pathfinding: the player decides the route, the maze can and will block them.)
    function steer() {
      const cs = lay.cs, dx = ptr.x - (lay.ox + (disp.x + .5) * cs), dy = ptr.y - (lay.oy + (disp.y + .5) * cs), dead = cs * .45;
      const opts = [];
      if (Math.abs(dx) >= dead) opts.push([Math.abs(dx), dx > 0 ? 1 : 3]);
      if (Math.abs(dy) >= dead) opts.push([Math.abs(dy), dy > 0 ? 2 : 0]);
      opts.sort((a, b) => b[0] - a[0]);
      for (const [, d] of opts) if (mask[pos.y * n + pos.x] & (1 << d)) return d;
      return -1;
    }

    hit.addEventListener('pointerdown', e => { e.preventDefault(); try { hit.setPointerCapture(e.pointerId); } catch (_) {} ptr = { x: e.clientX, y: e.clientY }; });
    hit.addEventListener('pointermove', e => { if (ptr) ptr = { x: e.clientX, y: e.clientY }; });
    const end = () => { ptr = null; };
    hit.addEventListener('pointerup', end); hit.addEventListener('pointercancel', end);
    hit.addEventListener('contextmenu', e => e.preventDefault());
    const onKey = e => {
      if (!(e.key in KEYS) || (e.target && e.target.tagName === 'INPUT')) return;
      e.preventDefault(); const src = e.key;
      if (e.type === 'keydown') { if (!held.some(h => h.src === src)) held.push({ src, d: KEYS[src] }); }
      else { const i = held.findIndex(h => h.src === src); if (i >= 0) held.splice(i, 1); }
    };
    addEventListener('keydown', onKey); addEventListener('keyup', onKey);

    return {
      msg(m) {
        if (m.k === 'go') {
          n = m.n; mask = Uint8Array.from(m.m, ch => parseInt(ch, 16)); startIdx = m.s; exitIdx = m.e;
          pos = { x: startIdx % n, y: (startIdx / n) | 0 }; disp = { ...pos }; trail = new Set([startIdx]);
          deadline = performance.now() + m.left; spec = !api.part().has(api.me); started = true;
          msgEl.textContent = spec ? 'A maze race is in progress. You’ll play the next game.' : 'Hold the mouse / finger and drag toward where you want to go, or use arrow keys / WASD. Reach the 🏁 first!';
        } else if (m.k === 'me') {
          waiting = false; pos = { x: m.x, y: m.y }; trail.add(m.y * n + m.x);
        } else if (m.k === 'oth') {
          const next = new Map();
          for (const [id, x, y] of m.o) { const p = others.get(id); next.set(id, { x, y, dx: p ? p.dx : x, dy: p ? p.dy : y }); }
          others = next;
        } else if (m.k === 'fin') {
          fins.push(m); deadline = performance.now() + m.left; showFin();
          if (m.id === api.me) { finished = true; held.length = 0; ptr = null; sfx.finish(); msgEl.textContent = `You escaped! #${m.place} in ${m.time}. Waiting for the others…`; }
          else { sfx.blip(); if (!finished && m.place === 1) msgEl.textContent = 'Someone found the exit! The clock is running out…'; }
        }
      },
      frame(dt, now) {
        if (started && !spec && !finished) {                     // one step at a time: wait for the server's answer
          if (waiting && now - sentAt > 600) waiting = false;
          const d = held.length ? held[held.length - 1].d : ptr ? steer() : -1;
          if (d >= 0 && !waiting && now - lastSend >= SEND_GAP) { api.send({ k: 'mv', d }); waiting = true; sentAt = lastSend = now; }
        }
        if (!started) return;
        const { W, HT, dpr } = api.view(), c = api.ctx, INK = api.ink;
        const k = Math.min(1, dt * 16); disp.x += (pos.x - disp.x) * k; disp.y += (pos.y - disp.y) * k;
        for (const o of others.values()) { o.dx += (o.x - o.dx) * k; o.dy += (o.y - o.dy) * k; }
        // the whole maze is always on screen, as large as fits
        const top = 78, cs = Math.max(10, Math.floor(Math.min(W - 12, HT - top - 44) / n));
        const ox = (W - n * cs) / 2, oy = top + (HT - top - 44 - n * cs) / 2;
        lay = { ox, oy, cs };
        c.save(); c.setTransform(dpr, 0, 0, dpr, 0, 0);
        c.fillStyle = 'rgba(27,15,58,.55)'; c.fillRect(0, 0, W, HT);
        c.fillStyle = '#fffdf7'; c.fillRect(ox, oy, n * cs, n * cs);
        const cell = (i, col) => { c.fillStyle = col; c.fillRect(ox + (i % n) * cs, oy + ((i / n) | 0) * cs, cs, cs); };
        cell(startIdx, '#2ee6a6'); cell(exitIdx, '#ffd23f');
        c.fillStyle = 'rgba(46,230,166,.35)'; for (const i of trail) if (i !== startIdx) c.fillRect(ox + (i % n) * cs + cs * .3, oy + ((i / n) | 0) * cs + cs * .3, cs * .4, cs * .4);
        c.textAlign = 'center'; c.textBaseline = 'middle';
        c.font = `800 ${Math.round(cs * .5)}px system-ui`; c.fillStyle = INK; c.fillText('S', ox + ((startIdx % n) + .5) * cs, oy + (((startIdx / n) | 0) + .5) * cs + 1);
        c.font = Math.round(cs * .7) + 'px system-ui'; c.fillText('🏁', ox + ((exitIdx % n) + .5) * cs, oy + (((exitIdx / n) | 0) + .5) * cs + 1);
        c.strokeStyle = INK; c.lineWidth = Math.max(2, cs * .09); c.lineCap = 'round'; c.beginPath();
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
          const m = mask[y * n + x], px = ox + x * cs, py = oy + y * cs;
          if (!(m & 1)) { c.moveTo(px, py); c.lineTo(px + cs, py); }
          if (!(m & 2)) { c.moveTo(px + cs, py); c.lineTo(px + cs, py + cs); }
          if (!(m & 4)) { c.moveTo(px, py + cs); c.lineTo(px + cs, py + cs); }
          if (!(m & 8)) { c.moveTo(px, py); c.lineTo(px, py + cs); }
        }
        c.stroke();
        const dot = (x, y, id, r, me) => {
          const cx = ox + (x + .5) * cs, cy = oy + (y + .5) * cs;
          c.fillStyle = api.color(id); c.beginPath(); c.arc(cx, cy, r, 0, 7); c.fill();
          c.lineWidth = me ? 3 : 1.5; c.strokeStyle = me ? '#fff' : INK; c.stroke();
          if (me) { c.lineWidth = 1.5; c.strokeStyle = INK; c.beginPath(); c.arc(cx, cy, r + 2, 0, 7); c.stroke(); }
          const p = api.players.get(id); c.fillStyle = INK; c.font = `800 ${Math.max(8, Math.round(r * 1.15))}px 'Bricolage Grotesque',system-ui`; c.fillText(p ? p.name.slice(0, 1).toUpperCase() : '?', cx, cy + 1);
        };
        for (const [id, o] of others) if (id !== api.me) dot(o.dx, o.dy, id, cs * .3, false);
        if (!finished) dot(disp.x, disp.y, api.me, cs * .36, true);
        c.restore();
      },
      hud(now) { if (!deadline) return ''; const s = Math.max(0, Math.ceil((deadline - now) / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); },
      unmount() { removeEventListener('keydown', onKey); removeEventListener('keyup', onKey); root.remove(); },
    };
  },
};
})();
