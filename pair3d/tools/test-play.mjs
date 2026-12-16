// Plays the whole trip in a headless browser by clicking, the way a pair without a microphone would:
// signs and gates (Go here), stations on the paper map, the dock buttons, then Go to confirm.
//   node pair3d/tools/test-play.mjs            both runs: every right choice, then every wrong one
//   node pair3d/tools/test-play.mjs good|bad   one run
// Needs Playwright with Chromium and a built pair3d/dist/sim.html. Exit code 1 on a page error or a stuck run.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const page = new URL('../dist/sim.html', import.meta.url).href + '?record&auto&noao';

const RUNS = {
  good: { map: 'herald', entrance: 'nqrw', pay: 'tap', stairs: 'downtown', train: 'q', delay: 'r', exit: 'e34' },
  bad: { map: 'penn', entrance: 'e123', entranceBack: 'back', pay: 'tap', stairs: 'uptown', wrongPlatform: 'back', train: 'q', delay: 'q', exit: 'e32', lost: 'walk' },
};
// on the train: the right run stays on until 34 St; the wrong run gets off too early, then misses 34 St
const ride = (tag, id) => (tag === 'good' ? (id === 'getOff_s34' ? 'off' : 'stay') : id === 'getOff_s34' ? 'stay' : 'off');

async function play(browser, tag) {
  const p = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(String(e).slice(0, 300)));
  await p.goto(page); await p.waitForFunction('window.__ready');
  const adv = s => p.evaluate(a => window.__advance(1 / 10, Math.round(a * 10)), s);
  const want = RUNS[tag], seen = {}, order = [];
  let mapTried = false, t = 0, state;
  for (;;) {
    await adv(0.5); t += 0.5; state = await p.evaluate(() => window.__state());
    if (state.done) break;
    if (t > 900) { errs.push('timeout'); break; }
    const d = state.decision; if (!d) continue;
    if (!seen[d]) order.push(d);
    seen[d] = (seen[d] || 0) + 1;
    if (seen[d] > 80) { errs.push(`stuck at ${d}`); break; }
    if (seen[d] < 4) continue;                                    // let the cue settle
    const o = d === 'map' && mapTried ? 'herald' : d.startsWith('getOff_') ? ride(tag, d) : want[d];
    const how = await p.evaluate(o => {
      const G = window.__dbg.GD, D = G.d; if (!D) return null;
      if (document.getElementById('goB')) return { go: 1 };
      if (D.stations) { const k = Object.keys(D.stations).find(k => D.stations[k] === o), pt = window.__dbg.mapPts().find(q => q.k === k); return pt ? { xy: [pt.x, pt.y] } : null; }
      if (D.btn && D.btn.some(x => x.o === o)) return { btn: o };
      const pin = G.pins.find(q => q.opt === o && q.r); return pin ? { xy: [(pin.r[0] + pin.r[2]) / 2, (pin.r[1] + pin.r[3]) / 2], menu: 1 } : null;
    }, o);
    if (!how) continue;
    if (how.go) { await p.click('#goB'); if (d === 'map') mapTried = true; continue; }
    if (how.btn) { await p.click(`#stat button[data-o="${how.btn}"]`); continue; }
    await p.mouse.move(...how.xy); await adv(0.2); await p.mouse.down(); await p.mouse.up(); await adv(0.4);
    if (how.menu) await p.click('#tipGo');
  }
  await p.close();
  return { tag, t, min: state.min, wrong: state.wrong, done: state.done, order, errs };
}

const tags = process.argv[2] ? [process.argv[2]] : ['good', 'bad'];
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let fail = false;
for (const tag of tags) {
  const r = await play(browser, tag);
  const ok = r.done && !r.errs.length && (tag === 'good' ? r.wrong === 0 : r.wrong > 0);
  fail ||= !ok;
  console.log(`${ok ? 'ok ' : 'FAIL'} ${tag}: ${r.order.length} decisions, ${r.wrong} wrong, arrived ${Math.floor(r.min / 60) % 12}:${String(r.min % 60).padStart(2, '0')}, ${r.t}s${r.errs.length ? ' · ' + r.errs.join(' | ') : ''}`);
}
await browser.close();
process.exit(fail ? 1 : 0);
