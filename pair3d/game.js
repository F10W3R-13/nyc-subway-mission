// Game loop for the pair speaking game: turns in (mic, typing or demo script) → AI director → map and UI.
import { STATIONS, LINES, MISSIONS, routes, describeNetwork } from './network.js';
import { askDirector, askReport, ruleDirector, PHRASES } from './ai-client.js';

const M = MISSIONS.empire;
const NAMES = { A: 'Minji', B: 'Junho' };
const STEP_LABELS = ['Say where you’re going', 'Choose a train', 'Deal with the problem', 'Find another way', 'Agree and go'];
const LINE = Object.fromEntries(LINES.map(l => [l.id, l]));
const DATA = {
  mission: M, stations: STATIONS, lines: LINES,
  routes: (from, to, blocked) => routes(from, to, blocked).map(r => r.legs),
};
const NETWORK_TEXT = describeNetwork('empire');
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// A scripted conversation, used when there is no microphone (and for screenshots).
const DEMO = [
  ['A', 'Where do we need to go?'],
  ['B', 'We need to get to the Empire State Building.'],
  ['A', 'Okay. Which train should we take?'],
  ['B', 'How about we take the N train to Herald Square?'],
  ['A', 'Oh no! What can we do now?'],
  ['B', 'Why don’t we take the 1 train to Penn Station?'],
  ['A', 'Is it far from the Empire State Building?'],
  ['B', 'It’s about a seven minute walk. What do you think?'],
  ['A', 'Sounds good. Let’s go!'],
];

export function createGame(g) {
  const st = { step: 0, plan: null, blocked: [], events: [], turns: [], turnsSinceEvent: 0, score: 0,
    seconds: M.seconds, left: M.seconds, startedAt: 0, busy: false, queue: [], done: false, stepsBy: [], hint: null };

  // ---------- UI ----------
  // one objective at a time, top centre: what to do now (the dock says how to say it)
  function renderSteps(advanced, note) {
    const n = Math.min(st.step, 4);
    $('obj-n').textContent = `Step ${n + 1} of 5`;
    $('obj-t').textContent = STEP_LABELS[n];
    $('obj-note').textContent = note || (n === 2 && st.events.length ? st.events[st.events.length - 1].title : '');
    $('obj-pips').innerHTML = STEP_LABELS.map((_, i) => `<i class="${i < st.step ? 'done' : i === st.step ? 'now' : ''}"></i>`).join('');
    document.body.dataset.step = st.step;
    if (advanced) { const o = $('obj'); o.classList.remove('pop'); void o.offsetWidth; o.classList.add('pop'); }
  }
  function renderPlan() {
    const box = $('plan'); if (!st.plan) { box.hidden = true; return; }
    box.hidden = false;
    $('plan-legs').innerHTML = st.plan.map(l => {
      const line = LINE[l.line], x = st.blocked.some(b => b === l.line || b === l.to || b === l.from);
      const badge = line ? `<b style="background:${line.color};color:${line.ink}">${esc(line.label)}</b>` : '<b style="background:#9aa3c6">→</b>';
      return `<div class="leg${x ? ' struck' : ''}">${badge}<span>${esc(STATIONS[l.from]?.name || l.from)} → ${esc(STATIONS[l.to]?.name || l.to)}</span></div>`;
    }).join('');
  }
  function addLog(t) {
    const li = document.createElement('li');
    if (t.event) {
      li.className = 'ev';
      li.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24"><path d="M12 2.5L1.6 21h20.8z" fill="#ff6b5e"/><rect x="10.8" y="8.5" width="2.4" height="7" rx="1.2" fill="#fff"/><circle cx="12" cy="18" r="1.4" fill="#fff"/></svg>`;
      li.append(t.event);
    } else {
      const w = t.who === 'B' ? 'b' : 'a';
      li.className = w;
      li.innerHTML = `<b class="who ${w}">${t.who}</b><div><small>${esc(NAMES[t.who] || t.who)}</small></div>`;
      li.querySelector('div').append(t.text);
    }
    $('log').append(li); $('talk').scrollTop = 1e6;
    if (!t.event) $('chat-n').textContent = st.turns.length;
  }
  function renderBalance() {
    const w = { A: 0, B: 0 };
    for (const t of st.turns) w[t.who] = (w[t.who] || 0) + t.text.split(/\s+/).length;
    $('bal-a').style.flex = w.A + 1; $('bal-b').style.flex = w.B + 1;
  }
  function renderHint(h) {
    if (!h) return;
    st.hint = h;
    const who = h.for === 'B' ? 'B' : 'A', other = who === 'A' ? 'B' : 'A';
    $('dock-face').src = $('face-' + who).src; $('next-face').src = $('face-' + other).src;
    $('dock-coin').className = 'coin ' + who.toLowerCase(); $('next-coin').className = 'coin ' + other.toLowerCase();
    $('dock-name').textContent = `${NAMES[who]}’s turn`;
    $('next-name').textContent = `${NAMES[other]} next`;
    $('cue').textContent = `${NAMES[who]}, try saying`;
    const parts = String(h.text).split(/_{2,}/);
    const h2 = $('hint'); h2.textContent = '“';
    parts.forEach((p, i) => { h2.append(p); if (i < parts.length - 1) { const b = document.createElement('span'); b.className = 'blank'; h2.append(b); } });
    h2.append('”'); h2.classList.toggle('long', String(h.text).length > 30);
    const alts = { 0: ['Where are we going?', 'We need to…'], 1: ['Why don’t we…?', 'We could…'], 2: ['What can we do?', 'That’s a problem.'], 3: ['Why don’t we…?', 'How about…?'], 4: ['What do you think?', 'Sounds good.'] }[Math.min(st.step, 4)];
    $('alt').innerHTML = 'or ' + alts.map(a => `<q>${esc(a)}</q>`).join(' ');
    $('hint').parentElement.parentElement.classList.remove('flash'); void $('hint').offsetWidth; $('hint').parentElement.parentElement.classList.add('flash');
  }
  function showBubble(t) {
    const b = $('bubble'); b.hidden = false;
    $('bubble-who').textContent = t.who; $('bubble-who').className = 'who ' + t.who.toLowerCase();
    $('bubble-text').textContent = t.text.length > 60 ? t.text.slice(0, 57) + '…' : t.text;
    g.setBubbleWho(t.who);
    clearTimeout(showBubble.t); showBubble.t = setTimeout(() => (b.hidden = true), 5000);
  }
  function renderScore() { $('score').textContent = st.score; }

  // ---------- director ----------
  function payload() {
    return { code: g.code(), mission: { id: M.id, goal: M.goal, start: M.start, exits: M.exits }, network: NETWORK_TEXT,
      state: { step: st.step, plan: st.plan, blocked: st.blocked, events: st.events, turnsSinceEvent: st.turnsSinceEvent },
      turns: st.turns.slice(-12).map(({ who, text }) => ({ who, text })) };
  }
  // the director's answer drives the board: state first, then the camera beat for this moment
  async function apply(r) {
    if (!r) return;
    const before = st.step, same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const newPlan = r.plan && r.plan.length && !same(r.plan, st.plan) ? r.plan : null;
    if (newPlan) { st.plan = newPlan; renderPlan(); }
    if (Number.isInteger(r.step) && r.step > st.step) {
      for (let n = st.step + 1; n <= r.step; n++) { st.stepsBy[n] = r.stepEvidence || st.turns[st.turns.length - 1]; st.score += 60; }
      st.step = r.step; renderScore();
    }
    const e = r.event || null;
    if (r.hint) renderHint(r.hint);
    renderSteps(st.step !== before);
    if (before < 1 && st.step >= 1) await g.beat('goal');
    if (newPlan && st.step < 5) await g.beat(e || !st.events.length ? 'plan' : 'preview', { plan: newPlan, event: e });
    if (e) {
      st.events.push(e); st.turnsSinceEvent = 0;
      if (e.kind === 'closeStation') { g.stage.closeStation(e.target); st.blocked.push(e.target); }
      else if (e.kind === 'suspendLine') { g.stage.suspendLine(e.target); st.blocked.push(e.target); }
      g.stage.event = e;
      $('co-title').textContent = e.title;
      const p = $('co-detail'); p.textContent = '';
      if (e.quote) { p.append('You said: '); const b = document.createElement('b'); b.textContent = `“${e.quote}”`; p.append(b); }
      else p.textContent = e.detail || '';
      addLog({ event: `${e.title} ${e.detail || ''}`.trim() });
      renderPlan(); renderSteps(false, e.title); g.placeUI();
      await g.beat('event', { event: e, plan: st.plan });
    } else if (before < 3 && st.step >= 3 && st.step < 5) { g.stage.event = null; await g.beat('replan'); }
    if (st.step >= 5 && !st.done) finish();
  }
  async function think() {
    if (st.busy || st.done) return;
    st.busy = true;
    try {
      const r = g.offline ? ruleDirector(payload(), DATA) : await askDirector(payload(), DATA);
      await apply(r);
    } catch (e) { console.warn('director', e && e.message); }
    st.busy = false;
    if (st.queue.length) { st.queue.length = 0; think(); }
  }
  function onTurn(who, text) {
    text = String(text || '').trim(); if (!text || st.done) return;
    const t = { who, text, t: st.fake != null ? (st.fake += 21) : Math.round((performance.now() - st.startedAt) / 1000) };
    st.turns.push(t); st.turnsSinceEvent++;
    addLog(t); showBubble(t); renderBalance();
    if (st.busy) st.queue.push(t); else return think();
  }

  // ---------- end ----------
  function counts() {
    const c = { A: { turns: 0, words: 0, questions: 0 }, B: { turns: 0, words: 0, questions: 0 } };
    for (const t of st.turns) { const x = c[t.who]; if (!x) continue; x.turns++; x.words += t.text.split(/\s+/).length; if (/\?\s*$/.test(t.text)) x.questions++; }
    const tot = c.A.words + c.B.words || 1; c.A.share = Math.round((c.A.words / tot) * 100); c.B.share = 100 - c.A.share;
    return c;
  }
  async function finish() {
    st.done = true; st.score += 100 + Math.max(0, Math.round(st.left / 3)); renderScore();
    clearInterval(st.timer);
    const legs = st.plan || [];
    g.stage.event = null; g.placeUI();
    await g.beat('go', { plan: legs });
    const spent = st.fake != null ? st.fake + 9 : st.seconds - st.left;
    const c = counts();
    fillSummary(spent, c);
    location.hash = 'result';
    const report = await askReport({ code: g.code(), mission: { id: M.id, goal: M.goal }, names: NAMES, turns: st.turns, steps: st.stepsBy.map((t, n) => t && { n, who: t.who, text: t.text }).filter(Boolean), events: st.events, seconds: spent }).catch(() => null);
    fillReport(report, spent, c);
    dispatchEvent(new Event('game:finished'));
  }
  const mmss = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  function fillSummary(spent, c) {
    const set = (sel, v) => document.querySelectorAll(sel).forEach(el => (el.textContent = v));
    set('[data-r="time"]', mmss(spent)); set('[data-r="score"]', st.score); set('[data-r="turns"]', st.turns.length); set('[data-r="steps"]', `${st.step}/5`);
    document.querySelectorAll('[data-r="bal-a"]').forEach(el => { el.style.flex = c.A.share; el.querySelector('span').textContent = `${NAMES.A} ${c.A.share}%`; });
    document.querySelectorAll('[data-r="bal-b"]').forEach(el => { el.style.flex = c.B.share; el.querySelector('span').textContent = `${NAMES.B} ${c.B.share}%`; });
    const stars = 1 + (spent < st.seconds * 0.8) + (Math.min(c.A.share, c.B.share) >= 35);
    document.querySelectorAll('.stars').forEach(s => [...s.children].forEach((x, i) => x.classList.toggle('off', i >= stars)));
  }
  function fillReport(r, spent, c) {
    if (!r) return;
    const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };
    set('rp-headline', r.headline || 'Mission complete');
    set('rp-teamwork', r.teamwork || '');
    set('res-note', r.teamwork || '');
    const chips = (el, used, next) => { if (!el) return; el.innerHTML = ''; for (const p of used) { const s = document.createElement('span'); s.className = 'ok'; s.textContent = p; el.append(s); } for (const p of next || []) { const s = document.createElement('span'); s.className = 'todo'; s.textContent = `Try next time: “${p}”`; el.append(s); } };
    chips($('res-phrases'), (r.phrasesUsed || []).slice(0, 3));
    chips($('rp-phrases'), r.phrasesUsed || [], r.phrasesNext || []);
    for (const w of ['A', 'B']) {
      const p = (r.players || {})[w] || {}, box = $('rp-' + w); if (!box) continue;
      box.querySelector('small').textContent = `${c[w].turns} turns · ${c[w].questions} question${c[w].questions === 1 ? '' : 's'} · ${c[w].share}% of the talk`;
      box.querySelectorAll('p').forEach(x => x.remove());
      for (const t of (p.good || []).slice(0, 2)) { const e = document.createElement('p'); e.className = 'plus'; e.innerHTML = '<span>Good</span>'; e.append(t); box.append(e); }
      if (p.next) { const e = document.createElement('p'); e.className = 'tip'; e.innerHTML = '<span>Next</span>'; e.append(p.next.text || ''); if (p.next.example) { e.append(' '); const em = document.createElement('em'); em.textContent = `“${p.next.example}”`; e.append(em); } box.append(e); }
    }
    const ul = $('rp-better');
    if (ul) {
      ul.innerHTML = '';
      for (const b of (r.better || []).slice(0, 3)) {
        const li = document.createElement('li');
        li.innerHTML = '<q class="said"></q><svg width="16" height="16" viewBox="0 0 24 24"><path d="M5 12h13m-5-5 5 5-5 5" fill="none" stroke="#ffcf3f" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg><q class="better"></q><small></small>';
        li.querySelector('.said').textContent = b.said; li.querySelector('.better').textContent = b.better; li.querySelector('small').textContent = b.why || '';
        ul.append(li);
      }
      if (!ul.children.length) ul.innerHTML = '<li><small>Nothing to fix this time. Great job!</small></li>';
    }
    const order = $('rp-order');
    if (order) {
      order.innerHTML = ''; let ev = 0;
      for (const t of st.turns) {
        const i = document.createElement('i'); i.className = t.who.toLowerCase(); order.append(i);
        const e = st.events[ev]; if (e && e.quote && t.text.includes(e.quote.slice(0, 20))) { const x = document.createElement('i'); x.className = 'ev'; order.append(x); ev++; }
      }
    }
    const log = $('rp-log');
    if (log) {
      log.innerHTML = '';
      let ev = 0; const stepAt = new Map(); st.stepsBy.forEach((t, n) => t && stepAt.set(t.text, [...(stepAt.get(t.text) || []), n]));
      const fixes = new Set((r.better || []).map(b => b.said));
      for (const t of st.turns) {
        const li = document.createElement('li'), w = t.who.toLowerCase();
        li.className = w; li.innerHTML = `<b class="who ${w}">${t.who}</b><q></q>`;
        const q = li.querySelector('q'); q.textContent = t.text; if (fixes.has(t.text)) q.classList.add('fix');
        for (const n of stepAt.get(t.text) || []) { const s = document.createElement('span'); s.className = 'stp'; s.textContent = `Step ${n} · ${STEP_LABELS[n - 1]}`; li.append(s); }
        log.append(li);
        if (st.events[ev] && st.events[ev].quote && t.text.includes(st.events[ev].quote.slice(0, 20))) { const e = document.createElement('li'); e.className = 'ev'; e.textContent = st.events[ev].title; log.append(e); ev++; }
      }
    }
  }

  // ---------- input ----------
  function tickTimer() {
    st.left = Math.max(0, st.seconds - Math.round((performance.now() - st.startedAt) / 1000));
    $('timer').textContent = mmss(st.left);
    $('timer-ring').setAttribute('stroke-dasharray', `${(st.left / st.seconds) * 60} 60`);
  }
  function setupTyping() {
    const f = $('typebar'), who = $('type-who'), inp = $('type-in');
    let cur = 'A';
    const sw = w => { cur = w; who.textContent = w; who.className = 'who ' + w.toLowerCase(); inp.placeholder = `Type what ${w} (${NAMES[w]}) says, Enter to send`; };
    who.onclick = () => sw(cur === 'A' ? 'B' : 'A');
    inp.addEventListener('keydown', e => { if (e.key === 'Tab') { e.preventDefault(); sw(cur === 'A' ? 'B' : 'A'); } });
    f.addEventListener('submit', e => { e.preventDefault(); onTurn(cur, inp.value); inp.value = ''; sw(cur === 'A' ? 'B' : 'A'); });
    f.hidden = false;
  }
  async function setupMic() {
    if (!window.STT || !navigator.mediaDevices) return false;
    try {
      const pending = {};
      st.stt = await window.STT.start({ code: g.code(), maxSpeakers: 2,
        onTurn: u => { if (u.final && u.speaker !== 'PENDING' && !pending[u.order]) { pending[u.order] = 1; onTurn(u.speaker === 'B' ? 'B' : 'A', u.text); } },
        onStatus: s => { $('live').querySelector('span').textContent = s === 'live' ? 'Listening' : s; } });
      return true;
    } catch (e) { console.warn('mic', e && e.message); return false; }
  }

  async function start({ demo = false, instant = 0 } = {}) {
    renderSteps(); renderScore();
    if (!instant) await g.beat('intro');
    st.startedAt = performance.now();
    renderHint({ for: 'A', text: 'Where do we need to go?' });
    st.timer = setInterval(tickTimer, 1000); tickTimer();
    if (instant) { st.fake = 0; for (const [w, t] of DEMO.slice(0, instant)) await onTurn(w, t); return; }
    if (demo) {
      $('demo-tag').hidden = false;
      let i = 0; const next = () => { if (i < DEMO.length && !st.done) { if (st.busy) return setTimeout(next, 600); onTurn(...DEMO[i++]); setTimeout(next, 3400); } };
      setTimeout(next, 1500);
    }
  }
  return { start, setupTyping, setupMic, onTurn, state: st };
}
