// Mic-mode playthrough: STT stubbed in the page (voice check, then every decision by speech + Go), /api/* answered by the REAL handlers with no LLM key (fallbacks). Run from anywhere: node pair3d/tools/test-mic.cjs
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = require('path').resolve(__dirname, '../..'); process.env.CLASS_CODE = 'team6'; delete process.env.OPENCODE_API_KEY;
const H = { scene: require(ROOT + '/api/scene.js'), report: require(ROOT + '/api/report.js') };
const calls = [];
async function api(name, req) {
  return new Promise(res => { const out = { s: 200, h: {}, setHeader(k, v) { this.h[k] = v; }, status(s) { this.s = s; return this; }, json(j) { res({ s: this.s, j }); } };
    H[name]({ method: req.method(), body: req.postData(), query: {} }, out); });
}
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1600, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(String(e).slice(0, 200)));
  await p.route('https://game.test/**', async r => {
    const u = new URL(r.request().url());
    if (u.pathname === '/api/stt-token') { calls.push('token ' + u.searchParams.get('code')); return r.fulfill({ json: { token: 't' } }); }
    if (u.pathname.startsWith('/api/')) { const n = u.pathname.slice(5); const x = await api(n, r.request()); calls.push(n + ' ' + x.s + (x.j.fallback ? ' fallback' : '')); if (n === 'report') fs.writeFileSync('/tmp/report_req.json', r.request().postData()); return r.fulfill({ status: x.s, json: x.j }); }
    return r.fulfill({ path: path.join(ROOT, u.pathname) });
  });
  await p.goto('https://game.test/pair3d/dist/sim.html?record&noao'); await p.waitForFunction('window.__ready');
  await p.evaluate(() => { window.STT.mic = async () => new MediaStream(); window.STT.start = async o => { window.__o = o; o.onStatus('live'); return { stop: async () => {}, level: () => 0.3 }; }; });
  let ord = 0, sess = 0; const turn = (sp, text) => p.evaluate(([sp, text, ord, sess]) => window.__o.onTurn({ order: ord, text, final: true, speaker: sp, session: sess }), [sp, text, ++ord, sess]);
  const note = () => p.$eval('#vStat', e => e.textContent);
  const adv = s => p.evaluate(a => window.__advance(1 / 10, Math.round(a * 10)), s);
  const stepNow = () => p.$eval('#setup', e => e.dataset.step);
  // the setup pages: How to play (skipped) → players → talking → microphone → Mina's voice → Joon's voice → level
  await adv(2); await p.evaluate(() => document.getElementById('tstart').click()); await adv(1); await p.click('#howSkip');
  await p.fill('#inA', 'Mina'); await p.fill('#inB', 'Joon'); await p.click('#snext');
  await p.click('#mMic'); await p.click('#snext'); console.log('no code ->', await stepNow(), '·', await p.$eval('#snote', e => e.textContent));
  await p.fill('#inCode', 'team6'); await p.click('#snext'); console.log('step', await stepNow());
  await p.click('#snext'); await p.waitForTimeout(300); console.log('step', await stepNow());
  console.log('1', await note());
  await turn('PENDING', 'Hi.'); console.log('2', await note());
  await turn('A', 'Hi, I am Mina. Nice to meet you.'); console.log('3', await note()); await adv(1.5); console.log('step', await stepNow());
  await turn('A', 'Hi, I am Joon.'); console.log('4', await note());
  await turn('B', 'Hi, I am Joon. Nice to meet you.'); await p.waitForTimeout(100); await adv(1.5); console.log('step', await stepNow());
  await p.click('#sgo'); await p.waitForTimeout(300);
  console.log('input mode', await p.evaluate(() => document.body.dataset.input));
  // every decision: both players talk through the (stub) microphone, then the pair picks the option the game judges best
  // (the same way test-trip-play.mjs picks: map point, button, or pin + Go). At the third decision the socket drops and comes back.
  let t = 0, st, prev = null, polls = 0, n = 0;
  for (;;) {
    await adv(0.5); t += 0.5; st = await p.evaluate(() => window.__state()); if (st.done || t > 2400) break;
    const d = st.decision; if (d !== prev) { polls = 0; prev = d; } if (!d) continue;
    if (++polls > 120) { errs.push('stuck ' + d); break; }
    if (polls < 4) continue;
    if (polls === 4) {
      if (++n === 3) {   // the socket drops mid-game and comes back as a new session (new labels, new turn orders)
        await p.evaluate(() => window.__o.onStatus('reconnecting', 'close_3008'));
        const m = await p.evaluate(() => [document.getElementById('micT').textContent, document.body.dataset.input]);
        if (m[0] !== 'Reconnecting…' || m[1] !== 'mic') errs.push('reconnecting ui ' + m);
        await p.evaluate(() => window.__o.onStatus('live')); sess = 1;
      }
      await turn('A', 'Look at the sign. I think we should go this way.'); await p.waitForTimeout(100); await turn('B', 'Okay, I agree. Let us go.'); await p.waitForTimeout(200);
    }
    const o = st.best || (st.opts || [])[0];
    const how = await p.evaluate(o => {
      const G = window.__dbg.GD, D = G.d; if (!D) return null;
      if (document.getElementById('goB')) return { go: 1 };
      if (D.stations) { const k = Object.keys(D.stations).find(k => D.stations[k] === o), pt = window.__dbg.mapPts().find(q => q.k === k); return pt ? { xy: [pt.x, pt.y] } : null; }
      if (D.btn && D.btn.some(x => x.o === o)) return { btn: o };
      const pin = G.pins.find(q => q.opt === o && q.r); return pin ? { xy: [(pin.r[0] + pin.r[2]) / 2, (pin.r[1] + pin.r[3]) / 2], menu: 1 } : null;
    }, o);
    if (!how) continue;
    if (how.go) { await p.click('#goB'); polls = 1; continue; }
    if (how.btn) { await p.click(`#stat button[data-o="${how.btn}"]`); continue; }
    await p.mouse.move(...how.xy); await adv(0.2); await p.mouse.down(); await p.mouse.up(); await adv(0.4);
    if (how.menu && await p.$('#tipGo')) await p.click('#tipGo');
  }
  console.log('state', JSON.stringify(st), 't', t);
  const tw = await p.evaluate(() => window.__state().turns); console.log('turns', tw);
  await p.evaluate(() => document.getElementById('full').click()); await p.waitForTimeout(1500);
  console.log('report head', (await p.$eval('#repin', e => e.textContent)).slice(0, 300).replace(/\n+/g, ' | '));
  const rq = JSON.parse(fs.readFileSync('/tmp/report_req.json')); console.log('report req: code', rq.code, 'turns', rq.turns.length, 'steps', rq.steps.map(s => s.n + s.who).join(','), 'events', JSON.stringify(rq.events));
  const c = {}; for (const x of calls) c[x] = (c[x] || 0) + 1; console.log('api calls', JSON.stringify(c));
  await p.evaluate(() => window.__o.onStatus('error', 'close_1006'));
  const lost = await p.evaluate(() => [document.body.dataset.input, document.body.dataset.miclost, document.getElementById('micT').textContent]);
  if (lost[0] !== 'keys' || lost[1] !== '1') errs.push('mic lost ui ' + lost); else console.log('mic lost ui', lost.join(' · '));
  console.log('errors', errs);
  await b.close();
})();
