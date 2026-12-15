# pair3d game spec (shared contract)

Two students sit at one PC and talk to each other in English to plan a subway trip in Midtown Manhattan. The browser only listens: AssemblyAI streaming STT with speaker labels gives turns `{who: "A"|"B", text}`. An AI director reads the talk and moves the game (judges steps, throws surprise events, gives one "try saying" hint). At the end an AI coach writes the feedback report. No pronunciation scoring. STT auto-corrects some grammar.

## World coordinates (3D scene, `main.js`)
- x = east (+), z = south (+). 1 unit ≈ a short block.
- Island polygon roughly x −10…10.8, z −8.2…9.6 (see `ISLAND` in main.js).
- Avenues (north–south streets) at x ∈ {−9, −6, −3, 0, 3, 6, 9}. Cross streets (east–west) at z = −3 + k·1.3334, k = −3…9 (so z ∈ {−7, −5.667, −4.333, −3, −1.667, −0.333, 1, 2.333, 3.667, 5, 6.333, 7.667, 9}).
- Subway lines are drawn as flat ribbons ON streets, so every line segment must be axis-aligned and lie on an avenue x or a street z (L-shaped polylines are fine).
- Real-world mapping used: 8th Ave x=−9, 7th Ave/Broadway x=−6, 6th Ave x=−3, 5th Ave x=0, Madison x=3, Park/Lexington x=6, 3rd Ave x=9. 42nd St z=−3, 34th St z=5. Each street step ≈ 2 real blocks.
- Landmark footprints (lines may pass along the edge streets but not through): Grand Central terminal x 4.9…7.1, z −4.15…−3.25 (sits on x=6 north of 42nd: lines on x=6 must stop at z=−3 or run underneath — treat GC as a station at (6,−3)); MetLife x 5…7, z −5.2…−4.4; Chrysler x 7.5…8.5, z −4.2…−3.3; Times Sq towers around x −7.8…−4.25, z −5.7…−1.8 (on blocks, not streets, except one tower ON avenue x=−6 at z −5.7…−5.0: no line on x=−6 north of z=−4.333); Empire State Building x −0.85…0.85, z 5.2…6.15 (ON avenue x=0: no line on x=0 between z 4.4 and 6.6). Bryant Park block x −2.69…−0.31, z −4.0…−3.2.

## `pair3d/network.js` (ES module, default-free named exports)
```js
export const STATIONS = {
  // id: { name, x, z, lines: ['N','Q',...], walkToGoal?: minutes }
  times: { name: 'Times Sq–42 St', x: -6, z: -3, lines: ['1','2','3','N','Q','R','W','S','7'] },
};
export const LINES = [
  // one entry per drawn ribbon (service group shares a ribbon). color is MTA hex.
  // stops: ordered station ids. path: ordered [x,z] points (polyline through the stops, axis-aligned).
  { id: 'NQRW', label: 'N', services: ['N','Q','R','W'], color: '#fccc0a', ink: '#1a1a1a', stops: [...], path: [[x,z],...] },
];
export const MISSIONS = {
  empire: {
    id: 'empire', goal: 'Get to the Empire State Building', goalName: 'Empire State Building',
    goalPos: { x: 0, z: 5.67 }, start: 'times', seconds: 360,
    // stations within a short walk of the goal
    exits: { herald: 3, s33: 4 },
    // a few events that make sense on this map (the AI may pick or invent similar ones)
    eventPool: [ { kind: 'closeStation', target: 'herald', title: '34 St–Herald Sq is closed!' }, ... ],
  },
};
// helpers
export function neighbors(stationId) {}          // [{to, line, minutes}]
export function routes(from, toSet, blocked) {}   // list of routes (array of legs {line, from, to}) up to 2 transfers, sorted by minutes
export function describeNetwork() {}             // compact plain-text description for the LLM prompt
```

## AI director: `POST /api/director`
Request: `{ code, mission: {id, goal, start, exits}, network: <describeNetwork() text>, state: {step, plan: [legs]|null, blocked: [...], events: [...], turnsSinceEvent}, turns: [{who,text}] (last ~12) }`
Response JSON (validated server-side, unknown fields dropped):
```json
{ "step": 0-5,
  "stepEvidence": {"who":"A","text":"..."} | null,
  "plan": [{"line":"NQRW","from":"times","to":"herald"}] | null,
  "event": null | {"kind":"closeStation"|"suspendLine"|"delay"|"crowd"|"wrongWay"|"lostItem"|"askHelp", "target":"<station or line id>", "title":"short English title", "detail":"one short English sentence", "quote":"the student words that triggered it"},
  "hint": {"for":"A"|"B","text":"short sentence frame with ___"},
  "agreed": true|false }
```
Steps: 1 said destination · 2 chose a route · 3 reacted to the problem · 4 found another way · 5 agreed and go. At most one event per mission before step 3, optional second small event later. Events must not make the goal unreachable (check with `routes`).

## AI coach: `POST /api/report`
Request: `{ code, mission, names: {A,B}, turns: [{who,text,t}], steps: [{n, who, text}], events: [...], seconds }`
Response JSON matches the report screen:
```json
{ "headline": "Great teamwork, Minji and Junho",
  "players": { "A": {"good": ["..",".."], "next": {"text":"..","example":".."}}, "B": {...} },
  "teamwork": "one sentence",
  "better": [{"said":"..","better":"..","why":".."}],   // max 3, only real quotes
  "phrasesUsed": [".."], "phrasesNext": [".."] }
```
Counts (turns, questions, talk %) are computed client-side, not by the LLM.

LLM: reuse `api/judge.js` pattern (opencode endpoints, model env `DIRECTOR_MODEL`/`REPORT_MODEL` default `deepseek-v4.1-flash`, `OPENCODE_API_KEY`). Class-code gate like `api/stt-token.js` (`CLASS_CODE`). Never log transcripts.
