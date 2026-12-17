// The conversation: who said what, where it comes from (microphone, keyboard, or the scripted demo),
// and decide() — wait at a decision point until the two players have talked their way to a choice.
import { clock, wait, onTick } from './core.js';
import { askScene, ruleScene, confident, nextSpeaker, directorConfig, aiOn } from './director.js';
import '../../pair/stt.js';

export const talk = {
  names: { A: 'Minji', B: 'Junho' },
  mode: 'keys',            // 'mic' | 'keys' | 'demo'
  demo: 'good',            // which demo script
  turns: [],               // every final turn of the run: { who, text, t, scene }
  lastTurnAt: 0,
  ui: { caption() {}, status() {}, hint() {}, mic() {} },
  scene: '',
  t0: 0,
};
const listeners = new Set();

// a final sentence from a player
export function say(who, text) {
  text = String(text || '').replace(/\s+/g, ' ').trim();
  if (!text || (who !== 'A' && who !== 'B')) return;
  const turn = { who, text, t: Math.round(clock.t - talk.t0), scene: talk.scene };
  talk.turns.push(turn); talk.lastTurnAt = clock.t;
  talk.ui.caption(who, text, true);
  for (const fn of [...listeners]) fn(turn);
}
export function resetTalk() { talk.turns.length = 0; talk.t0 = clock.t; talk.lastTurnAt = clock.t; demoPos.clear(); }

// ---------- microphone (AssemblyAI streaming with speaker labels) ----------
// The service labels voices "A", "B" in the order it first hears them. setup maps a label to a player
// (voice check), and swapPlayers() flips the two if the game got them the wrong way round.
const mic = { session: null, map: {}, seen: {}, waiting: null, gen: null };
export const micOn = () => !!mic.session;
export async function startMic(code, deviceId = '') {
  if (mic.session) return true;
  if (!window.STT || !navigator.mediaDevices) throw new Error('no_mic');
  const source = await window.STT.mic(deviceId);
  mic.session = await window.STT.start({ code, source, maxSpeakers: 2,
    onStatus: (s, d) => { if (s === 'error') { if (mic.fail) mic.fail(new Error('mic')); mic.session = null; } talk.ui.mic(s, d); },
    onTurn: u => {
      if (!u.text || talk.muted) return;
      // a reconnected session names voices from scratch ("A" = whoever it hears first), so drop the old labels
      if (u.session !== mic.gen) { if (mic.gen != null && !mic.waiting) mic.map = {}; mic.gen = u.session; }
      const label = u.speaker && u.speaker !== 'PENDING' ? u.speaker : null;
      if (mic.waiting) { if (u.final) mic.waiting(label, u.text); return; }
      const who = label ? playerOf(label) : null;
      if (!u.final) { talk.ui.caption(who, u.text, false); return; }
      if (mic.seen[u.order]) return; mic.seen[u.order] = 1;
      say(who || nextSpeaker(talk.turns), u.text);
    } });
  return true;
}
function playerOf(label) {
  if (!mic.map[label]) {   // a voice not tied to a player yet: the player whose turn it most likely is, else the one not yet taken
    const used = Object.values(mic.map), guess = nextSpeaker(talk.turns);
    mic.map[label] = !used.length ? guess : used.includes('A') ? 'B' : 'A';
  }
  return mic.map[label];
}
// voice check: resolves with what the next speaker said, and ties their voice to `who`
// A short turn comes back unlabelled ("PENDING"), and the first turns of a session can get the wrong label,
// so a turn that has no label, or the label the other player already has, is not taken: onRetry(why) asks again.
export function hearPlayer(who, onRetry = () => {}) {
  return new Promise((res, rej) => { mic.fail = e => { mic.waiting = null; mic.fail = null; rej(e); }; mic.waiting = (label, text) => {
    if (!label) return onRetry('short');
    if (mic.map[label] && mic.map[label] !== who) return onRetry('same');
    mic.waiting = null; mic.fail = null;
    for (const k of Object.keys(mic.map)) if (mic.map[k] === who) delete mic.map[k];
    mic.map[label] = who; res(text);
  }; });
}
export function swapPlayers() { for (const k of Object.keys(mic.map)) mic.map[k] = mic.map[k] === 'A' ? 'B' : 'A'; }
export async function stopMic() { const s = mic.session; mic.session = null; mic.waiting = null; mic.map = {}; mic.seen = {}; mic.gen = null; if (s) await s.stop().catch(() => {}); }
export const micLevel = () => (mic.session ? mic.session.level() : 0);

// ---------- decide ----------
const demoPos = new Map();
// Wait until the pair has agreed on one of d.options (by talking). Resolves with
// { choice, proposer, quote, event, timedOut }. `until` is an optional promise: when it settles first, the
// decision ends with whatever was agreed so far (timedOut: true) — used for the train doors.
export function decide(d, { until = null, hintAfter = 14 } = {}) {
  talk.scene = d.id;
  const start = talk.turns.length;
  let done = false, seq = 0, last = { choice: null, proposer: null, agreed: false }, hintI = 0, hintAt = clock.t + hintAfter, aiHint = null, evt = null;
  talk.lastTurnAt = clock.t;
  return new Promise(resolve => {
    const finish = (r, timedOut = false) => {
      if (done) return; done = true; talk.pick = null; listeners.delete(onTurn); offTick(); talk.ui.hint(null);
      const mine = talk.turns.slice(start);
      const q = [...mine].reverse().find(t => t.who === r.proposer) || mine[mine.length - 1] || null;
      resolve({ choice: r.agreed || timedOut ? r.choice : null, agreed: !!r.agreed, proposer: r.proposer, quote: q, event: evt, timedOut, turns: mine.length });
    };
    const show = r => {
      last = r;
      const o = d.options.find(x => x.id === r.choice);
      if (!o) return;   // a turn with no new choice in it leaves the shown proposal and its Go button alone (Not yet clears it)
      talk.ui.status({ who: r.proposer, label: o.label, choice: o.id, agreed: r.agreed && (r.final || talk.mode === 'demo' || talk.auto), other: r.proposer === 'A' ? 'B' : 'A' });
    };
    const onTurn = async () => {
      const mine = talk.turns.slice(start), my = ++seq;
      hintAt = clock.t + hintAfter; talk.ui.hint(null);
      const local = ruleScene(d, mine);
      show(local);
      const ai = askScene(d, mine, talk.names);            // the LLM always hears the turn (it also picks events and hints)
      const auto = talk.mode === 'demo' || talk.auto;   // outside the demo the pair confirms with Go; the game never guesses that "okay" meant yes
      // with the AI on, even the demo waits for its judgement (so it can be watched); the rules finish only without it
      if (auto && confident(local) && !(d.events && d.events.length) && !aiOn()) { finish(local); return; }
      const r = await ai;
      if (done || my !== seq) return;
      if (r.source === 'ai') { if (r.hint) aiHint = r.hint; if (r.event) evt = r.event; show(r); if (r.agreed && auto) finish(r); else if (auto && r.choice && confident(local) && local.choice === r.choice) finish({ ...r, agreed: true }); }
      else if (auto && confident(local)) finish(local);
    };
    listeners.add(onTurn);
    // the Go button: the pair confirms a choice by hand, so the game never has to guess whether "okay" meant yes
    talk.pick = (choice, who) => { if (done) return; const r = { choice, proposer: who || last.proposer || nextSpeaker(talk.turns.slice(start)), agreed: true, final: true }; show(r); finish(r); };
    // a "try saying" frame after a silence; it rotates between the two players
    const offTick = onTick(() => {
      if (done || clock.t < hintAt) return;
      hintAt = clock.t + hintAfter + 6;
      const who = aiHint ? aiHint.for : nextSpeaker(talk.turns.slice(start));
      const list = (d.frames && d.frames[who]) || [];
      const text = aiHint ? aiHint.text : list[hintI++ % Math.max(1, list.length)];
      aiHint = null;
      if (text) talk.ui.hint({ who, text });
    });
    if (until) until.then(() => finish(last, true));
    // the demo speaks the scripted lines for this decision, one after another
    if (talk.mode === 'demo') (async () => {
      const lines = (d.demo && (d.demo[talk.demo] || d.demo.good)) || [];
      let i = demoPos.get(d.id) || 0;
      while (!done && i < lines.length) {
        const [who, text, sec] = lines[i];
        await wait(sec * 0.45); if (done) break;
        talk.ui.caption(who, text, false);
        await wait(sec * 0.55); if (done) break;
        demoPos.set(d.id, ++i); say(who, text);
        await wait(0.5);
      }
      // the script often says "this one" without naming it: when it is over and nothing was decided, the pair
      // settles on the choice the game judges best, so the demo never waits for a click
      await wait(1.6); if (done || !d.options || !d.options.length) return;
      const ids = d.options.map(o => o.id);
      talk.pick(ids.includes(d.best) ? d.best : ids[0], nextSpeaker(talk.turns.slice(start)));
    })();
  });
}
// ask for a "try saying" frame now (the Hint key)
export function hintNow(d) {
  const who = nextSpeaker(talk.turns.filter(t => t.scene === d.id));
  const list = (d.frames && d.frames[who]) || [];
  if (list.length) talk.ui.hint({ who, text: list[Math.floor(Math.random() * list.length)] });
}
export { directorConfig };
