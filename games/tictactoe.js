// Tic-Tac-Toe: knockout bracket for up to 30 players. Everyone else watches live boards.
// Draws are replayed with sides swapped; a third draw is settled by coin flip.
const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
const MOVE_MS = 15000, PAUSE_MS = 1700, MAX_MISSES = 3, EMPTY = '.........';
const hasWin = b => LINES.some(([a, c, d]) => b[a] !== '.' && b[a] === b[c] && b[a] === b[d]);
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

module.exports = {
  id: 'tictactoe', name: 'Tic-Tac-Toe', icon: '⭕', min: 2, max: 30,
  desc: 'Knockout bracket. Win your match to move on.',
  create(ctx) {
    let alive = [], round = 0, label = '', matches = [], bye = null, advanceAt = 0;
    const hadBye = new Set(), elim = new Map(), everyone = new Set();

    const state = now => ({
      k: 'st', label, round, bye,
      out: [...elim.keys()],
      matches: matches.map(m => ({
        a: m.a, b: m.b, x: m.x, o: m.o, bd: m.board, turn: m.turn, over: m.over, win: m.winner,
        dr: m.draws, coin: m.coin ? 1 : 0, pause: m.pause ? 1 : 0,
        left: m.over || m.pause ? 0 : Math.max(0, m.deadline - now),
      })),
    });
    const push = () => ctx.broadcast(state(Date.now()));

    function next(now) {
      alive = alive.filter(id => ctx.present(id) && !elim.has(id));
      if (alive.length <= 1) return end();
      round++; bye = null;
      const n = alive.length;
      label = n <= 2 ? 'Final' : n <= 4 ? 'Semi-finals' : n <= 8 ? 'Quarter-finals' : 'Round ' + round;
      let pool = alive.slice();
      if (n % 2) {
        const fresh = pool.filter(id => !hadBye.has(id)), c = fresh.length ? fresh : pool;
        bye = c[Math.floor(Math.random() * c.length)]; hadBye.add(bye); pool = pool.filter(id => id !== bye);
      }
      matches = [];
      for (let i = 0; i < pool.length; i += 2) {
        const a = pool[i], b = pool[i + 1];
        matches.push({ a, b, x: a, o: b, board: EMPTY, turn: a, over: false, winner: null, draws: 0, coin: false, pause: 0, deadline: now + MOVE_MS, miss: { [a]: 0, [b]: 0 } });
      }
      advanceAt = 0; push();
    }

    function end() {
      const champ = alive.find(id => ctx.present(id) && !elim.has(id));
      const key = id => id === champ ? Infinity : (elim.get(id) || 0);
      const rows = [...everyone].map(id => {
        const rank = 1 + [...everyone].filter(o => key(o) > key(id)).length;
        return { id, rank, detail: rank === 1 ? 'Champion' : rank === 2 ? 'Runner-up' : 'Out in round ' + key(id), nowin: rank !== 1 };
      }).sort((a, b) => a.rank - b.rank);
      ctx.finish(champ ? rows : []);
    }

    function finishMatch(m, winner, coin) {
      if (m.over) return;
      const loser = winner === m.a ? m.b : m.a;
      m.over = true; m.winner = winner; m.turn = 0; m.coin = !!coin; m.pause = 0;
      elim.set(loser, round);
    }

    function play(m, i, id, now, real) {
      if (m.board[i] !== '.') return;
      m.board = m.board.slice(0, i) + (id === m.x ? 'X' : 'O') + m.board.slice(i + 1);
      if (real) m.miss[id] = 0;
      if (hasWin(m.board)) finishMatch(m, id);
      else if (!m.board.includes('.')) {
        m.draws++;
        if (m.draws >= 3) finishMatch(m, Math.random() < .5 ? m.a : m.b, true);
        else { m.pause = now + PAUSE_MS; m.turn = 0; }
      } else { m.turn = id === m.x ? m.o : m.x; m.deadline = now + MOVE_MS; }
      push();
    }

    return {
      until: 0,
      start(ids, now) { ids.forEach(id => everyone.add(id)); alive = shuffle(ids); next(now); },
      msg(id, m) {
        if (m.k !== 'm') return;
        const i = m.i | 0; if (i < 0 || i > 8) return;
        const mt = matches.find(x => !x.over && !x.pause && x.turn === id);
        if (mt) play(mt, i, id, Date.now(), true);
      },
      leave(id) {
        const mt = matches.find(x => !x.over && (x.a === id || x.b === id));
        if (mt) finishMatch(mt, mt.a === id ? mt.b : mt.a);
        else if (!elim.has(id)) elim.set(id, round);
        if (bye === id) bye = null;
        push();
      },
      snapshot(id) { ctx.send(id, state(Date.now())); },
      tick(now) {
        for (const m of matches) {
          if (m.over) continue;
          if (m.pause) {
            if (now >= m.pause) { m.pause = 0; m.board = EMPTY; [m.x, m.o] = [m.o, m.x]; m.turn = m.x; m.deadline = now + MOVE_MS; push(); }
          } else if (now > m.deadline) {
            const id = m.turn, other = id === m.a ? m.b : m.a;
            if (++m.miss[id] >= MAX_MISSES) { finishMatch(m, other); push(); }
            else {
              const free = [...m.board].map((c, i) => c === '.' ? i : -1).filter(i => i >= 0);
              play(m, free[Math.floor(Math.random() * free.length)], id, now, false);
            }
          }
        }
        if (matches.length && matches.every(m => m.over)) {
          if (!advanceAt) advanceAt = now + PAUSE_MS;
          else if (now >= advanceAt) {
            alive = [...matches.map(m => m.winner).filter(Boolean), ...(bye ? [bye] : [])];
            next(now);
          }
        }
      },
    };
  },
};
