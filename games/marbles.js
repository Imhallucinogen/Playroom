// Marble Royale: flick your marble, knock the others into the pockets. Server-side physics.
const BW = 1600, BH = 1000, R = 26, COOL = 1200, VMAX = 2400, MAX_MS = 120000, SUDDEN = 45000;
const POCKETS = [[30, 30, 50], [1570, 30, 50], [30, 970, 50], [1570, 970, 50], [800, 22, 43], [800, 978, 43]];

module.exports = {
  id: 'marbles', name: 'Marble Royale', icon: '🔮', min: 2, max: 30,
  desc: 'Drag, release, crash. Knock the others into the pockets.',
  create(ctx) {
    const ps = new Map();
    let t0 = 0, endAt = 0, scale = 1, hits = [], ups = [], nextUp = 0;
    const live = () => [...ps.values()].filter(p => !p.out);
    const go = () => ({ k: 'go', ps: [...ps.values()].map(p => [p.id, p.n]), cool: COOL, left: Math.max(0, t0 + MAX_MS - Date.now()) });
    const state = () => ({ k: 's', z: +scale.toFixed(2), u: ups, b: live().map(p => [p.id, Math.round(p.x), Math.round(p.y), (p.boost ? 1 : 0) | (p.heavy > Date.now() ? 2 : 0)]), h: hits });

    function step(dt, now) {
      const L = live();
      for (const p of L) {
        p.x += p.vx * dt; p.y += p.vy * dt;
        const v = Math.hypot(p.vx, p.vy), k = v ? Math.max(0, v * Math.exp(-1.2 * dt) - 45 * dt) / v : 0;
        p.vx *= k; p.vy *= k;
        for (const [a, va] of [['x', 'vx'], ['y', 'vy']]) if (p[a] < R || p[a] > (a === 'x' ? BW : BH) - R) {
          p[a] = p[a] < R ? R : (a === 'x' ? BW : BH) - R;
          if (Math.abs(p[va]) > 150) hits.push([Math.round(p.x), Math.round(p.y), Math.round(Math.abs(p[va]) * .5), 1]);
          p[va] *= -.8;
        }
      }
      for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
        const a = L[i], b = L[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || .01;
        if (d >= R * 2) continue;
        const nx = dx / d, ny = dy / d, push = (R * 2 - d) / 2, rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
        a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push;
        if (rel <= 0) continue;
        const faster = Math.hypot(a.vx, a.vy) > Math.hypot(b.vx, b.vy) ? a : b, other = faster === a ? b : a;
        other.by = faster.id; other.byAt = now;
        const ma = a.heavy > now ? 3 : 1, mb = b.heavy > now ? 3 : 1, j2 = rel * 1.94 / (1 / ma + 1 / mb);   // bouncy glass
        a.vx -= j2 / ma * nx; a.vy -= j2 / ma * ny; b.vx += j2 / mb * nx; b.vy += j2 / mb * ny;
        if (rel > 60) hits.push([Math.round((a.x + b.x) / 2), Math.round((a.y + b.y) / 2), Math.round(rel), 0, a.id, b.id]);
      }
      for (const p of L) ups = ups.filter(([x, y, type]) => {
        if (Math.hypot(p.x - x, p.y - y) > R + 30) return true;
        if (type) p.heavy = now + 8000; else p.boost = true;
        ctx.broadcast({ k: 'up', id: p.id, type, x, y });
        return false;
      });
      for (const p of L) for (const [x, y, r] of POCKETS) if (Math.hypot(p.x - x, p.y - y) < r * scale) {
        p.out = now - t0;
        const k = now - p.byAt < 4000 ? ps.get(p.by) : null;
        if (k) k.kos++;
        ctx.broadcast({ k: 'out', id: p.id, by: k ? k.id : 0, x, y });
        break;
      }
    }

    return {
      until: 0,
      start(ids, now) {
        t0 = now; nextUp = now + 6000; this.until = now + MAX_MS;
        const order = [...ids].sort(() => Math.random() - .5);
        order.forEach((id, i) => {
          const a = i / order.length * Math.PI * 2 + .1;
          ps.set(id, { id, n: i + 1, x: 800 + Math.cos(a) * 560, y: 500 + Math.sin(a) * 350, vx: 0, vy: 0, next: now + 1500, out: 0, kos: 0, by: 0, byAt: 0 });
        });
        ctx.broadcast(go()); ctx.broadcast(state());
      },
      msg(id, m) {
        const p = ps.get(id), now = Date.now();
        if (m.k !== 'f' || !p || p.out || now < p.next) return;
        let x = +m.x, y = +m.y; const len = Math.hypot(x, y);
        if (!Number.isFinite(len) || len < .05) return;
        const v = VMAX * Math.min(1, len) * (p.boost ? 1.4 : 1);
        p.boost = false;
        p.vx = x / len * v; p.vy = y / len * v; p.next = now + COOL;
        ctx.send(id, { k: 'ok' });
      },
      leave(id) { ps.delete(id); },
      snapshot(id) { ctx.send(id, go()); ctx.send(id, state()); },
      tick(now) {
        scale = 1 + Math.min(1, Math.max(0, now - t0 - SUDDEN) / 60000) * .4;   // sudden death: pockets grow
        hits = [];
        if (now >= nextUp && ups.length < 2) {
          nextUp = now + 9000;
          ups.push([Math.round(200 + Math.random() * 1200), Math.round(180 + Math.random() * 640), Math.random() < .5 ? 0 : 1]);
        }
        for (let i = 0; i < 10; i++) step(.005, now);
        hits = hits.sort((a, b) => b[2] - a[2]).slice(0, 6);
        ctx.broadcast(state());
        if (live().length > 1 && now - t0 < MAX_MS) return;
        if (!endAt) endAt = now + 1200;              // let the last plunk be heard
        if (now < endAt) return;
        const score = p => p.out ? p.out : 1e9 + p.kos;
        const all = [...ps.values()].sort((a, b) => score(b) - score(a));
        ctx.finish(all.map((p, i) => ({ id: p.id, rank: i + 1, detail: `${p.out ? 'pocketed' : 'survived'}, ${p.kos} KO` })));
      },
    };
  },
};
