// Browser side of the AI director and coach (contract: pair3d/SPEC.md).
// askDirector / askReport call the serverless APIs with a timeout and fall back to local rules,
// so the game keeps going offline, without a key, or when the LLM is slow or wrong.
// This file does not import network.js: pass the map data in (`data` below).
//
// data = {
//   mission:  MISSIONS[id]            // { start, exits: {id: walkMinutes}, eventPool: [...], goal, goalName }
//   stations: STATIONS, lines: LINES, // from network.js
//   routes:   routes,                 // routes(from, toIds, blockedIds) -> [[{line, from, to}], ...] sorted by minutes
//   reachable?: blockedIds => bool    // optional override; default uses routes()
// }

const KINDS = ['closeStation', 'suspendLine', 'delay', 'crowd', 'wrongWay', 'lostItem', 'askHelp'];
const BIG = ['closeStation', 'suspendLine'];
const FRAMES = [
  'Where do we need to ___?',
  'How about we take the ___ train?',
  'Oh no! What should we ___?',
  "Why don't we take the ___ instead?",
  "Sounds good. Let's ___!",
  "Let's ___ to the station!",
];
export const PHRASES = [
  ['Where do we need to go?', /\bwhere (do|should|can) we (need to |have to )?go\b/i],
  ['How about we take the…?', /\bhow about (we )?(take|taking|ride|go)\b/i],
  ["Why don't we…?", /\bwhy (don'?t|do not) we\b/i],
  ['What do you think?', /\bwhat do you think\b/i],
  ["Sounds good. Let's go!", /\b(sounds good|let'?s go)\b/i],
  ['Which train should we take?', /\bwhich (train|line|subway|way) (should|do|can|could) we\b/i],
];
const EXAMPLES = {
  'Where do we need to go?': 'Where do we need to go first?',
  'How about we take the…?': 'How about we take the R train?',
  "Why don't we…?": "Why don't we get off at Herald Square?",
  'What do you think?': 'I like the Q train. What do you think?',
  "Sounds good. Let's go!": "Sounds good. Let's go!",
  'Which train should we take?': 'Which train should we take now?',
};
const AGREE = /sounds good|let'?s go|let'?s do (it|that)|good idea|i agree|agreed|\bokay\b|\bok\b|\byes\b|\bsure\b|\bgreat\b|\bperfect\b|\bdeal\b|why not/i;
const REACT = /oh no|what (should|can|do) we|what now|really\?|no way|closed|not running|problem|what happened|oh my/i;

// ---------- small helpers ----------
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const words = t => String(t || '').split(/\s+/).filter(Boolean).length;
function wordShare(turns) {
  const w = { A: 0, B: 0 };
  for (const t of turns || []) if (w[t.who] !== undefined) w[t.who] += words(t.text);
  return w;
}
export function nextSpeaker(turns) {
  const w = wordShare(turns), tot = w.A + w.B;
  const ab = (turns || []).filter(t => t.who === 'A' || t.who === 'B');
  if (ab.length >= 4 && tot >= 12) {
    const low = w.A <= w.B ? 'A' : 'B';
    if (w[low] / tot < 0.3) return low;
  }
  const last = ab.length ? ab[ab.length - 1].who : 'B';
  return last === 'A' ? 'B' : 'A';
}
const planUses = (plan, id) => !!plan && plan.some(l => l.line === id || l.from === id || l.to === id);
const exitIds = m => Object.keys((m && m.exits) || {});
function reachableFn(data) {
  if (typeof data.reachable === 'function') return data.reachable;
  return blocked => { try { return (data.routes(data.mission.start, exitIds(data.mission), blocked) || []).length > 0; } catch { return true; } };
}
const nameOf = (data, id) => (data.stations && data.stations[id] && data.stations[id].name) || id;
const lineOf = (data, id) => (data.lines || []).find(l => l.id === id);

// Word matchers for lines and stations, built from the data.
function matchers(data) {
  if (data._m) return data._m;
  const lines = (data.lines || []).map(l => {
    const svc = [...new Set([l.id, l.label, ...(l.services || [])].filter(Boolean))].map(s => esc(String(s)));
    const re = new RegExp(`\\b(?:the\\s+)?(?:${svc.join('|')})\\s*(?:train|line|express|local)\\b|\\bthe\\s+(?:${svc.join('|')})\\b` + (l.colorName ? `|\\b${esc(l.colorName)}\\s+(?:train|line)\\b` : ''), 'i');
    return { id: l.id, re };
  });
  const stations = Object.entries(data.stations || {}).map(([id, s]) => {
    const parts = String(s.name || id).split(/[\s–\-/]+/).filter(Boolean);
    const alts = [];
    for (const p of parts) {
      if (/^\d+$/.test(p)) alts.push(`${p}(?:st|nd|rd|th)?\\b`);
      else if (p.length >= 5 && !/^(street|avenue|square|center|station)$/i.test(p)) alts.push(esc(p));
    }
    return { id, re: alts.length ? new RegExp(`\\b(?:${alts.join('|')})`, 'i') : null };
  }).filter(x => x.re);
  return (data._m = { lines, stations });
}
function goalRe(data) {
  const m = data.mission || {};
  const first = String(m.goalName || m.goal || '').replace(/^get to (the )?/i, '').split(/\s+/).filter(w => w.length >= 4)[0];
  return first ? new RegExp(`\\b${esc(first)}\\b`, 'i') : /$^/;
}

// Which known route does this sentence describe? Returns {plan, blocked:boolean} or null.
function routeIn(text, data, blocked) {
  const M = matchers(data), m = data.mission;
  const hits = [...M.lines.filter(x => x.re.test(text)).map(x => x.id), ...M.stations.filter(x => x.re.test(text) && x.id !== m.start).map(x => x.id)];
  if (!hits.length) return null;
  let all = [];
  try { all = data.routes(m.start, exitIds(m), []) || []; } catch { return null; }
  let best = null, bestScore = 0;
  for (const r of all) {
    const score = hits.filter(h => planUses(r, h)).length;
    const isBlocked = blocked.some(b => planUses(r, b));
    // prefer open routes when the score ties
    if (score > bestScore || (score === bestScore && score > 0 && best && best.blocked && !isBlocked)) { best = { plan: r.map(l => ({ line: l.line, from: l.from, to: l.to })), blocked: isBlocked }; bestScore = score; }
  }
  return best;
}

// A surprise event that hits `plan` and keeps the goal reachable.
export function pickEvent(plan, data, blocked = [], quote = '') {
  if (!plan || !plan.length) return null;
  const m = data.mission, ok = reachableFn(data);
  const pool = (m.eventPool || []).filter(e => BIG.includes(e.kind) && planUses(plan, e.target) && e.target !== m.start && ok([...blocked, e.target]));
  const made = [];
  for (const l of plan) {
    if (l.to !== m.start) made.push({ kind: 'closeStation', target: l.to, title: `${nameOf(data, l.to)} is closed!`, detail: 'The station is closed today. Find another way.' });
    const line = lineOf(data, l.line);
    made.push({ kind: 'suspendLine', target: l.line, title: `The ${(line && (line.label || line.id)) || l.line} train is not running!`, detail: 'There are signal problems. Find another way.' });
  }
  const cands = pool.length ? pool : made.filter(e => ok([...blocked, e.target]));
  if (!cands.length) return null;
  const e = cands[Math.floor(Math.random() * cands.length)];
  return { kind: e.kind, target: e.target, title: e.title, detail: e.detail || 'Find another way together.', quote };
}

// ---------- local rule director (same response shape as /api/director) ----------
export function ruleDirector(payload, data) {
  const st = payload.state || {}, turns = payload.turns || [];
  const prev = Math.max(0, Math.min(5, st.step | 0));
  const blocked = (st.blocked || []).map(x => (x && typeof x === 'object' ? x.target : x)).filter(Boolean);
  const events = st.events || [];
  const last = turns[turns.length - 1];
  const t = (last && last.text) || '';
  const who = last && (last.who === 'A' || last.who === 'B') ? last.who : null;
  let step = prev, plan = st.plan || null, event = null, blockedPlan = false;
  const ev = () => ({ who: who || 'A', text: t.slice(0, 160) });
  let evidence = null;
  const pass = n => { if (step < n) { step = n; evidence = ev(); } };
  if (t.trim() && prev < 5) {
    if (step < 1 && goalRe(data).test(t)) pass(1);
    if (step < 2) {
      const r = routeIn(t, data, blocked);
      if (r && !r.blocked) {
        plan = r.plan; pass(2);
        if (!events.length) event = pickEvent(plan, data, blocked, t.slice(0, 160));
      }
    } else if (step === 2 && events.length) {
      pass(3); // any words after the surprise count as reacting to it
      const r = routeIn(t, data, blocked);
      if (r && r.blocked) blockedPlan = true;
      else if (r && REACT.test(t) && JSON.stringify(r.plan) !== JSON.stringify(plan)) { plan = r.plan; pass(4); }
    } else if (step === 3) {
      const r = routeIn(t, data, blocked);
      if (r && r.blocked) blockedPlan = true;
      else if (r) { plan = r.plan; pass(4); }
    } else if (step === 4) {
      // the agreement should answer the other player's proposal
      const prevTurn = turns[turns.length - 2];
      const proposer = prevTurn && (prevTurn.who === 'A' || prevTurn.who === 'B') ? prevTurn.who : null;
      const r = routeIn(t, data, blocked);
      if (r && r.blocked) blockedPlan = true;
      else if (AGREE.test(t) && (!proposer || !who || who !== proposer)) pass(5);
    }
  }
  let text = FRAMES[step];
  if (blockedPlan) text = "That way is closed. Why don't we take the ___?";
  return { step, stepEvidence: evidence, plan, event, hint: { for: nextSpeaker(turns), text }, agreed: step === 5, ...(blockedPlan ? { blockedPlan: true } : {}), source: 'rules' };
}

// ---------- fallback report (same as the server's) ----------
// Simple, safe upgrades when no AI is available: agreeing without a reason, and one-word answers.
function ruleBetter(turns) {
  const out = [];
  for (const t of turns) {
    const s = t.text.trim();
    if (/^(sounds good|ok(ay)?|sure|yes|yeah|good idea)\b/i.test(s) && !/because|it's|it is/i.test(s) && s.split(/\s+/).length <= 5)
      out.push({ who: t.who, said: s, better: `${s.replace(/[.!]+$/, '')}, because it's faster.`, why: 'Add a reason to make your choice stronger.' });
    else if (/^(no|yes|ok(ay)?)[.!]?$/i.test(s))
      out.push({ who: t.who, said: s, better: `${s.replace(/[.!]+$/, '')}. What do you think?`, why: 'Keep the talk going with a question.' });
    if (out.length >= 2) break;
  }
  return out;
}

export function fallbackReport(payload) {
  const names = { A: (payload.names && payload.names.A) || 'A', B: (payload.names && payload.names.B) || 'B' };
  const turns = (payload.turns || []).filter(t => t && t.text);
  const by = { A: new Set(), B: new Set() }, all = new Set();
  for (const t of turns) for (const [p, re] of PHRASES) if (re.test(t.text)) { all.add(p); if (by[t.who]) by[t.who].add(p); }
  const w = wordShare(turns), tot = w.A + w.B;
  const done = (payload.steps || []).reduce((m, s) => Math.max(m, +s.n || 0), 0);
  const player = who => {
    const mine = turns.filter(t => t.who === who);
    const qs = mine.filter(t => /\?\s*$|^(where|which|what|how|why|can|could|should|do|does|is|are)\b/i.test(t.text)).length;
    const good = [];
    if (by[who].size) good.push(`You used "${[...by[who]][0]}".`);
    if (qs) good.push(`You asked ${qs} question${qs > 1 ? 's' : ''}.`);
    if (mine.length && good.length < 2) good.push(`You spoke ${mine.length} time${mine.length > 1 ? 's' : ''}.`);
    if (!good.length) good.push('You joined the mission.');
    const nextP = PHRASES.map(p => p[0]).find(p => !by[who].has(p)) || 'What do you think?';
    const share = tot ? w[who] / tot : 0.5;
    const text = share < 0.35 ? 'Try to speak a little more. Ask your partner a question.' : `Next time, try "${nextP}"`;
    return { good: good.slice(0, 2), next: { text, example: EXAMPLES[nextP] || nextP, ko: share < 0.35 ? '다음엔 먼저 질문해 보세요.' : '다음엔 이 표현을 써 보세요.' } };
  };
  const bal = tot ? Math.min(w.A, w.B) / tot : 0;
  return {
    headline: done >= 5 ? `Great teamwork, ${names.A} and ${names.B}!` : `Good try, ${names.A} and ${names.B}!`,
    players: { A: player('A'), B: player('B') },
    teamwork: !tot ? 'Talk to each other in English next time.' : bal >= 0.35 ? 'You both talked and shared the planning.' : 'One of you talked much more. Take turns next time.',
    better: ruleBetter(turns),
    phrasesUsed: [...all].slice(0, 6),
    phrasesNext: PHRASES.map(p => p[0]).filter(p => !all.has(p)).slice(0, 3),
    fallback: true,
  };
}

// ---------- network calls ----------
async function post(url, body, ms, f) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await f(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctrl.signal });
    if (!r.ok) return null;
    const j = await r.json();
    return j && typeof j === 'object' && !Array.isArray(j) ? j : null;
  } catch { return null; } finally { clearTimeout(timer); }
}

// payload: the /api/director request body. Returns a director response with source 'ai' or 'rules'.
export async function askDirector(payload, data, opts = {}) {
  const f = opts.fetch || globalThis.fetch.bind(globalThis);
  const j = await post(opts.url || '/api/director', payload, opts.timeoutMs || 9000, f);
  if (!j || j.fallback || !Number.isInteger(j.step) || !j.hint) return ruleDirector(payload, data);
  const st = payload.state || {};
  const blocked = (st.blocked || []).map(x => (x && typeof x === 'object' ? x.target : x)).filter(Boolean);
  const events = st.events || [];
  const out = { ...j, source: 'ai' };
  if (out.event && !KINDS.includes(out.event.kind)) out.event = null;
  // the server cannot run routes(): drop a blocking event that would make the goal unreachable
  if (out.event && BIG.includes(out.event.kind) && !reachableFn(data)([...blocked, out.event.target])) out.event = null;
  // the game needs a surprise once a route is chosen (that is what makes step 3 possible)
  if (out.step >= 2 && !events.length && !out.event && out.plan) {
    const lastText = ((payload.turns || []).slice(-1)[0] || {}).text || '';
    out.event = pickEvent(out.plan, data, blocked, String(lastText).slice(0, 160));
  }
  return out;
}

// payload: the /api/report request body. Always resolves to a report.
export async function askReport(payload, opts = {}) {
  const f = opts.fetch || globalThis.fetch.bind(globalThis);
  const j = await post(opts.url || '/api/report', payload, opts.timeoutMs || 220000, f);
  if (!j || !j.players || !j.headline) return fallbackReport(payload);
  return j;
}

// Only the coach's two talk scores, fast (api/score.js): {reason,talk} or null (then the game keeps its rule scores).
export async function askScore(payload, opts = {}) {
  const f = opts.fetch || globalThis.fetch.bind(globalThis);
  const j = await post(opts.url || '/api/score', payload, opts.timeoutMs || 20000, f);
  return (j && j.scores && j.scores.reason && j.scores.talk) ? j.scores : null;
}
