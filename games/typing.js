// Typing Race: same sentence for everyone, cars on a track. The server checks every word
// and caps impossible speeds, so progress can't be faked from the client.
const SENTENCES = [
  "The old lighthouse keeper counted the waves until the morning fog finally lifted.",
  "Please remember to water the plants, lock the back door, and feed the cat before you leave.",
  "A small bakery on the corner sells warm bread that you can smell from three streets away.",
  "Nobody expected the quiet student in the last row to solve the puzzle in under a minute.",
  "Rain drummed on the tin roof while we shared stories and cold sandwiches inside the tent.",
  "The train to the mountains leaves at dawn, so pack your bags tonight and set two alarms.",
  "She painted the fence bright yellow, then stepped back and admitted it was a bold choice.",
  "Every autumn, thousands of birds cross the valley in long, shifting lines across the sky.",
  "He tried to fix the radio with a spoon, a paperclip, and a surprising amount of patience.",
  "The museum guide whispered that the oldest painting in the hall had once been stolen twice.",
  "Our team finished the project three days early, which left everyone confused and a little proud.",
  "A gentle breeze carried the scent of jasmine through the open window and across the room.",
  "Cooking rice is simple, but getting it perfectly fluffy takes practice and a lid that fits.",
  "The detective studied the muddy footprints and realized they led away from the garden gate.",
  "Late at night, the city hums softly, like a giant machine that never quite falls asleep.",
  "I bought a second-hand guitar with a cracked neck, and somehow it sounds better than new.",
  "The marathon runners reached the final hill just as the sun broke through the clouds.",
  "Fresh snow covered the village overnight, and the children woke up shouting with joy.",
  "A clever fox, a patient owl, and a very loud donkey walked into the forest at midnight.",
  "Typing quickly is a useful skill, but typing accurately is what really wins the race.",
  "The captain checked the map twice, frowned at the compass, and then turned the ship around.",
  "Grandma's kitchen always smelled of cinnamon, and nobody ever left it feeling hungry.",
  "They built a tiny raft from bamboo and rope, and it floated much longer than anyone guessed.",
  "On Saturday, the market opens early, so bring a big bag and plenty of spare coins.",
  "The scientist adjusted her glasses, smiled at the results, and quietly poured herself some tea.",
  "A sudden power cut turned the dinner party into a candlelit game of charades.",
  "Fast fingers help, yet a calm mind keeps your hands steady when the pressure rises.",
  "The ferry was late again, so we sat on the pier and watched the gulls argue over chips.",
  "He packed a map, a flashlight, and one very old compass that always pointed slightly east.",
  "Behind the library, there is a hidden garden where the roses grow taller than the walls.",
  "The street musician played one song all afternoon, and by evening the whole block knew it.",
  "When the final bell rang, the whole class rushed outside to enjoy the first sunny day in weeks.",
  "A good joke needs perfect timing, a straight face, and an audience that is not hungry.",
  "We followed the river for hours until the path vanished into a field of tall golden grass.",
  "The robot waved politely, bumped into the door, and then apologized in three languages.",
  "My brother swears he saw a green light over the hills, but he also swears the cake was fine.",
  "Pack light, drink water, and never trust a shortcut that starts with the words trust me.",
  "The festival ended with fireworks that painted the harbor in gold, violet, and electric blue.",
  "She whispered the secret, he nodded slowly, and the secret stayed safe for ten whole years.",
  "A thousand tiny lanterns drifted up from the beach and slowly became part of the stars.",
];
const MAXCPS = 20;          // about 240 WPM; faster than this is rejected
const MAX_MS = 120000, GRACE_MS = 20000;

module.exports = {
  id: 'typing', name: 'Typing Race', icon: '⌨️', min: 1, max: 30,
  desc: 'Same sentence for everyone. Fastest fingers lead the track.',
  create(ctx) {
    const used = ctx.mem.typingUsed || (ctx.mem.typingUsed = []);
    const ps = new Map();
    let text = '', words = [], total = 0, t0 = 0, deadline = 0, finCount = 0, dirty = false, lastPush = 0;
    const prog = p => Math.min(1, (p.done + p.c) / total);
    const pushProg = () => { ctx.broadcast({ k: 'prog', ps: [...ps].map(([id, p]) => [id, +prog(p).toFixed(4)]) }); dirty = false; lastPush = Date.now(); };
    const inst = {
      until: 0,
      start(ids, now) {
        let pool = SENTENCES.filter(s => !used.includes(s)); if (!pool.length) pool = SENTENCES;
        text = pool[Math.floor(Math.random() * pool.length)];
        used.push(text); if (used.length > 15) used.shift();
        words = text.split(' '); total = text.length + 1; t0 = now; deadline = now + MAX_MS;
        for (const id of ids) ps.set(id, { w: 0, done: 0, c: 0, fin: 0, wpm: 0 });
        ctx.broadcast({ k: 'go', text });
      },
      msg(id, m) {
        if (m.k !== 'u') return;
        const p = ps.get(id); if (!p || p.fin) return;
        if (m.w !== p.w || typeof m.s !== 'string' || m.s.length > 40) return;
        const word = words[p.w], now = Date.now();
        const allowed = MAXCPS * (now - t0) / 1000 + 6;
        let c = 0; while (c < m.s.length && c < word.length && m.s[c] === word[c]) c++;
        const last = p.w === words.length - 1;
        if (m.s === word && (m.d || last) && p.done + word.length + 1 <= allowed) {
          p.done += word.length + 1; p.w++; p.c = 0;
          if (p.w === words.length) {
            p.fin = ++finCount; p.t = now;
            p.wpm = Math.round(text.length / 5 / ((now - t0) / 60000));
            ctx.broadcast({ k: 'fin', id, place: p.fin, wpm: p.wpm });
            if (p.fin === 1) deadline = Math.min(deadline, now + GRACE_MS);
          }
        } else p.c = Math.min(c, Math.max(0, Math.floor(allowed - p.done)));
        dirty = true;
      },
      leave(id) { ps.delete(id); },
      snapshot(id) {
        if (!text) return;
        ctx.send(id, { k: 'go', text });
        ctx.send(id, { k: 'prog', ps: [...ps].map(([i, p]) => [i, +prog(p).toFixed(4)]) });
        for (const [i, p] of ps) if (p.fin) ctx.send(id, { k: 'fin', id: i, place: p.fin, wpm: p.wpm });
      },
      tick(now) {
        if (dirty && now - lastPush >= 100) pushProg();
        const all = [...ps.values()];
        if (all.length && !all.every(p => p.fin) && now < deadline) return;
        pushProg();
        const rows = [...ps].map(([id, p]) => ({ id, p }))
          .sort((a, b) => (a.p.fin && b.p.fin) ? a.p.fin - b.p.fin : a.p.fin ? -1 : b.p.fin ? 1 : prog(b.p) - prog(a.p))
          .map(({ id, p }, i) => ({ id, rank: i + 1, detail: p.fin ? p.wpm + ' WPM' : Math.round(prog(p) * 100) + '%', nowin: !p.fin }));
        ctx.finish(rows);
      },
    };
    return inst;
  },
};
