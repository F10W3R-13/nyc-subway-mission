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
      const h = require("./" + name + ".js");
      const t0 = Date.now(); let out = null;
      await h({ method: "POST", body: { code, ...body } }, { setHeader() {}, status() { return this; }, json(j) { out = j; } });
      return { ms: Date.now() - t0, ok: !!out && !out.fallback, keys: out ? Object.keys(out).slice(0, 8) : [] };
    };
    const turns = [{ who: "A", text: "Which way do we go, uptown or downtown?" }, { who: "B", text: "Emma is on 34th Street, so downtown." }, { who: "A", text: "Okay, let's go downtown." }];
    real = {
      scene: req.query.real === "report" ? undefined : await run("scene", { names: { A: "Mina", B: "Joon" }, turns, scene: { id: "stairs", question: "Which platform?", situation: "Two staircases: Uptown and Downtown.", options: [{ id: "uptown", label: "Uptown", keys: ["uptown"] }, { id: "downtown", label: "Downtown", keys: ["downtown"] }], events: [] } }),
      report: req.query.real === "scene" ? undefined : await run("report", { names: { A: "Mina", B: "Joon" }, turns, steps: [{ n: 1, who: "A", text: "downtown" }], events: [], seconds: 300, mission: { goal: "Meet Emma at 5 Av & W 34 St" } }),
    };
  }
  // ?sample=1|2|3|all[&split=0]: the full coach report for made-up trips (api/_report_samples.js), in parallel, to judge its quality
  // A report takes 1-2 minutes: &bg=1 answers at once with an id and keeps working; ?sampleOut=<id> reads the result later.
  let samples;
  if (req.query && req.query.sampleOut) {
    const id = String(req.query.sampleOut).replace(/[^a-z0-9]/gi, "").slice(0, 20);
    return res.status(200).json((await require("./_store.js").getJSON(`diag/report-${id}.json`, true)) || { pending: true });
  }
  if (req.query && req.query.sample) {
    const S = require("./_report_samples.js"), h = require("./report.js");
    const split = req.query.split !== "0";   // &split=0: the old single request, to compare times
    const pick = req.query.sample === "all" ? S.map((_, i) => i) : [Math.max(1, Math.min(S.length, +req.query.sample || 1)) - 1];
    const runAll = () => Promise.all(pick.map(async i => {
      const t0 = Date.now(); let out = null;
      await h({ method: "POST", body: { code, ...S[i], [Symbol.for("report.split")]: split } }, { setHeader() {}, status() { return this; }, json(j) { out = j; } });
      return { sample: i + 1, split, ms: Date.now() - t0, report: out };
    }));
    if (req.query.bg) {
      const id = Date.now().toString(36);
      require("@vercel/functions").waitUntil(runAll().then(s => require("./_store.js").putJSON(`diag/report-${id}.json`, { samples: s })).catch(e => console.error("sample", e && e.message)));
      return res.status(200).json({ started: id });
    }
    samples = await runAll();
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
  // ?bench=1[&effort=none|low|medium][&model=...]: tricky made-up talks for the director, scored against the answer a teacher would give
  let bench;
  if (req.query && req.query.bench) {
    const sc = require("./scene.js"), { callLLM } = require("./_ai.js");
    const stairs = { id: "stairs", question: "Which stairs go to your train?", situation: "The players are at Times Sq-42 St. Two stairways: \"Downtown & Brooklyn N Q R W\" and \"Uptown & Queens N Q R W\". Emma is at 34 St, south of them.", options: [{ id: "uptown", label: "the Uptown stairs", keys: ["uptown"] }, { id: "downtown", label: "the Downtown stairs", keys: ["downtown"] }], events: [] };
    const train = { id: "train", question: "Which train will you take?", situation: "Downtown platform at 57 St-7 Av. Express track: Q, next stop Times Sq. Local track: R, every stop. Clock: Q in 2 min, R in 5 min. Both stop at 34 St-Herald Sq.", options: [{ id: "q", label: "the Q express", keys: ["q", "express"] }, { id: "r", label: "the R local", keys: ["r", "local"] }], events: [] };
    const getOff = { id: "getOff", question: "Get off here, or stay on?", situation: "The players ride a downtown 1 train. It is arriving at 23 St. Emma waits at W 25 St & 7 Av. If they stay on, the next stop is 18 St.", options: [{ id: "off", label: "get off at 23 St", keys: ["off", "23"] }, { id: "stay", label: "stay on to 18 St", keys: ["stay"] }], events: [] };
    const C = [
      [getOff, [["A", "Let's stay on."], ["B", "No, look at the map. Emma is on 25th."], ["A", "Oh. 23 St is closer."], ["B", "You're right."]], "off", true],
      [getOff, [["A", "Should we get off here?"], ["B", "Hmm, wait, let me check the map."]], null, false],
      [stairs, [["A", "Uptown or downtown?"], ["B", "Hmm, I'm not sure yet."]], null, false],
      [stairs, [["A", "Emma is on 34th and we are on 42nd, so we go down."], ["B", "Right, the numbers get smaller. Let's do it."]], "downtown", true],
      [stairs, [["A", "Let's go uptown."], ["B", "No wait, 34 is lower than 42. Downtown."], ["A", "Oh yes, you're right. Downtown."]], "downtown", true],
      [stairs, [["A", "Downtown?"], ["B", "Not downtown. I think uptown."]], "uptown", false],
      [stairs, [["A", "I don't want to go uptown."], ["B", "Me neither. The other one then."], ["A", "Okay."]], "downtown", true],
      [train, [["A", "The Q comes in two minutes and it's express."], ["B", "Express is faster. Let's take it."]], "q", true],
      [train, [["A", "Should we take the local?"], ["B", "No, the Q skips stops, it's quicker."], ["A", "Okay, the Q."]], "q", true],
      [train, [["A", "The R stops at every station."], ["B", "So that one is slow. Let's take the other train."]], "q", false],
      [train, [["A", "Which one is better?"], ["B", "The clock says Q two minutes, R five minutes."]], null, false],
      [train, [["A", "How about the R? It's not crowded."], ["B", "Sounds good to me."]], "r", true],
    ];
    const effort = String(req.query.effort || "none"), bm = String(req.query.model || model);
    const runs = await Promise.all(C.map(async ([scene, lines, want, agreed]) => {
      const r = sc._read({ names: { A: "Mina", B: "Joon" }, turns: lines.map(([who, text]) => ({ who, text })), scene });
      const t0 = Date.now();
      try {
        if (req.query.judge === "jev") {
          const j = await require("./_jev.js").jevJudge(r, { timeoutMs: 15000 });
          if (!j) return { ms: 0, ok: false, err: "no TYPESAFE_API_KEY" };
          const agreedJ = !!j.choice && j.agreedP >= 0.5;
          return { ms: Date.now() - t0, ok: (j.choice || null) === want && agreedJ === agreed, got: [j.choice, +j.agreedP.toFixed(2), +j.confidence.toFixed(2)], want: [want, agreed] };
        }
        if (req.query.judge === "both") {
          let out = null; await sc({ method: "POST", body: { code, names: { A: "Mina", B: "Joon" }, turns: lines.map(([who, text]) => ({ who, text })), scene } }, { setHeader() {}, status() { return this; }, json(x) { out = x; } });
          return { ms: Date.now() - t0, ok: !!out && !out.fallback && (out.choice || null) === want && !!out.agreed === agreed, got: [out && out.choice, out && out.agreed, out && out.judge], want: [want, agreed] };
        }
        const out = sc._validate(await callLLM({ model: bm, system: sc._system, prompt: sc._prompt(r), temperature: 0.2, maxTokens: effort === "none" ? 600 : 3000, timeoutMs: 40000, effort }), r);
        return { ms: Date.now() - t0, ok: (out.choice || null) === want && !!out.agreed === agreed, got: [out.choice, out.agreed], want: [want, agreed] };
      } catch (e) { return { ms: Date.now() - t0, ok: false, err: String(e.message).slice(0, 40) }; }
    }));
    const ms = runs.map(x => x.ms).sort((a, b) => a - b);
    bench = { judge: req.query.judge || "llm", model: bm, effort, correct: runs.filter(x => x.ok).length + "/" + runs.length, medianMs: ms[ms.length >> 1], maxMs: ms[ms.length - 1], runs };
  }
  res.status(200).json({ key: true, typesafeKey: !!process.env.TYPESAFE_API_KEY, model, results, ...(real ? { real } : {}), ...(diag ? { diag } : {}), ...(bench ? { bench } : {}), ...(samples ? { samples } : {}) });
};
