// Ways through the subway: from anywhere to Emma, in minutes. The game never stores a right answer; it asks
// "from here, how soon can the pair still reach Emma?" before and after each choice.
//
// A place is one of:
//   street:<st>              outside a station, at its entrance
//   plat:<st>:<line>:<dir>   on the platform for one direction of one line
//   train:<st>:<route>:<dir> on a train standing at a station, doors open
//   emma                     with Emma
import { STATIONS, LINES, stopsOf, linesAt, complexOf, rideMin, walkMin, xferMin } from './net.js';

export const WAIT = 3;                 // an average wait for a train, minutes
const ENTER = 2, EXIT = 1, CROSS = 2;  // street to platform; platform to street; over to the other direction

// cut = things not running today: { routes: { '6': { at: 'gc', dir: 'down' } } } = going down, the 6 ends at gc
//       { lines: ['S'] } = no shuttle. waits = { 'plat:times:NQRW:down|Q': 12 } a longer wait for one route.
export function graph(cut = {}, waits = {}) {
  const E = new Map(), add = (a, b, m, how) => { if (!E.has(a)) E.set(a, []); E.get(a).push({ to: b, m, how }); };
  const off = (line) => (cut.lines || []).includes(line);
  for (const s of Object.values(STATIONS)) {
    const here = linesAt(s.key).filter(l => !off(l.line));
    for (const { line, routes } of here) for (const dir of ['down', 'up']) {
      const P = `plat:${s.key}:${line}:${dir}`, O = `plat:${s.key}:${line}:${dir === 'down' ? 'up' : 'down'}`;
      if (!s.off) add(`street:${s.key}`, P, ENTER, { kind: 'enter', line, dir });
      add(P, `street:${s.key}`, EXIT, { kind: 'exit' });
      add(P, O, CROSS, { kind: 'cross' });
      for (const r of routes) {
        const seq = runOf(line, r, dir, cut); const i = seq.indexOf(s.key);
        if (i < 0 || i === seq.length - 1) continue;          // the train ends here, or does not run here today
        add(P, `train:${s.key}:${r}:${dir}`, waits[`${P}|${r}`] ?? WAIT, { kind: 'board', route: r });
      }
      // changing inside the complex: to every other line's platforms
      if (!s.off) for (const o of complexOf(s.key)) for (const l2 of linesAt(o).filter(l => !off(l.line))) {
        if (o === s.key && l2.line === line) continue;
        for (const d2 of ['down', 'up']) add(P, `plat:${o}:${l2.line}:${d2}`, xferMin(s.key, o), { kind: 'change', line: l2.line, dir: d2, at: o });
      }
    }
    // on a train at s: ride on, or get off
    for (const { line, routes } of here) for (const r of routes) for (const dir of ['down', 'up']) {
      const seq = runOf(line, r, dir, cut), i = seq.indexOf(s.key); if (i < 0) continue;
      const T = `train:${s.key}:${r}:${dir}`;
      add(T, `plat:${s.key}:${line}:${dir}`, s.off ? 8 : 0.5, { kind: 'off' });   // off the map: never part of a good way
      if (i < seq.length - 1) add(T, `train:${seq[i + 1]}:${r}:${dir}`, rideMin(s.key, seq[i + 1]) + (STATIONS[seq[i + 1]].off && !s.off ? 30 : 0), { kind: 'ride' });   // the game stops them at the map's edge
    }
  }
  return E;
}
// the stops a route really makes today (a cut ends it early)
export function runOf(line, r, dir, cut = {}) {
  let seq = stopsOf(line, r, dir); const c = (cut.routes || {})[r];
  if (c && dir === c.dir) { const i = seq.indexOf(c.at); if (i >= 0) seq = seq.slice(0, i + 1); }
  return seq;
}

// minutes from every place to Emma (at map point `to`), and the next step on a fastest way
export function toEmma(E, to) {
  const R = new Map();   // reverse edges
  for (const [a, list] of E) for (const e of list) { if (!R.has(e.to)) R.set(e.to, []); R.get(e.to).push({ from: a, m: e.m }); }
  const dist = new Map(), next = new Map(), done = new Set();
  const q = [];   // a binary heap of [minutes, place]
  const up = i => { while (i) { const p = (i - 1) >> 1; if (q[p][0] <= q[i][0]) break; [q[p], q[i]] = [q[i], q[p]]; i = p; } };
  const down = i => { for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < q.length && q[l][0] < q[m][0]) m = l; if (r < q.length && q[r][0] < q[m][0]) m = r; if (m === i) break; [q[m], q[i]] = [q[i], q[m]]; i = m; } };
  const pop = () => { const t = q[0], last = q.pop(); if (q.length) { q[0] = last; down(0); } return t; };
  const push = (n, d, via) => { if (dist.has(n) && dist.get(n) <= d) return; dist.set(n, d); next.set(n, via); q.push([d, n]); up(q.length - 1); };
  for (const s of Object.values(STATIONS)) if (!s.off) push(`street:${s.key}`, exitWalk(s.key, to).m, 'emma');
  while (q.length) {
    const [d, n] = pop(); if (done.has(n) || d > dist.get(n)) continue; done.add(n);
    for (const { from, m } of R.get(n) || []) push(from, d + m, n);
  }
  return { dist, next, at: n => dist.get(n) ?? Infinity };
}
// the best exit of a station for a map point, and the walk
export function exitWalk(stKey, to) {
  let best = null;
  for (const [text, p] of STATIONS[stKey].ex || []) { const m = walkMin(p, to); if (!best || m < best.m) best = { text, m, at: p }; }
  return best || { text: '', m: Infinity };
}

// the fastest way from a place, as a list of steps, with what it took
export function bestPath(E, T, from) {
  const steps = []; let n = from, guard = 0;
  while (n !== 'emma' && guard++ < 200) {
    const nx = T.next.get(n); if (!nx) return null;
    const e = nx === 'emma' ? { to: 'emma', m: T.at(n), how: { kind: 'walk' } } : (E.get(n) || []).find(x => x.to === nx);
    steps.push({ from: n, ...e }); n = nx;
  }
  return steps;
}

// what a trip asks of the pair, measured on its fastest way
export function measure(E, T, start) {
  const P = bestPath(E, T, `street:${start}`); if (!P) return null;
  const legs = [];   // one per train ridden
  for (const s of P) {
    if (s.how.kind === 'board') legs.push({ route: s.how.route, at: s.from.split(':')[1], line: s.from.split(':')[2], dir: s.from.split(':')[3], stops: 0 });
    if (s.how.kind === 'ride') legs[legs.length - 1].stops++;
    if (s.how.kind === 'off') legs[legs.length - 1].off = s.from.split(':')[1];
  }
  const end = P[P.length - 1].from.split(':')[1];
  return { min: T.at(`street:${start}`), path: P, legs, changes: Math.max(0, legs.length - 1), stops: legs.reduce((a, l) => a + l.stops, 0), end };
}

// a list of choices judged: each option is the place it leads to (plus any minutes it costs on the way).
// ok = no worse than the best option by more than `tol` minutes
export function judge(T, opts, tol = 4) {
  const cost = opts.map(o => (o.to ? T.at(o.to) + (o.m || 0) : Infinity));
  const best = Math.min(...cost);
  return opts.map((o, i) => ({ ...o, min: cost[i], ok: Number.isFinite(cost[i]) && cost[i] <= best + tol, lost: cost[i] - best }));
}
