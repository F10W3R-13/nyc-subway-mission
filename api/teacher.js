// POST /api/teacher {pin, action, ...} — the teacher page (/teacher.html).
//   classes                    -> {classes: [{id, name, created, teams: [{n, code}]}]}
//   create {name, teams}       -> {class}            makes one code per team
//   results {classId}          -> {class, results}   saved trips with AI reports, newest first
//   delete {classId}           -> {ok}               removes the class, its codes and every saved result
// Password: env TEACHER_PIN. Student words are only ever returned here, behind it.
const store = require("./_store");

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "method" });
  if (!process.env.TEACHER_PIN || !store.has()) return res.status(500).json({ error: "not_configured" });
  let b = req.body;
  if (typeof b === "string") { try { b = JSON.parse(b); } catch { b = null; } }
  if (!b || typeof b !== "object") return res.status(400).json({ error: "input" });
  if (String(b.pin || "") !== String(process.env.TEACHER_PIN)) return res.status(401).json({ error: "pin" });
  try {
    switch (b.action) {
      case "classes": return res.status(200).json({ classes: await store.listClasses() });
      case "create": {
        const name = String(b.name || "").replace(/[\u0000-\u001f<>]/g, " ").trim().slice(0, 60) || "Class";
        const teams = Math.round(+b.teams);
        if (!(teams >= 1 && teams <= 40)) return res.status(400).json({ error: "teams" });
        return res.status(200).json({ class: await store.createClass(name, teams) });
      }
      case "results": {
        const cls = await store.getClass(String(b.classId || ""));
        if (!cls) return res.status(404).json({ error: "class" });
        return res.status(200).json({ class: cls, results: await store.listResults(cls.id) });
      }
      case "delete": return res.status(200).json({ ok: await store.deleteClass(String(b.classId || "")) });
      default: return res.status(400).json({ error: "action" });
    }
  } catch (e) { console.error("teacher", b.action, e && e.message); res.status(502).json({ error: "store" }); }
};
