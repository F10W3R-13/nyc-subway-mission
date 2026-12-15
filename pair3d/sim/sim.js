// Director for the on-the-ground simulation: the paper map, then one continuous trip through
// Times Sq–42 St (street → entrance → turnstiles → downtown platform), the ride, and the arrival.
// Pauses at each decision so the players can talk (and look around with the mouse); ?auto plays straight through.
import * as THREE from 'three';
import { Q, RECORD, renderer, camera, clock, tween, wait, ease, easeOut, easeIn, smooth, lerp, clamp, cam, setShot, camTo, follow, onTick, explore, setExplore, show, start, vis, setStage, showToast, newRun, alive, bloom, W, H } from './core.js';
import { buildMap, KIDS } from './mapscene.js';
import { buildStation, L } from './station.js';
import { train, doors, arrive, depart, doorX, CAR, stripMapTex } from './train.js';
import { person, animate, walkPath, turnTo, gesture } from './people.js';
import { box, mat, glow, canvasTex, font, rng, instanced, drawBullet } from './kit.js';
import { active } from './core.js';
import { st } from './papermap.js';
import { MISSION, D, EMMA } from './mission.js';
import { nextSpeaker } from './director.js';
import { talk, say, decide, hintNow, resetTalk, startMic, stopMic, hearPlayer, micOn, micLevel, directorConfig } from './talk.js';
import { askReport } from '../ai-client.js';

const AUTO = Q.has('auto') || (RECORD && !Q.has('manual'));
// resolve when a condition becomes true (checked every frame)
const until = fn => new Promise(res => { const off = onTick(() => { if (fn()) { off(); res(); } }); });
renderer.localClippingEnabled = true;
const $ = id => document.getElementById(id);

// =================== scenes ===================
const mapScene = buildMap();

function stationScene(opts) {
  const sc = new THREE.Scene();
  sc.background = canvasTex(4, 512, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#2b3a66'); g.addColorStop(0.55, '#1d2547'); g.addColorStop(1, '#141a35'); x.fillStyle = g; x.fillRect(0, 0, w, h); });
  sc.add(new THREE.HemisphereLight(0xe8eeff, 0x50463c, 1.05));
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.2); sun.position.set(-14, 34, 26); sun.target.position.set(0, 2, -4);
  sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); Object.assign(sun.shadow.camera, { left: -34, right: 34, top: 26, bottom: -18, near: 5, far: 90 });
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03; sun.shadow.radius = 3; sc.add(sun, sun.target);
  const st = buildStation(opts); sc.add(st);
  return [sc, st];
}
const [station, ST] = stationScene();
const SU = ST.userData;
const [heraldSc, HS] = stationScene({ name: '34 St–Herald Sq', mosaic: 'HERALD SQUARE', expressNext: '14 St–Union Sq', localStops: '28 St · 23 St · 14 St', seed: 44,
  other: { label: '6 Av', routes: ['B', 'D', 'F', 'M'], note: 'B D F M trains, the other line' }, streets: ['W 34 St', 'Broadway'],
  exits: [{ x: -12.2, text: '34 St & Broadway', sub: 'North end of the platform', arrow: 'up' }, { x: -21.5, text: '32 St & 6 Av', sub: 'South end of the platform', arrow: 'left' }] });
const HU = HS.userData;
const clip = [new THREE.Plane(new THREE.Vector3(1, 0, 0), -L.x0 + 0.25), new THREE.Plane(new THREE.Vector3(-1, 0, 0), L.x1 + 0.25)];
const clipTrain = t => t.traverse(o => { if (o.material) [].concat(o.material).forEach(m => (m.clippingPlanes = clip)); });

const RUN = { list: [{ name: 'Times Sq' }, { name: '34 St' }, { name: '14 St' }, { name: 'Canal St' }, { name: 'DeKalb Av' }], next: 1 };
const qTrain = train({ route: 'Q', dest: 'Coney Island', sub: 'Express', cars: 5, stops: RUN });
qTrain.position.set(-120, 0, L.trk.dtExpress); clipTrain(qTrain); station.add(qTrain);
const nTrain = train({ route: 'N', dest: 'Astoria', sub: 'Uptown', cars: 5 });
nTrain.rotation.y = Math.PI; nTrain.position.set(120, 0, L.trk.utExpress); clipTrain(nTrain); station.add(nTrain);
// the downtown R local (front track) and an uptown W local (far track): the trains for the other choices
const RUN_R = { list: [{ name: 'Times Sq' }, { name: '34 St' }, { name: '28 St' }, { name: '23 St' }, { name: '14 St' }], next: 1 };
const rTrain = train({ route: 'R', dest: 'Bay Ridge–95 St', sub: 'Local', cars: 5, stops: RUN_R });
rTrain.position.set(-120, 0, L.trk.dtLocal); clipTrain(rTrain); station.add(rTrain);
const wTrain = train({ route: 'W', dest: 'Astoria', sub: 'Uptown', cars: 5 });
wTrain.rotation.y = Math.PI; wTrain.position.set(120, 0, L.trk.utLocal); clipTrain(wTrain); station.add(wTrain);
// keep the light count low: these two keep one cabin light each and no headlight
for (const t of [rTrain, wTrain]) { t.remove(t.userData.head, t.userData.head.target); t.userData.cars.forEach((c, i) => { if (i !== 2) c.traverse(o => { if (o.isPointLight) o.parent.remove(o); }); }); }
// passengers already on the trains, seen through the windows
const seatR = rng(5);
for (const t of [qTrain, nTrain, rTrain, wTrain]) t.userData.cars.forEach((c, ci) => {
  for (let k = 0; k < 4; k++) {
    const p = person({ jacket: [0x6a8caf, 0x9c6b5a, 0x5b7a5e, 0xb48a4a, 0x7d6aa3, 0xc06b8a][Math.floor(seatR() * 6)], hair: 0x2a221e, bag: false });
    const s = seatR() < 0.5 ? -1 : 1; const bay = [[-4.85, -3.05], [-0.95, 0.95], [3.05, 4.85]][Math.floor(seatR() * 3)]; p.position.set(bay[0] + seatR() * (bay[1] - bay[0]), 0.15, s * (CAR.W / 2 - 0.42));   // on a bench, never in a doorway p.rotation.y = s > 0 ? Math.PI : 0;
    const P = p.userData.parts; P.legL.rotation.x = P.legR.rotation.x = -1.45; p.userData.seated = true; c.add(p);
  }
});

const hrTrain = train({ route: 'R', dest: 'Bay Ridge–95 St', sub: 'Local', cars: 5, stops: { list: RUN_R.list, next: 2 } });
hrTrain.position.set(-13.6 + 2.0, 0, L.trk.dtLocal); hrTrain.visible = false; heraldSc.add(hrTrain);
hrTrain.remove(hrTrain.userData.head, hrTrain.userData.head.target); hrTrain.userData.cars.forEach((c, i) => { if (i !== 2) c.traverse(o => { if (o.isPointLight) o.parent.remove(o); }); });
// at Herald Sq: the same Q stopped with its doors open, the players, and Emma waiting on the corner
const hTrain = train({ route: 'Q', dest: 'Coney Island', sub: 'Express', cars: 5, stops: { list: RUN.list, next: 2 } });
hTrain.position.set(-13.6 - 0 + 2.0, 0, L.trk.dtExpress); clipTrain(hTrain); heraldSc.add(hTrain);
const hA = person(KIDS.A), hB = person(KIDS.B), emma = person({ jacket: 0x8a5cd6, hair: 0x5a3a22, pony: true, pants: 0x3a3550 });
heraldSc.add(hA, hB, emma);
// the two players
const kA = person(KIDS.A), kB = person(KIDS.B);
// the two players stand out from the crowd: a coloured ring on the ground and a name tag over the head
const MARK = { A: '#f0694a', B: '#3f7fe6' }, tags = [];
function mark(p, who) {
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.15, 0.2, 40), new THREE.MeshBasicMaterial({ color: MARK[who], transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.025; ring.renderOrder = 5; p.add(ring);
  const cv = document.createElement('canvas'); cv.width = 320; cv.height = 96; const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, sizeAttenuation: false, depthTest: false, transparent: true, toneMapped: false }));
  tag.scale.set(0.042, 0.0126, 1); tag.center.set(0.5, 0); tag.position.y = 0.61; tag.visible = false; tag.renderOrder = 20; p.add(tag);
  tags.push({ who, cv, tex, tag, ring });
}
function nameTags() {
  for (const t of tags) {
    const x = t.cv.getContext('2d'), n = talk.names[t.who] || t.who; x.clearRect(0, 0, 320, 96); x.font = '800 44px Nunito, sans-serif';
    const w = Math.min(300, x.measureText(n).width + 56), x0 = 160 - w / 2;
    x.fillStyle = MARK[t.who]; x.beginPath(); x.roundRect(x0, 8, w, 62, 31); x.fill(); x.beginPath(); x.moveTo(146, 68); x.lineTo(160, 90); x.lineTo(174, 68); x.fill();
    x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(n, 160, 41, 260); t.tex.needsUpdate = true;
  }
}
mark(kA, 'A'); mark(kB, 'B'); mark(hA, 'A'); mark(hB, 'B'); nameTags();
const showTags = on => tags.forEach(t => (t.tag.visible = on)), showRings = on => tags.forEach(t => (t.ring.visible = on));
const _ta = new THREE.Vector3(), _tb = new THREE.Vector3();
onTick(() => { for (let i = 0; i < tags.length; i += 2) { const a = tags[i].tag, b = tags[i + 1].tag; if (!a.visible) continue; a.getWorldPosition(_ta).project(camera); b.getWorldPosition(_tb).project(camera);
  const close = Math.abs(_ta.x - _tb.x) * W() / 2 < 96 && Math.abs(_ta.y - _tb.y) * H() / 2 < 30; b.center.y = close ? -1.08 : 0; } });
// street scenes do not draw the rooms under the street (nothing to see there yet, and much less to render)
function underground(scene, st, on) {
  const u = st.userData;
  if (!u.skirt) {   // with the rooms hidden the street stands on a plain solid block, like a model base
    const m = new THREE.MeshStandardMaterial({ color: 0x3a4062, roughness: 0.95 }), y0 = -2, y1 = L.mezzCeil, h = y1 - y0, xa = L.x0 - 1.98, xb = L.x1 + 1.98;   // stops under the street slab: no two faces share a plane
    u.skirt = new THREE.Group(); st.add(u.skirt);
    for (const [w, d, x, z] of [[xb - xa, 0.3, 0, L.front - 0.17], [0.3, L.front - L.back + 2.3, xa + 0.15, (L.front + L.back - 2.3) / 2], [0.3, L.front - L.back + 2.3, xb - 0.15, (L.front + L.back - 2.3) / 2]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, (y0 + y1) / 2, z); u.skirt.add(b); }
  }

  if (!u.under) { scene.updateMatrixWorld(true); const b = new THREE.Box3(); u.under = st.children.filter(o => !o.isLight && o !== u.skirt && (b.setFromObject(o), b.isEmpty() ? o.position.y < 8.5 : b.max.y < L.mezzCeil + 0.05)); }
  if (u.underOn === on) return; u.underOn = on;
  u.under.forEach(o => (o.visible = on)); u.skirt.visible = !on;
  scene.children.forEach(o => { if (o.userData.isTrain) { if (!on) { o.userData.wasVis = o.visible; o.visible = false; } else if (o.userData.wasVis !== undefined) o.visible = o.userData.wasVis; } });
}
station.add(kA, kB);
const everyone = [kA, kB, ...SU.extras, hA, hB, emma, ...HU.extras];
onTick(dt => { everyone.forEach(p => animate(p, dt)); mapScene.userData.pawns.forEach(p => animate(p, dt)); rideKids.forEach(p => animate(p, dt)); });

// ambient life: globes breathe, the countdown clock counts, a cab drives by now and then
onTick((dt, t) => {
  HU.globes.forEach(g => g.material.color.setScalar(1).multiply(new THREE.Color(0x4dff8f)).multiplyScalar(1.25 + Math.sin(t * 2) * 0.1));
  { const c2 = HU.cab; c2.position.x += dt * 6; if (c2.position.x > L.x1 + 6) c2.position.x = L.x0 - 6; }
  SU.globes.forEach(g => g.material.color.setScalar(1).multiply(new THREE.Color(0x4dff8f)).multiplyScalar(1.25 + Math.sin(t * 2) * 0.1));
  const cab = SU.cab; cab.position.x += dt * 7; if (cab.position.x > L.x1 + 6) cab.position.x = L.x0 - 6;
  mapScene.userData.ring.material.opacity = 0.6 + Math.sin(t * 3.3) * 0.3;
});

// =================== the ride: one car in a tunnel ===================
const ride = new THREE.Scene(); ride.userData.near = 0.1; ride.background = new THREE.Color(0x07080b);
ride.add(new THREE.HemisphereLight(0xfff4e6, 0x30302c, 1.2));
const rideKey = new THREE.DirectionalLight(0xfff1d6, 0.6); rideKey.position.set(2, 6, 4); ride.add(rideKey);
const rideTrain = train({ route: 'Q', dest: 'Coney Island', sub: 'Express', cars: 1, stops: RUN }); ride.add(rideTrain);
rideTrain.userData.head.intensity = 0;
const rideTrainR = train({ route: 'R', dest: 'Bay Ridge–95 St', sub: 'Local', cars: 1, stops: RUN_R }); ride.add(rideTrainR); rideTrainR.userData.head.intensity = 0; rideTrainR.visible = false;
const rides = { Q: { train: rideTrain, car: rideTrain.userData.cars[0] }, R: { train: rideTrainR, car: rideTrainR.userData.cars[0] } };
let rideCar = rides.Q.car;
// tunnel: dark walls with lamps and ribs that stream past the windows
const tunnel = new THREE.Group(); ride.add(tunnel);
const lamps = [], ribs = [];
for (let i = 0; i < 14; i++) { lamps.push({ p: [i * 6 - 40, 1.7, -2.4] }, { p: [i * 6 - 37, 1.7, 2.4] }); }
for (let i = 0; i < 40; i++) ribs.push({ p: [i * 2 - 40, 1.4, -2.6] }, { p: [i * 2 - 40, 1.4, 2.6] });
const lampMesh = instanced(new THREE.BoxGeometry(0.35, 0.12, 0.05), glow(0xffe2a8, 2.2), lamps, { cast: false });
const ribMesh = instanced(new THREE.BoxGeometry(0.25, 4.2, 0.1), mat(0x1c1d21), ribs, { cast: false });
const tWalls = [box(120, 4.5, 0.1, mat(0x121316), 0, 1.4, -2.75, { cast: false }), box(120, 4.5, 0.1, mat(0x121316), 0, 1.4, 2.75, { cast: false })];
tunnel.add(lampMesh, ribMesh, ...tWalls);
// Herald Sq platform that slides into the windows on arrival
const herald = new THREE.Group(); herald.position.x = 140; ride.add(herald);
const hsTile = canvasTex(1024, 256, (x, w, h) => { x.fillStyle = '#efe9dc'; x.fillRect(0, 0, w, h); x.strokeStyle = 'rgba(110,100,85,.3)'; x.lineWidth = 2; for (let i = 0; i < w; i += 32) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, h); x.stroke(); } for (let j = 0; j < h; j += 16) { x.beginPath(); x.moveTo(0, j); x.lineTo(w, j); x.stroke(); } x.fillStyle = '#2d6b4f'; x.fillRect(0, 70, w, 90); x.fillStyle = '#c49a3c'; x.fillRect(0, 66, w, 6); x.fillRect(0, 158, w, 6); font(x, 54, 'bold', 'Georgia, serif'); x.fillStyle = '#f6eed6'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('34 · HERALD SQ · 34', w / 2, 116); }, { repeat: [6, 1] });
herald.add(box(100, 4.4, 0.1, mat(0xffffff, { map: hsTile, roughness: 0.4 }), 0, 1.6, -4.2, { cast: false }), box(100, 0.2, 2.6, mat(0xb4b0a8), 0, -0.1, -2.95, { cast: false }), box(100, 0.06, 0.5, mat(0xf0bf16), 0, 0.01, -1.95, { cast: false }));
for (let x = -48; x < 50; x += 5) herald.add(box(0.26, 4.4, 0.3, mat(0x2c3a33), x, 1.9, -3.3));
const hsLight = new THREE.PointLight(0xfff0d6, 0, 30, 1.2); hsLight.position.set(0, 3, -3.5); ride.add(hsLight);
const rideKids = [person(KIDS.A), person(KIDS.B)];
rideKids[0].position.set(-4.7, 0, 0.52); rideKids[0].rotation.y = Math.PI / 2 - 0.45; rideKids[1].position.set(-4.3, 0, -0.52); rideKids[1].rotation.y = Math.PI / 2 + 0.45;   // side by side in the seat bay, faces to the camera
rideCar.add(...rideKids);

const rideState = { speed: 0, sway: 1 };
onTick((dt, t) => {
  const v = rideState.speed;
  for (const [im, list, span] of [[lampMesh, lamps, 84], [ribMesh, ribs, 80]]) {
    const o = new THREE.Object3D();
    list.forEach((l, i) => { l.p[0] -= v * dt; if (l.p[0] < -42) l.p[0] += span; o.position.set(...l.p); o.updateMatrix(); im.setMatrixAt(i, o.matrix); });
    im.instanceMatrix.needsUpdate = true;
  }
  tWalls[0].visible = ribMesh.visible = lampMesh.visible = herald.position.x > 57;
  rideCar.rotation.x = Math.sin(t * 1.7) * 0.006 * rideState.sway * Math.min(1, v / 8);
  rideCar.position.y = Math.sin(t * 9) * 0.006 * Math.min(1, v / 8);
});

// =================== game state ===================
const G = { min: MISSION.startMin, legs: [], wrong: 0, events: [], steps: [], t0: 0, lateSent: false, route: 'Q', decision: null, playing: false };
const fmt = m => { const h = Math.floor(m / 60), mm = String(Math.round(m) % 60).padStart(2, '0'); return `${((h + 11) % 12) + 1}:${mm} ${h >= 12 ? 'PM' : 'AM'}`; };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const nm = w => talk.names[w];

// =================== UI ===================
const STEPS = ['Map', 'Entrance', 'Gate', 'Platform', 'Train', 'Exit'];
function trip(n) { G.step = n; [...$('trip').querySelectorAll('span')].forEach((s, i) => (s.className = i < n - 1 ? 'done' : i === n - 1 ? 'now' : '')); }
function objective(d) {
  if (!d) { vis('obj', false); return; }
  $('objn').textContent = `Step ${d.step} of 6 · talk and decide together`; $('objt').textContent = d.title; vis('obj', true);
}
// the game clock: every leg of the trip and every wrong turn costs minutes
function addMin(n, penalty = false) {
  const a = G.min; G.min += n;
  if (penalty) { $('time').classList.add('bump'); wait(1.6).then(() => $('time').classList.remove('bump')); }
  if (!G.lateSent && G.min >= MISSION.dueMin - 6 && G.playing && G.step < 6) { G.lateSent = true; wait(1.2).then(() => emmaSays(EMMA.late5)); }
  return tween(Math.min(1.4, 0.25 + n * 0.1), k => ($('time').textContent = $('phonet').textContent = fmt(a + n * k)), k => k);
}
// Emma texts: the mission, and her reactions when the plan goes wrong
let phoneHide = 0, phonePin = false, phoneOpen = false;
function showPhone(on) { phoneOpen = on; vis('phone', on); $('emmab').classList.toggle('on', on); trayPlace(); }
function togglePhone() { if (!G.playing || !$('msgs').children.length) return; if (phoneOpen) { phoneHide = 1e9; showPhone(false); } else { showPhone(true); phoneHide = phonePin ? 1e9 : clock.t + 20; } }
async function emmaSays(...lines) {
  showPhone(true); phoneHide = 1e9;
  for (const t of lines) { const p = document.createElement('p'); p.textContent = t; $('msgs').appendChild(p); while ($('msgs').children.length > 3) $('msgs').firstChild.remove(); trayPlace(); buzz(); await wait(1.5); }
  phoneHide = phonePin ? 1e9 : clock.t + 14;
}
onTick(() => { if (clock.t > phoneHide) { phoneHide = 1e9; showPhone(false); } });

// captions and what the director understood
talk.ui.caption = (who, text, final) => {
  $('pla').classList.toggle('on', who === 'A'); $('plb').classList.toggle('on', who === 'B');
  $('cap').innerHTML = (who ? `<small class="${who.toLowerCase()}">${esc(nm(who))}</small>` : '') + `<span class="${final ? '' : 'live'}">${esc(text)}</span>`;
  const k = who === 'A' ? kidA() : who === 'B' ? kidB() : null; if (k && final) gesture(k, 'talk', 1.4);
  if (final && who) guideHeard(who, text);
};
talk.ui.status = s => {
  GD.prop = s || null; if (s && s.agreed && GD.d) GD.done[GD.done.length - 1] = s.who; guideDraw();
  if (!s) { $('stat').innerHTML = G.decision ? 'One of you suggests, the other agrees. Then you go.' : ''; return; }
  $('stat').innerHTML = `<span class="tick y">✓</span><b>${esc(nm(s.who) || 'Someone')}</b> suggests ${esc(s.label)}` +
    (s.agreed ? ` <span class="tick y">✓</span><b>${esc(nm(s.other))}</b> agrees` : ` <span class="tick">✓</span>${esc(nm(s.other))}, do you agree?`);
};
talk.ui.hint = h => { GD.hint = h || null; guideDraw(); };
talk.ui.mic = (s, d) => { $('mic').classList.toggle('off', s !== 'live'); if (s === 'error') showToast('Microphone problem. You can type instead.'); };
onTick(() => { if (micOn()) $('lvl').style.width = Math.round(micLevel() * 100) + '%'; });
function idleCaption() { $('cap').innerHTML = `<span class="idle">${talk.mode === 'keys' ? 'Type what each player says. The game moves when you agree.' : 'Talk to each other in English. The game listens.'}</span>`; $('pla').classList.remove('on'); $('plb').classList.remove('on'); }

// =================== the talk guide ===================
// "Talk about": the questions to settle at this decision, ticked as the pair covers them. Numbered pins sit on
// the objects each question is about, "Signs here" repeats what those objects say in readable type, and on the
// train a line strip shows where the train is. None of it names the answer.
const GD = { d: null, done: [], hint: null, prop: null, pins: [] };
const bullets = s => s.split(' ').map(r => `<i class="bl${/\d/.test(r) ? ' red' : ''}">${r}</i>`).join('');
const pinRef = n => (n ? `<i class="pinref">${n}</i>` : '');
function guideOpen(d) {
  GD.d = d.talk ? d : null; GD.done = (d.talk || []).map(() => null); GD.hint = null; GD.prop = null; GD.now = -2; GD.pins = []; $('pins').innerHTML = '';
  if (!GD.d) return;
  const U = active.scene === heraldSc ? HU : active.scene === station ? SU : null;
  if (U) d.talk.forEach((it, i) => (it.pins || []).forEach(k => {
    const h = U.hot.find(x => x.key === k), m = U[k] || (h && (h.pin || h.mesh)); if (!m) return;
    const el = document.createElement('i'); el.textContent = i + 1; el.className = 'off'; $('pins').appendChild(el);
    GD.pins.push({ el, m, i, box: new THREE.Box3().setFromObject(m) });
  }));
  guideDraw(); trayDraw(); vis('guide', true);
}
function guideClose() { GD.d = null; GD.pins = []; $('pins').innerHTML = ''; vis('guide', false); vis('tray', false); }
function guideHeard(who, text) {
  if (!GD.d) return;
  GD.d.talk.forEach((it, i) => { if (!GD.done[i] && it.re && it.re.test(text)) GD.done[i] = who; });
  guideDraw();
}
function guideDraw() {
  const d = GD.d; if (!d) return;
  const mine = talk.turns.filter(t => t.scene === d.id), last = d.talk.length - 1;
  const pending = GD.prop && !GD.prop.agreed;
  let now = GD.done.findIndex(x => !x); if (pending && !GD.done[last]) now = last;
  const fresh = now !== GD.now; GD.now = now;
  $('guiden').textContent = `${GD.done.filter(Boolean).length} of ${d.talk.length}`;
  $('guidel').innerHTML = d.talk.map((it, i) => {
    let say = '';
    if (i === now) {
      let who = pending && it.decide ? GD.prop.other : nextSpeaker(mine), list = pending && it.decide ? it.agree : it.say, text = list[mine.length % list.length];
      if (GD.hint) { who = GD.hint.who; text = GD.hint.text; }
      say = `<div class="say"><small class="${who.toLowerCase()}">${esc(nm(who))}, try saying</small>“${esc(text)}”</div>`;
    }
    return `<div class="it${GD.done[i] ? ' done' : ''}${i === now ? (fresh ? ' now in' : ' now') : ''}"><i class="pin">${GD.done[i] ? '✓' : i + 1}</i><div><b>${esc(it.t)}</b><span>${esc(it.sub)}</span></div><em class="ck">${GD.done[i] ? esc(nm(GD.done[i])) : ''}</em>${say}</div>`;
  }).join('');
}
function trayDraw() {
  const d = GD.d; if (!d) return;
  const html = (d.signs || []).map(s => {
    if (s.clock) return `<div class="scard"><small>${pinRef(s.n)}Countdown clock</small>${SU.rows.map(r => `<div class="row${r.late ? ' late' : ''}">${bullets(r.r)}<span>${esc(r.d)}</span><em>${r.late ? 'Delayed · ' : ''}${r.m} min</em></div>`).join('')}</div>`;
    if (s.pa) return G.lastPA ? `<div class="scard"><small>Last announcement</small><p class="said">“${esc(G.lastPA)}”</p></div>` : '';
    return `<div class="scard"><small>${pinRef(s.n)}${esc(s.head)}</small><div class="trk${s.routes && s.routes.length > 5 ? ' wide' : ''}"><b>${esc(s.big)}</b>${s.routes ? bullets(s.routes) : ''}</div>${s.note ? `<p>${esc(s.note)}</p>` : ''}</div>`;
  }).join('');
  $('trayl').innerHTML = html; vis('tray', !!html); trayPlace();
}
// Emma's phone and the tray share the right edge: the tray drops below the phone while a text is open
function trayPlace() { $('tray').style.top = (phoneOpen ? 132 + $('phone').offsetHeight + 10 : 132) + 'px'; }
// pins: the top-left corner of the object's box on screen; hidden when the object is hidden or out of view
const _pv = new THREE.Vector3();
const shown = o => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
onTick(() => {
  if (!GD.pins.length) return;
  camera.updateMatrixWorld();
  const rects = ['guide', 'tray', 'phone', 'obj'].filter(id => $(id).dataset.vis === '1').map(id => $(id).getBoundingClientRect());
  for (const p of GD.pins) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, ok = shown(p.m) && !mapOpen; const b = p.box;
    if (ok) for (let c = 0; c < 8; c++) {
      _pv.set(c & 1 ? b.max.x : b.min.x, c & 2 ? b.max.y : b.min.y, c & 4 ? b.max.z : b.min.z).project(camera);
      if (_pv.z > 1) { ok = false; break; }
      const sx = (_pv.x + 1) / 2 * W(), sy = (1 - _pv.y) / 2 * H();
      x0 = Math.min(x0, sx); y0 = Math.min(y0, sy); x1 = Math.max(x1, sx); y1 = Math.max(y1, sy);
    }
    if (ok && (x1 < 60 || x0 > W() - 60 || y1 < 90 || y0 > H() - 90)) ok = false;       // the object itself is out of view
    if (ok) {                                             // a corner of the object that no panel covers: top-left, top-right, bottom-left
      const fit = (x, y) => [clamp(x - 20, 12, W() - 42), clamp(y - 20, 62, H() - 138)];
      const free = ([x, y]) => !rects.some(r => x + 30 > r.left && x < r.right && y + 30 > r.top && y < r.bottom);
      [x0, y0] = [fit(x0, y0), fit(x1 + 10, y0), fit(x0, y1 + 10)].find(free) || fit(x0, y0);
    }
    p.el.className = ok ? (GD.done[p.i] ? 'dim' : '') : 'off';
    if (ok) p.el.style.transform = `translate(${x0.toFixed(1)}px,${y0.toFixed(1)}px)`;
  }
});
// the line strip inside the train: past stop, next stop, and the car creeping between them
const strip = { on: false, k: 0, to: 0, rate: 0 };
function stripShow(route) {
  const R = route === 'Q' ? { list: RUN.list, sub: 'Express', dest: 'Coney Island' } : { list: RUN_R.list, sub: 'Local', dest: 'Bay Ridge–95 St' };
  $('striph').innerHTML = `${bullets(route)}<b>${route} ${R.sub}</b>to ${R.dest}<span>This train</span>`;
  $('stripl').innerHTML = R.list.map((s, i) => `<div class="st${i === 0 ? ' past' : i === 1 ? ' next' : ''}">${esc(s.name)}</div>`).join('') + `<i class="car" id="car">${route}</i>`;
  Object.assign(strip, { on: true, k: 0.06, to: 0.8, rate: 0.07 }); document.body.classList.add('riding'); vis('strip', true);
}
function stripHide() { strip.on = false; document.body.classList.remove('riding'); vis('strip', false); }
onTick(dt => { if (!strip.on) return; strip.k += (strip.to - strip.k) * Math.min(1, dt * strip.rate); const c = $('car'); if (c) c.style.left = (10 + 20 * strip.k).toFixed(2) + '%'; });

// keyboard input: Enter sends the line for the current speaker, Tab switches speaker
let kbWho = 'A';
function setKbWho(w) { kbWho = w; $('kbwho').className = w.toLowerCase(); $('kbwho').textContent = nm(w); $('kbin').placeholder = `Type what ${nm(w)} says and press Enter · Tab switches speaker`; }
$('kbwho').onclick = () => { setKbWho(kbWho === 'A' ? 'B' : 'A'); $('kbin').focus(); };
$('kbin').addEventListener('keydown', e => {
  e.stopPropagation();
  if (e.key === 'Tab') { e.preventDefault(); setKbWho(kbWho === 'A' ? 'B' : 'A'); }
  if (e.key === 'Enter' && $('kbin').value.trim()) { say(kbWho, $('kbin').value); $('kbin').value = ''; setKbWho(kbWho === 'A' ? 'B' : 'A'); }
  if (e.key === 'Escape') $('kbin').blur();
});

function announce(text, sec = 4.5) { G.lastPA = text; trayDraw(); $('pat').textContent = text; vis('pa', true); talk.muted = true; speak(text); return wait(sec).then(() => { vis('pa', false); talk.muted = false; }); }

// a decision point: show the question, let them look around, wait for the talk to settle it
async function ask(d, { until = null, look = true } = {}) {
  G.decision = d; G.canLook = look; trip(d.step); objective(d); vis('dock', true); talk.ui.status(null); showTags(true); guideOpen(d);
  if (talk.mode === 'keys' && !RECORD) $('kbin').focus();
  const r = await decide(d, { until });
  G.decision = null; G.canLook = false;
  showTags(false);
  if (explore.on) { setExplore(false); await wait(1.1); }
  await wait(r.timedOut ? 0.2 : 1.1);                    // let "…agrees ✓" be read before the scene moves
  objective(null); guideClose(); talk.ui.status(null);
  if (r.choice) G.steps.push({ n: Math.min(5, d.step), who: r.proposer || 'A', text: r.quote ? r.quote.text : '' });
  return r;
}
const leg = (ok, text, r, cost = 0) => { G.legs.push({ ok, text, cost, quote: r && r.quote ? `${nm(r.quote.who)}: “${r.quote.text}”` : '' }); if (!ok) G.wrong++; };

// tools: look around, pocket map, hint, sound
$('look').onclick = () => toggleLook();
$('emmab').onclick = () => togglePhone();
function toggleLook() { if (!G.canLook && !explore.on) { showToast('You can look around when the trip stops for a decision'); return; } setExplore(!explore.on); }
explore.onChange = on => { $('look').classList.toggle('on', on); vis('hint', on); };
let mapOpen = false;
function toggleMap(on = !mapOpen) { if (on && !G.playing) return; mapOpen = on; $('mapb').classList.toggle('on', on); vis('mapov', on); }
$('mapb').onclick = () => toggleMap(); $('mapov').onclick = e => { if (e.target === $('mapov')) toggleMap(false); }; $('mapClose').onclick = () => toggleMap(false);
$('hintk').onclick = () => { if (G.decision) hintNow(G.decision); else showToast('Hints appear when you have something to decide'); };
addEventListener('keydown', e => {
  if (e.target && e.target.tagName === 'INPUT') return;
  if (e.key === 'l' || e.key === 'L') toggleLook();
  if (e.key === 'm' || e.key === 'M') toggleMap();
  if (e.key === 'e' || e.key === 'E') togglePhone();
  if (e.key === 'h' || e.key === 'H') $('hintk').click();
  if (e.key === 'Escape') { if (mapOpen) toggleMap(false); else if (explore.on) setExplore(false); }
});

// =================== sound: door chime, rumble, announcements ===================
let ac = null, soundOn = false;
$('sound').onclick = () => { soundOn = !soundOn; $('sound').textContent = soundOn ? '♪ On' : '♪ Off'; $('sound').classList.toggle('on', soundOn); if (soundOn && !ac) { try { ac = new AudioContext(); } catch { soundOn = false; } } if (!soundOn && 'speechSynthesis' in window) speechSynthesis.cancel(); };
const beep = (f = 1320) => tone(f, 0, 0.18, 0.12);
const buzz = () => { tone(180, 0, 0.12, 0.2); tone(180, 0.18, 0.12, 0.2); };
function tone(f, t0, d, g = 0.15) { if (!ac || !soundOn) return; const o = ac.createOscillator(), v = ac.createGain(); o.type = 'sine'; o.frequency.value = f; v.gain.setValueAtTime(0, ac.currentTime + t0); v.gain.linearRampToValueAtTime(g, ac.currentTime + t0 + 0.02); v.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + t0 + d); o.connect(v).connect(ac.destination); o.start(ac.currentTime + t0); o.stop(ac.currentTime + t0 + d + 0.05); }
const chime = () => { tone(659, 0, 0.9); tone(523, 0.45, 1.2); };
function rumble(sec) { if (!ac || !soundOn) return; const n = ac.sampleRate * sec, b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0); let l = 0; for (let i = 0; i < n; i++) { l = (l + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = l * 3.5 * Math.sin(Math.PI * i / n); } const s = ac.createBufferSource(); s.buffer = b; const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 300; s.connect(f).connect(ac.destination); s.start(); }
function speak(text) { if (!soundOn || !('speechSynthesis' in window)) return; const u = new SpeechSynthesisUtterance(text); u.lang = 'en-US'; u.rate = 0.95; speechSynthesis.cancel(); speechSynthesis.speak(u); }

// =================== transitions ===================
function wipe(closing, cx, cy, sec = 0.6, label = '') {
  const el = $('wipe'), max = Math.hypot(W(), H()); $('wipet').textContent = label;
  return tween(sec, k => { const r = closing ? (1 - k) * max : k * max; el.style.background = `radial-gradient(circle at ${cx}px ${cy}px, transparent ${Math.max(0, r - 1)}px, #1b2142 ${r}px)`; el.style.opacity = 1; $('wipet').style.opacity = r < 60 ? 1 : 0; }, smooth)
    .then(() => { if (!closing) el.style.opacity = 0; });
}
// the train doors close over the screen, then open on the next scene
function doorWipe(closing, sec = 0.7) {
  const l = $('dwl'), r = $('dwr'); l.style.display = r.style.display = 'block';
  return tween(sec, k => { const o = closing ? 1 - k : k; l.style.transform = `translateX(${-o * 101}%)`; r.style.transform = `translateX(${o * 101}%)`; }, closing ? easeOut : easeIn)
    .then(() => { if (!closing) l.style.display = r.style.display = 'none'; });
}
const screenOf = v => { const p = v.clone().project(camera); return [(p.x + 1) / 2 * W(), (1 - p.y) / 2 * H()]; };

// =================== shots ===================
const SY = L.street, MZ = L.mezz;
const box3 = (a, b) => [a, b];
const SHOT = {
  est:      { pos: [8, 26, 62], look: [1, 3.2, -5], fov: 30, explore: { minDist: 14, maxDist: 70, maxPolar: 1.7, minAz: -1.2, maxAz: 1.2, box: box3([-26, -1, -14], [26, 12, 4]) } },
  street:   { pos: [27, 13.8, 12.5], look: [17.2, 10.0, 0.2], fov: 34, explore: { minDist: 4, maxDist: 30, maxPolar: 1.5, box: box3([-26, 9, -16], [26, 14, 5]), cam: [[-28, 9.9, -5], [32, 24, 26]] } },
  stairsSt: { pos: [9.5, 8.2, 14.5], look: [12.5, 6.8, 0.5], fov: 38 },
  mezz:     { pos: [8.5, 7.0, 13], look: [4, 6.0, -1], fov: 36, explore: { minDist: 3, maxDist: 22, maxPolar: 1.62, box: box3([-14, 4.8, -15], [16, 8.6, 5]), cam: [[-14, 5.3, -14], [16, 8.2, 20]] } },
  gatePOV:  { pos: [9.8, 7.5, 2.6], look: [2.8, 5.6, -0.4], fov: 40, explore: { minDist: 3, maxDist: 22, maxPolar: 1.62, box: box3([-14, 4.8, -15], [16, 8.6, 5]), cam: [[-14, 5.3, -14], [16, 8.2, 20]] } },
  mezzIn:   { pos: [3.5, 6.9, 10.5], look: [9.2, 5.9, 0.4], fov: 40 },
  streetHigh: { pos: [5, 27, 46], look: [3, 10.5, -3], fov: 36 },
  streetWide: { pos: [1, 13.4, 31], look: [1, 14.0, 0], fov: 44, explore: { minDist: 4, maxDist: 44, maxPolar: 1.5, box: box3([-26, 9, -16], [26, 14, 5]), cam: [[-28, 9.9, -5], [32, 24, 40]] } },
  e2:       { pos: [-12.6, 12.3, 9.2], look: [-16.6, 10.7, -0.4], fov: 36, explore: { minDist: 4, maxDist: 30, maxPolar: 1.5, box: box3([-26, 9, -16], [26, 14, 5]), cam: [[-28, 9.9, -5], [32, 24, 26]] } },
  utStair:  { pos: [3.2, 7.6, -6.2], look: [-4.2, 5.4, -10.3], fov: 40 },
  utPlat:   { pos: [-9.7, 2.6, -5.9], look: [-13.6, 1.9, -11.4], fov: 54, explore: { minDist: 2, maxDist: 14, maxPolar: 1.62, box: box3([-25, 0, -14], [25, 4.2, -7]), cam: [[-25, 0.5, -12.4], [25, 3.9, -5.7]] } },
  platLocal: { pos: [-10.0, 2.35, -1.9], look: [-13.6, 1.5, 3.2], fov: 46 },
  signsPOV: { pos: [5.6, 6.6, -4.6], look: [-1.2, 6.8, -4.6], fov: 58, explore: { minDist: 2, maxDist: 16, maxPolar: 1.62, box: box3([-14, 4.8, -15], [16, 8.6, 5]), cam: [[-14, 5.3, -14], [16, 8.2, 20]] } },
  stairDn:  { pos: [-4.5, 4.6, 13], look: [-6.5, 2.6, 0], fov: 38 },
  platWide: { pos: [-6.5, 3.4, 13.5], look: [-12.5, 1.7, -2.5], fov: 36, explore: { minDist: 3, maxDist: 26, maxPolar: 1.62, box: box3([-25, 0, -14], [25, 4.2, 5]), cam: [[-25, 0.5, -2.2], [25, 3.9, 20]] } },
  platPOV:  { pos: [-11.4, 2.15, 3.6], look: [-14.6, 1.8, -4.2], fov: 42, explore: { minDist: 2, maxDist: 20, maxPolar: 1.62, box: box3([-25, 0, -14], [25, 4.2, 5]), cam: [[-25, 0.5, -2.2], [25, 3.9, 20]] } },
  board:    { pos: [-12.6, 1.9, 0.9], look: [-13.6, 1.5, -3.2], fov: 44 },
  hsOutR:   { pos: [-9.6, 2.35, -1.9], look: [-13.6, 1.5, 3.2], fov: 46 },
  hsOut:    { pos: [-10.6, 2.3, 4.6], look: [-14.2, 1.5, -2.6], fov: 42 },
  hsExits:  { pos: [-16.8, 2.2, 9.6], look: [-16.8, 2.8, 0.5], fov: 50, explore: { minDist: 2, maxDist: 24, maxPolar: 1.62, box: box3([-25, 0, -14], [25, 4.2, 5]), cam: [[-25, 0.5, -2.2], [25, 3.9, 20]] } },
  hsUp:     { pos: [-4.5, 4.8, 13], look: [-4.5, 3.6, 0], fov: 40 },
  hsGates:  { pos: [6.5, 7.4, 12], look: [5, 6.0, 0], fov: 38 },
  hsStreet: { pos: [26, 13.0, 11.5], look: [17.6, 10.1, 0.5], fov: 34, explore: { minDist: 4, maxDist: 30, maxPolar: 1.5, box: box3([-26, 9, -16], [26, 14, 5]), cam: [[-28, 9.9, -5], [32, 24, 26]] } },
  hsMeet:   { pos: [23.6, 11.4, 6.6], look: [20.2, 10.3, 1.0], fov: 36 },
  hsEnd:    { pos: [6, 24, 58], look: [4, 4.5, -4], fov: 30, explore: { minDist: 14, maxDist: 70, maxPolar: 1.7, minAz: -1.2, maxAz: 1.2, box: box3([-26, -1, -14], [26, 12, 4]) } },
  rideIn:   { pos: [2.8, 1.7, 1.05], look: [-1.8, 1.3, -1.0], fov: 50, explore: { minDist: 0.6, maxDist: 4, maxPolar: 1.75, box: box3([-7.5, 0.6, -1.0], [7.5, 2.4, 1.0]), cam: [[-7.5, 0.8, -1.0], [7.5, 2.6, 1.1]] } },
  rideKids: { pos: [-0.55, 1.55, 0.0], look: [-4.5, 1.05, 0], fov: 50, explore: { minDist: 0.6, maxDist: 4, maxPolar: 1.75, box: box3([-7.5, 0.6, -1.0], [7.5, 2.4, 1.0]), cam: [[-7.5, 0.8, -1.0], [7.5, 2.6, 1.1]] } },
};
mapScene.userData.SHOT.wide.explore = mapScene.userData.SHOT.wide.explore;
explore.hotspots = [...SU.hot.map(h => ({ ...h, scene: station })), ...HU.hot.map(h => ({ ...h, scene: heraldSc }))];

const MS = mapScene.userData;
const kidA = () => (active.scene === station ? kA : active.scene === ride ? rideKids[0] : active.scene === heraldSc ? hA : MS.pawns[0]);
const kidB = () => (active.scene === station ? kB : active.scene === ride ? rideKids[1] : active.scene === heraldSc ? hB : MS.pawns[1]);
$('mapwrap').prepend(MS.mapCanvas);
// notes on the pocket map: pens, a highlighter and an eraser; the drawing stays for the whole trip
const INK = { strokes: [], pen: '#e23b2e', cur: null };
{
  const ink = $('ink'), x = ink.getContext('2d'); ink.width = MS.mapCanvas.width; ink.height = MS.mapCanvas.height;
  const style = p => (p === 'marker' ? { c: '#ffd83a', w: 30, a: 0.4 } : p === 'eraser' ? { c: '#000', w: 46, a: 1, erase: true } : { c: p, w: 7, a: 1 });
  const stroke = st => { x.save(); x.globalCompositeOperation = st.erase ? 'destination-out' : 'source-over'; x.globalAlpha = st.a; x.strokeStyle = x.fillStyle = st.c; x.lineWidth = st.w; x.lineCap = x.lineJoin = 'round';
    x.beginPath(); if (st.pts.length === 1) { x.arc(st.pts[0][0], st.pts[0][1], st.w / 2, 0, 7); x.fill(); } else { st.pts.forEach(([px, py], i) => (i ? x.lineTo(px, py) : x.moveTo(px, py))); x.stroke(); } x.restore(); };
  INK.redraw = () => { x.clearRect(0, 0, ink.width, ink.height); INK.strokes.forEach(stroke); };
  const at = e => { const r = ink.getBoundingClientRect(); return [(e.clientX - r.left) * ink.width / r.width, (e.clientY - r.top) * ink.height / r.height]; };
  ink.addEventListener('pointerdown', e => { ink.setPointerCapture(e.pointerId); INK.cur = { ...style(INK.pen), pts: [at(e)] }; INK.strokes.push(INK.cur); INK.redraw(); });
  ink.addEventListener('pointermove', e => { if (!INK.cur) return; INK.cur.pts.push(at(e)); INK.redraw(); });
  const end = () => (INK.cur = null); ink.addEventListener('pointerup', end); ink.addEventListener('pointercancel', end);
  $('maptools').querySelectorAll('[data-pen]').forEach(b => (b.onclick = () => { INK.pen = b.dataset.pen; $('maptools').querySelectorAll('[data-pen]').forEach(o => o.classList.toggle('on', o === b)); }));
  $('inkUndo').onclick = () => { INK.strokes.pop(); INK.redraw(); }; $('inkClear').onclick = () => { INK.strokes.length = 0; INK.redraw(); };
  addEventListener('keydown', e => { if (mapOpen && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); $('inkUndo').click(); } });
}
// a short dip to dark for "a few minutes later" and for long walks nobody needs to watch
async function dip(text = '', hold = 0.9) { const el = $('dip'); el.textContent = text; await tween(0.35, k => (el.style.opacity = k)); return async () => { await wait(hold); await tween(0.45, k => (el.style.opacity = 1 - k)); }; }
// the arm turns exactly as far as the rider has pushed it: one third of a turn per person, and it stays there (a tripod looks the same after 120 degrees)
const turnstile = (U, lane, kid, dir = 1) => new Promise(res => {
  const r = U.rotors.reduce((b, c) => (Math.abs(c.z - lane) < Math.abs(b.z - lane) ? c : b)), base = r.turns * Math.PI * 2 / 3;
  const off = onTick(() => { const k = clamp(dir * (r.x + dir * 0.32 - kid.position.x) / 0.8); r.rotor.rotation.y = base + dir * smooth(k) * Math.PI * 2 / 3; if (k >= 1) { r.turns += dir; off(); res(); } });
});
function setClock(rows) { SU.rows.length = 0; SU.rows.push(...rows); SU.drawClock(0); trayDraw(); }

// =================== the trip ===================
// a few people in the crowd walk back and forth, so the station is not frozen
async function stroll(p, a, b, sp, id, pause = 1.5) { p.position.set(...a); for (;;) { await walkPath(p, [b], sp); if (!alive(id)) return; await wait(pause); await walkPath(p, [a], sp); if (!alive(id)) return; await wait(pause + 1); } }
async function run() {
  const id = newRun(); const ok = () => alive(id);
  for (const [U, k] of [[SU, 0], [HU, 0.6]]) {
    stroll(U.extras[11], [-12.5, MZ, -5.2], [1.2, MZ, -5.6], 1.0, id, 1.5 + k); stroll(U.extras[14], [-24, SY, 3.6], [4, SY, 3.9], 1.1, id, 2 + k); stroll(U.extras[4], [18.5, 0, -1.3], [9.5, 0, 1.2], 0.9, id, 4 + k);
  }
  setExplore(false); toggleMap(false);
  ['dock', 'pa', 'badge', 'hint', 'obj', 'phone', 'guide', 'tray', 'strip', 'doors', 'title', 'setup', 'result', 'report'].forEach(k => vis(k, false));
  $('wipe').style.opacity = 0; $('dip').style.opacity = 0; $('dwl').style.display = $('dwr').style.display = 'none';
  Object.assign(G, { min: MISSION.startMin, legs: [], wrong: 0, events: [], steps: [], lateSent: false, route: 'Q', decision: null, playing: true, t0: clock.t, lastPA: '' }); guideClose(); stripHide();
  INK.strokes.length = 0; INK.redraw(); phonePin = false; showPhone(false); resetTalk(); $('msgs').innerHTML = ''; $('time').textContent = $('phonet').textContent = fmt(G.min); idleCaption(); setKbWho('A');
  $('na').textContent = nm('A'); $('nb').textContent = nm('B');
  // reset actors
  kA.position.set(21.2, SY, 1.6); kB.position.set(22.0, SY, 0.4); kA.rotation.y = kB.rotation.y = -Math.PI / 2;
  qTrain.position.x = -120; nTrain.position.x = 120; rTrain.position.x = -120; wTrain.position.x = 120; rideState.speed = 0; herald.position.x = 140; hsLight.intensity = 0;
  for (const t of [qTrain, rTrain, wTrain, rides.Q.train, rides.R.train]) for (const s of [-1, 1]) doors(t, s, false, 0.01);
  setClock([{ r: 'Q', d: 'Coney Island', m: 2 }, { r: 'R', d: 'Bay Ridge–95 St', m: 5 }, { r: 'N', d: 'Coney Island', m: 7 }]);
  emma.visible = true; HU.pole.visible = true; hTrain.visible = true;
  MS.pawns.forEach((p, i) => p.position.set(MS.tW.x + (i ? 0.85 : 0.25), 0.03, MS.tW.z - 0.7));

  // ---------- 1. the paper map ----------
  show(mapScene); setShot(MS.SHOT.wide); setStage('map'); trip(1); vis('top', true);
  MS.setFold(1, 1.6); await wait(0.35); if (!ok()) return;
  [...MS.pawns, MS.ring].forEach(o => (o.visible = false));
  await tween(1.7, k => MS.setFold(1 - k, 1.6 * (1 - k) * (1 - k)), easeOut); MS.setFold(0, 0);
  [...MS.pawns, MS.ring].forEach(o => (o.visible = true)); await tween(0.4, k => { MS.pawns.forEach(p => p.scale.setScalar(1.9 * k)); MS.ring.scale.setScalar(k); }, k => 1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2));
  phonePin = true; await emmaSays(...EMMA.intro); if (!ok()) return;
  for (;;) {
    const r = await ask(D.map); if (!ok()) return;
    if (r.choice === 'herald') { leg(true, 'Picked 34 St–Herald Sq on the map', r); break; }
    leg(false, `First idea: ${D.map.options.find(o => o.id === r.choice).label}`, r, 1);
    await emmaSays(EMMA.map[r.choice]); addMin(1, true); if (!ok()) return;
  }
  phonePin = false; phoneHide = clock.t + 3;
  vis('dock', false);
  await camTo(MS.SHOT.start, 1.3); await wait(0.3); await camTo(MS.SHOT.dive, 0.9, easeIn);
  const [cx, cy] = screenOf(MS.tW.clone()); await wipe(true, cx, cy, 0.55, 'Times Sq–42 St'); if (!ok()) return;

  // ---------- 2. the street: which entrance? ----------
  underground(station, ST, false); show(station); setShot(SHOT.streetHigh); setStage('station'); trip(2);
  await wipe(false, W() / 2, H() * 0.45, 0.7);
  await wait(0.6); await camTo(SHOT.streetWide, 2.6, ease, 1.5); if (!ok()) return;
  {
    const r = await ask(D.entrance); if (!ok()) return;
    if (r.choice === 'e123') {
      leg(false, 'Walked to the 1 2 3 entrance first', r, 3);
      walkPath(kA, [[10, SY, 2.9]], 2.2); walkPath(kB, [[11, SY, 2.0]], 2.2); camTo(SHOT.street, 2.0);
      await wait(2.2); const back = await dip(); if (!ok()) return;
      kA.position.set(-11.5, SY, 2.9); kB.position.set(-10.6, SY, 2.0); setShot(SHOT.e2);
      const w1 = walkPath(kA, [[-15.6, SY, 2.4]], 1.6, { face: Math.PI }), w2 = walkPath(kB, [[-14.3, SY, 2.2]], 1.6, { face: Math.PI });
      await back(); await Promise.all([w1, w2]); if (!ok()) return;
      await ask(D.entranceBack); if (!ok()) return;
      walkPath(kA, [[-9, SY, 2.9]], 2.2); walkPath(kB, [[-8, SY, 2.0]], 2.2); await wait(1.4);
      const back2 = await dip('3 minutes later'); addMin(3, true);
      kA.position.set(21.2, SY, 1.6); kB.position.set(22.0, SY, 0.4); kA.rotation.y = kB.rotation.y = -Math.PI / 2; setShot(SHOT.street);
      await back2(); if (!ok()) return;
    } else { leg(true, 'Found the N Q R W entrance', r); camTo(SHOT.street, 2.0); await wait(1.2); }
  }
  // walk to the stairs and down: the camera follows them through the cut, into the mezzanine
  const stz = L.stStair.z;
  const wA = walkPath(kA, [[17.6, SY, stz + 0.45], [16.6, SY, stz + 0.45], [9.4, MZ, stz + 0.45], [6.6, MZ, 0.06]], 1.55);
  const wB = wait(0.5).then(() => walkPath(kB, [[17.9, SY, stz - 0.35], [16.6, SY, stz - 0.35], [9.4, MZ, stz - 0.35], [6.8, MZ, -1.26]], 1.55));
  await until(() => kB.position.y < SY - 1.3); if (!ok()) return;
  { const back = await dip('', 0.15); underground(station, ST, true); setShot(SHOT.mezzIn); trip(3); await back(); }
  camTo(SHOT.mezz, 2.6);
  await Promise.all([wA, wB]); addMin(1); if (!ok()) return;

  // ---------- 3. the turnstiles ----------
  await camTo(SHOT.gatePOV, 1.6);
  {
    const r = await ask(D.pay); if (!ok()) return;
    if (r.choice === 'ask') { showToast('<b>Station agent</b> · “Just tap your phone or card on the reader.”'); await wait(2.4); }
    leg(true, 'Tapped in at the turnstile', r);
  }
  await Promise.all([walkPath(kA, [[3.8, MZ, 0.06]], 1.3, { face: -Math.PI / 2 }), walkPath(kB, [[4.3, MZ, -1.26]], 1.3, { face: -Math.PI / 2 })]);
  for (const [k, lane] of [[kA, 0.06], [kB, -1.26]]) {
    if (k === kB) await walkPath(kB, [[3.8, MZ, -1.26]], 1.3, { face: -Math.PI / 2 });
    gesture(k, 'tap', 1.0, 'armL');
    const g = SU.gates.children.reduce((b, c) => (Math.abs(c.position.z - (lane - 0.66)) < Math.abs(b.position.z - (lane - 0.66)) ? c : b));
    const rd = g.userData.reader;
    tween(0.9, k2 => rd.material.color.setRGB(lerp(1, 0.55, k2 < 0.5 ? k2 * 2 : 2 - k2 * 2), 1, lerp(1, 0.6, k2 < 0.5 ? k2 * 2 : 2 - k2 * 2)));
    showToast('<b>GO</b> · fare paid'); beep();
    await wait(0.6); turnstile(SU, lane, k);
    await walkPath(k, [[1.6, MZ, lane]], 1.3);
  }
  if (!ok()) return;

  // ---------- 4. which stairs? downtown or uptown ----------
  await Promise.all([walkPath(kA, [[0.9, MZ, -2.0]], 1.2, { face: -Math.PI / 2 }), walkPath(kB, [[1.0, MZ, -3.0]], 1.2, { face: -Math.PI / 2 })]);
  await camTo(SHOT.signsPOV, 1.6); trip(4); addMin(1);
  {
    const r = await ask(D.stairs); if (!ok()) return;
    if (r.choice === 'uptown') {
      leg(false, 'Took the Uptown & Queens stairs', r, 4);
      gesture(kB, 'point', 1.2); await wait(0.5);
      const uA = walkPath(kA, [[-1.4, MZ, -9.9], [-3.0, MZ, -10.05], [-10.4, 0, -10.05], [-12.4, 0, -10.6]], 1.6, { face: Math.PI });
      const uB = wait(0.5).then(() => walkPath(kB, [[-1.4, MZ, -10.7], [-3.0, MZ, -10.85], [-10.4, 0, -10.85], [-13.5, 0, -10.9]], 1.6, { face: Math.PI }));
      await wait(2.2); camTo(SHOT.utStair, 2.4); await wait(4.0); camTo(SHOT.utPlat, 2.8);
      await Promise.all([uA, uB]); if (!ok()) return;
      rumble(6); arrive(wTrain, -11.5, 6.5).then(() => { chime(); doors(wTrain, -1, true, 1.4); });
      await wait(4.5);
      announce('This is an uptown W local train to Astoria. The next stop is 49th Street.', 5);
      for (;;) {
        const q = await ask(D.wrongPlatform); if (!ok()) return;
        if (q.choice === 'back') break;
        await announce('Stand clear of the closing doors, please.', 2.4);
        chime(); await doors(wTrain, -1, false, 1.2); depart(wTrain, -110, 7);
        showToast('The doors closed before you got on. This train was going <b>uptown</b>.'); await wait(2.6);
      }
      doors(wTrain, -1, false, 1.2).then(() => depart(wTrain, -110, 7));
      walkPath(kA, [[-10.4, 0, -10.05], [-6, 2.9, -10.05]], 1.7); walkPath(kB, [[-10.4, 0, -10.85], [-7, 2.2, -10.85]], 1.7);
      await wait(2.4); const back = await dip('4 minutes later'); addMin(4, true); if (!ok()) return;
      kA.position.set(-1.2, MZ, 0.42); kB.position.set(-0.6, MZ, -0.42); setShot(SHOT.stairDn);
      const sA = walkPath(kA, [[-2.4, MZ, 0.42], [-10.6, 0, 0.42], [-13.6, 0, -1.4]], 1.5, { face: Math.PI });
      const sB = wait(0.45).then(() => walkPath(kB, [[-2.4, MZ, -0.42], [-10.6, 0, -0.42], [-14.5, 0, -1.55]], 1.5, { face: Math.PI }));
      await back(); await wait(2.6); camTo(SHOT.platWide, 2.6);
      await Promise.all([sA, sB]); if (!ok()) return;
    } else {
      leg(true, 'Took the Downtown & Brooklyn stairs', r);
      gesture(kB, 'point', 1.2); await wait(0.6);
      const sA = walkPath(kA, [[-2.4, MZ, 0.42], [-10.6, 0, 0.42], [-13.6, 0, -1.4]], 1.5, { face: Math.PI });
      const sB = wait(0.45).then(() => walkPath(kB, [[-2.4, MZ, -0.42], [-10.6, 0, -0.42], [-14.5, 0, -1.55]], 1.5, { face: Math.PI }));
      await wait(1.2); camTo(SHOT.stairDn, 3.2); await wait(3.3); camTo(SHOT.platWide, 2.6);
      // an uptown N rolls through behind the columns, so the other side is felt, not just seen
      nTrain.position.x = 70; tween(5.5, k => (nTrain.position.x = 70 - 190 * k), k => k);
      await Promise.all([sA, sB]); if (!ok()) return;
    }
  }

  // ---------- the platform: which train? ----------
  let route = 'Q';
  {
    const r = await ask(D.train); if (!ok()) return;
    route = r.choice === 'r' ? 'R' : 'Q';
    // the surprise: just as they settle on the Q, it is delayed (the AI director decides; offline it usually happens)
    const surprise = route === 'Q' && (r.event === 'delayQ' || talk.mode === 'demo' || (!r.event && Math.random() < 0.65));
    if (surprise) {
      leg(true, 'Chose the Q express', r);
      chime(); setClock([{ r: 'R', d: 'Bay Ridge–95 St', m: 5 }, { r: 'N', d: 'Coney Island', m: 7 }, { r: 'Q', d: 'Coney Island', m: 12, late: true }]);
      G.events.push({ kind: 'delay', title: 'The Q is delayed' });
      await announce('Attention, please. Downtown Q trains are delayed because of signal problems. We apologize for the inconvenience.', 6); if (!ok()) return;
      const q = await ask(D.delay); if (!ok()) return;
      route = q.choice === 'r' ? 'R' : 'Q';
      if (route === 'R') leg(true, 'Q delayed: switched to the R local', q);
      else { leg(false, 'Q delayed: waited 12 minutes for it', q, 10); const b = await dip('12 minutes later'); addMin(10, true); setClock([{ r: 'Q', d: 'Coney Island', m: 2 }, { r: 'R', d: 'Bay Ridge–95 St', m: 4 }, { r: 'N', d: 'Coney Island', m: 9 }]); await b(); }
    } else leg(true, route === 'Q' ? 'Chose the Q express' : 'Chose the R local', r);
  }
  G.route = route; vis('dock', false);
  if (route === 'Q') {
    tween(8, k => SU.drawClock(k * 60), k => k);
    await camTo(SHOT.platPOV, 1.8);
    // the Q pulls in: brakes from speed to a stop with the middle car's door right at the kids
    rumble(6.5);
    const stopX = -13.6 - qTrain.userData.cars[2].position.x - (-2.0);
    await wait(1.5); await arrive(qTrain, stopX, 6.5); if (!ok()) return;
    addMin(2); await wait(0.4); chime(); await doors(qTrain, 1, true, 1.4);
    const dX = doorX(qTrain, 2, 1);
    camTo(SHOT.board, 1.8);
    await Promise.all([walkPath(kA, [[dX + 0.2, 0, -2.0], [dX + 0.2, 0, -3.6]], 1.4), wait(0.35).then(() => walkPath(kB, [[dX - 0.3, 0, -2.0], [dX - 0.3, 0, -3.5]], 1.4))]);
  } else {
    const b = await dip('5 minutes later'); addMin(5); setClock([{ r: 'R', d: 'Bay Ridge–95 St', m: 0 }, { r: 'N', d: 'Coney Island', m: 2 }, { r: 'Q', d: 'Coney Island', m: 7, late: true }]);
    kA.position.set(-13.6, 0, 0.9); kB.position.set(-14.5, 0, 0.8); kA.rotation.y = kB.rotation.y = 0; setShot(SHOT.platLocal);
    const stopX = -13.6 - rTrain.userData.cars[2].position.x - (-2.0);
    rumble(6.5); const arr = arrive(rTrain, stopX, 6.5); await wait(1.6); await b(); await arr; if (!ok()) return;
    await wait(0.4); chime(); await doors(rTrain, -1, true, 1.4);
    const dX = doorX(rTrain, 2, 1);
    await Promise.all([walkPath(kA, [[dX + 0.2, 0, 2.0], [dX + 0.2, 0, 3.6]], 1.4), wait(0.35).then(() => walkPath(kB, [[dX - 0.3, 0, 2.0], [dX - 0.3, 0, 3.5]], 1.4))]);
  }
  announce('Stand clear of the closing doors, please.', 2.2);
  await wait(1.0); chime();
  await doorWipe(true, 0.7); if (!ok()) return;

  // ---------- 5. the ride: where do we get off? ----------
  const RD = rides[route]; rides.Q.train.visible = route === 'Q'; rides.R.train.visible = route === 'R'; rideCar = RD.car; rideCar.add(...rideKids);
  show(ride); setShot(SHOT.rideIn); trip(5); stripShow(route);
  tween(4, k => (rideState.speed = 16 * k), easeIn);
  await doorWipe(false, 0.7);
  await announce(`This is a ${route === 'Q' ? 'Coney Island–bound Q express' : 'Bay Ridge–bound R local'} train. The next stop is 34th Street–Herald Square.`, 5.5); if (!ok()) return;
  await camTo(SHOT.rideKids, 2.0);
  let closeDoors; const doorsShut = new Promise(res => (closeDoors = res));
  let got = null; const dec = ask(D.getOff, { until: doorsShut }).then(r => (got = r));
  await Promise.race([dec, wait(talk.mode === 'demo' ? 30 : 16)]); if (!ok()) return;
  // arrival: the tunnel slows, the Herald Sq tiles slide in and stop
  announce('34th Street–Herald Square. Transfer is available to the B, D, F, M trains.', 5.2);
  camTo(SHOT.rideIn, 1.6);
  hsLight.intensity = 0; herald.position.x = 70; strip.to = 1; strip.rate = 0.55;
  await tween(5.5, k => { rideState.speed = 16 * (1 - k); herald.position.x = 70 * (1 - k) * (1 - k); hsLight.intensity = 12 * smooth(Math.min(1, k * 2)); }, k => k);
  if (!ok()) return;
  await wait(0.4); chime(); await doors(RD.train, -1, true, 1.4);
  if (!got) {                                             // still undecided with the doors open: they have a few seconds
    vis('doors', true);
    for (let s = 9; s > 0 && !got; s--) { $('doorsn').textContent = s; if (s <= 3) beep(880); await wait(1); }
    vis('doors', false); closeDoors(); await dec;
  } else closeDoors();
  if (!ok()) return;
  addMin(2);
  const off = got.choice === 'off' && got.agreed;
  if (off) { leg(true, 'Got off at 34 St–Herald Sq', got); vis('dock', false); await wait(0.3); await doorWipe(true, 0.6); stripHide(); if (!ok()) return; }
  else {
    // missed it: the doors close, the train goes on, and the paper map shows how far they went
    const far = route === 'Q' ? { name: '14 St–Union Sq', cost: 11, pts: [[890, st(28.5)], [990, st(22.6)]] } : { name: '28 St', cost: 6, pts: [[890, st(28.5)]] };
    leg(false, `Missed the stop and rode to ${far.name}`, got, far.cost);
    announce('Stand clear of the closing doors, please.', 2.2); chime(); await doors(RD.train, -1, false, 1.2);
    tween(3, k => { rideState.speed = 16 * k; herald.position.x = -60 * k * k; }, k => k); await wait(1.6);
    strip.to = 1.5; strip.rate = 0.5; vis('dock', false); const b = await dip(); stripHide(); if (!ok()) return;
    show(mapScene); setStage('map'); const hp = MS.px2w(810, st(34)); setShot({ pos: [hp.x + 1.5, 9.5, hp.z + 8.5], look: [hp.x + 0.6, 0, hp.z + 1.2], fov: 30 });
    MS.pawns.forEach((p, i) => p.position.set(hp.x + (i ? 0.55 : 0), 0.03, hp.z + 0.5));
    await b(); emmaSays(EMMA.missed);
    const path = [[810, st(34)], ...far.pts].map(([x, y]) => MS.px2w(x, y));
    const ride2 = (pts, sec) => tween(sec, k => { const f = k * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(f)), p = pts[i].clone().lerp(pts[i + 1], f - i); MS.pawns.forEach((pw, j) => pw.position.set(p.x + (j ? 0.55 : 0), 0.03, p.z + 0.5)); });
    await ride2(path, 2.6);
    $('badge').innerHTML = `<i>${route}</i>${far.name}<small>+${far.cost} min</small>`; vis('badge', true); addMin(far.cost, true);
    await wait(2.2); vis('badge', false); await ride2([...path].reverse(), 2.4); await wait(0.5);
    const [mx, my] = screenOf(hp.clone()); await wipe(true, mx, my, 0.55, '34 St–Herald Sq'); if (!ok()) return;
  }

  // ---------- 6. Herald Sq: pick the exit, up to the street ----------
  const onTrain = off && route === 'Q', onR = off && route === 'R';
  hTrain.visible = onTrain; hrTrain.visible = onR; hrTrain.position.x = -13.6 + 2.0;
  show(heraldSc); setStage('station'); setShot(onR ? SHOT.hsOutR : SHOT.hsOut); trip(6); if (onTrain) doors(hTrain, 1, true, 0.01); if (onR) doors(hrTrain, -1, true, 0.01);
  const hx = doorX(hTrain, 2, 1);
  hA.position.set(hx + 0.2, 0, onTrain ? -3.5 : onR ? 3.5 : -1.2); hB.position.set(hx - 0.3, 0, onTrain ? -3.7 : onR ? 3.7 : -1.4); hA.rotation.y = hB.rotation.y = onR ? Math.PI : 0;
  emma.position.set(21.4, SY, 2.4); emma.rotation.y = -Math.PI / 2;
  if (off) await doorWipe(false, 0.6); else await wipe(false, W() / 2, H() / 2, 0.6);
  await Promise.all([walkPath(hA, [[hx + 0.2, 0, onR ? 1.3 : -1.2], [-13.9, 0, 0.3]], 1.4, { face: 0 }), wait(0.3).then(() => walkPath(hB, [[hx - 0.3, 0, onR ? 1.5 : -1.4], [-12.9, 0, 0.1]], 1.4, { face: 0 }))]);
  if (!ok()) return;
  if (onTrain) doors(hTrain, 1, false, 1.4).then(() => depart(hTrain, 90, 7));
  if (onR) { await doors(hrTrain, -1, false, 1.2); depart(hrTrain, 90, 5).then(() => (hrTrain.visible = false)); await wait(3.4); if (!ok()) return; }   // the local pulls out before the camera looks across its track
  await camTo(SHOT.hsExits, 1.8);
  const ex = await ask(D.exit); if (!ok()) return;
  vis('dock', false);
  const wrongExit = ex.choice === 'e32';
  if (wrongExit) {
    leg(false, 'Took the 32 St & 6 Av exit', ex, 4);
    gesture(hB, 'point', 1.2); await wait(0.5);
    walkPath(hA, [[-21, 0, -0.5]], 1.7); walkPath(hB, [[-22, 0, -1.0]], 1.7); await wait(2.6);
    const b = await dip(); if (!ok()) return;
    emma.visible = false; HU.pole.visible = false; hA.position.set(16.0, SY, 0.95); hB.position.set(15.2, SY, 0.2); setShot(SHOT.hsStreet);
    const w1 = walkPath(hA, [[19.4, SY, 1.9]], 1.5, { face: Math.PI / 2 }), w2 = walkPath(hB, [[19.2, SY, 0.9]], 1.5, { face: Math.PI / 2 });
    await b(); addMin(2); await Promise.all([w1, w2]);
    hA.userData.look = 0.7; hB.userData.look = -0.7; await wait(1.0); hA.userData.look = -0.6; hB.userData.look = 0.6;
    await emmaSays(EMMA.lost); if (!ok()) return;
    hA.userData.look = hB.userData.look = 0;
    await ask(D.lost); if (!ok()) return; vis('dock', false);
    const b2 = await dip('4 minutes later'); addMin(4, true); emma.visible = true; HU.pole.visible = true; await b2();
  } else {
    leg(true, 'Took the 34 St exit', ex);
    gesture(hA, 'point', 1.2); await wait(0.5);
    const uA = walkPath(hA, [[-10.8, 0, 0.42], [-2.4, MZ, 0.42], [1.6, MZ, 0.06], [4.6, MZ, 0.06], [9.4, MZ, 0.95], [16.6, SY, 0.95], [19.4, SY, 1.9]], 1.5, { face: Math.PI / 2 });
    const uB = wait(0.45).then(() => walkPath(hB, [[-10.8, 0, -0.42], [-2.4, MZ, -0.42], [1.6, MZ, -1.26], [4.6, MZ, -1.26], [9.4, MZ, 0.2], [16.6, SY, 0.2], [18.6, SY, 2.9]], 1.5, { face: Math.PI / 2 }));
    await wait(1.0); camTo(SHOT.hsUp, 3.0); await wait(4.2); camTo(SHOT.hsGates, 3.0);
    turnstile(HU, 0.06, hA, -1); turnstile(HU, -1.26, hB, -1);
    await until(() => hA.position.x > 12.5); camTo(SHOT.hsStreet, 2.6, ease, 1.5);
    await Promise.all([uA, uB]); addMin(2); if (!ok()) return;
  }

  // ---------- Emma ----------
  await camTo(SHOT.hsMeet, 1.6);
  emma.rotation.y = Math.atan2(hA.position.x - emma.position.x, hA.position.z - emma.position.z); gesture(emma, 'wave', 2.2); await wait(0.4); gesture(hA, 'wave', 1.8); gesture(hB, 'wave', 1.6);
  trip(7); await wait(2.2); if (!ok()) return;
  G.playing = false; G.seconds = Math.round(clock.t - G.t0);
  showTags(false); showRings(false); vis('top', false); showPhone(false);
  await camTo(SHOT.hsEnd, 3.2, ease, 3); await wait(0.6); showResult();
  window.__done = true;
}

// =================== result and feedback ===================
function stats() {
  const s = { A: { turns: 0, words: 0, q: 0 }, B: { turns: 0, words: 0, q: 0 } };
  for (const t of talk.turns) { const p = s[t.who]; p.turns++; p.words += t.text.split(/\s+/).length; if (/\?\s*$|^(where|which|what|how|why|who|can|could|should|do|does|did|is|are)\b/i.test(t.text)) p.q++; }
  return s;
}
function showResult() {
  const late = G.min - MISSION.dueMin, stars = late > 0 ? 1 : G.wrong ? 2 : 3;
  $('rh').textContent = late > 0 ? 'You made it. A little late!' : G.wrong ? 'You met Emma on time!' : 'A perfect trip!';
  $('stars').innerHTML = '★'.repeat(stars) + `<s>${'★'.repeat(3 - stars)}</s>`;
  $('rt').textContent = fmt(G.min);
  $('rs').className = late > 0 ? 'late' : 'ok'; $('rs').textContent = late > 0 ? `${late} min late · ${G.wrong} wrong turn${G.wrong === 1 ? '' : 's'}` : `${-late} min early · ${G.wrong} wrong turn${G.wrong === 1 ? '' : 's'}`;
  $('legs').innerHTML = G.legs.map(l => `<div class="${l.ok ? '' : 'x'}"><i>${l.ok ? '✓' : '↺'}</i><span>${esc(l.text)}${l.quote ? `<q>${esc(l.quote)}</q>` : ''}</span><em>${l.cost ? `+${l.cost} min` : ''}</em></div>`).join('');
  const s = stats(), tot = s.A.words + s.B.words || 1, shareA = Math.round(s.A.words / tot * 100);
  $('share').firstElementChild.style.width = shareA + '%';
  $('nums').innerHTML = ['A', 'B'].map(w => `<div class="${w.toLowerCase()}"><b>${esc(nm(w))}</b>${w === 'A' ? shareA : 100 - shareA}% of the talk · ${s[w].turns} turns · ${s[w].q} question${s[w].q === 1 ? '' : 's'}</div>`).join('');
  const low = shareA < 35 ? 'A' : shareA > 65 ? 'B' : null;
  $('coach').textContent = low ? `${nm(low)} spoke less this time. Next trip, ${nm(low)} suggests first.` : 'You shared the talking well. Try adding a reason with “because” next time.';
  vis('top', false); vis('dock', false); showPhone(false); vis('result', true);
}
$('again').onclick = () => { vis('result', false); toTitle(); };
$('full').onclick = async () => {
  $('repin').innerHTML = '<h2>Writing your feedback…</h2><p class="sub">The coach is reading what you said.</p>'; vis('result', false); vis('report', true);
  const payload = { code: CODE(), mission: { id: MISSION.id, goal: MISSION.goal }, names: talk.names, turns: talk.turns.map(t => ({ who: t.who, text: t.text, t: t.t })), steps: [1, 2, 3, 4, 5].map(n => [...G.steps].reverse().find(x => x.n === n)).filter(Boolean), events: G.events, seconds: G.seconds || 0 };
  const rep = await askReport(payload, CODE() ? {} : { fetch: async () => ({ ok: false }) });
  const pl = w => { const p = rep.players[w] || { good: [], next: {} }; return `<section class="${w.toLowerCase()}"><h3><i></i>${esc(nm(w))}</h3><h5>What went well</h5><ul>${(p.good || []).map(g => `<li>${esc(g)}</li>`).join('')}</ul><h5>Try next time</h5><p>${esc((p.next && p.next.text) || '')}</p>${p.next && p.next.example ? `<p><q>“${esc(p.next.example)}”</q></p>` : ''}${p.next && p.next.ko ? `<p class="ko">${esc(p.next.ko)}</p>` : ''}</section>`; };
  const scenes = []; for (const t of talk.turns) { const title = (D[t.scene] && D[t.scene].title) || ''; if (!scenes.length || scenes[scenes.length - 1].title !== title) scenes.push({ title, turns: [] }); scenes[scenes.length - 1].turns.push(t); }
  $('repin').innerHTML = `<h2>${esc(rep.headline)}</h2><p class="sub">${esc(rep.teamwork || '')}${rep.fallback ? ' · quick feedback (the AI coach is offline)' : ''}</p>
    <div class="two">${pl('A')}${pl('B')}</div>
    ${(rep.better || []).length ? `<section class="wide"><h3>Say it better</h3><div class="better">${rep.better.map(b => `<div><s>${esc(b.said)}</s><i>→</i><s class="new">${esc(b.better)}</s><small>${esc(b.why || '')}</small></div>`).join('')}</div></section>` : ''}
    <section class="wide"><h3>Useful phrases</h3><div class="chips">${(rep.phrasesUsed || []).map(p => `<span>✓ ${esc(p)}</span>`).join('')}${(rep.phrasesNext || []).map(p => `<span class="next">Try: ${esc(p)}</span>`).join('')}</div></section>
    <section class="wide"><h3>What you said</h3><div class="log">${scenes.map(s => `<h6>${esc(s.title)}</h6>` + s.turns.map(t => `<p><b class="${t.who.toLowerCase()}">${esc(nm(t.who))}</b><span>${esc(t.text)}</span></p>`).join('')).join('')}</div></section>
    <footer><button class="btn" id="rback" type="button">Back</button><button class="btn go" id="ragain" type="button">Play again</button></footer>`;
  $('rback').onclick = () => { vis('report', false); vis('result', true); };
  $('ragain').onclick = () => { vis('report', false); toTitle(); };
};

// =================== title and setup ===================
const CODE = () => ($('inCode').value || Q.get('code') || '').trim();
let titleDrift = null;
function toTitle() {
  newRun(); stopMic(); G.playing = false; guideClose(); stripHide();
  ['dock', 'pa', 'badge', 'hint', 'obj', 'phone', 'guide', 'tray', 'strip', 'doors', 'setup', 'result', 'report', 'top'].forEach(k => vis(k, false));
  $('dip').style.opacity = 0; $('wipe').style.opacity = 0;
  show(mapScene); setStage('title'); MS.setFold(0, 0); const tp = MS.tW; setShot({ pos: [tp.x + 6.2, 4.2, tp.z + 7.2], look: [tp.x - 2.6, 0.2, tp.z - 0.6], fov: 30 });
  MS.pawns.forEach((p, i) => p.position.set(tp.x + (i ? 0.85 : 0.25), 0.03, tp.z - 0.7)); [...MS.pawns, MS.ring].forEach(o => (o.visible = true)); MS.pawns.forEach(p => p.scale.setScalar(1.9)); MS.ring.scale.setScalar(1);
  titleDrift?.(); const t0 = clock.t; titleDrift = onTick(() => { if (document.body.dataset.stage !== 'title') return; const a = (clock.t - t0) * 0.05; cam.pos.set(tp.x + 6.2 + Math.sin(a) * 0.9, 4.2, tp.z + 7.2 + Math.cos(a) * 0.5); });
  vis('title', true);
}
let inputMode = 'keys';
function setMode(m) {
  inputMode = m; $('mMic').classList.toggle('on', m === 'mic'); $('mKeys').classList.toggle('on', m === 'keys');
  $('codeRow').style.display = 'flex'; $('snote').className = 'note';
  $('snote').innerHTML = m === 'mic' ? 'The game listens to both of you through one microphone. Enter your <b>class code</b>, then you will each say hello.' : 'Type each line and press Enter. Tab switches the speaker. With a <b>class code</b> the AI director reads your talk; without one the game uses simple rules.';
}
$('mMic').onclick = () => setMode('mic'); $('mKeys').onclick = () => setMode('keys');
$('tstart').onclick = () => { vis('title', false); setMode(inputMode); vis('setup', true); };
$('tdemo').onclick = () => begin('demo');
$('sback').onclick = () => { vis('setup', false); vis('title', true); };
$('sgo').onclick = async () => {
  talk.names.A = $('inA').value.trim() || 'Minji'; talk.names.B = $('inB').value.trim() || 'Junho';
  if (inputMode === 'mic') {
    const note = $('snote'); $('sgo').disabled = true;
    try {
      if (!CODE()) throw new Error('code');
      note.className = 'note'; note.innerHTML = 'Starting the microphone…';
      await startMic(CODE());
      note.innerHTML = `<b>${esc(nm('A'))}</b>, say: “Hi, I’m ${esc(nm('A'))}.”`; await hearPlayer('A');
      note.innerHTML = `Got it. <b>${esc(nm('B'))}</b>, say: “Hi, I’m ${esc(nm('B'))}.”`; await hearPlayer('B');
    } catch (e) {
      note.className = 'note err'; const m = String(e && e.message);
      note.textContent = m === 'code' || m === 'code' ? 'Enter your class code to use the microphone.' : /token|401|code/.test(m) ? 'That class code did not work. Check it, or play with the keyboard.' : 'The microphone could not start here. Allow it in the browser, or play with the keyboard.';
      stopMic(); $('sgo').disabled = false; return;
    }
    $('sgo').disabled = false;
  }
  begin(inputMode);
};
function begin(mode) {
  talk.mode = mode; queueMicrotask(nameTags); if (mode === 'demo') { talk.names.A = 'Minji'; talk.names.B = 'Junho'; talk.demo = Q.get('demo') || 'oops'; }
  document.body.dataset.input = mode === 'demo' ? 'demo' : mode;
  directorConfig({ code: mode === 'demo' ? '' : CODE() });
  if (!soundOn && !RECORD) $('sound').click();
  titleDrift?.(); vis('title', false); vis('setup', false); run();
}

// =================== start ===================
window.__say = say; window.__state = () => ({ stage: document.body.dataset.stage, decision: G.decision && G.decision.id, min: G.min, wrong: G.wrong, done: !!window.__done, turns: talk.turns.length });
(async () => {
  await document.fonts.ready;
  start();
  // debug: ?shot=name renders one camera shot with no script
  if (Q.get('shot')) { const n = Q.get('shot'); show(n.startsWith('ride') ? ride : n.startsWith('hs') ? heraldSc : station); setShot(SHOT[n]); setStage('station');
    kA.position.set(...(Q.get('ka') || '21.2,9.4,1.6').split(',').map(Number)); kB.position.set(kA.position.x + 0.8, kA.position.y, kA.position.z - 1.0);
    if (Q.has('train')) { const t = { q: qTrain, r: rTrain, w: wTrain }[Q.get('train') || 'q'] || qTrain; t.position.x = -13.6 - (-2.0); }
    window.__done = true; return; }
  if (Q.has('demo')) begin('demo'); else if (Q.has('auto')) begin('keys'); else toTitle();
})();
