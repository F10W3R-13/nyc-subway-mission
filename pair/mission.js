// Mission data for the pair game, plus the rule-based director that turns what students say into game events.
// The map uses the same 1440×920 coordinates as the approved mockup.
window.MISSIONS = {
  empire: {
    id: "empire",
    goal: "Get to the Empire State Building",
    seconds: 300,
    start: "times",
    stations: {
      times: { x: 380, y: 250, name: "Times Sq", label: [326, 258, "end"] },
      gc:    { x: 780, y: 250, name: "Grand Central", label: [780, 206, "middle"] },
      s33:   { x: 780, y: 560, name: "33 St", label: [824, 568, "start"] },
      s34:   { x: 380, y: 560, name: "34 St", label: [330, 568, "end"] }
    },
    target: { x: 580, y: 700 },
    lines: [
      { id: "N", color: "#fccc0a", ink: "#141a2e", path: ["times", "s34"], badge: [380, 405] },
      { id: "S", color: "#808183", ink: "#fff",    path: ["times", "gc"],  badge: [580, 250] },
      { id: "6", color: "#00933c", ink: "#fff",    path: ["gc", "s33"],    badge: [780, 405] }
    ],
    walks: ["s34", "s33"], // stations with a short walk to the target
    routes: {
      west: { name: "the N train to 34th Street", stops: ["times", "s34"], words: /\b(n|yellow)\s*(train|line)\b|\bthe n\b|\b34(th)?\b|thirty[- ]?fourth|herald/i },
      east: { name: "the shuttle and the 6 train", stops: ["times", "gc", "s33"], words: /shuttle|\bs\s*(train|line)\b|grand central|\b(6|six)\s*(train|line)?\b|\b33(rd)?\b|thirty[- ]?third|green (train|line)/i }
    },
    // What goes wrong depends on the route the pair picked first.
    events: {
      west: { title: "34th Street is closed!", ask: "Find another way together.", blocks: { station: "s34", line: "N" } },
      east: { title: "The shuttle is not running!", ask: "Find another way together.", blocks: { line: "S" } }
    },
    // Five checkpoints shown as dots at the top.
    steps: [
      { id: "dest",     hint: "Where do we need to go?" },
      { id: "plan",     hint: "How about we take the …?" },
      { id: "react",    hint: "Oh no! What can we do?" },
      { id: "replan",   hint: "Why don't we take … instead?" },
      { id: "agree",    hint: "Sounds good. Let's go!" }
    ],
    nudge: who => `${who}, what do you think?`
  }
};

// Rule-based director: fast, free and offline. Later an LLM can sit in front of it; these rules stay as the fallback.
window.RuleDirector = function (M) {
  const DEST = /empire|state building/i;
  const AGREE = /sounds good|let'?s go|let'?s do (it|that)|good idea|i agree|agreed|\bokay\b|\bok\b|\byes\b|\bsure\b|\bgreat\b|\bperfect\b|\bdeal\b|why not/i;
  const s = { step: 0, first: null, second: null, event: null, proposer: null, done: false };

  function routeIn(text) {
    const hits = Object.keys(M.routes).filter(k => M.routes[k].words.test(text));
    return hits.length === 1 ? hits[0] : hits.length ? hits.find(k => k !== s.first) || null : null;
  }

  // turn: {text, who: "A"|"B"|null}. Returns a list of actions for the game.
  function onTurn(turn) {
    const out = [], t = turn.text || "";
    if (s.done || !t.trim()) return out;
    const pass = n => { while (s.step < n) { s.step++; out.push({ type: "step", n: s.step }); } };
    if (s.step < 1 && DEST.test(t)) pass(1);
    if (s.step < 2) {
      const r = routeIn(t);
      if (r) { pass(2); s.first = r; s.event = M.events[r]; out.push({ type: "event", route: r, event: s.event, quote: t }); }
      return out;
    }
    if (s.step === 2) { pass(3); } // any words after the surprise count as reacting to it
    if (s.step === 3) {
      const r = routeIn(t);
      if (r && r !== s.first) { s.second = r; s.proposer = turn.who; pass(4); out.push({ type: "route", route: r }); return out; }
      if (r === s.first) out.push({ type: "blocked" });
      return out;
    }
    if (s.step === 4) {
      const other = !s.proposer || !turn.who || turn.who !== s.proposer;
      if (AGREE.test(t) && other) { pass(5); s.done = true; out.push({ type: "arrive", route: s.second }); }
      else { const r = routeIn(t); if (r === s.first) out.push({ type: "blocked" }); }
    }
    return out;
  }
  return { onTurn, state: s };
};
