// Odd One Out client: tap the emoji that is different. Scores of everyone sit above the grid.
(() => {
window.GAMES.oddone = {
  mount(api) {
    const { esc, sfx } = api;
    const root = document.createElement('div'); root.className = 'screen'; api.stage.appendChild(root);
    let r = null, at = 0, scores = new Map(), done = new Map(), reveal = -1, frozenUntil = 0, ended = false, lead = true;
    const nm = id => (api.players.get(id) || { name: '?' }).name;
    const secs = now => Math.max(0, Math.ceil((r.left - (now - at)) / 1000));

    function board() {
      const rows = [...scores].filter(([id]) => api.players.has(id)).sort((a, b) => b[1] - a[1]);
      return `<div class="cd-board">${rows.map(([id, p]) => `<div class="cd-p ${id === api.me ? 'me' : ''} ${done.has(id) ? 'win' : ''}"><span class="nm">${esc(nm(id))}${done.has(id) ? ' +' + done.get(id) : ''}</span><b>${p}</b></div>`).join('')}</div>`;
    }
    function render() {
      const sy = root.scrollTop, playing = api.part().has(api.me);
      if (!r) { root.innerHTML = `<div class="ttt-head"><span class="lbl disp">${lead ? 'Get your eyes ready…' : 'Next round…'}</span></div>`; return; }
      const jit = i => r.jit ? ` style="transform:rotate(${((i * 37 + r.n * 101) % 21) - 10}deg) scale(${(0.85 + ((i * 53 + r.n * 17) % 9) / 30).toFixed(2)})"` : '';
      const grid = r.cells.map((ch, i) => `<button class="od-c ${reveal === i ? 'ans' : ''}" data-i="${i}" ${reveal >= 0 || !playing ? 'disabled' : ''}><span${jit(i)}>${ch}</span></button>`).join('');
      root.innerHTML = `<div class="ttt-head"><span class="lbl disp">Round ${r.n}/${r.total}</span><span class="tm"></span></div>
        <div class="sheet od-sheet"><div class="od-grid" style="--n:${r.size}">${grid}</div>
        <div class="ttt-note">${!playing ? 'You’re watching this one.' : reveal >= 0 ? (done.has(api.me) ? `Got it! +${done.get(api.me)}` : 'Too slow this time!') : done.has(api.me) ? `Got it! +${done.get(api.me)}. Waiting…` : 'Tap the one that’s different!'}</div></div>${board()}`;
      root.scrollTop = sy;
    }
    root.addEventListener('click', e => {
      const b = e.target.closest('.od-c'); if (!b || b.disabled || !r || reveal >= 0 || done.has(api.me)) return;
      if (performance.now() < frozenUntil) return;
      api.send({ k: 't', i: +b.dataset.i });
    });
    render();
    return {
      room: () => render(),
      msg(m) {
        if (m.k === 'lead') { lead = true; r = null; render(); }
        else if (m.k === 'r') {
          r = m; at = performance.now(); reveal = -1; done = new Map(m.done); scores = new Map(m.scores); frozenUntil = 0; lead = false; render(); sfx.blip();
        } else if (m.k === 'a') {
          done.set(m.id, m.gain); scores = new Map(m.scores);
          if (m.id === api.me) sfx.chime(); else sfx.key();
          render();
        } else if (m.k === 'bad') { frozenUntil = performance.now() + m.left; sfx.bad(); root.querySelector('.od-grid') && root.querySelector('.od-grid').classList.add('frozen'); setTimeout(() => { const g = root.querySelector('.od-grid'); if (g) g.classList.remove('frozen'); }, m.left); }
        else if (m.k === 'e') { reveal = m.odd; scores = new Map(m.scores); render(); }
        else if (m.k === 'sc') scores = new Map(m.scores);
      },
      frame(dt, now) { const t = root.querySelector('.tm'); if (t && r && reveal < 0) t.textContent = secs(now) + 's'; else if (t) t.textContent = ''; },
      unmount() { root.remove(); },
    };
  },
};
})();
