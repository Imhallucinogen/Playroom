# Playroom (Brim + friends)

One room code, one invite link, one running scoreboard, many mini games.
Same hosting as before: one Render service, `npm install` / `npm start`, push to GitHub.

## Games
| id | Game | Players | Notes |
|---|---|---|---|
| brim | Brim | 1-30 | Your original, physics unchanged |
| typing | Typing Race | 1-30 | Server validates every word and caps speed at ~240 WPM |
| tictactoe | Tic-Tac-Toe | 2-30 | Knockout bracket, byes for odd counts, draws replay with sides swapped, 3rd draw = coin flip, 15s move timer |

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
