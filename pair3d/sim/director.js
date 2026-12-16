// Browser side of the director: reads the talk at one decision point and says what the pair chose.
// askScene() asks /api/scene (the LLM) and falls back to the local rules below when there is no
// server, no key, or no answer in time — so the game always moves on what was SAID, online or not.
//
// A decision is { id, question, situation, light?, options: [{ id, label, keys: [...], re: RegExp }], events?: [{ id, label }] }.
// A turn is { who: 'A'|'B', text }.
// Both functions return { choice, proposer, agreed, event, hint, source }.

const AGREE = /\b(sounds good|let'?s (go|do|take|try|get|use)|good idea|great idea|i agree|agreed|okay|ok|yes|yeah|yep|sure|right|perfect|deal|i think so|me too|you'?re right|that'?s right|why not|fine)\b/i;
const DISAGREE = /\b(no|not|n'?t|wait|wrong|i don'?t think|are you sure|really)\b/i;
const SUGGEST = /\b(how about|what about|why (don'?t|not)|shall we|should we (take|go|use|try|get)|can we (take|go|use|try)|let'?s|maybe|i think|i guess)\b/i;
const ACT = /^\s*(take|go|get|use|wait for|try)\b|\b(we should|we need to|we have to|we must|we can take)\b/i;
const QUESTION = /\?\s*$|^(where|which|what|how|why|who|can|could|should|do|does|did|is|are|was|will|would)\b/i;

// which options does this sentence name? a negated mention ("not uptown", "isn't the express") does not count
function named(text, d) {
  const out = [];
  for (const o of d.options) {
    const m = o.re.exec(text);
    if (!m) continue;
    const before = text.slice(Math.max(0, m.index - 22), m.index).toLowerCase();
    if (/\b(not|n't|never|instead of|wrong)\b[^.?!,]{0,18}$/.test(before)) continue;
    out.push(o);
  }
  const strong = out.filter(o => !o.weak);
  return (strong.length ? strong : out).map(o => o.id);
}

export function nextSpeaker(turns) {
  const w = { A: 0, B: 0 };
  for (const t of turns) if (w[t.who] !== undefined) w[t.who] += t.text.split(/\s+/).filter(Boolean).length;
  const tot = w.A + w.B;
  if (turns.length >= 4 && tot >= 12) { const low = w.A <= w.B ? 'A' : 'B'; if (w[low] / tot < 0.3) return low; }
  return turns.length && turns[turns.length - 1].who === 'A' ? 'B' : 'A';
}

// the local rules: a proposal is a turn that names exactly one option; it is agreed when the OTHER
// player then accepts it (an agreeing word, or naming the same option) without naming a different one.
export function ruleScene(d, turns) {
  let choice = null, proposer = null, agreed = false;
  for (const t of turns) {
    if (t.who !== 'A' && t.who !== 'B') continue;
    let ids = named(t.text, d);
    // "The Q is late. Take the R." names two options but proposes one: the sentence that asks for action wins
    if (ids.length > 1) {
      const act = t.text.split(/(?<=[.!?])\s+/).map(x => ({ x, ids: named(x, d) })).filter(q => q.ids.length === 1 && (SUGGEST.test(q.x) || ACT.test(q.x))).pop();
      if (act) ids = act.ids;
    }
    const isQ = QUESTION.test(t.text.trim());
    // "Does the Q stop there?" asks about an option; "How about the Q?" proposes it
    const asksOnly = isQ && !SUGGEST.test(t.text) && !(choice && ids.length === 1 && ids[0] === choice);
    if (asksOnly && !d.light) ids = [];
    if (ids.length === 1) {
      const id = ids[0];
      // a light beat: once both have spoken, naming what to do is enough
      if (d.light && turns.some(x => x !== t && x.who !== t.who && (x.who === 'A' || x.who === 'B'))) { choice = id; proposer = t.who; agreed = true; continue; }
      if (choice === id && proposer && proposer !== t.who && !(isQ && !AGREE.test(t.text))) agreed = true;
      else if (choice !== id) { choice = id; proposer = t.who; agreed = false; }
      else if (isQ && proposer !== t.who) agreed = false;
    } else if (!ids.length && choice && proposer !== t.who) {
      if (d.light) agreed = true;
      else if (AGREE.test(t.text) && !/^\s*(no|not|wait)\b/i.test(t.text) && !(isQ && !/\b(let'?s|okay|ok|sounds good)\b/i.test(t.text))) agreed = true;
      else if (DISAGREE.test(t.text)) agreed = false;
    }
  }
  return { choice, proposer, agreed, event: null, hint: null, source: 'rules' };
}
// true when the rules are sure enough to act without waiting for the LLM
export const confident = r => !!(r && r.choice && r.agreed);

const API = { url: '/api/scene', code: '', online: null, timeoutMs: 9000 };   // the server gives the LLM 8 s
export const directorConfig = o => Object.assign(API, o);

export async function askScene(d, turns, names) {
  const local = ruleScene(d, turns);
  if (API.online === false || !API.code) return local;
  const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), API.timeoutMs);
  try {
    const r = await fetch(API.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctrl.signal,
      body: JSON.stringify({ code: API.code, names, turns: turns.slice(-14),
        scene: { id: d.id, situation: d.situation, question: d.question, light: !!d.light, options: d.options.map(o => ({ id: o.id, label: o.label, keys: o.keys })), events: d.events || [] } }) });
    if (!r.ok) { if (r.status === 401 || r.status === 404 || r.status === 405 || r.status === 500) API.online = false; return local; }
    const j = await r.json();
    if (!j || j.fallback) return local;
    API.online = true;
    // the LLM understands free wording; the rules are stricter about "both players spoke"
    return { choice: j.choice || null, proposer: j.proposer || null, agreed: !!j.agreed, event: j.event || null, hint: j.hint || null, source: 'ai' };
  } catch { return local; } finally { clearTimeout(timer); }
}
export const aiOn = () => !!API.code && API.online !== false;
