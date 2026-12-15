// Sanity checks for pair3d/network.js. Run: node pair3d/tools/check-network.mjs
import { STATIONS, LINES, WALKS, MISSIONS, neighbors, routes, describeNetwork } from '../network.js';

// copied from main.js
const ISLAND = [
  [-10.1, -8.2], [-5, -8.6], [1, -8.4], [7, -8.8], [10.4, -8.2], [10.9, -4], [10.5, 1],
  [11.0, 5.5], [10.3, 9.4], [5, 9.9], [-1, 9.6], [-6, 10.0], [-10.2, 9.4], [-10.7, 5],
  [-10.2, 0], [-10.6, -4.5],
];
function inPoly(x, z, poly = ISLAND) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}
const AVES = [-9, -6, -3, 0, 3, 6, 9];
const STREETS = Array.from({ length: 13 }, (_, i) => -3 + (i - 3) * 1.3334);
const EPS = 0.01;
const onAve = x => AVES.some(a => Math.abs(a - x) < EPS);
const onSt = z => STREETS.some(s => Math.abs(s - z) < EPS);
// landmark footprints [x0,x1,z0,z1] from SPEC.md
const LANDMARKS = {
  'Grand Central': [4.9, 7.1, -4.15, -3.25], MetLife: [5, 7, -5.2, -4.4], Chrysler: [7.5, 8.5, -4.2, -3.3],
  'Times Sq tower': [-6.45, -5.55, -5.7, -5.0], 'Empire State': [-0.85, 0.85, 5.2, 6.15], 'Bryant Park': [-2.69, -0.31, -4.0, -3.2],
};

let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } };
const segs = l => l.path.slice(1).map((p, i) => [l.path[i], p]);
const onSeg = ([x, z], [[ax, az], [bx, bz]]) =>
  Math.abs((bx - ax) * (z - az) - (bz - az) * (x - ax)) < 1e-6 &&
  x >= Math.min(ax, bx) - EPS && x <= Math.max(ax, bx) + EPS && z >= Math.min(az, bz) - EPS && z <= Math.max(az, bz) + EPS;

// --- geometry ---
for (const l of LINES) {
  ok(l.stops.length - 1 === l.mins.length, `${l.id}: mins length`);
  for (const [x, z] of l.path) {
    ok(inPoly(x, z), `${l.id}: point ${x},${z} outside island`);
    ok(onAve(x) || onSt(z), `${l.id}: point ${x},${z} off grid`);
  }
  for (const [[ax, az], [bx, bz]] of segs(l)) {
    const vert = Math.abs(ax - bx) < EPS, horiz = Math.abs(az - bz) < EPS;
    ok(vert !== horiz, `${l.id}: segment ${ax},${az}→${bx},${bz} not axis-aligned (or zero length)`);
    if (vert) ok(onAve(ax), `${l.id}: vertical segment not on an avenue x=${ax}`);
    if (horiz) ok(onSt(az), `${l.id}: horizontal segment not on a street z=${az}`);
    for (let t = 0; t <= 1; t += 0.05) ok(inPoly(ax + (bx - ax) * t, az + (bz - az) * t), `${l.id}: segment leaves island`);
    // landmark interiors (edges allowed)
    for (const [name, [x0, x1, z0, z1]] of Object.entries(LANDMARKS)) {
      const sx0 = Math.min(ax, bx), sx1 = Math.max(ax, bx), sz0 = Math.min(az, bz), sz1 = Math.max(az, bz);
      ok(!(sx1 > x0 && sx0 < x1 && sz1 > z0 && sz0 < z1), `${l.id}: crosses ${name}`);
    }
    if (vert && Math.abs(ax + 6) < EPS) ok(Math.min(az, bz) >= -4.333 - EPS, `${l.id}: on x=-6 north of z=-4.333`);
    if (vert && Math.abs(ax) < EPS) ok(Math.max(az, bz) <= 4.4 || Math.min(az, bz) >= 6.6, `${l.id}: on x=0 near ESB`);
    if (vert && Math.abs(ax - 6) < EPS) ok(Math.min(az, bz) >= -3 - EPS, `${l.id}: on x=6 north of Grand Central`);
  }
  // stops on path, in order
  let last = -1;
  for (const s of l.stops) {
    const st = STATIONS[s];
    ok(st, `${l.id}: unknown stop ${s}`);
    if (!st) continue;
    ok(onAve(st.x) && onSt(st.z), `${s}: not at an intersection`);
    const k = l.path.findIndex(p => Math.abs(p[0] - st.x) < EPS && Math.abs(p[1] - st.z) < EPS);
    const onPath = segs(l).some(sg => onSeg([st.x, st.z], sg));
    ok(onPath, `${l.id}: stop ${s} not on path`);
    if (k >= 0) { ok(k > last, `${l.id}: stop ${s} out of order`); last = k; }
  }
}
// station line lists agree with ribbons; ribbons don't run through other lines' stations without stopping
for (const [id, s] of Object.entries(STATIONS)) {
  const served = LINES.filter(l => l.stops.includes(id));
  ok(served.length, `${id}: no line`);
  for (const l of served) ok(l.services.some(sv => s.lines.includes(sv)), `${id}: lines[] misses ${l.id}`);
  for (const l of LINES) if (!l.stops.includes(id)) ok(!segs(l).some(sg => onSeg([s.x, s.z], sg)), `${l.id} runs through ${id} without stopping`);
}
// no two ribbons share a street segment (crossing at a point is fine)
for (let i = 0; i < LINES.length; i++) for (let j = i + 1; j < LINES.length; j++) {
  for (const [[ax, az], [bx, bz]] of segs(LINES[i])) for (const [[cx, cz], [dx, dz]] of segs(LINES[j])) {
    if (Math.abs(ax - bx) < EPS && Math.abs(cx - dx) < EPS && Math.abs(ax - cx) < EPS) {
      const lo = Math.max(Math.min(az, bz), Math.min(cz, dz)), hi = Math.min(Math.max(az, bz), Math.max(cz, dz));
      ok(hi - lo < EPS, `${LINES[i].id} and ${LINES[j].id} share x=${ax} z ${lo.toFixed(2)}…${hi.toFixed(2)}`);
    }
    if (Math.abs(az - bz) < EPS && Math.abs(cz - dz) < EPS && Math.abs(az - cz) < EPS) {
      const lo = Math.max(Math.min(ax, bx), Math.min(cx, dx)), hi = Math.min(Math.max(ax, bx), Math.max(cx, dx));
      ok(hi - lo < EPS, `${LINES[i].id} and ${LINES[j].id} share z=${az} x ${lo.toFixed(2)}…${hi.toFixed(2)}`);
    }
  }
}
for (const w of WALKS) ok(STATIONS[w.a] && STATIONS[w.b], `walk ${w.a}-${w.b} unknown`);
ok(LINES.length >= 6 && LINES.length <= 7, `ribbons: ${LINES.length}`);
const nSt = Object.keys(STATIONS).length;
ok(nSt >= 10 && nSt <= 14, `stations: ${nSt}`);
ok(new Set(LINES.map(l => l.id)).size === LINES.length, 'duplicate line ids');
ok(neighbors('times').length > 0, 'neighbors(times) empty');

// --- routes ---
const M = MISSIONS.empire;
const fmt = r => `${String(r.minutes).padStart(2)} min  ` + r.legs.map(l => `${l.line} ${l.from}→${l.to}`).join(', ') + `  + walk ${r.walk}`;
const kind = r => r.legs.map(l => l.line).join('+') + '@' + r.end;
const all = routes(M.start, M.exits, []);
console.log(`Routes ${STATIONS[M.start].name} → ${M.goalName}: ${all.length}`);
all.forEach(r => console.log('  ' + fmt(r)));
const lineSets = new Set(all.map(r => r.legs.map(l => l.line).join('+')));
ok(lineSets.size >= 4, `only ${lineSets.size} different line combinations`);
ok(M.eventPool.length >= 5 && M.eventPool.length <= 7, 'eventPool size');
for (const e of M.eventPool) {
  ok(['closeStation', 'suspendLine', 'delay'].includes(e.kind), `event kind ${e.kind}`);
  ok(e.kind === 'closeStation' ? STATIONS[e.target] : LINES.some(l => l.id === e.target), `event target ${e.target}`);
  ok(e.title && e.title.length <= 40, `event title ${e.title}`);
  const rs = routes(M.start, M.exits, [e]);
  const n = e.kind === 'delay' ? rs.length : new Set(rs.map(kind)).size;
  console.log(`\nEvent: ${e.title} (${e.kind} ${e.target}) → ${rs.length} routes, best: ${rs[0] ? fmt(rs[0]) : 'none'}`);
  rs.slice(1, 4).forEach(r => console.log('       ' + fmt(r)));
  ok(n >= 2, `event ${e.title}: only ${n} routes left`);
  if (e.kind !== 'delay') ok(!rs.some(r => r.legs.some(l => l.line === e.target || l.from === e.target || l.to === e.target)), `event ${e.title}: route still uses ${e.target}`);
}
const d = describeNetwork();
console.log(`\ndescribeNetwork() ${d.length} chars:\n${d}`);
ok(d.length < 1500, `describeNetwork too long: ${d.length}`);

console.log(fails ? `\n${fails} check(s) FAILED` : '\nAll checks passed.');
process.exit(fails ? 1 : 0);
