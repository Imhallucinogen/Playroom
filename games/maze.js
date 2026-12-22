// Maze Race: everyone races through the SAME maze. The whole maze, the start and the exit are visible; the
// challenge is reading the maze and steering quickly. The server owns positions: it validates every step
// (walls, speed), so nobody can walk through walls or teleport. Move by keyboard, or hold the mouse / a finger.
const N = 24;                       // maze is N x N cells (16 = easy, 24 = normal, 32 = hard)
const NEWEST = 0.6;                 // growing-tree mix: higher = longer corridors, lower = more short dead ends
const LOOPS = 0.01;                 // share of extra wall removals (a few loops add alternative routes)
const STEP_MS = 80;                 // fastest allowed step (about 12 cells per second)
const MAX_MS = 3 * 60000;           // round limit
const GRACE_MS = 30000;             // time left for everyone else once somebody escapes
const DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0];   // N E S W  (bit 1<<d marks an open passage)
const pick = a => a[Math.floor(Math.random() * a.length)];

function generate() {
  const m = new Uint8Array(N * N), seen = new Uint8Array(N * N);
  const s = Math.floor(Math.random() * N * N), list = [s]; seen[s] = 1;
  while (list.length) {
    const i = Math.random() < NEWEST ? list.length - 1 : Math.floor(Math.random() * list.length), c = list[i];
    const x = c % N, y = (c / N) | 0, opts = [];
    for (let d = 0; d < 4; d++) { const nx = x + DX[d], ny = y + DY[d]; if (nx >= 0 && ny >= 0 && nx < N && ny < N && !seen[ny * N + nx]) opts.push(d); }
    if (!opts.length) { list[i] = list[list.length - 1]; list.pop(); continue; }
    const d = pick(opts), n = (y + DY[d]) * N + x + DX[d];
    m[c] |= 1 << d; m[n] |= 1 << ((d + 2) % 4); seen[n] = 1; list.push(n);
  }
  for (let k = Math.round(N * N * LOOPS); k > 0; k--) {
    const c = Math.floor(Math.random() * N * N), d = Math.floor(Math.random() * 4), x = c % N, y = (c / N) | 0, nx = x + DX[d], ny = y + DY[d];
    if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
    m[c] |= 1 << d; m[ny * N + nx] |= 1 << ((d + 2) % 4);
  }
  return m;
}
function bfs(m, from) {             // distances along open passages
  const dist = new Int16Array(N * N).fill(-1), q = [from]; dist[from] = 0;
  for (let h = 0; h < q.length; h++) {
    const i = q[h];
    for (let d = 0; d < 4; d++) if (m[i] & (1 << d)) { const j = i + DX[d] + DY[d] * N; if (dist[j] < 0) { dist[j] = dist[i] + 1; q.push(j); } }
  }
  return { dist, last: q[q.length - 1] };
}
function build() {                  // try a few mazes, keep the one with the longest start-to-exit route
  let best = null;
  for (let t = 0; t < 10; t++) {
    const m = generate(), start = pick([0, N - 1, N * (N - 1), N * N - 1]), { dist } = bfs(m, start);
    let far = start;                // exit = the cell with the longest route that is also well away on the board
    for (let i = 0; i < N * N; i++) if (dist[i] > dist[far] && Math.abs((i % N) - (start % N)) + Math.abs(((i / N) | 0) - ((start / N) | 0)) >= N) far = i;
    if (!best || dist[far] > best.len) best = { m, start, exit: far, len: dist[far] };
  }
  best.fromExit = bfs(best.m, best.exit).dist;
  return best;
}
const fmt = ms => { const s = Math.round(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

module.exports = {
  id: 'maze', name: 'Maze Race', icon: '🌀', min: 1, max: 30,
  desc: 'One big maze for everyone. Find the way from start to exit first. Mouse, touch or keys.',
  create(ctx) {
    const ps = new Map();
    let M, exit, startIdx, fromExit, hex = '', t0 = 0, deadline = 0, finCount = 0, dirty = false, lastPush = 0;
    const left = () => Math.max(0, deadline - Date.now());
    const goMsg = () => ({ k: 'go', n: N, m: hex, s: startIdx, e: exit, left: left() });
    const oth = () => ({ k: 'oth', o: [...ps].filter(([, p]) => !p.fin).map(([id, p]) => [id, p.idx % N, (p.idx / N) | 0]) });
    return {
      until: 0,
      start(ids, now) {
        const b = build(); M = b.m; exit = b.exit; startIdx = b.start; fromExit = b.fromExit;
        hex = Array.from(M, v => v.toString(16)).join('');
        t0 = now; deadline = now + MAX_MS;
        for (const id of ids) ps.set(id, { idx: startIdx, last: 0, fin: 0, t: 0 });
        ctx.broadcast(goMsg()); ctx.broadcast(oth());
      },
      msg(id, m) {
        if (m.k !== 'mv') return;
        const p = ps.get(id); if (!p || p.fin) return;
        const d = m.d | 0, now = Date.now(), at = () => ctx.send(id, { k: 'me', x: p.idx % N, y: (p.idx / N) | 0 });
        if (d < 0 || d > 3 || now - p.last < STEP_MS || !(M[p.idx] & (1 << d))) return at();   // wall, too fast, or junk: just re-sync
        p.last = now; p.idx += DX[d] + DY[d] * N; at(); dirty = true;
        if (p.idx === exit) {
          p.fin = ++finCount; p.t = now - t0;
          if (p.fin === 1) deadline = Math.min(deadline, now + GRACE_MS);
          ctx.broadcast({ k: 'fin', id, place: p.fin, time: fmt(p.t), left: left() });
        }
      },
      leave(id) { ps.delete(id); dirty = true; },
      snapshot(id) { ctx.send(id, goMsg()); ctx.send(id, oth()); for (const [fid, p] of ps) if (p.fin) ctx.send(id, { k: 'fin', id: fid, place: p.fin, time: fmt(p.t), left: left() }); },
      tick(now) {
        if (dirty && now - lastPush >= 100) { dirty = false; lastPush = now; ctx.broadcast(oth()); }
        const all = [...ps.values()];
        if (all.length && !all.every(p => p.fin) && now < deadline) return;
        const rows = [...ps].map(([id, p]) => ({ id, p }))
          .sort((a, b) => (a.p.fin && b.p.fin) ? a.p.fin - b.p.fin : a.p.fin ? -1 : b.p.fin ? 1 : fromExit[a.p.idx] - fromExit[b.p.idx])
          .map(({ id, p }, i) => ({ id, rank: i + 1, detail: p.fin ? fmt(p.t) : fromExit[p.idx] + ' steps away', nowin: !p.fin }));
        ctx.finish(rows);
      },
    };
  },
};
