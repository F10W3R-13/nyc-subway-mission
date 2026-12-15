// node pair3d/tools/test-scene.mjs — the local director rules and the /api/scene validation (LLM mocked).
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { ruleScene } from '../sim/director.js';
import { D } from '../sim/mission.js';
const require = createRequire(import.meta.url);
const T = s => s.map(([who, text]) => ({ who, text }));
let n = 0; const ok = (name, fn) => { fn(); n++; console.log('ok  ' + name); };

ok('one player alone never decides', () => { const r = ruleScene(D.stairs, T([['A', 'I think it is downtown.'], ['A', 'Downtown, let\'s go.']])); assert.equal(r.choice, 'downtown'); assert.equal(r.agreed, false); });
ok('proposal + partner agrees', () => { const r = ruleScene(D.stairs, T([['B', 'Which way is 34th Street?'], ['A', 'The numbers go down, so downtown.'], ['B', 'Okay, let\'s go.']])); assert.deepEqual([r.choice, r.agreed, r.proposer], ['downtown', true, 'A']); });
ok('asking about an option is not proposing it', () => { const r = ruleScene(D.train, T([['B', 'Does the Q stop at 34th Street?'], ['A', 'Yes.']])); assert.equal(r.choice, null); assert.equal(ruleScene(D.train, T([['B', 'How about the Q?'], ['A', 'Yes.']])).agreed, true); });
ok('a question is not agreement', () => { const r = ruleScene(D.stairs, T([['A', 'Let\'s go uptown.'], ['B', 'Uptown?']])); assert.equal(r.agreed, false); });
ok('wrong choices are accepted', () => { const r = ruleScene(D.stairs, T([['A', 'Maybe uptown?'], ['B', 'Okay, let\'s try uptown.']])); assert.deepEqual([r.choice, r.agreed], ['uptown', true]); });
ok('changing their mind', () => { const r = ruleScene(D.stairs, T([['A', 'Uptown.'], ['B', 'No, I think downtown.'], ['A', 'You\'re right.']])); assert.deepEqual([r.choice, r.agreed, r.proposer], ['downtown', true, 'B']); });
ok('negated mention is not a proposal', () => { const r = ruleScene(D.stairs, T([['A', 'It is not uptown.'], ['B', 'Okay.']])); assert.equal(r.choice, null); });
ok('naming two options is a question', () => { const r = ruleScene(D.stairs, T([['A', 'Is it uptown or downtown?'], ['B', 'Yes.']])); assert.equal(r.choice, null); });
ok('map: "34th street station" is too vague, Herald wins when said', () => {
  assert.equal(ruleScene(D.map, T([['A', 'Let\'s go to the 34th Street station.'], ['B', 'Okay.']])).choice, 'any34');
  assert.equal(ruleScene(D.map, T([['A', 'Herald Square is the 34th Street station near 5th Avenue.'], ['B', 'Sounds good.']])).choice, 'herald');
});
ok('light beat: both spoke and one names it', () => { const r = ruleScene(D.pay, T([['A', 'Do we need a ticket?'], ['B', 'No, I will tap my phone.']])); assert.deepEqual([r.choice, r.agreed], ['tap', true]); });
ok('train: Q then R', () => { assert.equal(ruleScene(D.train, T([['B', 'Let\'s take the Q.'], ['A', 'Sounds good.']])).choice, 'q'); assert.equal(ruleScene(D.delay, T([['A', 'Why don\'t we take the R instead?'], ['B', 'Good idea.']])).choice, 'r'); });
ok('every demo script reaches a decision', () => { for (const d of Object.values(D)) for (const [k, lines] of Object.entries(d.demo || {})) { const r = ruleScene(d, T(lines)); assert.ok(r.agreed, `${d.id}/${k}`); } });

// ---- /api/scene with a mocked LLM ----
process.env.CLASS_CODE = 'team6'; process.env.OPENCODE_API_KEY = 'x';
const api = require('../../api/scene.js');
const call = async (body, llm) => {
  api._fetch = async () => (llm === 'fail' ? { ok: false, status: 500 } : { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: JSON.stringify(llm) } }] }) });
  let out, code; const res = { setHeader() {}, status(c) { code = c; return this; }, json(j) { out = j; } };
  await api({ method: 'POST', body }, res); return { code, out };
};
const scene = { id: 'stairs', question: D.stairs.question, situation: D.stairs.situation, options: D.stairs.options.map(o => ({ id: o.id, label: o.label, keys: o.keys })), events: [{ id: 'delayQ', label: 'x' }] };
const base = { code: 'team6', names: { A: 'Minji', B: 'Junho' }, scene };
{
  let r = await call({ ...base, code: 'nope', turns: T([['A', 'hi']]) }, {}); assert.equal(r.code, 401); n++;
  r = await call({ ...base, turns: T([['A', 'downtown'], ['B', 'ok']]) }, { choice: 'downtown', proposer: 'A', agreed: true, event: 'delayQ', hint: { for: 'B', text: 'I think ___ because …' } });
  assert.deepEqual([r.out.choice, r.out.agreed, r.out.event, r.out.hint.for], ['downtown', true, 'delayQ', 'B']); n++;
  r = await call({ ...base, turns: T([['A', 'downtown'], ['A', 'yes']]) }, { choice: 'downtown', proposer: 'A', agreed: true });
  assert.equal(r.out.agreed, false, 'only one player spoke'); n++;
  r = await call({ ...base, turns: T([['A', 'x'], ['B', 'y']]) }, { choice: 'moon', agreed: true, event: 'boom', hint: { for: 'A', text: 'Say downtown is right' } });
  assert.deepEqual([r.out.choice, r.out.agreed, r.out.event, r.out.hint], [null, false, null, null], 'unknown ids dropped, leaking hint dropped'); n++;
  r = await call({ ...base, turns: T([['A', 'x']]) }, 'fail'); assert.equal(r.out.fallback, true); n++;
  console.log('ok  /api/scene validation');
}
console.log(`${n} checks passed`);
