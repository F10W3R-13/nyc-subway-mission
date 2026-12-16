// Jev (TypeSafe System One): a small decision model that returns typed answers with probabilities, no text.
// The director asks it first (about 0.1 s) and the LLM backs it up: which option the pair is going for (Choice) and
// whether both have agreed (Noul). Key: Vercel env TYPESAFE_API_KEY. Without it, jevJudge() returns null.
// Student words go to TypeSafe only inside this request; nothing is logged here.
const URL = "https://api.typesafe.ai/v1/systemone";
const MODEL = () => process.env.JEV_MODEL || "jev-latest";

async function jevJudge(q, { timeoutMs = 4000, fetchImpl } = {}) {
  if (!process.env.TYPESAFE_API_KEY) return null;
  const r = { ...q.scene, turns: q.turns };   // the scene's options, situation and question, and the talk
  const f = fetchImpl || fetch, ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const criteria = {};
  for (const o of r.options) criteria[o.id] = `They are going for ${o.label}.`;
  criteria.none = "No option yet: nobody has suggested one, they are only asking or reading, or they reject everything said so far.";
  const state = {
    game: "Two students play a speaking game in the New York subway and must decide together, in English.",
    situation: r.situation, question: r.question,
    options: r.options.map(o => ({ id: o.id, meaning: o.label })),
    conversation: r.turns.map(t => ({ speaker: t.who, text: t.text })),
  };
  try {
    const res = await f(URL, {
      method: "POST", signal: ctrl.signal,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.TYPESAFE_API_KEY}` },
      body: JSON.stringify({ model: MODEL(), state, questions: {
        picked: { type: "choice", instructions: "Read `conversation` (the latest line is last). Which option from `options` are the two players going for right now? Use the most recent suggestion that was not rejected. A plain question such as \"Uptown or downtown?\" is not a suggestion.", criteria },
        proposer: { type: "choice", instructions: "In `conversation`, which player first suggested the option they are going for now? If nobody has suggested one, pick the player who spoke last.", criteria: { A: "Player A suggested it.", B: "Player B suggested it." } },
        agreed: { type: "noul", instructions: "In `conversation`, has one player suggested an option and has the OTHER player clearly agreed to that same option (for example \"Okay\", \"Sounds good\", \"Yes, let's\")? A question, a hesitation, a disagreement, or the same player agreeing with themself is not agreement." },
      } }),
    });
    if (!res.ok) throw new Error("jev_" + res.status);
    const j = await res.json(), a = (j && j.answers) || {};
    const pick = a.picked || {}, ag = a.agreed || {}, pr = a.proposer || {};
    const choice = pick.choice && pick.choice !== "none" && r.options.some(o => o.id === pick.choice) ? pick.choice : null;
    return { choice, confidence: typeof pick.confidence === "number" ? pick.confidence : 0, agreedP: typeof ag.noul === "number" ? ag.noul : 0,
      proposer: pr.choice === "A" || pr.choice === "B" ? pr.choice : null };
  } catch (e) {
    throw new Error(e && e.name === "AbortError" ? "jev_timeout" : String((e && e.message) || "jev"));
  } finally { clearTimeout(timer); }
}

module.exports = { jevJudge };
