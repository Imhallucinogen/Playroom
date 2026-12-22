// Odd One Out: a grid of look-alike emoji with ONE different. Everyone races to tap it. 8 quick rounds, the grid
// grows each round. Faster taps earn more (5 / 3 / 2 / 1 points); a wrong tap freezes you for 2 seconds. Later rounds use mirrored symbols and letters.
const ROUNDS = 8, ROUND_MS = 14000, AFTER_FIRST_MS = 6000, PAUSE_MS = 1800, LOCK_MS = 2000, GAIN = [5, 3, 2];
const SIZES = [5, 6, 6, 7, 7, 8, 8, 9];          // grid side per round
// look-alike sets get nastier as the game goes: similar emoji -> mirrored/rotated symbols -> mirrored letters
const TIERS = [
  [['😠', '😡'], ['🌕', '🌖'], ['😐', '😑'], ['🍊', '🍋'], ['🚗', '🚙'], ['🐱', '🐈'], ['🍎', '🍏'], ['🔵', '🟣'], ['😀', '😃']],
  [['🌓', '🌗'], ['👈', '👉'], ['🕐', '🕜'], ['🕑', '🕝'], ['🕒', '🕞'], ['🌑', '🌚'], ['🔃', '🔄'], ['😄', '😁'], ['🌒', '🌘']],
  [['b', 'd'], ['p', 'q'], ['6', '9'], ['O', 'Q'], ['E', 'F'], ['C', 'G'], ['M', 'W'], ['n', 'u'], ['5', 'S'], ['2', 'Z'], ['R', 'P']],
];
const tierOf = round => round <= 2 ? 0 : round <= 5 ? 1 : 2;
const pick = a => a[Math.floor(Math.random() * a.length)];

module.exports = {
  id: 'oddone', name: 'Odd One Out', icon: '🔍', min: 1, max: 30,
  desc: 'Spot the one that is different before everyone else. Starts easy, gets nasty.',
  create(ctx) {
    const ps = new Map();                         // id -> { pts, lock }
    let round = 0, ph = 'lead', odd = -1, cells = [], size = 4, deadline = 0, nextAt = 0, order = [], used = [];
    const scores = () => [...ps].map(([id, p]) => [id, p.pts]);
    const roundMsg = now => ({ k: 'r', n: round, total: ROUNDS, size, cells, jit: round >= 4, left: Math.max(0, deadline - now), done: order.map(o => [o.id, o.gain]), scores: scores() });

    function begin(now) {
      round++; ph = 'round'; order = [];
      size = SIZES[round - 1];
      const tier = TIERS[tierOf(round)]; let pool = tier.filter(p => !used.includes(p)); if (!pool.length) pool = tier;
      const pair = pick(pool); used.push(pair); if (used.length > 8) used.shift();
      const flip = Math.random() < .5, [a, b] = flip ? [pair[1], pair[0]] : pair;
      odd = Math.floor(Math.random() * size * size);
      cells = Array.from({ length: size * size }, (_, i) => i === odd ? b : a);
      for (const p of ps.values()) p.lock = 0;
      deadline = now + ROUND_MS; ctx.broadcast(roundMsg(now));
    }
    function endRound(now) {
      ph = 'pause'; nextAt = now + PAUSE_MS;
      ctx.broadcast({ k: 'e', odd, scores: scores(), last: round === ROUNDS });
    }
    return {
      until: 0,
      start(ids, now) { for (const id of ids) ps.set(id, { pts: 0, lock: 0 }); ph = 'lead'; nextAt = now + 1200; ctx.broadcast({ k: 'lead' }); },
      msg(id, m) {
        if (m.k !== 't' || ph !== 'round') return;
        const p = ps.get(id), now = Date.now(), i = m.i | 0;
        if (!p || now < p.lock || order.some(o => o.id === id) || i < 0 || i >= cells.length) return;
        if (i === odd) {
          const gain = GAIN[order.length] || 1; p.pts += gain; order.push({ id, gain });
          ctx.broadcast({ k: 'a', id, gain, scores: scores() });
          if (order.length === 1) deadline = Math.min(deadline, now + AFTER_FIRST_MS);
        } else { p.lock = now + LOCK_MS; ctx.send(id, { k: 'bad', left: LOCK_MS }); }
      },
      leave(id) { ps.delete(id); },
      snapshot(id) { if (ph === 'round') ctx.send(id, roundMsg(Date.now())); else ctx.send(id, { k: 'lead' }); ctx.send(id, { k: 'sc', scores: scores() }); },
      tick(now) {
        if (ph === 'lead') { if (now >= nextAt) begin(now); }
        else if (ph === 'round') { if (now >= deadline || (ps.size && order.length >= ps.size)) endRound(now); }
        else if (ph === 'pause' && now >= nextAt) {
          if (round >= ROUNDS) {
            const list = [...ps].map(([id, p]) => ({ id, pts: p.pts }));
            ctx.finish(list.map(x => ({ id: x.id, rank: 1 + list.filter(o => o.pts > x.pts).length, detail: x.pts + ' pts', nowin: false }))
              .sort((a, b) => a.rank - b.rank));
          } else begin(now);
        }
      },
    };
  },
};
