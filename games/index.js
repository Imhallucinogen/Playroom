// Game registry. To add a game: create games/<id>.js, add it here, and add
// public/js/games/<id>.js + a <script> tag in public/index.html.
const list = [require('./brim'), require('./typing'), require('./tictactoe'), require('./cards'), require('./maze'), require('./oddone'), require('./marbles')];
module.exports = { list, map: Object.fromEntries(list.map(g => [g.id, g])) };
