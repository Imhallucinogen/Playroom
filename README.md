# Playroom (Brim + friends)

One room code, one invite link, one running scoreboard, many mini games.
Same hosting as before: one Render service, `npm install` / `npm start`, push to GitHub.

## Games
| id | Game | Players | Notes |
|---|---|---|---|
| brim | Brim | 1-30 | Your original, physics unchanged |
| typing | Typing Race | 1-30 | Server validates every word and caps speed at ~240 WPM |
| tictactoe | Tic-Tac-Toe | 2-30 | Knockout bracket, byes for odd counts, draws replay with sides swapped, 3rd draw = coin flip, 15s move timer |
| cards | Card Call | 2-30 | Everyone picks 5 cards (40s, auto-filled if you run out of time). The dealer throws cards one by one from a shuffled, endless deck; first to have all 5 thrown wins, ties share 1st. Players may hold the same cards |
| maze | Maze Race | 1-30 | 24x24 maze, fully visible, marked start and exit. Steer with arrow keys/WASD, or hold the mouse / finger and drag toward where you want to go (no auto-pathing). Server validates every step. 3 min cap, 30s grace after the first escape |
| oddone | Odd One Out | 1-30 | Grid of look-alikes with one different. 8 rounds: similar emoji, then mirrored symbols, then mirrored letters (b/d, p/q, 6/9); grid grows 5x5 to 9x9 and later rounds tilt and resize cells. 5/3/2/1 points for fastest taps, wrong tap freezes you 2s |
| marbles | Marble Royale | 2-30 | Drag back and release to strike. Pocketed = out. Pockets grow after 45s, 2 min cap. Power-ups: ⚡ stronger next strike, 🛡️ heavy for 8s |

Tuning knobs: top of `games/maze.js` (`N` size, `NEWEST` corridor style, `STEP_MS` speed cap, `MAX_MS`, `GRACE_MS`, `LOOPS`) and top of `games/cards.js` (`PICK_MS`, `DRAW_MS`, `HAND`).

## How a session works
- Private room: the host picks each game from the menu. Public room: everyone votes, and the host presses "Start game" (most votes wins). There is no auto-start timer.
- Public rooms are listed on the home page (`GET /api/rooms`, polled every 3s). "Create public room" adds one to the list; "Quick play" drops you into the busiest open one.
- Sound: synthesized in the browser (`public/js/sfx.js`, no audio files). Games call `api.sfx.*`. The 🔊 button mutes and remembers the choice.
- Points per game: 1st 10, 2nd 7, 3rd 5, 4th 4, 5th 3, 6th 2, everyone else 1 (spilling in Brim = 0). Running totals show after every game and in the Scores popup during games.
- Players who join mid-game spectate, then play the next one.

## Layout
```
server.js                rooms, countdown, scoring, public-room voting (knows nothing about game rules)
games/index.js           registry of server game modules
games/<id>.js            rules for one game
public/index.html        shell page
public/js/sfx.js         sound effects (Web Audio)
public/js/app.js         lobby, menu, scoreboard, mounts the active game
public/js/games/<id>.js  screen for one game
public/css/app.css
```

## Adding a game (3 steps)
1. `games/mygame.js` exports `{ id, name, icon, desc, min, max, create(ctx) }`. `create` returns
   `{ start(ids, now), msg(id, m), leave(id), snapshot(id), tick(now), until? }`.
   Talk to players with `ctx.send(id, {k:...})` / `ctx.broadcast({k:...})`.
   When done call `ctx.finish([{ id, rank, detail, pts? }])` (rank 1 = best, ties may share a rank).
2. `public/js/games/mygame.js` sets `window.GAMES.mygame = { mount(api) { ... } }` and returns
   `{ msg(m), room(), frame(dt, now), hud(now), onResults(rows), unmount(), keepOnResults? }`.
   Send actions with `api.send({k:...})`. Screens are DOM inside `api.stage`, or draw on `api.ctx` (canvas).
3. Register it in `games/index.js` and add a `<script>` tag in `public/index.html`.

The server is the referee: clients only send actions ("I typed this word", "I clicked cell 4").

## Rename
The site name is `SITE_NAME` at the top of `public/js/app.js` (plus `<title>` in index.html).
