// STT reconnect check: pair/stt.js in a page with a fake WebSocket. The socket is dropped mid-session
// (as AssemblyAI does at its time limit, close 3008), and must reopen with a new token, keep turns flowing
// with unique orders, and report "error" only when every retry fails. Run: node pair3d/tools/test-stt.cjs
const { chromium } = require('playwright'); const path = require('path');
const ROOT = path.resolve(__dirname, '../..');
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage(); const fails = []; let tokens = 0, tokenOk = true;
  p.on('pageerror', e => fails.push('pageerror ' + e));
  await p.route('https://stt.test/**', async r => {
    const u = new URL(r.request().url());
    if (u.pathname === '/api/stt-token') { tokens++; return tokenOk ? r.fulfill({ json: { token: 'tok' + tokens } }) : r.fulfill({ status: 502, json: { error: 'stt_502' } }); }
    if (u.pathname === '/pair/stt.js') return r.fulfill({ path: path.join(ROOT, 'pair/stt.js') });
    return r.fulfill({ contentType: 'text/html', body: '<html><body><script src="/pair/stt.js"></script></body></html>' });
  });
  await p.addInitScript(() => {
    window.__ws = [];
    window.WebSocket = class { constructor(url) { this.url = url; this.readyState = 0; window.__ws.push(this); setTimeout(() => { this.readyState = 1; this.onmessage && this.onmessage({ data: JSON.stringify({ type: 'Begin' }) }); }, 20); }
      send(d) { if (typeof d === 'string' && JSON.parse(d).type === 'Terminate') setTimeout(() => { this.onmessage({ data: '{"type":"Termination"}' }); this.drop(1000); }, 10); }
      close() { this.drop(1000); }
      drop(code, err) { if (this.readyState === 3) return; if (err) this.onmessage({ data: JSON.stringify({ type: 'Error', error: err }) }); this.readyState = 3; this.onclose && this.onclose({ code, reason: '' }); }
      turn(order, text, sp) { this.onmessage({ data: JSON.stringify({ type: 'Turn', turn_order: order, transcript: text, end_of_turn: true, turn_is_formatted: true, speaker_label: sp }) }); } };
  });
  await p.goto('https://stt.test/'); await p.waitForFunction('window.STT');
  await p.evaluate(async () => {
    window.__st = []; window.__turns = [];
    const ac = new AudioContext(), osc = ac.createOscillator(), dst = ac.createMediaStreamDestination(); osc.connect(dst); osc.start();
    window.__s = await STT.start({ code: 'team6', source: dst.stream, onStatus: (s, d) => __st.push(s + (d ? ':' + d : '')), onTurn: t => __turns.push(t) });
  });
  const wait = ms => p.waitForTimeout(ms), ev = f => p.evaluate(f);
  await wait(100);
  await ev(() => __ws[0].turn(0, 'How about the Q?', 'A'));
  await ev(() => __ws[0].drop(3008, 'Session Expired: Maximum session duration exceeded'));
  await wait(1200);
  const a = await ev(() => ({ n: __ws.length, st: __st.slice(), url: __ws[1] && __ws[1].url }));
  if (a.n !== 2) fails.push('no reconnect: sockets ' + a.n);
  if (!/token=tok2/.test(a.url || '')) fails.push('reconnect did not use a new token: ' + a.url);
  if (a.st.includes('error') || a.st.some(s => s.startsWith('error'))) fails.push('error reported on a recoverable drop: ' + a.st);
  if (!a.st.some(s => s.startsWith('reconnecting:close_3008'))) fails.push('no reconnecting status: ' + a.st);
  await ev(() => __ws[1].turn(0, 'Okay, the Q.', 'A'));
  const t = await ev(() => __turns.map(t => [t.order, t.session]));
  if (t.length !== 2 || t[0][0] === t[1][0] || t[1][1] !== 1) fails.push('turn orders not unique across sessions: ' + JSON.stringify(t));
  // a noisy room: one turn never ends but holds both players; it must come out as pieces per speaker
  await ev(() => { __turns.length = 0; const w = (text, start, speaker, fin) => ({ text, start, end: start + 300, speaker, word_is_final: fin });
    const A = [w('where', 1000, 'A', true), w('is', 1300, 'A', true), w('Emma?', 1600, 'A', true)];
    const B1 = [w('Fifth', 2300, 'B', true), w('Avenue', 2600, 'B', false)];
    const B2 = [w('Fifth', 2300, 'B', true), w('Avenue', 2600, 'B', true), w('and', 2900, '', false)];
    const B3 = [w('Fifth', 2300, 'B', true), w('Avenue', 2600, 'B', true), w('and', 2900, 'B', true), w('34th', 3200, 'B', true), w('Street.', 3500, 'B', true)];
    const msg = (words, eot) => __ws[1].onmessage({ data: JSON.stringify({ type: 'Turn', turn_order: 5, transcript: words.map(x => x.text).join(' '), end_of_turn: eot, turn_is_formatted: eot, speaker_label: 'A', words }) });
    msg([...A, ...B1], false); msg([...A, ...B2], false); msg([...A, ...B3], true); });
  const sp = await ev(() => __turns.map(t => [t.final, t.speaker, t.text, t.order]));
  const fin = sp.filter(x => x[0]);
  if (fin.length !== 2 || fin[0][1] !== 'A' || fin[0][2] !== 'where is Emma?' || fin[1][1] !== 'B' || fin[1][2] !== 'Fifth Avenue and 34th Street.' || fin[0][3] === fin[1][3])
    fails.push('noisy turn not split by speaker: ' + JSON.stringify(sp));
  if (!sp.some(x => !x[0] && x[1] === 'B' && /^Fifth/.test(x[2]))) fails.push('no live caption for the open piece: ' + JSON.stringify(sp));
  // every retry fails: token endpoint down
  tokenOk = false; await ev(() => __ws[1].drop(1006));
  await wait(6000);
  const c = await ev(() => __st.slice());
  if (!c[c.length - 1].startsWith('error')) fails.push('no error after failed retries: ' + c);
  if (c.filter(s => s.startsWith('error')).length !== 1) fails.push('error reported more than once: ' + c);
  // a clean stop does not reconnect
  tokenOk = true; tokens = 0;
  await ev(async () => { __st.length = 0; const ac = new AudioContext(), o = ac.createOscillator(), d = ac.createMediaStreamDestination(); o.connect(d); o.start();
    window.__s2 = await STT.start({ code: 'team6', source: d.stream, onStatus: s => __st.push(s), onTurn: () => {} }); });
  await wait(100); const before = await ev(() => __ws.length); await ev(() => __s2.stop()); await wait(1500);
  const d = await ev(() => ({ n: __ws.length, st: __st.slice() }));
  if (d.n !== before || d.st.some(s => /reconnecting|error/.test(s))) fails.push('stop() reconnected or errored: ' + JSON.stringify(d));
  console.log(fails.length ? 'FAIL\n' + fails.join('\n') : 'stt reconnect: all checks passed');
  await b.close(); process.exit(fails.length ? 1 : 0);
})();
