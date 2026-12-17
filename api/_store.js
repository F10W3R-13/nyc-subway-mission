// Team codes and saved results, kept in the project's private Vercel Blob store (env BLOB_READ_WRITE_TOKEN).
// The leading "_" keeps Vercel from deploying this file as a function.
//
//   classes/<classId>.json          {id, name, created, teams: [{n, code}]}
//   codes/<code>.json               {classId, n}           lookup for the game's code check
//   results/<classId>/<time>-<code>-<rand>.json            one finished trip with its AI report
//
// Everything is private: only the server (with the token) can read it, and only /api/teacher hands it out.
const crypto = require("crypto");

const ACCESS = { access: "private" };
const has = () => !!process.env.BLOB_READ_WRITE_TOKEN;
let sdk = null;
const blob = () => (sdk ||= require("@vercel/blob"));

async function putJSON(path, data) {
  await blob().put(path, JSON.stringify(data), { ...ACCESS, contentType: "application/json", addRandomSuffix: false, allowOverwrite: true });
}
async function getJSON(path, fresh) {
  const r = await blob().get(path, { ...ACCESS, useCache: !fresh });
  if (!r || r.statusCode !== 200 || !r.stream) return null;
  try { return JSON.parse(await new Response(r.stream).text()); } catch { return null; }
}
async function listAll(prefix) {
  const out = []; let cursor;
  do { const r = await blob().list({ prefix, cursor, limit: 1000 }); out.push(...r.blobs); cursor = r.hasMore ? r.cursor : null; } while (cursor);
  return out;
}
async function delPaths(paths) { for (let i = 0; i < paths.length; i += 100) await blob().del(paths.slice(i, i + 100)); }

// Codes students type: 4 digits, 1000-9999 (no leading zero, so nothing gets lost when typed or copied).
const newCode = () => String(1000 + crypto.randomInt(9000));
const normCode = s => String(s || "").trim().toLowerCase();
const okShape = c => /^[0-9]{4}$/.test(c);

// code -> {classId, n} or null. Cached per warm instance for a few minutes: the game checks the code on every AI call.
const cache = new Map(), TTL = 5 * 60 * 1000;
async function findTeam(code) {
  code = normCode(code);
  if (!has() || !okShape(code)) return null;
  const c = cache.get(code); if (c && Date.now() - c.t < TTL) return c.v;
  let v = null;
  try { v = await getJSON(`codes/${code}.json`); } catch (e) { console.error("store find", e && e.message); return c ? c.v : null; }
  v = v && v.classId ? { classId: v.classId, n: v.n, code } : null;
  cache.set(code, { v, t: Date.now() });
  return v;
}

// Is this a code the game accepts? The shared class code (env CLASS_CODE) still works; team codes also save results.
async function checkCode(code) {
  code = normCode(code);
  if (!code) return null;
  if (process.env.CLASS_CODE && code === normCode(process.env.CLASS_CODE)) return { kind: "class" };
  const t = await findTeam(code);
  return t ? { kind: "team", ...t } : null;
}

async function createClass(name, teams) {
  const id = new Date().toISOString().slice(0, 10).replace(/-/g, "") + "-" + crypto.randomBytes(3).toString("hex");
  const list = [];
  for (let n = 1; n <= teams; n++) {   // 9000 codes in all; classes are deleted after grading, so a free one is always near
    let code; do { code = newCode(); } while (list.some(t => t.code === code) || await getJSON(`codes/${code}.json`, true));
    list.push({ n, code });
  }
  const cls = { id, name, created: new Date().toISOString(), teams: list };
  for (const t of list) await putJSON(`codes/${t.code}.json`, { classId: id, n: t.n });
  await putJSON(`classes/${id}.json`, cls);
  return cls;
}
async function listClasses() {
  const bl = await listAll("classes/");
  const all = await Promise.all(bl.map(b => getJSON(b.pathname, true)));
  return all.filter(Boolean).sort((a, b) => (a.created < b.created ? 1 : -1));
}
async function getClass(id) { return /^[0-9a-f-]{8,40}$/.test(id) ? getJSON(`classes/${id}.json`, true) : null; }
async function listResults(classId) {
  const bl = await listAll(`results/${classId}/`);
  const all = await Promise.all(bl.map(b => getJSON(b.pathname, true)));
  return all.filter(Boolean).sort((a, b) => (a.at < b.at ? 1 : -1));
}
async function deleteClass(id) {
  const cls = await getClass(id); if (!cls) return false;
  const res = await listAll(`results/${id}/`);
  await delPaths([...res.map(b => b.pathname), ...cls.teams.map(t => `codes/${t.code}.json`), `classes/${id}.json`]);
  for (const t of cls.teams) cache.delete(t.code);
  return true;
}
async function saveResult(team, rec) {
  const at = new Date().toISOString();
  const path = `results/${team.classId}/${at.replace(/[:.]/g, "-")}-${team.code}-${crypto.randomBytes(3).toString("hex")}.json`;
  await putJSON(path, { at, team: team.n, code: team.code, ...rec });
}

module.exports = { putJSON, getJSON, has, checkCode, findTeam, createClass, listClasses, getClass, listResults, deleteClass, saveResult, normCode };
