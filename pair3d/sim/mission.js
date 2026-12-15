// The mission as data: every point where the two players must talk and decide.
// The game never shows these options on screen — the players read the place (map, signs, clocks,
// announcements) and say what they want to do. Wrong options are real: the game plays them out.
//
// option: { id, label (for the director and the "you chose" chip), keys (words a hint must not use), re (local matcher), weak? }
// frames: sentence starters shown as "try saying" after a silence; they help to speak, never give the answer.
// demo:   lines for the scripted demo, keyed by run type.

const n34 = '(?:34|thirty[- ]?four)(?:th)?';
export const MISSION = {
  id: 'emma34', title: 'Meet Emma', goal: 'Meet Emma at 5 Av & W 34 St by 3:00 PM',
  startMin: 14 * 60 + 40, dueMin: 15 * 60,
  address: '350 5th Ave', corner: '5 Av & W 34 St', from: 'Times Sq–42 St',
};

export const D = {
  map: {
    id: 'map', step: 1, title: 'Which station is closest to Emma?', light: false,
    situation: 'The players look at a paper subway map of Midtown Manhattan. They are at Times Sq-42 St. Their friend Emma waits at 350 5th Ave, the corner of 5 Av and W 34 St. They must pick the station to ride to. Several stations are on 34 St: 34 St-Herald Sq (6 Av, N Q R W and B D F M), 34 St-Penn Station (7 Av and 8 Av), 34 St-Hudson Yards (far west). 33 St is on the 6 line (Park Av). A station named "5 Av" is on 42 St, not 34 St.',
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
    situation: 'The players stand on the street at Times Sq. There are two subway entrances. One sign says "Times Sq-42 St N Q R W". The other, further down the block, says "7 Av 1 2 3". They decided to ride to 34 St-Herald Sq, which is on the N Q R W line. They must choose an entrance.',
    question: 'Which entrance do you need?',
    options: [
      { id: 'nqrw', label: 'the N Q R W entrance', keys: ['n q r w', 'yellow'], re: /\b(n|q|r|w)\b(?:[\s,]*(?:and\s+)?\b(n|q|r|w)\b)+|\b(n|q|r|w) (train|line)s?\b|yellow|this (one|entrance)|near(er|est)? (one|entrance)|green (globe|light|ball)s?/i },
      { id: 'e123', label: 'the 1 2 3 entrance on 7 Av', keys: ['1 2 3', 'red'], re: /\b(1|one)[\s,]+(2|two)[\s,]+(and\s+)?(3|three)\b|\b(1|2|3) (train|line)s?\b|\bred (line|one)\b|that (one|entrance)|other (one|entrance)|far (one|entrance)|(7|seven|seventh|7th) (av|ave|avenue)/i },
    ],
    frames: { A: ['Which lines stop at ___?', 'I think we need the ___ line, because …'], B: ['What does that sign say?', 'Do you see the letters on the ___?'] },
    demo: {
      good: [['B', 'Which lines go to Herald Square?', 2.4], ['A', 'The map says N, Q, R and W.', 3.2], ['B', 'This entrance says N Q R W. Let\'s use this one.', 3.6], ['A', 'Sounds good.', 1.8]],
      oops: [['B', 'Which lines go to Herald Square?', 2.4], ['A', 'The map says N, Q, R and W.', 3.2], ['B', 'This entrance says N Q R W. Let\'s use this one.', 3.6], ['A', 'Sounds good.', 1.8]],
    },
  },
  entranceBack: {
    id: 'entranceBack', step: 2, title: 'Is this the right entrance?', light: true,
    situation: 'The players walked to the wrong entrance. Its sign says "7 Av 1 2 3". They need the N Q R W line. They should notice and decide to go back to the other entrance.',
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
    situation: 'The players are inside Times Sq-42 St station, past the turnstiles. Two stairways lead to two different platforms. One sign says "Downtown & Brooklyn N Q R W", the other "Uptown & Queens N Q R W". They are at 42 St and want to go to 34 St, so the street numbers go down: that is downtown. They must choose a stairway.',
    question: 'Which stairs go to 34th Street?',
    options: [
      { id: 'downtown', label: 'the Downtown & Brooklyn stairs', keys: ['downtown', 'brooklyn', 'south'], re: /down\s?town|brooklyn|\bsouth\b/i },
      { id: 'uptown', label: 'the Uptown & Queens stairs', keys: ['uptown', 'queens', 'north'], re: /up\s?town|queens|\bnorth\b/i },
    ],
    frames: { A: ['Is 34th Street ___ or ___ from here?', 'I think it is ___, because the numbers go …'], B: ['We are at ___ Street now, so …', 'What does that sign say?'] },
    demo: {
      good: [['B', 'Which way is 34th Street?', 2.4], ['A', 'We are at 42nd Street. The numbers go down, so it is downtown.', 4.2], ['B', 'Okay, downtown. Let\'s take those stairs.', 3.0]],
      oops: [['B', 'I see two signs. Uptown and downtown.', 2.6], ['A', 'Emma is in the middle of the city. Maybe uptown?', 3.6], ['B', 'Okay, let\'s try uptown.', 2.6]],
    },
  },
  wrongPlatform: {
    id: 'wrongPlatform', step: 4, title: 'Is this your platform?', light: true,
    situation: 'The players went down the wrong stairs. They are on the Uptown & Queens platform. A sign says "Uptown & Queens". An uptown W train to Astoria is arriving; its next stop is 49 St. They want 34 St, which is downtown. They should notice and go back up to the other platform, not board this train.',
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
    situation: 'The players are on the downtown platform at Times Sq-42 St. One side is the express track (N and Q, next stop 34 St-Herald Sq). The other side is the local track (R and W, every stop: 34 St, 28 St, 23 St). The countdown clock shows the Q in 2 minutes and the R in 5 minutes. Both stop at 34 St-Herald Sq. They must choose which train to take.',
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
    situation: 'The players are riding a downtown train from Times Sq-42 St. The announcement said: "The next stop is 34th Street-Herald Square." They want 34 St-Herald Sq. They must decide together whether to get off at the next stop or stay on. The doors will close soon.',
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
    situation: 'The players came out of the wrong exit, at 32 St and 6 Av. Emma is not there. She texted that she is at 34 St and 5 Av, two blocks north and one avenue east. They should say where they need to walk.',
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
  e123: 'The 1 2 3 goes to Penn Station, not Herald Sq. Look for N Q R W!',
  late5: 'It\'s almost 3. Where are you?',
  lost: 'I don\'t see you! I\'m at 34th & 5th. Which exit did you take?',
  missed: 'You missed the stop?! Come back one stop — I\'ll wait.',
};

// The talk guide: what the pair should talk about at each decision, in order. It never says the answer;
// it says which question to ask next and where on the screen the answer can be read.
//   talk:  { t: the topic, sub: where to look, re: a turn that matches has covered it, pins: scene objects it points at,
//            say: sentence starters for whoever speaks next }. The last item is always "decide together".
//   signs: readable copies of what is written in the scene ("Signs here"). n ties a card to a talk item.
const decide = sub => ({ t: 'Decide together', sub, decide: true, say: ['How about ___?', 'I think we should ___, because …'], agree: ['Sounds good. Let\'s ___.', 'I agree. Let\'s go.'] });
const GUIDE = {
  map: {
    talk: [
      { t: 'Where is Emma?', sub: 'Read her text. Find the street and the avenue on the map.', re: /emma|\b(5|five|fifth|5th)\b|\b34|thirty|avenue|corner|where is/i, say: ['Where is ___ Street on the map?', 'Emma is at ___ and ___.'] },
      { t: 'Which stations are near her?', sub: 'More than one station is on that street.', re: /station|herald|penn|hudson|bryant|near|close|far/i, say: ['Which station is near ___ Avenue?', 'Is ___ closer than ___?'] },
      decide('Say the name of the station you choose.'),
    ],
  },
  entrance: {
    talk: [
      { t: 'What do the two entrance signs say?', sub: 'There is one here and one down the block.', pins: ['entSign', 'e2'], re: /sign|says?|letters?|entrance|\bn\b.*\bq\b|\b1\b.*\b2\b|one two/i, say: ['What does that sign say?', 'This sign says ___.'] },
      { t: 'Which lines go to your station?', sub: 'Open the map (M) and check.', re: /lines?|map|herald|go(es)? to|stops? at|need/i, say: ['Which lines stop at ___?', 'The map says ___.'] },
      decide('Say which entrance you will use.'),
    ],
    signs: [{ n: 1, head: 'Entrance here', big: 'Times Sq–42 St', routes: 'N Q R W' }, { n: 1, head: 'Entrance down the block', big: '7 Av', routes: '1 2 3' }],
  },
  entranceBack: {
    talk: [
      { t: 'What does this sign say?', sub: 'Is it the line you need?', pins: ['e2'], re: /sign|says?|\b1\b|\b2\b|\b3\b|one|line|need|wrong/i, say: ['This sign says ___. We need ___.'] },
      decide('Say where you will go.'),
    ],
    signs: [{ n: 1, head: 'This entrance', big: '7 Av', routes: '1 2 3' }],
  },
  pay: {
    talk: [
      { t: 'How do you pay here?', sub: 'Look at the reader on the turnstile.', pins: ['gates'], re: /pay|ticket|tap|card|phone|how much|omny|dollar|need a/i, say: ['Do we need a ___?', 'Can we ___ a phone here?'] },
      decide('Say how you will pay.'),
    ],
    signs: [{ n: 1, head: 'On the turnstile', big: 'TAP HERE', note: 'OMNY reader · phone or contactless card · $3 a ride' }],
  },
  stairs: {
    talk: [
      { t: 'What do the two signs say?', sub: 'Each stairway goes to a different platform.', pins: ['sDown', 'sUp'], re: /signs?|says?|up\s?town|down\s?town|brooklyn|queens|stairs/i, say: ['What does that sign say?', 'I see two signs. ___ and ___.'] },
      { t: 'Which way is 34th Street from here?', sub: 'You are at 42nd Street now.', re: /\b34|thirty|\b42|forty|numbers?|which way|go(es)? (up|down)|north|south|from here/i, say: ['We are at ___ Street now, so …', 'Is 34th Street ___ or ___ from here?'] },
      decide('Say which stairs you will take.'),
    ],
    signs: [{ n: 1, head: 'Stairs on the left', big: 'Downtown & Brooklyn', routes: 'N Q R W' }, { n: 1, head: 'Stairs on the right', big: 'Uptown & Queens', routes: 'N Q R W' }],
  },
  wrongPlatform: {
    talk: [
      { t: 'What does the platform sign say?', sub: 'Listen to the announcement, too.', pins: ['up'], re: /sign|says?|said|up\s?town|queens|astoria|\b49|next stop|announce/i, say: ['This sign says ___. Is that right?', 'The next stop is ___.'] },
      decide('Say what you will do.'),
    ],
    signs: [{ n: 1, head: 'Platform sign', big: 'Uptown & Queens', routes: 'N Q R W' }, { pa: true }],
  },
  train: {
    talk: [
      { t: 'When does each train come?', sub: 'Read the countdown clock.', pins: ['clock'], re: /minutes?|\bmin\b|clock|when|how long|comes? in|first|soon|wait/i, say: ['The clock says the ___ comes in ___ minutes.', 'When does the ___ come?'] },
      { t: 'Where does each train stop?', sub: 'Look at the two track signs.', pins: ['ex', 'lc'], re: /stops?|express|local|\b34|next/i, say: ['Does the ___ stop at 34th Street?', 'What is the difference between express and ___?'] },
      decide('Say which train you will take.'),
    ],
    signs: [{ n: 1, clock: true }, { n: 2, head: 'Track sign', big: 'Express', routes: 'N Q', note: 'Next stop 34 St–Herald Sq' }, { n: 2, head: 'Track sign', big: 'Local', routes: 'R W', note: 'All stops · 34 St · 28 St · 23 St' }],
  },
  delay: {
    talk: [
      { t: 'What changed?', sub: 'Read the countdown clock again.', pins: ['clock'], re: /delay|late|\b12\b|twelve|minutes?|clock|how long|oh no|problem/i, say: ['Oh no! The ___ is delayed.', 'How long is the ___ now?'] },
      { t: 'Is there another train to 34th Street?', sub: 'Look at the other track sign.', pins: ['lc'], re: /other|another|also|too\b|local|\br\b|stops?|instead/i, say: ['Does the ___ also stop at 34th Street?', 'What about the ___ train?'] },
      decide('Wait, or change trains? Say it.'),
    ],
    signs: [{ n: 1, clock: true }, { n: 2, head: 'Track sign', big: 'Local', routes: 'R W', note: 'All stops · 34 St · 28 St · 23 St' }, { pa: true }],
  },
  getOff: {
    talk: [
      { t: 'What did the announcement say?', sub: 'It names the next stop.', re: /announce|say|said|hear|heard|next stop/i, say: ['What did the announcement ___?', 'I heard ___.'] },
      { t: 'Is that your stop?', sub: 'Look at the line map over the doors.', re: /our stop|\b34|herald|how many|stops?|station|where/i, say: ['Is the next stop ___?', 'How many stops is it?'] },
      decide('Get off, or stay on? Say it before the doors close.'),
    ],
    signs: [{ pa: true }],
  },
  exit: {
    talk: [
      { t: 'What do the two exit signs say?', sub: 'Each one names a street corner.', pins: ['exit0', 'exit1'], re: /exits?|signs?|says?|broadway|\b32|two/i, say: ['What do the exit signs ___?', 'One says ___ and the other says ___.'] },
      { t: 'Where is Emma waiting?', sub: 'Open her text again (E).', re: /emma|she|\b(5|five|fifth|5th)\b|corner|waiting|which street/i, say: ['Which street is Emma ___?', 'Emma said the corner of ___ and ___.'] },
      decide('Say which exit you will take.'),
    ],
    signs: [{ n: 1, head: 'Exit sign', big: '34 St & Broadway', note: 'North end of the platform' }, { n: 1, head: 'Exit sign', big: '32 St & 6 Av', note: 'South end of the platform' }],
  },
  lost: {
    talk: [
      { t: 'Where are you now?', sub: 'Read the street signs on the corner.', pins: ['pole'], re: /\b32|(6|six|sixth|6th)|we are|where|corner|street sign/i, say: ['We are on ___ Street. Emma is on ___ Street.'] },
      decide('Say where you will walk.'),
    ],
    signs: [{ n: 1, head: 'Street signs here', big: 'W 32 St & 6 Av' }],
  },
};
for (const k of Object.keys(GUIDE)) Object.assign(D[k], GUIDE[k]);
