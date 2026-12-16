// Plays drawn trips to the end in a headless browser, clicking like a pair without a microphone.
//   node pair3d/tools/test-trip-play.mjs good|bad <level or trip code>[,...] [count]
// good: always the choice the game itself judges best (it must end with no wrong turn).
// bad: a wrong option at every second decision (up to four), then the best one (it must still reach Emma).
// SNAP=/some/dir saves a still at every decision.
// Needs Playwright with Chromium and a built pair3d/dist/sim.html. Exit code 1 on a page error or a stuck run.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const page = (process.env.PAGE ? 'file://' + process.env.PAGE : new URL('../dist/sim.html', import.meta.url).href) + '?record&auto&noao';

async function play(browser, level, code, tag) {
  const p = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(String(e).slice(0, 300)));
  p.on('console', m => { if (m.type() === 'error' && /Uncaught/.test(m.text())) errs.push(m.text().slice(0, 300)); });   // a rejected promise is not a pageerror
  await p.goto(page + `&level=${level}` + (code ? `&trip=${code}` : '')); await p.waitForFunction('window.__ready');
  const adv = s => p.evaluate(a => window.__advance(1 / 10, Math.round(a * 10)), s);
  const order = [], seen = {};
  let t = 0, state, prev = null, polls = 0;
  for (;;) {
    await adv(0.5); t += 0.5; state = await p.evaluate(() => window.__state());
    if (state.done) break;
    if (t > 2400) { errs.push('timeout'); break; }
    const d = state.decision; if (d !== prev) { polls = 0; prev = d; } if (!d) continue;
    if (++polls > 120) { errs.push(`stuck at ${d}`); break; }
    if (polls < 4) continue;
    if (polls === 4) { order.push(d); if (process.env.V) console.log(`  ${t}s ${state.trip} ${d} -> ${state.best}`); if (process.env.SNAP) await p.screenshot({ path: `${process.env.SNAP}/${state.trip}_${tag}_${String(order.length).padStart(2, '0')}_${d.replace(/[|]/g, '-')}.jpg`, type: 'jpeg', quality: 70 }); }
    let o = state.best || (state.opts || [])[0];
    if (tag === 'bad' && !seen[d] && order.length % 2 === 0 && order.length <= 8 && !/^(pay|lost|hold)/.test(d)) { const w = (state.opts || []).filter(x => x !== state.best && x !== 'back'); if (w.length) o = w[0]; }
    for (const [pre, opt] of (process.env.FORCE || '').split(',').filter(Boolean).map(x => x.split('='))) if (d.startsWith(pre) && (state.opts || []).includes(opt) && !seen['F' + d]) { o = opt; break; }   // FORCE=getOff_Q_down_herald=stay,between=walk
    const how = await p.evaluate(o => {
      const G = window.__dbg.GD, D = G.d; if (!D) return null;
      if (document.getElementById('goB')) return { go: 1 };
      if (D.stations) { const k = Object.keys(D.stations).find(k => D.stations[k] === o), pt = window.__dbg.mapPts().find(q => q.k === k); return pt ? { xy: [pt.x, pt.y] } : null; }
      if (D.btn && D.btn.some(x => x.o === o)) return { btn: o };
      const pin = G.pins.find(q => q.opt === o && q.r); return pin ? { xy: [(pin.r[0] + pin.r[2]) / 2, (pin.r[1] + pin.r[3]) / 2], menu: 1 } : null;
    }, o);
    if (!how) { if (polls === 60) errs.push(`no way to pick ${o} at ${d}`); continue; }
    if (how.go) { await p.click('#goB'); seen[d] = 1; seen['F' + d] = 1; polls = 1; continue; }
    if (how.btn) { await p.click(`#stat button[data-o="${how.btn}"]`); continue; }
    await p.mouse.move(...how.xy); await adv(0.2); await p.mouse.down(); await p.mouse.up(); await adv(0.4);
    if (how.menu) { if (await p.$('#tipGo')) await p.click('#tipGo'); else errs.push(`no Go here for ${o} at ${d}`); }
  }
  await p.close();
  return { tag, level, trip: state.trip, t, min: state.min, wrong: state.wrong, done: state.done, order, legs: state.legs, errs };
}

const tag = process.argv[2] || 'good';
const list = (process.argv[3] || '1,2,3,4,5').split(','), count = +(process.argv[4] || 1);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let fail = false;
for (const x of list) for (let i = 0; i < count; i++) {
  const code = x.includes('-') ? x : null, level = code ? +code[0] : +x;
  const r = await play(browser, level, code, tag);
  const ok = r.done && !r.errs.length && (tag === 'good' ? r.wrong === 0 : true);
  fail ||= !ok;
  console.log(`${ok ? 'ok ' : 'FAIL'} ${r.trip} ${tag}: ${r.order.length} decisions, ${r.wrong} wrong, arrived ${Math.floor(r.min / 60) % 12}:${String(Math.round(r.min) % 60).padStart(2, '0')}, ${r.t}s${r.errs.length ? ' · ' + r.errs.join(' · ') : ''}`);
  if (!ok || process.env.V) console.log('   ' + r.order.join(' > ') + '\n   ' + r.legs.join('\n   '));
}
await browser.close();
process.exit(fail ? 1 : 0);
