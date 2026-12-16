// Mic-mode playthrough: STT stubbed in the page (voice check, then every decision by speech + Go), /api/* answered by the REAL handlers with no LLM key (fallbacks). Run from anywhere: node pair3d/tools/test-mic.cjs
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = require('path').resolve(__dirname, '../..'); process.env.CLASS_CODE = 'team6'; delete process.env.OPENCODE_API_KEY;
const H = { scene: require(ROOT + '/api/scene.js'), report: require(ROOT + '/api/report.js') };
const calls = [];
async function api(name, req) {
  return new Promise(res => { const out = { s: 200, h: {}, setHeader(k, v) { this.h[k] = v; }, status(s) { this.s = s; return this; }, json(j) { res({ s: this.s, j }); } };
    H[name]({ method: req.method(), body: req.postData(), query: {} }, out); });
}
const SAY = { map: ['How about Herald Square? It is near 34th Street.', 'Sounds good, Herald Square.'], entrance: ['Look, N Q R W. The yellow one.', 'Okay, yellow N Q R W.'], pay: ['Let us tap the card.', 'Yes, tap.'], stairs: ['Downtown, because we go south.', 'Right, downtown.'], train: ['How about the Q, the express?', 'Okay, the Q express.'], delay: ['The Q is late. Take the R, the local.', 'Good idea, R local.'], exit: ['Exit 34 Street and Broadway.', 'Yes, 34 and Broadway.'] };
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
  const note = () => p.$eval('#snote', e => e.textContent);
  const adv = s => p.evaluate(a => window.__advance(1 / 10, Math.round(a * 10)), s);
  await adv(2); await p.evaluate(() => document.getElementById('tstart').click()); await adv(1); await p.click('#mMic'); await p.fill('#inCode', 'team6'); await p.fill('#inA', 'Mina'); await p.fill('#inB', 'Joon');
  await p.click('#sgo'); await p.waitForTimeout(300);
  console.log('1', await note());
  await turn('PENDING', 'Hi.'); console.log('2', await note());
  await turn('A', 'Hi, I am Mina. Nice to meet you.'); console.log('3', await note());
  await turn('A', 'Hi, I am Joon.'); console.log('4', await note());
  await turn('B', 'Hi, I am Joon. Nice to meet you.'); await p.waitForTimeout(300);
  console.log('input mode', await p.evaluate(() => document.body.dataset.input));
  const seen = {}; let t = 0, st;
  for (;;) {
    await adv(0.5); t += 0.5; st = await p.evaluate(() => window.__state()); if (st.done || t > 900) break;
    const d = st.decision; if (!d) continue; seen[d] = (seen[d] || 0) + 1; if (seen[d] === 80) { errs.push('stuck ' + d); break; }
    if (d === 'pay' && seen[d] === 2) {   // the socket drops mid-game and comes back as a new session (new labels, new turn orders)
      await p.evaluate(() => window.__o.onStatus('reconnecting', 'close_3008'));
      const m = await p.evaluate(() => [document.getElementById('micT').textContent, document.body.dataset.input]);
      if (m[0] !== 'Reconnecting…' || m[1] !== 'mic') errs.push('reconnecting ui ' + m);
      await p.evaluate(() => window.__o.onStatus('live')); sess = 1;
    }
    if (seen[d] === 4 || seen[d] === 40) {   // again later: lines said while an announcement plays are not heard
      const lines = d.startsWith('getOff_') ? (d === 'getOff_s34' ? ['This is Herald Square. Get off now!', 'Yes, get off.'] : ['Stay on, not yet.', 'Okay, stay.']) : SAY[d];
      if (lines) { await turn('A', lines[0]); await p.waitForTimeout(150); await turn('B', lines[1]); await p.waitForTimeout(300); }
    }
    if (seen[d] >= 5 && await p.$('#goB')) { const s = await p.$eval('#stat', e => e.textContent); if (0) console.log(d, '·', s.replace(/\s+/g, ' ').slice(0, 90)); await p.click('#goB'); }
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
