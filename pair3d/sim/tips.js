// One-line tips for a first game: each control gets a small bubble beside it the first time it shows up.
// A tip says how to use the control, never what to choose. One bubble at a time; it goes after a few seconds,
// on a click, or when the pair uses that control. The Tips option decides when tips show:
// 'first' = until this browser has seen each one, 'always' = every game (a shared classroom PC), 'off'.
import { clock, onTick } from './core.js';
import { opt } from './options.js';

const KEY = 'subway-mission.tips.v1';
const $ = id => document.getElementById(id);
let seen = {};
try { seen = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch {}
const shownThisRun = new Set();
const T = { on: null, queue: [], until: 0, gap: 0, enabled: true };

// enabled for this run (off in the demo and in recordings)
export function tipsRun(enabled) { T.enabled = enabled; shownThisRun.clear(); T.queue.length = 0; hide(); }

// id: which tip; at: an element id, or a function giving the screen box [x0, y0, x1, y1] (null = not on screen);
// side: where the bubble sits ('below', 'above', 'left', 'right'); still: checked again just before showing;
// now: goes ahead of the queue (and puts back the one showing)
export function tip(id, text, at, side = 'below', { still = () => true, sec = 7, now = false } = {}) {
  if (!T.enabled || opt.tips === 'off' || shownThisRun.has(id) || (opt.tips !== 'always' && seen[id])) return;
  if (T.on && T.on.id === id) return;
  if (T.queue.some(q => q.id === id)) return;
  const q = { id, text, at, side, still, sec };
  if (now) { T.queue.unshift(q); if (T.on) { T.queue.splice(1, 0, T.on); hide(); T.gap = 0; } } else T.queue.push(q);   // now: it is about what is on screen this moment; the one showing waits
}
// the pair did the thing the tip is about: close it, or drop it from the queue
export function tipDone(id) {
  T.queue = T.queue.filter(q => q.id !== id);
  if (T.on && T.on.id === id) hide();
  else if (T.enabled) mark(id);
}
function mark(id) { shownThisRun.add(id); seen[id] = 1; try { localStorage.setItem(KEY, JSON.stringify(seen)); } catch {} }
function hide() { T.on = null; T.gap = clock.t + 0.5; const el = $('tipb'); if (el) el.dataset.vis = '0'; }

const box = at => {
  if (typeof at === 'function') return at();
  const el = $(at); if (!el || !el.offsetParent) return null;
  const r = el.getBoundingClientRect(); return r.width ? [r.left, r.top, r.right, r.bottom] : null;
};
onTick(() => {
  const el = $('tipb'); if (!el) return;
  if (T.on && (clock.t > T.until || !box(T.on.at))) hide();
  if (!T.on && T.queue.length && clock.t > T.gap) {
    const q = T.queue[0];
    if (!q.still()) T.queue.shift();
    else if (box(q.at)) { T.queue.shift(); T.on = q; T.until = clock.t + q.sec; mark(q.id); $('tipt').textContent = q.text; el.dataset.side = q.side; el.dataset.vis = '1'; }
  }
  if (!T.on) return;
  const [x0, y0, x1, y1] = box(T.on.at), w = el.offsetWidth, h = el.offsetHeight, gap = 14, side = T.on.side;
  let x = side === 'left' ? x0 - gap - w : side === 'right' ? x1 + gap : (x0 + x1) / 2 - w / 2;
  let y = side === 'above' ? y0 - gap - h : side === 'below' ? y1 + gap : (y0 + y1) / 2 - h / 2;
  x = Math.max(10, Math.min(innerWidth - w - 10, x)); y = Math.max(10, Math.min(innerHeight - h - 10, y));
  el.style.transform = `translate(${x}px, ${y}px)`;
  // the arrow points at the middle of the thing, wherever the bubble had to move to stay on screen
  el.style.setProperty('--ax', Math.max(14, Math.min(w - 14, (x0 + x1) / 2 - x)) + 'px');
  el.style.setProperty('--ay', Math.max(14, Math.min(h - 14, (y0 + y1) / 2 - y)) + 'px');
});
addEventListener('pointerdown', e => { if (T.on && e.target.closest && e.target.closest('#tipb')) hide(); }, true);
