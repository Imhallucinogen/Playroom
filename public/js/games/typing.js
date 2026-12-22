// Typing Race client: sentence + input on top, one lane per player below.
// Your own car moves instantly from local typing; everyone else's comes from the server.
(() => {
window.GAMES.typing = {
  mount(api) {
    const { esc, sfx } = api;
    const root = document.createElement('div'); root.className = 'screen';
    root.innerHTML = `
      <div class="sheet">
        <div class="ty-text wait">Get ready…</div>
        <input class="ty-in" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="Type here…" disabled>
        <div class="ty-meta"><span class="wpm">0 WPM</span><span class="msg"></span></div>
      </div>
      <div class="lanes"></div>`;
    api.stage.appendChild(root);
    const $ = s => root.querySelector(s);
    const tx = $('.ty-text'), inp = $('.ty-in'), wpmEl = $('.wpm'), msgEl = $('.msg'), lanesEl = $('.lanes');

    let lastLen = 0, words = [], wi = 0, doneChars = 0, t0 = 0, started = false, finished = false, sendT = 0, lastSent = 0, sig = '';
    const prog = new Map(), fin = new Map(), refs = new Map();
    const spec = () => !api.part().has(api.me);
    const common = (a, b) => { let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++; return i; };

    function renderText() {
      if (!words.length) return;
      const cur = inp.value;
      tx.innerHTML = words.map((w, i) => {
        if (i < wi) return `<span class="w ok">${esc(w)}</span>`;
        if (i > wi) return `<span class="w">${esc(w)}</span>`;
        const c = common(cur, w), wrong = Math.min(cur.length, w.length) - c;
        return `<span class="w cur${cur.length > w.length ? ' over' : ''}"><span class="ok">${esc(w.slice(0, c))}</span><span class="bad">${esc(w.slice(c, c + wrong))}</span>${esc(w.slice(c + wrong))}</span>`;
      }).join(' ');
    }
    function myProgress() {
      if (!words.length) return 0;
      if (finished) return 1;
      const w = words[wi] || '';
      return Math.min(1, (doneChars + common(inp.value, w)) / (words.join(' ').length + 1));
    }
    function setLane(id, p) { const r = refs.get(id); if (r) r.car.style.setProperty('--p', Math.max(0, Math.min(1, p))); }
    function stat(id) {
      const r = refs.get(id); if (!r) return; const f = fin.get(id);
      r.st.textContent = f ? `#${f.place} · ${f.wpm} WPM` : '';
    }
    function buildLanes() {
      const ids = [...api.part()].filter(id => api.players.has(id));
      ids.sort((a, b) => (b === api.me) - (a === api.me) || a - b);   // you first
      const s = ids.join(','); if (s === sig) return; sig = s;
      refs.clear(); lanesEl.innerHTML = '';
      for (const id of ids) {
        const p = api.players.get(id), d = document.createElement('div'); d.className = 'lane' + (id === api.me ? ' me' : '');
        d.innerHTML = `<span class="who">${esc(p.name)}${id === api.me ? ' (you)' : ''}</span><div class="road"><div class="car" style="background:${api.color(id)}">${esc(p.name.slice(0, 1).toUpperCase())}</div></div><span class="st"></span>`;
        lanesEl.appendChild(d); refs.set(id, { car: d.querySelector('.car'), st: d.querySelector('.st') });
        setLane(id, id === api.me ? myProgress() : prog.get(id) || 0); stat(id);
      }
      inp.hidden = spec();
    }

    function flush(force) {
      if (!started || finished) return;
      const now = performance.now();
      if (!force && now - lastSent < 90) { if (!sendT) sendT = setTimeout(() => { sendT = 0; flush(true); }, 90); return; }
      lastSent = now; api.send({ k: 'u', w: wi, s: inp.value.slice(0, 40) });
    }
    inp.addEventListener('input', () => {
      if (!started || finished) { inp.value = ''; return; }
      let v = inp.value; const w = words[wi], last = wi === words.length - 1;
      if (/\s$/.test(v)) {                       // space = "I'm done with this word"
        v = v.trim();
        if (v === w && !last) {
          api.send({ k: 'u', w: wi, s: w, d: 1 });
          doneChars += w.length + 1; wi++; inp.value = ''; lastLen = 0; sfx.word(); renderText(); setLane(api.me, myProgress()); return;
        }
        inp.value = v;                           // wrong word: keep it, drop the space
      }
      if (v === w && last) {                     // last word needs no space
        api.send({ k: 'u', w: wi, s: w, d: 1 });
        wi++; finished = true; inp.value = ''; inp.disabled = true; sfx.finish(); renderText(); setLane(api.me, 1);
        msgEl.textContent = 'Finished! Waiting for the others…'; return;
      }
      if (inp.value.length > lastLen) { if (w && w.startsWith(inp.value)) sfx.key(); else sfx.bad(); }
      lastLen = inp.value.length;
      renderText(); setLane(api.me, myProgress()); flush(false);
    });
    inp.addEventListener('paste', e => e.preventDefault());
    inp.addEventListener('drop', e => e.preventDefault());
    root.addEventListener('pointerdown', e => { if (started && !finished && !spec() && e.target.tagName !== 'INPUT') setTimeout(() => inp.focus(), 0); });

    buildLanes();
    return {
      room: buildLanes,
      msg(m) {
        if (m.k === 'go') {
          words = m.text.split(' '); started = true; t0 = performance.now(); wi = 0; doneChars = 0; finished = false;
          tx.classList.remove('wait'); renderText();
          if (!spec()) { inp.disabled = false; inp.value = ''; inp.focus(); msgEl.textContent = 'Go go go!'; }
          else msgEl.textContent = 'Watching this one';
        } else if (m.k === 'prog') {
          for (const [id, p] of m.ps) { prog.set(id, p); if (id !== api.me) setLane(id, p); }
        } else if (m.k === 'fin') {
          fin.set(m.id, m); stat(m.id); if (m.id !== api.me) { setLane(m.id, 1); sfx.blip(); }
          if (m.id === api.me) { msgEl.textContent = `You finished #${m.place} at ${m.wpm} WPM`; wpmEl.textContent = m.wpm + ' WPM'; }
        }
      },
      frame(dt, now) {
        if (started && !finished && !spec()) {
          const mins = (now - t0) / 60000, chars = doneChars + common(inp.value, words[wi] || '');
          wpmEl.textContent = (mins > 0.02 ? Math.round(chars / 5 / mins) : 0) + ' WPM';
        }
      },
      unmount() { clearTimeout(sendT); root.remove(); },
    };
  },
};
})();
