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

// what each run picks at each decision, by level. A list is tried in order, one item per time the decision comes up.
// ev=all: every surprise of the level happens (Q delay, train held, no shuttle, exit closed, Emma moves).
const GOOD = {
  map: 'herald', entrance: 'nqrw', pay: 'tap', stairs: 'downtown', train: 'q', delay: 'r', exit: 'e34', exitC: 'e35', exitCM: 'e32', hold: 'switch', between: 'wait',
  hall_ts1: 'nqrw', hall_tsS: 'nqrw', hall_gc: 'seven', train_times: 'ex', train_s50: 'lc', train_s59: 'ex', train_s51: 'lc', delay_times: 'r',
};
const BAD = {
  1: { train_times: ['back', 'lc'] },
  2: { getOff: 'early-wait' },
  3: { train_s50: ['ex', 'lc'], hall_ts1: ['ace', 'nqrw'] },
  4: { train_s59: 'lc', getOff: 'early-walk' },
  5: { train_s51: ['back', 'ex', 'lc'], hall_gc: ['flushing', 'shuttle', 'seven'], hall_tsS: ['exit', 'nqrw'], exitCM: ['e34', 'e35'], delay_times: 'q', hold: 'stay' },
};
// alt: the other right ways the map shows (7 to 5 Av, then the B D F M; or up to the street there and walk)
const ALT = {
  3: { hall_ts1: 'seven', hall_bp: ['up', 'down'] },
  4: { hall_gc: 'seven', getOff_s5av: 'off', hall_bp: 'down' },
  5: { hall_gc: ['shuttle', 'seven'], getOff_s5av: 'off', hall_bp: 'exit' },
};
const BAD_ALL = { map: ['penn', 'herald'], entrance: ['e123'], pay: 'tap', stairs: ['uptown', 'downtown'], wrongPlatform: 'back', train: ['back', 'q'], delay: 'q', exit: 'e32', exitC: ['e34', 'e35'], lost: 'walk', lostM: 'walk', between: 'wait' };
function choice(level, tag, id, n, rideLast) {
  const base = id.replace(/_(s57|s50|s59|s51|times|ts1|gc|tsS)$/, m => (id.startsWith('entrance') || id.startsWith('stairs') || id.startsWith('wrongPlatform') || id.startsWith('entranceBack') ? '' : m));
  if (tag === 'alt' && ALT[level] && ALT[level][id] !== undefined) { const v = ALT[level][id]; return Array.isArray(v) ? v[Math.min(n, v.length - 1)] : v; }
  if (tag === 'alt') tag = 'good';
  if (id.startsWith('getOff_')) {
    const style = tag === 'bad' ? BAD[level].getOff || 'miss' : 'good';
    if (style === 'good') return rideLast ? 'off' : 'stay';
    if (style === 'miss') return 'stay';
    return rideLast ? 'off' : n === 0 && !choice.early ? ((choice.early = 1), 'off') : 'stay';
  }
  if (id.startsWith('between')) return tag === 'bad' && (BAD[level].getOff || '').endsWith('walk') ? 'walk' : 'wait';
  if (id.startsWith('entranceBack')) return 'back';
  if (id.startsWith('wrongPlatform')) return 'back';
  const key = id.startsWith('entrance_') ? 'entrance' : id.startsWith('stairs_') ? 'stairs' : id.startsWith('map') ? 'map' : id;
  let v = tag === 'good' ? GOOD[key] ?? GOOD[base] : (BAD[level][key] ?? BAD_ALL[key] ?? GOOD[key]);
  if (tag === 'bad' && key === 'entrance' && level !== 2) v = ['other'];
  if (tag === 'good' && key === 'entrance' && level !== 2) v = 'main';
  if (Array.isArray(v)) return v[Math.min(n, v.length - 1)] === 'e123' && level !== 2 ? 'other' : v[Math.min(n, v.length - 1)];
  return v;
}

const SNAP = (process.env.SNAP || '').split(',').filter(Boolean).map(Number);
async function play(browser, level, tag) {
  const p = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(String(e).slice(0, 300)));
  await p.goto(page + `&level=${level}&ev=all`); await p.waitForFunction('window.__ready');
  const adv = s => p.evaluate(a => window.__advance(1 / 10, Math.round(a * 10)), s);
  const order = [], picks = {}; choice.early = 0;
  let t = 0, state, prev = null, polls = 0, rideLast = false;
  for (;;) {
    await adv(0.5); t += 0.5; state = await p.evaluate(() => window.__state());
    if (SNAP.some(x => Math.abs(x - t) < 0.26)) await p.screenshot({ path: `/tmp/snap_L${level}_${tag}_${t}.jpg`, type: 'jpeg', quality: 70 });   // SNAP=173,174 (seconds): stills for a closer look
    if (state.done) break;
    if (t > 2400) { errs.push('timeout'); break; }
    const d = state.decision; if (d !== prev) { polls = 0; prev = d; } if (!d) continue;
    if (++polls > 120) { errs.push(`stuck at ${d}`); break; }
    if (polls < 4) continue;                                       // let the cue settle
    if (polls === 4) { order.push(d); rideLast = state.rideLast; }
    const n = (picks[d] || 0), o = choice(level, tag, d, n, state.rideLast);
    const how = await p.evaluate(o => {
      const G = window.__dbg.GD, D = G.d; if (!D) return null;
      if (document.getElementById('goB')) return { go: 1 };
      if (D.stations) { const k = Object.keys(D.stations).find(k => D.stations[k] === o), pt = window.__dbg.mapPts().find(q => q.k === k); return pt ? { xy: [pt.x, pt.y] } : null; }
      if (D.btn && D.btn.some(x => x.o === o)) return { btn: o };
      const pin = G.pins.find(q => q.opt === o && q.r); return pin ? { xy: [(pin.r[0] + pin.r[2]) / 2, (pin.r[1] + pin.r[3]) / 2], menu: 1 } : null;
    }, o);
    if (!how) { if (polls === 60) errs.push(`no way to pick ${o} at ${d}`); continue; }
    if (how.go) { await p.click('#goB'); picks[d] = n + 1; polls = 1; continue; }
    if (how.btn) { await p.click(`#stat button[data-o="${how.btn}"]`); continue; }
    await p.mouse.move(...how.xy); await adv(0.2); await p.mouse.down(); await p.mouse.up(); await adv(0.4);
    if (how.menu) { if (await p.$('#tipGo')) await p.click('#tipGo'); else errs.push(`no Go here for ${o} at ${d}`); }
  }
  const hitList = await p.evaluate(() => window.__camHits || []), hits = hitList.length + (hitList.length ? ' ' + JSON.stringify(hitList.slice(0, 4)) : '');
  await p.close();
  return { tag, level, t, min: state.min, wrong: state.wrong, done: state.done, order, errs, hits };
}

// node test-play.mjs [good|bad] [level,level…]
const tags = process.argv[2] && process.argv[2] !== 'all' ? [process.argv[2]] : ['good', 'bad'];
const levels = (process.argv[3] || '1,2,3,4,5').split(',').map(Number);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let fail = false;
for (const level of levels) for (const tag of tags) {
  const r = await play(browser, level, tag);
  const ok = r.done && !r.errs.length && (tag === 'good' ? r.wrong === 0 : tag === 'alt' ? true : r.wrong > 0);
  fail ||= !ok;
  console.log(`${ok ? 'ok ' : 'FAIL'} L${level} ${tag}: ${r.order.length} decisions, ${r.wrong} wrong, arrived ${Math.floor(r.min / 60) % 12}:${String(Math.round(r.min) % 60).padStart(2, '0')}, ${r.t}s, ${r.hits} camera hits${r.errs.length ? ' · ' + r.errs.join(' | ') : ''}\n    ${r.order.join(' > ')}`);
}
await browser.close();
process.exit(fail ? 1 : 0);
