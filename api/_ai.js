// Shared helpers for /api/director and /api/report (the leading "_" keeps Vercel from deploying this file as a function).
// Nothing here logs student words: errors are logged as short codes only.
const crypto = require("crypto");
const store = require("./_store");

// OpenCode moved its API from /zen/... to /inference/... (Console, late 2026): pay-as-you-go first, then Go,
// then the old paths in case a key only works there. A path that answers 401/402/403/404/410 is skipped.
const ENDPOINTS = ["https://opencode.ai/inference/openai/v1/chat/completions", "https://opencode.ai/inference/go/openai/v1/chat/completions",
  "https://opencode.ai/zen/v1/chat/completions", "https://opencode.ai/zen/go/v1/chat/completions"];

// Parse the body, check method and code (the shared class code or a team code from /teacher.html).
// Resolves to the body, or null after sending an error. body._team is set when a team code was used.
async function gate(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") { res.status(405).json({ error: "method" }); return null; }
  if (!process.env.CLASS_CODE && !store.has()) { res.status(500).json({ error: "not_configured" }); return null; }
  let body = req.body;
  if (typeof body === "string") {
    if (body.length > 40000) { res.status(413).json({ error: "too_large" }); return null; }
    try { body = JSON.parse(body); } catch { body = null; }
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) { res.status(400).json({ error: "input" }); return null; }
  const ok = await store.checkCode(body.code);
  if (!ok) { res.status(401).json({ error: "code" }); return null; }
  Object.defineProperty(body, "_team", { value: ok.kind === "team" ? ok : null, enumerable: false });
  return body;
}

// One clean line of text: no control chars or angle brackets, collapsed spaces, capped at max chars (cut at a word if possible).
function clean(s, max) {
  if (typeof s !== "string" && typeof s !== "number") return "";
  let t = String(s).replace(/[\u0000-\u001f\u007f<>`]/g, " ").replace(/\s+/g, " ").trim();
  if (t.length > max) {
    t = t.slice(0, max);
    const sp = t.lastIndexOf(" ");
    if (sp > max * 0.6) t = t.slice(0, sp);
    t = t.replace(/[\s,;:–-]+$/, "");
  }
  return t;
}

// For "was this actually said?" checks.
const norm = s => String(s || "").toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim();
// Return the turn that contains the quote (normalised substring, at least 2 words), or null.
function findQuote(quote, turns) {
  const q = norm(quote);
  if (!q || q.split(" ").length < 2 && q.length < 6) return null;
  return turns.find(t => norm(t.text).includes(q)) || null;
}

const okWho = w => (w === "A" || w === "B" ? w : null);

// Turns from the client: [{who, text, t?}] -> last `maxTurns`, each text capped.
function cleanTurns(turns, maxTurns, maxChars) {
  if (!Array.isArray(turns)) return [];
  return turns.slice(-maxTurns).map(t => ({
    who: okWho(t && t.who) || "X",
    text: clean(t && t.text, maxChars),
    ...(t && Number.isFinite(+t.t) ? { t: Math.max(0, Math.round(+t.t)) } : {}),
  })).filter(t => t.text);
}

// Word share per player.
function wordShare(turns) {
  const w = { A: 0, B: 0 };
  for (const t of turns) if (w[t.who] !== undefined) w[t.who] += t.text.split(/\s+/).filter(Boolean).length;
  return w;
}

// Call the LLM and return parsed JSON. Throws on HTTP error, bad JSON or timeout.
// The endpoint that answered last time goes first (with an empty pay-as-you-go balance the Go path is the one that works).
let preferred = 0;
// effort: "none" turns DeepSeek's thinking off. Measured on the Go path (12-17): a scene call takes ~3.5 s with "none"
// and 6-7+ s with "low" (180+ thinking tokens), which ran past the 7 s limit on every call of a real game.
async function callLLM({ model, system, prompt, temperature, maxTokens, timeoutMs, fetchImpl, effort = "none" }) {
  const f = fetchImpl || fetch;
  if (!process.env.OPENCODE_API_KEY) throw new Error("no_key");
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const session = crypto.randomUUID();
  let last = "none";
  try {
    const order = [preferred, ...ENDPOINTS.keys()].filter((v, i, a) => a.indexOf(v) === i);
    for (const k of order) {
      const url = ENDPOINTS[k];
      const r = await f(url, {
        method: "POST", signal: ctrl.signal,
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${process.env.OPENCODE_API_KEY}`, "x-opencode-session": session, "User-Agent": "speaking-missions-pair3d/1.0" },
        body: JSON.stringify({ model, temperature, max_tokens: maxTokens, reasoning_effort: effort,
          messages: [{ role: "system", content: system }, { role: "user", content: prompt }] }),
      });
      if ([401, 402, 403, 404, 410].includes(r.status)) { last = r.status; continue; }
      if (!r.ok) throw new Error("llm_" + r.status);
      preferred = k;
      const j = await r.json();
      const text = (j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || "";
      const m = String(text).match(/\{[\s\S]*\}/);
      if (!m) throw new Error("bad_json");
      const out = JSON.parse(m[0]);
      if (!out || typeof out !== "object" || Array.isArray(out)) throw new Error("bad_json");
      return out;
    }
    throw new Error("auth_" + last);
  } catch (e) {
    if (e && e.name === "AbortError") throw new Error("timeout");
    if (e instanceof SyntaxError) throw new Error("bad_json");
    throw e;
  } finally { clearTimeout(timer); }
}

// Short error code only, never the prompt or the reply.
const errCode = e => String((e && e.message) || "error").replace(/[^a-z0-9_]/gi, "").slice(0, 30);

module.exports = { gate, clean, norm, findQuote, okWho, cleanTurns, wordShare, callLLM, errCode, ENDPOINTS };
