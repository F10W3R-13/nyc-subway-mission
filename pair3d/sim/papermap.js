// A paper subway map of Midtown, drawn the way the MTA map draws it:
// beige land, blue rivers, green parks, thick route colours,
// white circles where all trains stop and black dots where only local trains stop.
// No landmarks: the players get an address and must find it on the street grid.

export const MAP_W = 2048, MAP_H = 1536;

// avenues west to east, streets north to south (canvas px)
export const AVE = { '10 Av': 170, '9 Av': 330, '8 Av': 490, '7 Av': 650, '6 Av': 810, '5 Av': 970, 'Madison Av': 1080, 'Park Av': 1190, 'Lexington Av': 1300, '3 Av': 1440, '2 Av': 1580, '1 Av': 1720 };
export const st = n => 110 + (57 - n) * 38.8;

export const ROUTES = {
  A: { c: '#0039a6' }, C: { c: '#0039a6' }, E: { c: '#0039a6' },
  B: { c: '#ff6319' }, D: { c: '#ff6319' }, F: { c: '#ff6319' }, M: { c: '#ff6319' },
  N: { c: '#fccc0a', k: '#111' }, Q: { c: '#fccc0a', k: '#111' }, R: { c: '#fccc0a', k: '#111' }, W: { c: '#fccc0a', k: '#111' },
  1: { c: '#ee352e' }, 2: { c: '#ee352e' }, 3: { c: '#ee352e' },
  4: { c: '#00933c' }, 5: { c: '#00933c' }, 6: { c: '#00933c' },
  7: { c: '#b933ad' }, S: { c: '#808183' },
};

// x: express (all trains stop) or local-only stop
export const STATIONS = {
  times:   { name: 'Times Sq–\n42 St', x: 665, y: st(42), all: true, dx: -30, dy: -58, align: 'right' },   // up-left, tight to its own circle (not over Port Authority)
  pa:      { name: '42 St–Port Authority', x: AVE['8 Av'], y: st(42), all: true, dx: -20, dy: 40, align: 'right' },
  rock:    { name: '47–50 Sts–Rockefeller Ctr', x: AVE['6 Av'], y: st(48.5), all: true, dx: 22, dy: 6 },
  bryant:  { name: '42 St–Bryant Pk', x: AVE['6 Av'], y: st(42), all: true, dx: 22, dy: 36 },
  fifth:   { name: '5 Av', x: AVE['5 Av'], y: st(42), all: false, dx: 0, dy: 64, align: 'center' },
  gc:      { name: 'Grand Central–42 St', x: 1250, y: st(42), all: true, dx: 22, dy: 34 },
  herald:  { name: '34 St–Herald Sq', x: AVE['6 Av'], y: st(34), all: true, dx: 24, dy: -14 },
  penn7:   { name: '', x: AVE['7 Av'], y: st(34), all: true, dx: 0, dy: 0 },   // one label (at 8 Av) names both Penn Station stops, like the real map
  penn8:   { name: '34 St–\nPenn Station', x: AVE['8 Av'], y: st(34), all: true, dx: 80, dy: 36, align: 'center', size: 24 },
  hy:      { name: '34 St–Hudson Yards', x: 230, y: st(34), all: true, dx: 0, dy: 40, align: 'center' },
  s50a:    { name: '50 St', x: AVE['8 Av'], y: st(50), all: false, dx: -16, dy: 6, align: 'right' },
  s50_1:   { name: '50 St', x: 590, y: st(50), all: false, dx: -16, dy: 6, align: 'right' },
  s49:     { name: '49 St', x: 680, y: st(49), all: false, dx: 18, dy: 6 },
  s57:     { name: '57 St–7 Av', x: 680, y: st(56.4), all: true, dx: 22, dy: 6 },
  s51:     { name: '51 St', x: 1250, y: st(51), all: false, dx: 18, dy: 6 },
  s59:     { name: '59 St', x: 1250, y: st(56.6), all: true, dx: 22, dy: 6 },
  s33:     { name: '33 St', x: 1250, y: st(33), all: false, dx: 18, dy: 6 },
  s28_6:   { name: '28 St', x: 1250, y: st(28), all: false, dx: 18, dy: 6 },
  s23_6:   { name: '23 St', x: 1250, y: st(23), all: false, dx: 18, dy: 6 },
  s28_1:   { name: '28 St', x: AVE['7 Av'], y: st(28), all: false, dx: -16, dy: 6, align: 'right' },
  s23_1:   { name: '23 St', x: AVE['7 Av'], y: st(23), all: false, dx: -16, dy: 6, align: 'right' },
  s28_r:   { name: '28 St', x: 890, y: st(28.5), all: false, dx: 18, dy: 6 },
  s23_r:   { name: '23 St', x: AVE['5 Av'] + 10, y: st(23), all: false, dx: 18, dy: 6 },
  s23_f:   { name: '23 St', x: AVE['6 Av'], y: st(23), all: false, dx: -16, dy: 6, align: 'right' },
  s23_a:   { name: '23 St', x: AVE['8 Av'], y: st(23), all: false, dx: -16, dy: 6, align: 'right' },
};

// line polylines (px) with their bullets, drawn in this order
export const LINES = [
  { id: 'ACE', routes: ['A', 'C', 'E'], c: '#0039a6', pts: [[AVE['8 Av'], st(57.5)], [AVE['8 Av'], st(22.4)]] },
  { id: '123', routes: ['1', '2', '3'], c: '#ee352e', pts: [[505, st(57.5)], [590, st(50)], [650, st(44)], [650, st(42)], [650, st(22.4)]] },
  { id: 'NQRW', routes: ['N', 'Q', 'R', 'W'], c: '#fccc0a', pts: [[680, st(57.5)], [680, st(42)], [AVE['6 Av'], st(34)], [890, st(28.5)], [AVE['5 Av'] + 10, st(23)], [AVE['5 Av'] + 20, st(22.4)]] },
  { id: 'BDFM', routes: ['B', 'D', 'F', 'M'], c: '#ff6319', pts: [[AVE['6 Av'], st(57.5)], [AVE['6 Av'], st(22.4)]] },
  { id: '456', routes: ['4', '5', '6'], c: '#00933c', pts: [[1250, st(57.5)], [1250, st(22.4)]] },
  { id: '7', routes: ['7'], c: '#b933ad', pts: [[1520, st(42.6)], [1250, st(42)], [650, st(42)], [560, st(40.6)], [330, st(36.3)], [230, st(35.2)], [230, st(34)]] },
  { id: 'S', routes: ['S'], c: '#808183', pts: [[665, st(42.8)], [1250, st(42.8)]] },
];

function bullet(x, ctx, cx, cy, r, letter, col, ink = '#fff') {
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill();
  ctx.fillStyle = ink; ctx.font = `bold ${Math.round(r * 1.35)}px "Helvetica Neue", Helvetica, Arial, "Liberation Sans", sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(letter, cx, cy + r * 0.06);
}
export function drawBullet(ctx, cx, cy, r, route) { const R = ROUTES[route]; bullet(null, ctx, cx, cy, r, route, R.c, R.k || '#fff'); }

export function drawMap(folds = 4) {
  const cv = document.createElement('canvas'); cv.width = MAP_W; cv.height = MAP_H;
  const x = cv.getContext('2d');
  const F = w => `${w} {s}px "Helvetica Neue", Helvetica, Arial, "Liberation Sans", sans-serif`;
  const font = (w, s) => (x.font = F(w).replace('{s}', s));
  // paper and water
  x.fillStyle = '#a9d4e8'; x.fillRect(0, 0, MAP_W, MAP_H);
  x.fillStyle = '#f3eedd';
  x.beginPath();
  x.moveTo(95, 0); x.lineTo(1830, 0); x.bezierCurveTo(1850, 400, 1800, 700, 1860, 1000); x.lineTo(1890, MAP_H); x.lineTo(70, MAP_H); x.bezierCurveTo(60, 1000, 110, 600, 80, 300); x.closePath(); x.fill();
  // parks
  x.fillStyle = '#c3dea2';
  x.fillRect(AVE['6 Av'] + 8, st(42) + 6, AVE['5 Av'] - AVE['6 Av'] - 40, st(40) - st(42) - 4);   // Bryant Park
  x.fillRect(AVE['5 Av'] + 14, st(26), AVE['Madison Av'] - AVE['5 Av'] - 22, st(23) - st(26) - 8); // Madison Square Park
  // street grid: thin white streets, wider avenues
  x.strokeStyle = 'rgba(255,255,255,.95)';
  for (let n = 23; n <= 57; n++) { x.lineWidth = [23, 34, 42, 57].includes(n) ? 5 : 2.2; x.beginPath(); x.moveTo(90, st(n)); x.lineTo(1850, st(n)); x.stroke(); }
  for (const a in AVE) { x.lineWidth = 6; x.beginPath(); x.moveTo(AVE[a], 0); x.lineTo(AVE[a], MAP_H); x.stroke(); }
  x.lineWidth = 6; x.beginPath(); x.moveTo(505, st(59)); x.lineTo(650, st(45)); x.lineTo(AVE['6 Av'], st(34)); x.lineTo(AVE['5 Av'], st(23)); x.lineTo(AVE['5 Av'] + 40, st(21)); x.stroke(); // Broadway
  // street and avenue names, small grey, like the real map
  x.fillStyle = '#8a8574'; font('600', 20); x.textBaseline = 'middle';
  for (let n = 24; n <= 56; n += 2) { if (n === 34 || n === 42) continue; x.textAlign = 'left'; x.fillText(`W ${n} St`, 104, st(n) - 11); x.textAlign = 'right'; x.fillText(`E ${n} St`, 1838, st(n) - 11); }
  for (const n of [23, 34, 42, 57]) { font('700', 22); x.fillStyle = '#6f6a5a'; x.textAlign = 'left'; x.fillText(`W ${n} St`, 104, st(n) - 12); x.textAlign = 'right'; x.fillText(`E ${n} St`, 1838, st(n) - 12); x.fillStyle = '#8a8574'; font('600', 20); }
  x.save(); x.fillStyle = '#7d786a'; font('700', 17);
  for (const a in AVE) { x.save(); font('700', 16); x.textAlign = 'center'; x.fillText(a, AVE[a], st(57) - 34); x.restore(); x.save(); x.translate(AVE[a] + 7, st(23) + 40); x.rotate(Math.PI / 2); x.fillText(a, 0, 0); x.restore(); }
  x.textAlign = 'left'; font('700', 21); for (const a of ['8 Av', '7 Av', '6 Av', '5 Av', 'Park Av', '2 Av']) if (AVE[a]) for (const n of [38.4, 30.6]) { const left = a === '6 Av' && n < 34; x.textAlign = left ? 'right' : 'left'; x.fillText(a, AVE[a] + (left ? -9 : 9), st(n)); }   // avenue names again where the players are looking
  x.save(); x.translate(552, st(47.6)); x.rotate(-0.72); x.textAlign = 'center'; x.fillText('Broadway', 0, -10); x.restore();
  x.restore();
  x.fillStyle = '#5f9cbf'; font('italic 600', 30); x.textAlign = 'center';
  x.save(); x.translate(44, 760); x.rotate(-Math.PI / 2); x.fillText('Hudson River', 0, 0); x.restore();
  x.save(); x.translate(1960, 760); x.rotate(Math.PI / 2); x.fillText('East River', 0, 0); x.restore();
  font('italic 700', 16); x.fillStyle = '#6f9a54'; x.textAlign = 'center';
  // routes
  x.lineCap = 'round'; x.lineJoin = 'round';
  for (const l of LINES) { x.strokeStyle = l.c; x.lineWidth = l.id === 'S' ? 9 : 15; x.beginPath(); l.pts.forEach(([px, py], i) => (i ? x.lineTo(px, py) : x.moveTo(px, py))); x.stroke(); }
  // transfer links (black bars between linked white circles)
  x.strokeStyle = '#1a1a1a'; x.lineWidth = 12;
  const link = (a, b) => { const A = STATIONS[a], B = STATIONS[b]; x.beginPath(); x.moveTo(A.x, A.y); x.lineTo(B.x, B.y); x.stroke(); x.strokeStyle = '#fff'; x.lineWidth = 6; x.stroke(); x.strokeStyle = '#1a1a1a'; x.lineWidth = 12; };
  link('times', 'pa'); link('bryant', 'fifth');
  // stations
  for (const id in STATIONS) {
    const s = STATIONS[id];
    if (s.all) { x.beginPath(); x.arc(s.x, s.y, 13, 0, Math.PI * 2); x.fillStyle = '#fff'; x.fill(); x.lineWidth = 4.5; x.strokeStyle = '#1a1a1a'; x.stroke(); }
    else { x.beginPath(); x.arc(s.x, s.y, 7.5, 0, Math.PI * 2); x.fillStyle = '#1a1a1a'; x.fill(); }
  }
  // station names with a paper-coloured halo
  for (const id in STATIONS) {
    const s = STATIONS[id];
    font(s.all ? '700' : '600', s.size || (s.all ? 27 : 22)); x.textAlign = s.align || 'left'; x.textBaseline = 'middle';
    x.lineWidth = 8; x.strokeStyle = '#f3eedd'; x.lineJoin = 'round';
    s.name.split('\n').forEach((t, i) => { const ty = s.y + s.dy + i * (s.size || 27) * 1.1; x.strokeText(t, s.x + s.dx, ty); x.fillStyle = '#1a1a1a'; x.fillText(t, s.x + s.dx, ty); });
  }
  // route bullets next to each line, like the map's line labels
  const tag = (routes, px, py) => routes.forEach((r, i) => drawBullet(x, px + i * 30, py, 13, r));
  tag(['A', 'C', 'E'], 396, st(55.5)); tag(['1', '2', '3'], 560, st(53.6)); tag(['N', 'Q', 'R', 'W'], 700, st(53.2));
  tag(['B', 'D', 'F', 'M'], 830, st(53.6)); tag(['4', '5', '6'], 1268, st(54)); tag(['7'], 1460, st(43.6)); tag(['S'], 960, st(43.8));
  tag(['R', 'W'], 900, st(26.4)); tag(['1'], 590, st(25.4)); tag(['C', 'E'], 420, st(25.4)); tag(['F', 'M'], 830, st(25.4)); tag(['6'], 1268, st(25.6));
  // title block and legend (top-left / bottom-right)
  const LX = -90, LY = 10;   // legend sits left of the E street names
  x.save(); x.translate(LX, LY);
  x.fillStyle = '#1a1a1a'; x.fillRect(1460, 1250, 380, 240); x.fillStyle = '#fff'; x.fillRect(1466, 1256, 368, 228);
  font('700', 24); x.fillStyle = '#1a1a1a'; x.textAlign = 'left'; x.fillText('Legend', 1486, 1286);
  x.beginPath(); x.arc(1500, 1336, 13, 0, Math.PI * 2); x.fillStyle = '#fff'; x.fill(); x.lineWidth = 4.5; x.strokeStyle = '#1a1a1a'; x.stroke();
  font('600', 21); x.fillStyle = '#1a1a1a'; x.fillText('All trains stop', 1528, 1337);
  x.beginPath(); x.arc(1500, 1386, 7.5, 0, Math.PI * 2); x.fill(); x.fillText('Local trains only', 1528, 1387);
  font('600', 17); x.fillStyle = '#6f6a5a'; x.fillText('Express trains skip ● stops.', 1486, 1440); x.restore();
  x.fillStyle = '#1a1a1a'; x.fillRect(1352, 150, 400, 104); font('700', 31); x.fillStyle = '#fff'; x.textAlign = 'left'; x.fillText('New York City Subway', 1370, 188); font('600', 21); x.fillText('Midtown Manhattan', 1372, 228);
  // compass rose: up is north (uptown), down is south (downtown); only directions, no hint at any line or station
  { const cx = 1600, cy = 975, R = 64, r = 16;
    x.save(); x.translate(cx, cy);
    x.beginPath(); x.arc(0, 0, R + 18, 0, Math.PI * 2); x.fillStyle = 'rgba(255,253,245,.92)'; x.fill(); x.lineWidth = 2.5; x.strokeStyle = '#1a1a1a'; x.stroke();
    const q = r * 0.75, star = [[0, -R], [q, -q], [R, 0], [q, q], [0, R], [-q, q], [-R, 0], [-q, -q]];   // one 4-point star, no overlapping arms
    x.beginPath(); star.forEach(([px, py], i) => (i ? x.lineTo(px, py) : x.moveTo(px, py))); x.closePath();
    x.fillStyle = '#fffdf5'; x.fill(); x.lineWidth = 2.5; x.lineJoin = 'round'; x.strokeStyle = '#1a1a1a'; x.stroke();
    x.beginPath(); x.moveTo(0, -R); x.lineTo(q, -q); x.lineTo(0, 0); x.lineTo(-q, -q); x.closePath(); x.fillStyle = '#1a1a1a'; x.fill();   // north point solid
    x.beginPath(); x.arc(0, 0, 4, 0, Math.PI * 2); x.fillStyle = '#1a1a1a'; x.fill();
    font('800', 26); x.fillStyle = '#1a1a1a'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText('N', 0, -R - 38); x.fillText('S', 0, R + 38); x.fillText('E', R + 38, 0); x.fillText('W', -R - 40, 0);
    x.restore(); x.textBaseline = 'alphabetic'; }
  // fold creases: faint shading at each panel edge
  for (let k = 1; k < folds; k++) {
    const fx = (MAP_W / folds) * k, g = x.createLinearGradient(fx - 26, 0, fx + 26, 0);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.48, 'rgba(60,40,10,.12)'); g.addColorStop(0.52, 'rgba(255,255,255,.18)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(fx - 26, 0, 52, MAP_H);
  }
  const g2 = x.createLinearGradient(0, MAP_H / 2 - 20, 0, MAP_H / 2 + 20); g2.addColorStop(0, 'rgba(0,0,0,0)'); g2.addColorStop(0.5, 'rgba(60,40,10,.08)'); g2.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g2; x.fillRect(0, MAP_H / 2 - 20, MAP_W, 40);
  return cv;
}
