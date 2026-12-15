// Director for the on-the-ground simulation: the paper map, then one continuous trip through
// Times Sq–42 St (street → entrance → turnstiles → downtown platform), the ride, and the arrival.
// Pauses at each decision so the players can talk (and look around with the mouse); ?auto plays straight through.
import * as THREE from 'three';
import { Q, RECORD, renderer, camera, clock, tween, wait, ease, easeOut, easeIn, smooth, lerp, cam, setShot, camTo, follow, onTick, explore, setExplore, show, start, vis, setStage, showToast, newRun, alive, bloom, W, H } from './core.js';
import { buildMap, KIDS } from './mapscene.js';
import { buildStation, L } from './station.js';
import { train, doors, arrive, depart, doorX, CAR, stripMapTex } from './train.js';
import { person, animate, walkPath, turnTo, gesture } from './people.js';
import { box, mat, glow, canvasTex, font, rng, instanced, drawBullet } from './kit.js';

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
  exits: [{ x: -12.2, text: 'W 34 St & Broadway', sub: 'East side · toward 5 Av', arrow: 'up' }, { x: -21.5, text: 'W 35 St & 6 Av', sub: 'West side · Macy’s corner', arrow: 'left' }] });
const HU = HS.userData;
const clip = [new THREE.Plane(new THREE.Vector3(1, 0, 0), -L.x0 + 0.25), new THREE.Plane(new THREE.Vector3(-1, 0, 0), L.x1 + 0.25)];
const clipTrain = t => t.traverse(o => { if (o.material) [].concat(o.material).forEach(m => (m.clippingPlanes = clip)); });

const RUN = { list: [{ name: 'Times Sq' }, { name: '34 St' }, { name: '14 St' }, { name: 'Canal St' }, { name: 'DeKalb Av' }], next: 1 };
const qTrain = train({ route: 'Q', dest: 'Coney Island', sub: 'Express', cars: 5, stops: RUN });
qTrain.position.set(-120, 0, L.trk.dtExpress); clipTrain(qTrain); station.add(qTrain);
const nTrain = train({ route: 'N', dest: 'Astoria', sub: 'Uptown', cars: 5 });
nTrain.rotation.y = Math.PI; nTrain.position.set(120, 0, L.trk.utExpress); clipTrain(nTrain); station.add(nTrain);
// passengers already on the trains, seen through the windows
const seatR = rng(5);
for (const t of [qTrain, nTrain]) t.userData.cars.forEach((c, ci) => {
  for (let k = 0; k < 4; k++) {
    const p = person({ jacket: [0x6a8caf, 0x9c6b5a, 0x5b7a5e, 0xb48a4a, 0x7d6aa3, 0xc06b8a][Math.floor(seatR() * 6)], hair: 0x2a221e, bag: false });
    const s = seatR() < 0.5 ? -1 : 1; p.position.set(-6 + seatR() * 12, 0.15, s * (CAR.W / 2 - 0.42)); p.rotation.y = s > 0 ? Math.PI : 0;
    const P = p.userData.parts; P.legL.rotation.x = P.legR.rotation.x = -1.45; p.userData.seated = true; c.add(p);
  }
});

// at Herald Sq: the same Q stopped with its doors open, the players, and Emma waiting on the corner
const hTrain = train({ route: 'Q', dest: 'Coney Island', sub: 'Express', cars: 5, stops: { list: RUN.list, next: 2 } });
hTrain.position.set(-13.6 - 0 + 2.0, 0, L.trk.dtExpress); clipTrain(hTrain); heraldSc.add(hTrain);
const hA = person(KIDS.A), hB = person(KIDS.B), emma = person({ jacket: 0x8a5cd6, hair: 0x5a3a22, pony: true, pants: 0x3a3550 });
heraldSc.add(hA, hB, emma);
// the two players
const kA = person(KIDS.A), kB = person(KIDS.B);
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
const ride = new THREE.Scene(); ride.background = new THREE.Color(0x07080b);
ride.add(new THREE.HemisphereLight(0xfff4e6, 0x30302c, 1.2));
const rideKey = new THREE.DirectionalLight(0xfff1d6, 0.6); rideKey.position.set(2, 6, 4); ride.add(rideKey);
const rideTrain = train({ route: 'Q', dest: 'Coney Island', sub: 'Express', cars: 1, stops: RUN }); ride.add(rideTrain);
const rideCar = rideTrain.userData.cars[0];
rideTrain.userData.head.intensity = 0;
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
rideKids[0].position.set(-2.35, 0, 0.55); rideKids[0].rotation.y = Math.PI * 0.85; rideKids[1].position.set(-1.6, 0, 0.6); rideKids[1].rotation.y = -Math.PI * 0.85;
rideCar.add(...rideKids);
rideKids[0].userData.parts.armR.rotation.x = -2.2; // holding the pole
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

// =================== UI ===================
const STEPS = ['Map', 'Entrance', 'Gate', 'Platform', 'Train', 'Exit'];
function step(n, title) {
  [...$('trip').querySelectorAll('span')].forEach((s, i) => (s.className = i < n - 1 ? 'done' : i === n - 1 ? 'now' : ''));
  $('objn').textContent = `Step ${n} of 6`; $('objt').textContent = title; vis('obj', true);
}
function dock(who, line, alts = []) {
  const K = who === 'A' ? KIDS.A : KIDS.B;
  $('coin').className = 'coin ' + who.toLowerCase(); $('who').textContent = `${K.name}’s turn`; $('sayk').textContent = `${K.name}, try saying`;
  $('line').textContent = `“${line}”`; $('alt').innerHTML = alts.length ? 'or ' + alts.map(a => `<q>${a}</q>`).join(' ') : '';
  vis('dock', true);
}
const hideDock = () => vis('dock', false);
function announce(text, sec = 4.5) { $('pat').textContent = text; vis('pa', true); speak(text); return wait(sec).then(() => vis('pa', false)); }

// pause for the players: "Next" (or Space) continues; Look around is allowed while paused
let nextRes = null;
function pause(autoSec = 2.5) {
  $('next').disabled = false;
  if (AUTO) return wait(autoSec).then(() => ($('next').disabled = true));
  return new Promise(res => (nextRes = res)).then(() => { $('next').disabled = true; if (explore.on) { setExplore(false); return wait(1.1); } });
}
$('next').onclick = () => { const r = nextRes; nextRes = null; r?.(); };
$('look').onclick = () => toggleLook();
function toggleLook() { if ($('next').disabled && !explore.on) { showToast('You can look around when the trip is paused'); return; } setExplore(!explore.on); }
explore.onChange = on => { $('look').classList.toggle('on', on); vis('hint', on); };
addEventListener('keydown', e => { if (e.code === 'Space') { e.preventDefault(); $('next').click(); } if (e.key === 'l' || e.key === 'L') toggleLook(); if (e.key === 'Escape' && explore.on) setExplore(false); });
$('replay').onclick = () => run();

// =================== sound: door chime, rumble, announcements ===================
let ac = null, soundOn = false;
$('sound').onclick = () => { soundOn = !soundOn; $('sound').textContent = soundOn ? '♪ Sound on' : '♪ Sound off'; $('sound').classList.toggle('on', soundOn); if (soundOn && !ac) ac = new AudioContext(); };
function tone(f, t0, d, g = 0.15) { if (!ac || !soundOn) return; const o = ac.createOscillator(), v = ac.createGain(); o.type = 'sine'; o.frequency.value = f; v.gain.setValueAtTime(0, ac.currentTime + t0); v.gain.linearRampToValueAtTime(g, ac.currentTime + t0 + 0.02); v.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + t0 + d); o.connect(v).connect(ac.destination); o.start(ac.currentTime + t0); o.stop(ac.currentTime + t0 + d + 0.05); }
const chime = () => { tone(659, 0, 0.9); tone(523, 0.45, 1.2); };
function rumble(sec) { if (!ac || !soundOn) return; const n = ac.sampleRate * sec, b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0); let l = 0; for (let i = 0; i < n; i++) { l = (l + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = l * 3.5 * Math.sin(Math.PI * i / n); } const s = ac.createBufferSource(); s.buffer = b; const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 300; s.connect(f).connect(ac.destination); s.start(); }
function speak(text) { if (!soundOn || !('speechSynthesis' in window)) return; const u = new SpeechSynthesisUtterance(text); u.lang = 'en-US'; u.rate = 0.95; speechSynthesis.cancel(); speechSynthesis.speak(u); }

// =================== transitions ===================
function wipe(closing, cx, cy, sec = 0.6, label = '') {
  const el = $('wipe'), max = Math.hypot(W(), H()); $('wipet').textContent = label;
  return tween(sec, k => { const r = closing ? (1 - k) * max : k * max; el.style.clipPath = `circle(${r}px at ${cx}px ${cy}px)`; el.style.opacity = 1; }, smooth)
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
  gatePOV:  { pos: [9.8, 7.5, 2.6], look: [2.8, 5.6, -0.4], fov: 40 },
  signsPOV: { pos: [5.6, 6.6, -4.6], look: [-1.2, 6.8, -4.6], fov: 58, explore: { minDist: 2, maxDist: 16, maxPolar: 1.62, box: box3([-14, 4.8, -15], [16, 8.6, 5]), cam: [[-14, 5.3, -14], [16, 8.2, 20]] } },
  stairDn:  { pos: [-4.5, 4.6, 13], look: [-6.5, 2.6, 0], fov: 38 },
  platWide: { pos: [-6.5, 3.4, 13.5], look: [-12.5, 1.7, -2.5], fov: 36, explore: { minDist: 3, maxDist: 26, maxPolar: 1.62, box: box3([-25, 0, -14], [25, 4.2, 5]), cam: [[-25, 0.5, -2.2], [25, 3.9, 20]] } },
  platPOV:  { pos: [-11.4, 2.15, 3.6], look: [-14.6, 1.8, -4.2], fov: 42, explore: { minDist: 2, maxDist: 20, maxPolar: 1.62, box: box3([-25, 0, -14], [25, 4.2, 5]), cam: [[-25, 0.5, -2.2], [25, 3.9, 20]] } },
  board:    { pos: [-12.6, 1.9, 0.9], look: [-13.6, 1.5, -3.2], fov: 44 },
  hsOut:    { pos: [-10.6, 2.3, 4.6], look: [-14.2, 1.5, -2.6], fov: 42 },
  hsExits:  { pos: [-16.8, 2.2, 9.6], look: [-16.8, 2.8, 0.5], fov: 50, explore: { minDist: 2, maxDist: 24, maxPolar: 1.62, box: box3([-25, 0, -14], [25, 4.2, 5]), cam: [[-25, 0.5, -2.2], [25, 3.9, 20]] } },
  hsUp:     { pos: [-4.5, 4.8, 13], look: [-4.5, 3.6, 0], fov: 40 },
  hsGates:  { pos: [6.5, 7.4, 12], look: [5, 6.0, 0], fov: 38 },
  hsStreet: { pos: [26, 13.0, 11.5], look: [17.6, 10.1, 0.5], fov: 34, explore: { minDist: 4, maxDist: 30, maxPolar: 1.5, box: box3([-26, 9, -16], [26, 14, 5]), cam: [[-28, 9.9, -5], [32, 24, 26]] } },
  hsMeet:   { pos: [23.6, 11.4, 6.6], look: [20.2, 10.3, 1.0], fov: 36 },
  hsEnd:    { pos: [6, 24, 58], look: [4, 4.5, -4], fov: 30, explore: { minDist: 14, maxDist: 70, maxPolar: 1.7, minAz: -1.2, maxAz: 1.2, box: box3([-26, -1, -14], [26, 12, 4]) } },
  rideIn:   { pos: [2.8, 1.7, 1.05], look: [-1.8, 1.3, -1.0], fov: 50, explore: { minDist: 0.6, maxDist: 4, maxPolar: 1.75, box: box3([-7.5, 0.6, -1.0], [7.5, 2.4, 1.0]), cam: [[-7.5, 0.8, -1.0], [7.5, 2.6, 1.1]] } },
  rideKids: { pos: [0.6, 1.75, 0.95], look: [-2.0, 1.25, 0.3], fov: 44 },
};
mapScene.userData.SHOT.wide.explore = mapScene.userData.SHOT.wide.explore;
explore.hotspots = [...SU.hot.map(h => ({ ...h, scene: station })), ...HU.hot.map(h => ({ ...h, scene: heraldSc }))];

// =================== the trip ===================
async function run() {
  const id = newRun(); const ok = () => alive(id);
  setExplore(false); nextRes = null; $('next').disabled = true;
  ['dock', 'pa', 'badge', 'hint', 'obj', 'note'].forEach(k => vis(k, false));
  $('wipe').style.opacity = 0; $('dwl').style.display = $('dwr').style.display = 'none';
  // reset actors
  kA.position.set(21.2, SY, 1.6); kB.position.set(22.0, SY, 0.4); kA.rotation.y = kB.rotation.y = -Math.PI / 2;
  qTrain.position.x = -120; nTrain.position.x = 120; rideState.speed = 0; herald.position.x = 140; hsLight.intensity = 0;
  for (const t of [qTrain, rideTrain]) for (const s of [-1, 1]) doors(t, s, false, 0.01);
  SU.drawClock(0);

  // ---------- 1. the paper map ----------
  const MS = mapScene.userData; show(mapScene); setShot(MS.SHOT.wide); setStage('map'); step(1, 'Find the closest station');
  MS.setFold(1, 1.6); await wait(0.35); if (!ok()) return;
  await tween(1.5, k => MS.setFold(1 - k, 1.6 * (1 - k) * (1 - k)), k => 1 - Math.pow(1 - k, 3) * Math.cos(k * 4.2)); MS.setFold(0, 0);
  vis('note', true);
  dock('A', 'Where is 34th Street on the map?', ['Which station is closest?', 'Is it near 6th Avenue?']);
  await pause(3); if (!ok()) return;
  hideDock(); vis('note', false);
  await camTo(MS.SHOT.start, 1.3); await wait(0.3); await camTo(MS.SHOT.dive, 0.9, easeIn);
  const [cx, cy] = screenOf(MS.tW.clone()); await wipe(true, cx, cy, 0.55, 'Times Sq–42 St'); if (!ok()) return;

  // ---------- 2. the street and the entrance ----------
  show(station); setShot(SHOT.est); setStage('station');
  await wipe(false, W() / 2, H() * 0.45, 0.7);
  step(2, 'Find the right entrance');
  await wait(0.8); await camTo(SHOT.street, 3.0, ease, 2); if (!ok()) return;
  dock('B', 'Is this entrance for the N and Q?', ['Which lines stop here?', 'Can we get downtown here?']);
  await pause(3); if (!ok()) return;
  hideDock();
  // walk to the stairs and down: the camera follows them through the cut, into the mezzanine
  const stz = L.stStair.z;
  const wA = walkPath(kA, [[17.6, SY, stz + 0.45], [16.6, SY, stz + 0.45], [9.4, MZ, stz + 0.45], [6.6, MZ, 0.06]], 1.55);
  const wB = wait(0.5).then(() => walkPath(kB, [[17.9, SY, stz - 0.35], [16.6, SY, stz - 0.35], [9.4, MZ, stz - 0.35], [6.8, MZ, -1.26]], 1.55));
  await wait(1.6); camTo(SHOT.stairsSt, 3.0); await wait(3.2); camTo(SHOT.mezz, 3.0);
  step(3, 'Get through the gate');
  await Promise.all([wA, wB]); if (!ok()) return;

  // ---------- 3. the turnstiles ----------
  await camTo(SHOT.gatePOV, 1.6);
  dock('A', 'Can we tap a phone here?', ['How much is one ride?', 'Do we need a MetroCard?']);
  await pause(3); if (!ok()) return; hideDock();
  await Promise.all([walkPath(kA, [[4.25, MZ, 0.06]], 1.3, { face: -Math.PI / 2 }), walkPath(kB, [[4.45, MZ, -1.26]], 1.3, { face: -Math.PI / 2 })]);
  for (const [k, lane] of [[kA, 0.06], [kB, -1.26]]) {
    gesture(k, 'tap', 1.0);
    const g = SU.gates.children.reduce((b, c) => (Math.abs(c.position.z - (lane - 0.66)) < Math.abs(b.position.z - (lane - 0.66)) ? c : b));
    const rd = g.userData.reader; const m0 = rd.material.color.clone();
    tween(0.9, k2 => rd.material.color.setRGB(lerp(1, 0.55, k2 < 0.5 ? k2 * 2 : 2 - k2 * 2), 1, lerp(1, 0.6, k2 < 0.5 ? k2 * 2 : 2 - k2 * 2)));
    showToast('<b>GO</b> · fare paid');
    await wait(0.7);
    const rot = SU.rotors.reduce((b, r) => (Math.abs(r.z - lane) < Math.abs(b.z - lane) ? r : b));
    tween(0.7, kk => (rot.rotor.rotation.x = kk * Math.PI * 2 / 3));
    await walkPath(k, [[1.6, MZ, lane]], 1.3);
    rot.rotor.rotation.x = 0;
  }
  if (!ok()) return;
  // ---------- which stairs? downtown or uptown ----------
  await Promise.all([walkPath(kA, [[0.9, MZ, -2.0]], 1.2, { face: -Math.PI / 2 }), walkPath(kB, [[1.0, MZ, -3.0]], 1.2, { face: -Math.PI / 2 })]);
  await camTo(SHOT.signsPOV, 1.6);
  step(4, 'Find the downtown platform');
  dock('B', 'Which way is downtown?', ['Is 34th Street downtown?', 'Should we go left or right?']);
  await pause(3.5); if (!ok()) return; hideDock();
  gesture(kB, 'point', 1.2); await wait(0.6);
  const sA = walkPath(kA, [[-2.4, MZ, 0.42], [-10.6, 0, 0.42], [-13.6, 0, -1.4]], 1.5, { face: Math.PI });
  const sB = wait(0.45).then(() => walkPath(kB, [[-2.4, MZ, -0.42], [-10.6, 0, -0.42], [-14.5, 0, -1.55]], 1.5, { face: Math.PI }));
  await wait(1.2); camTo(SHOT.stairDn, 3.2); await wait(3.3); camTo(SHOT.platWide, 2.6);
  // an uptown N rolls through behind the columns, so the other side is felt, not just seen
  arrive(nTrain, -40, 7.5).then(() => wait(2)).then(() => depart(nTrain, -90, 6));
  await Promise.all([sA, sB]); if (!ok()) return;

  // ---------- 4. the platform: express or local? ----------
  dock('B', 'Does the Q stop at 34th Street?', ['Is the express faster?', 'Which side is the Q?']);
  SU.rows[0].m = 2;
  tween(12, k => SU.drawClock(k * 60), k => k);
  await pause(3.5); if (!ok()) return; hideDock();
  await camTo(SHOT.platPOV, 1.8);
  // the Q pulls in: brakes from speed to a stop with the middle car's door right at the kids
  rumble(6.5); cam.shake = 0.0;
  const stopX = -13.6 - qTrain.userData.cars[2].position.x - (-2.0);
  await arrive(qTrain, stopX, 6.5); if (!ok()) return;
  SU.rows[0].m = 0; SU.drawClock(0);
  await wait(0.4); chime(); await doors(qTrain, 1, true, 1.4);
  dock('A', 'This is the Q to Coney Island. Let’s go!', ['Hurry, the doors are open!']);
  await pause(2.5); if (!ok()) return; hideDock();
  const dX = doorX(qTrain, 2, 1);
  camTo(SHOT.board, 1.8);
  await Promise.all([walkPath(kA, [[dX + 0.2, 0, -2.0], [dX + 0.2, 0, -3.6]], 1.4), wait(0.35).then(() => walkPath(kB, [[dX - 0.3, 0, -2.0], [dX - 0.3, 0, -3.5]], 1.4))]);
  announce('Stand clear of the closing doors, please.', 2.2);
  await wait(1.0); chime();
  await doorWipe(true, 0.7); if (!ok()) return;

  // ---------- 5. the ride ----------
  show(ride); setShot(SHOT.rideIn); step(5, 'Ride to the right stop');
  for (const s of [-1, 1]) doors(rideTrain, s, false, 0.01);
  tween(4, k => (rideState.speed = 16 * k), easeIn);
  await doorWipe(false, 0.7);
  await announce('This is a Coney Island–bound Q express train. The next stop is 34th Street–Herald Square.', 5.5); if (!ok()) return;
  await camTo(SHOT.rideKids, 2.2);
  dock('A', 'Is the next stop ours?', ['How many stops is it?', 'Do we get off at Herald Square?']);
  await pause(3.5); if (!ok()) return; hideDock();
  await camTo(SHOT.rideIn, 1.6);
  // arrival: the tunnel slows, the Herald Sq tiles slide in and stop
  announce('34th Street–Herald Square. Transfer is available to the B, D, F, M trains.', 5.2);
  hsLight.intensity = 0; herald.position.x = 70;
  await tween(5.5, k => { rideState.speed = 16 * (1 - k); herald.position.x = 70 * (1 - k) * (1 - k); hsLight.intensity = 12 * smooth(Math.min(1, k * 2)); }, k => k);
  if (!ok()) return;
  await wait(0.4); chime(); await doors(rideTrain, -1, true, 1.4);
  await wait(0.5); await doorWipe(true, 0.6); if (!ok()) return;

  // ---------- 6. Herald Sq: out of the train, pick the exit, up to the street ----------
  show(heraldSc); setShot(SHOT.hsOut); doors(hTrain, 1, true, 0.01);
  const hx = doorX(hTrain, 2, 1);
  hA.position.set(hx + 0.2, 0, -3.5); hB.position.set(hx - 0.3, 0, -3.7); hA.rotation.y = hB.rotation.y = 0;
  emma.position.set(21.4, SY, 2.4); emma.rotation.y = -Math.PI / 2;
  step(6, 'Take the exit closest to 5th Avenue');
  await doorWipe(false, 0.6);
  await Promise.all([walkPath(hA, [[hx + 0.2, 0, -1.6], [-15.0, 0, -0.6]], 1.4, { face: 0 }), wait(0.3).then(() => walkPath(hB, [[hx - 0.3, 0, -1.8], [-16.0, 0, -1.0]], 1.4, { face: 0 }))]);
  if (!ok()) return;
  doors(hTrain, 1, false, 1.4).then(() => depart(hTrain, 90, 7));
  await camTo(SHOT.hsExits, 1.8);
  dock('B', 'Which exit is closer to 5th Avenue?', ['Is 5th Avenue east of Broadway?', 'Should we take the 34th Street exit?']);
  await pause(4); if (!ok()) return; hideDock();
  gesture(hA, 'point', 1.2); await wait(0.5);
  const uA = walkPath(hA, [[-10.8, 0, 0.42], [-2.4, MZ, 0.42], [4.6, MZ, 0.06], [1.6 + 0, MZ, 0.06]].slice(0, 2).concat([[1.6, MZ, 0.06], [4.6, MZ, 0.06], [9.4, MZ, 0.95], [16.6, SY, 0.95], [19.4, SY, 1.9]]), 1.5, { face: Math.PI / 2 });
  const uB = wait(0.45).then(() => walkPath(hB, [[-10.8, 0, -0.42], [-2.4, MZ, -0.42], [1.6, MZ, -1.26], [4.6, MZ, -1.26], [9.4, MZ, 0.2], [16.6, SY, 0.2], [19.2, SY, 0.9]], 1.5, { face: Math.PI / 2 }));
  await wait(1.0); camTo(SHOT.hsUp, 3.0); await wait(4.2); camTo(SHOT.hsGates, 3.0);
  // the exit gates turn as they pass
  for (const lane of [0.06, -1.26]) { const rot = HU.rotors.reduce((b2, r) => (Math.abs(r.z - lane) < Math.abs(b2.z - lane) ? r : b2)); wait(lane > 0 ? 1.6 : 2.2).then(() => tween(0.7, kk => (rot.rotor.rotation.x = -kk * Math.PI * 2 / 3))); }
  await until(() => hA.position.x > 7.5); camTo(SHOT.hsStreet, 3.4, ease, 1.5);
  await Promise.all([uA, uB]); if (!ok()) return;

  // ---------- Emma ----------
  await camTo(SHOT.hsMeet, 1.6);
  gesture(emma, 'wave', 2.2); await wait(0.4); gesture(hA, 'wave', 1.8); gesture(hB, 'wave', 1.6);
  dock('A', 'Hi Emma! Sorry, are we late?', ['We took the Q express!', 'Is this 5th Avenue?']);
  await pause(3.5); if (!ok()) return; hideDock();
  [...$('trip').querySelectorAll('span')].forEach(s => (s.className = 'done'));
  $('objn').textContent = 'Trip complete'; $('objt').textContent = 'You met Emma at 3 PM';
  vis('badge', true); $('badge').innerHTML = '<i>Q</i>Times Sq → 34 St–Herald Sq';
  await camTo(SHOT.hsEnd, 4.0, ease, 3);
  await wait(1.5); vis('badge', false);
  $('next').disabled = false; nextRes = null;
  window.__done = true;
}

// =================== start ===================
(async () => {
  await document.fonts.ready;
  start();
  // debug: ?shot=name renders one camera shot with no script
  if (Q.get('shot')) { const n = Q.get('shot'); show(n.startsWith('ride') ? ride : station); setShot(SHOT[n]); setStage('station');
    kA.position.set(...(Q.get('ka') || '21.2,9.4,1.6').split(',').map(Number)); kB.position.set(kA.position.x + 0.8, kA.position.y, kA.position.z - 1.0);
    if (Q.has('train')) { qTrain.position.x = -13.6 - (-2.0); doors(qTrain, 1, true, 0.01); }
    window.__done = true; return; }
  run();
})();
