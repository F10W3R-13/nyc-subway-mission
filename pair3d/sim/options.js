// Game options: one list describes every option; the Options screen is drawn from it and the choices
// are kept in the browser (localStorage), so they stay for the next game.
// To add an option: add an entry here, then read opt.<id> where it matters (or listen with onOption).

export const OPTIONS = [
  { group: 'Game', items: [
    { id: 'level', label: 'Difficulty', vals: [1, 2, 3, 4, 5], labels: ['1', '2', '3', '4', '5'], def: 2, note: 'Longer trips, more changes and more surprises. You can also pick it before you start.' },
    { id: 'hints', label: 'Hints', vals: ['off', 'stuck', 'often'], labels: ['Off', 'When stuck', 'Often'], def: 'stuck', note: 'A one-line nudge after a long silence. H always shows it.' },
    { id: 'tips', label: 'Tips', vals: ['first', 'always', 'off'], labels: ['First game', 'Every game', 'Off'], def: 'first', note: 'A one-line tip beside each control the first time it shows up. Every game: for a computer that many pairs share.' },
    { id: 'time', label: 'Time pressure', vals: ['relaxed', 'normal', 'tight'], labels: ['Relaxed', 'Normal', 'Tight'], def: 'normal', note: 'How many spare minutes you start with before 3:00 PM.' },
  ] },
  { group: 'Listening', items: [
    { id: 'sound', label: 'Sound', vals: [true, false], labels: ['On', 'Off'], def: true, note: 'Announcements carry clues. With sound off, their text is shown.' },
    { id: 'volume', label: 'Volume', range: [0, 100, 5], def: 70 },
    { id: 'paRate', label: 'Announcement speed', vals: [0.8, 0.95, 1.1], labels: ['Slow', 'Normal', 'Like New York'], def: 0.95 },
    { id: 'paText', label: 'Announcement text', vals: [true, false], labels: ['On', 'Off'], def: false, note: 'Off: you only hear it, like on a real train (listening practice).' },
  ] },
  { group: 'Talking', items: [
    { id: 'myWords', label: 'Show what we said', vals: [true, false], labels: ['On', 'Off'], def: true, note: 'Off: you see who is talking, not the words. Your words still go into the report.' },
  ] },
  { group: 'Screen', items: [
    { id: 'calm', label: 'Reduce screen shake', vals: [true, false], labels: ['On', 'Off'], def: false, note: 'Keeps the camera still while the train moves.' },
    { id: 'text', label: 'Text size', vals: [0.9, 1, 1.15], labels: ['Small', 'Normal', 'Large'], def: 1 },
  ] },
];

const KEY = 'subway-mission.options.v2';
const items = OPTIONS.flatMap(g => g.items);
export const opt = Object.fromEntries(items.map(o => [o.id, o.def]));
try { const s = JSON.parse(localStorage.getItem(KEY) || '{}'); for (const o of items) if (o.id in s && (o.range || o.vals.includes(s[o.id]))) opt[o.id] = s[o.id]; } catch {}

const subs = [];
export const onOption = f => (subs.push(f), f(opt));
export function setOption(id, v) {
  opt[id] = v; try { localStorage.setItem(KEY, JSON.stringify(opt)); } catch {}
  subs.forEach(f => f(opt, id));
}

// the Options screen: a row per option, segmented buttons or a slider
export function drawOptions(root) {
  root.innerHTML = OPTIONS.map(g => `<section><h4>${g.group}</h4>${g.items.map(o => `
    <div class="orow"><div><b>${o.label}</b>${o.soon ? `<small class="soon">${o.soon}</small>` : o.note ? `<small>${o.note}</small>` : ''}</div>
    ${o.range ? `<input type="range" data-o="${o.id}" min="${o.range[0]}" max="${o.range[1]}" step="${o.range[2]}" value="${opt[o.id]}"><output>${opt[o.id]}</output>`
      : `<div class="seg">${o.vals.map((v, i) => `<button type="button" data-o="${o.id}" data-i="${i}" class="${opt[o.id] === v ? 'on' : ''}">${o.labels[i]}</button>`).join('')}</div>`}
    </div>`).join('')}</section>`).join('');
  root.querySelectorAll('button[data-o]').forEach(b => (b.onclick = () => {
    const o = items.find(x => x.id === b.dataset.o); setOption(o.id, o.vals[+b.dataset.i]);
    root.querySelectorAll(`button[data-o="${o.id}"]`).forEach(x => x.classList.toggle('on', x === b));
  }));
  root.querySelectorAll('input[data-o]').forEach(r => (r.oninput = () => { setOption(r.dataset.o, +r.value); r.nextElementSibling.textContent = r.value; }));
}
