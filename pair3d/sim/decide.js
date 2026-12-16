// The decisions of one trip, made from the subway facts (net.js) and judged by the way to Emma (route.js).
// Nothing here stores a right answer: each option names the place it leads to, and the game asks route.js which
// options still get the pair to Emma in good time when the decision comes up.
import { STATIONS, LINES, MEET, AVE, bway, stopsOf, linesAt, complexOf, walkMin } from './net.js';
import { runOf, exitWalk } from './route.js';
import { routesRe } from './plan.js';
import { D } from './mission.js';
import { BETWEEN } from './plan.js';
import { intro as paIntro, arrive as paArrive } from './pa-say.js';
// the announcement of the train on the wrong-way platform: the same words as every other train, so it has a recording
function upPA(st, line, route, dir) {
  const run = runOf(line, route, dir), nx = run[run.indexOf(st) + 1];
  return nx ? paIntro(route, line, dir, nx) : paArrive(st, route, true);
}

const reg = d => (D[d.id] = d);
const join = rs => rs.join(' ');
const said = rs => (rs.length > 1 ? rs.join(', ') : rs[0] + ' train');
const WORD = { 1: 'one', 2: 'two', 3: 'three', 4: 'four', 5: 'five', 6: 'six', 7: 'seven' };
const sayR = r => WORD[r] || r;
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const other = d => (d === 'down' ? 'up' : 'down');
const mosaic = n => n.replace(/–.*$/, '').replace(/\bSt\b/, 'STREET').replace(/\bSq\b/, 'SQUARE').replace(/\bAv\b/, 'AVENUE').toUpperCase();
// how a station is said, for matching what the players said (its words that are not numbers or "St")
const ORD = n => `\\b${n}(?:st|nd|rd|th)?`;
const AVE_WORD = { 5: 'fifth', 6: 'sixth', 7: 'seventh', 8: 'eighth', 9: 'ninth', 10: 'tenth' };
export function stationRe(k) {
  const s = STATIONS[k], words = s.name.split(/[–\/\s]+/).filter(w => w.length > 2 && !/^(st|sts|av|sq|ctr)$/i.test(w) && !/^\d/.test(w));
  const alts = words.map(esc);
  if (!words.length) {   // "23 St", "5 Av": the number, then street or avenue; "5 Av/59 St" needs both said
    const parts = [...s.name.matchAll(/(\d+)\s*(St|Av)\b/g)].map(([, n, kind]) => (kind === 'St' ? `${ORD(n)}\\s*(?:st|street)\\b` : `(?:${ORD(n)}|\\b${AVE_WORD[n] || n})\\s*(?:av|ave|avenue)\\b`));
    if (parts.length) alts.push(parts.length === 1 ? parts[0] : '^' + parts.map(x => `(?=.*(?:${x}))`).join('') + '.*');
  }
  return new RegExp(alts.join('|') || '$^', 'i');
}
// what tells one of several same-named stations apart: its avenue (or Broadway) and its trains ("23 St on 6 Av", "the F at 23 St")
function qualRe(k) {
  const s = STATIONS[k], onB = Math.abs(bway(57 - (s.y - 110) / 38.8) - s.x) < 30, ave = !onB && Object.entries(AVE).find(([, x]) => Math.abs(x - s.x) < 40);
  const alts = linesAt(k).flatMap(l => l.routes).map(r => `\\b${r}\\s*(?:train|line)s?\\b|\\bthe ${r}\\b`);
  if (ave) { const n = (ave[0].match(/^(\d+)/) || [])[1]; alts.push(n ? `(?:${ORD(n)}|\\b${AVE_WORD[n] || n})\\s*(?:av|ave|avenue)\\b` : esc(ave[0].replace(/ Av$/, ''))); }
  else { const n = 57 - (s.y - 110) / 38.8; if (Math.abs(bway(n) - s.x) < 30) alts.push('broadway'); }
  return alts.join('|');
}
// map options for stations that share a name: saying just the name means the one nearest Emma; another one needs its avenue or a train
function nameOptions(list, walk) {
  const by = {}; for (const s of list) (by[s.name] ||= []).push(s.key);
  const re = {};
  for (const keys of Object.values(by)) {
    const base = stationRe(keys[0]).source;
    if (keys.length === 1) { re[keys[0]] = new RegExp(base, 'i'); continue; }
    keys.sort((a, b) => walk[a] - walk[b]);
    const q = Object.fromEntries(keys.map(k => [k, qualRe(k)]));
    keys.forEach((k, i) => {
      const others = keys.filter(x => x !== k).map(x => q[x]).join('|');
      re[k] = i === 0 ? new RegExp(`^(?!.*(?:${others}))(?=.*(?:${base})).*|^(?=.*(?:${base}))(?=.*(?:${q[k]})).*`, 'i') : new RegExp(`^(?=.*(?:${base}))(?=.*(?:${q[k]})).*`, 'i');
    });
  }
  return re;
}

// ---------- the platform a line has at a station, dressed for one trip ----------
// main = the direction of the island the stairs lead to first (the other one is "the wrong platform")
export function platformDef(st, line, main, r = Math.random, trap = null) {
  const S = STATIONS[st], L = LINES[line], here = linesAt(st).find(l => l.line === line).routes;
  const tracks = dir => {
    const ex = L.routes.filter(q => L.route[q].ex), lc = L.routes.filter(q => !L.route[q].ex);
    const stopsHere = q => runOf(line, q, dir).includes(st) && runOf(line, q, dir).indexOf(st) < runOf(line, q, dir).length - 1;
    const pickOf = (list, prefer) => { const ok = list.filter(stopsHere); const p = prefer && prefer.filter(q => ok.includes(q)); return (p && p.length ? p : ok.length ? ok : list)[Math.floor(r() * (p && p.length ? p : ok.length ? ok : list).length)]; };
    const want = trap && trap.dir === dir ? trap.routes : null;
    const exR = ex.length ? pickOf(ex, want) : pickOf(lc, null), lcR = lc.length ? pickOf(lc, want) : exR;
    const mk = (q, sub) => ({ route: q, dest: L.route[q].to[dir === 'down' ? 0 : 1], sub, pass: !stopsHere(q) });
    return { ex: mk(exR, ex.length ? 'Express' : 'Local'), lc: mk(lcR, 'Local'), exRoutes: ex.length ? ex : [exR], lcRoutes: lc.length ? lc.filter(q => here.includes(q)) : [lcR] };
  };
  const M = tracks(main), O = tracks(other(main));
  const next = (q, dir) => { const s = runOf(line, q, dir); const i = s.indexOf(st); return s[i + 1] ? STATIONS[s[i + 1]].name : ''; };
  const every = (q, dir) => { const s = runOf(line, q, dir); const i = s.indexOf(st); return s.slice(i + 1, i + 4).map(k => STATIONS[k].name.replace(/–.*$/, '')).join(' · '); };
  const m1 = 1 + Math.floor(r() * 3), m2 = m1 + 2 + Math.floor(r() * 3);
  const clock = M.ex.route === M.lc.route ? [{ r: M.lc.route, d: M.lc.dest, m: m1 }, { r: M.lc.route, d: M.lc.dest, m: m2 + 3 }]
    : M.ex.pass ? [{ r: M.lc.route, d: M.lc.dest, m: m1 }, { r: M.lc.route, d: M.lc.dest, m: m2 + 3 }]
    : r() < 0.5 ? [{ r: M.ex.route, d: M.ex.dest, m: m1 }, { r: M.lc.route, d: M.lc.dest, m: m2 }] : [{ r: M.lc.route, d: M.lc.dest, m: m1 }, { r: M.ex.route, d: M.ex.dest, m: m2 }];
  const corner = ((S.ex || [])[0]?.[0] || '').split(' & ');
  // the second entrance on the street: another line here, or the next station along the street
  const near = complexOf(st).flatMap(k => linesAt(k).filter(l => l.line !== line).map(l => ({ label: STATIONS[k].name, routes: l.routes, st: k, line: l.line })));
  const close = Object.values(STATIONS).filter(s => !s.off && s.cx !== S.cx && walkMin([s.x, s.y], [S.x, S.y]) < 6).map(s => ({ label: s.name, routes: linesAt(s.key)[0].routes, st: s.key, line: linesAt(s.key)[0].line }));
  const o2 = near[0] || close[0] || { label: S.name, routes: here, only: `${LINES[line].dir[other(main)]} only`, st, line, dir: other(main) };
  const upNext = next(O.lc.route, other(main));
  return {
    key: `${st}|${line}|${main}`, map: st, st, line, main, name: S.name, mosaic: mosaic(S.name), routes: here, band: L.band, streets: corner.length > 1 ? corner : [S.name, ''],
    exRoutes: M.ex.pass ? M.exRoutes : M.exRoutes.filter(q => here.includes(q)), exText: M.ex.pass ? 'Express · these trains do not stop here' : 'Next stop ' + next(M.ex.route, main),
    lcRoutes: M.lcRoutes, lcText: 'Every stop · ' + every(M.lc.route, main), expressNext: next(M.ex.route, main), localStops: every(M.lc.route, main),
    downName: L.dir[main], upName: L.dir[other(main)], other: o2,
    up: upPA(st, line, O.lc.route, other(main)), upNext,
    kind: `${st}|${line}|${main}`, T: { ex: M.ex, lc: M.lc, upEx: { ...O.ex, sub: 'Uptown' }, upLc: { ...O.lc, sub: 'Uptown' }, clock },
  };
}
// "a Coney Island–bound Q express train"
export function aTrain(route, dest, sub, line) {
  if (LINES[line] && LINES[line].shuttle) return `the shuttle to ${dest}`;
  return `${/^[AEIOU8]/.test(dest) ? 'an' : 'a'} ${dest}–bound ${route} ${sub.toLowerCase()} train`;
}

// ---------- decisions ----------
// on the paper map: which station is closest to Emma? Every station is an option; close ones are fine.
export function mapD(start, meet) {
  const M = MEET[meet];
  const walk = Object.fromEntries(Object.values(STATIONS).filter(s => !s.off).map(s => [s.key, exitWalk(s.key, M.at).m]));
  const best = Math.min(...Object.values(walk));
  const onMap = Object.values(STATIONS).filter(s => !s.off && s.mapName !== ''), nre = nameOptions(onMap, walk);
  const same = n => onMap.filter(s => s.name === n).length > 1;   // five '23 St': say which one
  const opts = onMap.map(s => ({ id: s.key, label: same(s.name) ? `${s.name} (${linesAt(s.key).flatMap(l => l.routes).join(' ')})` : s.name, keys: [s.name], re: nre[s.key], walk: walk[s.key], ok: walk[s.key] <= best + 2.5 }));
  return reg({
    id: `map_${start}_${meet}`, step: 1, title: 'Which station is closest to Emma?', guide: 'Find where Emma is. Plan a way there.', light: false,
    situation: `The players look at a paper subway map of Midtown Manhattan. They are at ${STATIONS[start].name}. Their friend Emma waits at ${M.addr}, the corner of ${M.corner}. They must pick the station to ride to. Stations closest to Emma: ${opts.filter(o => o.ok).map(o => o.label).join(', ')}.`,
    question: 'Which station is closest to Emma?', options: opts, stations: Object.fromEntries(opts.map(o => [o.id, o.id])),
    stuck: 'Read Emma’s text again. Then find that corner on the map.',
    demo: { good: [['A', `Emma is at ${M.corner}. Where is that on the map?`, 3.0], ['B', `Here. ${opts.filter(o => o.ok).sort((a, b) => a.walk - b.walk)[0].label} is the closest station.`, 3.4], ['A', 'Okay, let\'s go there.', 2.0]],
      oops: [['A', `How about ${opts.filter(o => !o.ok)[0].label}?`, 2.4], ['B', 'Okay.', 1.4], ['B', `No, that is far. ${opts.filter(o => o.ok).sort((a, b) => a.walk - b.walk)[0].label} is closer.`, 3.2], ['A', 'You\'re right.', 1.6]] },
  });
}
// Emma's reply to a station far from her
export const emmaFar = (k, meet) => { const m = Math.round(exitWalk(k, MEET[meet].at).m); return `${STATIONS[k].name}? That's about ${m} minutes on foot from me. Is there one closer to ${MEET[meet].corner}?`; };

export function entranceD(B) {
  const s = B.def, O = s.other, R = s.routes;
  return reg({
    id: 'entrance_' + s.key, step: 2, title: 'Which entrance do you need?', guide: 'Find the right way down.',
    situation: `The players stand on the street at ${s.name}. There are two subway entrances. One sign says "${s.name} ${join(R)}". The other, a block away, says "${O.label} ${join(O.routes)}${O.only ? ' (' + O.only + ')' : ''}". They must choose the entrance for their first train.`,
    question: 'Which entrance do you need?',
    options: [
      { id: 'main', label: `the ${join(R)} entrance`, keys: R, re: routesRe(R, 'this (one|entrance)|near(er|est)? (one|entrance)') },
      { id: 'other', label: `the ${O.label} ${join(O.routes)} entrance`, keys: O.routes, re: routesRe(O.routes, 'that (one|entrance)|other (one|entrance)|far (one|entrance)') },
    ],
    go: { main: ['ent', 'pyl'], other: ['e2'] }, stuck: 'Each entrance has its own sign. Read both, then check your map.',
    demo: { good: [['B', 'Which train do we take first?', 2.4], ['A', `The map says the ${said(R)} from here.`, 3.0], ['B', `This entrance says ${said(R)}. Let's use this one.`, 3.4], ['A', 'Sounds good.', 1.8]],
      oops: [['A', `How about that entrance? The ${said(O.routes)}.`, 3.0], ['B', 'Okay.', 1.6]] },
  });
}
export function entranceBackD(B) {
  const s = B.def, O = s.other;
  return reg({
    id: 'entranceBack_' + s.key, step: 2, title: 'Is this the right entrance?', light: true, guide: 'Check the sign. Is this your entrance?',
    situation: `The players walked to the other entrance. Its sign says "${O.label} ${join(O.routes)}". They planned the ${join(s.routes)}. They should decide whether this is right or go back.`,
    question: 'Is this the right entrance?',
    options: [{ id: 'back', label: `go back to the ${join(s.routes)} entrance`, keys: ['back'], re: /\bback\b|wrong|other (one|entrance)|not (the )?(right|ours)|mistake/i }],
    btn: [{ o: 'back', label: 'Go back' }], stuck: 'Compare this sign with the lines on your map.',
    demo: { oops: [['B', `Wait. This sign says ${said(O.routes)}. That is wrong.`, 3.0], ['A', 'You\'re right. Let\'s go back.', 2.4]] },
  });
}
const DIR_RE = {
  'Downtown & Brooklyn': /down\s?town|brooklyn|\bsouth\b/i, 'Uptown & Queens': /up\s?town|queens|\bnorth\b/i, 'Uptown & The Bronx': /up\s?town|bronx|\bnorth\b/i,
  'To 34 St–Hudson Yards': /hudson|\bwest\b|times/i, 'To Flushing · Queens': /flushing|queens|\beast\b|grand central/i, 'To Times Sq': /times/i, 'To Grand Central': /grand central/i,
};
export function stairsD(B) {
  const s = B.def, dn = s.downName, up = s.upName;
  return reg({
    id: 'stairs_' + s.key, step: 4, title: 'Which stairs go to your train?', guide: 'Find the stairs to your platform.',
    situation: `The players are inside ${s.name} station. Two stairways lead to two platforms of the ${join(s.routes)}. One sign says "${dn}", the other "${up}". They must choose the platform going the right way for their trip.`,
    question: 'Which stairs go to your train?',
    options: [{ id: 'main', label: `the ${dn} stairs`, keys: [dn], re: DIR_RE[dn] || /$^/ }, { id: 'other', label: `the ${up} stairs`, keys: [up], re: DIR_RE[up] || /$^/ }],
    go: { main: ['sDown'], other: ['sUp'] }, stuck: 'Where are you now, and where is Emma? Check the map: up is north.',
    demo: { good: [['B', 'Which way do we go?', 2.0], ['A', `Emma is that way on the map. ${dn}.`, 3.2], ['B', `Okay, ${dn}. Let's take those stairs.`, 3.0]],
      oops: [['B', `I see two signs. ${dn} and ${up}.`, 2.6], ['A', `Maybe ${up}?`, 2.0], ['B', 'Okay, let\'s try it.', 2.0]] },
  });
}
export function wrongPlatformD(B) {
  const s = B.def;
  return reg({
    ...D.wrongPlatform, id: 'wrongPlatform_' + s.key,
    situation: `The players went down to the ${s.upName} platform at ${s.name}. A train is arriving; its next stop is ${s.upNext}. They should decide whether this is their direction, or go back up to the other platform.`,
    demo: { oops: [['A', `Wait. This sign says ${s.upName}.`, 2.8], ['B', 'Oh no, this is the wrong way.', 2.4], ['A', 'Let\'s go back up.', 2.2]] },
  });
}
const BACK = { id: 'back', label: 'go back up to the station hall', keys: ['back'], re: /\bgo back\b|back up(stairs)?|\bupstairs\b/i };
export function trainD(B, delay = null) {
  const s = B.def, T = B.T, ex = T.ex, lc = T.lc, same = ex.route === lc.route;
  const clock = T.clock.map(c => `${c.r} in ${c.m} min`).join(', ');
  const exO = { id: 'ex', label: `the ${ex.route} ${ex.sub.toLowerCase()}`, keys: [ex.route, 'express'], re: routesRe([ex.route], 'express') };
  const lcO = { id: 'lc', label: LINES[s.line].shuttle ? 'the shuttle' : `the ${lc.route} local`, keys: [lc.route, 'local'], re: routesRe([lc.route], 'local') };
  return reg({
    id: 'train_' + s.key + (delay ? '_d' : ''), step: 4, title: delay ? `The ${ex.route} is delayed. What now?` : 'Which train will you take?', guide: delay ? 'The plan just changed. Decide what to do.' : 'Decide which train to take.',
    question: 'Which train will you take?', go: { ex: ['ex'], lc: ['lc'] }, btn: [{ o: 'back', label: 'Go back upstairs' }], options: same ? [lcO, BACK] : [exO, lcO, BACK],
    situation: `The players are on the ${s.downName} platform at ${s.name}. ${same ? `Both tracks have ${lc.route} trains.` : `The express track has the ${join(s.exRoutes)} (${s.exText}). The local track has the ${join(s.lcRoutes)} (${s.lcText}).`} The countdown clock shows ${clock}.${delay ? ` An announcement just said the ${delay} is delayed.` : ''} They must choose which train to take, or go back up.`,
    stuck: 'Read the line under each sign. Which trains stop where you want to go?',
    demo: { good: [['A', 'Which train goes where we need?', 2.4], ['B', 'Read the signs. This one stops there.', 2.8], ['A', 'Okay, let\'s take it.', 2.0]], oops: [['A', 'Let\'s take the first train.', 2.4], ['B', 'Okay.', 1.4]] },
  });
}
export function getOffD(ride, S, i) {
  const st = STATIONS[S];
  return reg({
    ...D.getOff, id: `getOff_${ride.route}_${ride.dir}_${S}`, btn: [{ o: 'off', label: 'Get off at the next stop' }, { o: 'stay', label: 'Stay on' }],
    options: [{ ...D.getOff.options[0], label: `get off at the next stop, ${st.name}`, re: new RegExp(D.getOff.options[0].re.source + '|' + stationRe(S).source, 'i') }, D.getOff.options[1]],
    situation: `The players ride ${aTrain(ride.route, ride.dest, ride.sub, ride.line)} from ${ride.from}. The train is arriving at ${st.name}. Emma waits at ${ride.corner}. They must decide whether to get off at this stop (to walk to Emma or to change trains) or stay on.`,
    demo: { good: [['A', `The next stop is ${st.name}.`, 2.6], ['B', 'Is that our stop?', 1.8], ['A', 'Let\'s check the map.', 2.0]], oops: [['A', 'Let\'s stay on.', 2.0], ['B', 'Okay.', 1.4]] },
  });
}
export function betweenD(st, line, walk, backTo, wait = 5) {
  const opts = [BETWEEN.options[0], { id: 'back', label: `cross over and ride back${backTo ? ' toward ' + STATIONS[backTo].name : ''}`, keys: ['back', 'other side'], re: /\b(back|other side|other platform|cross|opposite)\b/i }, BETWEEN.options[1]];
  return reg({
    ...BETWEEN, id: `between_${st}_${line}`, options: opts,
    btn: [{ o: 'wait', label: 'Wait for the next train' }, { o: 'back', label: 'Ride back' }, { o: 'walk', label: 'Go up and walk' }],
    situation: `The players got off at ${STATIONS[st].name}. It is not where they wanted. The countdown clock shows the next train in ${wait} minutes. They can wait for the next train going the same way, cross to the other platform and ride back, or go up to the street and walk to Emma, which takes about ${Math.round(walk)} minutes.`,
  });
}
// a transfer hall: one way per other line in the complex, and the exits up to the street
export function hallDef(st, fromLine, waitRoute = null) {
  const S = STATIONS[st], ways = [];
  if (waitRoute) ways.push({ id: 'wait', text: `Wait for the next ${waitRoute}`, routes: [waitRoute], wait: true, re: /\bwait\b|next (train|one)|stay here/i });
  for (const k of complexOf(st)) for (const l of linesAt(k)) {
    if (k === st && l.line === fromLine) continue;
    const L = LINES[l.line];
    ways.push({ id: `${k}|${l.line}`, st: k, line: l.line, text: L.ew ? `${L.dir.down.replace('To ', '')} · ${L.dir.up.replace('To ', '')}` : (k !== st ? STATIONS[k].name : 'Uptown & Downtown'), routes: l.routes, re: routesRe(l.routes, L.shuttle ? 'shuttle' : '') });
  }
  ways.push({ id: 'exit', text: `Exit · ${(S.ex || [[S.name]])[0][0]}`, exit: true, re: /\bexit\b|street|outside|stairs up|go up/i });
  const slots = {}; const order = [3, 0, 4, 1]; let i = 0;
  for (const w of ways) slots[w.id] = w.exit ? 2 : order[i++];
  return { key: `hall_${st}_${fromLine}${waitRoute ? '_w' : ''}`, name: S.name, band: LINES[fromLine].band, mosaic: mosaic(S.name), from: `the ${join(linesAt(st).find(l => l.line === fromLine)?.routes || [])}`, ways: ways.filter(w => slots[w.id] !== undefined), slots };
}
export function hallD(H, notice = '') {
  return reg({
    id: H.key, step: 4, title: 'Which way now?', guide: 'Find the way to your next train, or the way out.',
    situation: `The players got off ${H.from} at ${H.name}. They stand in a hall with signs over each way: ${H.ways.map(w => `"${w.routes ? join(w.routes) + ' · ' : ''}${w.text}"`).join(', ')}.${notice ? ' ' + notice : ''} They must choose a way: another train, or out to the street.`,
    question: 'Which way now?',
    options: H.ways.map(w => ({ id: w.id, label: `follow the ${w.routes ? join(w.routes) + ' ' : ''}${w.text} sign`, keys: w.routes || [w.text], re: w.re })),
    go: Object.fromEntries(H.ways.map(w => [w.id, ['w_' + w.id]])), stuck: 'Which line on your map goes where you need? Or is Emma close enough to walk?',
    demo: { good: [['A', 'Where do we go now?', 2.0], ['B', 'Look at the signs. That one.', 2.4], ['A', 'Okay.', 1.4]], oops: [['A', 'How about that sign?', 2.0], ['B', 'Okay.', 1.4]] },
  });
}
// the exits of the last station; closed = the exit closed today
export function exitD(st, meet, closed = null) {
  const S = STATIONS[st], M = MEET[meet];
  const opts = S.ex.slice(0, 3).map(([t], i) => ({ id: 'x' + i, label: `the ${t} exit`, keys: t.split(' & '), re: new RegExp(t.split(' & ').map(w => esc(w.replace(/^[WE] /, ''))).join('|'), 'i'), text: t }));
  return reg({
    id: `exit_${st}_${meet}${closed ? '_c' : ''}`, step: 6, title: 'Which exit is closest to Emma?', guide: 'Find the exit closest to Emma.',
    situation: `The players got off at ${S.name}. Exit signs: ${opts.map(o => `"Exit: ${o.text}"`).join(', ')}.${closed ? ` A notice says the ${closed} exit is closed today.` : ''} Emma waits at ${M.corner}. They must choose an exit.`,
    question: 'Which exit is closest to Emma?', options: opts, go: Object.fromEntries(opts.map((o, i) => [o.id, ['exit' + i]])),
    stuck: closed ? 'Read the notice on the exit sign.' : 'Open Emma’s text again. Then read the exit signs.',
    demo: { good: [['B', 'Which street is Emma on?', 2.2], ['A', `${M.corner}.`, 2.2], ['B', 'Then this exit is closest.', 2.2]], oops: [['A', 'Let\'s take this exit.', 2.0], ['B', 'Okay.', 1.4]] },
  });
}
export function lostD(from, meet) {
  const M = MEET[meet];
  return reg({ ...D.lost, id: `lost_${meet}`, situation: `The players came up at ${from}. Emma is not there: she waits at ${M.corner}. They should say where they need to walk.`,
    options: [{ id: 'walk', label: `walk to ${M.corner}`, keys: ['walk'], re: /walk|block|go (to|there)|find|north|south|east|west/i }] });
}
export { other };
