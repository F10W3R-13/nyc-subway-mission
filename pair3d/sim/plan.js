// The decisions of one level, made from the level's plan: the same kinds of choice (entrance, stairs, train, hall,
// get off, exit) with the names, lines and clues of the stations on that trip. Every decision is registered in D by id,
// so the director, the demo and the report find it like the hand-written ones.
import { D, SDEF, TRAINS, HALLS, MISSION } from './mission.js';

const n34 = '(?:34|thirty[- ]?four)(?:th)?';
const WORD = { 1: 'one', 2: 'two', 3: 'three', 4: 'four', 5: 'five', 6: 'six', 7: 'seven' };
// "the N Q R W", "the 4, 5 and 6", "the 1 train": two or more of these names in a row, or one with "train"/"line"
export function routesRe(rs, extra = '') {
  const alt = rs.map(r => r.toLowerCase() + (WORD[r] ? '|' + WORD[r] : '')).join('|');
  const many = rs.length > 1 ? `\\b(${alt})\\b(?:[\\s,]*(?:and\\s+)?\\b(${alt})\\b)+|` : '';
  return new RegExp(`${many}\\b(${alt}) (train|line)s?\\b${extra ? '|' + extra : ''}`, 'i');
}
const said = rs => (rs.length > 1 ? rs.join(', ') : rs[0] + ' train');
const nth = n => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th'));
const add = d => (D[d.id] = d);

export function entranceFor(key) {
  if (key === 's57') return { entrance: D.entrance, back: D.entranceBack, right: 'nqrw' };
  const s = SDEF[key], R = s.routes || ['N', 'Q', 'R', 'W'], O = s.other;
  const oSign = `${O.label} ${O.routes.join(' ')}${O.only ? ' · ' + O.only : ''}`, oName = O.only ? `the ${O.only.toLowerCase()} entrance` : `the ${O.label} ${O.routes.join(' ')} entrance`;
  const entrance = add({
    id: 'entrance_' + key, step: 2, title: 'Which entrance do you need?', guide: 'Find the right way down.',
    situation: `The players stand on the street at ${s.name}. There are two subway entrances. One sign says "${s.name} ${R.join(' ')}". The other, a block away, says "${oSign}". For their trip they first need the ${R.join(' ')} trains here${O.only ? ', going downtown (south), so an uptown-only entrance is wrong' : ''}. They must choose an entrance.`,
    question: 'Which entrance do you need?',
    options: [
      { id: 'main', label: `the ${R.join(' ')} entrance`, keys: R, re: routesRe(R, 'this (one|entrance)|near(er|est)? (one|entrance)') },
      { id: 'other', label: oName, keys: O.only ? ['uptown'] : O.routes, re: O.only ? /uptown|that (one|entrance)|other (one|entrance)|far (one|entrance)/i : routesRe(O.routes, 'that (one|entrance)|other (one|entrance)|far (one|entrance)') },
    ],
    go: { main: ['ent', 'pyl'], other: ['e2'] }, stuck: 'Each entrance has its own sign. Read both, then check your map.',
    demo: {
      good: [['B', `Which train do we take first?`, 2.4], ['A', `The map says the ${said(R)} from here.`, 3.0], ['B', `This entrance says ${said(R)}. Let's use this one.`, 3.4], ['A', 'Sounds good.', 1.8]],
      oops: [['A', O.only ? 'How about that entrance over there?' : `How about that entrance? The ${said(O.routes)} train.`, 3.0], ['B', 'Okay.', 1.6]],
    },
  });
  const back = add({
    id: 'entranceBack_' + key, step: 2, title: 'Is this the right entrance?', light: true, guide: 'Check the sign. Is this your entrance?',
    situation: `The players walked to the other entrance. Its sign says "${oSign}". They need the ${R.join(' ')} trains${O.only ? ' going downtown' : ''}. They should notice and go back to the ${s.name} entrance.`,
    question: 'Is this the right entrance?',
    options: [{ id: 'back', label: `go back to the ${R.join(' ')} entrance`, keys: ['back'], re: /\bback\b|wrong|other (one|entrance)|not (the )?(right|ours)|mistake/i }],
    btn: [{ o: 'back', label: 'Go back' }], stuck: 'Compare this sign with the lines on your map.',
    demo: { oops: [['B', O.only ? `Wait. This sign says ${O.only.toLowerCase()}. We need downtown.` : `Wait. This sign says ${said(O.routes)}. That is wrong.`, 3.0], ['A', `You're right. Let's go back.`, 2.4]] },
  });
  return { entrance, back, right: 'main' };
}

export function stairsFor(key) {
  if (key === 's57') return { stairs: D.stairs, wrong: D.wrongPlatform };
  const s = SDEF[key], R = (s.routes || ['N', 'Q', 'R', 'W']).join(' '), dn = s.downName || 'Downtown & Brooklyn', up = s.upName || 'Uptown & Queens';
  const num = (s.name.match(/(\d+) St/) || [])[1];
  const stairs = add({
    id: 'stairs_' + key, step: 4, title: 'Which stairs go to your train?', guide: 'Find the stairs to your platform.',
    situation: `The players are inside ${s.name} station${key === 'times' ? ' (inside the fare gates)' : ', past the turnstiles'}. Two stairways lead to two different platforms. One sign says "${dn} ${R}", the other "${up} ${R}". They are at ${num ? num + ' St' : s.name} and are going south toward 34 St, so the street numbers go down: that is downtown. They must choose a stairway.`,
    question: 'Which stairs go to your train?',
    options: D.stairs.options, go: D.stairs.go, stuck: D.stairs.stuck,
    demo: {
      good: [['B', 'Which way is 34th Street?', 2.4], ['A', `We are at ${nth(+num)} Street. The numbers go down, so it is downtown.`, 4.2], ['B', 'Okay, downtown. Let\'s take those stairs.', 3.0]],
      oops: [['B', 'I see two signs. Uptown and downtown.', 2.6], ['A', 'Maybe uptown?', 2.4], ['B', 'Okay, let\'s try uptown.', 2.4]],
    },
  });
  const wrong = add({
    ...D.wrongPlatform, id: 'wrongPlatform_' + key,
    situation: `The players went down the wrong stairs at ${s.name}. They are on the ${up} platform. An uptown train is arriving; its next stop is ${s.upNext}. They want 34 St, which is downtown. They should notice and go back up to the other platform, not board this train.`,
    demo: { oops: [['A', `Wait. This sign says ${up}.`, 2.8], ['B', 'Oh no, this is the wrong platform. We need downtown.', 3.4], ['A', 'Let\'s go back up.', 2.2]] },
  });
  return { stairs, wrong };
}

// the train choice on a downtown island. back = go up again and read the signs in the hall
const BACK = { id: 'back', label: 'go back up to the station hall', keys: ['back'], re: /\bgo back\b|back up(stairs)?|\bupstairs\b/i };
export function trainFor(key, delayOn) {
  const s = SDEF[key], T = TRAINS[s.kind], ex = T.ex, lc = T.lc;
  if (key === 's57') return { train: add({ ...D.train, id: 'train', options: [...D.train.options.filter(o => o.id !== 'back'), BACK], btn: [{ o: 'back', label: 'Go back upstairs' }] }), delay: D.delay, pick: { q: 'ex', r: 'lc' } };
  const clock = T.clock.map(r => `${r.r} in ${r.m} min`).join(', ');
  const exO = { id: 'ex', label: `the ${ex.route} express`, keys: [ex.route, 'express'], re: routesRe(s.exRoutes || [ex.route], 'express') };
  const lcO = { id: 'lc', label: `the ${lc.route} local`, keys: [lc.route, 'local'], re: routesRe(s.lcRoutes || [lc.route], 'local') };
  const base = { step: 4, title: 'Which train will you take?', guide: 'Decide which train to take.', question: 'Which train will you take?', go: { ex: ['ex'], lc: ['lc'] }, btn: [{ o: 'back', label: 'Go back upstairs' }], options: [exO, lcO, BACK] };
  let train;
  if (s.kind === 'nqrw') train = add({ ...base, id: 'train_' + key, events: delayOn ? D.train.events : [],
    situation: `The players are on the downtown platform at ${s.name}. One side is the express track (N and Q, next stop ${s.expressNext}). The other side is the local track (R and W, every stop: ${s.localStops}). The countdown clock shows ${clock}. Both stop at 34 St-Herald Sq. They must choose which train to take.`,
    options: [{ ...exO, id: 'ex', re: /\bq\b|\bqueue\b|\bcue\b|express|first (train|one)|\b(2|two) min/i }, { ...lcO, re: /\br\b(?! w)|\bare train\b|\bour train\b|local|second (train|one)|\b(5|five) min/i }, BACK],
    stuck: 'Both signs name a next stop. Which trains go to 34 St?',
    demo: { good: [['B', 'Does the Q stop at 34th Street?', 2.6], ['A', 'Yes. The sign says next stop 34th Street Herald Square.', 3.8], ['B', 'The Q comes first. Let\'s take the Q.', 3.0], ['A', 'Sounds good.', 1.8]],
      oops: [['A', 'Which train is faster?', 2.2], ['B', 'The R comes in five minutes. Let\'s take the R.', 3.0], ['A', 'Okay.', 1.4]] } });
  else if (T.ex.pass) train = add({ ...base, id: 'train_' + key,
    situation: `The players are on the downtown platform at ${s.name}. The local track has the ${lc.route} train (every stop). The express track has ${(s.exRoutes || [ex.route]).join(' and ')} trains, but the sign says "${s.exText}": they run through without stopping. The countdown clock shows only ${lc.route} trains (${clock}). They must choose which train to take.`,
    stuck: 'Read the line under each sign. Does every train stop here?',
    demo: { good: [['A', `Which side do we wait on?`, 2.2], ['B', `Those trains do not stop here. We need the ${WORD[lc.route] || lc.route} train, the local.`, 4.0], ['A', `Okay, the local. Let's wait for the ${WORD[lc.route] || lc.route} train.`, 3.0], ['B', 'Sounds good.', 1.6]],
      oops: [['A', `How about the express? The ${WORD[ex.route] || ex.route} train is faster.`, 3.2], ['B', 'Okay, the express.', 1.8], ['A', `It did not stop! Let's take the local ${WORD[lc.route] || lc.route} train.`, 3.4], ['B', 'Yes, the local.', 1.8]] } });
  else train = add({ ...base, id: 'train_' + key,
    situation: `The players are on the downtown platform at ${s.name}. The express track has the ${(s.exRoutes || [ex.route]).join(' and ')} (${s.exText}). The local track has the ${lc.route} (${s.lcText}). The countdown clock shows ${clock}. Both reach Grand Central, where they change. They must choose which train to take.`,
    stuck: 'Which trains stop at Grand Central? Read both signs.',
    demo: { good: [['B', 'Which train goes to Grand Central?', 2.6], ['A', 'Both. The express sign says next stop Grand Central.', 3.4], ['B', 'Then let\'s take the express. The four train.', 3.0], ['A', 'Sounds good.', 1.8]],
      oops: [['B', 'Which train goes to Grand Central?', 2.6], ['A', 'The six is local. Let\'s take the local.', 3.0], ['B', 'Okay.', 1.6]] } });
  const delay = delayOn ? (key === 's57' ? D.delay : add({ ...D.delay, id: 'delay_' + key, go: { q: ['ex'], r: ['lc'] },
    situation: `The players are on the downtown platform at ${s.name}. They chose the Q express, but an announcement just said the downtown Q is delayed by signal problems. The countdown clock now shows Q 12 min and R 5 min. The R local also stops at 34 St-Herald Sq, the next stop. They must decide: wait for the Q, or take the R.` })) : null;
  return { train, delay, pick: { ex: 'ex', lc: 'lc' } };
}

export const HOLD = add({
  id: 'hold', step: 5, title: 'Your train is not moving. What now?', guide: 'Your train is stuck. Decide what to do.',
  situation: 'The players are on a downtown train at Times Sq-42 St with the doors open. An announcement says the train is being held in the station. Across the platform another downtown train has arrived; it also stops at 34 St-Herald Sq. They can stay and wait, or change to the train across the platform.',
  question: 'Your train is not moving. What now?',
  options: [{ id: 'switch', label: 'change to the train across the platform', keys: ['change', 'other train'], re: /\b(switch|change)\b|other (train|one|side)|across|get off/i }, { id: 'stay', label: 'stay on and wait', keys: ['stay', 'wait'], re: /\bstay\b|\bwait\b/i }],
  btn: [{ o: 'switch', label: 'Change trains' }, { o: 'stay', label: 'Stay on' }], stuck: 'Listen to the announcement. Look across the platform.',
  demo: { good: [['A', 'We are not moving. What did they say?', 2.6], ['B', 'The train is held. There is another train across the platform.', 3.4], ['A', 'It stops at 34th Street too. Let\'s change trains.', 3.0], ['B', 'Good idea.', 1.4]],
    oops: [['A', 'We are not moving. Let\'s just stay and wait.', 2.8], ['B', 'Okay.', 1.4]] },
});

export const BETWEEN = add({
  id: 'between', step: 5, title: 'Not your stop. What now?', guide: 'You got off too early. Decide what to do.',
  situation: 'The players got off the train one or more stops too early. They stand on the platform. The countdown clock shows the next train in 5 minutes. They can wait for the next train, or go up to the street and walk to Emma at 5 Av & W 34 St, which takes much longer.',
  question: 'Not your stop. What now?',
  options: [{ id: 'wait', label: 'wait for the next train', keys: ['wait', 'next train'], re: /\bwait\b|next (train|one)|stay here/i }, { id: 'walk', label: 'go up and walk to Emma', keys: ['walk'], re: /\bwalk\b|on foot|go up|street/i }],
  btn: [{ o: 'wait', label: 'Wait for the next train' }, { o: 'walk', label: 'Go up and walk' }], stuck: 'Check the clock. Then check the map: how far is Emma?',
  demo: { good: [['A', 'Oops, this is not our stop.', 2.2], ['B', 'The next train comes in five minutes. Let\'s wait for the next train.', 3.6], ['A', 'Okay.', 1.4]],
    oops: [['A', 'Oops, this is not our stop.', 2.2], ['B', 'The next train comes in five minutes. Let\'s wait for the next train.', 3.6], ['A', 'Okay.', 1.4]] },
});

export function hallFor(key, { shuttleOut = false } = {}) {
  const h = HALLS[key];
  const want = { gc: 'a train to Times Square (the shuttle, or the 7 toward Hudson Yards, which also stops at 5 Av where the B D F M to 34 St-Herald Sq is)',
    bp: 'the downtown B, D, F or M, one stop to 34 St-Herald Sq (going up to the street and walking about 12 minutes also works, but slowly)',
    ts1: 'the N, Q, R or W to 34 St-Herald Sq (the 7 one stop east to 5 Av, then the B D F M, also works but takes longer)' }[key] || 'the N, Q, R or W to 34 St-Herald Sq';
  const d = add({
    id: 'hall_' + key, step: 4, title: 'Which way to your next train?', guide: 'Find the way to your next train.',
    situation: `The players got off ${h.from} at ${h.name} to change trains. They stand in a transfer hall with signs over each way out: ${h.ways.map(w => `"${w.routes ? w.routes.join(' ') + ' · ' : ''}${w.text}"`).join(', ')}. They need ${want}.${shuttleOut ? ' A notice says the shuttle is not running today.' : ''} They must choose a way.`,
    question: 'Which way to your next train?',
    options: h.ways.map(w => ({ id: w.id, label: `follow the ${w.routes ? w.routes.join(' ') + ' ' : ''}${w.text} sign`, keys: w.routes || [w.text], re: w.re })),
    go: Object.fromEntries(h.ways.map(w => [w.id, ['w_' + w.id]])), stuck: key === 'gc' ? 'Which lines on your map go to Times Sq?' : key === 'bp' ? 'Which way is 34 St from here: uptown or downtown?' : 'Which line goes to 34 St–Herald Sq? Look for its letters.',
    demo: key === 'bp'
      ? { good: [['A', 'Now the orange line. B, D, F, M.', 2.6], ['B', 'We go down to 34th Street, so downtown.', 3.0], ['A', 'Okay, downtown.', 1.6]],
        oops: [['A', 'Uptown, B D F M?', 2.2], ['B', 'Okay.', 1.4], ['B', 'Wait, 34th Street is downtown. Let\'s go downtown.', 3.2], ['A', 'Sounds good.', 1.6]] }
      : key === 'gc'
      ? { good: [['A', 'We need to go to Times Square now. What goes there?', 3.0], ['B', 'The shuttle goes to Times Square. Let\'s take the shuttle.', 3.4], ['A', 'Okay.', 1.4], ['B', 'It is not running. The seven train to Hudson Yards stops at Times Square.', 4.2], ['A', 'Okay, the seven to Hudson Yards.', 2.4]],
        oops: [['A', 'How about the seven to Flushing?', 2.4], ['B', 'Okay.', 1.4], ['A', 'Wrong way. Let\'s take the shuttle.', 2.6], ['B', 'Okay.', 1.4], ['B', 'It is not running. The seven train to Hudson Yards stops at Times Square.', 4.2], ['A', 'Okay, the seven to Hudson Yards.', 2.4]] }
      : { good: [['A', 'We need the yellow line now. Where is it?', 2.8], ['B', 'There. N, Q, R, W. Let\'s go that way.', 3.0], ['A', 'Okay.', 1.4]],
        oops: [['A', 'How about the eighth avenue sign?', 2.6], ['B', 'Okay.', 1.4], ['B', 'That was wrong. We need N, Q, R, W. Let\'s go that way.', 3.4], ['A', 'Sounds good.', 1.6]] },
  });
  return d;
}

// level 5: one Herald Sq exit is closed, and Emma may move to Koreatown
export function exitFor({ closed = false, moved = false } = {}) {
  if (!closed && !moved) return { exit: D.exit, right: 'e34' };
  const where = moved ? 'W 32 St & 6 Av (Koreatown)' : '5 Av & W 34 St';
  const exit = add({
    ...D.exit, id: 'exit' + (closed ? 'C' : '') + (moved ? 'M' : ''),
    situation: `The players got off at 34 St-Herald Sq. Exit signs hang over the platform: "Exit: 34 St & Broadway", "Exit: 35 St & Broadway" and "Exit: 32 St & 6 Av".${closed ? ' A notice says the 34 St & Broadway exit is closed for repairs today.' : ''} Emma waits at ${where}. They must choose an exit.`,
    options: [...D.exit.options, { id: 'e35', label: 'the 35 St & Broadway exit', keys: ['35'], re: /\b(35|thirty[- ]?fifth|thirty[- ]?five)(th)?\b/i }],
    go: { e34: ['exit0'], e32: ['exit1'], e35: ['exit2'] },
    stuck: moved ? 'Read Emma’s newest text. Then read the exit signs.' : 'Read the notice on the exit sign.',
    demo: moved
      ? { good: [['B', 'Emma moved. Where is she now?', 2.4], ['A', 'She is at 32nd Street and 6th Avenue.', 3.0], ['B', 'Then the 32nd Street exit. Let\'s take it.', 3.0], ['A', 'Sounds good.', 1.6]], oops: [['B', 'Emma moved. Where is she now?', 2.4], ['A', 'She is at 32nd Street and 6th Avenue.', 3.0], ['B', 'Then the 32nd Street exit. Let\'s take it.', 3.0], ['A', 'Sounds good.', 1.6]] }
      : { good: [['A', 'One exit is closed today.', 2.4], ['B', 'Then the 35th Street exit is closest. Let\'s use that one.', 3.4], ['A', 'Okay.', 1.4]], oops: [['A', 'Let\'s take the 34th Street exit.', 2.6], ['B', 'Okay.', 1.4], ['A', 'It is closed! Let\'s take the 35th Street exit.', 3.0], ['B', 'Okay.', 1.4]] },
  });
  return { exit, right: moved ? 'e32' : 'e35' };
}
export const LOST_M = add({ ...D.lost, id: 'lostM', situation: `The players came up at 34 St & Broadway, but Emma texted that she moved to W 32 St & 6 Av in Koreatown, two blocks south. They should say where they need to walk.`,
  options: [{ id: 'walk', label: 'walk to 32 St & 6 Av', keys: ['walk'], re: /walk|\b(32|thirty[- ]?second)\b|koreatown|south|block|go (to|there)|find/i }],
  stuck: 'Read Emma’s newest text.', demo: { good: [['A', 'Emma is not here. She is on 32nd Street now.', 2.8], ['B', 'Let\'s walk two blocks south.', 2.4]], oops: [['A', 'Emma is not here. She is on 32nd Street now.', 2.8], ['B', 'Let\'s walk two blocks south.', 2.4]] } });

// the map step: the same question everywhere; on the East Side the 6 to 33 St looks good but is not running
export function mapFor(n, fromName) {
  if (n === 2) return D.map;
  return add({ ...D.map, id: 'map_' + n,
    situation: D.map.situation.replace('They are at 57 St-7 Av.', `They are at ${fromName}.`) + (n >= 4 ? ' Emma also texted that the 6 is not running below Grand Central today.' : ''),
    demo: n >= 4 ? { good: D.map.demo.good, oops: [['A', 'We are on the six line. How about 33rd Street?', 2.8], ['B', 'Okay, 33rd Street.', 2.2], ['A', 'Oh, the six is not running. What about Herald Square?', 4.0], ['B', 'Good idea. Herald Square is closer.', 3.0]] } : D.map.demo });
}
export { MISSION, n34 };
