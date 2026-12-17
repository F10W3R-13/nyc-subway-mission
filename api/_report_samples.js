// Made-up trips for checking the coach report (GET /api/ai-health?code=...&sample=1|2|3|all).
// Talk is written the way Korean high-school speakers really sound through speech-to-text: short, some Korean-English, many "okay".
// the question on screen for each scene, as the game sends it
const Q = { map: "Which station is closest to Emma?", entrance: "Which entrance do you need?", pay: "How do you get through the gate?", stairs: "Which stairs go to 34th Street?",
  wrongPlatform: "Is this your platform?", train: "Which train will you take?", getOff: "Where do you get off?", exit: "Which exit is closest to Emma?" };
const T = (scene, rows) => rows.map(([who, text]) => ({ who, text, scene: Q[scene] }));
module.exports = [
  { // 1: level 2, both talk, few reasons, one wrong platform
    names: { A: "Minji", B: "Hyun" }, level: 2, seconds: 540, events: [],
    mission: { goal: "Meet Emma at 5 Av & W 34 St by 3:00 PM" },
    legs: [{ text: "Picked 34 St–Herald Sq on the map", ok: true }, { text: "Took the 57 St–7 Av N Q R W entrance", ok: true }, { text: "Tapped in at the turnstile", ok: true },
      { text: "Took the Uptown & Queens stairs", ok: false, cost: 4 }, { text: "Went back upstairs to read the signs again", ok: true, cost: 1 }, { text: "Took the Downtown & Brooklyn stairs", ok: true },
      { text: "Chose the Q express", ok: true }, { text: "Got off at 34 St–Herald Sq", ok: true }, { text: "Took the exit to 6 Av & W 35 St", ok: true }],
    turns: [
      ...T("map", [["A", "Where is Emma?"], ["B", "Emma is 5 Avenue and 34 street."], ["A", "So Herald Square?"], ["B", "Yes. Herald square is close."], ["A", "Okay."]]),
      ...T("entrance", [["B", "This entrance has N Q R W."], ["A", "Okay go."]]),
      ...T("pay", [["A", "We tap the card."], ["B", "Yes."]]),
      ...T("stairs", [["B", "Uptown or downtown?"], ["A", "Uptown I think."], ["B", "Okay."]]),
      ...T("wrongPlatform", [["A", "Next stop is Lexington. It is wrong."], ["B", "Oh no. We go back."], ["A", "Yes go back."]]),
      ...T("stairs", [["B", "Downtown. Because 34 is small number."], ["A", "Okay, downtown."]]),
      ...T("train", [["A", "Q is express, two minutes."], ["B", "R is five minutes."], ["A", "Q is fast. Let's take Q."], ["B", "Sounds good."]]),
      ...T("getOff", [["B", "Herald square. We get off."], ["A", "Yes."]]),
      ...T("exit", [["A", "Which exit?"], ["B", "35 street and 6 avenue. It is close to Emma."], ["A", "Okay let's go."]]),
    ] },
  { // 2: level 3, A leads almost everything, B mostly agrees, one missed stop
    names: { A: "Seojun", B: "Yuna" }, level: 3, seconds: 720, events: [],
    mission: { goal: "Meet Emma at 5 Av & W 34 St by 3:00 PM" },
    legs: [{ text: "Picked 34 St–Herald Sq on the map", ok: true }, { text: "Took the 50 St 1 entrance", ok: true }, { text: "Tapped in at the turnstile", ok: true },
      { text: "Took the Downtown & Brooklyn stairs", ok: true }, { text: "Chose the 1 local", ok: true }, { text: "Missed the stop and rode to 34 St–Penn Station", ok: false, cost: 7 },
      { text: "Took the exit to 7 Av & W 34 St", ok: true }],
    turns: [
      ...T("map", [["A", "Emma is at 5th Avenue and 34th Street, so the closest station is Herald Square, I think we should go there."], ["B", "Okay."], ["A", "But the 1 train doesn't stop at Herald Square, so we have to change at Times Square."], ["B", "Yes."]]),
      ...T("entrance", [["A", "This entrance says 1 train downtown, so this is right."], ["B", "Okay good."]]),
      ...T("pay", [["A", "Just tap the phone here."]]),
      ...T("stairs", [["A", "We are going down to 34, so downtown stairs."], ["B", "Yes downtown."]]),
      ...T("train", [["A", "There is only the 1 train here. Let's take it."], ["B", "Okay."]]),
      ...T("getOff", [["A", "Is this Times Square? I think it's the next one."], ["B", "I don't know."], ["A", "Let's stay on."], ["B", "Okay."], ["A", "Oh no, this is Penn Station, we missed Times Square."], ["B", "Sorry."]]),
      ...T("exit", [["A", "We can walk from here. Seventh Avenue exit, then walk east to Fifth."], ["B", "Okay let's go."]]),
    ] },
  { // 3: level 1, a good team: reasons, questions, a disagreement
    names: { A: "Jiwoo", B: "Daeun" }, level: 1, seconds: 360, events: [],
    mission: { goal: "Meet Emma at 5 Av & W 34 St by 3:00 PM" },
    legs: [{ text: "Picked 34 St–Herald Sq on the map", ok: true }, { text: "Took the Times Sq–42 St N Q R W entrance", ok: true }, { text: "Tapped in at the turnstile", ok: true },
      { text: "Took the Downtown & Brooklyn stairs", ok: true }, { text: "Chose the Q express", ok: true }, { text: "Got off at 34 St–Herald Sq", ok: true }, { text: "Took the exit to Broadway & W 34 St", ok: true }],
    turns: [
      ...T("map", [["A", "Where do we need to go?"], ["B", "Emma's text says 5th Avenue and 34th Street."], ["A", "What do you think, Herald Square or Penn Station?"], ["B", "Herald Square, because it's closer to 5th Avenue."], ["A", "Sounds good."]]),
      ...T("entrance", [["B", "How about this entrance? It says N Q R W."], ["A", "Yes, the Q goes to Herald Square."]]),
      ...T("stairs", [["A", "Uptown or downtown?"], ["B", "We're on 42nd and Emma is on 34th, so downtown."], ["A", "Right, the numbers go down."]]),
      ...T("train", [["B", "Why don't we take the R? It's a local."], ["A", "Hmm, the Q comes in 2 minutes and it's express. I think the Q is faster."], ["B", "Okay, you're right. Let's take the Q."]]),
      ...T("getOff", [["A", "The announcement said 34th Street Herald Square. This is our stop."], ["B", "Let's get off."]]),
      ...T("exit", [["B", "Which exit is closest to Emma?"], ["A", "Broadway and 34th Street. Then we walk east."], ["B", "Okay, let's go!"]]),
    ] },
];
