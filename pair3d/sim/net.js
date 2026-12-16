// One set of subway facts for Midtown. The paper map is drawn from it, the game judges every choice with it, and the
// announcements are built from it, so the map and the game can never disagree.
//
// stations: where trains stop. cx = a station complex (free transfer inside the fare gates). exits = street corners
//           the stairs come up at, as map points. off = beyond the edge of the paper map (not drawn, not a goal).
// lines:    one trunk = one pair of tracks per direction under one street, with its routes. stops run in the "down"
//           direction (south, or west for the 7); a route with ex = true stops only where the stop says all.
// meet:     the places Emma can wait: a real address and its corner, as a map point.

// avenues west to east, streets north to south (paper-map px)
export const AVE = { '11 Av': 60, '10 Av': 170, '9 Av': 330, '8 Av': 490, '7 Av': 650, '6 Av': 810, '5 Av': 970, 'Madison Av': 1080, 'Park Av': 1190, 'Lexington Av': 1300, '3 Av': 1440, '2 Av': 1580, '1 Av': 1720 };
export const st = n => 110 + (57 - n) * 38.8;
// Broadway runs on a slant: its x at a street
export const bway = n => (n >= 45 ? 650 - (n - 45) * (145 / 14) : n >= 34 ? 650 + (45 - n) * (160 / 11) : 810 + (34 - n) * (160 / 11));
const A = (ave, n) => [AVE[ave], st(n)], B = n => [bway(n), st(n)];

export const ROUTES = {
  A: { c: '#0039a6' }, C: { c: '#0039a6' }, E: { c: '#0039a6' },
  B: { c: '#ff6319' }, D: { c: '#ff6319' }, F: { c: '#ff6319' }, M: { c: '#ff6319' },
  N: { c: '#fccc0a', k: '#111' }, Q: { c: '#fccc0a', k: '#111' }, R: { c: '#fccc0a', k: '#111' }, W: { c: '#fccc0a', k: '#111' },
  1: { c: '#ee352e' }, 2: { c: '#ee352e' }, 3: { c: '#ee352e' },
  4: { c: '#00933c' }, 5: { c: '#00933c' }, 6: { c: '#00933c' },
  7: { c: '#b933ad' }, S: { c: '#808183' },
};

// name = sign and map name, say = how the announcer says it. all = every train stops (white circle on the map).
// lab = map label offset. ex = exits: [text on the sign, map point]
export const STATIONS = {
  times:  { name: 'Times Sq–42 St', say: 'Times Square–42nd Street', x: 665, y: st(42), all: true, cx: 'times', lab: { dx: -30, dy: -58, align: 'right' },
    ex: [['W 42 St & 7 Av', A('7 Av', 42)], ['W 44 St & Broadway', B(44)], ['W 40 St & 7 Av', A('7 Av', 40)]] },
  pa:     { name: '42 St–Port Authority', say: '42nd Street–Port Authority Bus Terminal', x: AVE['8 Av'], y: st(42), all: true, cx: 'times', lab: { dx: -20, dy: 40, align: 'right' },
    ex: [['W 42 St & 8 Av', A('8 Av', 42)], ['W 44 St & 8 Av', A('8 Av', 44)], ['W 40 St & 8 Av', A('8 Av', 40)]] },
  rock:   { name: '47–50 Sts–Rockefeller Ctr', say: '47th–50th Streets–Rockefeller Center', x: AVE['6 Av'], y: st(48.5), all: true, cx: 'rock', lab: { dx: 22, dy: 6 },
    ex: [['W 47 St & 6 Av', A('6 Av', 47)], ['W 50 St & 6 Av', A('6 Av', 50)], ['W 48 St & 6 Av', A('6 Av', 48)]] },
  bryant: { name: '42 St–Bryant Pk', say: '42nd Street–Bryant Park', x: AVE['6 Av'], y: st(42), all: true, cx: 'bryant', lab: { dx: 22, dy: 36 },
    ex: [['W 42 St & 6 Av', A('6 Av', 42)], ['W 40 St & 6 Av', A('6 Av', 40)]] },
  fifth:  { name: '5 Av', say: '5th Avenue–Bryant Park', x: AVE['5 Av'], y: st(42), all: false, cx: 'bryant', lab: { dx: 0, dy: 64, align: 'center' },
    ex: [['E 42 St & 5 Av', A('5 Av', 42)], ['E 42 St & Madison Av', A('Madison Av', 42)]] },
  gc:     { name: 'Grand Central–42 St', say: 'Grand Central–42nd Street', x: 1250, y: st(42), all: true, cx: 'gc', lab: { dx: 22, dy: 34 },
    ex: [['E 42 St & Lexington Av', A('Lexington Av', 42)], ['E 42 St & Park Av', A('Park Av', 42)], ['E 45 St & Park Av', A('Park Av', 45)]] },
  herald: { name: '34 St–Herald Sq', say: '34th Street–Herald Square', x: AVE['6 Av'], y: st(34), all: true, cx: 'herald', lab: { dx: 24, dy: -14 },
    ex: [['34 St & Broadway', [bway(34) + 20, st(34)]], ['32 St & 6 Av', A('6 Av', 32)], ['35 St & Broadway', B(35)]] },
  penn7:  { name: '34 St–Penn Station', mapName: '', say: '34th Street–Penn Station', x: AVE['7 Av'], y: st(34), all: true, cx: 'penn7', lab: { dx: 0, dy: 0 },
    ex: [['W 34 St & 7 Av', A('7 Av', 34)], ['W 32 St & 7 Av', A('7 Av', 32)]] },
  penn8:  { name: '34 St–Penn Station', mapName: '34 St–\nPenn Station', say: '34th Street–Penn Station', x: AVE['8 Av'], y: st(34), all: true, cx: 'penn8', lab: { dx: 80, dy: 36, align: 'center', size: 24 },
    ex: [['W 34 St & 8 Av', A('8 Av', 34)], ['W 31 St & 8 Av', A('8 Av', 31)]] },
  hy:     { name: '34 St–Hudson Yards', say: '34th Street–Hudson Yards', x: 230, y: st(34), all: true, cx: 'hy', lab: { dx: 0, dy: 40, align: 'center' },
    ex: [['W 34 St & 11 Av', [230, st(34)]], ['W 33 St & Hudson Blvd', [250, st(33)]]] },
  s50a:   { name: '50 St', say: '50th Street', x: AVE['8 Av'], y: st(50), all: false, cx: 's50a', lab: { dx: -16, dy: 6, align: 'right' },
    ex: [['W 50 St & 8 Av', A('8 Av', 50)], ['W 49 St & 8 Av', A('8 Av', 49)]] },
  s50_1:  { name: '50 St', say: '50th Street', x: 590, y: st(50), all: false, cx: 's50_1', lab: { dx: -16, dy: 6, align: 'right' },
    ex: [['W 50 St & Broadway', B(50)], ['W 51 St & Broadway', B(51)]] },
  s49:    { name: '49 St', say: '49th Street', x: 680, y: st(49), all: false, cx: 's49', lab: { dx: 18, dy: 6 },
    ex: [['W 49 St & 7 Av', A('7 Av', 49)], ['W 47 St & 7 Av', A('7 Av', 47)]] },
  s57:    { name: '57 St–7 Av', say: '57th Street–7th Avenue', x: 680, y: st(56.4), all: true, cx: 's57', lab: { dx: 22, dy: 6 },
    ex: [['W 57 St & 7 Av', A('7 Av', 57)], ['W 55 St & 7 Av', A('7 Av', 55)]] },
  fifth59: { name: '5 Av/59 St', say: '5th Avenue–59th Street', x: AVE['5 Av'], y: st(57.6), all: false, cx: 'fifth59', lab: { dx: 0, dy: -24, align: 'center' },
    ex: [['E 59 St & 5 Av', A('5 Av', 57.6)], ['E 60 St & 5 Av', A('5 Av', 57.8)]] },
  lex59:  { name: 'Lexington Av/59 St', mapName: '', say: 'Lexington Avenue–59th Street', x: 1285, y: st(57.2), all: true, cx: 's59', lab: { dx: 0, dy: 0 },
    ex: [['E 59 St & Lexington Av', A('Lexington Av', 57.2)], ['E 60 St & 3 Av', A('3 Av', 57.4)]] },
  s59:    { name: 'Lexington Av–59 St', mapName: '59 St', say: '59th Street', x: 1250, y: st(56.6), all: true, cx: 's59', lab: { dx: 22, dy: 10 },
    ex: [['E 59 St & Lexington Av', A('Lexington Av', 57.2)], ['E 58 St & Lexington Av', A('Lexington Av', 56.6)]] },
  s51:    { name: '51 St', say: '51st Street', x: 1250, y: st(51), all: false, cx: 's51', lab: { dx: 18, dy: 6 },
    ex: [['E 51 St & Lexington Av', A('Lexington Av', 51)], ['E 53 St & Lexington Av', A('Lexington Av', 53)]] },
  s33:    { name: '33 St', say: '33rd Street', x: 1250, y: st(33), all: false, cx: 's33', lab: { dx: 18, dy: 6 },
    ex: [['E 33 St & Park Av', A('Park Av', 33)], ['E 32 St & Park Av', A('Park Av', 32)]] },
  s28_6:  { name: '28 St', say: '28th Street', x: 1250, y: st(28), all: false, cx: 's28_6', lab: { dx: 18, dy: 6 },
    ex: [['E 28 St & Park Av', A('Park Av', 28)], ['E 27 St & Park Av', A('Park Av', 27)]] },
  s23_6:  { name: '23 St', say: '23rd Street', x: 1250, y: st(23), all: false, cx: 's23_6', lab: { dx: 18, dy: 6 },
    ex: [['E 23 St & Park Av', A('Park Av', 23)], ['E 22 St & Park Av', A('Park Av', 22.4)]] },
  s28_1:  { name: '28 St', say: '28th Street', x: AVE['7 Av'], y: st(28), all: false, cx: 's28_1', lab: { dx: -16, dy: 6, align: 'right' },
    ex: [['W 28 St & 7 Av', A('7 Av', 28)], ['W 27 St & 7 Av', A('7 Av', 27)]] },
  s23_1:  { name: '23 St', say: '23rd Street', x: AVE['7 Av'], y: st(23), all: false, cx: 's23_1', lab: { dx: -16, dy: 6, align: 'right' },
    ex: [['W 23 St & 7 Av', A('7 Av', 23)], ['W 22 St & 7 Av', A('7 Av', 22.4)]] },
  s28_r:  { name: '28 St', say: '28th Street', x: 890, y: st(28.5), all: false, cx: 's28_r', lab: { dx: 18, dy: 6 },
    ex: [['W 28 St & Broadway', B(28)], ['W 29 St & Broadway', B(29)]] },
  s23_r:  { name: '23 St', say: '23rd Street', x: AVE['5 Av'] + 10, y: st(23), all: false, cx: 's23_r', lab: { dx: 18, dy: 6 },
    ex: [['E 23 St & Broadway', [AVE['5 Av'] + 10, st(23)]], ['E 22 St & Broadway', [AVE['5 Av'] + 20, st(22.4)]]] },
  s23_f:  { name: '23 St', say: '23rd Street', x: AVE['6 Av'], y: st(23), all: false, cx: 's23_f', lab: { dx: -16, dy: 6, align: 'right' },
    ex: [['W 23 St & 6 Av', A('6 Av', 23)], ['W 24 St & 6 Av', A('6 Av', 24)]] },
  s23_a:  { name: '23 St', say: '23rd Street', x: AVE['8 Av'], y: st(23), all: false, cx: 's23_a', lab: { dx: -16, dy: 6, align: 'right' },
    ex: [['W 23 St & 8 Av', A('8 Av', 23)], ['W 24 St & 8 Av', A('8 Av', 24)]] },
  // beyond the paper map: where a train goes when nobody gets off. Not drawn, never a goal.
  u14:    { name: '14 St–Union Sq', say: '14th Street–Union Square', off: true, x: 1000, y: st(20), all: true, cx: 'u14' },
  s14_7:  { name: '14 St', say: '14th Street', off: true, x: AVE['7 Av'], y: st(20), all: true, cx: 's14_7' },
  s14_8:  { name: '14 St', say: '14th Street', off: true, x: AVE['8 Av'], y: st(20), all: true, cx: 's14_8' },
  s14_6:  { name: '14 St', say: '14th Street', off: true, x: AVE['6 Av'], y: st(20), all: false, cx: 's14_6' },
  w4:     { name: 'W 4 St–Wash Sq', say: 'West 4th Street–Washington Square', off: true, x: AVE['6 Av'], y: st(17), all: true, cx: 'w4' },
  cc59:   { name: '59 St–Columbus Circle', say: '59th Street–Columbus Circle', off: true, x: 505, y: st(59.5), all: true, cx: 'cc59' },
  lex63:  { name: 'Lexington Av–63 St', say: 'Lexington Avenue–63rd Street', off: true, x: 1300, y: st(60), all: true, cx: 'lex63' },
  s57f:   { name: '57 St', say: '57th Street', off: true, x: AVE['6 Av'], y: st(58.5), all: true, cx: 's57f' },
  s68:    { name: '68 St–Hunter College', say: '68th Street–Hunter College', off: true, x: 1250, y: st(60), all: false, cx: 's68' },
  s86:    { name: '86 St', say: '86th Street', off: true, x: 1250, y: st(62), all: true, cx: 's86' },
  qbp:    { name: 'Queensboro Plaza', say: 'Queensboro Plaza', off: true, x: 1800, y: st(58), all: true, cx: 'qbp' },
  vernon: { name: 'Vernon Blvd–Jackson Av', say: 'Vernon Boulevard–Jackson Avenue', off: true, x: 1900, y: st(42), all: true, cx: 'vernon' },
};
for (const [k, s] of Object.entries(STATIONS)) s.key = k;

// down = south (west for the 7, toward Times Sq for the shuttle). Platform signs name each direction.
// stops: [station, all?]. route: ex = express (stops only at all stops), to = [down terminal, up terminal],
// beyond = where this route goes past the map edge when it leaves the trunk's own stops
export const LINES = {
  NQRW: { routes: ['N', 'Q', 'R', 'W'], c: '#fccc0a', band: 0xc9a227, dir: { down: 'Downtown & Brooklyn', up: 'Uptown & Queens' },
    stops: [['s57', 1], ['s49', 0], ['times', 1], ['herald', 1], ['s28_r', 0], ['s23_r', 0], ['u14', 1]],
    route: {
      N: { ex: true, to: ['Coney Island', 'Astoria'], up: ['fifth59', 'lex59', 'qbp'] },
      Q: { ex: true, to: ['Coney Island', '96 St'], up: ['lex63'] },
      R: { to: ['Bay Ridge–95 St', 'Forest Hills–71 Av'], up: ['fifth59', 'lex59', 'qbp'] },
      W: { to: ['Whitehall St', 'Astoria'], up: ['fifth59', 'lex59', 'qbp'] },
    } },
  L123: { routes: ['1', '2', '3'], c: '#ee352e', band: 0xa8322a, dir: { down: 'Downtown & Brooklyn', up: 'Uptown & The Bronx' },
    stops: [['cc59', 1], ['s50_1', 0], ['times', 1], ['penn7', 1], ['s28_1', 0], ['s23_1', 0], ['s14_7', 1]],
    route: { 1: { to: ['South Ferry', 'Van Cortlandt Park'] }, 2: { ex: true, to: ['Flatbush Av', 'Wakefield–241 St'] }, 3: { ex: true, to: ['New Lots Av', 'Harlem–148 St'] } } },
  ACE: { routes: ['A', 'C', 'E'], c: '#0039a6', band: 0x2a4f9e, dir: { down: 'Downtown & Brooklyn', up: 'Uptown & The Bronx' },
    stops: [['cc59', 1], ['s50a', 0], ['pa', 1], ['penn8', 1], ['s23_a', 0], ['s14_8', 1]],
    route: { A: { ex: true, to: ['Far Rockaway', 'Inwood–207 St'] }, C: { to: ['Euclid Av', '168 St'] }, E: { to: ['World Trade Center', 'Jamaica Center'] } } },
  BDFM: { routes: ['B', 'D', 'F', 'M'], c: '#ff6319', band: 0xd9601f, dir: { down: 'Downtown & Brooklyn', up: 'Uptown & Queens' },
    stops: [['s57f', 1], ['rock', 1], ['bryant', 1], ['herald', 1], ['s23_f', 0], ['s14_6', 0], ['w4', 1]],
    route: { B: { ex: true, to: ['Brighton Beach', '145 St'] }, D: { ex: true, to: ['Coney Island', 'Norwood–205 St'] }, F: { to: ['Coney Island', 'Jamaica–179 St'] }, M: { to: ['Middle Village', 'Forest Hills–71 Av'] } } },
  L456: { routes: ['4', '5', '6'], c: '#00933c', band: 0x2e7d3e, dir: { down: 'Downtown & Brooklyn', up: 'Uptown & The Bronx' },
    stops: [['s86', 1], ['s68', 0], ['s59', 1], ['s51', 0], ['gc', 1], ['s33', 0], ['s28_6', 0], ['s23_6', 0], ['u14', 1]],
    route: { 4: { ex: true, to: ['Crown Hts–Utica Av', 'Woodlawn'] }, 5: { ex: true, to: ['Flatbush Av', 'Eastchester'] }, 6: { to: ['Brooklyn Bridge', 'Pelham Bay Park'] } } },
  L7: { routes: ['7'], c: '#b933ad', band: 0x7a3a8c, dir: { down: 'To 34 St–Hudson Yards', up: 'To Flushing · Queens' }, ew: true,
    stops: [['vernon', 1], ['gc', 1], ['fifth', 1], ['times', 1], ['hy', 1]],
    route: { 7: { to: ['34 St–Hudson Yards', 'Flushing–Main St'] } } },
  S: { routes: ['S'], c: '#808183', band: 0x555a60, dir: { down: 'To Times Sq', up: 'To Grand Central' }, ew: true, shuttle: true,
    stops: [['gc', 1], ['times', 1]],
    route: { S: { to: ['Times Sq', 'Grand Central'] } } },
};
for (const [k, l] of Object.entries(LINES)) l.key = k;

// the stops one route makes in one direction, in order (dir 'down' or 'up')
export function stopsOf(line, route, dir) {
  const L = LINES[line], R = L.route[route];
  let s = L.stops.filter(([k, all]) => (all || !R.ex) && !(R.skip || []).includes(k)).map(([k]) => k);
  if (dir === 'up') s = s.reverse();
  // routes that leave the trunk at its north end (the N R W east along 60 St, the Q under 63 St) add their own stops
  if (R.up) s = dir === 'up' ? [...s, ...R.up] : [...[...R.up].reverse(), ...s];
  return s;
}
// every line that stops at a station, and the routes of it that do
export function linesAt(stKey) {
  const out = [];
  for (const L of Object.values(LINES)) {
    const rs = L.routes.filter(r => stopsOf(L.key, r, 'down').includes(stKey));
    if (rs.length) out.push({ line: L.key, routes: rs });
  }
  return out;
}
// stations of one complex
export const complexOf = k => Object.values(STATIONS).filter(s => s.cx === STATIONS[k].cx).map(s => s.key);

// ---------- time ----------
// minutes between two stops on a train, from the map distance; a block of walking is about a minute north-south and
// three to four minutes across an avenue.
export const rideMin = (a, b) => { const A = STATIONS[a], B = STATIONS[b]; return Math.round((1 + Math.hypot(A.x - B.x, A.y - B.y) / 230) * 2) / 2; };
export const walkMin = ([x0, y0], [x1, y1]) => Math.abs(x1 - x0) / 160 * 3.2 + Math.abs(y1 - y0) / 38.8;
// changing trains inside one complex: the long passage at Times Sq–Port Authority and 5 Av–Bryant Pk takes longer
export const xferMin = (a, b) => (a === b ? 2 : STATIONS[a].cx === 'times' && (a === 'pa' || b === 'pa') ? 6 : STATIONS[a].cx === 'bryant' ? 4 : 3);

// ---------- where Emma waits ----------
// all real places; Emma's text gives the address and the corner, never a station
export const MEET = {
  esb:     { addr: '350 5th Ave', corner: '5 Av & W 34 St', at: A('5 Av', 34) },
  library: { addr: '476 5th Ave', corner: '5 Av & W 42 St', at: A('5 Av', 41.6) },
  rock:    { addr: '30 Rockefeller Plaza', corner: 'W 49 St & Rockefeller Plaza', at: [890, st(49.3)] },
  msg:     { addr: '4 Pennsylvania Plaza', corner: '8 Av & W 33 St', at: [570, st(32.5)] },
  flatiron: { addr: '175 5th Ave', corner: '5 Av & E 23 St', at: A('5 Av', 22.8) },
  gct:     { addr: '89 E 42nd St', corner: 'Park Av & E 42 St', at: A('Park Av', 42) },
  chrysler: { addr: '405 Lexington Ave', corner: 'Lexington Av & E 42 St', at: A('Lexington Av', 42.4) },
  carnegie: { addr: '881 7th Ave', corner: '7 Av & W 57 St', at: A('7 Av', 56.8) },
  hy:      { addr: '20 Hudson Yards', corner: 'W 33 St & 10 Av', at: [200, st(33.3)] },
  chelsea: { addr: '200 W 23rd St', corner: 'W 23 St & 7 Av', at: A('7 Av', 23.2) },
  ktown:   { addr: '32 W 32nd St', corner: 'W 32 St & 6 Av', at: [870, st(32)] },
  pa:      { addr: '625 8th Ave', corner: '8 Av & W 41 St', at: A('8 Av', 41) },
  madsq:   { addr: '11 Madison Ave', corner: 'Madison Av & E 24 St', at: A('Madison Av', 24) },
  citi:    { addr: '601 Lexington Ave', corner: 'Lexington Av & E 53 St', at: A('Lexington Av', 53.5) },
};
for (const [k, m] of Object.entries(MEET)) m.key = k;
