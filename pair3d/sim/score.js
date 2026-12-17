// The 100-point score shown on the result screen, the report and the teacher page.
//   Speaking 60: reasons 25 + back-and-forth 15 (the AI coach scores these from the talk; rules below when it is offline)
//                balance 10 + English talk 10 (counted here)
//   Mission 40:  route 25 (wrong turns) + time 15 (against the fastest way for this trip, so every level is fair)
// No pronunciation. The same numbers go to /api/report, which adds the AI's two scores and saves the total.

const HANGUL = /[가-힣]/g;
const words = s => (s.match(/[A-Za-z']+/g) || []).length;
const REASON = /\b(because|since|so we|so it|that's why|the sign|sign says|signs?|map|emma|text|says|closer|closest|faster|fastest|express|local|uptown|downtown|exit|corner|street|avenue|minutes?|delay(ed)?|transfer|change)\b/i;
const QUESTION = /\?\s*$|^(where|which|what|how|why|who|can|could|should|do|does|did|is|are|shall)\b/i;
const REPLY = /\b(yes|yeah|no|ok(ay)?|right|agree|sounds good|good idea|i think|but|wait|maybe|not sure|let'?s|how about|why don'?t)\b/i;

// scenes: the talk grouped by decision, in order
function scenes(turns) {
  const m = new Map();
  for (const t of turns) { const k = t.scene || '_'; if (!m.has(k)) m.set(k, []); m.get(k).push(t); }
  return [...m.values()];
}

// the parts the game can count by itself (before the AI answers)
export function scoreBase({ turns = [], decisions = 1, wrong = 0, extraMin = 0 }) {
  const n = Math.max(1, decisions), S = scenes(turns);
  const w = { A: 0, B: 0 }; for (const t of turns) if (w[t.who] != null) w[t.who] += words(t.text);
  const tot = w.A + w.B;
  const balance = tot ? Math.round(10 * (1 - Math.abs(w.A - w.B) / tot)) : 0;
  const ko = turns.reduce((k, t) => k + (t.text.match(HANGUL) || []).length, 0), all = turns.reduce((k, t) => k + t.text.replace(/\s/g, '').length, 0) || 1;
  const talked = S.filter(s => s.filter(t => words(t.text) >= 2).length >= 2).length;
  const english = Math.round(10 * Math.min(1, talked / n) * (1 - Math.min(1, ko / all)));
  const route = Math.max(0, 25 - 6 * wrong);
  const time = Math.max(0, Math.round(15 - 1.5 * Math.max(0, extraMin - 1)));
  // rule scores for the two AI parts (used when the coach is offline)
  const reasoned = S.filter(s => s.some(t => REASON.test(t.text) && words(t.text) >= 4)).length;
  const reason = Math.round(25 * Math.min(1, reasoned / n));
  const inter = S.filter(s => { const who = new Set(s.map(t => t.who)); return who.size === 2 && s.some(t => QUESTION.test(t.text) || REPLY.test(t.text)); }).length;
  const talk = Math.round(15 * Math.min(1, inter / n));
  const share = tot ? Math.round(w.A / tot * 100) : 50;
  return {
    balance, english, route, time, ruleReason: reason, ruleTalk: talk,
    why: {
      balance: tot ? `Talk share ${share}% / ${100 - share}%.` : 'No talk was recorded.',
      english: `Talked in English at ${talked} of ${n} decisions${ko ? ', with some Korean' : ''}.`,
      route: wrong ? `${wrong} wrong turn${wrong > 1 ? 's' : ''} (−6 each).` : 'No wrong turns.',
      time: extraMin > 1 ? `${Math.round(extraMin)} min slower than the fastest way.` : 'As fast as the best way.',
      reason: `Gave a reason or read a clue at ${reasoned} of ${n} decisions.`,
      talk: `Both talked and answered each other at ${inter} of ${n} decisions.`,
    },
  };
}

// all six parts and the total. ai = report.scores from the coach ({reason: {pts, why}, talk: {pts, why}}) or null
export function scoreAll(base, ai) {
  const r = ai && ai.reason && Number.isFinite(ai.reason.pts) ? ai.reason : null, k = ai && ai.talk && Number.isFinite(ai.talk.pts) ? ai.talk : null;
  const items = [
    { k: 'reason', group: 'Speaking', label: 'Reasons and clues', pts: r ? r.pts : base.ruleReason, max: 25, why: (r && r.why) || base.why.reason },
    { k: 'talk', group: 'Speaking', label: 'Back-and-forth', pts: k ? k.pts : base.ruleTalk, max: 15, why: (k && k.why) || base.why.talk },
    { k: 'balance', group: 'Speaking', label: 'Balance', pts: base.balance, max: 10, why: base.why.balance },
    { k: 'english', group: 'Speaking', label: 'English talk', pts: base.english, max: 10, why: base.why.english },
    { k: 'route', group: 'Mission', label: 'Route', pts: base.route, max: 25, why: base.why.route },
    { k: 'time', group: 'Mission', label: 'Time', pts: base.time, max: 15, why: base.why.time },
  ];
  const sum = g => items.filter(i => !g || i.group === g).reduce((s, i) => s + i.pts, 0);
  return { total: sum(), speaking: sum('Speaking'), mission: sum('Mission'), items, ai: !!(r || k) };
}
