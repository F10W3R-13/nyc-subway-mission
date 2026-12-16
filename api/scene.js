// POST /api/scene — the AI director for the on-the-ground game (pair3d/sim).
// Two students talk to each other at one decision point (which entrance, which stairs, which train…).
// The LLM reads what they said since the decision opened and answers: which option are they going for,
// have BOTH agreed, should a surprise happen now, and one short nudge for the quieter player.
// It never tells them the right answer. Everything it returns is validated here; on any failure we
// answer 200 {fallback:true} and the browser uses its own rules. Student words are never logged.
const { gate, clean, okWho, cleanTurns, wordShare, callLLM, errCode } = require("./_ai");
const { jevJudge } = require("./_jev");

const CFG = { timeoutMs: 8000, jevMs: 4000 }; // tests shorten this
// Main judge: DeepSeek V4.1 Flash with thinking off (bench 12-17: 10/10 tricky talks, usually 1-3 s).
// Second judge: Jev, TypeSafe's decision model (Choice + Noul with probabilities), asked at the same time.
// Policy (see merge): the LLM's choice stands; Jev fills in when the LLM fails or says "no choice" while Jev is sure,
// and "agreed" needs both judges when both answered. The pair still confirms every move with Go.
const MODEL = () => process.env.DIRECTOR_MAIN || "deepseek-v4.1-flash";
const JEV_SURE = 0.7;   // user's choice (12-17): Jev's pick is used when it is at least 70% sure; agreement also needs 70%
const ID = /^[A-Za-z0-9_]{1,24}$/;
const LIMITS = { options: 6, events: 4, turns: 14, turnChars: 300 };

function readRequest(b) {
  const s = b.scene && typeof b.scene === "object" ? b.scene : {};
  const options = (Array.isArray(s.options) ? s.options : []).slice(0, LIMITS.options)
    .map(o => ({ id: o && o.id, label: clean(o && o.label, 80), keys: (Array.isArray(o && o.keys) ? o.keys : []).slice(0, 8).map(k => clean(k, 20).toLowerCase()).filter(Boolean) })).filter(o => typeof o.id === "string" && ID.test(o.id) && o.label);
  if (!options.length) return { error: "options" };
  const events = (Array.isArray(s.events) ? s.events : []).slice(0, LIMITS.events)
    .map(e => ({ id: e && e.id, label: clean(e && e.label, 120) })).filter(e => typeof e.id === "string" && ID.test(e.id) && e.label);
  const names = b.names && typeof b.names === "object" ? b.names : {};
  return {
    scene: { id: clean(s.id, 24), situation: clean(s.situation, 500), question: clean(s.question, 140), light: !!s.light, options, events },
    names: { A: clean(names.A, 20) || "A", B: clean(names.B, 20) || "B" },
    turns: cleanTurns(b.turns, LIMITS.turns, LIMITS.turnChars),
  };
}

const SYSTEM = `You are the game director of a speaking game for Korean high-school students (they read English well but speak at about CEFR A2).
Two students share one screen. They are finding their way through the New York subway and must TALK TO EACH OTHER in English to decide what to do. You only listen.
The transcript comes from speech recognition: expect small errors, wrong words that sound similar, and missing punctuation. Be generous about grammar and pronunciation, strict about meaning.

For the current decision, read the turns and answer with ONE JSON object and nothing else:
{"choice": "<option id>" | null, "proposer": "A" | "B" | null, "agreed": true | false, "event": "<event id>" | null, "hint": {"for": "A" | "B", "text": "<max 12 words>"}}

Rules:
- "choice": the option the pair is currently going for. null if nobody has clearly picked one, or they are still asking questions. If they changed their mind, use the latest.
- "proposer": who first said the current choice.
- "agreed": true ONLY if one student proposed the choice and the OTHER student accepted it in their own turn (yes / okay / sounds good / let's go / repeating it / giving a reason for it). One student talking alone is never agreed. A question ("Downtown?") is not agreement.
- If the scene is marked LIGHT, any sensible reply from the other student counts as agreement.
- Do NOT judge whether the choice is correct. Wrong choices are allowed; the game shows what happens.
- "event": pick one of the offered event ids only when the pair has just agreed and an event is offered; otherwise null. Prefer an event when they agreed very quickly without giving a reason.
- "hint": a short sentence frame with ___ for the student who should speak next (the quieter one, or the one who has not answered). It must help them SAY something (ask, give a reason, agree or disagree). It must NEVER contain or point to the right option.
- English only. No Korean. No emojis.`;

function buildPrompt(r) {
  const who = w => (w === "A" ? r.names.A : w === "B" ? r.names.B : "?");
  return [
    `SITUATION: ${r.scene.situation}`,
    `QUESTION ON SCREEN: ${r.scene.question}`,
    r.scene.light ? "This scene is LIGHT." : "",
    "OPTIONS:", ...r.scene.options.map(o => `- ${o.id}: ${o.label}`),
    r.scene.events.length ? "EVENTS YOU MAY TRIGGER:" : "", ...r.scene.events.map(e => `- ${e.id}: ${e.label}`),
    "TURNS SINCE THIS DECISION OPENED (A = " + r.names.A + ", B = " + r.names.B + "):",
    ...(r.turns.length ? r.turns.map(t => `${t.who} (${who(t.who)}): ${t.text}`) : ["(nothing yet)"]),
  ].filter(Boolean).join("\n");
}

// Who should talk next: the one who did not speak last, or the quieter one when the talk is lopsided.
function nextSpeaker(turns) {
  const w = wordShare(turns), tot = w.A + w.B;
  const ab = turns.filter(t => t.who === "A" || t.who === "B");
  if (ab.length >= 4 && tot >= 12) { const low = w.A <= w.B ? "A" : "B"; if (w[low] / tot < 0.3) return low; }
  return ab.length && ab[ab.length - 1].who === "A" ? "B" : "A";
}

function validate(out, r) {
  const ids = r.scene.options.map(o => o.id);
  const choice = ids.includes(out.choice) ? out.choice : null;
  const spoke = new Set(r.turns.map(t => t.who));
  const both = spoke.has("A") && spoke.has("B");
  const agreed = !!choice && out.agreed === true && both;
  const event = agreed && r.scene.events.some(e => e.id === out.event) ? out.event : null;
  const h = out.hint && typeof out.hint === "object" ? out.hint : {};
  let text = clean(h.text, 90);
  // the hint must not hand over an option: drop it if it uses one of the options' key words
  const low = text.toLowerCase();
  if (r.scene.options.some(o => o.keys.some(k => low.includes(k)))) text = "";
  return { choice, proposer: choice ? okWho(out.proposer) : null, agreed, event,
    hint: text ? { for: okWho(h.for) || nextSpeaker(r.turns), text } : null };
}

module.exports = async (req, res) => {
  const b = await gate(req, res); if (!b) return;
  const r = readRequest(b);
  if (r.error) return res.status(400).json({ error: r.error });
  if (!r.turns.length) return res.status(200).json({ choice: null, proposer: null, agreed: false, event: null, hint: null });
  try {
    const llm = callLLM({ model: MODEL(), system: SYSTEM, prompt: buildPrompt(r), temperature: 0.2, maxTokens: 600, timeoutMs: CFG.timeoutMs, effort: "none", fetchImpl: module.exports._fetch })
      .then(o => validate(o, r), e => { console.error("scene", errCode(e)); return null; });
    const jev = jevJudge(r, { timeoutMs: CFG.jevMs, fetchImpl: module.exports._jevFetch }).catch(e => { console.error("scene", errCode(e)); return null; });
    // Jev first: it answers in about 0.1 s. When it is sure, that answer goes out at once. When it is unsure,
    // fails or has no key, the LLM (1-2 s) decides, and agreement still needs both to hear it.
    const j = await jev;
    if (jevSure(j)) return res.status(200).json(fromJev(j));
    const out = merge(await llm, j);
    if (!out) throw new Error("both_failed");
    res.status(200).json(out);
  } catch (e) {
    console.error("scene", errCode(e));
    res.status(200).json({ fallback: true });
  }
};
// sure = a pick (or "nothing yet") with at least JEV_SURE probability. The pick is what puts Go on screen;
// the pair still confirms with Go, so agreement only matters in the demo.
function jevSure(j) {
  return !!j && j.confidence >= JEV_SURE;
}
const fromJev = j => ({ choice: j.choice, proposer: j.choice ? j.proposer : null, agreed: !!j.choice && j.agreedP >= JEV_SURE, event: null, hint: null, judge: "jev" });
// a: the LLM's validated answer (or null); j: Jev's {choice, confidence, agreedP} (or null)
function merge(a, j) {
  if (!a && !j) return null;
  if (!a) return j.confidence >= JEV_SURE || !j.choice ? fromJev(j) : null;
  if (!j) return { ...a, judge: "llm" };
  const out = { ...a, judge: "llm+jev" };
  if (!a.choice && j.choice && j.confidence >= JEV_SURE) { out.choice = j.choice; out.agreed = j.agreedP >= JEV_SURE; out.judge = "jev"; }
  else if (a.agreed && j.agreedP < 0.5) out.agreed = false;   // agreement only when both judges hear it
  return out;
}
module.exports._merge = merge;
module.exports._jevSure = jevSure;
module.exports._cfg = CFG;
module.exports._validate = validate;
module.exports._read = readRequest;
module.exports._prompt = buildPrompt;
module.exports._system = SYSTEM;
