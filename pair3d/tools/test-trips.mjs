// Draws 200 trips per level and prints how varied they are: node pair3d/tools/test-trips.mjs
import { drawTrip } from '../sim/trip.js';
const t0=Date.now();
for (let L = 1; L <= 5; L++) {
  const seen = new Map(); let fail = 0;
  for (let s = 1000; s < 1200; s++) { const t = drawTrip(L, s); if (!t) { fail++; continue; } const k = t.start + '>' + t.meet; seen.set(k, (seen.get(k) || 0) + 1); if (s < 1004) console.log(L, t.code, t.start, '->', t.meet, '@', t.end, t.best.toFixed(1), 'ch', t.changes, 'st', t.stops, t.legs.map(l => l.route + l.dir[0] + ':' + l.at + '>' + l.off).join(' '), 'traps', t.traps.map(x => x.kind).join(','), 'ev', t.events.map(e => e.kind + (e.at ? '@' + e.at : '')).join(',')); }
  console.log(`L${L}: distinct start>meet ${seen.size}, fail ${fail}, starts ${new Set([...seen.keys()].map(k=>k.split('>')[0])).size}, meets ${new Set([...seen.keys()].map(k=>k.split('>')[1])).size}`);
}
console.log('ms', Date.now()-t0);
