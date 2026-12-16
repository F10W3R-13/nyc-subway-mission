// Checks that every sentence the game can say is made of pieces, and writes pieces.json (the pieces to record).
//   node test_join.mjs
import { writeFileSync } from 'fs';
import { allSentences } from './enumerate.mjs';
import { paParts } from '../../sim/pa-join.js';

const all = allSentences(), bad = [], pieces = new Set();
for (const t of all) {
  const p = paParts(t);
  // the pieces must give back the sentence word for word (punctuation aside)
  const flat = s => s.replace(/[.,]/g, '').replace(/\s+/g, ' ').trim();
  if (!p || flat(p.join(' ')) !== flat(t)) { bad.push(t); continue; }
  p.forEach(x => pieces.add(x));
}
const sorted = [...pieces].sort();
writeFileSync(new URL('./pieces.json', import.meta.url), JSON.stringify(sorted, null, 1) + '\n');
console.log(`sentences ${all.length}, made of pieces ${all.length - bad.length} (${((all.length - bad.length) / all.length * 100).toFixed(1)}%), pieces ${sorted.length}`);
if (bad.length) { console.log('cannot make:'); bad.forEach(t => console.log('  ' + t)); process.exit(1); }
