// GET /api/stt-token?code=CLASSCODE -> {provider, token}
// Mints a short-lived AssemblyAI streaming token so the API key never reaches the browser.
// The class code keeps strangers from spending our credit.
const TOKEN_URL = "https://streaming.assemblyai.com/v3/token";

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") return res.status(405).json({ error: "method" });
  if (!process.env.ASSEMBLYAI_API_KEY || !process.env.CLASS_CODE) return res.status(500).json({ error: "not_configured" });
  const code = String((req.query && req.query.code) || "").trim().toLowerCase();
  if (code !== String(process.env.CLASS_CODE).trim().toLowerCase()) return res.status(401).json({ error: "code" });
  try {
    // 60 s to open the socket; a session may run 1 h. A hard level with real talk runs past 15 min,
    // and the client opens a new session with a new token if one ends anyway.
    const r = await fetch(`${TOKEN_URL}?expires_in_seconds=60&max_session_duration_seconds=3600`, {
      headers: { authorization: process.env.ASSEMBLYAI_API_KEY }
    });
    if (!r.ok) { console.error("stt-token", r.status, (await r.text()).slice(0, 300)); return res.status(502).json({ error: "stt_" + r.status }); }
    const j = await r.json();
    res.status(200).json({ provider: "assemblyai", token: j.token });
  } catch (e) { console.error("stt-token", e); res.status(502).json({ error: "stt" }); }
};
