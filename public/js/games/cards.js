// Card Call client: pick 5 cards, then watch the dealer throw cards while the board shows everyone's progress.
(() => {
const SUITS = ['♠', '♥', '♦', '♣'], RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const face = (id, cls = '', tag = 'div') => {
  const s = (id / 13) | 0, r = id % 13;
  return `<${tag} class="pc ${s === 1 || s === 2 ? 'red' : ''} ${cls}" data-c="${id}"><span class="cr">${RANKS[r]}</span><span class="cs">${SUITS[s]}</span></${tag}>`;
};

window.GAMES.cards = {
  mount(api) {
    const { esc, sfx } = api;
    const root = document.createElement('div'); root.className = 'screen'; api.stage.appendChild(root);
    let st = null, at = 0, sel = [], hand = null, locked = false, lastN = 0;
    const nm = id => (api.players.get(id) || { name: '?' }).name;
    const secs = now => Math.max(0, Math.ceil((st.left - (now - at)) / 1000));

    function pickView(playing) {
      const slots = [0, 1, 2, 3, 4].map(i => sel[i] !== undefined ? face(sel[i], 'slot', 'button') : '<div class="pc empty"></div>').join('');
      const grid = Array.from({ length: 52 }, (_, i) => face(i, sel.includes(i) ? 'sel' : '', 'button')).join('');
      let h = `<div class="ttt-head"><span class="lbl disp">Card Call</span><span>${st.locked}/${st.total} locked in</span></div>`;
      if (!playing) return h + '<div class="sheet ttt-me"><div class="ttt-note">You joined mid-game. You’ll play the next one.</div></div>';
      h += `<div class="sheet cd-sheet"><h2 class="disp">Pick 5 cards</h2>
        <p>The dealer will throw cards one at a time. Be the first to have <b>all five</b> of yours thrown. Others may pick the same cards as you.</p>
        <div class="cd-slots">${slots}</div>
        <div class="cd-meta"><span class="tm"></span></div>`;
      h += locked ? '<div class="ttt-note">Locked in! Waiting for the others…</div></div>'
        : `<div class="row"><button class="btn" data-a="rand">🎲 Random</button><button class="btn pink" data-a="lock" ${sel.length === 5 ? '' : 'disabled'}>Lock in ${sel.length}/5</button></div></div>`;
      return h + (locked ? '' : `<div class="cd-grid">${grid}</div>`);
    }

    function drawView(playing) {
      const drawn = st.drawn, thrown = new Set(drawn), last = drawn[drawn.length - 1], mine = hand || [];
      const got = mine.filter(c => thrown.has(c)).length, rem = new Map(st.rem), win = st.win || [];
      const title = st.ph === 'end' ? 'We have a winner!' : drawn.length ? `Throw #${drawn.length}` : 'Dealer is shuffling…';
      let h = `<div class="ttt-head"><span class="lbl disp">${title}</span><span>${playing ? got + ' of 5 thrown' : 'Watching'}</span></div>`;
      h += `<div class="sheet cd-sheet"><div class="cd-deal">${last === undefined ? '<div class="pc big empty"></div>' : face(last, 'big' + (drawn.length !== lastN ? ' flip' : '') + (mine.includes(last) ? ' hit' : ''))}</div>
        ${drawn.length > 1 ? `<div class="cd-hist">${drawn.slice(0, -1).reverse().map(c => face(c, 'sm' + (mine.includes(c) ? ' hit' : ''))).join('')}</div>` : ''}</div>`;
      if (st.ph === 'end') h += `<div class="sheet ttt-me"><div class="ttt-note">🎉 ${win.length ? win.map(id => esc(nm(id)) + (id === api.me ? ' (you)' : '')).join(' & ') + (win.length > 1 ? ' tie!' : ' wins!') : 'Round over'}</div></div>`;
      if (playing && mine.length) h += `<div class="sheet cd-sheet"><h3>Your hand</h3><div class="cd-hand">${mine.map(c => face(c, 'md' + (thrown.has(c) ? ' hit' : ''))).join('')}</div></div>`;
      const rows = [...rem].filter(([id]) => api.players.has(id)).sort((a, b) => a[1] - b[1] || nm(a[0]).localeCompare(nm(b[0])));
      h += `<div class="cd-board">${rows.map(([id, r]) => `<div class="cd-p ${id === api.me ? 'me' : ''} ${win.includes(id) ? 'win' : ''}"><span class="nm">${esc(nm(id))}</span><span class="pips">${[0, 1, 2, 3, 4].map(i => `<i class="pip ${i < 5 - r ? 'on' : ''}"></i>`).join('')}</span></div>`).join('')}</div>`;
      return h;
    }

    function render() {
      const sy = root.scrollTop;
      if (!st) { root.innerHTML = '<div class="ttt-head"><span class="lbl disp">Shuffling the deck…</span></div>'; return; }
      const playing = api.part().has(api.me);
      root.innerHTML = st.ph === 'pick' ? pickView(playing) : drawView(playing);
      root.scrollTop = sy; lastN = st.drawn.length;
    }
    const sendSel = () => api.send({ k: 'sel', c: sel });

    root.addEventListener('click', e => {
      if (!st || st.ph !== 'pick' || locked) return;
      const a = e.target.closest('[data-a]'), c = e.target.closest('.pc[data-c]');
      if (c && c.tagName === 'BUTTON') {
        const id = +c.dataset.c, i = sel.indexOf(id);
        if (i >= 0) sel.splice(i, 1); else if (sel.length < 5) sel.push(id); else return;
        sfx.key(); sendSel(); render();
      } else if (a && a.dataset.a === 'rand') {
        const pool = Array.from({ length: 52 }, (_, i) => i).filter(i => !sel.includes(i));
        while (sel.length < 5) sel.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
        sfx.word(); sendSel(); render();
      } else if (a && a.dataset.a === 'lock' && sel.length === 5) {
        api.send({ k: 'lock', c: sel }); locked = true; sfx.word(); render();
      }
    });
    render();
    return {
      room: () => { if (st) render(); },
      msg(m) {
        if (m.k === 'st') {
          const prev = st; st = m; at = performance.now();
          if (prev && m.drawn.length > prev.drawn.length) { const c = m.drawn[m.drawn.length - 1]; if (hand && hand.includes(c)) sfx.chime(); else sfx.key(); }
          render();
        } else if (m.k === 'hand') { hand = m.c; sel = m.c.slice(); locked = true; render(); }
      },
      frame(dt, now) { const t = root.querySelector('.tm'); if (t && st && st.ph === 'pick') t.textContent = secs(now) + 's left'; },
      hud(now) { return st && st.ph === 'pick' && api.part().has(api.me) ? String(secs(now)) : ''; },
      unmount() { root.remove(); },
    };
  },
};
})();
