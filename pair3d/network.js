// Midtown subway network for the pair3d diorama (see SPEC.md).
// Real services and station names, simplified onto the diorama grid:
// avenues x ∈ {-9,-6,-3,0,3,6,9}, streets z = -3 + k·1.3334 (42nd St z=-3, 34th St z=5).
// Every ribbon is an axis-aligned polyline on avenues/streets; no two ribbons share a street segment.
//
// Grid compromises (the grid has no avenue between 7th and 6th, where Broadway runs):
// - 1/2/3 owns 7th Ave (x=-6) south of Times Sq, B/D/F/M owns 6th Ave (x=-3), so the N/Q/R/W leaves
//   Times Sq north to 44th St (z=-4.333), runs east to 5th Ave (x=0), down 5th to 36th St (z=3.667)
//   and west into Herald Sq, then down x=-3 to 28 St. Herald Sq therefore sits at 36th (z=3.667), not
//   34th, because x=0 is closed around the Empire State Building and 34th St at x=-6 is Penn Station.
// - The 42 St Shuttle has no free street into Times Sq (1/2/3 south, 7 east, N/Q/R/W north stub; west
//   ends at the A/C/E), so it is folded into the 7 (both run Times Sq ↔ Grand Central under 42nd).
// - 42 St–Bryant Pk and 5 Av are one complex here, at 6th Ave & 42nd (x=-3, z=-3): 7 ↔ B/D/F/M.
// - Times Sq ↔ 42 St–Port Authority is a free in-system transfer: modelled as a 3-minute walk link.
// - 4/5/6 north of Grand Central runs on Lexington, drawn on x=9 (3rd Ave) via 42nd, because Park Ave
//   (x=6) north of 42nd is the Grand Central / MetLife footprint.

const Z42 = -3, Z44 = -4.333, Z36 = 3.667, Z34 = 5, Z28 = 7.667, Z50 = -7;

export const STATIONS = {
  times:   { name: 'Times Sq–42 St', x: -6, z: Z42, lines: ['1', '2', '3', 'N', 'Q', 'R', 'W', '7', 'S'] },
  pa:      { name: '42 St–Port Authority', x: -9, z: Z42, lines: ['A', 'C', 'E'] },
  s50:     { name: '50 St', x: -9, z: Z50, lines: ['C', 'E'] },
  penn8:   { name: '34 St–Penn Station (8 Av)', x: -9, z: Z34, lines: ['A', 'C', 'E'], walkToGoal: 10 },
  penn7:   { name: '34 St–Penn Station (7 Av)', x: -6, z: Z34, lines: ['1', '2', '3'], walkToGoal: 7 },
  rock:    { name: '47–50 Sts–Rockefeller Ctr', x: -3, z: Z50, lines: ['B', 'D', 'F', 'M'] },
  bryant:  { name: '42 St–Bryant Pk / 5 Av', x: -3, z: Z42, lines: ['B', 'D', 'F', 'M', '7'] },
  herald:  { name: '34 St–Herald Sq', x: -3, z: Z36, lines: ['B', 'D', 'F', 'M', 'N', 'Q', 'R', 'W'], walkToGoal: 3 },
  s28bway: { name: '28 St (Broadway)', x: -3, z: Z28, lines: ['R', 'W'], walkToGoal: 6 },
  gc:      { name: 'Grand Central–42 St', x: 6, z: Z42, lines: ['4', '5', '6', '7', 'S'] },
  s51:     { name: '51 St', x: 9, z: Z50, lines: ['6'] },
  s33:     { name: '33 St', x: 6, z: Z34, lines: ['6'], walkToGoal: 4 },
  s28park: { name: '28 St (Park Av S)', x: 6, z: Z28, lines: ['6'], walkToGoal: 8 },
};

// mins[i] = ride minutes between stops[i] and stops[i+1]
export const LINES = [
  { id: 'ACE', label: 'A', services: ['A', 'C', 'E'], color: '#0039a6', ink: '#ffffff',
    stops: ['s50', 'pa', 'penn8'], mins: [2, 3],
    path: [[-9, Z50], [-9, Z42], [-9, Z34]] },
  { id: '123', label: '1', services: ['1', '2', '3'], color: '#ee352e', ink: '#ffffff',
    stops: ['times', 'penn7'], mins: [3],
    path: [[-6, Z42], [-6, Z34]] },
  { id: 'NQRW', label: 'N', services: ['N', 'Q', 'R', 'W'], color: '#fccc0a', ink: '#1a1a1a',
    stops: ['times', 'herald', 's28bway'], mins: [3, 2],
    // Broadway on the grid: up to 44th, east to 5th Ave, down 5th, west into Herald Sq, down 6th
    path: [[-6, Z42], [-6, Z44], [0, Z44], [0, Z36], [-3, Z36], [-3, Z28]] },
  { id: 'BDFM', label: 'B', services: ['B', 'D', 'F', 'M'], color: '#ff6319', ink: '#ffffff',
    stops: ['rock', 'bryant', 'herald'], mins: [2, 3],
    path: [[-3, Z50], [-3, Z42], [-3, Z36]] },
  { id: '7', label: '7', services: ['7', 'S'], color: '#b933ad', ink: '#ffffff',
    stops: ['times', 'bryant', 'gc'], mins: [2, 3],
    // 42nd St crosstown; the 42 St Shuttle (S) shares this ribbon (see note at top)
    path: [[-6, Z42], [-3, Z42], [6, Z42]] },
  { id: '456', label: '6', services: ['4', '5', '6'], color: '#00933c', ink: '#ffffff',
    stops: ['s51', 'gc', 's33', 's28park'], mins: [2, 3, 2],
    // Lexington (drawn on x=9) → along 42nd → Park Ave South (x=6)
    path: [[9, Z50], [9, Z42], [6, Z42], [6, Z34], [6, Z28]] },
];

// free walking transfers inside the system (not drawn as ribbons)
export const WALKS = [
  { a: 'times', b: 'pa', minutes: 3, name: 'Times Sq ↔ Port Authority passage' },
];

export const TRANSFER_MIN = 4;

export const MISSIONS = {
  empire: {
    id: 'empire', goal: 'Get to the Empire State Building', goalName: 'Empire State Building',
    goalPos: { x: 0, z: 5.67 }, start: 'times', seconds: 360,
    // stations within a walk of the goal: minutes on foot
    exits: { herald: 3, s33: 4, s28bway: 6, penn7: 7, s28park: 8, penn8: 10 },
    eventPool: [
      { kind: 'closeStation', target: 'herald', title: '34 St–Herald Sq is closed!', detail: 'Trains are not stopping at Herald Square.' },
      { kind: 'suspendLine', target: 'NQRW', title: 'No N, Q, R, W trains!', detail: 'The yellow line is not running right now.' },
      { kind: 'suspendLine', target: '7', title: 'The 7 and the Shuttle are down!', detail: 'There are no trains across 42nd Street.' },
      { kind: 'closeStation', target: 'gc', title: 'Grand Central is closed!', detail: 'Police closed Grand Central for a while.' },
      { kind: 'suspendLine', target: '123', title: 'No 1, 2, 3 trains!', detail: 'The red line has a signal problem.' },
      { kind: 'delay', target: 'BDFM', minutes: 10, title: 'Orange line delays!', detail: 'B, D, F, M trains are running 10 minutes late.' },
      { kind: 'closeStation', target: 'bryant', title: 'Bryant Park station is closed!', detail: 'You cannot change trains at 42 St–Bryant Park.' },
    ],
  },
};

// ---------- helpers ----------
const LINE = Object.fromEntries(LINES.map(l => [l.id, l]));

// blocked: array of station ids, line ids, or event objects {kind, target, minutes?}
function parseBlocked(blocked = []) {
  const st = new Set(), ln = new Set(), delay = {};
  for (const b of blocked || []) {
    if (typeof b === 'string') { if (STATIONS[b]) st.add(b); else if (LINE[b]) ln.add(b); continue; }
    if (!b || !b.target) continue;
    if (b.kind === 'closeStation') st.add(b.target);
    else if (b.kind === 'suspendLine') ln.add(b.target);
    else if (b.kind === 'delay') delay[b.target] = (delay[b.target] || 0) + (b.minutes || 10);
  }
  return { st, ln, delay };
}

// direct rides from a station: one entry per reachable stop on each line (not only the adjacent stop),
// plus walk links. [{to, line, minutes}]
export function neighbors(stationId, blocked) {
  const { st, ln, delay } = parseBlocked(blocked);
  const out = [];
  if (st.has(stationId)) return out;
  for (const l of LINES) {
    if (ln.has(l.id)) continue;
    const i = l.stops.indexOf(stationId);
    if (i < 0) continue;
    for (const dir of [-1, 1]) {
      let m = delay[l.id] || 0;
      for (let j = i + dir; j >= 0 && j < l.stops.length; j += dir) {
        m += l.mins[Math.min(j, j - dir)];
        if (!st.has(l.stops[j])) out.push({ to: l.stops[j], line: l.id, minutes: m });
      }
    }
  }
  for (const w of WALKS) {
    const to = w.a === stationId ? w.b : w.b === stationId ? w.a : null;
    if (to && !st.has(to)) out.push({ to, line: 'walk', minutes: w.minutes });
  }
  return out;
}

// All routes from `from` to any station in toSet (array, Set, or {id: walkMinutes}), up to 2 transfers
// (3 legs). A route ends at the first target station reached. Returns
// [{legs: [{line, from, to, minutes}], ride, transfers, walk, minutes, end}] sorted by total minutes
// (ride + TRANSFER_MIN per change + walk to the goal from the exit station).
export function routes(from, toSet, blocked) {
  const targets = toSet instanceof Set ? toSet : new Set(Array.isArray(toSet) ? toSet : Object.keys(toSet || {}));
  const walkOf = id => (toSet && !Array.isArray(toSet) && !(toSet instanceof Set) ? toSet[id] : STATIONS[id]?.walkToGoal) || 0;
  const { st } = parseBlocked(blocked);
  const found = [];
  if (st.has(from)) return found;
  const go = (at, legs, seen) => {
    if (legs.length && targets.has(at)) {
      const ride = legs.reduce((s, l) => s + l.minutes, 0), transfers = legs.length - 1, walk = walkOf(at);
      found.push({ legs, ride, transfers, walk, minutes: ride + transfers * TRANSFER_MIN + walk, end: at });
      return;
    }
    if (legs.length >= 3) return;
    const prev = legs[legs.length - 1];
    for (const n of neighbors(at, blocked)) {
      if (seen.has(n.to)) continue;
      if (prev && n.line === prev.line) continue;
      if (legs.some(l => l.line === n.line && l.line !== 'walk')) continue;
      // don't ride past a target station on the same leg
      if (n.line !== 'walk') {
        const l = LINE[n.line], i = l.stops.indexOf(at), j = l.stops.indexOf(n.to), d = Math.sign(j - i);
        let passes = false;
        for (let k = i + d; k !== j; k += d) if (targets.has(l.stops[k]) && !st.has(l.stops[k])) passes = true;
        if (passes) continue;
      }
      go(n.to, [...legs, { line: n.line, from: at, to: n.to, minutes: n.minutes }], new Set([...seen, n.to]));
    }
  };
  go(from, [], new Set([from]));
  return found.sort((a, b) => a.minutes - b.minutes || a.transfers - b.transfers);
}

export function describeNetwork(missionId = 'empire') {
  const M = MISSIONS[missionId];
  const nm = id => STATIONS[id].name;
  const lines = LINES.map(l => `${l.id} (${l.services.join('/')}): ${l.stops.map(nm).join(' – ')}`);
  const walks = WALKS.map(w => `walk ${nm(w.a)} ↔ ${nm(w.b)} ${w.minutes} min`);
  const exits = Object.entries(M.exits).map(([id, m]) => `${id}=${nm(id)} ${m} min`);
  const ids = Object.entries(STATIONS).map(([id, s]) => `${id}=${s.name}`);
  return [
    `Midtown Manhattan subway. Start: ${nm(M.start)}. Goal: ${M.goalName}.`,
    `Lines (stop order, ~2-3 min per stop, ${TRANSFER_MIN} min to change):`,
    ...lines.map(s => '- ' + s),
    `Transfers: Times Sq (1/2/3, N/Q/R/W, 7, S), Bryant Pk (7, B/D/F/M), Herald Sq (N/Q/R/W, B/D/F/M), Grand Central (7, S, 4/5/6); ${walks.join('; ')}.`,
    `Walk to goal from: ${exits.join(', ')}.`,
    `Station ids: ${ids.join(', ')}.`,
  ].join('\n');
}
