// Playroom shell: connection, room/lobby UI, game menu, scoreboard, and game mounting.
// Games live in js/games/*.js and register on window.GAMES (see README).
(() => {
const SITE_NAME = 'Playroom';
const SFX = window.SFX || new Proxy({}, { get: () => () => {} });   // sounds are optional
const PAL = ['#ff4d8d', '#ffd23f', '#2ee6a6', '#4cc9f0', '#b388ff', '#ff8c42', '#9ef01a', '#ff6bd6'], INK = '#1b0f3a';
const pc = id => PAL[id % PAL.length];
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

let saved = ''; try { saved = localStorage.getItem('playroomName') || localStorage.getItem('brimName') || ''; } catch (e) {}
const S = {
  ws: null, me: 0, room: '', phase: 'out', game: null, host: 0, pub: false,
  players: new Map(), part: new Set(), catalog: [], votes: {}, myVote: '', last: null,
  end: 0, err: '', name: saved, inst: null, showScores: false, pushed: false, leaving: false, rooms: null, prevN: 0, tickN: 0,
  code: (new URLSearchParams(location.search).get('r') || '').toUpperCase(),
};
if (S.code) { history.replaceState(0, '', location.pathname); history.pushState(0, '', '?r=' + S.code); S.pushed = true; }
const cv = $('#cv'), c = cv.getContext('2d'), stage = $('#stage');
let W, HT, dpr, bgc;

// ---------- backdrop ----------
// DPR capped at 2: 3x phones are too heavy for a full-screen canvas
function resize() { dpr = Math.min(devicePixelRatio || 1, 2); W = innerWidth; HT = innerHeight; cv.width = W * dpr; cv.height = HT * dpr; paintBg(); }
function paintBg() {   // Memphis-style backdrop, painted once per resize
  bgc = document.createElement('canvas'); bgc.width = W * dpr; bgc.height = HT * dpr;
  const b = bgc.getContext('2d'); b.scale(dpr, dpr);
  const g = b.createLinearGradient(0, 0, W, HT); g.addColorStop(0, '#2b1665'); g.addColorStop(1, '#4a1d96'); b.fillStyle = g; b.fillRect(0, 0, W, HT);
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  b.lineWidth = 5; b.lineCap = 'round'; b.lineJoin = 'round'; b.globalAlpha = .55;
  for (let i = 0; i < 26; i++) {
    const x = rnd() * W, y = rnd() * HT, k = i % 5, col = PAL[Math.floor(rnd() * PAL.length)], z = 18 + rnd() * 34;
    b.strokeStyle = b.fillStyle = col; b.beginPath();
    if (k === 0) { b.arc(x, y, z, 0, 7); b.fill(); }
    else if (k === 1) { b.moveTo(x, y); for (let j = 1; j < 6; j++) b.lineTo(x + j * z * .5, y + (j % 2 ? -z * .4 : z * .4)); b.stroke(); }
    else if (k === 2) { b.moveTo(x, y - z); b.lineTo(x + z, y + z * .8); b.lineTo(x - z, y + z * .8); b.closePath(); b.stroke(); }
    else if (k === 3) { b.moveTo(x - z, y); b.lineTo(x + z, y); b.moveTo(x, y - z); b.lineTo(x, y + z); b.stroke(); }
    else { b.arc(x, y, z, Math.PI, 0); b.fill(); }
  }
}
addEventListener('resize', () => { resize(); if (S.inst && S.inst.resize) S.inst.resize(); }); resize();

// ---------- what games get to use ----------
const send = m => { if (S.ws && S.ws.readyState === 1) S.ws.send(JSON.stringify(m)); };
const api = {
  stage, cv, ctx: c, esc, sfx: SFX, color: pc, ink: INK,
  players: S.players,                       // Map id -> {id, name, pts, spec}
  get me() { return S.me; },
  part: () => S.part,                       // ids playing the current/last game
  phase: () => S.phase,                     // 'count' | 'game' | 'idle'
  end: () => S.end,                         // performance.now() when the timer ends
  view: () => ({ W, HT, dpr }),
  send: m => send({ t: 'g', ...m }),        // goes to the game's server module
};
function mount(id) {
  unmount();
  const G = window.GAMES[id];
  if (!G) { S.err = 'This game is not installed on the client.'; return; }
  S.inst = G.mount(api);
}
function unmount() { if (S.inst && S.inst.unmount) S.inst.unmount(); S.inst = null; stage.innerHTML = ''; }

// ---------- networking ----------
function connect(mode, room, name, pub) {
  S.name = name; S.err = ''; try { localStorage.setItem('playroomName', name); } catch (e) {}
  S.leaving = false;
  const ws = S.ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host);
  ws.onopen = () => send({ t: 'join', mode, room, name, pub });
  ws.onmessage = e => { if (S.ws === ws) onMsg(JSON.parse(e.data)); };
  ws.onclose = () => {
    if (S.ws !== ws) return;            // an older connection closing after a newer one started
    if (S.phase !== 'out' && !S.leaving) S.err = 'Connection lost. Join again.';
    S.leaving = false; S.ws = null; S.pushed = false; S.showScores = false; S.prevN = 0;
    unmount(); S.phase = 'out'; S.room = ''; S.code = ''; S.players.clear(); S.last = null;
    history.replaceState(0, '', location.pathname); panel();
  };
}
setInterval(() => send({ t: 'ping' }), 15000);
// leaving the page (tab closed, app swiped away) should free the seat right away instead of leaving a ghost player
addEventListener('pagehide', e => { if (S.ws) { S.leaving = true; try { S.ws.close(); } catch (_) {} } });
addEventListener('pageshow', e => { if (e.persisted) location.reload(); });
// coming back from the background with a dead socket: show the home page instead of a frozen room
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.ws && S.ws.readyState > 1) S.ws.onclose && S.ws.onclose(); });

function onMsg(m) {
  if (m.t === 'joined') { S.me = m.id; S.room = m.room; S.code = ''; S.catalog = m.games; history[S.pushed ? 'replaceState' : 'pushState'](0, '', '?r=' + m.room); S.pushed = true; }
  else if (m.t === 'err') { S.err = m.msg; S.ws.close(); }
  else if (m.t === 'note') S.err = m.msg;
  else if (m.t === 'g') { if (S.inst && S.inst.msg) S.inst.msg(m); return; }
  else if (m.t === 'room') {
    const prev = S.phase;
    S.phase = m.phase; S.game = m.game; S.host = m.host; S.pub = m.pub; S.votes = m.votes || {};
    S.end = performance.now() + m.left;
    if (S.prevN && m.players.length > S.prevN) SFX.join(); else if (S.prevN && m.players.length < S.prevN) SFX.leave();
    S.prevN = m.players.length;
    if (prev === 'count' && m.phase === 'game') SFX.go();
    S.players.clear(); for (const p of m.players) S.players.set(p.id, p);
    if (m.phase !== 'idle') { S.part = new Set(m.players.filter(p => !p.spec).map(p => p.id)); S.myVote = ''; S.err = ''; }
    // mount the game when its countdown starts (or when joining mid-game); keep it visible on results only if it wants to
    if ((m.phase === 'count' && prev !== 'count') || (m.phase !== 'idle' && !S.inst)) mount(m.game);
    else if (m.phase === 'idle' && S.inst && (!S.inst.keepOnResults || !m.last)) unmount();
    if (m.last && (!S.last || S.last.seq !== m.last.seq)) {
      S.last = m.last; const mine = m.last.rows.find(r => r.id === S.me);
      if (mine) { if (mine.nowin) SFX.lose(); else if (mine.rank === 1) SFX.win(); else SFX.end(); } if (S.inst && S.inst.onResults) S.inst.onResults(m.last.rows); }
    else if (!m.last) S.last = null;
    if (S.inst && S.inst.room) S.inst.room();
  }
  panel();
}

// ---------- leaving / navigation ----------
function leave() { if (S.ws) { S.leaving = true; S.err = ''; S.ws.close(); } }
function goHome() {
  if (!S.room) return;
  if ((S.phase === 'game' || S.phase === 'count') && !confirm('Leave the room and go back to the home page?')) return;
  if (S.pushed) history.back(); else leave();   // Back -> popstate -> leave()
}
addEventListener('popstate', () => {
  S.pushed = false;
  if (S.ws) leave();
  else if (S.code) { S.code = ''; panel(); }
});

// ---------- public room browser ----------
function renderRooms() {
  const el = $('#rooms'); if (!el) return; const L = S.rooms;
  el.innerHTML = L === null ? '<p class="muted">Looking for rooms…</p>'
    : !L.length ? '<p class="muted">No public rooms right now. Create one and your friends can find it here!</p>'
    : L.map(r => `<button class="rm" data-a="join" data-c="${esc(r.code)}" ${r.players >= r.max ? 'disabled' : ''}>
        <span class="rn"><b>${esc(r.host)}’s room</b><small>${r.phase === 'idle' ? 'In the lobby' : 'Playing ' + esc(r.game || 'a game')}</small></span>
        <span class="rc">${r.players}/${r.max}</span><span class="rj">${r.players >= r.max ? 'Full' : 'Join'}</span></button>`).join('');
}
async function pollRooms() {
  if (S.phase !== 'out' || S.code || document.hidden) return;
  try { const r = await fetch('api/rooms', { cache: 'no-store' }); if (r.ok) { S.rooms = await r.json(); renderRooms(); } } catch (e) {}
}
setInterval(pollRooms, 3000);

// ---------- UI ----------
const gname = id => (S.catalog.find(g => g.id === id) || {}).name || id;
const link = () => `${location.origin}${location.pathname}?r=${S.room}`;
function invite() {
  const u = link();
  if (navigator.share) navigator.share({ title: SITE_NAME, text: `Join my game room ${S.room}!`, url: u }).catch(() => {});
  else if (navigator.clipboard) navigator.clipboard.writeText(u).then(() => toast('Link copied!'), () => prompt('Copy this link:', u));
  else prompt('Copy this link:', u);
}
function toast(t) { const b = $('#inv'); b.textContent = t; setTimeout(() => b.textContent = `Room ${S.room} · Invite`, 1400); }

const sorted = () => [...S.players.values()].sort((a, b) => b.pts - a.pts || a.id - b.id);
function scoreList() {
  return `<ul>${sorted().map((p, i) => `<li><span class="rk">${i + 1}</span><span class="dot" style="background:${pc(p.id)}"></span>${esc(p.name)}${p.id === S.me ? ' (you)' : ''}<b>${p.id === S.host ? '<small>host </small>' : ''}${p.pts} pts</b></li>`).join('')}</ul>`;
}
function menu() {
  const can = S.pub || S.me === S.host, n = S.players.size;
  const head = S.pub ? 'Vote for the next game' : S.me === S.host ? 'Pick a game' : 'Waiting for the host to pick a game…';
  const cards = S.catalog.map(g => {
    const short = n < g.min, v = S.votes[g.id] || 0;
    return `<button class="card ${S.pub && S.myVote === g.id ? 'sel' : ''}" data-a="pick" data-g="${g.id}" ${!can || short ? 'disabled' : ''}>
      <span class="ic">${g.icon}</span><span class="ct"><b>${esc(g.name)}</b><small>${esc(g.desc)}</small></span>
      ${S.pub && v ? `<em>${v}</em>` : ''}${short ? `<small class="need">needs ${g.min}+ players</small>` : ''}</button>`;
  }).join('');
  const go = !S.pub ? '' : S.me === S.host ? '<button class="btn pink" data-a="go">Start game</button><p class="or">Most votes wins. You start the game when everyone is ready.</p>' : '<p class="or">Waiting for the host to start the game…</p>';
  return `<h3>${head}</h3><div class="menu">${cards}</div>${go}`;
}
function resultsBlock() {
  const L = S.last; if (!L) return '';
  const w = L.rows.find(r => r.rank === 1 && !r.nowin);
  return `<h2 class="disp">${esc(gname(L.game))}: ${w ? esc(w.name) + ' wins!' : 'nobody wins!'}</h2><ul>` +
    L.rows.map(r => `<li class="${r.rank === 1 && !r.nowin ? 'win' : r.nowin && r.pts === 0 ? 'out' : ''}"><span class="rk">${r.rank}</span><span class="dot" style="background:${pc(r.id)}"></span>${esc(r.name)}${r.id === S.me ? ' (you)' : ''}<b>${esc(r.detail || '')} · +${r.pts}</b></li>`).join('') + '</ul>';
}
function panel() {
  const p = $('#panel'); let h = '';
  const inRoom = !!S.room;
  $('#home').hidden = !inRoom;
  $('#inv').hidden = !inRoom; if (inRoom) $('#inv').textContent = `Room ${S.room} · Invite`;
  $('#sc').hidden = !(inRoom && S.phase !== 'idle');
  const pop = $('#sbpop'); pop.hidden = !(S.showScores && inRoom && S.phase !== 'idle');
  if (!pop.hidden) pop.innerHTML = `<h3>Session scores</h3>${scoreList()}`;
  const share = `<button class="btn sky" data-a="invite">${navigator.share ? 'Share link' : 'Copy invite link'}</button>`;
  if (S.phase === 'out') {
    const nm = `<input id="nm" maxlength="14" placeholder="Your name" value="${esc(S.name)}">`;
    h = S.code
      ? `<h2 class="disp">You’re invited!</h2><p>Room <b>${esc(S.code)}</b> is waiting. Pick a name and jump in.</p>${nm}<button class="btn pink" data-a="join" data-c="${esc(S.code)}">Join room ${esc(S.code)}</button><button class="btn" data-a="clear">Play somewhere else</button>`
      : `<h1 class="disp">${SITE_NAME}</h1><p><b>Mini games for up to 30 friends.</b> One link, one room, one scoreboard.</p>${nm}
         <button class="btn pink" data-a="quick">Quick play · random public room</button>
         <div class="row"><button class="btn mint" data-a="create">Create private room</button><button class="btn" data-a="createpub">Create public room</button></div>
         <h3 class="rl-h">Public rooms <span class="rl-sub">tap one to join</span></h3><div id="rooms" class="rooms"></div>
         <div class="or">or join with a code</div><div class="row"><input id="cd" maxlength="4" placeholder="CODE"><button class="btn sky" data-a="join">Join</button></div>`;
    if (S.err) h += `<p class="err">${esc(S.err)}</p>`;
  } else if (S.phase === 'idle') {
    const played = [...S.players.values()].some(x => x.pts > 0);
    h = S.last
      ? `${resultsBlock()}<h3>Session scoreboard</h3>${scoreList()}${menu()}<div class="row">${share}</div>`
      : `<span class="tag">${S.pub ? 'Public room' : 'Private room'}</span><div class="code disp">${esc(S.room)}</div>${share}<h3>${played ? 'Session scoreboard' : 'Players'}</h3>${scoreList()}${menu()}`;
    if (S.err) h += `<p class="err">${esc(S.err)}</p>`;
  } else { p.hidden = true; return; }
  p.hidden = false; p.innerHTML = `<div class="pin ${S.phase === 'out' ? 'narrow' : ''}">${h}</div>`;
  renderRooms(); if (S.phase === 'out') pollRooms();
}
$('#panel').addEventListener('click', e => {
  const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a;
  const name = () => (($('#nm') || {}).value || 'Player').trim() || 'Player';
  if (a === 'quick') connect('quick', null, name());
  else if (a === 'create') connect('create', null, name(), false);
  else if (a === 'createpub') connect('create', null, name(), true);
  else if (a === 'join') { const code = b.dataset.c || (($('#cd') || {}).value || '').trim().toUpperCase(); if (!code) { S.name = name(); S.err = 'Enter a room code.'; return panel(); } connect('join', code, name()); }
  else if (a === 'clear') { S.code = ''; if (S.pushed) { S.pushed = false; history.back(); } else history.replaceState(0, '', location.pathname); panel(); }
  else if (a === 'pick') { S.err = ''; if (S.pub) S.myVote = b.dataset.g; send({ t: 'pick', game: b.dataset.g }); panel(); }
  else if (a === 'go') send({ t: 'go' });
  else if (a === 'invite') invite();
});
$('#inv').addEventListener('click', invite);
const muteBtn = $('#mute'), syncMute = () => { muteBtn.textContent = SFX.isMuted() ? '🔇' : '🔊'; muteBtn.title = SFX.isMuted() ? 'Sound off' : 'Sound on'; };
muteBtn.addEventListener('click', () => { SFX.setMuted(!SFX.isMuted()); syncMute(); SFX.click(); }); syncMute();
document.addEventListener('click', e => { if (e.target.closest('.btn:not(#mute):not(:disabled),.card:not(:disabled),.rm:not(:disabled)')) SFX.click(); });
$('#home').addEventListener('click', goHome);
$('#sc').addEventListener('click', () => { S.showScores = !S.showScores; panel(); });

// ---------- main loop ----------
let last = performance.now(), warned = false;
function frame(now) {
  const dt = Math.min(.033, (now - last) / 1000); last = now;
  c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(bgc, 0, 0);
  let hud = '';
  if (S.phase === 'count') hud = Math.max(1, Math.ceil((S.end - now) / 1000));
  if (S.inst) {
    try { if (S.inst.frame) S.inst.frame(dt, now); if (S.phase === 'game' && S.inst.hud) hud = S.inst.hud(now); }
    catch (e) { if (!warned) { warned = true; console.error(e); } }
  }
  $('#hud').textContent = hud;
  if (S.phase === 'count') { if (hud !== S.tickN) { S.tickN = hud; SFX.tick(hud); } } else S.tickN = 0;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame); panel();
})();
