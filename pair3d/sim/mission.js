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
