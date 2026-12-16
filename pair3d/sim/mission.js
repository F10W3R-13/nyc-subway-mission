// The mission as data: every point where the two players must talk and decide.
// The game never shows these options on screen — the players read the place (map, signs, clocks,
// announcements) and say what they want to do. Wrong options are real: the game plays them out.
//
// option: { id, label (for the director and the "you chose" chip), keys (words a hint must not use), re (local matcher), weak? }
// frames: sentence starters kept for the director; the screen no longer shows them.
// demo:   lines for the scripted demo, keyed by run type.

const n34 = '(?:34|thirty[- ]?four)(?:th)?';
export const MISSION = {
  id: 'emma34', title: 'Meet Emma', goal: 'Meet Emma at 5 Av & W 34 St by 3:00 PM',
  startMin: 14 * 60 + 40, dueMin: 15 * 60,
  address: '350 5th Ave', corner: '5 Av & W 34 St', from: '57 St–7 Av',
};

// ---------- levels: distance, changes and surprises grow together ----------
// budget = minutes a good trip takes; the start time is set from it and the Time pressure option.
export const LEVELS = [
  { n: 1, from: 'Times Sq–42 St', title: 'One stop', blurb: 'Times Sq to Herald Sq. One stop, no change, no surprises.', budget: 10 },
  { n: 2, from: '57 St–7 Av', title: 'Express or local', blurb: '57 St to Herald Sq. Pick the express or the local, and watch the clock.', budget: 15 },
  { n: 3, from: '50 St', title: 'One change', blurb: 'The 1 train from 50 St does not stop at Herald Sq. Change trains at Times Sq.', budget: 18 },
  { n: 4, from: 'Lexington Av–59 St', title: 'Across town', blurb: 'From the East Side: two changes, and a surprise on the train.', budget: 23 },
  { n: 5, from: '51 St', title: 'Rush hour', blurb: 'Two changes, surprises every time, and Emma may move.', budget: 24 },
];
export const SLACK = { relaxed: 12, normal: 5, tight: 1 };

export const D = {
  map: {
    id: 'map', step: 1, title: 'Which station is closest to Emma?', light: false,
    situation: 'The players look at a paper subway map of Midtown Manhattan. They are at 57 St-7 Av. Their friend Emma waits at 350 5th Ave, the corner of 5 Av and W 34 St. They must pick the station to ride to. Several stations are on 34 St: 34 St-Herald Sq (6 Av, N Q R W and B D F M), 34 St-Penn Station (7 Av and 8 Av), 34 St-Hudson Yards (far west). 33 St is on the 6 line (Park Av). A station named "5 Av" is on 42 St, not 34 St.',
    question: 'Which station is closest to Emma?',
    options: [
      { id: 'herald', label: '34 St-Herald Sq', keys: ['herald'], re: /herald/i },
      { id: 'penn', label: '34 St-Penn Station', keys: ['penn'], re: /\bpenn\b|pennsylvania/i },
      { id: 'hudson', label: '34 St-Hudson Yards', keys: ['hudson'], re: /hudson/i },
      { id: 's33', label: '33 St on the 6 line', keys: ['33'], re: /\b(33|thirty[- ]?third)(rd)?\b/i },
      { id: 'fifth', label: 'the station named 5 Av on 42 St', keys: ['bryant'], re: /\b(5|five|fifth|5th) (av|ave|avenue) station\b|bryant/i },
      { id: 'any34', label: 'a 34 St station, not said which one', keys: [], weak: true, re: new RegExp(`\\b${n34}\\s*(?:st|street)?\\s*station\\b|\\bstation (?:on|at) ${n34}\\b`, 'i') },
    ],
    frames: { A: ['Where is ___ Street on the map?', 'I think ___ is the closest, because …'], B: ['Which station is near ___ Avenue?', 'Is ___ closer than ___?'] },
    demo: {
      good: [['A', 'Where is 34th Street on the map?', 2.2], ['B', 'Here. There are three stations on 34th Street.', 3.4], ['A', 'Emma is on 5th Avenue. I think Herald Square is the closest.', 3.8], ['B', 'Yes, Herald Square is next to 5th Avenue. Let\'s go there.', 3.6]],
      oops: [['A', 'Emma is at 34th Street. How about Penn Station?', 2.4], ['B', 'Okay, Penn Station.', 2.6], ['A', 'Oh, it is far from 5th Avenue. What about Herald Square?', 6.0], ['B', 'Good idea. Herald Square is closer.', 3.2]],
    },
  },
  entrance: {
    id: 'entrance', step: 2, title: 'Which entrance do you need?',
    situation: 'The players stand on the street at 57 St and 7 Av. There are two subway entrances. One sign says "57 St-7 Av N Q R W". The other, two blocks down, says "50 St 1". They decided to ride to 34 St-Herald Sq, which is on the N Q R W line. They must choose an entrance.',
    question: 'Which entrance do you need?',
    options: [
      { id: 'nqrw', label: 'the N Q R W entrance', keys: ['n q r w', 'yellow'], re: /\b(n|q|r|w)\b(?:[\s,]*(?:and\s+)?\b(n|q|r|w)\b)+|\b(n|q|r|w) (train|line)s?\b|yellow|this (one|entrance)|near(er|est)? (one|entrance)|green (globe|light|ball)s?/i },
      { id: 'e123', label: 'the 1 train entrance at 50 St', keys: ['1 train', 'red', '50'], re: /\b(1|one) (train|line)s?\b|\b(50|fifty|fiftieth)(th)?\b|\bred (line|one)\b|that (one|entrance)|other (one|entrance)|far (one|entrance)|(7|seven|seventh|7th) (av|ave|avenue)/i },
    ],
    frames: { A: ['Which lines stop at ___?', 'I think we need the ___ line, because …'], B: ['What does that sign say?', 'Do you see the letters on the ___?'] },
    demo: {
      good: [['B', 'Which lines go to Herald Square?', 2.4], ['A', 'The map says N, Q, R and W.', 3.2], ['B', 'This entrance says N Q R W. Let\'s use this one.', 3.6], ['A', 'Sounds good.', 1.8]],
      oops: [['B', 'Which lines go to Herald Square?', 2.4], ['A', 'The map says N, Q, R and W.', 3.2], ['B', 'This entrance says N Q R W. Let\'s use this one.', 3.6], ['A', 'Sounds good.', 1.8]],
    },
  },
  entranceBack: {
    id: 'entranceBack', step: 2, title: 'Is this the right entrance?', light: true,
    situation: 'The players walked to the wrong entrance. Its sign says "50 St 1". They need the N Q R W line. They should notice and decide to go back to the other entrance.',
    question: 'Is this the right entrance?',
    options: [{ id: 'back', label: 'go back to the N Q R W entrance', keys: ['back'], re: /\bback\b|wrong|other (one|entrance)|\b(n|q|r|w)\b[\s,]+(and\s+)?\b(n|q|r|w)\b|not (the )?(right|ours)|mistake/i }],
    frames: { A: ['This sign says ___. We need ___.'], B: ['Oh no, this is the ___ entrance. Let\'s …'] },
    demo: {},
  },
  pay: {
    id: 'pay', step: 3, title: 'How do you get through the gate?', light: true,
    situation: 'The players stand at the subway turnstiles. Each turnstile has an OMNY reader that says "TAP HERE". There is a station agent booth and fare machines. A ride costs $3. They can tap a phone or a contactless card. They should say how they will pay.',
    question: 'How do you get through the gate?',
    options: [
      { id: 'tap', label: 'tap a phone or card on the OMNY reader', keys: ['tap', 'phone', 'card', 'omny'], re: /\btap|phone|card|omny|contactless|apple pay|google pay|pay here|credit/i },
      { id: 'ask', label: 'ask the station agent', keys: ['agent'], re: /agent|ask (him|her|them|someone|the)|machine/i },
    ],
    frames: { A: ['Can we ___ a phone here?', 'How much is ___?'], B: ['Do we need a ___?', 'I will pay with my ___.'] },
    demo: {
      good: [['A', 'Do we need a ticket?', 2.2], ['B', 'No. Look, it says tap here. I will tap my phone.', 3.6]],
      oops: [['A', 'Do we need a ticket?', 2.2], ['B', 'No. Look, it says tap here. I will tap my phone.', 3.6]],
    },
  },
  stairs: {
    id: 'stairs', step: 4, title: 'Which stairs go to 34th Street?',
    situation: 'The players are inside 57 St-7 Av station, past the turnstiles. Two stairways lead to two different platforms. One sign says "Downtown & Brooklyn N Q R W", the other "Uptown & Queens N Q R W". They are at 57 St and want to go to 34 St, so the street numbers go down: that is downtown. They must choose a stairway.',
    question: 'Which stairs go to 34th Street?',
    options: [
      { id: 'downtown', label: 'the Downtown & Brooklyn stairs', keys: ['downtown', 'brooklyn', 'south'], re: /down\s?town|brooklyn|\bsouth\b/i },
      { id: 'uptown', label: 'the Uptown & Queens stairs', keys: ['uptown', 'queens', 'north'], re: /up\s?town|queens|\bnorth\b/i },
    ],
    frames: { A: ['Is 34th Street ___ or ___ from here?', 'I think it is ___, because the numbers go …'], B: ['We are at ___ Street now, so …', 'What does that sign say?'] },
    demo: {
      good: [['B', 'Which way is 34th Street?', 2.4], ['A', 'We are at 57th Street. The numbers go down, so it is downtown.', 4.2], ['B', 'Okay, downtown. Let\'s take those stairs.', 3.0]],
      oops: [['B', 'I see two signs. Uptown and downtown.', 2.6], ['A', 'Emma is in the middle of the city. Maybe uptown?', 3.6], ['B', 'Okay, let\'s try uptown.', 2.6]],
    },
  },
  wrongPlatform: {
    id: 'wrongPlatform', step: 4, title: 'Is this your platform?', light: true,
    situation: 'The players went down the wrong stairs. They are on the Uptown & Queens platform. A sign says "Uptown & Queens". An uptown W train to Astoria is arriving; its next stop is 5 Av/59 St. They want 34 St, which is downtown. They should notice and go back up to the other platform, not board this train.',
    question: 'Is this your platform?',
    options: [
      { id: 'back', label: 'go back up and cross to the downtown platform', keys: ['back', 'downtown'], re: /\bback\b|wrong|down\s?town|other (side|platform)|not (the )?(right|ours)|mistake|go up(stairs)?\b/i },
      { id: 'board', label: 'get on this uptown train', keys: ['get on'], re: /get on|take (this|it)|board|hurry|run/i },
    ],
    frames: { A: ['This sign says ___. Is that right?', 'The next stop is ___. That is the wrong …'], B: ['Oh no. We need ___, not ___.', 'Let\'s go ___ and find the other platform.'] },
    demo: { oops: [['A', 'Wait. This sign says Uptown and Queens.', 3.0], ['B', 'Oh no, this is the wrong platform. We need downtown.', 3.6], ['A', 'Let\'s go back up.', 2.2]] },
  },
  train: {
    id: 'train', step: 4, title: 'Which train will you take?',
    situation: 'The players are on the downtown platform at 57 St-7 Av. One side is the express track (N and Q: Times Sq-42 St, then 34 St-Herald Sq). The other side is the local track (R and W, every stop: 49 St, Times Sq-42 St, 34 St-Herald Sq). The countdown clock shows the Q in 2 minutes and the R in 5 minutes. Both stop at 34 St-Herald Sq. They must choose which train to take.',
    question: 'Which train will you take?',
    options: [
      { id: 'q', label: 'the Q express', keys: ['q', 'express'], re: /\bq\b|\bqueue\b|\bcue\b|express|first (train|one)|\b(2|two) min/i },
      { id: 'r', label: 'the R local', keys: ['r', 'local'], re: /\br\b(?! w)|\bare train\b|\bour train\b|local|second (train|one)|\b(5|five) min/i },
    ],
    events: [{ id: 'delayQ', label: 'An announcement says the downtown Q is delayed. The clock changes: Q 12 min, R 5 min.' }],
    frames: { A: ['Does the ___ stop at 34th Street?', 'The clock says the ___ comes in ___ minutes.'], B: ['What is the difference between express and ___?', 'I think the ___ is better, because …'] },
    demo: {
      good: [['B', 'Does the Q stop at 34th Street?', 2.6], ['A', 'Yes. The sign says next stop 34th Street Herald Square.', 3.8], ['B', 'The Q comes in two minutes. Let\'s take the Q.', 3.4], ['A', 'Sounds good.', 1.8]],
      oops: [['B', 'Does the Q stop at 34th Street?', 2.6], ['A', 'Yes. The sign says next stop 34th Street Herald Square.', 3.8], ['B', 'The Q comes in two minutes. Let\'s take the Q.', 3.4], ['A', 'Sounds good.', 1.8]],
    },
  },
  delay: {
    id: 'delay', step: 4, title: 'The Q is delayed. What now?',
    situation: 'The players chose the Q express, but an announcement just said the downtown Q is delayed by signal problems. The countdown clock now shows Q 12 min and R 5 min. The R local also stops at 34 St-Herald Sq. Emma is waiting. They must decide: wait for the Q, or take the R.',
    question: 'The Q is delayed. What now?',
    options: [
      { id: 'r', label: 'take the R local instead', keys: ['r', 'local'], re: /\br\b(?! w)|\bare train\b|\bour train\b|local|other (train|one)|(5|five) min|change/i },
      { id: 'q', label: 'wait for the Q', keys: ['q', 'wait'], re: /\bwait\b|(take|get|ride|keep|want|still) (on )?the (q|express)\b|stay here/i },
    ],
    frames: { A: ['Oh no! What should we ___?', 'How long is the ___ now?'], B: ['Does the ___ also stop at 34th Street?', 'Why don\'t we take the ___ instead?'] },
    demo: {
      good: [['A', 'Oh no. The Q is delayed. Twelve minutes!', 3.0], ['B', 'Does the R stop at 34th Street too?', 3.0], ['A', 'Yes, the local stops everywhere. Why don\'t we take the R instead?', 4.4], ['B', 'Good idea. Let\'s take the R.', 2.6]],
      oops: [['A', 'Oh no. The Q is delayed. Twelve minutes!', 3.0], ['B', 'Does the R stop at 34th Street too?', 3.0], ['A', 'Yes, the local stops everywhere. Why don\'t we take the R instead?', 4.4], ['B', 'Good idea. Let\'s take the R.', 2.6]],
    },
  },
  getOff: {
    id: 'getOff', step: 5, title: 'Where do you get off?',
    situation: 'The players are riding a downtown train from 57 St-7 Av. They want 34 St-Herald Sq. They must decide together whether to get off at the next stop or stay on. The doors will close soon.',
    question: 'Where do you get off?',
    options: [
      { id: 'off', label: 'get off at the next stop, 34 St-Herald Sq', keys: ['next', 'this', 'herald', 'get off'], re: /get (off|out)|\bnext (stop|one|station)\b|this (is|stop|one)|herald|here|\bours\b|our stop/i },
      { id: 'stay', label: 'stay on the train', keys: ['stay'], re: /\bstay\b|not (yet|this|ours)|one more|two more|after (this|that)|later/i },
    ],
    frames: { A: ['Is the next stop ___?', 'What did the announcement ___?'], B: ['I heard ___. I think we …', 'How many stops is it?'] },
    demo: {
      good: [['A', 'What did the announcement say?', 2.4], ['B', 'The next stop is 34th Street Herald Square.', 3.2], ['A', 'That is our stop. Let\'s get off there.', 3.0], ['B', 'Okay, we get off at the next stop.', 2.6]],
      oops: [['A', 'What did the announcement say?', 2.4], ['B', 'The next stop is 34th Street Herald Square.', 3.2], ['A', 'That is our stop. Let\'s get off there.', 3.0], ['B', 'Okay, we get off at the next stop.', 2.6]],
    },
  },
  exit: {
    id: 'exit', step: 6, title: 'Which exit is closest to Emma?',
    situation: 'The players got off at 34 St-Herald Sq. Two exit signs hang over the platform: "Exit: 34 St & Broadway" and "Exit: 32 St & 6 Av". Emma waits at the corner of 5 Av and W 34 St. They must choose an exit.',
    question: 'Which exit is closest to Emma?',
    options: [
      { id: 'e34', label: 'the 34 St & Broadway exit', keys: ['34', 'broadway'], re: new RegExp(`${n34}|broadway`, 'i') },
      { id: 'e32', label: 'the 32 St & 6 Av exit', keys: ['32', '6 av'], re: /\b(32|thirty[- ]?second)(nd)?\b|(6|six|sixth|6th) (av|ave|avenue)/i },
    ],
    frames: { A: ['Which street is Emma ___?', 'I think the ___ exit is closer, because …'], B: ['What do the exit signs ___?', 'Emma said the corner of ___ and ___.'] },
    demo: {
      good: [['B', 'There are two exits. Which street is Emma on?', 3.2], ['A', 'She said 5th Avenue and 34th Street.', 3.0], ['B', 'Then the 34th Street exit is closer.', 2.8], ['A', 'Yes. Let\'s take the 34th Street exit.', 2.6]],
      oops: [['B', 'There are two exits. Which street is Emma on?', 3.2], ['A', 'She said 5th Avenue and 34th Street.', 3.0], ['B', 'Then the 34th Street exit is closer.', 2.8], ['A', 'Yes. Let\'s take the 34th Street exit.', 2.6]],
    },
  },
  lost: {
    id: 'lost', step: 6, title: 'Emma is not here. What now?', light: true,
    situation: 'The players came out of the wrong exit, at W 32 St and 6 Av (the block is also called Korea Way, full of Korean shops). Emma is not there. She texted that she is at 34 St and 5 Av, two blocks north and one avenue east. They should say where they need to walk.',
    question: 'Emma is not here. What now?',
    options: [{ id: 'walk', label: 'walk to 34 St & 5 Av', keys: ['walk'], re: new RegExp(`walk|${n34}|(5|five|fifth|5th) (av|ave|avenue)|north|block|go (to|there)|find`, 'i') }],
    frames: { A: ['We are on ___ Street. Emma is on ___ Street.'], B: ['Let\'s walk ___ blocks to …'] },
    demo: {},
  },
};

// Emma's texts. {min} placeholders are filled by the game.
export const EMMA = {
  intro: ['Hi! I\'m at 350 5th Ave.', 'It\'s the corner of 5 Av & W 34 St. See you at 3:00!'],
  map: {
    penn: 'Penn Station? That\'s on 7th Ave — two long blocks from me. Is there one closer to 5th Ave?',
    hudson: 'Hudson Yards is way out west by the river! Look closer to 5th Ave.',
    s33: '33 St is on the 6 train. You\'d have to change trains to get there. Any station on your own line?',
    fifth: 'Careful — the "5 Av" station is up on 42nd St. I\'m down on 34th!',
    any34: 'There are three stations on 34th St. Which one do you mean?',
  },
  e123: 'The 1 train goes to Penn Station, not Herald Sq. Look for N Q R W!',
  late5: 'It\'s almost 3. Where are you?',
  lost: 'I don\'t see you! I\'m at 34th & 5th. Which exit did you take?',
  missed: 'You missed the stop?! Come back one stop — I\'ll wait.',
  meet: 'You made it! Right on time.',
  meetLate: 'There you are! I was getting worried.',
};

// ---------- acting in the place ----------
// The screen gives one line of direction per decision, never the options. The pair looks around, talks, then
// clicks where they want to go. go: option id → objects in the scene that stand for it. btn: actions with no
// object to click. stations: map station key → option id. stuck: one weak hint, shown only after a long silence.
const ACT = {
  map: { guide: 'Find where Emma is. Plan a way there.', stations: { herald: 'herald', penn7: 'penn', penn8: 'penn', hy: 'hudson', s33: 's33', fifth: 'fifth' }, stuck: 'Read Emma’s text again. Then find that street on the map.' },
  entrance: { guide: 'Find the right way down.', go: { nqrw: ['ent', 'pyl'], e123: ['e2'] }, stuck: 'Each entrance has its own sign. Read both.' },
  entranceBack: { guide: 'Check the sign. Is this your entrance?', btn: [{ o: 'back', label: 'Go back' }], stuck: 'Compare this sign with the lines on your map.' },
  pay: { guide: 'Work out how to get through the gate.', go: { tap: ['gates'] }, stuck: 'Look closely at the gate.' },
  stairs: { guide: 'Find the stairs to your platform.', go: { downtown: ['sDown'], uptown: ['sUp'] }, stuck: 'Where are you now, and where is Emma? Check the map.' },
  wrongPlatform: { guide: 'Check the signs. Is this your platform?', btn: [{ o: 'back', label: 'Go back up' }, { o: 'board', label: 'Get on this train' }], stuck: 'Read the sign over the platform.' },
  train: { guide: 'Decide which train to take.', go: { q: ['ex'], r: ['lc'] }, stuck: 'The clock and the track signs tell you different things. Read both.' },
  delay: { guide: 'The plan just changed. Decide what to do.', go: { q: ['ex'], r: ['lc'] }, stuck: 'Check the clock again.' },
  getOff: { guide: 'Decide when to get off.', btn: [{ o: 'off', label: 'Get off at the next stop' }, { o: 'stay', label: 'Stay on' }], stuck: 'Listen to the announcement. Check the line strip and the name on the wall.' },
  exit: { guide: 'Find the exit closest to Emma.', go: { e34: ['exit0'], e32: ['exit1'] }, stuck: 'Open Emma’s text again. Then read the exit signs.' },
  lost: { guide: 'Emma is not here. Work out where you are.', btn: [{ o: 'walk', label: 'Start walking' }], stuck: 'Read the street signs on the corner.' },
};
for (const k of Object.keys(ACT)) Object.assign(D[k], ACT[k]);

// ---------- the ride: every stop on the way, and what each one looks like through the window ----------
// wall = tile colour, band = name band colour. The pair decides at each stop whether to get off.
const stay = n => [['A', `${n}. We should stay on the train.`, 2.6], ['B', 'Okay.', 1.6]];
const ST49 = { key: 's49', name: '49 St', say: '49th Street', arrive: 'This is 49th Street.', plate: '49 · 49TH STREET · 49', wall: '#b5412f', band: '#7d2a1e', ink: '#f6e3d2', brick: true, demo: { good: stay('Forty-ninth Street'), oops: stay('Forty-ninth Street') } };
const ST42 = { key: 's42', name: 'Times Sq–42 St', say: 'Times Square–42nd Street', arrive: 'This is Times Square–42nd Street. Transfer is available to the 1, 2, 3, 7, A, C, E and S trains.', plate: '42 · TIMES SQUARE · 42', wall: '#efe9dc', band: '#5b3a8c', ink: '#f6eed6', crowd: true, demo: { good: stay('Times Square'), oops: stay('Times Square') } };
const ST34 = { key: 's34', name: '34 St–Herald Sq', say: '34th Street–Herald Square', arrive: '34th Street–Herald Square. Transfer is available to the B, D, F, M trains.', plate: '34 · HERALD SQ · 34', wall: '#efe9dc', band: '#2d6b4f', ink: '#f6eed6', demo: D.getOff.demo };
export const STOPS = { Q: [ST42, ST34], R: [ST49, ST42, ST34] };

// =====================================================================
// levels 1–5: where the trip starts, which trains, where to change, what goes wrong
// =====================================================================
// more stops seen through the train window
const sayStay = n => [['A', `${n}. We should stay on the train.`, 2.6], ['B', 'Okay.', 1.6]];
const sayOff = n => [['A', `The next stop is ${n}. We change trains there.`, 3.0], ['B', `Okay, let's get off at ${n}.`, 2.6]];
const RED = '#b52b26', GREEN = '#2e7d3e', PURPLE = '#7a3a8c';
const ST42_1 = { key: 's42_1', name: 'Times Sq–42 St', say: 'Times Square–42nd Street', arrive: 'This is Times Square–42nd Street. Transfer is available to the N, Q, R, W, 2, 3, 7, A, C, E and S trains.', plate: '42 · TIMES SQ · 42', wall: '#efe9dc', band: RED, ink: '#f6eed6', crowd: true, walk: 11, demo: { good: sayOff('Times Square'), oops: sayStay('Times Square') } };
const ST51 = { key: 's51', name: '51 St', say: '51st Street', arrive: 'This is 51st Street.', plate: '51 · 51ST STREET · 51', wall: '#e9e3d3', band: GREEN, ink: '#f6eed6', walk: 24, demo: { good: sayStay('Fifty-first Street'), oops: sayStay('Fifty-first Street') } };
const STGC = { key: 'sgc', name: 'Grand Central–42 St', say: 'Grand Central–42nd Street', arrive: 'This is Grand Central–42nd Street. Transfer is available to the 7 and the shuttle to Times Square.', plate: 'GRAND CENTRAL', wall: '#efe9dc', band: GREEN, ink: '#f6eed6', crowd: true, walk: 20, demo: { good: sayOff('Grand Central'), oops: sayOff('Grand Central') } };
const STGC6 = { ...STGC, key: 'sgc6', arrive: 'This is Grand Central–42nd Street, the last stop on this train. Everyone please leave the train. Transfer is available to the 7 and the shuttle to Times Square.', last: true };
const ST5AV = { key: 's5av', name: '5 Av', say: '5th Avenue–Bryant Park', xfer: 'bp', arrive: 'This is 5th Avenue–Bryant Park. Transfer is available to the B, D, F, M trains at 42nd Street–Bryant Park.', plate: '5 AV · BRYANT PARK', wall: '#e8e2d6', band: PURPLE, ink: '#f6eed6', walk: 12, demo: { good: sayStay('Fifth Avenue'), oops: sayStay('Fifth Avenue') } };
const ST42_7 = { key: 's42_7', name: 'Times Sq–42 St', say: 'Times Square–42nd Street', arrive: 'This is Times Square–42nd Street. Transfer is available to the N, Q, R, W, 1, 2, 3, A, C and E trains.', plate: '42 · TIMES SQ · 42', wall: '#efe9dc', band: PURPLE, ink: '#f6eed6', crowd: true, walk: 11, demo: { good: sayOff('Times Square'), oops: sayOff('Times Square') } };
const ST42_S = { key: 's42_s', name: 'Times Sq–42 St', say: 'Times Square', arrive: 'This is Times Square, the last stop on this train. Everyone please leave the train.', plate: 'TIMES SQUARE', wall: '#efe9dc', band: '#555a60', ink: '#f6eed6', crowd: true, last: true };
STOPS.Q[0].walk = 11; STOPS.R[0].walk = 15; STOPS.R[1].walk = 11;
// 5 Av on the 7 from Times Sq: the stop where they change to the B D F M (the end of that ride)
const ST5AV_E = { ...ST5AV, key: 's5av_e', demo: { good: sayOff('Fifth Avenue'), oops: sayStay('Fifth Avenue') } };
// 34 St–Herald Sq reached on the B D F M (6 Av line)
const ST34F = { ...ST34, key: 's34f', arrive: '34th Street–Herald Square. Transfer is available to the N, Q, R, W trains.', band: '#c4511c', demo: D.getOff.demo };
const ST34L1 = { ...ST34, demo: D.getOff.demo };
export const MORE_STOPS = { ST42_1, ST51, STGC, STGC6, ST5AV, ST42_7, ST42_S, ST5AV_E, ST34F };

// the start and change stations. kind sets the trains on the downtown island:
// nqrw = Q express / R local; one = 1 local, 2 express passing through; lex = 4 express / 6 local; six = 6 local, 4 passing
export const SDEF = {
  s57: { key: 's57', map: 's57', name: '57 St–7 Av', mosaic: '57TH STREET', expressNext: 'Times Sq–42 St', localStops: '49 St · Times Sq · 34 St', streets: ['W 57 St', '7 Av'], band: 0x2f5fa8, other: { label: '50 St', routes: ['1'] }, kind: 'nqrw',
    up: 'This is an uptown W local train to Astoria. The next stop is 5th Avenue–59th Street.', upNext: '5 Av/59 St' },
  times: { key: 'times', map: 'times', name: 'Times Sq–42 St', mosaic: 'TIMES SQUARE', expressNext: '34 St–Herald Sq', localStops: '34 St · 28 St · 23 St', streets: ['W 42 St', 'Broadway'], band: 0x5b3a8c, other: { label: '42 St–Port Authority', routes: ['A', 'C', 'E'] }, kind: 'nqrw',
    up: 'This is an uptown W local train to Astoria. The next stop is 49th Street.', upNext: '49 St' },
  s50: { key: 's50', map: 's50_1', name: '50 St', mosaic: '50TH STREET', routes: ['1'], exRoutes: ['2', '3'], exText: 'Express · these trains do not stop here', lcRoutes: ['1'], lcText: 'Every stop · Times Sq–42 St · 34 St–Penn Station', upName: 'Uptown & The Bronx', downName: 'Downtown', streets: ['W 50 St', 'Broadway'], band: 0xa8322a, other: { label: '50 St', routes: ['1'], only: 'Uptown only' }, kind: 'one',   // the 1 at 50 St has separate uptown and downtown entrances
    up: 'This is an uptown 1 train to Van Cortlandt Park. The next stop is 59th Street–Columbus Circle.', upNext: '59 St–Columbus Circle' },
  s59: { key: 's59', map: 's59', name: 'Lexington Av–59 St', mosaic: '59TH STREET', routes: ['4', '5', '6'], exRoutes: ['4', '5'], exText: 'Next stop Grand Central–42 St', lcRoutes: ['6'], lcText: 'Every stop · 51 St · Grand Central (last stop today)', upName: 'Uptown & The Bronx', downName: 'Downtown & Brooklyn', streets: ['E 59 St', 'Lexington Av'], band: 0x2e7d3e, other: { label: '59 St', routes: ['4', '5', '6'], only: 'Uptown only' }, kind: 'lex',
    up: 'This is an uptown 6 train to Pelham Bay Park. The next stop is 68th Street–Hunter College.', upNext: '68 St' },
  s51: { key: 's51', map: 's51', name: '51 St', mosaic: '51ST STREET', routes: ['6'], exRoutes: ['4', '5'], exText: 'Express · these trains do not stop here', lcRoutes: ['6'], lcText: 'Every stop · Grand Central (last stop today)', upName: 'Uptown & The Bronx', downName: 'Downtown', streets: ['E 51 St', 'Lexington Av'], band: 0x2e7d3e, other: { label: '51 St', routes: ['6'], only: 'Uptown only' }, kind: 'six',
    up: 'This is an uptown 6 train to Pelham Bay Park. The next stop is 59th Street.', upNext: '59 St' },
};
// trains on each track. pass = runs through without stopping
export const TRAINS = {
  nqrw: { ex: { route: 'Q', dest: 'Coney Island', sub: 'Express' }, lc: { route: 'R', dest: 'Bay Ridge–95 St', sub: 'Local' }, upEx: { route: 'N', dest: 'Astoria', sub: 'Uptown' }, upLc: { route: 'W', dest: 'Astoria', sub: 'Uptown' },
    clock: [{ r: 'Q', d: 'Coney Island', m: 2 }, { r: 'R', d: 'Bay Ridge–95 St', m: 5 }, { r: 'N', d: 'Coney Island', m: 7 }] },
  one: { ex: { route: '2', dest: 'Flatbush Av', sub: 'Express', pass: true }, lc: { route: '1', dest: 'South Ferry', sub: 'Local' }, upEx: { route: '3', dest: 'Harlem–148 St', sub: 'Uptown' }, upLc: { route: '1', dest: 'Van Cortlandt Pk', sub: 'Uptown' },
    clock: [{ r: '1', d: 'South Ferry', m: 3 }, { r: '1', d: 'South Ferry', m: 9 }] },
  lex: { ex: { route: '4', dest: 'Crown Hts–Utica Av', sub: 'Express' }, lc: { route: '6', dest: 'Grand Central', sub: 'Local' }, upEx: { route: '5', dest: 'Eastchester', sub: 'Uptown' }, upLc: { route: '6', dest: 'Pelham Bay Park', sub: 'Uptown' },
    clock: [{ r: '4', d: 'Crown Hts–Utica Av', m: 3 }, { r: '6', d: 'Grand Central', m: 4 }, { r: '5', d: 'Flatbush Av', m: 8 }] },
  six: { ex: { route: '4', dest: 'Crown Hts–Utica Av', sub: 'Express', pass: true }, lc: { route: '6', dest: 'Grand Central', sub: 'Local' }, upEx: { route: '5', dest: 'Eastchester', sub: 'Uptown' }, upLc: { route: '6', dest: 'Pelham Bay Park', sub: 'Uptown' },
    clock: [{ r: '6', d: 'Grand Central', m: 2 }, { r: '6', d: 'Grand Central', m: 8 }] },
};

// the rides through the tunnel. list = the line strip; stops = where the pair decides; the last stop is the goal.
// over = where the train goes if they miss the goal (paper-map pixels for the pawn, and the minutes it costs)
import { st as _st } from './papermap.js';
export const RIDES = {
  s57Q: { route: 'Q', bound: 'a Coney Island–bound Q express',  dest: 'Coney Island', sub: 'Express', from: '57 St–7 Av', list: ['57 St', 'Times Sq', '34 St', '14 St', 'Canal St'], stops: [ST42, ST34], at: [810, _st(34)], over: { name: '14 St–Union Sq', cost: 11, pts: [[890, _st(28.5)], [990, _st(22.6)]] } },
  s57R: { route: 'R', bound: 'a Bay Ridge–bound R local',  dest: 'Bay Ridge–95 St', sub: 'Local', from: '57 St–7 Av', list: ['57 St', '49 St', 'Times Sq', '34 St', '28 St'], stops: [ST49, ST42, ST34], at: [810, _st(34)], over: { name: '28 St', cost: 6, pts: [[890, _st(28.5)]] } },
  timesQ: { route: 'Q', bound: 'a Coney Island–bound Q express',  dest: 'Coney Island', sub: 'Express', from: 'Times Sq–42 St', list: ['Times Sq', '34 St', '14 St', 'Canal St'], stops: [ST34L1], at: [810, _st(34)], over: { name: '14 St–Union Sq', cost: 11, pts: [[890, _st(28.5)], [990, _st(22.6)]] } },
  timesR: { route: 'R', bound: 'a Bay Ridge–bound R local',  dest: 'Bay Ridge–95 St', sub: 'Local', from: 'Times Sq–42 St', list: ['Times Sq', '34 St', '28 St', '23 St'], stops: [ST34L1], at: [810, _st(34)], over: { name: '28 St', cost: 6, pts: [[890, _st(28.5)]] } },
  s50_1: { route: '1', bound: 'a South Ferry–bound 1',  dest: 'South Ferry', sub: 'Local', from: '50 St', list: ['50 St', 'Times Sq', '34 St–Penn', '28 St'], stops: [ST42_1], at: [650, _st(42)], over: { name: '34 St–Penn Station', cost: 6, pts: [[650, _st(34)]] }, change: true },
  s59_4: { route: '4', bound: 'a Crown Heights–bound 4 express',  dest: 'Crown Hts–Utica Av', sub: 'Express', from: 'Lexington Av–59 St', list: ['59 St', 'Grand Central', '14 St', 'Brooklyn Br'], stops: [STGC], at: [1250, _st(42)], over: { name: '14 St–Union Sq', cost: 12, pts: [[1250, _st(22.6)]] }, change: true },
  s59_6: { route: '6', bound: 'a Grand Central–bound 6',  dest: 'Grand Central', sub: 'Local', from: 'Lexington Av–59 St', list: ['59 St', '51 St', 'Grand Central'], stops: [ST51, STGC6], at: [1250, _st(42)], change: true },
  s51_6: { route: '6', bound: 'a Grand Central–bound 6',  dest: 'Grand Central', sub: 'Local', from: '51 St', list: ['51 St', 'Grand Central'], stops: [STGC6], at: [1250, _st(42)], change: true },
  gcS: { route: 'S', dest: 'Times Sq', sub: 'Shuttle', from: 'Grand Central', list: ['Grand Central', 'Times Sq'], stops: [ST42_S], at: [665, _st(42.8)], change: true },
  // the 7 one stop east from Times Sq, to change to the B D F M at 5 Av–Bryant Pk (next = the hall after the last stop)
  ts7: { route: '7', bound: 'a Flushing–bound 7',  dest: 'Flushing–Main St', sub: 'Local', from: 'Times Sq–42 St', list: ['Times Sq', '5 Av', 'Grand Central', 'Vernon Blvd'], stops: [ST5AV_E], at: [970, _st(42)], over: { name: 'Grand Central–42 St', cost: 6, pts: [[1250, _st(42)]] }, change: true, next: 'bp' },
  // the B D F M one stop down 6 Av, from 42 St–Bryant Pk to 34 St–Herald Sq
  bpD: { route: 'F', bound: 'a Coney Island–bound F',  dest: 'Coney Island', sub: 'Local', from: '42 St–Bryant Pk', list: ['42 St', '34 St', '23 St', '14 St'], stops: [ST34F], at: [810, _st(34)], over: { name: '23 St', cost: 6, pts: [[810, _st(23)]] } },
  gc7: { route: '7', bound: 'a 34th Street–Hudson Yards–bound 7',  dest: '34 St–Hudson Yards', sub: 'Local', from: 'Grand Central', list: ['Grand Central', '5 Av', 'Times Sq', 'Hudson Yds'], stops: [ST5AV, ST42_7], at: [650, _st(42)], over: { name: '34 St–Hudson Yards', cost: 8, pts: [[560, _st(40.6)], [330, _st(36.3)], [230, _st(34)]] }, change: true },
};

// transfer halls: one hall with signed ways out; the pair walks the way they pick. ok = a way that leads on,
// ride = the next ride when that way is a train. hint = what they find at the end of a wrong way.
export const HALLS = {
  ts1: { key: 'ts1', name: 'Times Sq–42 St', band: '#b52b26', mosaic: 'TIMES SQ', from: 'the 1 train',
    ways: [
      { id: 'nqrw', text: 'Downtown & Uptown', routes: ['N', 'Q', 'R', 'W'], ok: true, re: /\b(n|q|r|w)\b(?:[\s,]*(?:and\s+)?\b(n|q|r|w)\b)+|\b(q|r) (train|line)s?\b|yellow/i },
      { id: 'seven', text: 'Flushing · Hudson Yards', routes: ['7'], ok: true, ride: 'ts7', re: /\b(7|seven) (train|line)s?\b|purple|flushing/i },   // one stop east to 5 Av, then the B D F M: longer, but it works
      { id: 'shuttle', text: 'Shuttle to Grand Central', routes: ['S'], find: 'The shuttle to Grand Central. That goes east, not down to 34 St.', re: /shuttle|grand central/i },
      { id: 'ace', text: '8 Av', routes: ['A', 'C', 'E'], find: 'The A C E trains on 8 Av. They go to Penn Station, not Herald Sq.', re: /\b(a|c|e)\b(?:[\s,]*(?:and\s+)?\b(a|c|e)\b)+|8(th)? (av|ave|avenue)|eighth|blue/i },
      { id: 'exit', text: 'Exit · 42 St & 7 Av', exit: true, find: 'Stairs up to the street. You would leave the station and pay again.', re: /\bexit\b|street|outside|stairs up/i },
    ] },
  gc: { key: 'gc', name: 'Grand Central–42 St', band: '#2e7d3e', mosaic: 'GRAND CENTRAL', from: 'the 6 train',
    ways: [
      { id: 'shuttle', text: 'Shuttle to Times Sq', routes: ['S'], ok: true, ride: 'gcS', re: /shuttle|\bs (train|line)\b/i },
      { id: 'seven', text: 'Hudson Yards · via Times Sq', routes: ['7'], ok: true, ride: 'gc7', re: /hudson|(7|seven) (train|line)s? (to|for|toward|towards) (times|hudson|34)|west(bound)?/i },
      { id: 'flushing', text: 'Flushing · Queens', routes: ['7'], find: 'The 7 to Flushing goes east, to Queens. Wrong way.', re: /flushing|queens|east(bound)?/i },
      { id: 'mn', text: 'Metro-North Railroad', find: 'Metro-North trains go out of the city. Not a subway.', re: /metro|railroad|north/i },
      { id: 'exit', text: 'Exit · 42 St & Lexington Av', exit: true, find: 'Stairs up to the street. You would leave the station and pay again.', re: /\bexit\b|street|outside|stairs up/i },
    ] },
  // 5 Av (7) and 42 St–Bryant Pk (B D F M) are one station joined by a passage
  bp: { key: 'bp', name: '5 Av–Bryant Pk', band: '#c4511c', mosaic: 'BRYANT PARK', from: 'the 7',
    ways: [
      { id: 'seven', text: 'Times Sq · Grand Central', routes: ['7'], find: 'Back to the 7 platform. The B D F M downstairs goes straight to 34 St.', re: /\b(7|seven) (train|line)s?\b|purple|back/i },
      { id: 'up', text: 'Uptown & Queens', routes: ['B', 'D', 'F', 'M'], find: 'The uptown platform. Uptown goes away from 34 St.', re: /uptown|queens|north/i },
      { id: 'exit', text: 'Exit · 42 St & 6 Av', exit: true, walk: 12, re: /\bexit\b|street|outside|stairs up|walk/i },
      { id: 'down', text: 'Downtown & Brooklyn', routes: ['B', 'D', 'F', 'M'], ok: true, ride: 'bpD', re: /downtown|brooklyn|south|\b(b|d|f|m)\b(?:[\s,]*(?:and\s+)?\b(b|d|f|m)\b)+|\b(b|d|f|m) (train|line)s?\b|orange/i },
    ] },
  tsS: { key: 'tsS', name: 'Times Sq–42 St', band: '#7a3a8c', mosaic: 'TIMES SQ', from: 'the shuttle or the 7',
    ways: [
      { id: 'nqrw', text: 'Downtown & Uptown', routes: ['N', 'Q', 'R', 'W'], ok: true, re: /\b(n|q|r|w)\b(?:[\s,]*(?:and\s+)?\b(n|q|r|w)\b)+|\b(q|r) (train|line)s?\b|yellow/i },
      { id: 'red', text: '7 Av', routes: ['1', '2', '3'], find: 'The 1 2 3 trains on 7 Av. They go to Penn Station, not Herald Sq.', re: /\b(1|2|3)\b(?:[\s,]*(?:and\s+)?\b(1|2|3)\b)+|red|7(th)? (av|ave|avenue)/i },
      { id: 'ace', text: '8 Av', routes: ['A', 'C', 'E'], find: 'The A C E trains on 8 Av. They go to Penn Station, not Herald Sq.', re: /\b(a|c|e)\b(?:[\s,]*(?:and\s+)?\b(a|c|e)\b)+|8(th)? (av|ave|avenue)|eighth|blue/i },
      { id: 'exit', text: 'Exit · 42 St & Broadway', exit: true, find: 'Stairs up to the street. You would leave the station and pay again.', re: /\bexit\b|street|outside|stairs up/i },
    ] },
};

// one level = where it starts, what the map step means, the rides and halls in order, and the surprises.
// legs: 'platform:<station key>' (stairs + train choice there) and 'hall:<key>'. Surprises: delay (the Q), hold (the train
// waits in the station), shuttleOut, exitClosed, emmaMoves. A number is the chance it happens.
export const PLANS = {
  1: { start: 'times', emma: 'a', legs: ['street', 'platform:times'], rides: { ex: 'timesQ', lc: 'timesR' }, events: {} },
  2: { start: 's57', emma: 'a', legs: ['street', 'platform:s57'], rides: { ex: 's57Q', lc: 's57R' }, events: { delay: 0.65 } },
  3: { start: 's50', emma: 'a', legs: ['street', 'platform:s50', 'hall:ts1', 'platform:times'], rides: { s50: { lc: 's50_1' }, times: { ex: 'timesQ', lc: 'timesR' } }, events: {} },
  4: { start: 's59', emma: 'b', legs: ['street', 'platform:s59', 'hall:gc', 'hall:tsS', 'platform:times'], rides: { s59: { ex: 's59_4', lc: 's59_6' }, times: { ex: 'timesQ', lc: 'timesR' } }, events: { shuttleOut: 1, hold: 1 } },
  5: { start: 's51', emma: 'b', legs: ['street', 'platform:s51', 'hall:gc', 'hall:tsS', 'platform:times'], rides: { s51: { lc: 's51_6' }, times: { ex: 'timesQ', lc: 'timesR' } }, events: { shuttleOut: 0.5, delay: 0.6, exitClosed: 1, emmaMoves: 0.5 } },
};
// levels 4 and 5 start on the East Side, where the 6 would run to 33 St. Not today: the 6 ends at Grand Central.
export const EMMA_B = {
  intro: ['Hi! I\'m at 350 5th Ave, the corner of 5 Av & W 34 St.', 'Heads up: the 6 is not running below Grand Central today. See you at 3:00!'],
  s33: 'The 6 to 33 St? It\'s not running below Grand Central today. Find another way!',
  moved: ['Change of plan! I\'m getting food in Koreatown.', 'Meet me at W 32 St & 6 Av instead. Same time!'],
  missedChange: 'You went past your stop! Ride back one stop and change there.',
  hold: 'Your train is stuck? Is there another one that goes to Herald Sq?',
};
