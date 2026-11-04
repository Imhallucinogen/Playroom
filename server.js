// Playroom server: one room code, many games, one running scoreboard.
// The server owns all game state. Clients only send actions; games live in /games.
const express = require('express'), http = require('http'), path = require('path');
const { WebSocketServer } = require('ws');
const { list: GAME_LIST, map: REG } = require('./games');

const app = express();
app.use(express.static(path.join(__dirname, 'public')));
const server = http.createServer(app);
const wss = new WebSocketServer({ server, maxPayload: 2048 });

const TICK = 50, MAXP = 30, COUNT_MS = 3000;
const POINTS = [10, 7, 5, 4, 3, 2];                  // 1st..6th, everyone else 1
const pointsFor = rank => POINTS[rank - 1] ?? 1;
const CATALOG = GAME_LIST.map(({ id, name, icon, desc, min, max }) => ({ id, name, icon, desc, min, max }));

const rooms = new Map();
let nid = 1;

// Public room browser: the home page polls this to show every open public room.
app.get('/api/rooms', (req, res) => {
  res.set('Cache-Control', 'no-store');
  const list = [...rooms.values()].filter(r => r.pub && r.players.size).map(r => ({
    code: r.code, host: (r.players.get(r.host) || {}).name || 'Someone', players: r.players.size, max: MAXP,
    phase: r.phase, game: r.game && REG[r.game] ? REG[r.game].name : '',
  })).sort((a, b) => b.players - a.players || a.code.localeCompare(b.code));
  res.json(list.slice(0, 50));
});
const code = () => Math.random().toString(36).slice(2, 6).toUpperCase();
const send = (ws, m) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); };
const bc = (r, m) => { for (const p of r.players.values()) send(p.ws, m); };

function mk(pub) {
  let c; do c = code(); while (rooms.has(c));
  const r = { code: c, pub, players: new Map(), phase: 'idle', game: null, inst: null, part: new Set(), host: null,
    until: 0, votes: new Map(), last: null, seq: 0, mem: {} };
  rooms.set(c, r); return r;
}

// Best public room to drop a random player into: about-to-start first, then in-progress.
function pickPublic() {
  let best = null, sc = -1;
  for (const r of rooms.values()) {
    if (!r.pub || r.players.size >= MAXP) continue;
    const s = (r.phase === 'count' ? 4 : r.phase === 'idle' ? 3 : 1) * 100 + r.players.size;
    if (s > sc) { sc = s; best = r; }
  }
  return best;
}

function roomInfo(r) {
  const now = Date.now(), votes = {};
  for (const g of r.votes.values()) votes[g] = (votes[g] || 0) + 1;
  const until = r.phase === 'count' ? r.until : r.phase === 'game' && r.inst ? r.inst.until || 0 : 0;
  bc(r, {
    t: 'room', phase: r.phase, game: r.game, host: r.host, pub: r.pub, votes, last: r.last,
    players: [...r.players.values()].map(p => ({ id: p.id, name: p.name, pts: p.pts, spec: r.phase !== 'idle' && !r.part.has(p.id) })),
    left: until ? Math.max(0, until - now) : 0,
  });
}

// What a game module gets to talk to the room with.
function makeCtx(r) {
  return {
    mem: r.mem,                                           // survives across games in this room
    present: id => r.players.has(id),
    send: (id, m) => { const p = r.players.get(id); if (p) send(p.ws, { t: 'g', ...m }); },
    broadcast: m => bc(r, { t: 'g', ...m }),
    finish: rows => endGame(r, rows),                     // rows: [{id, rank, detail, pts?, ...extra}]
  };
}

function chooseGame(r) {
  const ok = GAME_LIST.filter(g => r.players.size >= g.min).map(g => g.id);
  if (!ok.length) return null;
  const tally = new Map();
  for (const g of r.votes.values()) if (ok.includes(g)) tally.set(g, (tally.get(g) || 0) + 1);
  let pool;
  if (tally.size) { const mx = Math.max(...tally.values()); pool = [...tally].filter(([, v]) => v === mx).map(([k]) => k); }
  else { pool = ok.filter(id => id !== (r.lastGame || '')); if (!pool.length) pool = ok; }
  return pool[Math.floor(Math.random() * pool.length)];
}

function startGame(r, gid) {
  const G = REG[gid];
  if (!G || r.phase !== 'idle') return 'Not available right now.';
  if (r.players.size < G.min) return `${G.name} needs at least ${G.min} players.`;
  r.game = gid; r.phase = 'count'; r.until = Date.now() + COUNT_MS;
  r.part = new Set(r.players.keys()); r.last = null; r.votes.clear();
  roomInfo(r);
}

function beginGame(r, now) {
  const G = REG[r.game], part = [...r.part].filter(id => r.players.has(id));
  if (part.length < G.min) return abort(r);
  r.phase = 'game'; r.part = new Set(part);
  r.inst = G.create(makeCtx(r));
  r.inst.start(part, now);
  if (r.phase === 'game') roomInfo(r);
}

function endGame(r, rows) {
  if (r.phase !== 'game') return;
  const out = [];
  for (const x of rows) {
    const p = r.players.get(x.id); if (!p) continue;      // left mid-game: no points
    const pts = x.pts !== undefined ? x.pts : pointsFor(x.rank);
    p.pts += pts; out.push({ ...x, name: p.name, pts });
  }
  out.sort((a, b) => a.rank - b.rank);
  r.lastGame = r.game;
  r.last = out.length ? { seq: ++r.seq, game: r.game, rows: out } : null;
  r.phase = 'idle'; r.game = null; r.inst = null; r.part.clear(); r.votes.clear();
  roomInfo(r);
}

function abort(r) {
  r.phase = 'idle'; r.game = null; r.inst = null; r.part.clear(); r.last = null;
  roomInfo(r);
}

setInterval(() => {
  const now = Date.now();
  for (const r of rooms.values()) {
    try {
      if (r.phase === 'count') { if (now >= r.until) beginGame(r, now); }
      else if (r.phase === 'game' && r.inst) r.inst.tick(now);
    } catch (e) { console.error('room', r.code, e); abort(r); }
  }
}, TICK);

// Liveness: a closed phone tab / killed app often never sends a TCP close, so the server used to keep the
// "ghost" player (and the room, and the host seat) forever. Ping every client; drop any that stop answering.
const BEAT = 15000;
setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.alive === false) { ws.terminate(); continue; }      // no pong / message since the last beat: dead
    ws.alive = false;
    try { ws.ping(); } catch {}
  }
  for (const [c, r] of rooms) if (!r.players.size) rooms.delete(c);   // safety net: never keep an empty room
}, BEAT);

wss.on('connection', ws => {
  let r, p;
  ws.alive = true;
  ws.on('pong', () => { ws.alive = true; });
  ws.on('error', () => {});
  ws.on('message', d => {
    ws.alive = true;
    let m; try { m = JSON.parse(d); } catch { return; }
    if (!m || typeof m.t !== 'string') return;
    try {
      if (m.t === 'join' && !r) {
        let room;
        if (m.mode === 'quick') room = pickPublic() || mk(true);
        else if (m.mode === 'join') {
          room = rooms.get(String(m.room || '').toUpperCase());
          if (!room) return send(ws, { t: 'err', msg: 'Room not found. Check the code.' });
        } else room = mk(!!m.pub);
        if (room.players.size >= MAXP) return send(ws, { t: 'err', msg: 'That room is full (30 players).' });
        r = room;
        p = { id: nid++, ws, name: String(m.name || 'Player').trim().slice(0, 14) || 'Player', pts: 0 };
        r.players.set(p.id, p);
        if (!r.host) r.host = p.id;
        send(ws, { t: 'joined', id: p.id, room: r.code, games: CATALOG });
        roomInfo(r);
        if (r.phase === 'game' && r.inst && r.inst.snapshot) r.inst.snapshot(p.id);   // late joiners spectate
      } else if (!r) return;
      else if (m.t === 'pick') {
        const gid = String(m.game);
        if (r.phase !== 'idle' || !REG[gid]) return;
        if (r.pub) { r.votes.set(p.id, gid); roomInfo(r); }
        else if (p.id === r.host) { const err = startGame(r, gid); if (err) send(ws, { t: 'note', msg: err }); }
      } else if (m.t === 'go' && r.pub && p.id === r.host && r.phase === 'idle') {
        const g = chooseGame(r);
        const err = g ? startGame(r, g) : 'Not enough players for any game yet.';
        if (err) send(ws, { t: 'note', msg: err });
      } else if (m.t === 'g' && r.phase === 'game' && r.inst && r.part.has(p.id)) r.inst.msg(p.id, m);
    } catch (e) { console.error('msg', e); }
  });
  ws.on('close', () => {
    if (!r) return;
    try {
      if (r.players.get(p.id) !== p) return;                 // already removed
      r.players.delete(p.id); r.votes.delete(p.id);
      if (!r.players.size) { rooms.delete(r.code); return; }
      if (r.host === p.id || !r.players.has(r.host)) r.host = r.players.keys().next().value;   // oldest remaining player becomes host
      if (r.phase === 'game' && r.inst && r.part.has(p.id)) r.inst.leave(p.id);
      if (r.phase !== 'idle' && ![...r.part].some(id => r.players.has(id))) abort(r);
      else roomInfo(r);
    } catch (e) { console.error('close', e); }
  });
});

server.listen(process.env.PORT || 3000, () => console.log('Playroom running'));
