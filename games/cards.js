// Card Call: everyone secretly picks 5 cards from a normal 52-card deck. Then the dealer throws cards one by one
// from a freshly shuffled deck (it reshuffles if it ever runs out, so the deck is endless). The first player whose
// five cards have ALL been thrown wins. If several finish on the same throw they tie for 1st.
// Players may hold the same card as each other (30 players x 5 cards is more than 52).
const PICK_MS = 40000, LEAD_MS = 1800, DRAW_MS = 1100, END_MS = 3500, HAND = 5, DECK = 52;
const range = () => Array.from({ length: DECK }, (_, i) => i);
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const clean = c => {            // sanitise a client's card list: unique ints 0..51, at most 5
  const out = []; if (!Array.isArray(c)) return out;
  for (const x of c) if (Number.isInteger(x) && x >= 0 && x < DECK && !out.includes(x) && out.length < HAND) out.push(x);
  return out;
};

module.exports = {
  id: 'cards', name: 'Card Call', icon: '🃏', min: 2, max: 30,
  desc: 'Pick 5 cards. The dealer throws cards one by one. First to see all five thrown wins.',
  create(ctx) {
    const ps = new Map();                       // id -> { sel: [cards], locked, done }
    const thrown = new Set(), drawn = [];
    let ph = 'pick', deadline = 0, nextAt = 0, endAt = 0, deck = [], winners = [];
    const rem = p => p.sel.filter(c => !thrown.has(c)).length;

    const state = now => ({
      k: 'st', ph,
      left: ph === 'pick' ? Math.max(0, deadline - now) : 0,
      locked: [...ps.values()].filter(p => p.locked).length, total: ps.size,
      drawn,
      rem: ph === 'pick' ? [] : [...ps].map(([id, p]) => [id, rem(p)]),
      win: winners.filter(id => ps.has(id)),
    });
    const push = () => ctx.broadcast(state(Date.now()));

    function beginDraw(now) {
      for (const [id, p] of ps) {                // anyone who did not finish picking gets random cards for the gaps
        const pool = shuffle(range().filter(c => !p.sel.includes(c)));
        while (p.sel.length < HAND) p.sel.push(pool.pop());
        p.locked = true;
        ctx.send(id, { k: 'hand', c: p.sel });
      }
      deck = shuffle(range()); ph = 'wait'; nextAt = now + LEAD_MS; push();
    }

    function draw(now) {
      if (!deck.length) deck = shuffle(range());  // endless deck
      const c = deck.pop(); drawn.push(c); thrown.add(c);
      for (const p of ps.values()) if (!p.done && rem(p) === 0) p.done = drawn.length;
      winners = [...ps].filter(([, p]) => p.done === drawn.length).map(([id]) => id);
      if (winners.length) { ph = 'end'; endAt = now + END_MS; }
      push();
    }

    function finalize() {
      const list = [...ps].map(([id, p]) => ({ id, r: rem(p), done: p.done }));
      const rows = list.map(x => {
        const rank = 1 + list.filter(o => o.r < x.r).length;
        return { id: x.id, rank, detail: x.r === 0 ? `all 5 by throw #${x.done}` : `${x.r} left`, nowin: !(rank === 1 && x.r === 0) };
      }).sort((a, b) => a.rank - b.rank);
      ctx.finish(rows);
    }

    return {
      until: 0,
      start(ids, now) {
        for (const id of ids) ps.set(id, { sel: [], locked: false, done: 0 });
        deadline = now + PICK_MS; push();
      },
      msg(id, m) {
        const p = ps.get(id); if (!p || ph !== 'pick' || p.locked) return;
        if (m.k === 'sel') p.sel = clean(m.c);
        else if (m.k === 'lock') {
          const c = clean(m.c); if (c.length !== HAND) return;
          p.sel = c; p.locked = true; ctx.send(id, { k: 'hand', c }); push();
        }
      },
      leave(id) { ps.delete(id); if (ph !== 'pick') push(); },
      snapshot(id) { ctx.send(id, state(Date.now())); },
      tick(now) {
        if (ph === 'pick') { if (now >= deadline || (ps.size && [...ps.values()].every(p => p.locked))) beginDraw(now); }
        else if (ph === 'wait') { if (now >= nextAt) { ph = 'draw'; draw(now); nextAt = now + DRAW_MS; } }
        else if (ph === 'draw') { if (now >= nextAt) { draw(now); nextAt = now + DRAW_MS; } }
        else if (ph === 'end' && now >= endAt) finalize();
      },
    };
  },
};
