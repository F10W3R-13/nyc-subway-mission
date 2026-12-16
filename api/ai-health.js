// GET /api/ai-health?code=CLASSCODE -> which AI endpoint answers, and how fast.
// One tiny request per endpoint, in parallel, 10 s each. Reports only status codes and times, never the key or a reply.
const { ENDPOINTS } = require("./_ai.js");
const MODEL = () => process.env.DIRECTOR_MODEL || "deepseek-v4.1-flash";

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") return res.status(405).json({ error: "method" });
  if (!process.env.CLASS_CODE) return res.status(500).json({ error: "not_configured" });
  const code = String((req.query && req.query.code) || "").trim().toLowerCase();
  if (code !== String(process.env.CLASS_CODE).trim().toLowerCase()) return res.status(401).json({ error: "code" });
  if (!process.env.OPENCODE_API_KEY) return res.status(200).json({ key: false });
  const model = MODEL();
  const one = async url => {
    const t0 = Date.now(), ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), 10000);
    try {
      const r = await fetch(url, { method: "POST", signal: ctrl.signal,
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${process.env.OPENCODE_API_KEY}`, "x-opencode-session": "health-" + t0 },
        body: JSON.stringify({ model, max_tokens: 5, messages: [{ role: "user", content: "Say OK." }] }) });
      let err = "";
      if (!r.ok) { const j = await r.json().catch(() => ({})); err = String((j.error && (j.error.message || j.error.type || j.error)) || "").slice(0, 120); }
      return { path: new URL(url).pathname, status: r.status, ms: Date.now() - t0, ...(err ? { error: err } : {}) };
    } catch (e) { return { path: new URL(url).pathname, status: e.name === "AbortError" ? "timeout" : "fetch_error", ms: Date.now() - t0 }; }
    finally { clearTimeout(timer); }
  };
  const results = await Promise.all(ENDPOINTS.map(one));
  // ?real=1: one full /api/scene and one /api/report call with sample (made-up) talk, given 40 s, to time a real answer
  let real;
  if (req.query && req.query.real) {
    const run = async (name, body) => {
      const h = require("./" + name + ".js"), cfg = h._cfg || h.CFG, keep = cfg ? cfg.timeoutMs : 0; if (cfg) cfg.timeoutMs = 40000;
      const t0 = Date.now(); let out = null;
      await h({ method: "POST", body: { code, ...body } }, { setHeader() {}, status() { return this; }, json(j) { out = j; } });
      if (cfg) cfg.timeoutMs = keep;
      return { ms: Date.now() - t0, ok: !!out && !out.fallback, keys: out ? Object.keys(out).slice(0, 8) : [] };
    };
    const turns = [{ who: "A", text: "Which way do we go, uptown or downtown?" }, { who: "B", text: "Emma is on 34th Street, so downtown." }, { who: "A", text: "Okay, let's go downtown." }];
    real = {
      scene: await run("scene", { names: { A: "Mina", B: "Joon" }, turns, scene: { id: "stairs", question: "Which platform?", situation: "Two staircases: Uptown and Downtown.", options: [{ id: "uptown", label: "Uptown", keys: ["uptown"] }, { id: "downtown", label: "Downtown", keys: ["downtown"] }], events: [] } }),
      report: await run("report", { names: { A: "Mina", B: "Joon" }, turns, steps: [{ n: 1, who: "A", text: "downtown" }], events: [], seconds: 300, mission: { goal: "Meet Emma at 5 Av & W 34 St" } }),
    };
  }
  // ?diag=scene|report[&effort=none|low][&model=...][&max=n]: one raw call on the Go path with that prompt, to see why it is slow or bad
  let diag;
  if (req.query && req.query.diag) {
    const name = req.query.diag === "report" ? "report" : "scene", h = require("./" + name + ".js");
    const turns = [{ who: "A", text: "Which way do we go, uptown or downtown?" }, { who: "B", text: "Emma is on 34th Street, so downtown." }, { who: "A", text: "Okay, let's go downtown." }];
    const prompt = name === "report"
      ? h.buildPrompt(h.readRequest({ names: { A: "Mina", B: "Joon" }, turns, steps: [{ n: 1, who: "A", text: "downtown" }], events: [], seconds: 300, mission: { goal: "Meet Emma" } }))
      : h._prompt(h._read({ names: { A: "Mina", B: "Joon" }, turns, scene: { id: "stairs", question: "Which platform?", situation: "Two staircases: Uptown and Downtown.", options: [{ id: "uptown", label: "Uptown", keys: ["uptown"] }, { id: "downtown", label: "Downtown", keys: ["downtown"] }], events: [] } }));
    const body = { model: String(req.query.model || model), max_tokens: +req.query.max || (name === "report" ? 1500 : 600), temperature: 0.3,
      messages: [{ role: "system", content: name === "report" ? h.SYSTEM : h._system }, { role: "user", content: prompt }] };
    if (req.query.effort) body.reasoning_effort = String(req.query.effort);
    if (req.query.nothink) body.thinking = { type: "disabled" };
    const t0 = Date.now();
    try {
      const r = await fetch(ENDPOINTS[1], { method: "POST", headers: { "Content-Type": "application/json", "Authorization": `Bearer ${process.env.OPENCODE_API_KEY}`, "x-opencode-session": "diag-" + t0 }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({})); const c = j.choices && j.choices[0] || {}, m = c.message || {};
      diag = { status: r.status, ms: Date.now() - t0, finish: c.finish_reason, usage: j.usage, contentLen: (m.content || "").length, reasoningLen: (m.reasoning_content || m.reasoning || "").length, head: String(m.content || "").slice(0, 300), tail: String(m.content || "").slice(-120), err: j.error ? String(j.error.message || j.error).slice(0, 200) : undefined };
    } catch (e) { diag = { error: String(e.message).slice(0, 100), ms: Date.now() - t0 }; }
  }
  res.status(200).json({ key: true, model, results, ...(real ? { real } : {}), ...(diag ? { diag } : {}) });
};
