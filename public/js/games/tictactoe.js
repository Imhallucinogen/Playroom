// Tic-Tac-Toe client: your match big, every other bracket match as a live mini board.
(() => {
window.GAMES.tictactoe = {
  mount(api) {
    const { esc, sfx } = api;
    const root = document.createElement('div'); root.className = 'screen'; api.stage.appendChild(root);
    let st = null, at = 0;
    const nm = id => (api.players.get(id) || { name: '?' }).name;
    const mark = (m, id) => (id === m.x ? 'X' : 'O');

    function mini(m) {
      const cells = [...m.bd].map(ch => `<div class="${ch === '.' ? '' : ch}">${ch === '.' ? '' : ch}</div>`).join('');
      const tag = id => m.win === id ? 'w' : m.turn === id ? 't' : '';
      return `<div class="mini ${m.over ? 'done' : ''}"><div class="nm"><span class="${tag(m.a)}">${esc(nm(m.a))}</span><span class="${tag(m.b)}">${esc(nm(m.b))}</span></div><div class="board">${cells}</div></div>`;
    }
    function render() {
      if (!st) { root.innerHTML = '<div class="ttt-head"><span class="lbl">Setting up the bracket…</span></div>'; return; }
      const me = api.me, mine = st.matches.find(m => m.a === me || m.b === me);
      const out = st.out.includes(me), isBye = st.bye === me;
      let h = `<div class="ttt-head"><span class="lbl disp">${esc(st.label)}</span><span>${st.matches.filter(m => !m.over).length} match${st.matches.filter(m => !m.over).length === 1 ? '' : 'es'} live</span></div>`;
      let others = st.matches;
      if (mine) {
        others = st.matches.filter(m => m !== mine);
        const opp = mine.a === me ? mine.b : mine.a, myTurn = mine.turn === me && !mine.over;
        let note;
        if (mine.over) note = mine.win === me ? (mine.coin ? 'Three draws, and the coin flip is yours! 🎉' : 'You win! Waiting for the next round…') : 'You lost this one. Thanks for playing!';
        else if (mine.pause) note = mine.dr >= 2 ? 'Draw again! Next one decides it, sides swapped.' : 'Draw! Rematch with sides swapped…';
        else note = myTurn ? `Your turn (${mark(mine, me)})` : `${esc(nm(opp))} is thinking…`;
        const cells = [...mine.bd].map((ch, i) => `<button data-i="${i}" class="${ch === '.' ? (myTurn ? 'can' : '') : ch}" ${ch !== '.' || !myTurn ? 'disabled' : ''}>${ch === '.' ? '' : ch}</button>`).join('');
        h += `<div class="sheet ttt-me">
          <div class="ttt-vs"><span class="${mine.turn === me ? 'turn' : ''}">You · ${mark(mine, me)}</span><span class="${mine.turn === opp ? 'turn' : ''}">${esc(nm(opp))} · ${mark(mine, opp)}</span></div>
          <div class="board">${cells}</div>
          <div class="ttt-note">${note}${!mine.over && !mine.pause ? ' <span class="tm"></span>' : ''}</div></div>`;
      } else if (isBye) h += '<div class="sheet ttt-me"><div class="ttt-note">You have a bye this round and move straight on. 🍀</div></div>';
      else if (out || !api.part().has(me)) h += '<div class="sheet ttt-me"><div class="ttt-note">You’re watching this one.</div></div>';
      if (others.length) h += `<div class="mini-wrap">${others.map(mini).join('')}</div>`;
      root.innerHTML = h;
    }
    const findMine = s => s && s.matches.find(x => x.a === api.me || x.b === api.me);
    function sounds(prev, next) {   // compare my match before/after this update
      const a = findMine(prev), b = findMine(next); if (!b) return;
      if (a && a.a === b.a && a.b === b.b) {
        let placed = false;
        for (let i = 0; i < 9; i++) if (a.bd[i] === '.' && b.bd[i] !== '.') { sfx.mark(b.bd[i] === 'X'); placed = true; break; }
        if (b.over && !a.over) setTimeout(() => (b.win === api.me ? sfx.win() : b.win ? sfx.lose() : sfx.draw()), placed ? 180 : 0);
        else if (b.pause && !a.pause && !b.over) setTimeout(sfx.draw, placed ? 180 : 0);
        else if (!b.over && !b.pause && b.turn === api.me && a.turn !== api.me) setTimeout(sfx.chime, placed ? 160 : 0);
      } else if (!b.over && b.turn === api.me) sfx.chime();   // a new match began and it's my move
    }
    root.addEventListener('click', e => { const b = e.target.closest('button[data-i]'); if (b && !b.disabled) api.send({ k: 'm', i: +b.dataset.i }); });
    render();
    return {
      room: () => { if (st) render(); },
      msg(m) { if (m.k === 'st') { const prev = st; st = m; at = performance.now(); sounds(prev, m); render(); } },
      frame(dt, now) {
        const t = root.querySelector('.tm'); if (!t || !st) return;
        const mine = st.matches.find(x => x.a === api.me || x.b === api.me); if (!mine) return;
        const s = Math.max(0, Math.ceil((mine.left - (now - at)) / 1000)); t.textContent = '· ' + s + 's';
      },
      unmount() { root.remove(); },
    };
  },
};
})();
