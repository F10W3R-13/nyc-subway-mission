// A trip = where the pair starts, where Emma waits, and what goes wrong on the way. Levels are rules, not routes:
// each level says how much the fastest good way may ask of the pair, and a trip is drawn at random until it fits.
// The trip's number (like 3-1742) draws the same trip again.
import { STATIONS, LINES, MEET, linesAt, complexOf, walkMin } from './net.js';
import { graph, toEmma, measure, runOf, exitWalk, WAIT } from './route.js';

// what a trip may ask, per level. A range is [low, high]. Measured on the fastest good way once the trip's surprises
// have happened: changes = trains changed; stops = stations ridden through; traps = places where the obvious pick is
// wrong (a train on the right platform that skips your stop, an express that does not stop here, a twin station name
// near Emma); events = surprises on the way; slack = spare minutes before 3:00
export const RULES = [
  { n: 1, title: 'One ride', blurb: 'One train, a stop or two, no surprises.', changes: [0, 0], stops: [1, 2], traps: [0, 1], events: [0, 0], slack: 12 },
  { n: 2, title: 'Read the train', blurb: 'One train, but not every train on the platform is yours.', changes: [0, 0], stops: [2, 5], traps: [1, 9], events: [0, 1], eventChance: 0.4, slack: 8 },
  { n: 3, title: 'One change', blurb: 'Change trains once on the way.', changes: [1, 1], stops: [2, 6], traps: [1, 9], events: [0, 1], eventChance: 0.5, slack: 8 },
  { n: 4, title: 'Across town', blurb: 'At least one change, and something will go wrong.', changes: [1, 2], stops: [3, 9], traps: [2, 9], events: [1, 1], slack: 6 },
  { n: 5, title: 'Rush hour', blurb: 'Two surprises, more changes, and Emma may move.', changes: [1, 3], stops: [3, 10], traps: [2, 9], events: [2, 2], slack: 5, force: true },
];
export const levelRule = n => RULES[Math.max(1, Math.min(5, n)) - 1];

// small seeded random, so a trip number replays the same trip
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const pick = (r, a) => a[Math.floor(r() * a.length)];
const inR = (v, [a, b]) => v >= a && v <= b;

const BASE = graph();
const STARTS = Object.values(STATIONS).filter(s => !s.off && !['lex59', 'fifth59'].includes(s.key)).map(s => s.key);
const num = name => (name.match(/(\d+) St/) || [])[1];

// the traps on a trip's fastest way
export function traps(E, T, M, meet) {
  const out = [];
  for (const l of M.legs) {
    const L = LINES[l.line], others = L.routes.filter(r => r !== l.route);
    // a train on the same platform that does not take you where you get off
    const wrong = others.filter(r => { const s = runOf(l.line, r, l.dir); const i = s.indexOf(l.at), j = s.indexOf(l.off); return i >= 0 && (j < 0 || j < i); });
    if (wrong.length) out.push({ kind: 'wrongTrain', at: l.at, routes: wrong });
    // an express that runs through without stopping
    const pass = others.filter(r => !runOf(l.line, r, l.dir).includes(l.at) && runOf(l.line, r, l.dir).length);
    if (pass.length) out.push({ kind: 'passes', at: l.at, routes: pass });
  }
  // stations near Emma that share a name with the one to use (three 34 St stations, a "5 Av" station on 42 St)
  const end = STATIONS[M.end], n = num(end.name);
  const twins = Object.values(STATIONS).filter(s => !s.off && s.cx !== end.cx && ((n && num(s.name) === n) || (meet.addr.includes('5th') && s.key === 'fifth' && end.key !== 'fifth')));
  if (twins.length) out.push({ kind: 'twins', stations: twins.map(s => s.key) });
  return out;
}

// surprises that can really happen on this trip; each one still leaves a way to Emma
function eventPool(T, M, meet) {
  const pool = [], ok = (cut, waits) => { const E2 = graph(cut, waits), T2 = toEmma(E2, meet.at), m = T2.at(`street:${M.start}`); return m < M.min + 14 ? { E: E2, T: T2, m } : null; };
  for (const l of M.legs) {
    const L = LINES[l.line], reach = r => { const s = runOf(l.line, r, l.dir); const i = s.indexOf(l.at), j = s.indexOf(l.off); return i >= 0 && j > i; };
    const alt = L.routes.filter(r => r !== l.route && reach(r));
    // the train they want is delayed, and another route on the same platform also gets there
    if (alt.length) pool.push({ kind: 'delay', at: l.at, line: l.line, dir: l.dir, route: l.route, alt });
    // held in a station on the way, with a train across the platform that also goes there
    if (l.stops >= 2 && alt.length) pool.push({ kind: 'hold', line: l.line, dir: l.dir, route: l.route, alt });
    // a line not running today (the shuttle, the 7): only if there is still a good way without it
    if (L.shuttle || l.line === 'L7') { const c = { lines: [l.line] }; if (ok(c)) pool.push({ kind: 'lineOut', line: l.line, at: l.at, cut: c }); }
    // this train ends early ("last stop on this train"): everyone off; the next one comes in 8 minutes, or change
    if (l.stops >= 2) {
      const seq = runOf(l.line, l.route, l.dir), i = seq.indexOf(l.at), j = seq.indexOf(l.off);
      for (let k = i + 1; k < j; k++) { if (!STATIONS[seq[k]].all) continue; const w = { [`plat:${seq[k]}:${l.line}:${l.dir}|${l.route}`]: CUT_WAIT }; if (ok({}, w)) { pool.push({ kind: 'cut', line: l.line, route: l.route, dir: l.dir, at: seq[k], waits: w, end: true }); break; } }
    }
  }
  const end = STATIONS[M.end];
  if ((end.ex || []).length >= 3) pool.push({ kind: 'exitClosed', at: M.end, exit: exitWalk(M.end, meet.at).text });
  for (const m2 of Object.values(MEET)) { if (m2.key === meet.key) continue; const w = walkMin(meet.at, m2.at); if (w >= 2 && w <= 9) pool.push({ kind: 'emmaMoves', to: m2.key }); }
  return pool;
}
const merge = evs => { const c = { lines: [], routes: {} }; for (const e of evs) if (e.cut) { c.lines.push(...(e.cut.lines || [])); Object.assign(c.routes, e.cut.routes || {}); } return c; };
const mergeW = evs => Object.assign({}, ...evs.map(e => e.waits || {}));
export const CUT_WAIT = 8;

// every start and meeting place, measured once
let ALL = null;
function all() {
  if (ALL) return ALL; ALL = [];
  for (const meet of Object.values(MEET)) {
    const T = toEmma(BASE, meet.at);
    for (const start of STARTS) {
      const M = measure(BASE, T, start); if (!M || !Number.isFinite(M.min)) continue; M.start = start;
      if (complexOf(start).includes(M.end) || STATIONS[M.end].off || M.legs.some(l => STATIONS[l.at].off || STATIONS[l.off].off)) continue;
      if (exitWalk(start, meet.at).m < M.min + 3) continue;          // walking would be about as fast: not a subway trip
      ALL.push({ meet, start, T, M, traps: traps(BASE, T, M, meet) });
    }
  }
  return ALL;
}

// draw a trip for a level. seed: a number, or a trip code like "3-1742"
export function drawTrip(level, seed) {
  if (typeof seed === 'string' && /^\d-\d+$/.test(seed)) { level = +seed[0]; seed = +seed.slice(2); }
  if (seed == null) seed = Math.floor(Math.random() * 9000) + 1000;
  const R = levelRule(level), r = rng(seed * 7919 + level);
  const base = all().filter(c => c.M.changes <= R.changes[1] && inR(c.M.stops, [R.stops[0] - 1, R.stops[1]]) && inR(c.traps.length, R.traps));
  for (let tries = 0; tries < 300 && base.length; tries++) {
    const c = pick(r, base), { meet, start, M } = c;
    const nEv = R.events[0] + (R.events[1] > R.events[0] && r() < (R.eventChance ?? 0.5) ? 1 : 0);
    const pool = eventPool(c.T, M, meet).filter(e => level >= 5 || e.kind !== 'emmaMoves');
    const events = [];
    for (let k = 0; k < 20 && events.length < nEv; k++) { const e = pick(r, pool); if (e && !events.some(x => x.kind === e.kind)) events.push(e); }
    if (events.length < nEv) continue;
    if (R.force && !events.some(e => ['cut', 'lineOut', 'delay'].includes(e.kind))) continue;              // level 5: one surprise changes the way itself
    // the trip as it will really be played: measured after the surprises that change the way
    const cut = merge(events), E2 = graph(cut, mergeW(events)), T2 = toEmma(E2, meet.at), M2 = measure(E2, T2, start); if (!M2) continue;
    if (!inR(M2.changes, R.changes) || !inR(M2.stops, R.stops)) continue;
    return { code: `${level}-${seed}`, level, seed, start, meet: meet.key, end: M2.end, best: M2.min, changes: M2.changes, stops: M2.stops, legs: M2.legs, traps: c.traps, events, cut, slack: R.slack };
  }
  return null;
}
