// Brim: fill your glass to the rim, not one drop more. Server-side water sim (unchanged from v1).
const TICK = 50, CAP = 403.6, QMAX = 80, OPEN = 1.0, CLOSE = 0.25, DELAY = 4, LIMIT = 1.015, ROUND_MS = 25000;
const fresh = () => ({ vol: 0, o: 0, on: false, st: 0, pipe: Array(DELAY).fill(0) });

module.exports = {
  id: 'brim', name: 'Brim', icon: '🥛', min: 1, max: 30,
  desc: 'Fill your glass to the rim. Not one drop more.',
  create(ctx) {
    const ps = new Map();
    const snap = () => ({ k: 's', ps: [...ps].map(([id, p]) => [id, +p.o.toFixed(2), +(p.vol / CAP).toFixed(4), p.st]) });
    const inst = {
      until: 0,
      start(ids, now) { for (const id of ids) ps.set(id, fresh()); inst.until = now + ROUND_MS; },
      msg(id, m) {
        const p = ps.get(id); if (!p || p.st !== 0) return;
        if (m.k === 'tap') p.on = !!m.on;
        else if (m.k === 'lock') { p.st = 1; p.on = false; }
      },
      leave(id) { ps.delete(id); },
      snapshot(id) { ctx.send(id, snap()); },
      tick(now) {
        const dt = TICK / 1000;
        for (const p of ps.values()) {
          if (now >= inst.until && p.st === 0) { p.st = 1; p.on = false; }
          if (p.st === 2) continue;
          p.o = Math.min(1, Math.max(0, p.o + (p.on && p.st === 0 ? dt / OPEN : -dt / CLOSE)));
          p.pipe.push(QMAX * p.o * dt);
          p.vol += p.pipe.shift();
          if (p.vol > CAP * LIMIT) { p.st = 2; p.on = false; p.o = 0; }
        }
        ctx.broadcast(snap());
        if ([...ps.values()].every(p => p.st === 2 || (p.st === 1 && p.o === 0 && p.pipe.every(x => x === 0)))) {
          const rows = [...ps].map(([id, p]) => ({ id, f: p.vol / CAP, spill: p.st === 2 }))
            .sort((a, b) => a.spill - b.spill || b.f - a.f)
            .map((r, i) => ({ ...r, rank: i + 1, detail: r.spill ? 'spilled' : (r.f * 100).toFixed(2) + '%', pts: r.spill ? 0 : undefined, nowin: r.spill }));
          ctx.finish(rows);
        }
      },
    };
    return inst;
  },
};
