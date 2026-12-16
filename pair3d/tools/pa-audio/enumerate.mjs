// Every sentence the train announcer can say (pa-say.js over the facts in net.js), for any trip.
//   node enumerate.mjs          counts
//   node enumerate.mjs --list   every sentence, one per line
import { STATIONS, LINES, stopsOf } from '../../sim/net.js';
import { intro, next, arrive, delayed, HOLD, CLOSING } from '../../sim/pa-say.js';

export function sentences() {
  const out = { intro: new Set(), next: new Set(), arrive: new Set(), delayed: new Set(), other: new Set([HOLD, CLOSING]) };
  for (const L of Object.values(LINES)) for (const r of L.routes) for (const dir of ['down', 'up']) {
    const s = stopsOf(L.key, r, dir);
    s.forEach((k, i) => {
      // you only board on the map; the next stop may be beyond it
      if (!STATIONS[k].off && i + 1 < s.length) out.intro.add(intro(r, L.key, dir, s[i + 1]));
      out.next.add(next(k));
      out.arrive.add(arrive(k, r, false));
      // last = the end of the run, or a train cut short anywhere: allow it at every stop
      out.arrive.add(arrive(k, r, true));
    });
    out.delayed.add(delayed(dir, r));
  }
  for (const k of Object.keys(STATIONS)) out.next.add(next(k));
  return out;
}
export const allSentences = () => [...new Set(Object.values(sentences()).flatMap(s => [...s]))];

if (import.meta.url === `file://${process.argv[1]}`) {
  const s = sentences();
  if (process.argv.includes('--list')) console.log(allSentences().join('\n'));
  else {
    for (const [k, v] of Object.entries(s)) console.log(k.padEnd(8), v.size);
    console.log('total   ', allSentences().length);
  }
}
