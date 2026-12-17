// Director for the on-the-ground simulation: the paper map, then one continuous trip through
// 57 St–7 Av (street → entrance → turnstiles → downtown platform), the ride, and the arrival.
// Pauses at each decision so the players can talk (and look around with the mouse); ?auto plays straight through.
import * as THREE from 'three';
import { Q, RECORD, renderer, camera, clock, tween, wait, ease, easeOut, easeIn, smooth, lerp, clamp, cam, setShot, camTo, render, camVia, follow, onTick, explore, setExplore, focusHotspot, setOutline, quality, show, start, vis, setStage, showToast, newRun, alive, bloom, W, H } from './core.js';
import { buildMap, KIDS } from './mapscene.js';
import { buildStation, L } from './station.js';
import { train, doors, arrive, depart, doorX, CAR, stripMapTex } from './train.js';
import { person, animate, walkPath, turnTo, gesture, WALKING } from './people.js';
import { box, mat, glow, canvasTex, font, rng, instanced, drawBullet } from './kit.js';
import { active } from './core.js';
import { st, ROUTES } from './papermap.js';
import { STOPS, MISSION, D, EMMA, LEVELS, SLACK, SDEF, TRAINS, RIDES, PLANS, HALLS, EMMA_B } from './mission.js';
import { entranceFor, stairsFor, trainFor, hallFor, exitFor, mapFor, HOLD, BETWEEN, LOST_M } from './plan.js';
import { buildHall } from './hall.js';
import { STATIONS, LINES, MEET, linesAt, complexOf, walkMin, rideMin, xferMin } from './net.js';
import { graph, toEmma, runOf, exitWalk, WAIT } from './route.js';
import { drawTrip, RULES, rng as rngT } from './trip.js';
import { platformDef, aTrain, mapD, emmaFar, entranceD, entranceBackD, stairsD, wrongPlatformD, trainD, getOffD as getOffT, betweenD, hallDef, hallD, exitD, lostD } from './decide.js';
import * as SAY from './pa-say.js';
import { opt, onOption, setOption, drawOptions } from './options.js';
import { PA_AUDIO } from './pa-audio.js';
import { PA_PIECES } from './pa-pieces.js';
import { paPlan } from './pa-join.js';
import { nextSpeaker } from './director.js';
import { talk, say, decide, hintNow, resetTalk, startMic, stopMic, hearPlayer, micOn, micLevel, directorConfig } from './talk.js';
import { askReport, askScore } from '../ai-client.js';
import { scoreBase, scoreAll } from './score.js';
import { tip, tipDone, tipsRun } from './tips.js';

const AUTO = Q.has('auto') || (RECORD && !Q.has('manual'));
// resolve when a condition becomes true (checked every frame)
const until = fn => new Promise(res => { const off = onTick(() => { if (fn()) { off(); res(); } }); });
renderer.localClippingEnabled = true;
const $ = id => document.getElementById(id);

// =================== scenes ===================
const mapScene = buildMap();

function stationScene(opts) {
  const sc = new THREE.Scene();
  // a clear afternoon: blue overhead, warm haze at the horizon, low sun from the left
  sc.background = canvasTex(4, 512, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#6aaee6'); g.addColorStop(0.42, '#b2d8f0'); g.addColorStop(0.62, '#f6e3c4'); g.addColorStop(1, '#e9c9a2'); x.fillStyle = g; x.fillRect(0, 0, w, h); });
  sc.add(new THREE.HemisphereLight(0xcfe4ff, 0x8a6f58, 0.75));
  const sun = new THREE.DirectionalLight(0xffe2b8, 2.5); sun.position.set(-20, 30, 24); sun.target.position.set(0, 2, -4);
  sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); Object.assign(sun.shadow.camera, { left: -34, right: 34, top: 26, bottom: -18, near: 5, far: 90 });
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03; sun.shadow.radius = 3; sc.add(sun, sun.target);
  const st = buildStation(opts); sc.add(st);
  return [sc, st];
}
// The station where the trip ends: its platform with exit signs, its street, and Emma waiting on a corner. Built for
// the last station of each trip (Herald Sq until the first trip). lost = the corner a wrong exit comes up at.
let heraldSc, HS, HU, closedTag, barrier, lostSet, heraldReady = false;
function buildArrival(def, lost) {
  [heraldSc, HS] = stationScene(def || { band: 0x2d6b4f, name: '34 St–Herald Sq', mosaic: 'HERALD SQUARE', expressNext: '14 St–Union Sq', localStops: '28 St · 23 St · 14 St', seed: 44,
  other: { label: '6 Av', routes: ['B', 'D', 'F', 'M'], note: 'B D F M trains, the other line' }, streets: ['W 34 St', 'Broadway'],
  exits: [{ x: -12.2, text: '34 St & Broadway', sub: 'North end of the platform', arrow: 'up' }, { x: -21.5, text: '32 St & 6 Av', sub: 'South end of the platform', arrow: 'left' }, { x: -5.4, text: '35 St & Broadway', sub: 'North end · Macy’s', arrow: 'up' }] });
HU = HS.userData;
heraldSc.userData.U = HU; heraldSc.userData.ST = HS;
// a notice that closes one exit for the day
closedTag = (() => { const t = canvasTex(512, 128, (x, w, h) => { x.fillStyle = '#d8231f'; x.fillRect(0, 0, w, h); x.strokeStyle = '#fff'; x.lineWidth = 8; x.strokeRect(8, 8, w - 16, h - 16); font(x, 64); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('CLOSED TODAY', w / 2, h / 2 + 3); });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.375), new THREE.MeshBasicMaterial({ map: t, toneMapped: false, color: 0xeeeeee })); m.position.set(0.95, -0.12, 0.08); m.rotation.z = -0.08; m.visible = false; return m; })();
// a barrier at the foot of the closed exit stairs
barrier = new THREE.Group(); barrier.visible = false; heraldSc.add(barrier);
{ const bm = mat(0xf2f2f2, { roughness: 0.6 }), rm = mat(0xd8231f, { roughness: 0.6 });
  barrier.position.set(-10.2, 0, 0.0); for (const dz of [-0.75, 0.75]) barrier.add(box(0.06, 1.0, 0.06, bm, 0, 0.5, dz)); for (let i = 0; i < 5; i++) barrier.add(box(0.05, 0.16, 0.3, i % 2 ? bm : rm, 0, 0.85, -0.6 + i * 0.3)); }
// The wrong exit comes up on another corner, so it must look like one: its own street signs (W 32 St, 6 Av, and the
// "Korea Way" co-name the real block carries) and the shop signs of Koreatown along the block. Shown only there.
lostSet = new THREE.Group(); lostSet.visible = false; heraldSc.add(lostSet);
makeLost(lost);
}
// the corner a wrong exit comes up at: its street signs (and Koreatown's shops on W 32 St & 6 Av)
function makeLost(lost) {
  lostSet.clear(); HU.hot = HU.hot.filter(h => h.key !== 'pole32'); explore.hotspots = explore.hotspots.filter(h => h.key !== 'pole32');
{
  const SY0 = L.street, sw0 = -5.6;
  const streetSign = (t, bg = '#0f6b3a') => { const tx = canvasTex(512, 96, (x, w, h) => { x.fillStyle = bg; x.fillRect(0, 0, w, h); x.strokeStyle = '#fff'; x.lineWidth = 4; x.strokeRect(6, 6, w - 12, h - 12); font(x, 56); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(t, w / 2, h / 2 + 2); }); return new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.28, 0.03), [0, 0, 0, 0, 1, 1].map(k => (k ? new THREE.MeshBasicMaterial({ map: tx, toneMapped: false, color: 0xdddddd }) : mat(0x0f6b3a)))); };
  const pole = new THREE.Group(); pole.position.set(19.6, SY0, sw0 + 0.5); lostSet.add(pole);   // right of the station pylon in the street shot, clear of Emma's phone
  pole.add(box(0.1, 3.6, 0.1, mat(0x5a5f66, { metalness: 0.4, roughness: 0.5 }), 0, 1.8, 0));
  (lost ? lost.split(' & ').map(t => [t]) : [['W 32 St'], ['6 Av'], ['Korea Way', '#6b4a2a']]).forEach(([t, bg], i) => { const m = streetSign(t, bg); m.position.set(i === 1 ? 0.07 : 0, 2.98 + i * 0.32, i === 1 ? 0 : 0.07); m.rotation.y = i === 1 ? Math.PI / 2 : 0; pole.add(m); });
  const hp = { key: 'pole32', mesh: pole, label: '<b>Street signs</b> · ' + (lost || 'W 32 St & 6 Av'), shot: { pos: [19.6 + 1.8, SY0 + 3.0, sw0 + 4.2], look: [19.6, SY0 + 3.5, sw0 + 0.5] } };
  HU.hot.push(hp); if (typeof heraldReady !== 'undefined' && heraldReady) explore.hotspots.push({ ...hp, scene: heraldSc });
  // vertical shop signs on the far side of the street
  const KF = "'Apple SD Gothic Neo','Noto Sans KR','Malgun Gothic','Nanum Gothic',sans-serif";
  if (!lost || /32 St & 6 Av/.test(lost)) [['BBQ', '#d8382f'], ['카페', '#2f7d5b'], ['노래방', '#7a3fb0'], ['K-TOWN', '#1f5fae'], ['분식', '#e0912a'], ['HOTEL', '#30343f']].forEach(([t, c], i) => {
    const tx = canvasTex(96, 384, (x, w, h) => { x.fillStyle = c; x.fillRect(0, 0, w, h); x.strokeStyle = 'rgba(255,255,255,.85)'; x.lineWidth = 5; x.strokeRect(5, 5, w - 10, h - 10); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; const ch = [...t]; const fs = Math.min(60, 330 / ch.length); x.font = `bold ${fs}px ${KF}`; ch.forEach((k, j) => x.fillText(k, w / 2, h / 2 + (j - (ch.length - 1) / 2) * fs * 1.05)); });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 3.2), new THREE.MeshBasicMaterial({ map: tx, toneMapped: false, color: 0xe6e6e6 }));
    m.position.set(4 + i * 4.2, SY0 + 2.9 + (i % 2) * 0.9, sw0 - 12.1 + 0.6); lostSet.add(m);
  });
}
}
buildArrival();
const clip = [new THREE.Plane(new THREE.Vector3(1, 0, 0), -L.x0 + 0.25), new THREE.Plane(new THREE.Vector3(-1, 0, 0), L.x1 + 0.25)];
const clipTrain = t => t.traverse(o => { if (o.material) [].concat(o.material).forEach(m => (m.clippingPlanes = clip)); });

// =================== stations: built when a level needs them ===================
// Each start or change station is the same cutaway structure with its own names, lines, colours and trains.
const runList = names => ({ list: names.map(n => ({ name: n })), next: 1 });
const COATS = [0x6a8caf, 0x9c6b5a, 0x5b7a5e, 0xb48a4a, 0x7d6aa3, 0xc06b8a];
// keep the light count low: some trains keep one cabin light and no headlight
const lean = (t, keepHead) => { if (!keepHead) t.remove(t.userData.head, t.userData.head.target); t.userData.cars.forEach((c, i) => { if (i !== 2) c.traverse(o => { if (o.isPointLight) o.parent.remove(o); }); }); };
function seatRiders(t, r) {   // passengers already on the train, seen through the windows: on a bench, never in a doorway
  t.userData.cars.forEach(c => { for (let k = 0; k < 4; k++) {
    const p = person({ jacket: COATS[Math.floor(r() * 6)], hair: 0x2a221e, bag: false });
    const s = r() < 0.5 ? -1 : 1, bay = [[-4.85, -3.05], [-0.95, 0.95], [3.05, 4.85]][Math.floor(r() * 3)]; p.position.set(bay[0] + r() * (bay[1] - bay[0]), 0.15, s * (CAR.W / 2 - 0.42)); p.rotation.y = s > 0 ? Math.PI : 0;
    const P = p.userData.parts; P.legL.rotation.x = P.legR.rotation.x = -1.45; p.userData.seated = true; c.add(p);
  } });
}
const BUN = {};
// at the second quality step, shadow maps drop to half size in every scene (and in scenes built later)
let shadowCap = 4096;
quality.onChange = l => { if (l !== 2) return; shadowCap = 2048; for (const sc of [...Object.values(BUN).map(B => B.sc), heraldSc, ride, mapScene]) capShadows(sc); };
function capShadows(sc) { sc?.traverse(o => { if (o.isLight && o.castShadow && o.shadow.mapSize.x > shadowCap) { o.shadow.mapSize.set(shadowCap, shadowCap); o.shadow.map?.dispose(); o.shadow.map = null; } }); }
function bundle(key) {
  if (typeof key === 'object') { if (BUN[key.key]) return BUN[key.key]; } else if (BUN[key]) return BUN[key];
  const def = SDEF[key] || key, T = def.T || TRAINS[def.kind] || TRAINS.nqrw; key = def.key || key;
  const [sc, stg] = stationScene(def); const U = stg.userData;
  const trains = {};
  if (!def.noTrains) {
    const listOf = c => { const r = Object.values(RIDES).find(q => q.from === def.name && q.route === c.route); return r ? runList(r.list) : undefined; };
    const mk = (c, up, z) => { const t = train({ route: c.route, dest: c.dest, sub: c.sub, cars: 5, stops: up ? undefined : listOf(c) }); if (up) t.rotation.y = Math.PI; t.position.set(up ? 120 : -120, 0, z); clipTrain(t); sc.add(t); return t; };
    Object.assign(trains, { ex: mk(T.ex, false, L.trk.dtExpress), upEx: mk(T.upEx, true, L.trk.utExpress), lc: mk(T.lc, false, L.trk.dtLocal), upLc: mk(T.upLc, true, L.trk.utLocal) });
    lean(trains.ex, true); lean(trains.upEx); lean(trains.lc); lean(trains.upLc);   // one cabin light per train: every light costs every lit pixel const r = rng(5); for (const t of Object.values(trains)) seatRiders(t, r);
  }
  sc.userData.U = U; sc.userData.ST = stg; sc.userData.people = U.extras; capShadows(sc);
  explore.hotspots.push(...U.hot.map(h => ({ ...h, scene: sc })));
  return (BUN[key] = { key, def, T, sc, ST: stg, U, trains });
}
// a stop seen only on the way (a wrong early get-off): the same station, dressed with that stop's name and colour
function stopBundle(S) {
  const k = { s51: 's51', s42: 'times', s42_1: 'times', s42_7: 'times', s42_s: 'times' }[S.key]; if (k) return bundle(k);
  return bundle({ key: 'stop_' + S.key, name: S.name, mosaic: S.plate.replace(/^\S+ · | · \S+$/g, ''), band: new THREE.Color(S.band).getHex(), noTrains: true, kind: 'nqrw' });
}
// free what the last level built and this one does not use
function keepOnly(keys) {
  for (const k of Object.keys(BUN)) {
    if (keys.includes(k)) continue;
    const B = BUN[k]; delete BUN[k]; explore.hotspots = explore.hotspots.filter(h => h.scene !== B.sc);
    B.sc.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) [].concat(o.material).forEach(m => { if (m.map) m.map.dispose(); m.dispose(); }); });
  }
}
let hrTrain = train({ route: 'R', dest: 'Bay Ridge–95 St', sub: 'Local', cars: 5, stops: { list: runList(RIDES.s57R.list).list, next: 4 } });
hrTrain.position.set(-13.6 + 2.0, 0, L.trk.dtLocal); hrTrain.visible = false; heraldSc.add(hrTrain);
hrTrain.remove(hrTrain.userData.head, hrTrain.userData.head.target); hrTrain.userData.cars.forEach((c, i) => { if (i !== 2) c.traverse(o => { if (o.isPointLight) o.parent.remove(o); }); });
// at Herald Sq: the same Q stopped with its doors open, the players, and Emma waiting on the corner
let hTrain = train({ route: 'Q', dest: 'Coney Island', sub: 'Express', cars: 5, stops: { list: runList(RIDES.s57Q.list).list, next: 3 } });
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
// The first look at the mezzanine and the gates used to stall a frame or more: shaders compiled and textures went up to
// the GPU right then (measured: 10+ programs and ~28 textures in the dip). Do that work early, off screen, while the
// players are on the map: turn the rooms on, compile, upload every texture, draw the mezzanine and gate views once
// through the full post chain, then put everything back and draw the map again in the same task (nothing flashes).
function prewarm(B) {
  const prev = active.scene, p = camera.position.clone(), q = camera.quaternion.clone(), f = camera.fov;
  try {
    underground(B.sc, B.ST, true); show(B.sc); renderer.compile(B.sc, camera);
    B.sc.traverse(o => { for (const m of o.material ? [].concat(o.material) : []) for (const k in m) { const t = m[k]; if (t && t.isTexture) renderer.initTexture(t); } });
    for (const s of [SHOT.mezz, SHOT.gatePOV]) { camera.position.set(...s.pos); camera.lookAt(...s.look); camera.fov = s.fov ?? f; camera.updateProjectionMatrix(); render(); }
  } catch (e) { console.warn('prewarm', e && e.message); }
  underground(B.sc, B.ST, false); show(prev); camera.position.copy(p); camera.quaternion.copy(q); camera.fov = f; camera.updateProjectionMatrix(); render();
}
function underground(scene, st, on) {
  const u = st.userData;
  if (!u.skirt) {   // with the rooms hidden the street stands on a plain solid block, like a model base
    const m = new THREE.MeshStandardMaterial({ color: 0x3a4062, roughness: 0.95 }), y0 = -2, y1 = L.mezzCeil, h = y1 - y0, xa = L.x0 - 1.98, xb = L.x1 + 1.98;   // stops under the street slab: no two faces share a plane
    u.skirt = new THREE.Group(); st.add(u.skirt);
    for (const [w, d, x, z] of [[xb - xa, 0.3, 0, L.front - 0.17], [0.3, L.front - L.back + 2.3, xa + 0.15, (L.front + L.back - 2.3) / 2], [0.3, L.front - L.back + 2.3, xb - 0.15, (L.front + L.back - 2.3) / 2]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, (y0 + y1) / 2, z); u.skirt.add(b); }
  }

  if (!u.cutWall) {   // the mezzanine's cut face, seen only from inside (one-sided): no sky behind the stairs from the turnstiles
    u.cutWall = new THREE.Mesh(new THREE.PlaneGeometry(L.mx1 - L.mx0, L.mezzCeil - L.mezz), new THREE.MeshStandardMaterial({ color: 0xcbc5b8, roughness: 0.95 }));
    u.cutWall.rotation.y = Math.PI; u.cutWall.position.set((L.mx0 + L.mx1) / 2, (L.mezz + L.mezzCeil) / 2, L.front - 0.02); st.add(u.cutWall);
  }
  if (!u.under) { scene.updateMatrixWorld(true); const b = new THREE.Box3(); u.under = st.children.filter(o => !o.isLight && o !== u.skirt && (b.setFromObject(o), b.isEmpty() ? o.position.y < 8.5 : b.max.y < L.mezzCeil + 0.05)); }
  if (u.underOn === on) return; u.underOn = on;
  u.under.forEach(o => (o.visible = on)); u.skirt.visible = !on;
  scene.children.forEach(o => { if (o.userData.isTrain) { if (!on) { o.userData.wasVis = o.visible; o.visible = false; } else if (o.userData.wasVis !== undefined) o.visible = o.userData.wasVis; } });
}
heraldSc.userData.people = [hA, hB, emma, ...HU.extras];
// only the people in the scene on screen move: the rest are not drawn anyway
onTick(dt => { const sc = active.scene, ppl = sc.userData.people; if (ppl) ppl.forEach(p => animate(p, dt)); if (kA.parent === sc) { animate(kA, dt); animate(kB, dt); } if (sc === ride) rideKids.forEach(p => animate(p, dt)); });

// ambient life: globes breathe, the countdown clock counts, a cab drives by now and then
const GLOBE = new THREE.Color(0x4dff8f);
onTick((dt, t) => {
  const U = active.scene.userData.U;
  if (U && U.globes) U.globes.forEach(g => g.material.color.copy(GLOBE).multiplyScalar(1.25 + Math.sin(t * 2) * 0.1));
  if (U && U.cab) { const c = U.cab; c.position.x += dt * 6.5; if (c.position.x > L.x1 + 6) c.position.x = L.x0 - 6; }
  if (active.scene === mapScene) mapScene.userData.ring.material.opacity = 0.6 + Math.sin(t * 3.3) * 0.3;
});

// =================== the ride: one car in a tunnel ===================
const ride = new THREE.Scene(); ride.userData.near = 0.1; ride.background = new THREE.Color(0x07080b);
ride.add(new THREE.HemisphereLight(0xfff4e6, 0x30302c, 1.2));
const rideKey = new THREE.DirectionalLight(0xfff1d6, 0.6); rideKey.position.set(2, 6, 4); ride.add(rideKey);
// one car per ride, built the first time that ride is taken
const rides = {};
function rideFor(R) {
  const k = R.route + '|' + R.from + '|' + R.dest;
  if (!rides[k]) { const t = train({ route: R.route, dest: R.dest, sub: R.sub, cars: 1, stops: runList(R.list) }); t.userData.head.intensity = 0; t.visible = false; ride.add(t); rides[k] = { train: t, car: t.userData.cars[0] }; }
  for (const o of Object.values(rides)) o.train.visible = false;
  rides[k].train.visible = true; return rides[k];
}
let rideCar = rideFor(RIDES.s57Q).car;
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
const wallTex = S => canvasTex(1024, 256, (x, w, h) => {
  x.fillStyle = S.wall; x.fillRect(0, 0, w, h); x.strokeStyle = S.brick ? 'rgba(60,20,12,.45)' : 'rgba(110,100,85,.3)'; x.lineWidth = 2;
  for (let j = 0; j < h; j += 16) { x.beginPath(); x.moveTo(0, j); x.lineTo(w, j); x.stroke(); for (let i = (S.brick && (j / 16) % 2 ? 16 : 0); i < w; i += 32) { x.beginPath(); x.moveTo(i, j); x.lineTo(i, j + 16); x.stroke(); } }
  x.fillStyle = S.band; x.fillRect(0, 70, w, 90); x.fillStyle = S.brick ? '#e9c9a8' : '#c49a3c'; x.fillRect(0, 66, w, 6); x.fillRect(0, 158, w, 6);
  font(x, 54, 'bold', 'Georgia, serif'); x.fillStyle = S.ink; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(S.plate, w / 2, 116);
}, { repeat: [6, 1] });
const wallTexs = {}; const wallOf = S => (wallTexs[S.key] ||= wallTex(S));
const hsTile = wallOf(STOPS.R[2]);
herald.add(box(100, 4.4, 0.1, mat(0xffffff, { map: hsTile, roughness: 0.4 }), 0, 1.6, -4.2, { cast: false }), box(100, 0.2, 2.6, mat(0xb4b0a8), 0, -0.1, -2.95, { cast: false }), box(100, 0.06, 0.5, mat(0xf0bf16), 0, 0.01, -1.95, { cast: false }));
for (let x = -48; x < 50; x += 5) herald.add(box(0.26, 4.4, 0.3, mat(0x2c3a33), x, 1.9, -3.3));
// people waiting on the platform outside the window: a few at a quiet stop, a crowd at Times Sq
const waiters = []; { const wr = rng(9); for (let i = 0; i < 16; i++) { const p = person({ jacket: [0x6a8caf, 0x9c6b5a, 0x5b7a5e, 0xb48a4a, 0x7d6aa3, 0xc06b8a][Math.floor(wr() * 6)], hair: 0x2a221e, bag: wr() < 0.4 }); p.position.set(-14 + i * 1.9 + wr(), 0, -2.6 - wr() * 0.9); p.rotation.y = 0; herald.add(p); waiters.push(p); } }
function windowStation(S) { herald.children[0].material.map = wallOf(S); herald.children[0].material.needsUpdate = true; waiters.forEach((p, i) => (p.visible = S.crowd ? true : i % (S.brick ? 5 : 3) === 0)); }
const hsLight = new THREE.PointLight(0xfff0d6, 0, 30, 1.2); hsLight.position.set(0, 3, -3.5); ride.add(hsLight);
const rideKids = [person(KIDS.A), person(KIDS.B)];
// the players' own characters: their walks fast-forward the whole scene (camera too), so nobody waits on a stroll
for (const k of [hA, hB, kA, kB, ...rideKids]) k.userData.kid = true;
onTick(() => { clock.scale = WALKING.n > 0 && !G.decision ? 1.8 : 1; });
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
  // the car rocks, sways and knocks over the rail joints, and the camera rides with it: more at speed, still when stopped
  const f = Math.min(1, v / 8), sw = rideState.sway;
  rideState.dist = (rideState.dist || 0) + v * dt; const ph = (rideState.dist % 9) / 9, knock = Math.exp(-ph * 40) + 0.6 * Math.exp(-Math.max(0, ph - 0.12) * 40) * (ph > 0.12 ? 1 : 0);
  rideCar.rotation.x = (Math.sin(t * 1.7) * 0.008 + Math.sin(t * 4.3) * 0.002) * sw * f;
  rideCar.rotation.z = Math.sin(t * 0.9) * 0.0025 * f;
  rideCar.position.y = (Math.sin(t * 9) * 0.004 + knock * 0.012) * f;
  rideCar.position.z = Math.sin(t * 1.1) * 0.012 * sw * f;
  if (active.scene === ride && !explore.on && !opt.calm) { cam.shake = 0.006 * f + knock * 0.006 * f; cam.roll = Math.sin(t * 1.7) * 0.006 * sw * f; } else if (cam.shake || cam.roll) { cam.shake = 0; cam.roll = 0; }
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
  $('objt').textContent = d.guide || d.title; vis('obj', true);
}
// the game clock: every leg of the trip and every wrong turn costs minutes
// the level and the Time pressure option set the start: a good trip's minutes plus some spare before 3:00
const curLevel = () => RULES[levelN() - 1];
const startMin = () => MISSION.dueMin - LEVELS[levelN() - 1].budget - (SLACK[opt.time] ?? SLACK.normal);
function addMin(n, penalty = false) {
  const a = G.min; G.min += n;
  if (penalty) { tip('clock', 'A wrong turn costs minutes. Late still counts, with fewer points.', 'time', 'left'); $('time').classList.add('bump'); wait(1.6).then(() => $('time').classList.remove('bump')); }
  if (!G.lateSent && G.min >= MISSION.dueMin - 6 && G.playing && G.step < 6) { G.lateSent = true; wait(1.2).then(() => emmaSays(EMMA.late5)); }
  return tween(Math.min(1.4, 0.25 + n * 0.1), k => { $('time').textContent = fmt(a + n * k); $('phonet').textContent = fmt(a + n * k).replace(/ [AP]M/, ''); }, k => k);
}
// Emma texts: the mission, and her reactions when the plan goes wrong
let phoneHide = 0, phonePin = false, phoneOpen = false;
function showPhone(on) { phoneOpen = on; vis('phone', on); $('emmab').classList.toggle('on', on); }
function togglePhone() { if (!G.playing || !$('msgs').children.length) return; tipDone('emma'); if (phoneOpen) { phoneHide = 1e9; showPhone(false); } else { showPhone(true); phoneHide = phonePin ? 1e9 : clock.t + 20; } }
async function emmaSays(...lines) {
  showPhone(true); phoneHide = 1e9;
  for (const t of lines) {   // "Emma is typing…" first, then the message, like a real phone
    const ty = document.createElement('p'); ty.className = 'typing'; ty.innerHTML = '<i></i><i></i><i></i>'; $('msgs').appendChild(ty); await wait(0.7); ty.remove();
    const p = document.createElement('p'); p.textContent = t; $('msgs').appendChild(p); while ($('msgs').children.length > 5) $('msgs').firstChild.remove(); buzz(); await wait(1.2); }
  phoneHide = phonePin ? 1e9 : clock.t + 14;
  tip('emma', 'Emma’s texts. Press E to read them again.', 'phone', 'left');
}
onTick(() => { if (clock.t > phoneHide) { phoneHide = 1e9; showPhone(false); } });

// captions and what the director understood
talk.ui.caption = (who, text, final) => {
  $('pla').classList.toggle('on', who === 'A'); $('plb').classList.toggle('on', who === 'B');
  const words = opt.myWords || talk.mode === 'keys' ? esc(text) : '<i class="talking">talking…</i>';   // option off: who is talking, not the words
  $('cap').innerHTML = (who ? `<small class="${who.toLowerCase()}">${esc(nm(who))}</small>` : '') + `<span class="${final ? '' : 'live'}">${words}</span>`;
  const k = who === 'A' ? kidA() : who === 'B' ? kidB() : null; if (k && final) gesture(k, 'talk', 1.4);
  if (final && who) guideHeard(who, text);
};
talk.ui.status = s => {
  GD.prop = s || null;
  if (!s) {
    const d = G.decision;
    const bt = d && d.btn ? d.btn.map(x => `<button type="button" data-o="${x.o}"${x.o === 'back' ? ' class="back"' : ''}>${esc(x.label)}</button>`).join('') : '';
    $('stat').innerHTML = d ? (d.go || d.stations ? `<span>${d.stations ? 'Click a station on the map when you have decided.' : 'Magnifiers: things to read. Gold arrows: ways to go.'}</span>${bt ? '<span class="gap"></span>' + bt : ''}` : bt) : '';
    if (d && d.btn) $('stat').querySelectorAll('button').forEach(b => (b.onclick = () => propose(d, b.dataset.o)));
    return;
  }
  $('stat').innerHTML = `<span class="tick y">✓</span>` + (s.manual ? `<b>${esc(s.label[0].toUpperCase() + s.label.slice(1))}</b>` : `<b>${esc(nm(s.who) || 'Someone')}</b> suggests <b>${esc(s.label)}</b>`) +
    (s.agreed ? ` <span class="tick y">✓</span>Go!` : `<span>· go together?</span><span class="gap"></span><button type="button" class="go" id="goB">Go</button><button type="button" id="notB">Not yet</button>`);
  if (!s.agreed) { $('goB').onclick = () => { tipDone('agree'); talk.pick && talk.pick(s.choice, s.who); }; $('notB').onclick = () => { tipDone('agree'); talk.ui.status(null); }; tip('agree', 'Do you both agree? Press Go. Not sure yet? Press Not yet and keep talking.', 'goB', 'above', { still: () => !!$('goB'), now: true }); }
};
talk.ui.hint = () => {};
talk.ui.mic = (s, d) => {   // the socket may drop mid-game: it reconnects by itself; only if that fails does typing take over
  $('mic').classList.toggle('off', s !== 'live');
  $('micT').textContent = s === 'reconnecting' ? 'Reconnecting…' : s === 'error' ? 'Mic off · click to retry' : 'Listening';
  if (s === 'live') delete document.body.dataset.miclost;
  if (s === 'error' && talk.mode === 'mic') { document.body.dataset.input = 'keys'; document.body.dataset.miclost = '1'; showToast('The microphone stopped. Type what you say, or click <b>Mic off</b> to try again.', 8); }
};
$('mic').onclick = async () => {
  if (document.body.dataset.miclost !== '1') return;
  $('micT').textContent = 'Starting…';
  try { await startMic(CODE(), $('micSel').value); document.body.dataset.input = 'mic'; delete document.body.dataset.miclost; }
  catch { $('micT').textContent = 'Mic off · click to retry'; }
};
onTick(() => { if (micOn()) $('lvl').style.width = Math.round(micLevel() * 100) + '%'; });
function idleCaption() { $('cap').innerHTML = `<span class="idle">Look around and talk it over in English.</span>`; $('pla').classList.remove('on'); $('plb').classList.remove('on'); }

// panels are drawn for a 1600×900 window and shrink with smaller ones (a tablet, a side panel)
const uiScale = () => document.documentElement.style.setProperty('--s', (clamp(Math.min(W() / 1600, H() / 900), 0.62, 1) * (opt.text || 1)).toFixed(3)); uiScale(); addEventListener('resize', uiScale);

// =================== reading the place, and going ===================
// Nothing on screen names the options. Every sign, clock and gate in the scene can be pointed at: a gold frame shows
// what the pointer is on, a click opens two actions at the object. "Look closer" flies the camera to it, so the pair
// reads the real thing. "Go here" proposes that way, and the dock asks both players to confirm.
const hintAfter = () => ({ off: 1e9, stuck: 45, often: 20 }[opt.hints] ?? 45);
const GD = { d: null, pins: [], hover: null, menu: null, close: null, stuckAt: 1e9 };
const bullets = s => s.split(' ').map(r => { const c = ROUTES[r]; return `<i class="bl"${c ? ` style="background:${c.c};color:${c.k || '#fff'}"` : ''}>${r}</i>`; }).join('');   // each line's own colour
const propose = (d, id) => { const o = d.options.find(x => x.id === id); if (!o) return; const who = nextSpeaker(talk.turns.filter(t => t.scene === d.id)); talk.ui.status({ who, label: o.label, choice: o.id, agreed: false, other: who === 'A' ? 'B' : 'A', manual: true }); };
function guideOpen(d) {
  GD.d = d; GD.pins = []; GD.hover = GD.menu = null; GD.stuckAt = clock.t + hintAfter();
  const U = active.scene.userData.U || null;
  const lv = level(cam.pos.y);                         // only what is on this level: the street, the mezzanine or the platform
  if (U) for (const h of U.hot) {
    const m = h.pin || h.mesh; if (!m || level(h.shot.pos[1]) !== lv) continue;
    const opt = Object.keys(d.go || {}).find(o => d.go[o].includes(h.key)) || null;
    GD.pins.push({ h, m, opt, box: new THREE.Box3().setFromObject(m), r: null });
  }
  // a marker for each: a magnifier over a clue to read, a gold arrow over a way to go
  $('pins').innerHTML = GD.pins.map(p => `<i class="pin ${p.opt ? 'go' : 'look'}">${p.opt ? PIN_GO : PIN_LOOK}</i>`).join('');
  GD.pins.forEach((p, i) => (p.el = $('pins').children[i]));
  flashPins(0.6);
  // first game: point at the leftmost marker on screen, so the tip never singles out the right way
  const pinAt = kind => () => { if (GD.d !== d || mapOpen || GD.close) return null; const els = GD.pins.filter(p => p.el && p.el.classList.contains(kind) && p.el.style.display !== 'none').map(p => p.el.getBoundingClientRect()).filter(r => r.width); if (!els.length) return null; const r = els.sort((a, b) => a.left - b.left)[0]; return [r.left, r.top, r.right, r.bottom]; };
  if (GD.pins.length) tip('pins', 'Magnifier: something to read. Click it to look closer. Gold arrow: a way to go. Click it to suggest it.', pinAt('pin'), 'below', { still: () => GD.d === d, sec: 9 });
}
const PIN_LOOK = '<svg viewBox="0 0 16 16"><circle cx="6.5" cy="6.5" r="4.3" fill="none" stroke="#fff" stroke-width="2.2"/><path d="M9.8 9.8 14 14" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/></svg>';
const PIN_GO = '<svg viewBox="0 0 16 16"><path d="M8 13 2.5 6.5h3.5V2.5h4v4h3.5z" fill="#2b2100"/></svg>';
// every clue lights up for a moment: when a decision starts, after a close look, and on Hint. It shows where to look, not what is right
function flashPins(delay = 0) { const el = $('pins'); wait(delay).then(() => { el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); wait(1).then(() => el.classList.remove('flash')); }); }
function menuClose() { GD.menu = null; vis('tip', false); }
// Inside the cutaway the camera must not fly through a floor: a close-up on another level goes out past the cut face
// and back in. Levels: platform, mezzanine, street.
const level = y => (y > L.street - 0.3 ? 2 : y > L.mezz - 0.1 ? 1 : 0);
function camSafe(s, sec) {
  const a = cam.pos, b = new THREE.Vector3(...s.pos), inside = v => v.z < L.front;
  if ((inside(a) || inside(b)) && level(a.y) !== level(b.y)) return camVia(s, [[(a.x + b.x) / 2, (a.y + b.y) / 2, L.front + 3.5]], sec + 0.5);
  return camTo(s, sec);
}
async function lookCloser(p) {
  const d = GD.d, back = { ...cam.shot, pos: cam.pos.toArray(), look: cam.look.toArray(), fov: cam.fov }; menuClose(); if (!d) return;
  GD.close = { back }; vis('closer', true); tipDone('pins');
  await camSafe({ ...p.h.shot, fov: p.h.shot.fov ?? 30 }, 0.8);
}
async function lookBack() { const c = GD.close; if (!c) return; GD.close = null; vis('closer', false); if (GD.d) { await camSafe(c.back, 0.7); flashPins(); } }
function guideClose() { GD.d = null; GD.close = null; GD.pins = []; GD.hover = null; menuClose(); vis('halo', false); setOutline(null); vis('closer', false); $('pins').innerHTML = ''; }
function guideHeard() { GD.stuckAt = clock.t + hintAfter(); }
// where each object is on screen
const _pv = new THREE.Vector3();
const shown = o => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
onTick(() => {
  if (!GD.pins.length) return;
  camera.updateMatrixWorld();
  for (const p of GD.pins) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, ok = shown(p.m) && !mapOpen; const b = p.box;
    if (ok) for (let c = 0; c < 8; c++) {
      _pv.set(c & 1 ? b.max.x : b.min.x, c & 2 ? b.max.y : b.min.y, c & 4 ? b.max.z : b.min.z).project(camera);
      if (_pv.z > 1) { ok = false; break; }
      const sx = (_pv.x + 1) / 2 * W(), sy = (1 - _pv.y) / 2 * H();
      x0 = Math.min(x0, sx); y0 = Math.min(y0, sy); x1 = Math.max(x1, sx); y1 = Math.max(y1, sy);
    }
    if (ok && (x1 < 20 || x0 > W() - 20 || y1 < 60 || y0 > H() - 60)) ok = false;
    p.r = ok ? [x0, y0, x1, y1] : null;
  }
});
const ptr = { x: -1, y: -1, on: false, down: null };
const under = () => { const hits = GD.pins.filter(p => p.r && ptr.x > p.r[0] - 10 && ptr.x < p.r[2] + 10 && ptr.y > p.r[1] - 10 && ptr.y < p.r[3] + 10); return hits.sort((a, b) => (a.r[2] - a.r[0]) * (a.r[3] - a.r[1]) - (b.r[2] - b.r[0]) * (b.r[3] - b.r[1]))[0] || null; };
addEventListener('pointermove', e => { ptr.x = e.clientX; ptr.y = e.clientY; ptr.on = e.target.tagName === 'CANVAS'; });
addEventListener('pointerdown', e => { ptr.x = e.clientX; ptr.y = e.clientY; ptr.on = e.target.tagName === 'CANVAS'; ptr.down = ptr.on ? [e.clientX, e.clientY] : null; });
addEventListener('pointerup', e => {
  const dn = ptr.down; ptr.down = null;
  if (!dn || Math.hypot(e.clientX - dn[0], e.clientY - dn[1]) > 6 || !GD.d || mapOpen) return;
  if (explore.on && !(under() || {}).opt) { menuClose(); return; }   // looking around: a drag turns, a click on a clue flies to it (core.js), a click on a way to go comes here
  if (GD.close) { lookBack(); return; }
  if (GD.d.stations) { mapClick(e.clientX, e.clientY); return; }
  const p = under(); if (!p || p === GD.menu) { menuClose(); return; }
  GD.stuckAt = clock.t + hintAfter();
  if (!p.opt) { menuClose(); lookCloser(p); return; }   // a clue to read: straight to it, no menu
  GD.menu = p;
  $('tip').innerHTML = `<button type="button" class="go" id="tipGo">${goWord(p.h.key)}</button><button type="button" id="tipLook">Look closer</button>`;
  $('tipLook').onclick = () => (explore.on ? (menuClose(), focusHotspot(p.h)) : lookCloser(p));
  $('tipGo').onclick = () => { const d = GD.d; menuClose(); tipDone('pins'); if (d) propose(d, p.opt); };
  vis('tip', true);
});
document.addEventListener('pointerleave', () => (ptr.on = false));
explore.claim = () => !!(GD.d && !mapOpen && (under() || {}).opt);
// the action says what going there means, so a sign is not just a button
const goWord = k => /^(ent|pyl|e2)$/.test(k) ? 'Go down here' : k === 'gates' ? 'Go through' : /^(ex|lc|dn|up)$/.test(k) ? 'Wait for this train' : /^s(Up|Down)$/.test(k) ? 'Take these stairs' : /^exit/.test(k) ? 'Take this exit' : /^w_/.test(k) ? 'Go this way' : 'Go here';
addEventListener('keydown', e => { if (e.key === 'Escape' && GD.close) lookBack(); });
onTick(() => {
  const hov = GD.d && ptr.on && !mapOpen && !GD.close ? under() : null, fr = GD.menu || hov;
  if (GD.d && !explore.on) renderer.domElement.style.cursor = hov || GD.close || (GD.d.stations && mapNear(ptr.x, ptr.y)) ? 'pointer' : '';
  vis('halo', !!(fr && fr.r)); setOutline(fr && fr.r ? [fr.h.mesh] : null);   // the object itself glows; the halo is only its name tag
  const pinsOn = !!GD.d && !mapOpen && !GD.close;
  for (const p of GD.pins) {
    if (!p.el) continue; const show = pinsOn && p.r; p.el.style.display = show ? '' : 'none'; if (!show) continue;
    const [x0, y0, x1, y1] = p.r, x = clamp((x0 + x1) / 2, 24, W() - 24), y = clamp(y0 - 20, 74, H() - 24);
    p.el.style.left = x + 'px'; p.el.style.top = y + 'px';
    const dx = Math.max(x0 - ptr.x, 0, ptr.x - x1), dy = Math.max(y0 - ptr.y, 0, ptr.y - y1);
    p.el.classList.toggle('near', ptr.on && Math.hypot(dx, dy) < 120); p.el.classList.toggle('on', fr === p);
  }
  if (fr && fr.r) { const [x0, y0, x1, y1] = fr.r; $('halo').dataset.name = fr.h.name || fr.h.label.replace(/<[^>]+>/g, '').split('·')[0].trim(); Object.assign($('halo').style, { left: x0 - 8 + 'px', top: y0 - 8 + 'px', width: x1 - x0 + 16 + 'px', height: y1 - y0 + 16 + 'px' }); }
  if (GD.menu) { if (!GD.menu.r) { menuClose(); return; } const [x0, y0, x1, y1] = GD.menu.r, T = $('tip'), tw = T.offsetWidth, th = T.offsetHeight; T.style.left = clamp((x0 + x1) / 2 - tw / 2, 12, W() - tw - 12) + 'px'; const floor = ($('dock').dataset.vis === '1' ? $('dock').getBoundingClientRect().top : H()) - 10; T.style.top = clamp(y1 + 16 + th < floor ? y1 + 16 : y0 - 16 - th, 70, floor - th) + 'px'; }   // never behind the dock
  // one weak hint, only when the pair has been stuck for a while
  if (GD.d && clock.t > GD.stuckAt && talk.mode !== 'demo') { GD.stuckAt = 1e9; if (GD.d.stuck) showToast(`<b>Hint</b> · ${esc(GD.d.stuck)}`); }
});
// the paper map: click a station to propose riding there
const mapPts = () => Object.entries(MS.STATIONS).map(([k, s]) => { const [x, y] = screenOf(MS.px2w(s.x, s.y)); return { k, x, y }; });
// only stations that are answers: a dot without a label (a second platform of a labelled station) must not swallow the click
const mapNear = (x, y) => (active.scene === mapScene ? mapPts().filter(p => !(GD.d && GD.d.stations) || GD.d.stations[p.k]).map(p => ({ ...p, d: Math.hypot(p.x - x, p.y - y) })).filter(p => p.d < 34).sort((a, b) => a.d - b.d)[0] || null : null);
function mapClick(x, y) {
  const d = GD.d, p = mapNear(x, y); if (!p) return; GD.stuckAt = clock.t + hintAfter();
  const o = d.stations[p.k]; if (o) propose(d, o); else showToast('That station is not close to Emma. Look again.');
}
// the line strip inside the train: past stop, next stop, and the car creeping between them
const strip = { on: false, k: 0, to: 0, rate: 0 };
function stripShow(R) {
  $('striph').innerHTML = `${bullets(R.route)}<b>${R.route} ${R.sub}</b>to ${esc(R.dest)}<span>This train</span>`;
  $('stripl').innerHTML = R.list.map((s, i) => `<div class="st${i === 0 ? ' past' : ''}">${esc(s)}</div>`).join('') + `<i class="car" id="car">${R.route}</i>`;
  $('stripl').style.setProperty('--n', R.list.length); $('stripl').style.setProperty('--lc', (ROUTES[R.route] || ROUTES.Q).c); strip.n = R.list.length;
  Object.assign(strip, { on: true, k: 0.06, to: 0.8, rate: 0.07 }); document.body.classList.add('riding'); vis('strip', true);
}
function stripHide() { strip.on = false; document.body.classList.remove('riding'); vis('strip', false); }
onTick(dt => { if (!strip.on) return; strip.k += (strip.to - strip.k) * Math.min(1, dt * strip.rate); const c = $('car'), n = strip.n || 5; if (c) c.style.left = (50 / n + 100 / n * strip.k).toFixed(2) + '%'; [...$('stripl').querySelectorAll('.st')].forEach((el, i) => (el.className = 'st' + (i <= strip.k + 0.02 ? ' past' : i === Math.floor(strip.k + 0.02) + 1 ? ' next' : ''))); });

// between decisions the players only watch: say so, quietly
onTick(() => { const on = G.playing && !G.decision && !mapOpen; if (($('watch').dataset.vis === '1') !== on) vis('watch', on); });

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

// `sec` is how long the scene waits; the panel and the muted mic stay until the recorded line has really been said
let paN = 0;
function announce(text, sec = 4.5) {
  G.lastPA = text; const shown = opt.paText || !soundOn, n = ++paN; $('pat').textContent = shown ? text : 'Announcement…'; $('pa').classList.toggle('listen', !shown); vis('pa', true); talk.muted = true;
  // a clip that never decodes or plays must not leave the microphone deaf: 15 s at most
  const said = Promise.race([Promise.resolve(speak(text)).then(d => d || 0), wait(15).then(() => 0)]);
  said.then(d => wait(Math.max(sec, d + 0.3))).then(() => { if (n === paN) { vis('pa', false); talk.muted = false; } });
  return wait(sec);
}

// a decision point: show the question, let them look around, wait for the talk to settle it
async function ask(d, { until = null, look = true } = {}) {
  G.decision = d; G.canLook = look; trip(d.step); vis('dock', true); talk.ui.status(null); showTags(true); guideOpen(d); idleCaption();
  // the cue: it is your turn now. A beat of show, then the question settles at the top.
  vis('obj', false);                       // the old question line must not peek out behind the cue
  $('cuet').textContent = d.guide || d.title; $('cue').classList.remove('pop'); void $('cue').offsetWidth; $('cue').classList.add('pop'); vis('cue', true); tone(784, 0, 0.16, 0.14); tone(1047, 0.14, 0.3, 0.14);
  wait(1.7).then(() => {
    vis('cue', false); if (G.decision !== d) return; objective(d);
    wait(0.6).then(() => G.decision === d && tip('talk', 'Talk time: talk it over together. When you see “Now watch”, just watch.', 'obj', 'below', { still: () => G.decision === d }));
    if (d.stations) tip('station', 'You are here. When you both agree, click a station on the map.', () => (G.decision === d && active.scene === mapScene && !mapOpen ? ((x, y) => [x - 8, y - 8, x + 8, y + 8])(...screenOf(MS.tW.clone())) : null), 'right', { still: () => G.decision === d });
  });
  if (talk.mode === 'keys' && !RECORD) $('kbin').focus();
  const r = await decide(d, { until });
  if (r.timedOut && !r.choice && GD.prop && !GD.prop.agreed) Object.assign(r, { choice: GD.prop.choice, agreed: true, proposer: GD.prop.who });   // doors closing: what they had just picked stands
  G.decision = null; G.canLook = false;
  showTags(false);
  if (explore.on) { setExplore(false); await wait(1.1); }
  if (GD.close) await lookBack();
  await wait(r.timedOut ? 0.2 : 1.1);                    // let "…agrees ✓" be read before the scene moves
  objective(null); vis('cue', false); guideClose(); talk.ui.status(null); vis('dock', false);                // the last line said does not hang over the next scene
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
function toggleMap(on = !mapOpen) { if (on && !G.playing) return; if (on) tipDone('map'); mapOpen = on; $('mapb').classList.toggle('on', on); vis('mapov', on); if (on) requestAnimationFrame(() => INK.zoomApply()); }
$('mapb').onclick = () => toggleMap(); $('mapov').onclick = e => { if (e.target === $('mapov')) toggleMap(false); }; $('mapClose').onclick = () => toggleMap(false);
$('hintk').onclick = () => { if (G.decision) { showToast(`<b>Hint</b> · ${esc(G.decision.stuck || 'Look around.')}`); flashPins(); } else showToast('Hints appear when you have something to decide'); };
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
let master = null;   // every sound goes through one gain, so the volume option covers all of it
const audioUp = () => { if (!soundOn || ac) return; try { ac = new AudioContext(); master = ac.createGain(); master.connect(ac.destination); master.gain.value = opt.volume / 100; } catch { soundOn = false; } };
onOption((o, id) => {
  soundOn = o.sound; $('sound').textContent = soundOn ? '♪ On' : '♪ Off'; $('sound').classList.toggle('on', soundOn);
  if (id === 'sound') audioUp(); if (master) master.gain.value = o.volume / 100; if (!soundOn && 'speechSynthesis' in window) speechSynthesis.cancel();
  if (id === 'text') uiScale();
});
addEventListener('pointerdown', audioUp);   // a saved "Sound on" starts audio at the first click (browsers need a gesture)
$('sound').onclick = () => setOption('sound', !soundOn);
const beep = (f = 1320) => tone(f, 0, 0.18, 0.12);
const buzz = () => { tone(180, 0, 0.12, 0.2); tone(180, 0.18, 0.12, 0.2); };
function tone(f, t0, d, g = 0.15) { if (!ac || !soundOn) return; const o = ac.createOscillator(), v = ac.createGain(); o.type = 'sine'; o.frequency.value = f; v.gain.setValueAtTime(0, ac.currentTime + t0); v.gain.linearRampToValueAtTime(g, ac.currentTime + t0 + 0.02); v.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + t0 + d); o.connect(v).connect((master || ac.destination)); o.start(ac.currentTime + t0); o.stop(ac.currentTime + t0 + d + 0.05); }
const chime = () => { tone(659, 0, 0.9); tone(523, 0.45, 1.2); };
function rumble(sec) { if (!ac || !soundOn) return; const n = ac.sampleRate * sec, b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0); let l = 0; for (let i = 0; i < n; i++) { l = (l + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = l * 3.5 * Math.sin(Math.PI * i / n); } const s = ac.createBufferSource(); s.buffer = b; const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 300; s.connect(f).connect((master || ac.destination)); s.start(); }
// announcements: recorded voice through a small "station loudspeaker" chain (band-limited, a short echo);
// a line with no recording falls back to the browser voice
const paBuf = {}; let paOut = null, paEnd = 0;
function paChain() {
  if (paOut) return paOut;
  const hp = ac.createBiquadFilter(), lp = ac.createBiquadFilter(), pk = ac.createBiquadFilter(), dl = ac.createDelay(0.5), fb = ac.createGain(), wet = ac.createGain(), dry = ac.createGain();
  hp.type = 'highpass'; hp.frequency.value = 260; lp.type = 'lowpass'; lp.frequency.value = 4300; pk.type = 'peaking'; pk.frequency.value = 1900; pk.gain.value = 4; pk.Q.value = 0.8;
  dl.delayTime.value = 0.085; fb.gain.value = 0.22; wet.gain.value = 0.21; dry.gain.value = 0.85;   // the Fish Audio clips are louder than the old ones; this keeps the +4 dB band from clipping
  hp.connect(lp).connect(pk); pk.connect(dry).connect(master || ac.destination); pk.connect(dl); dl.connect(fb).connect(dl); dl.connect(wet).connect(master || ac.destination);
  return (paOut = hp);
}
async function paPlay(text) {
  const url = PA_AUDIO[text]; if (!url || !ac) return false;
  try {
    if (!paBuf[text]) { const b64 = url.split(',')[1], bin = atob(b64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); paBuf[text] = await ac.decodeAudioData(u8.buffer); }
    // a line that comes while another is still playing waits for it, so a long arrival line is never cut off
    const rate = (opt.paRate || 0.95) / 0.95, t0 = Math.max(ac.currentTime, paEnd);
    const src = ac.createBufferSource(); src.buffer = paBuf[text]; src.playbackRate.value = rate; src.connect(paChain()); src.start(t0);
    paEnd = t0 + paBuf[text].duration / rate; return paEnd - ac.currentTime;   // seconds until this line has been said
  } catch { return 0; }
}
// a line with no whole recording, said from recorded pieces with short gaps (pa-join.js)
const paPieceBuf = {};
const paPlanOf = text => { const p = paPlan(text); return p && p.every(([k]) => PA_PIECES[k]) ? p : null; };
async function paPlayParts(plan) {
  try {
    await Promise.all(plan.map(async ([k]) => {
      if (paPieceBuf[k]) return;
      const bin = atob(PA_PIECES[k].split(',')[1]), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      paPieceBuf[k] = await ac.decodeAudioData(u8.buffer);
    }));
    // queued after the current line, like paPlay; each piece starts when the last one and its gap are done
    const rate = (opt.paRate || 0.95) / 0.95; let t = Math.max(ac.currentTime, paEnd);
    for (const [k, gap] of plan) {
      const src = ac.createBufferSource(); src.buffer = paPieceBuf[k]; src.playbackRate.value = rate; src.connect(paChain()); src.start(t);
      t += (paPieceBuf[k].duration + gap) / rate;
    }
    paEnd = t; return paEnd - ac.currentTime;   // seconds until this line has been said
  } catch { return 0; }
}
function speak(text) { if (!soundOn) return 0; if (PA_AUDIO[text] && ac) return paPlay(text); { const plan = ac && paPlanOf(text); if (plan) return paPlayParts(plan); } if (!('speechSynthesis' in window)) return; const u = new SpeechSynthesisUtterance(text); u.lang = 'en-US'; u.rate = opt.paRate; u.volume = opt.volume / 100; speechSynthesis.cancel(); speechSynthesis.speak(u); return 0; }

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
  gatePOV:  { pos: [9.8, 7.3, 3.2], look: [2.8, 6.0, -1.0], fov: 40, explore: { minDist: 3, maxDist: 22, maxPolar: 1.62, box: box3([-14, 4.8, -15], [16, 8.6, 5]), cam: [[-14, 5.3, -14], [16, 8.2, 20]] } },
  mezzIn:   { pos: [3.5, 6.9, 10.5], look: [9.2, 5.9, 0.4], fov: 40 },
  streetHigh: { pos: [5, 27, 46], look: [3, 10.5, -3], fov: 36 },
  streetWide: { pos: [4, 11.3, 23], look: [4, 15.2, -1], fov: 44, explore: { minDist: 4, maxDist: 44, maxPolar: 1.5, box: box3([-26, 9, -16], [26, 14, 5]), cam: [[-28, 9.9, -5], [32, 24, 40]] } },
  e2:       { pos: [L.e2x + 4.4, 12.3, 9.2], look: [L.e2x + 0.4, 10.7, -0.4], fov: 36, explore: { minDist: 4, maxDist: 30, maxPolar: 1.5, box: box3([-26, 9, -16], [26, 14, 5]), cam: [[-28, 9.9, -5], [32, 24, 26]] } },
  utStair:  { pos: [3.2, 7.6, -6.2], look: [-4.2, 5.4, -10.3], fov: 40 },
  utPlat:   { pos: [-9.7, 2.6, -5.9], look: [-13.6, 1.9, -11.4], fov: 54, explore: { minDist: 2, maxDist: 14, maxPolar: 1.62, box: box3([-25, 0, -14], [25, 4.2, -7]), cam: [[-25, 0.5, -12.4], [25, 3.9, -5.7]] } },
  platLocal: { pos: [-10.0, 2.35, -1.9], look: [-13.6, 1.5, 3.2], fov: 46 },
  signsPOV: { pos: [5.6, 6.6, -4.6], look: [-1.2, 6.8, -4.6], fov: 58, explore: { minDist: 2, maxDist: 16, maxPolar: 1.62, box: box3([-14, 4.8, -15], [16, 8.6, 5]), cam: [[-14, 5.3, -14], [16, 8.2, 20]] } },
  stairDn:  { pos: [-4.5, 4.6, 13], look: [-6.5, 2.6, 0], fov: 38 },
  platWide: { pos: [-6.5, 3.4, 13.5], look: [-12.5, 1.7, -2.5], fov: 36, explore: { minDist: 3, maxDist: 26, maxPolar: 1.62, box: box3([-25, 0, -14], [25, 4.2, 5]), cam: [[-25, 0.5, -2.2], [25, 3.9, 20]] } },
  platPOV:  { pos: [-10.8, 2.1, 3.8], look: [-15.2, 1.95, -4.2], fov: 44, explore: { minDist: 2, maxDist: 20, maxPolar: 1.62, box: box3([-25, 0, -14], [25, 4.2, 5]), cam: [[-25, 0.5, -2.2], [25, 3.9, 20]] } },
  board:    { pos: [-12.6, 1.9, 0.9], look: [-13.6, 1.5, -3.2], fov: 44 },
  hsOutR:   { pos: [-9.6, 2.35, -1.9], look: [-13.6, 1.5, 3.2], fov: 46 },
  hsOut:    { pos: [-10.6, 2.3, 4.6], look: [-14.2, 1.5, -2.6], fov: 42 },
  hsExits:  { pos: [-16.8, 2.2, 9.6], look: [-16.8, 2.8, 0.5], fov: 50, explore: { minDist: 2, maxDist: 24, maxPolar: 1.62, box: box3([-25, 0, -14], [25, 4.2, 5]), cam: [[-25, 0.5, -2.2], [25, 3.9, 20]] } },
  hsExits3: { pos: [-13.6, 2.3, 12.0], look: [-13.6, 2.8, 0.5], fov: 54, explore: { minDist: 2, maxDist: 24, maxPolar: 1.62, box: box3([-25, 0, -14], [25, 4.2, 5]), cam: [[-25, 0.5, -2.2], [25, 3.9, 20]] } },
  hsUp:     { pos: [-4.5, 4.8, 13], look: [-4.5, 3.6, 0], fov: 40 },
  hsGates:  { pos: [6.5, 7.4, 12], look: [5, 6.0, 0], fov: 38 },
  hsStreet: { pos: [26, 13.0, 11.5], look: [17.6, 10.1, 0.5], fov: 34, explore: { minDist: 4, maxDist: 30, maxPolar: 1.5, box: box3([-26, 9, -16], [26, 14, 5]), cam: [[-28, 9.9, -5], [32, 24, 26]] } },
  hsMeet:   { pos: [23.6, 11.4, 6.6], look: [20.2, 10.3, 1.0], fov: 36 },
  hsEnd:    { pos: [6, 24, 58], look: [4, 4.5, -4], fov: 30, explore: { minDist: 14, maxDist: 70, maxPolar: 1.7, minAz: -1.2, maxAz: 1.2, box: box3([-26, -1, -14], [26, 12, 4]) } },
  rideIn:   { pos: [2.8, 1.7, 1.05], look: [-1.8, 1.3, -1.0], fov: 50, explore: { minDist: 0.6, maxDist: 4, maxPolar: 1.75, box: box3([-7.5, 0.6, -1.0], [7.5, 2.4, 1.0]), cam: [[-7.5, 0.8, -1.0], [7.5, 2.6, 1.1]] } },
  rideKids: { pos: [-0.55, 1.55, 0.0], look: [-4.5, 1.05, 0], fov: 50, explore: { minDist: 0.6, maxDist: 4, maxPolar: 1.75, box: box3([-7.5, 0.6, -1.0], [7.5, 2.4, 1.0]), cam: [[-7.5, 0.8, -1.0], [7.5, 2.6, 1.1]] } },
};
mapScene.userData.SHOT.wide.explore = mapScene.userData.SHOT.wide.explore;
explore.hotspots.push(...HU.hot.map(h => ({ ...h, scene: heraldSc }))); heraldReady = true;

const MS = mapScene.userData;
// test aid (?record only): every frame, does the camera's move since the last frame pass through a floor or wall?
if (RECORD) {
  const hits = (window.__camHits = []), prev = new THREE.Vector3(), rc = new THREE.Raycaster(); let prevSc = null;
  onTick(() => {
    const sc = active.scene, grp = sc.userData.ST || null, p = camera.position;
    if (grp && sc === prevSc && !explore.on) {
      const d = p.distanceTo(prev);
      if (d > 1e-4 && d < 2.5) { rc.set(prev, p.clone().sub(prev).normalize()); rc.far = d; const h = rc.intersectObject(grp, true).find(x => shown(x.object)); if (h) hits.push({ t: +clock.t.toFixed(1), sc: sc === heraldSc ? 'herald' : 'start', at: h.point.toArray().map(v => +v.toFixed(2)), y0: +prev.y.toFixed(2), y1: +p.y.toFixed(2) }); }
    }
    prevSc = sc; prev.copy(p);
  });
}
const kidA = () => (active.scene === ride ? rideKids[0] : active.scene === heraldSc ? hA : active.scene === mapScene ? MS.pawns[0] : kA);
const kidB = () => (active.scene === ride ? rideKids[1] : active.scene === heraldSc ? hB : active.scene === mapScene ? MS.pawns[1] : kB);
$('mapzoom').prepend(MS.mapCanvas);
// notes on the pocket map: pens, a highlighter and an eraser; the drawing stays for the whole trip
const INK = { strokes: [], pen: '#e23b2e', cur: null };
{
  const ink = $('ink'), x = ink.getContext('2d'); ink.width = MS.mapCanvas.width; ink.height = MS.mapCanvas.height;
  const style = p => (p === 'marker' ? { c: '#ffd83a', w: 30, a: 0.4 } : p === 'eraser' ? { c: '#000', w: 46, a: 1, erase: true } : { c: p, w: 7, a: 1 });
  const stroke = st => { x.save(); x.globalCompositeOperation = st.erase ? 'destination-out' : 'source-over'; x.globalAlpha = st.a; x.strokeStyle = x.fillStyle = st.c; x.lineWidth = st.w; x.lineCap = x.lineJoin = 'round';
    x.beginPath(); if (st.pts.length === 1) { x.arc(st.pts[0][0], st.pts[0][1], st.w / 2, 0, 7); x.fill(); } else { st.pts.forEach(([px, py], i) => (i ? x.lineTo(px, py) : x.moveTo(px, py))); x.stroke(); } x.restore(); };
  INK.redraw = () => { x.clearRect(0, 0, ink.width, ink.height); INK.strokes.forEach(stroke); };
  const at = e => { const r = ink.getBoundingClientRect(); return [(e.clientX - r.left) * ink.width / r.width, (e.clientY - r.top) * ink.height / r.height]; };
  // zoom and pan: wheel or + / − zooms around the pointer, Move tool or right-drag pans; pens draw finer lines when zoomed in
  const wrap = $('mapwrap'), zl = $('mapzoom'), Z = { s: 1, x: 0, y: 0 }; let pan = null;
  const zApply = () => { const w = wrap.clientWidth, h = wrap.clientHeight; Z.x = Math.min(0, Math.max(w - w * Z.s, Z.x)); Z.y = Math.min(0, Math.max(h - h * Z.s, Z.y));
    zl.style.transform = `translate(${Z.x}px, ${Z.y}px) scale(${Z.s})`; $('zoomPct').textContent = Math.round(Z.s * 100) + '%'; };
  const zoomAt = (f, cx = wrap.clientWidth / 2, cy = wrap.clientHeight / 2) => { const ns = Math.min(3, Math.max(1, Z.s * f)); Z.x = cx - (cx - Z.x) * ns / Z.s; Z.y = cy - (cy - Z.y) * ns / Z.s; Z.s = ns; zApply(); };
  INK.zoomReset = () => { Z.s = 1; Z.x = Z.y = 0; zApply(); }; INK.zoomApply = zApply;
  wrap.addEventListener('wheel', e => { e.preventDefault(); const r = wrap.getBoundingClientRect(), k = r.width / wrap.clientWidth; zoomAt(Math.exp(-e.deltaY * 0.0015), (e.clientX - r.left) / k, (e.clientY - r.top) / k); }, { passive: false });
  $('zoomIn').onclick = () => zoomAt(1.4); $('zoomOut').onclick = () => zoomAt(1 / 1.4); $('zoomPct').onclick = INK.zoomReset;
  ink.addEventListener('contextmenu', e => e.preventDefault());
  ink.addEventListener('pointerdown', e => { ink.setPointerCapture(e.pointerId);
    if (INK.pen === 'hand' || e.button === 1 || e.button === 2) { pan = { x: e.clientX, y: e.clientY, zx: Z.x, zy: Z.y }; wrap.classList.add('panning'); return; }
    const st = style(INK.pen); INK.cur = { ...st, w: st.w / Z.s, pts: [at(e)] }; INK.strokes.push(INK.cur); INK.redraw(); });
  ink.addEventListener('pointermove', e => { if (pan) { const k = wrap.getBoundingClientRect().width / wrap.clientWidth; Z.x = pan.zx + (e.clientX - pan.x) / k; Z.y = pan.zy + (e.clientY - pan.y) / k; zApply(); return; } if (!INK.cur) return; INK.cur.pts.push(at(e)); INK.redraw(); });
  const end = () => { INK.cur = null; pan = null; wrap.classList.remove('panning'); }; ink.addEventListener('pointerup', end); ink.addEventListener('pointercancel', end);
  $('maptools').querySelectorAll('[data-pen]').forEach(b => (b.onclick = () => { INK.pen = b.dataset.pen; wrap.classList.toggle('hand', INK.pen === 'hand'); $('maptools').querySelectorAll('[data-pen]').forEach(o => o.classList.toggle('on', o === b)); }));
  $('inkUndo').onclick = () => { INK.strokes.pop(); INK.redraw(); }; $('inkClear').onclick = () => { INK.strokes.length = 0; INK.redraw(); };
  addEventListener('keydown', e => { if (!mapOpen || (e.target && e.target.tagName === 'INPUT')) return; if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); $('inkUndo').click(); }
    else if (e.key === '+' || e.key === '=') zoomAt(1.4); else if (e.key === '-' || e.key === '_') zoomAt(1 / 1.4); else if (e.key === '0') INK.zoomReset(); });
}
// a short dip to dark for "a few minutes later" and for long walks nobody needs to watch
async function dip(text = '', hold = 0.9) { const el = $('dip'); el.textContent = text; await tween(0.35, k => (el.style.opacity = k)); return async () => { await wait(hold); await tween(0.45, k => (el.style.opacity = 1 - k)); }; }
// the arm turns exactly as far as the rider has pushed it: one third of a turn per person, and it stays there (a tripod looks the same after 120 degrees)
const turnstile = (U, lane, kid, dir = 1) => new Promise(res => {
  const r = U.rotors.reduce((b, c) => (Math.abs(c.z - lane) < Math.abs(b.z - lane) ? c : b)), base = r.turns * Math.PI * 2 / 3;
  const off = onTick(() => { const k = clamp(dir * (r.x + dir * 0.32 - kid.position.x) / 0.8); r.rotor.rotation.y = base + dir * smooth(k) * Math.PI * 2 / 3; if (k >= 1) { r.turns += dir; off(); res(); } });
});
function setClock(U, rows) { U.rows.length = 0; U.rows.push(...rows); U.drawClock(0); }

// =================== the trip ===================
// a few people in the crowd walk back and forth, so the station is not frozen
async function stroll(p, a, b, sp, id, pause = 1.5) { p.position.set(...a); for (;;) { await walkPath(p, [b], sp); if (!alive(id)) return; await wait(pause); await walkPath(p, [a], sp); if (!alive(id)) return; await wait(pause + 1); } }
// which level is played: the setup choice, or ?level=n for tests. ?ev=all|none fixes the surprises.
const levelN = () => clamp(Math.round(+Q.get('level') || opt.level || 2), 1, LEVELS.length);
let RID = 0; const ok = () => alive(RID);
let EV = {}, LV = 2;
function rollEvents(P) {
  const q = Q.get('ev'), out = {};
  for (const [k, p] of Object.entries(P.events)) out[k] = q === 'all' ? p > 0 : q === 'none' ? false : talk.mode === 'demo' ? p > 0 : Math.random() < p;
  return out;
}
// what covers the screen between two scenes, and how the next scene uncovers it
let cover = null;
async function uncover() { const c = cover; cover = null; if (typeof c === 'function') await c(); else if (c === 'doors') await doorWipe(false, 0.6); else if (c === 'wipe') await wipe(false, W() / 2, H() / 2, 0.6); }
// safety net (presentation day): the screen must never stay covered by the doors or a fade. If nothing uncovers it
// within 10 s of game time (a scene that failed to start), uncover it here; a script error does the same at once.
let coverT = 0;
onTick(dt => { if (!cover) { coverT = 0; return; } coverT += dt; if (coverT > 10) { coverT = 0; console.warn('cover watchdog'); uncover(); } });
addEventListener('unhandledrejection', () => { if (cover) uncover(); });
const HALL_SC = {};
function hallScene(key) {
  if (!HALL_SC[key]) { const sc = buildHall(HALLS[key]); explore.hotspots.push(...sc.userData.U.hot.map(h => ({ ...h, scene: sc }))); HALL_SC[key] = sc; }
  return HALL_SC[key];
}
// build the chosen level's stations and halls while the players are still on the title and setup screens, one piece
// per idle moment, and compile their shaders, so the trip does not stall when it starts
// the drawn trip and what the judge knows; declared before warm(), which an option callback runs during loading
let TR = null, TRN = null, CUT = { lines: [], routes: {} }, WAITS = {}, NET = null, TRR = Math.random;
let warmFor = 0;
function warm(n) {
  if (RECORD || n === warmFor || G.playing) return; warmFor = n; TRN = drawFor(n); if (!TRN) return;
  const T = TRN; TRR = rngT(T.seed * 31 + 7); G.meet = T.meet; CUT = { lines: T.events.filter(e => e.kind === 'lineOut').map(e => e.line), routes: {} }; WAITS = {}; relearn();
  const L0 = T.legs[0];
  setTimeout(() => { if (TRN !== T || G.playing) return; const B = bundle(platformOf(L0.at, L0.line, bestDir(L0.at, L0.line), trapAt(L0.at, L0.line, L0.dir))); try { renderer.compile(B.sc, camera); } catch {} }, 400);
}
onOption((o, id) => { if (!id || id === 'level') warm(levelN()); });
setTimeout(() => warm(levelN()), 1500);
const EXPRESS = ['Q', 'N', '2', '3', '4', '5'];
const parkTrains = B => { for (const [k, t] of Object.entries(B.trains)) { t.position.x = k.startsWith('up') ? 120 : -120; t.visible = true; for (const s of [-1, 1]) doors(t, s, false, 0.01); } };
const pathDown = (dz, z1) => [[-2.4, MZ, dz], [-10.6, 0, dz], [z1[0], 0, z1[1]]];

async function run() { return runTrip(); }
async function runLegacy() {
  RID = newRun(); WALKING.n = 0;
  LV = levelN(); const P = PLANS[LV]; G.level = LV; EV = rollEvents(P);
  const keys = [...new Set([P.start, ...P.legs.filter(l => l.startsWith('platform:')).map(l => l.split(':')[1])])];
  keepOnly(keys);
  for (const k of keys) { const B = bundle(k); parkTrains(B); setClock(B.U, B.T.clock); underground(B.sc, B.ST, false); }
  for (const [U, k] of [[BUN[P.start].U, 0], [HU, 0.6], ...keys.slice(1).map(k => [BUN[k].U, 0.3])]) {
    stroll(U.extras[11], [-12.5, MZ, -5.2], [1.2, MZ, -5.6], 1.0, RID, 1.5 + k); stroll(U.extras[14], [-24, SY, 3.6], [4, SY, 3.9], 1.1, RID, 2 + k); stroll(U.extras[4], [18.5, 0, -1.3], [9.5, 0, 1.2], 0.9, RID, 4 + k);
  }
  setExplore(false); toggleMap(false);
  ['dock', 'pa', 'badge', 'hint', 'obj', 'phone', 'strip', 'cue', 'watch', 'doors', 'title', 'setup', 'result', 'report'].forEach(k => vis(k, false));
  $('wipe').style.opacity = 0; $('dip').style.opacity = 0; $('dwl').style.display = $('dwr').style.display = 'none'; cover = null;
  Object.assign(G, { min: startMin(), legs: [], wrong: 0, events: [], steps: [], lateSent: false, route: 'Q', decision: null, playing: true, t0: clock.t, lastPA: '' }); guideClose(); stripHide(); G.goodEnd = G.min + LEVELS[levelN() - 1].budget;
  INK.strokes.length = 0; INK.redraw(); INK.zoomReset(); phonePin = false; showPhone(false); resetTalk(); $('msgs').innerHTML = ''; $('time').textContent = fmt(G.min); $('phonet').textContent = fmt(G.min).replace(/ [AP]M/, ''); idleCaption(); setKbWho('A');
  $('na').textContent = nm('A'); $('nb').textContent = nm('B');
  const B0 = BUN[P.start]; B0.sc.add(kA, kB);
  kA.position.set(0.6, SY, 1.6); kB.position.set(1.4, SY, 0.4); kA.rotation.y = kB.rotation.y = -Math.PI / 2;   // between the two entrances
  rideState.speed = 0; herald.position.x = 140; hsLight.intensity = 0;
  for (const o of Object.values(rides)) for (const s of [-1, 1]) doors(o.train, s, false, 0.01);
  emma.visible = true; HU.pole.visible = true; lostSet.visible = false; hTrain.visible = true;
  HU.exitSigns[2].visible = LV === 5; closedTag.visible = barrier.visible = !!EV.exitClosed;
  MS.setStart(SDEF[P.start].map);

  await phaseMap(P); if (!ok()) return;
  await phaseStreet(B0); if (!ok()) return;
  let from = 'gates', arr = null;
  for (const lg of P.legs.slice(1)) {
    const [kind, key] = lg.split(':');
    if (kind === 'platform') arr = await phasePlatform(bundle(key), P.rides[key] || P.rides, from);
    else { const rk = await phaseHall(key); if (!ok()) return; if (rk === 'walk') arr = { walked: true }; else if (rk) arr = await phaseRide(RIDES[rk]); }
    if (!ok()) return;
    if (arr && (arr.walked || arr.done)) break;
    from = 'hall';
  }
  await phaseHerald(arr || {}); if (!ok()) return;
  window.__done = true;
}

// ---------- 1. the paper map ----------
async function phaseMap(P) {
  const md = mapFor(LV, SDEF[P.start].name), intro = P.emma === 'b' ? EMMA_B.intro : EMMA.intro;
  show(mapScene); setShot(MS.SHOT.wide); setStage('map'); trip(1); vis('top', true);
  MS.setFold(1, 1.6); await wait(0.35); if (!ok()) return;
  [...MS.pawns, MS.ring].forEach(o => (o.visible = false));
  await tween(1.7, k => MS.setFold(1 - k, 1.6 * (1 - k) * (1 - k)), easeOut); MS.setFold(0, 0);
  [...MS.pawns, MS.ring].forEach(o => (o.visible = true)); await tween(0.4, k => { MS.pawns.forEach(p => p.scale.setScalar(1.9 * k)); MS.ring.scale.setScalar(k); }, k => 1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2));
  phonePin = true; await emmaSays(...intro); if (!ok()) return;
  for (;;) {
    const r = await ask(md); if (!ok()) return;
    if (r.choice === 'herald') { leg(true, 'Picked 34 St–Herald Sq on the map', r); break; }
    leg(false, `First idea: ${md.options.find(o => o.id === r.choice).label}`, r, 1);
    await emmaSays(P.emma === 'b' && r.choice === 's33' ? EMMA_B.s33 : EMMA.map[r.choice]); addMin(1, true); if (!ok()) return;
  }
  phonePin = false; phoneHide = clock.t + 3;
  vis('dock', false);
  await camTo(MS.SHOT.start, 1.3); await wait(0.3); await camTo(MS.SHOT.dive, 0.9, easeIn);
  const [cx, cy] = screenOf(MS.tW.clone()); await wipe(true, cx, cy, 0.55, SDEF[P.start].name);
}

// ---------- 2. the street: which entrance? then down and through the turnstiles ----------
async function phaseStreet(B, E0, skip = false) {
  const E = E0 || entranceFor(B.key), R = (B.def.routes || ['N', 'Q', 'R', 'W']).join(' '), O = B.def.other;
  underground(B.sc, B.ST, false); show(B.sc); setStage('station'); trip(2);
  if (skip) {   // came over from the other entrance: at this one's stairs
    B.sc.add(kA, kB); kA.position.set(19.4, SY, 2.3); kB.position.set(20.2, SY, 1.4); kA.rotation.y = kB.rotation.y = -Math.PI / 2; setShot(SHOT.street);
    await uncover(); if (!ok()) return;
  } else {
  setShot(SHOT.streetHigh);
  tip('map', 'M opens your pocket map. You can zoom in and draw on it.', 'mapb', 'below');
  await wipe(false, W() / 2, H() * 0.45, 0.7);
  await wait(0.6); await camTo(SHOT.streetWide, 2.6, ease, 1.5); if (!ok()) return;
  {
    const r = await ask(E.entrance); if (!ok()) return;
    if (E.ok && r.choice === 'other' && E.ok.other && E.switchTo) {   // the other entrance is another line that also gets there
      leg(true, `Took the ${O.label} ${O.routes.join(' ')} entrance`, r);
      const X = L.e2x; walkPath(kA, [[X + 6.5, SY, 2.9]], 2.2); walkPath(kB, [[X + 7.5, SY, 2.0]], 2.2);
      await wait(2.0); const back = await dip(); if (!ok()) return; cover = back; addMin(1);
      const d2 = bestDir(O.st, O.line), B2 = bundle(platformOf(O.st, O.line, d2, trapAt(O.st, O.line, d2)));
      parkTrains(B2); setClock(B2.U, B2.T.clock); B2.sc.add(kA, kB);
      return phaseStreet(B2, entryOf(B2), true);   // a drawn trip's station has no entry in the old fixed table
    }
    if (E.ok ? !E.ok[r.choice] : r.choice !== E.right) {
      leg(false, O.only ? `Walked to the ${O.only.toLowerCase()} entrance first` : `Walked to the ${O.routes.join(' ')} entrance first`, r, 3);
      const X = L.e2x;   // the other entrance
      walkPath(kA, [[X + 6.5, SY, 2.9]], 2.2); walkPath(kB, [[X + 7.5, SY, 2.0]], 2.2);
      await wait(2.0); const back = await dip(); if (!ok()) return;
      kA.position.set(X + 5.5, SY, 2.9); kB.position.set(X + 6.4, SY, 2.0); setShot(SHOT.e2);
      const w1 = walkPath(kA, [[X + 1.4, SY, 2.4]], 1.6, { face: Math.PI }), w2 = walkPath(kB, [[X + 2.7, SY, 2.2]], 1.6, { face: Math.PI });
      await back(); await Promise.all([w1, w2]); if (!ok()) return;
      await ask(E.back); if (!ok()) return;
      walkPath(kA, [[X + 8, SY, 2.9]], 2.2); walkPath(kB, [[X + 9, SY, 2.0]], 2.2); await wait(1.4);
      const back2 = await dip('3 minutes later'); addMin(3, true);
      kA.position.set(19.4, SY, 2.3); kB.position.set(20.2, SY, 1.4); kA.rotation.y = kB.rotation.y = -Math.PI / 2; setShot(SHOT.street);
      await back2(); if (!ok()) return;
    } else {   // round the railing to the open end of the stairs
      leg(true, `Found the ${R} entrance`, r); camTo(SHOT.street, 2.0);
      await Promise.all([walkPath(kA, [[9.0, SY, 2.5], [18.4, SY, 2.4]], 3.2), wait(0.3).then(() => walkPath(kB, [[9.0, SY, 3.2], [18.8, SY, 1.4]], 3.2))]); if (!ok()) return;
    }
  }
  }
  // walk to the stairs and down: the camera follows them through the cut, into the mezzanine
  const stz = L.stStair.z;
  const wA = walkPath(kA, [[17.6, SY, stz + 0.45], [16.6, SY, stz + 0.45], [9.4, MZ, stz + 0.45], [6.6, MZ, 0.06]], 1.55);
  const wB = wait(0.5).then(() => walkPath(kB, [[17.9, SY, stz - 0.35], [16.6, SY, stz - 0.35], [9.4, MZ, stz - 0.35], [6.8, MZ, -1.26]], 1.55));
  await until(() => kB.position.y < SY - 1.3); if (!ok()) return;
  { const back = await dip('', 0.15); underground(B.sc, B.ST, true); setShot(SHOT.mezzIn); trip(3); await back(); }
  camTo(SHOT.mezz, 2.6);
  await Promise.all([wA, wB]); addMin(1); if (!ok()) return;
  // the turnstiles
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
    const g = B.U.gates.children.reduce((b, c) => (Math.abs(c.position.z - (lane - 0.66)) < Math.abs(b.position.z - (lane - 0.66)) ? c : b));
    const rd = g.userData.reader;
    tween(0.9, k2 => rd.material.color.setRGB(lerp(1, 0.55, k2 < 0.5 ? k2 * 2 : 2 - k2 * 2), 1, lerp(1, 0.6, k2 < 0.5 ? k2 * 2 : 2 - k2 * 2)));
    showToast('<b>GO</b> · fare paid'); beep();
    await wait(0.6); turnstile(B.U, lane, k);
    await walkPath(k, [[1.6, MZ, lane]], 1.3);
  }
  return B;
}

// ---------- 3. which stairs? downtown or uptown. from: gates | hall (a transfer, inside the gates) | platform (came back up) ----------
async function phaseStairs(B, S, from) {
  if (from === 'cross') {   // already on this platform: crossed over from the other side
    underground(B.sc, B.ST, true); show(B.sc); setStage('station'); B.sc.add(kA, kB);
    kA.position.set(-13.6, 0, -1.4); kB.position.set(-14.5, 0, -1.55); kA.rotation.y = kB.rotation.y = Math.PI; setShot(SHOT.platWide);
    await uncover(); trip(4); return;
  }
  if (from === 'hall') {
    underground(B.sc, B.ST, true); show(B.sc); setStage('station'); B.sc.add(kA, kB);
    kA.position.set(0.9, MZ, -2.0); kB.position.set(1.0, MZ, -3.0); kA.rotation.y = kB.rotation.y = -Math.PI / 2; setShot(SHOT.signsPOV);
    await uncover(); trip(4);
  } else if (from === 'platform') {
    const uA = walkPath(kA, [[-10.6, 0, 0.42], [-2.4, MZ, 0.42], [0.9, MZ, -2.0]], 1.6, { face: -Math.PI / 2 }), uB = wait(0.4).then(() => walkPath(kB, [[-10.6, 0, -0.42], [-2.4, MZ, -0.42], [1.0, MZ, -3.0]], 1.6, { face: -Math.PI / 2 }));
    camTo(SHOT.stairDn, 2.4); await Promise.all([uA, uB]); if (!ok()) return; await camVia(SHOT.signsPOV, [[6.8, 7.6, 6.5], [6.8, 7.5, 1.0]], 2.0);   // over the turnstiles, not through them
  } else {
    await Promise.all([walkPath(kA, [[0.9, MZ, -2.0]], 1.2, { face: -Math.PI / 2 }), walkPath(kB, [[1.0, MZ, -3.0]], 1.2, { face: -Math.PI / 2 })]);
    await camVia(SHOT.signsPOV, [[6.8, 7.5, 1.0]], 1.7); trip(4); addMin(1);
  }
  const r = await ask(S.stairs); if (!ok()) return;
  const down = () => [walkPath(kA, pathDown(0.42, [-13.6, -1.4]), 1.5, { face: Math.PI }), wait(0.45).then(() => walkPath(kB, pathDown(-0.42, [-14.5, -1.55]), 1.5, { face: Math.PI }))];
  if (r.choice === 'uptown' || r.choice === 'other') {
    leg(false, `Took the ${(B.def.upName || 'Uptown & Queens').replace(/^To /, '')} stairs`, r, 4);
    const up = B.trains.upLc;
    gesture(kB, 'point', 1.2); await wait(0.5);
    const uA = walkPath(kA, [[-1.4, MZ, -9.9], [-3.0, MZ, -10.05], [-10.4, 0, -10.05], [-12.4, 0, -10.6]], 1.6, { face: Math.PI });
    const uB = wait(0.5).then(() => walkPath(kB, [[-1.4, MZ, -10.7], [-3.0, MZ, -10.85], [-10.4, 0, -10.85], [-13.5, 0, -10.9]], 1.6, { face: Math.PI }));
    await wait(2.2); camTo(SHOT.utStair, 2.4); await wait(4.0); camVia(SHOT.utPlat, [[-3.6, 6.3, -10.4], [-8.4, 3.0, -10.2]], 3.2);   // down the stairwell, not through the floor
    await Promise.all([uA, uB]); if (!ok()) return;
    rumble(6); arrive(up, -11.5, 6.5).then(() => { chime(); doors(up, -1, true, 1.4); });
    await wait(4.5);
    announce(B.def.up, 5);
    for (;;) {
      const q = await ask(S.wrong); if (!ok()) return;
      if (q.choice === 'back') break;
      await announce('Stand clear of the closing doors, please.', 2.4);
      chime(); await doors(up, -1, false, 1.2); depart(up, -110, 7);
      showToast('The doors closed before you got on. This train was going <b>uptown</b>.'); await wait(2.6);
      up.position.x = 120;
    }
    doors(up, -1, false, 1.2).then(() => depart(up, -110, 7));
    walkPath(kA, [[-10.4, 0, -10.05], [-6, 2.9, -10.05]], 1.7); walkPath(kB, [[-10.4, 0, -10.85], [-7, 2.2, -10.85]], 1.7);
    await wait(2.4); const back = await dip('4 minutes later'); addMin(4, true); if (!ok()) return;
    kA.position.set(-1.2, MZ, 0.42); kB.position.set(-0.6, MZ, -0.42); setShot(SHOT.stairDn);
    const [sA, sB] = down();
    await back(); await wait(2.6); camTo(SHOT.platWide, 2.6);
    await Promise.all([sA, sB]); if (!ok()) return;
  } else {
    leg(true, `Took the ${(B.def.downName || 'Downtown & Brooklyn').replace(/^To /, '')} stairs`, r);
    gesture(kB, 'point', 1.2); await wait(0.6);
    const [sA, sB] = down();
    await wait(1.2); camVia(SHOT.stairDn, [[6.8, 7.4, 1.0], [6.2, 7.0, 6.6]], 3.2); await wait(3.3); camTo(SHOT.platWide, 2.6);   // back over the turnstiles and out of the cut, not through them
    // an uptown train rolls through behind the columns, so the other side is felt, not just seen
    const ux = B.trains.upEx; ux.position.x = 70; tween(5.5, k => (ux.position.x = 70 - 190 * k), k => k);
    await Promise.all([sA, sB]); if (!ok()) return;
  }
}

// ---------- 4. the platform: which train? then on board, and the ride ----------
async function phasePlatform(B, rk, from) {
  const S = stairsFor(B.key), dly = !!EV.delay && B.def.kind === 'nqrw', TD = trainFor(B.key, dly), T = B.T;
  setClock(B.U, T.clock);
  let stFrom = from, track = null;
  for (;;) {
    await phaseStairs(B, S, stFrom); if (!ok()) return;
    let r;
    for (;;) {
      r = await ask(TD.train); if (!ok()) return;
      if (r.choice === 'back') break;
      track = TD.pick[r.choice];
      if (track === 'ex' && T.ex.pass) {   // an express that does not stop here: it roars through, and they are still on the platform
        leg(false, `Waited for the ${T.ex.route} express. It does not stop at ${B.def.name}`, r, 2);
        await camTo(SHOT.platPOV, 1.4); const t = B.trains.ex; rumble(4); t.position.x = -140;
        await tween(3.2, k => (t.position.x = -140 + 290 * k), k => k); t.position.x = -120;
        showToast(`The <b>${T.ex.route}</b> went straight through. It does not stop at ${esc(B.def.name)}.`); addMin(2, true); await wait(2.0); if (!ok()) return;
        await camTo(SHOT.platWide, 1.2); track = null; continue;
      }
      break;
    }
    if (r.choice === 'back') { leg(true, 'Went back upstairs to read the signs again', r, 1); addMin(1); stFrom = 'platform'; continue; }
    // the surprise: just as they settle on the Q, it is delayed (the AI director may decide it too)
    if (track === 'ex' && B.def.kind === 'nqrw' && TD.delay && (EV.delay || r.event === 'delayQ')) {
      leg(true, 'Chose the Q express', r);
      chime(); setClock(B.U, [{ r: 'R', d: 'Bay Ridge–95 St', m: 5 }, { r: 'N', d: 'Coney Island', m: 7 }, { r: 'Q', d: 'Coney Island', m: 12, late: true }]);
      if (!G.events.some(e => e.kind === 'delay')) G.events.push({ kind: 'delay', title: 'The Q was delayed' });
      await announce('Attention, please. Downtown Q trains are delayed because of signal problems. We apologize for the inconvenience.', 6); if (!ok()) return;
      const q = await ask(TD.delay); if (!ok()) return;
      track = q.choice === 'r' ? 'lc' : 'ex';
      if (track === 'lc') leg(true, 'Q delayed: switched to the R local', q);
      else { leg(false, 'Q delayed: waited 12 minutes for it', q, 10); const b = await dip('12 minutes later'); addMin(10, true); setClock(B.U, [{ r: 'Q', d: 'Coney Island', m: 2 }, { r: 'R', d: 'Bay Ridge–95 St', m: 4 }, { r: 'N', d: 'Coney Island', m: 9 }]); await b(); }
    } else leg(true, `Chose the ${T[track].route} ${T[track].sub.toLowerCase()}`, r);
    break;
  }
  const tr = T[track], t = B.trains[track], side = track === 'ex' ? 1 : -1;
  G.route = tr.route; vis('dock', false);
  const due = (T.clock.find(c => c.r === tr.route) || { m: 3 }).m;
  if (track === 'ex') {
    tween(8, k => B.U.drawClock(k * 60), k => k);
    await camTo(SHOT.platPOV, 1.8);
    rumble(6.5);
    const stopX = -13.6 - t.userData.cars[2].position.x - (-2.0);
    await wait(1.5); await arrive(t, stopX, 6.5); if (!ok()) return;
    addMin(Math.min(2, due)); await wait(0.4); chime(); await doors(t, 1, true, 1.4);
    const dX = doorX(t, 2, 1);
    camTo(SHOT.board, 1.8);
    await Promise.all([walkPath(kA, [[dX + 0.2, 0, -2.0], [dX + 0.2, 0, -3.6]], 1.4), wait(0.35).then(() => walkPath(kB, [[dX - 0.3, 0, -2.0], [dX - 0.3, 0, -3.5]], 1.4))]);
  } else {
    const b = await dip(`${due} minutes later`); addMin(due); setClock(B.U, [{ r: tr.route, d: tr.dest, m: 0 }, ...T.clock.filter(c => c.r !== tr.route).slice(0, 2)]);
    kA.position.set(-13.6, 0, 0.9); kB.position.set(-14.5, 0, 0.8); kA.rotation.y = kB.rotation.y = 0; setShot(SHOT.platLocal);
    const stopX = -13.6 - t.userData.cars[2].position.x - (-2.0);
    rumble(6.5); const arr = arrive(t, stopX, 6.5); await wait(1.6); await b(); await arr; if (!ok()) return;
    await wait(0.4); chime(); await doors(t, -1, true, 1.4);
    const dX = doorX(t, 2, 1);
    await Promise.all([walkPath(kA, [[dX + 0.2, 0, 2.0], [dX + 0.2, 0, 3.6]], 1.4), wait(0.35).then(() => walkPath(kB, [[dX - 0.3, 0, 2.0], [dX - 0.3, 0, 3.5]], 1.4))]);
  }
  // level 4: the train is held in the station, and another one pulls in across the platform
  if (EV.hold && B.key === 'times') {
    await announce('Ladies and gentlemen, we are being held momentarily by the train dispatcher. Thank you for your patience.', 6); if (!ok()) return;
    const other = track === 'ex' ? 'lc' : 'ex', ot = B.trains[other], oside = -side;
    camTo(SHOT.platWide, 1.6); rumble(6); const ox = -13.6 - ot.userData.cars[2].position.x + 2.0; await arrive(ot, ox, 6); if (!ok()) return; chime(); await doors(ot, oside, true, 1.4);
    if (!G.events.some(e => e.kind === 'hold')) G.events.push({ kind: 'hold', title: 'The train was held' });
    const h = await ask(HOLD); if (!ok()) return;
    if (h.choice === 'switch') {
      leg(true, `Train held: changed to the ${T[other].route} across the platform`, h);
      const dX = doorX(ot, 2, 1), z0 = side > 0 ? -1.2 : 1.2, z1 = oside > 0 ? -3.6 : 3.6;
      await Promise.all([walkPath(kA, [[kA.position.x, 0, z0], [dX + 0.2, 0, -z0 * 0.2], [dX + 0.2, 0, z1]], 1.6), wait(0.3).then(() => walkPath(kB, [[kB.position.x, 0, z0], [dX - 0.3, 0, -z0 * 0.2], [dX - 0.3, 0, z1 * 0.97]], 1.6))]);
      if (!ok()) return; doors(t, side, false, 1.2); track = other; G.route = T[other].route; addMin(1);
    } else {
      leg(false, 'Train held: stayed on and waited', h, 6); doors(ot, oside, false, 1.2).then(() => depart(ot, 120, 6));
      const b = await dip('6 minutes later'); addMin(6, true); await b(); if (!ok()) return;
    }
  }
  announce('Stand clear of the closing doors, please.', 2.2);
  await wait(1.0); chime();
  await doorWipe(true, 0.7); cover = 'doors'; if (!ok()) return;
  return phaseRide(RIDES[rk[track]]);
}

// ---------- 5. the ride: where do we get off? ----------
function getOffD(R, S) {
  const d = { ...D.getOff, id: 'getOff_' + S.key, demo: S.demo, btn: [{ o: 'off', label: 'Get off at the next stop' }, { o: 'stay', label: 'Stay on' }],
    options: [{ ...D.getOff.options[0], label: `get off at the next stop, ${S.name}` }, D.getOff.options[1]],
    situation: `The players ride a ${R.route} train from ${R.from}. They want to get off at ${R.stops[R.stops.length - 1].name}${R.change ? ' to change trains' : ''}. The train is arriving at ${S.name}. They must decide together whether to get off at this stop or stay on. The doors will close soon.${S.xfer ? ' This stop also connects to the B, D, F, M at 42 St-Bryant Pk, which goes one stop down to 34 St-Herald Sq: getting off here to change is also a good plan.' : ''}` };
  return (D[d.id] = d);
}
async function phaseRide(R) {
  const RD = rideFor(R); rideCar = RD.car; rideCar.add(...rideKids);
  rideState.speed = 0; herald.position.x = 140; hsLight.intensity = 0;
  show(ride); setShot(SHOT.rideIn); setStage('station'); trip(5); stripShow(R);
  tween(4, k => (rideState.speed = 16 * k), easeIn); rumble(9);
  await uncover();
  const stops = R.stops, intro = R.route === 'S' ? 'This is the shuttle to Times Square.' : `This is ${R.bound || `a ${R.dest}–bound ${R.route} ${R.sub.toLowerCase()}`} train. The next stop is ${stops[0].say}.`;
  await announce(intro, 5.5); if (!ok()) return;
  await camTo(SHOT.rideKids, 2.0);
  let got = null, off = false, S = null;
  for (let i = 0; i < stops.length; i++) {
    S = stops[i]; const last = i === stops.length - 1; G.rideLast = last;
    got = null; let closeDoors; const doorsShut = new Promise(res => (closeDoors = res));
    const d = getOffD(R, S);
    const dec = S.last ? null : ask(d, { until: doorsShut }).then(r => (got = r));
    await Promise.race([dec || wait(4), wait(talk.mode === 'demo' ? (last ? 30 : 9) : 10)]); if (!ok()) return;
    // arrival: the tunnel slows, this station's wall slides in and stops
    announce(S.arrive, last ? 5.2 : 3.6);
    camTo(SHOT.rideIn, 1.6);
    windowStation(S); hsLight.intensity = 0; herald.position.x = 70; strip.to = i + 1; strip.rate = 0.55;
    await tween(5.5, k => { rideState.speed = 16 * (1 - k); herald.position.x = 70 * (1 - k) * (1 - k); hsLight.intensity = 12 * smooth(Math.min(1, k * 2)); }, k => k);
    if (!ok()) return;
    await wait(0.4); chime(); await doors(RD.train, -1, true, 1.4);
    if (S.last) { addMin(2); off = true; got = null; await wait(2.2); break; }   // the end of the line: everybody off
    d.btn[0].label = 'Get off here'; if (!got && !GD.prop) talk.ui.status(null);
    if (!got) {                                           // still undecided with the doors open: they have a few seconds
      vis('doors', true);
      for (let n = last ? 9 : 7; n > 0 && !got; n--) { $('doorsn').textContent = n; if (n <= 3) beep(880); await wait(1); }
      vis('doors', false); closeDoors(); await dec;
    } else closeDoors();
    if (!ok()) return;
    addMin(2);
    off = got.choice === 'off' && got.agreed;
    if (last) break;
    if (off && S.xfer) {                                  // a stop where another line also goes to Emma: change here
      leg(true, `Got off at ${S.name} to change to the ${HALLS[S.xfer].ways.find(w => w.ok).routes.join(' ')}`, got);
      vis('dock', false); await wait(0.3); await doorWipe(true, 0.6); cover = 'doors'; stripHide(); if (!ok()) return;
      return changeAt(S.xfer);
    }
    if (off) {                                            // off too early: wait for the next train here, or walk
      leg(false, `Got off too early, at ${S.name}`, got);
      const res = await phaseBetween(R, S, i); if (!ok()) return;
      if (res === 'walk') return { walked: true };
      off = false;
    }
    announce('Stand clear of the closing doors, please.', 2.2); chime(); await doors(RD.train, -1, false, 1.2);
    camTo(SHOT.rideKids, 1.6); strip.to = i + 1.8; strip.rate = 0.25; rumble(8);
    await tween(3, k => { rideState.speed = 16 * k; herald.position.x = -60 * k * k; }, k => k); herald.position.x = 140;
    await announce(`The next stop is ${stops[i + 1].say}.`, 3.4); if (!ok()) return;
  }
  if (off) {
    leg(true, R.change ? `Got off at ${S.name} to change trains` : `Got off at ${S.name}`, got);
    vis('dock', false); await wait(0.3); await doorWipe(true, 0.6); cover = 'doors'; stripHide(); if (!ok()) return;
    if (R.next) return changeAt(R.next);
    return { off: true, route: R.route };
  }
  // missed it: the doors close, the train goes on, and the paper map shows how far they went
  const far = R.over;
  leg(false, `Missed the stop and rode to ${far.name}`, got, far.cost);
  announce('Stand clear of the closing doors, please.', 2.2); chime(); await doors(RD.train, -1, false, 1.2);
  tween(3, k => { rideState.speed = 16 * k; herald.position.x = -60 * k * k; }, k => k); await wait(1.6);
  strip.to = stops.length + 0.5; strip.rate = 0.5; vis('dock', false); const b = await dip(); stripHide(); if (!ok()) return;
  show(mapScene); setStage('map'); const hp = MS.px2w(...R.at); setShot({ pos: [hp.x + 1.5, 9.5, hp.z + 8.5], look: [hp.x + 0.6, 0, hp.z + 1.2], fov: 30 });
  MS.pawns.forEach((p, i) => p.position.set(hp.x + (i ? 0.55 : 0), 0.03, hp.z + 0.5));
  await b(); emmaSays(R.change ? EMMA_B.missedChange : EMMA.missed);
  const path = [R.at, ...far.pts].map(([x, y]) => MS.px2w(x, y));
  const ride2 = (pts, sec) => tween(sec, k => { const f = k * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(f)), p = pts[i].clone().lerp(pts[i + 1], f - i); MS.pawns.forEach((pw, j) => pw.position.set(p.x + (j ? 0.55 : 0), 0.03, p.z + 0.5)); });
  await ride2(path, 2.6);
  $('badge').innerHTML = `<i>${R.route}</i>${esc(far.name)}<small>+${far.cost} min</small>`; vis('badge', true); addMin(far.cost, true);
  await wait(2.2); vis('badge', false); await ride2([...path].reverse(), 2.4); await wait(0.5);
  const [mx, my] = screenOf(hp.clone()); await wipe(true, mx, my, 0.55, S.name); cover = 'wipe';
  return { off: false, route: R.route };
}

// a change the level's plan does not list (5 Av to the B D F M): the hall, then its ride, then straight to Herald Sq
async function changeAt(hallKey) {
  const rk = await phaseHall(hallKey); if (!ok()) return;
  if (rk === 'walk') return { walked: true, done: true };
  const a = await phaseRide(RIDES[rk]); return a && { ...a, done: true };
}

// off too early: a real platform at that stop. Wait for the next train, or go up and walk the rest
async function phaseBetween(R, S, i) {
  vis('dock', false); await doorWipe(true, 0.6); stripHide(); if (!ok()) return;
  const B = stopBundle(S), lc = !EXPRESS.includes(R.route), z = lc ? 1.5 : -1.5;
  for (const t of Object.values(B.trains)) t.position.x = t.rotation.y ? 120 : -120;
  underground(B.sc, B.ST, true); show(B.sc); setStage('station'); B.sc.add(kA, kB);
  kA.position.set(-13.2, 0, z); kB.position.set(-14.1, 0, z * 1.08); kA.rotation.y = kB.rotation.y = lc ? Math.PI : 0;
  setShot(lc ? SHOT.platLocal : SHOT.platPOV); setClock(B.U, [{ r: R.route, d: R.dest, m: 5 }]); trip(5);
  await doorWipe(false, 0.6); if (!ok()) return;
  const walkMin = S.walk || 15;
  const d = { ...BETWEEN, situation: BETWEEN.situation.replace('which takes much longer', `which takes about ${walkMin} minutes`) + ` They are at ${S.name}.` };
  const r = await ask(d); if (!ok()) return;
  if (r.choice === 'walk') {
    leg(false, `Walked to Emma from ${S.name}`, r, walkMin);
    walkPath(kA, pathDown(0.42, [-13.6, -1.4]).reverse().slice(1), 1.8); walkPath(kB, pathDown(-0.42, [-14.5, -1.55]).reverse().slice(1), 1.8); await wait(2.0);
    const b = await dip(`${walkMin} minutes on foot`, 1.6); addMin(walkMin, true); cover = b; return 'walk';
  }
  leg(true, 'Waited for the next train', r, 5);
  const b = await dip('5 minutes later'); addMin(5, true); if (!ok()) return;
  show(ride); setStage('station'); setShot(SHOT.rideIn); stripShow(R); strip.k = strip.to = i + 1;
  await b(); return 'wait';
}

// ---------- a transfer hall: follow the right signs ----------
async function phaseHall(key) {
  const hk = HALLS[key], sc = hallScene(key), U = sc.userData.U, SH = sc.userData.SHOT;
  const out = key === 'gc' && !!EV.shuttleOut; if (U.notice) U.notice.visible = out;
  const d = hallFor(key, { shuttleOut: out }); if (out) G.events.push({ kind: 'shuttleOut', title: 'No shuttle today' });
  sc.add(kA, kB); kA.position.set(0.3, 0, 5.8); kB.position.set(1.2, 0, 6.1); kA.rotation.y = kB.rotation.y = Math.PI;
  const ex = U.extras; stroll(ex[0], [-6, 0, 3.5], [5.5, 0, -5.4], 1.2, RID, 1.0); stroll(ex[1], [6, 0, 4.2], [-5.5, 0, -2.6], 1.1, RID, 2.2); stroll(ex[2], [-1, 0, 6.8], [-4.6, 0, -6.2], 1.3, RID, 0.8);
  show(sc); setStage('station'); setShot(SH.hallWalk); trip(4);
  await uncover(); if (!ok()) return;
  await Promise.all([walkPath(kA, [[-0.3, 0, 2.2]], 1.5, { face: Math.PI }), walkPath(kB, [[0.7, 0, 2.5]], 1.5, { face: Math.PI })]); if (!ok()) return;
  await camTo(SH.hallIn, 1.6);
  for (;;) {
    const r = await ask(d); if (!ok()) return;
    const w = hk.ways.find(x => x.id === r.choice) || hk.ways[0], S = U.ways[w.id], name = `${w.routes ? w.routes.join(' ') + ' ' : ''}${w.text}`;
    const closed = w.id === 'shuttle' && out;
    gesture(kB, 'point', 1.0); await wait(0.4);
    const deep = S.stairs ? [S.deep[0], 2.6, S.deep[1]] : [S.deep[0], 0, S.deep[1]];
    const wA = walkPath(kA, [[S.mouth[0] - 0.3, 0, S.mouth[1] + 0.3], deep], 1.6), wB = wait(0.35).then(() => walkPath(kB, [[S.mouth[0] + 0.3, 0, S.mouth[1] + 0.6], deep], 1.6));
    if (w.walk) {                                         // up to the street and walk the rest: slow, but it gets there
      leg(false, `Went up at ${hk.name} and walked to Emma`, r, w.walk); await wait(2.4); if (!ok()) return;
      const b = await dip(`${w.walk} minutes on foot`, 1.6); addMin(w.walk, true); cover = b; return 'walk';
    }
    if (w.ok && !closed) {
      leg(true, `Followed the ${w.routes ? w.routes.join(' ') + ' train' : w.text} signs`, r); await wait(2.4); if (!ok()) return;
      const b = await dip('', 0.3); addMin(2); cover = b; return w.ride || null;
    }
    leg(false, closed ? 'Went to the shuttle: not running today' : `Followed the ${name} signs first`, r, 2);
    await wait(2.4); if (!ok()) return;
    const b = await dip(closed ? 'No shuttle today. The notice says: take the 7 to Times Sq.' : w.find, 2.6); if (!ok()) return;
    addMin(2, true); await Promise.all([wA, wB]);
    kA.position.set(-0.3, 0, 2.2); kB.position.set(0.7, 0, 2.5); kA.rotation.y = kB.rotation.y = Math.PI; setShot(SH.hallIn);
    await b(); if (!ok()) return;
  }
}

// ---------- 6. Herald Sq: pick the exit, up to the street. Then Emma ----------
async function phaseHerald(arr) {
  const moved = !!EV.emmaMoves && !arr.walked, closed = !!EV.exitClosed && !arr.walked;
  if (moved) G.events.push({ kind: 'emmaMoves', title: 'Emma moved to Koreatown' }); if (closed) G.events.push({ kind: 'exitClosed', title: 'The 34 St exit was closed' });
  const meetSet = on => { lostSet.visible = on; HU.pole.visible = !on; };
  if (arr.walked) {   // they walked from a stop on the way: straight to the corner
    show(heraldSc); setStage('station'); trip(6); meetSet(false); emma.visible = true;
    emma.position.set(21.4, SY, 2.4); emma.rotation.y = -Math.PI / 2;
    hA.position.set(13.0, SY, 1.4); hB.position.set(12.2, SY, 0.6); setShot(SHOT.hsStreet);
    const w1 = walkPath(hA, [[19.4, SY, 1.9]], 1.6, { face: Math.PI / 2 }), w2 = walkPath(hB, [[19.2, SY, 0.9]], 1.6, { face: Math.PI / 2 });
    await uncover(); await Promise.all([w1, w2]); if (!ok()) return;
    return meetEmma();
  }
  const route = arr.route, off = arr.off;
  const onTrain = off && route === 'Q', onR = off && route === 'R';
  hTrain.visible = onTrain; hrTrain.visible = onR; hrTrain.position.x = -13.6 + 2.0; hTrain.position.x = -13.6 + 2.0;
  show(heraldSc); setStage('station'); setShot(onR ? SHOT.hsOutR : SHOT.hsOut); trip(6); if (onTrain) doors(hTrain, 1, true, 0.01); if (onR) doors(hrTrain, -1, true, 0.01);
  const hx = doorX(hTrain, 2, 1);
  hA.position.set(hx + 0.2, 0, onTrain ? -3.5 : onR ? 3.5 : -1.2); hB.position.set(hx - 0.3, 0, onTrain ? -3.7 : onR ? 3.7 : -1.4); hA.rotation.y = hB.rotation.y = onR ? Math.PI : 0;
  emma.position.set(21.4, SY, 2.4); emma.rotation.y = -Math.PI / 2; emma.visible = true; meetSet(false);
  await uncover();
  await Promise.all([walkPath(hA, [[hx + 0.2, 0, onR ? 1.3 : -1.2], [-13.9, 0, 0.3]], 1.4, { face: 0 }), wait(0.3).then(() => walkPath(hB, [[hx - 0.3, 0, onR ? 1.5 : -1.4], [-12.9, 0, 0.1]], 1.4, { face: 0 }))]);
  if (!ok()) return;
  if (onTrain) doors(hTrain, 1, false, 1.4).then(() => depart(hTrain, 90, 7));
  if (onR) { await doors(hrTrain, -1, false, 1.2); depart(hrTrain, 90, 5).then(() => (hrTrain.visible = false)); await wait(3.4); if (!ok()) return; }   // the local pulls out before the camera looks across its track
  await camTo(LV === 5 ? SHOT.hsExits3 : SHOT.hsExits, 1.8);   // level 5 has a third exit further north: a wider view takes in all three
  if (moved) { await emmaSays(...EMMA_B.moved); if (!ok()) return; }
  const E = exitFor({ closed, moved });
  let ex;
  for (;;) {
    ex = await ask(E.exit); if (!ok()) return;
    if (!(closed && ex.choice === 'e34')) break;
    leg(false, 'Tried the 34 St exit: closed today', ex, 2); vis('dock', false);
    gesture(hA, 'point', 1.0); await Promise.all([walkPath(hA, [[-10.9, 0, 0.42]], 1.6), walkPath(hB, [[-11.0, 0, -0.5]], 1.6)]); if (!ok()) return;
    showToast('<b>Exit closed</b> · this exit is closed for repairs today.'); addMin(2, true); await wait(2.4);
    await Promise.all([walkPath(hA, [[-13.9, 0, 0.3]], 1.6, { face: 0 }), walkPath(hB, [[-12.9, 0, 0.1]], 1.6, { face: 0 })]); if (!ok()) return;
  }
  vis('dock', false);
  const south = ex.choice === 'e32';
  if (south) {     // the south exit comes up in Koreatown: right if Emma moved there, wrong if not
    if (moved) leg(true, 'Took the 32 St & 6 Av exit to Koreatown', ex); else leg(false, 'Took the 32 St & 6 Av exit', ex, 4);
    gesture(hB, 'point', 1.2); await wait(0.5);
    walkPath(hA, [[-21, 0, -0.5]], 1.7); walkPath(hB, [[-22, 0, -1.0]], 1.7); await wait(2.6);
    const b = await dip(); if (!ok()) return;
    emma.visible = moved; meetSet(true); hA.position.set(16.0, SY, 0.95); hB.position.set(15.2, SY, 0.2); setShot(SHOT.hsStreet);
    const w1 = walkPath(hA, [[19.4, SY, 1.9]], 1.5, { face: Math.PI / 2 }), w2 = walkPath(hB, [[19.2, SY, 0.9]], 1.5, { face: Math.PI / 2 });
    await b(); addMin(2); await Promise.all([w1, w2]);
    if (!moved) {
      hA.userData.look = 0.7; hB.userData.look = -0.7; await wait(1.0); hA.userData.look = -0.6; hB.userData.look = 0.6;
      await emmaSays(EMMA.lost); if (!ok()) return;
      hA.userData.look = hB.userData.look = 0;
      await ask(D.lost); if (!ok()) return; vis('dock', false);
      const b2 = await dip('4 minutes later'); addMin(4, true); emma.visible = true; meetSet(false); await b2();
    }
  } else {
    if (moved) leg(false, `Took the ${ex.choice === 'e35' ? '35' : '34'} St exit, but Emma had moved`, ex, 4); else leg(true, `Took the ${ex.choice === 'e35' ? '35' : '34'} St exit`, ex);
    gesture(hA, 'point', 1.2); await wait(0.5);
    if (moved) emma.visible = false;
    const pA = [[-10.8, 0, 0.42], [-2.4, MZ, 0.42], [1.6, MZ, 0.06], [4.6, MZ, 0.06], [9.4, MZ, 0.95], [16.6, SY, 0.95], [19.4, SY, 1.9]], pB = [[-10.8, 0, -0.42], [-2.4, MZ, -0.42], [1.6, MZ, -1.26], [4.6, MZ, -1.26], [9.4, MZ, 0.2], [16.6, SY, 0.2], [18.6, SY, 2.9]];
    if (ex.choice === 'e35') {   // the 35 St stairs are further north, past the closed ones: along the platform edge, then up
      await Promise.all([walkPath(hA, [[-12.6, 0, 1.75], [-5.6, 0, 1.75]], 1.7), wait(0.3).then(() => walkPath(hB, [[-13.0, 0, 2.0], [-6.4, 0, 2.0]], 1.7))]); if (!ok()) return;
      const b = await dip(); if (!ok()) return; hA.position.set(-2.4, MZ, 0.42); hB.position.set(-2.4, MZ, -0.42); pA.splice(0, 2); pB.splice(0, 2); setShot(SHOT.hsUp); await b();
    }
    const uA = walkPath(hA, pA, 1.5, { face: Math.PI / 2 });
    const uB = wait(0.45).then(() => walkPath(hB, pB, 1.5, { face: Math.PI / 2 }));
    if (ex.choice !== 'e35') { await wait(1.0); camTo(SHOT.hsUp, 3.0); await wait(4.2); } else await wait(1.2);
    camTo(SHOT.hsGates, 3.0);
    turnstile(HU, 0.06, hA, -1); turnstile(HU, -1.26, hB, -1);
    await until(() => hA.position.x > 12.5); camTo(SHOT.hsStreet, 2.6, ease, 1.5);
    await Promise.all([uA, uB]); addMin(2); if (!ok()) return;
    if (moved) {
      hA.userData.look = 0.7; hB.userData.look = -0.7; await wait(1.0); hA.userData.look = hB.userData.look = 0;
      await ask(LOST_M); if (!ok()) return; vis('dock', false);
      const b2 = await dip('4 minutes later'); addMin(4, true); emma.visible = true; meetSet(true); await b2();
    }
  }
  return meetEmma();
}
async function meetEmma() {
  await camTo(SHOT.hsMeet, 1.6);
  emma.rotation.y = Math.atan2(hA.position.x - emma.position.x, hA.position.z - emma.position.z); gesture(emma, 'wave', 2.2); await wait(0.4); gesture(hA, 'wave', 1.8); gesture(hB, 'wave', 1.6);
  trip(7); await wait(0.9); showToast(`<b>Emma</b> · “${G.min > MISSION.dueMin ? EMMA.meetLate : EMMA.meet}”`); await wait(2.6); if (!ok()) return;
  G.playing = false; G.seconds = Math.round(clock.t - G.t0);
  showTags(false); showRings(false); vis('top', false); showPhone(false);
  await camTo(SHOT.hsEnd, 3.2, ease, 3); await wait(0.6); showResult();
}

// =================== a drawn trip ===================
// The level is a rule; the trip (start, Emma's corner, surprises) is drawn from it. No step stores a right answer:
// every choice is judged by asking route.js how soon the pair can still reach Emma from where it leads.
const TOL = 4;
function meetOf() { return MEET[G.meet]; }   // a declaration: warm() can run while the module is still loading
function relearn() { const E = graph(CUT, WAITS); NET = { E, T: toEmma(E, meetOf().at) }; }
const best = n => NET.T.at(n);
const platN = (s, line, dir) => `plat:${s}:${line}:${dir}`;
const bestDir = (s, line) => (best(platN(s, line, 'down')) <= best(platN(s, line, 'up')) ? 'down' : 'up');
const evOf = (kind, f = () => true) => (TR.events || []).find(e => e.kind === kind && !e.done && f(e));
const fired = (e, title) => { e.done = true; G.events.push({ kind: e.kind, title }); };
// minutes of a choice against the best choice: ok when no more than TOL worse
const argmin = o => Object.entries(o).sort((a, b) => a[1] - b[1])[0][0];   // the best choice: tests and the demo use it
const verdict = (opts) => { const b = Math.min(...Object.values(opts)); return Object.fromEntries(Object.entries(opts).map(([k, m]) => [k, Number.isFinite(m) && m <= b + TOL])); };
function drawFor(n) {
  const code = Q.get('trip'); let t = null;
  if (code && +code[0] === n) t = drawTrip(n, code);
  for (let i = 0; !t && i < 10; i++) t = drawTrip(n);
  return t;
}
const tripCode = () => (TR ? TR.code : '');
// the platform where a line's trains are boarded, dressed for this trip
const platformOf = (s, line, dir, trap) => platformDef(s, line, dir, TRR, trap);
const trapAt = (s, line, dir) => { const t = (((TR || TRN) || {}).traps || []).find(x => x.kind === 'wrongTrain' && x.at === s); return t ? { dir, routes: t.routes } : null; };

async function runTrip() {
  RID = newRun(); WALKING.n = 0;
  LV = levelN(); G.level = LV;
  TR = TRN && TRN.level === LV && !Q.get('trip') ? TRN : drawFor(LV); TRN = null; warmFor = 0;
  if (!TR) { showToast('Could not plan a trip. Try another level.'); return; }
  TRR = rngT(TR.seed * 31 + 7); TR.events.forEach(e => (e.done = false));
  G.meet = TR.meet; CUT = { lines: [], routes: {} }; WAITS = {}; D.pay.best = 'tap';
  for (const e of TR.events) if (e.kind === 'lineOut') CUT.lines.push(e.line);   // known from the start: Emma warns them
  relearn();
  const L0 = TR.legs[0], S0 = L0.at, def0 = platformOf(S0, L0.line, bestDir(S0, L0.line), trapAt(S0, L0.line, L0.dir));
  keepOnly([def0.key]);
  const B0 = bundle(def0);
  parkTrains(B0); setClock(B0.U, B0.T.clock); underground(B0.sc, B0.ST, false);
  stroll(B0.U.extras[11], [-12.5, MZ, -5.2], [1.2, MZ, -5.6], 1.0, RID, 1.5); stroll(B0.U.extras[14], [-24, SY, 3.6], [4, SY, 3.9], 1.1, RID, 2); stroll(B0.U.extras[4], [18.5, 0, -1.3], [9.5, 0, 1.2], 0.9, RID, 4);
  setExplore(false); toggleMap(false);
  ['dock', 'pa', 'badge', 'hint', 'obj', 'phone', 'strip', 'cue', 'watch', 'doors', 'title', 'setup', 'result', 'report'].forEach(k => vis(k, false));
  $('wipe').style.opacity = 0; $('dip').style.opacity = 0; $('dwl').style.display = $('dwr').style.display = 'none'; cover = null;
  const slack = TR.slack + ((SLACK[opt.time] ?? SLACK.normal) - SLACK.normal);
  Object.assign(G, { min: MISSION.dueMin - Math.ceil(TR.best) - slack, legs: [], wrong: 0, events: [], steps: [], lateSent: false, route: L0.route, decision: null, playing: true, t0: clock.t, lastPA: '' }); guideClose(); stripHide(); G.goodEnd = G.min + Math.ceil(TR.best);   // the fastest way's arrival: the time score compares with it
  INK.strokes.length = 0; INK.redraw(); INK.zoomReset(); phonePin = false; showPhone(false); resetTalk(); $('msgs').innerHTML = ''; $('time').textContent = fmt(G.min); $('phonet').textContent = fmt(G.min).replace(/ [AP]M/, ''); idleCaption(); setKbWho('A');
  $('na').textContent = nm('A'); $('nb').textContent = nm('B'); $('meetAt').textContent = meetOf().corner;
  B0.sc.add(kA, kB);
  kA.position.set(0.6, SY, 1.6); kB.position.set(1.4, SY, 0.4); kA.rotation.y = kB.rotation.y = -Math.PI / 2;
  rideState.speed = 0; herald.position.x = 140; hsLight.intensity = 0;
  for (const o of Object.values(rides)) for (const s of [-1, 1]) doors(o.train, s, false, 0.01);
  MS.setStart(S0);

  setTimeout(() => { if (ok() && active.scene === mapScene) prewarm(B0); }, 700);   // while they read the map
  await phaseMapT(S0); if (!ok()) return;
  let B = await phaseStreet(B0, entryOf(B0)); if (!ok()) return;
  let at = await phasePlatformT(B, 'gates'); if (!ok()) return;
  // after each ride: a hall, the platform between, or the way out. Until they are with Emma
  for (let guard = 0; guard < 12 && at && !at.done; guard++) { at = await afterOff(at); if (!ok()) return; }
  window.__done = true;
}

// ---------- 1. the paper map ----------
async function phaseMapT(S0) {
  const M = meetOf(), md = mapD(S0, G.meet); md.best = md.options.filter(o => o.ok).sort((a, b) => a.walk - b.walk)[0]?.id;
  const out = TR.events.find(e => e.kind === 'lineOut');
  const intro = [`Hi! I'm at ${M.addr}.`, `It's the corner of ${M.corner}.${out ? ` Heads up: ${LINES[out.line].shuttle ? 'the shuttle is' : `the ${LINES[out.line].routes.join(' ')} is`} not running today.` : ''} See you at 3:00!`];
  if (out) fired(out, `No ${LINES[out.line].shuttle ? 'shuttle' : LINES[out.line].routes.join(' ') + ' trains'} today`);
  show(mapScene); setShot(MS.SHOT.wide); setStage('map'); trip(1); vis('top', true);
  MS.setFold(1, 1.6); await wait(0.35); if (!ok()) return;
  [...MS.pawns, MS.ring].forEach(o => (o.visible = false));
  await tween(1.7, k => MS.setFold(1 - k, 1.6 * (1 - k) * (1 - k)), easeOut); MS.setFold(0, 0);
  [...MS.pawns, MS.ring].forEach(o => (o.visible = true)); await tween(0.4, k => { MS.pawns.forEach(p => p.scale.setScalar(1.9 * k)); MS.ring.scale.setScalar(k); }, k => 1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2));
  phonePin = true; await emmaSays(...intro); if (!ok()) return;
  for (;;) {
    const r = await ask(md); if (!ok()) return;
    const o = md.options.find(x => x.id === r.choice) || md.options[0];
    if (o.ok) { leg(true, `Picked ${o.label} on the map`, r); G.goal = o.id; break; }
    leg(false, `First idea: ${o.label}`, r, 1);
    await emmaSays(emmaFar(o.id, G.meet)); addMin(1, true); if (!ok()) return;
  }
  phonePin = false; phoneHide = clock.t + 3;
  vis('dock', false);
  await camTo(MS.SHOT.start, 1.3); await wait(0.3); await camTo(MS.SHOT.dive, 0.9, easeIn);
  const [cx, cy] = screenOf(MS.tW.clone()); await wipe(true, cx, cy, 0.55, STATIONS[S0].name);
}

// ---------- 2. which entrance: judged; the other one may be fine too (another line that also gets there) ----------
function entryOf(B) {
  const s = B.def, O = s.other;
  const main = best(platN(s.st, s.line, s.main)) + 0;
  const oth = O.st ? (O.dir ? best(platN(O.st, O.line, O.dir)) : Math.min(best(platN(O.st, O.line, 'down')), best(platN(O.st, O.line, 'up')))) + (O.st === s.st || STATIONS[O.st].cx === STATIONS[s.st].cx ? 1 : walkMin([STATIONS[O.st].x, STATIONS[O.st].y], [STATIONS[s.st].x, STATIONS[s.st].y])) : Infinity;
  const sw = O.st && !O.only ? O : null, e = entranceD(B); e.best = sw && oth < main ? 'other' : 'main'; entranceBackD(B).best = 'back';
  return { entrance: e, back: D['entranceBack_' + s.key], ok: verdict({ main, other: sw ? oth : Infinity }), switchTo: sw };
}

// ---------- 3/4. stairs, the platform, which train. Then the ride ----------
async function phasePlatformT(B, from) {
  const s = B.def, T = B.T, S = { stairs: stairsD(B), wrong: wrongPlatformD(B) }; S.stairs.best = 'main'; S.wrong.best = 'back'; D.pay.best = 'tap';
  setClock(B.U, T.clock);
  const dly = evOf('delay', e => e.at === s.st && e.line === s.line && e.dir === s.main);
  let stFrom = from, track = null, r;
  for (;;) {
    await phaseStairs(B, S, stFrom); if (!ok()) return;
    for (;;) {
      const waitOf = q => (T.clock.find(c => c.r === T[q].route) || { m: WAIT }).m;
      const td = trainD(B); td.best = T.ex.route === T.lc.route ? 'lc' : argmin({ ex: T.ex.pass ? Infinity : best(`train:${s.st}:${T.ex.route}:${s.main}`) + waitOf('ex'), lc: best(`train:${s.st}:${T.lc.route}:${s.main}`) + waitOf('lc') });
      r = await ask(td); if (!ok()) return;
      if (r.choice === 'back') break;
      track = r.choice === 'ex' ? 'ex' : 'lc';
      if (track === 'ex' && T.ex.pass) {   // an express that does not stop here roars through
        leg(false, `Waited for the ${T.ex.route} express. It does not stop at ${s.name}`, r, 2);
        await camTo(SHOT.platPOV, 1.4); const t = B.trains.ex; rumble(4); t.position.x = -140;
        await tween(3.2, k => (t.position.x = -140 + 290 * k), k => k); t.position.x = -120;
        showToast(`The <b>${T.ex.route}</b> went straight through. It does not stop at ${esc(s.name)}.`); addMin(2, true); await wait(2.0); if (!ok()) return;
        await camTo(SHOT.platWide, 1.2); track = null; continue;
      }
      break;
    }
    if (r.choice === 'back') { leg(true, 'Went back upstairs to read the signs again', r, 1); addMin(1); stFrom = 'platform'; continue; }
    // the train they want is delayed: wait for it, or take another that also gets there
    const other = track === 'ex' ? 'lc' : 'ex';
    if (dly && T[track].route === dly.route && T[other].route !== T[track].route && dly.alt.includes(T[other].route) && !T[other].pass) {
      leg(true, `Chose the ${T[track].route}`, r);
      chime(); WAITS[`${platN(s.st, s.line, s.main)}|${dly.route}`] = 12; relearn();
      T.clock = [{ r: T[other].route, d: T[other].dest, m: 4 }, { r: T[track].route, d: T[track].dest, m: 12, late: true }]; setClock(B.U, T.clock);
      fired(dly, `The ${dly.route} was delayed`);
      await announce(SAY.delayed(s.main, dly.route), 6); if (!ok()) return;
      const qd = trainD(B, dly.route); qd.best = other; const q = await ask(qd); if (!ok()) return;
      if (q.choice === other) { leg(true, `${dly.route} delayed: switched to the ${T[other].route}`, q); track = other; }
      else { leg(false, `${dly.route} delayed: waited 12 minutes for it`, q, 10); const b = await dip('12 minutes later'); addMin(10, true); T.clock = [{ r: T[track].route, d: T[track].dest, m: 2 }]; setClock(B.U, T.clock); await b(); }
    } else {
      const v = verdict({ ex: T.ex.pass ? Infinity : best(`train:${s.st}:${T.ex.route}:${s.main}`), lc: best(`train:${s.st}:${T.lc.route}:${s.main}`) });
      leg(v[track], LINES[s.line].shuttle ? 'Chose the shuttle' : `Chose the ${T[track].route} ${T[track].sub.toLowerCase()}`, r);
    }
    break;
  }
  const tr = T[track], t = B.trains[track], side = track === 'ex' ? 1 : -1;
  G.route = tr.route; vis('dock', false);
  const due = (T.clock.find(c => c.r === tr.route) || { m: 3 }).m;
  t.userData.route = tr.route;
  if (track === 'ex') {
    tween(8, k => B.U.drawClock(k * 60), k => k);
    await camTo(SHOT.platPOV, 1.8); rumble(6.5);
    const stopX = -13.6 - t.userData.cars[2].position.x - (-2.0);
    await wait(1.5); await arrive(t, stopX, 6.5); if (!ok()) return;
    addMin(Math.min(2, due)); await wait(0.4); chime(); await doors(t, 1, true, 1.4);
    const dX = doorX(t, 2, 1); camTo(SHOT.board, 1.8);
    await Promise.all([walkPath(kA, [[dX + 0.2, 0, -2.0], [dX + 0.2, 0, -3.6]], 1.4), wait(0.35).then(() => walkPath(kB, [[dX - 0.3, 0, -2.0], [dX - 0.3, 0, -3.5]], 1.4))]);
  } else {
    const b = await dip(`${due} minutes later`); addMin(due); setClock(B.U, [{ r: tr.route, d: tr.dest, m: 0 }]);
    kA.position.set(-13.6, 0, 0.9); kB.position.set(-14.5, 0, 0.8); kA.rotation.y = kB.rotation.y = 0; setShot(SHOT.platLocal);
    const stopX = -13.6 - t.userData.cars[2].position.x - (-2.0);
    rumble(6.5); const arr = arrive(t, stopX, 6.5); await wait(1.6); await b(); await arr; if (!ok()) return;
    await wait(0.4); chime(); await doors(t, -1, true, 1.4);
    const dX = doorX(t, 2, 1);
    await Promise.all([walkPath(kA, [[dX + 0.2, 0, 2.0], [dX + 0.2, 0, 3.6]], 1.4), wait(0.35).then(() => walkPath(kB, [[dX - 0.3, 0, 2.0], [dX - 0.3, 0, 3.5]], 1.4))]);
  }
  // held in the station, and another train that also gets there pulls in across the platform
  const hold = evOf('hold', e => e.line === s.line && e.dir === s.main && e.route === tr.route);
  const ot = track === 'ex' ? 'lc' : 'ex';
  if (hold && hold.alt.includes(T[ot].route) && !T[ot].pass) {
    fired(hold, 'The train was held');
    await announce(SAY.HOLD, 6); if (!ok()) return;
    const o = B.trains[ot], oside = -side;
    camTo(SHOT.platWide, 1.6); rumble(6); const ox = -13.6 - o.userData.cars[2].position.x + 2.0; await arrive(o, ox, 6); if (!ok()) return; chime(); await doors(o, oside, true, 1.4);
    const h = await ask({ ...HOLD, best: 'switch', id: 'hold_' + s.key, situation: `The players are on ${aTrain(tr.route, tr.dest, tr.sub, s.line)} at ${s.name} with the doors open. An announcement says the train is being held in the station. Across the platform ${aTrain(T[ot].route, T[ot].dest, T[ot].sub, s.line)} has arrived. They can stay and wait, or change to the train across the platform.` }); if (!ok()) return;
    if (h.choice === 'switch') {
      leg(true, `Train held: changed to the ${T[ot].route} across the platform`, h);
      const dX = doorX(o, 2, 1), z0 = side > 0 ? -1.2 : 1.2, z1 = oside > 0 ? -3.6 : 3.6;
      await Promise.all([walkPath(kA, [[kA.position.x, 0, z0], [dX + 0.2, 0, -z0 * 0.2], [dX + 0.2, 0, z1]], 1.6), wait(0.3).then(() => walkPath(kB, [[kB.position.x, 0, z0], [dX - 0.3, 0, -z0 * 0.2], [dX - 0.3, 0, z1 * 0.97]], 1.6))]);
      if (!ok()) return; doors(t, side, false, 1.2); track = ot; G.route = T[ot].route; addMin(1);
    } else {
      leg(false, 'Train held: stayed on and waited', h, 6); doors(o, oside, false, 1.2).then(() => depart(o, 120, 6));
      const b = await dip('6 minutes later'); addMin(6, true); await b(); if (!ok()) return;
    }
  }
  announce(SAY.CLOSING, 2.2);
  await wait(1.0); chime();
  await doorWipe(true, 0.7); cover = 'doors'; if (!ok()) return;
  return phaseRideT({ line: s.line, route: T[track].route, dir: s.main, from: s.st, sub: T[track].sub, dest: T[track].dest });
}

// ---------- 5. the ride: every stop is a choice, judged when the train gets there ----------
const hex = n => '#' + n.toString(16).padStart(6, '0');
function stopOf(k, line, route, last) {
  const S = STATIONS[k];
  return { key: k, name: S.name, say: S.say, arrive: SAY.arrive(k, route, last), plate: S.name.toUpperCase(), wall: S.all ? '#efe9dc' : '#e9e3d3', band: hex(LINES[line].band), ink: '#f6eed6', crowd: S.all, off: S.off };
}
async function phaseRideT(R0) {
  const { line, route, dir } = R0;
  const cutEv = evOf('cut', e => e.route === route && e.dir === dir);
  const realCut = cutEv ? { ...CUT, routes: { ...CUT.routes, [route]: { at: cutEv.at, dir } } } : CUT;   // this train ends there
  const seq = runOf(line, route, dir, realCut), i0 = seq.indexOf(R0.from);
  let stops = seq.slice(i0 + 1); const firstOff = stops.findIndex(k => STATIONS[k].off);
  const edge = firstOff >= 0; if (edge) stops = stops.slice(0, firstOff);   // the map's last station: Emma stops them there (they never ride off the map)
  if (!stops.length) {   // boarded toward the edge at the edge itself: off again at once
    await uncover(); await emmaSays(`Wait, that train leaves my map! Get off and go back the other way.`); leg(false, `Got on a train leaving the map at ${STATIONS[R0.from].name}`, null, 2); addMin(2, true);
    return { at: R0.from, line, dir, route };
  }
  const endsHere = k => k === seq[seq.length - 1];   // the end of the line, or where this train ends early
  const R = { route, dest: R0.dest, sub: R0.sub, line, dir, from: STATIONS[R0.from].name, corner: meetOf().corner,
    fromKey: R0.from, list: [STATIONS[R0.from].name, ...stops.map(k => STATIONS[k].name)], stops: stops.map(k => stopOf(k, line, route, endsHere(k))) };
  const RD = rideFor(R); rideCar = RD.car; rideCar.add(...rideKids);
  rideState.speed = 0; herald.position.x = 140; hsLight.intensity = 0;
  show(ride); setShot(SHOT.rideIn); setStage('station'); trip(5); stripShow(R);
  tween(4, k => (rideState.speed = 16 * k), easeIn); rumble(9);
  await uncover();
  await announce(SAY.intro(route, line, dir, stops[0]), 5.5); if (!ok()) return;
  await camTo(SHOT.rideKids, 2.0);
  let prev = R0.from, stayedPast = false;
  for (let i = 0; i < stops.length; i++) {
    const k = stops[i], S = R.stops[i], last = i === stops.length - 1, end = endsHere(k) || last;
    const trainN = `train:${k}:${route}:${dir}`, offM = best(platN(k, line, dir)) + 0.5, stayM = end ? Infinity : best(`train:${stops[i + 1]}:${route}:${dir}`) + rideMin(k, stops[i + 1]);
    const v = verdict({ off: offM, stay: stayM });
    let got = null, closeDoors; const doorsShut = new Promise(res => (closeDoors = res));
    const d = getOffT(R, k, i); d.best = offM <= stayM ? 'off' : 'stay';
    const dec = end ? null : ask(d, { until: doorsShut }).then(x => (got = x));
    await Promise.race([dec || wait(4), wait(talk.mode === 'demo' ? 12 : 10)]); if (!ok()) return;
    announce(S.arrive, end ? 5.2 : 3.6);
    camTo(SHOT.rideIn, 1.6);
    windowStation(S); hsLight.intensity = 0; herald.position.x = 70; strip.to = i + 1; strip.rate = 0.55;
    await tween(5.5, k2 => { rideState.speed = 16 * (1 - k2); herald.position.x = 70 * (1 - k2) * (1 - k2); hsLight.intensity = 12 * smooth(Math.min(1, k2 * 2)); }, k2 => k2);
    if (!ok()) return;
    addMin(rideMin(prev, k)); prev = k;
    await wait(0.4); chime(); await doors(RD.train, -1, true, 1.4);
    if (end) {   // the end of the line, a train that ends early, or the edge of the map: everybody off
      if (cutEv && k === cutEv.at) { fired(cutEv, `The ${route} ended early at ${S.name}`); Object.assign(WAITS, cutEv.waits); relearn(); leg(true, `Last stop for this train: off at ${S.name}`, null); }
      else if (edge && last && !v.off) {   // the edge of the map: a game rule, Emma calls them back
        leg(false, `Rode to the edge of the map, at ${S.name}`, null, 2); addMin(2, true);
        await emmaSays(`Stop! ${S.name} is already the edge of my map. You went too far.`, 'Get off there and come back!'); if (!ok()) return;
      }
      else leg(v.off, `Got off at ${S.name}`, null);
      await wait(2.2); vis('dock', false); await doorWipe(true, 0.6); cover = 'doors'; stripHide();
      return { at: k, line, dir, route, cut: !!(cutEv && cutEv.done) };
    }
    d.btn[0].label = 'Get off here'; if (!got && !GD.prop) talk.ui.status(null);
    if (!got) {
      vis('doors', true);
      for (let n = 7; n > 0 && !got; n--) { $('doorsn').textContent = n; if (n <= 3) beep(880); await wait(1); }
      vis('doors', false); closeDoors(); await dec;
    } else closeDoors();
    if (!ok()) return;
    if (got.choice === 'off' && got.agreed) {
      leg(v.off, v.off ? `Got off at ${S.name}` : `Got off at ${S.name}: not the best stop`, got);
      vis('dock', false); await wait(0.3); await doorWipe(true, 0.6); cover = 'doors'; stripHide(); if (!ok()) return;
      return { at: k, line, dir, route };
    }
    if (!v.stay && !stayedPast) { stayedPast = true; leg(false, `Stayed on past ${S.name}`, got); }
    announce(SAY.CLOSING, 2.2); chime(); await doors(RD.train, -1, false, 1.2);
    camTo(SHOT.rideKids, 1.6); strip.to = i + 1.8; strip.rate = 0.25; rumble(8);
    await tween(3, k2 => { rideState.speed = 16 * k2; herald.position.x = -60 * k2 * k2; }, k2 => k2); herald.position.x = 140;
    await announce(SAY.next(stops[i + 1]), 3.4); if (!ok()) return;
  }
}

// ---------- off the train: a transfer hall, the platform between, or out to the street ----------
async function afterOff(a) {
  const { at, line, dir } = a, S = STATIONS[at];
  const others = complexOf(at).some(k => linesAt(k).some(l => !(k === at && l.line === line)));
  const here = best(platN(at, line, dir)), exitM = best(`street:${at}`) + 1;
  if (others && !S.off) return phaseHallT(at, line, dir, a.cut ? a.route : null);
  if (exitM <= here + TOL && !S.off) return phaseArrive(at, a);
  return phaseBetweenT(a);
}
const hallBuilt = {};
function hallSceneOf(H) {
  if (!hallBuilt[H.key]) { const sc = buildHall(H); explore.hotspots.push(...sc.userData.U.hot.map(h => ({ ...h, scene: sc }))); hallBuilt[H.key] = sc; }
  return hallBuilt[H.key];
}
async function phaseHallT(at, line, dir, waitRoute) {
  const H = hallDef(at, line, waitRoute), wKey = waitRoute && `${platN(at, line, dir)}|${waitRoute}`;
  const out = H.ways.find(w => w.line && CUT.lines.includes(w.line));
  if (out) Object.assign(H, { noticeAt: out.id, noticeText: { lines: ['No', LINES[out.line].shuttle ? 'S Shuttle' : `${LINES[out.line].routes.join(' ')} trains`, 'today'], sub: ['Service change', 'Use another line'], label: `no ${LINES[out.line].shuttle ? 'shuttle' : out.routes.join(' ') + ' trains'} today` } });
  const sc = hallSceneOf(H), U = sc.userData.U, SH = sc.userData.SHOT;
  if (U.notice) U.notice.visible = !!out;
  const costOf = w => w.wait ? best(`train:${at}:${waitRoute}:${dir}`) + (WAITS[wKey] ?? 5) : w.exit ? best(`street:${at}`) + 1 : (CUT.lines.includes(w.line) ? Infinity : Math.min(best(platN(w.st, w.line, 'down')), best(platN(w.st, w.line, 'up'))) + xferMin(at, w.st));
  const hc = Object.fromEntries(H.ways.map(w => [w.id, costOf(w)])), v = verdict(hc);
  const d = hallD(H, out ? `A yellow notice by the ${out.routes.join(' ')} way says there is no service today.` : ''); d.best = argmin(hc);
  sc.add(kA, kB); kA.position.set(0.3, 0, 5.8); kB.position.set(1.2, 0, 6.1); kA.rotation.y = kB.rotation.y = Math.PI;
  const ex = U.extras; stroll(ex[0], [-6, 0, 3.5], [5.5, 0, -5.4], 1.2, RID, 1.0); stroll(ex[1], [6, 0, 4.2], [-5.5, 0, -2.6], 1.1, RID, 2.2); stroll(ex[2], [-1, 0, 6.8], [-4.6, 0, -6.2], 1.3, RID, 0.8);
  show(sc); setStage('station'); setShot(SH.hallWalk); trip(4);
  await uncover(); if (!ok()) return;
  await Promise.all([walkPath(kA, [[-0.3, 0, 2.2]], 1.5, { face: Math.PI }), walkPath(kB, [[0.7, 0, 2.5]], 1.5, { face: Math.PI })]); if (!ok()) return;
  await camTo(SH.hallIn, 1.6);
  for (;;) {
    const r = await ask(d); if (!ok()) return;
    const w = H.ways.find(x => x.id === r.choice) || H.ways[0], P = U.ways[w.id], name = `${w.routes ? w.routes.join(' ') + ' ' : ''}${w.text}`;
    const closed = w.line && CUT.lines.includes(w.line);
    gesture(kB, 'point', 1.0); await wait(0.4);
    const deep = P.stairs ? [P.deep[0], 2.6, P.deep[1]] : [P.deep[0], 0, P.deep[1]];
    const wA = walkPath(kA, [[P.mouth[0] - 0.3, 0, P.mouth[1] + 0.3], deep], 1.6), wB = wait(0.35).then(() => walkPath(kB, [[P.mouth[0] + 0.3, 0, P.mouth[1] + 0.6], deep], 1.6));
    if (closed) {
      leg(false, `Went to the ${name}: not running today`, r, 2); await wait(2.4); if (!ok()) return;
      const b = await dip('No service today. Read the notice.', 2.6); if (!ok()) return;
      addMin(2, true); await Promise.all([wA, wB]);
      kA.position.set(-0.3, 0, 2.2); kB.position.set(0.7, 0, 2.5); kA.rotation.y = kB.rotation.y = Math.PI; setShot(SH.hallIn);
      await b(); if (!ok()) return; continue;
    }
    leg(v[w.id], w.exit ? `Went up to the street at ${H.name}` : `Followed the ${w.routes ? w.routes.join(' ') + ' train' : w.text} signs`, r);
    await wait(2.4); if (!ok()) return;
    const b = await dip('', 0.3); cover = b; if (!ok()) return;
    if (w.exit) { addMin(1); return phaseArrive(at, { at, line, dir }); }
    if (w.wait) {   // back down to the same platform for the next train of this route
      const m = WAITS[wKey] ?? 5; delete WAITS[wKey]; relearn(); addMin(m, true); showToast(`<b>${m} minutes later</b> · the next ${waitRoute} is here.`);
      const B0 = bundle(platformOf(at, line, dir, null)), tr = [B0.T.ex, B0.T.lc].find(x => x.route === waitRoute) || B0.T.lc;
      return phaseRideT({ line, route: waitRoute, dir, from: at, sub: tr.sub, dest: tr.dest });
    }
    addMin(xferMin(at, w.st));
    const d2 = bestDir(w.st, w.line);
    const B = bundle(platformOf(w.st, w.line, d2, trapAt(w.st, w.line, d2)));
    parkTrains(B); setClock(B.U, B.T.clock);
    return phasePlatformT(B, 'hall');
  }
}
// off at a stop that is not where they wanted: wait for the next train, ride back, or walk
async function phaseBetweenT(a) {
  const { at, line, dir, route } = a, S = STATIONS[at];
  const walk = footTo(at), back = dir === 'down' ? 'up' : 'down';
  const wMin = WAITS[`${platN(at, line, dir)}|${route}`] ?? 5;
  const bc = { wait: best(`train:${at}:${route}:${dir}`) + wMin, back: best(platN(at, line, back)) + 2, walk: walk + 1 }, v = verdict(bc);
  const B = bundle(platformOf(at, line, dir, null)); parkTrains(B);
  underground(B.sc, B.ST, true); show(B.sc); setStage('station'); B.sc.add(kA, kB);
  const lc = !LINES[line].route[route]?.ex, z = lc ? 1.5 : -1.5;
  kA.position.set(-13.2, 0, z); kB.position.set(-14.1, 0, z * 1.08); kA.rotation.y = kB.rotation.y = lc ? Math.PI : 0;
  setShot(lc ? SHOT.platLocal : SHOT.platPOV); setClock(B.U, [{ r: route, d: B.T.lc.dest, m: wMin }]); trip(5);
  await uncover(); if (!ok()) return;
  const backTo = runOf(line, B.T.upLc.route, back).find(k => !STATIONS[k].off && k !== at);
  const bd = betweenD(at, line, walk, backTo, wMin); bd.best = argmin(bc); const r = await ask(bd); if (!ok()) return;
  const ch = r.choice in v ? r.choice : 'wait';
  leg(v[ch], ch === 'walk' ? `Walked to Emma from ${S.name}` : ch === 'back' ? `Crossed over at ${S.name} to ride back` : `Waited at ${S.name} for the next train`, r);
  if (ch === 'walk') {
    walkPath(kA, pathDown(0.42, [-13.6, -1.4]).reverse().slice(1), 1.8); walkPath(kB, pathDown(-0.42, [-14.5, -1.55]).reverse().slice(1), 1.8); await wait(2.0);
    const m = Math.round(walk); const b = await dip(`${m} minutes on foot`, 1.6); addMin(m, true); cover = b;
    return phaseArrive(at, { ...a, walked: true });
  }
  if (ch === 'back') {
    const b = await dip('Over to the other platform', 1.0); addMin(2, true); cover = b;
    const B2 = bundle(platformOf(at, line, back, null)); parkTrains(B2); setClock(B2.U, B2.T.clock);
    return phasePlatformT(B2, 'cross');
  }
  const b = await dip(`${wMin} minutes later`); addMin(wMin, true); cover = b; if (!ok()) return;
  delete WAITS[`${platN(at, line, dir)}|${route}`]; relearn();
  const T = B.T, tr = [T.ex, T.lc].find(x => x.route === route) || T.lc;
  return phaseRideT({ line, route, dir, from: at, sub: tr.sub, dest: tr.dest });
}

// ---------- 6. the last station: pick the exit, up to the street. Then Emma ----------
const EXIT_X = [-12.2, -21.5, -5.4];
let arrivalAt = null;
function arrivalFor(st, line) {
  const S = STATIONS[st], k = `${st}|${line}`;
  if (arrivalAt === k) return;
  if (heraldSc) explore.hotspots = explore.hotspots.filter(h => h.scene !== heraldSc);
  const corner = (S.ex[0][0] || '').replace(/^[WE] /, '').split(' & ');
  heraldReady = false;
  buildArrival({ band: LINES[line].band, name: S.name, mosaic: S.name.replace(/–.*$/, '').toUpperCase(), seed: 40 + st.length, routes: linesAt(st).find(l => l.line === line)?.routes,
    expressNext: '', localStops: '', other: { label: S.name, routes: linesAt(st).find(l => l.line === line)?.routes || [], only: 'Other direction' }, streets: corner.length > 1 ? corner : [S.name, ''],
    exits: S.ex.slice(0, 3).map(([t], i) => ({ x: EXIT_X[i], text: t, sub: i === 1 ? 'Other end of the platform' : 'This end of the platform', arrow: i === 1 ? 'left' : 'up' })) });
  heraldSc.add(hTrain, hrTrain, hA, hB, emma);
  heraldSc.userData.people = [hA, hB, emma, ...HU.extras];
  explore.hotspots.push(...HU.hot.map(h => ({ ...h, scene: heraldSc }))); heraldReady = true;
  capShadows(heraldSc); arrivalAt = k;
}
function arrivalTrain(route, line, dir) {
  const R = LINES[line].route[route], ex = !!R.ex && LINES[line].routes.some(q => !LINES[line].route[q].ex);
  const t = ex ? hTrain : hrTrain; const old = t;
  const nt = train({ route, dest: R.to[dir === 'down' ? 0 : 1], sub: ex ? 'Express' : 'Local', cars: 5 });
  nt.position.set(-13.6 + 2.0, 0, ex ? L.trk.dtExpress : L.trk.dtLocal); lean(nt, ex); clipTrain(nt);
  old.parent?.remove(old); heraldSc.add(nt);
  if (ex) hTrain = nt; else hrTrain = nt;
  return { t: nt, ex };
}
// minutes on foot from a station to Emma: from its best exit, or (a station past the map edge has no exits drawn) from the station itself
const footTo = at => (STATIONS[at].ex ? exitWalk(at, meetOf().at).m : walkMin([STATIONS[at].x, STATIONS[at].y], meetOf().at));
async function phaseArrive(at, a) {
  // on foot they come round Emma's own corner: show the street of the station nearest her, not the one they left
  if (a.walked) { const near = Object.values(STATIONS).filter(s => !s.off && s.ex).sort((x, y) => exitWalk(x.key, meetOf().at).m - exitWalk(y.key, meetOf().at).m)[0].key; at = near; a = { ...a, line: linesAt(near)[0].line, dir: 'down' }; }
  const S = STATIONS[at];
  arrivalFor(at, a.line);
  // Emma moved: she says so before they choose an exit, and the judge now measures to her new corner
  const mv = evOf('emmaMoves');
  if (mv) { fired(mv, `Emma moved to ${MEET[mv.to].corner}`); G.meet = mv.to; relearn(); $('meetAt').textContent = meetOf().corner; }
  const M = meetOf();
  const walks = S.ex.slice(0, 3).map(([t, p]) => walkMin(p, M.at));
  const cl = !a.walked && evOf('exitClosed', e => e.at === at);
  const closedI = cl ? walks.indexOf(Math.min(...walks)) : -1;
  if (cl) fired(cl, `The ${S.ex[closedI][0]} exit was closed`);
  const okW = Math.min(...walks.filter((w, i) => i !== closedI)), v = walks.map((w, i) => i !== closedI && w <= okW + 2);
  closedTag.parent?.remove(closedTag); closedTag.visible = barrier.visible = closedI >= 0;
  if (closedI >= 0) { HU.exitSigns[closedI].add(closedTag); barrier.position.x = EXIT_X[closedI] + 2.0; }
  const LN = LINES[a.line], rs = (linesAt(at).find(l => l.line === a.line) || { routes: LN.routes }).routes;
  setClock(HU, rs.slice(0, 3).map((q, i) => ({ r: q, d: LN.route[q].to[a.dir === 'up' ? 1 : 0], m: 2 + i * 3 })));   // this line's trains on the clock
  const meetSet = on => { lostSet.visible = on; HU.pole.visible = !on; };
  emma.position.set(21.4, SY, 2.4); emma.rotation.y = -Math.PI / 2; emma.visible = true; meetSet(false);
  hTrain.visible = hrTrain.visible = false;
  if (a.walked) {   // they walked from a stop on the way: straight to Emma's corner
    show(heraldSc); setStage('station'); trip(6);
    hA.position.set(13.0, SY, 1.4); hB.position.set(12.2, SY, 0.6); setShot(SHOT.hsStreet);
    const w1 = walkPath(hA, [[19.4, SY, 1.9]], 1.6, { face: Math.PI / 2 }), w2 = walkPath(hB, [[19.2, SY, 0.9]], 1.6, { face: Math.PI / 2 });
    await uncover(); await Promise.all([w1, w2]); if (!ok()) return;
    await meetEmma(); return { done: true };
  }
  const fromTrain = !!a.route && cover === 'doors';
  let onEx = false, onLc = false;
  if (fromTrain) { const { t, ex } = arrivalTrain(a.route, a.line, a.dir); t.visible = true; onEx = ex; onLc = !ex; doors(t, ex ? 1 : -1, true, 0.01); }
  show(heraldSc); setStage('station'); setShot(onLc ? SHOT.hsOutR : SHOT.hsOut); trip(6);
  const hx = doorX(hTrain, 2, 1);
  hA.position.set(hx + 0.2, 0, onEx ? -3.5 : onLc ? 3.5 : -1.2); hB.position.set(hx - 0.3, 0, onEx ? -3.7 : onLc ? 3.7 : -1.4); hA.rotation.y = hB.rotation.y = onLc ? Math.PI : 0;
  await uncover();
  await Promise.all([walkPath(hA, [[hx + 0.2, 0, onLc ? 1.3 : -1.2], [-13.9, 0, 0.3]], 1.4, { face: 0 }), wait(0.3).then(() => walkPath(hB, [[hx - 0.3, 0, onLc ? 1.5 : -1.4], [-12.9, 0, 0.1]], 1.4, { face: 0 }))]);
  if (!ok()) return;
  if (onEx) doors(hTrain, 1, false, 1.4).then(() => depart(hTrain, 90, 7));
  if (onLc) { await doors(hrTrain, -1, false, 1.2); depart(hrTrain, 90, 5).then(() => (hrTrain.visible = false)); await wait(3.4); if (!ok()) return; }
  await camTo(S.ex.length >= 3 ? SHOT.hsExits3 : SHOT.hsExits, 1.8);
  if (mv) { await emmaSays('Change of plan! I walked over to ' + M.addr + '.', `I'm at ${M.corner} now.`); if (!ok()) return; }
  const E = exitD(at, G.meet, closedI >= 0 ? S.ex[closedI][0] : null); E.best = 'x' + walks.findIndex((w, i) => i !== closedI && w === okW);
  let ex, xi;
  for (;;) {
    ex = await ask(E); if (!ok()) return;
    xi = Math.max(0, E.options.findIndex(o => o.id === ex.choice));
    if (xi !== closedI) break;
    leg(false, `Tried the ${S.ex[xi][0]} exit: closed today`, ex, 2); vis('dock', false);
    gesture(hA, 'point', 1.0); await Promise.all([walkPath(hA, [[EXIT_X[xi] + 1.3, 0, 0.42]], 1.6), walkPath(hB, [[EXIT_X[xi] + 1.2, 0, -0.5]], 1.6)]); if (!ok()) return;
    showToast('<b>Exit closed</b> · this exit is closed for repairs today.'); addMin(2, true); await wait(2.4);
    await Promise.all([walkPath(hA, [[-13.9, 0, 0.3]], 1.6, { face: 0 }), walkPath(hB, [[-12.9, 0, 0.1]], 1.6, { face: 0 })]); if (!ok()) return;
  }
  vis('dock', false);
  const good = v[xi], corner = S.ex[xi][0];
  leg(good, good ? `Took the ${corner} exit` : `Took the ${corner} exit: Emma is ${Math.round(walks[xi])} minutes away`, ex, good ? 0 : Math.round(walks[xi] - okW));
  gesture(hA, 'point', 1.2); await wait(0.5);
  if (!good) makeLost(corner);
  if (xi === 1) {   // the far end of the platform: along it, a cut, then up on the corner
    walkPath(hA, [[-21, 0, -0.5]], 1.7); walkPath(hB, [[-22, 0, -1.0]], 1.7); await wait(2.6);
    const b = await dip(); if (!ok()) return;
    emma.visible = good; meetSet(!good); hA.position.set(16.0, SY, 0.95); hB.position.set(15.2, SY, 0.2); setShot(SHOT.hsStreet);
    const w1 = walkPath(hA, [[19.4, SY, 1.9]], 1.5, { face: Math.PI / 2 }), w2 = walkPath(hB, [[19.2, SY, 0.9]], 1.5, { face: Math.PI / 2 });
    await b(); addMin(1); await Promise.all([w1, w2]);
  } else {
    const pA = [[-10.8, 0, 0.42], [-2.4, MZ, 0.42], [1.6, MZ, 0.06], [4.6, MZ, 0.06], [9.4, MZ, 0.95], [16.6, SY, 0.95], [19.4, SY, 1.9]], pB = [[-10.8, 0, -0.42], [-2.4, MZ, -0.42], [1.6, MZ, -1.26], [4.6, MZ, -1.26], [9.4, MZ, 0.2], [16.6, SY, 0.2], [18.6, SY, 2.9]];
    if (xi === 2) {
      await Promise.all([walkPath(hA, [[-12.6, 0, 1.75], [-5.6, 0, 1.75]], 1.7), wait(0.3).then(() => walkPath(hB, [[-13.0, 0, 2.0], [-6.4, 0, 2.0]], 1.7))]); if (!ok()) return;
      const b = await dip(); if (!ok()) return; hA.position.set(-2.4, MZ, 0.42); hB.position.set(-2.4, MZ, -0.42); pA.splice(0, 2); pB.splice(0, 2); setShot(SHOT.hsUp); await b();
    }
    emma.visible = good;
    const uA = walkPath(hA, pA, 1.5, { face: Math.PI / 2 }), uB = wait(0.45).then(() => walkPath(hB, pB, 1.5, { face: Math.PI / 2 }));
    if (xi !== 2) { await wait(1.0); camTo(SHOT.hsUp, 3.0); await wait(4.2); } else await wait(1.2);
    camTo(SHOT.hsGates, 3.0);
    turnstile(HU, 0.06, hA, -1); turnstile(HU, -1.26, hB, -1);
    await until(() => hA.position.x > 12.5); camTo(SHOT.hsStreet, 2.6, ease, 1.5);
    await Promise.all([uA, uB]); addMin(1); if (!ok()) return;
    if (!good) meetSet(true);
  }
  addMin(Math.max(1, Math.round(Math.min(walks[xi], 12))));
  if (!good) {
    hA.userData.look = 0.7; hB.userData.look = -0.7; await wait(1.0); hA.userData.look = hB.userData.look = 0;
    await emmaSays(`I don't see you! I'm at ${M.corner}. Which exit did you take?`); if (!ok()) return;
    const ld = lostD(corner, G.meet); ld.best = 'walk'; await ask(ld); if (!ok()) return; vis('dock', false);
    const b2 = await dip(`${Math.round(walks[xi])} minutes later`); addMin(Math.round(walks[xi]), true); emma.visible = true; meetSet(false); await b2();
  }
  await meetEmma(); return { done: true };
}

// =================== result and feedback ===================
function stats() {
  const s = { A: { turns: 0, words: 0, q: 0 }, B: { turns: 0, words: 0, q: 0 } };
  for (const t of talk.turns) { const p = s[t.who]; p.turns++; p.words += t.text.split(/\s+/).length; if (/\?\s*$|^(where|which|what|how|why|who|can|could|should|do|does|did|is|are)\b/i.test(t.text)) p.q++; }
  return s;
}
// the 100-point score (see score.js): counted parts now, the coach's two talk scores when the report comes
const baseNow = () => scoreBase({ turns: talk.turns, decisions: G.legs.length, wrong: G.wrong, extraMin: G.goodEnd == null ? 0 : G.min - G.goodEnd });
function drawScore(sc, pending) {
  $('stars').innerHTML = pending ? `<b>…</b><span>/100</span><em>Scoring your talk…</em>` : `<b>${sc.total}</b><span>/100</span><em>Speaking ${sc.speaking}/60 · Mission ${sc.mission}/40</em>`;
  $('pts').innerHTML = sc.items.map(i => `<div title="${esc(i.why)}"><span>${esc(i.label)}</span><i><u style="width:${Math.round(i.pts / i.max * 100)}%"></u></i><b>${pending && (i.k === 'reason' || i.k === 'talk') ? '…' : i.pts}<small>/${i.max}</small></b></div>`).join('');
}
function showResult() {
  const late = G.min - MISSION.dueMin, stars = late > 0 ? 1 : G.wrong ? 2 : 3;
  $('rh').textContent = late > 0 ? 'You made it. A little late!' : G.wrong ? 'You met Emma on time!' : 'A perfect trip!';
  G.base = baseNow(); drawScore(scoreAll(G.base), true);
  $('rt').textContent = fmt(G.min);
  $('rs').className = late > 0 ? 'late' : 'ok'; $('rs').textContent = late > 0 ? `${late} min late · ${G.wrong} wrong turn${G.wrong === 1 ? '' : 's'}` : `${-late} min early · ${G.wrong} wrong turn${G.wrong === 1 ? '' : 's'}`; if (TR) $('rs').textContent += ` · trip ${TR.code}`;
  $('legs').innerHTML = G.legs.map(l => `<div class="${l.ok ? '' : 'x'}"><i>${l.ok ? '✓' : '↺'}</i><span>${esc(l.text)}${l.quote ? `<q>${esc(l.quote)}</q>` : ''}</span><em>${l.cost ? `+${l.cost} min` : ''}</em></div>`).join('');
  const s = stats(), tot = s.A.words + s.B.words || 1, shareA = Math.round(s.A.words / tot * 100);
  $('share').firstElementChild.style.width = shareA + '%';
  $('nums').innerHTML = ['A', 'B'].map(w => `<div class="${w.toLowerCase()}"><b>${esc(nm(w))}</b>${w === 'A' ? shareA : 100 - shareA}% of the talk · ${s[w].turns} turns · ${s[w].q} question${s[w].q === 1 ? '' : 's'}</div>`).join('');
  const low = shareA < 35 ? 'A' : shareA > 65 ? 'B' : null;
  $('coach').textContent = low ? `${nm(low)} spoke less this time. Next trip, ${nm(low)} suggests first.` : 'You shared the talking well. Try adding a reason with “because” next time.';
  vis('top', false); vis('dock', false); showPhone(false); vis('result', true);
  G.rep = null; const run = G.runId = (G.runId || 0) + 1; G.fast = null; startReport(run);
}
$('again').onclick = () => { vis('result', false); toTitle(); };
// The coach report is asked for as soon as the result shows, so it is usually ready when the players open it.
// The score comes first from a fast score-only request (~2 s); the long report starts right after and is sent
// those same scores, so the result screen, the report and the teacher page all show one number.
function startReport(run = G.runId) {
  const payload = { code: CODE(), level: LV, mission: { id: MISSION.id, goal: MISSION.goal }, names: talk.names, turns: talk.turns.map(t => ({ who: t.who, text: t.text, t: t.t, scene: (D[t.scene] && D[t.scene].title) || '' })),
    steps: [...new Set(G.steps.map(x => x.n))].map(n => [...G.steps].reverse().find(x => x.n === n)).filter(Boolean).slice(0, 12),
    legs: G.legs.slice(0, 12).map(l => ({ text: l.text, ok: !!l.ok, cost: l.cost || 0 })), events: G.events, seconds: G.seconds || 0,
    // saved for the teacher page when a team code was used (see api/report.js)
    result: (() => { const late = G.min - MISSION.dueMin, s = stats(), tot = s.A.words + s.B.words || 1;
      return { stars: late > 0 ? 1 : G.wrong ? 2 : 3, late, wrong: G.wrong, arrive: fmt(G.min), trip: TR ? TR.code : '', shareA: Math.round(s.A.words / tot * 100), mode: talk.mode, base: (({ balance, english, route, time, ruleReason, ruleTalk }) => ({ balance, english, route, time, ruleReason, ruleTalk }))(G.base || baseNow()) }; })() };
  G.repAt = performance.now();
  const off = CODE() ? {} : { fetch: async () => ({ ok: false }) };
  return (G.rep = askScore(payload, off).catch(() => null).then(fast => {
    const draw = sc => { if (G.runId === run) drawScore(scoreAll(G.base || baseNow(), sc), false); };
    G.fast = fast; if (fast) { draw(fast); payload.result.scores = fast; }
    return askReport(payload, off).then(rep => { if (fast) rep.scores = fast; else draw(rep && rep.scores); return rep; });
  }));
}
$('full').onclick = async () => {
  $('repin').innerHTML = '<h2>Writing your feedback…</h2><p class="sub">The coach is reading everything you said. This can take a minute. <b id="repT"></b></p>'; vis('result', false); vis('report', true);
  const t0 = G.repAt || performance.now(), tick = setInterval(() => { const e = $('repT'); if (e) e.textContent = Math.round((performance.now() - t0) / 1000) + ' s'; }, 1000);
  const rep = await (G.rep || startReport()).finally(() => clearInterval(tick));
  const pl = w => { const p = rep.players[w] || { good: [], next: {} }; return `<section class="${w.toLowerCase()}"><h3><i></i>${esc(nm(w))}</h3><h5>What went well</h5><ul>${(p.good || []).map(g => `<li>${esc(g)}</li>`).join('')}</ul><h5>Try next time</h5><p>${esc((p.next && p.next.text) || '')}</p>${p.next && p.next.example ? `<p><q>“${esc(p.next.example)}”</q></p>` : ''}${p.next && p.next.ko ? `<p class="ko">${esc(p.next.ko)}</p>` : ''}</section>`; };
  const scenes = []; for (const t of talk.turns) { const title = (D[t.scene] && D[t.scene].title) || ''; if (!scenes.length || scenes[scenes.length - 1].title !== title) scenes.push({ title, turns: [] }); scenes[scenes.length - 1].turns.push(t); }
  const sc = scoreAll(G.base || baseNow(), rep.scores);
  $('repin').innerHTML = `<h2>${esc(rep.headline)}</h2><p class="sub">${esc(rep.teamwork || '')}${rep.fallback ? ' · quick feedback (the AI coach is offline)' : ''}</p>
    <section class="wide score"><h3>Score <b>${sc.total}</b><small>/100 · Speaking ${sc.speaking}/60 · Mission ${sc.mission}/40</small></h3><div class="pts">${sc.items.map(i => `<div><span>${esc(i.label)}</span><i><u style="width:${Math.round(i.pts / i.max * 100)}%"></u></i><b>${i.pts}<small>/${i.max}</small></b><p>${esc(i.why)}</p></div>`).join('')}</div></section>
    <div class="two">${pl('A')}${pl('B')}</div>
    ${(rep.better || []).length ? `<section class="wide"><h3>Say it better</h3><div class="better">${rep.better.map(b => `<div><s>${b.who ? `<b class="${b.who.toLowerCase()}">${esc(nm(b.who))}</b> ` : ''}${esc(b.said)}</s><i>→</i><s class="new">${esc(b.better)}</s><small>${esc(b.why || '')}${b.ko ? `<br><span class="ko">${esc(b.ko)}</span>` : ''}</small></div>`).join('')}</div></section>` : ''}
    <section class="wide"><h3>Useful phrases</h3><div class="chips">${(rep.phrasesUsed || []).map(p => `<span>✓ ${esc(p)}</span>`).join('')}${(rep.phrasesNext || []).map(p => `<span class="next">Try: ${esc(p)}</span>`).join('')}</div></section>
    <section class="wide"><h3>What you said</h3><div class="log">${scenes.map(s => `<h6>${esc(s.title)}</h6>` + s.turns.map(t => `<p><b class="${t.who.toLowerCase()}">${esc(nm(t.who))}</b><span>${esc(t.text)}</span></p>`).join('')).join('')}</div></section>
    <footer><button class="btn" id="rback" type="button">Back</button><button class="btn go" id="ragain" type="button">Play again</button></footer>`;
  $('rback').onclick = () => { vis('report', false); vis('result', true); };
  $('ragain').onclick = () => { vis('report', false); toTitle(); };
};

// =================== title and setup ===================
// the team code: typed in setup, or in the address (?code=), or the last one used on this computer
const CODE_KEY = 'subway-mission.code.v1';
const CODE = () => ($('inCode').value || Q.get('code') || (() => { try { return localStorage.getItem(CODE_KEY) || ''; } catch { return ''; } })()).trim();
$('inCode').addEventListener('change', () => { try { const v = $('inCode').value.trim(); if (v) localStorage.setItem(CODE_KEY, v); } catch {} });
let titleDrift = null;
function toTitle() {
  newRun(); stopMic(); G.playing = false; guideClose(); stripHide();
  ['dock', 'pa', 'badge', 'hint', 'obj', 'phone', 'strip', 'cue', 'watch', 'doors', 'setup', 'options', 'result', 'report', 'top'].forEach(k => vis(k, false));
  $('dip').style.opacity = 0; $('wipe').style.opacity = 0;
  show(mapScene); setStage('title'); MS.setFold(0, 0); const tp = MS.tW; setShot({ pos: [tp.x + 6.2, 4.2, tp.z + 7.2], look: [tp.x - 2.6, 0.2, tp.z - 0.6], fov: 30 });
  MS.pawns.forEach((p, i) => p.position.set(tp.x + (i ? 0.85 : 0.25), 0.03, tp.z - 0.7)); [...MS.pawns, MS.ring].forEach(o => (o.visible = true)); MS.pawns.forEach(p => p.scale.setScalar(1.9)); MS.ring.scale.setScalar(1);
  titleDrift?.(); const t0 = clock.t; titleDrift = onTick(() => { if (document.body.dataset.stage !== 'title') return; const a = (clock.t - t0) * 0.05; cam.pos.set(tp.x + 6.2 + Math.sin(a) * 0.9, 4.2, tp.z + 7.2 + Math.cos(a) * 0.5); });
  vis('title', true);
}
let inputMode = 'keys';
// ---- before the trip: How to play (its own big panel), then one setting per page with Back / Next ----
// Steps: how → names → talk → (mic → voiceA → voiceB, microphone only) → level. The voice pages are the whole
// screen for one player: the game hears A, ties that voice to A, then moves on to B by itself.
const SETUP = ['how', 'names', 'talk', 'mic', 'voiceA', 'voiceB', 'level'];
const STEP_NAME = { names: 'Players', talk: 'Talking', mic: 'Microphone', voiceA: () => `${nm('A')}’s voice`, voiceB: () => `${nm('B')}’s voice`, level: 'Level' };
const setupSteps = () => SETUP.filter(s => inputMode === 'mic' || !['mic', 'voiceA', 'voiceB'].includes(s));
let step = 'how', voiced = {}, voiceGen = 0;
// the step strip at the top of the settings: done · now · still to come
function drawSteps() {
  const list = setupSteps().filter(x => x !== 'how'), at = list.indexOf(step);
  $('steps').innerHTML = list.map((x, i) => `<li class="${i < at ? 'done' : i === at ? 'now' : ''}">${esc(typeof STEP_NAME[x] === 'function' ? STEP_NAME[x]() : STEP_NAME[x])}</li>`).join('');
  return list;
}
const paneOf = s => (s.startsWith('voice') ? 'voice' : s);
function goStep(s) {
  const was = step; step = s;
  if (was === 'mic' && s !== 'mic') micTestStop();
  if (s === 'talk' || s === 'mic' || s === 'names' || s === 'how') { if (micOn()) stopMic(); voiced = {}; voiceGen++; }
  const el = $('setup'); el.dataset.step = s; el.dataset.p = paneOf(s);
  const list = drawSteps(), last = s === list[list.length - 1];
  $('snext').style.display = last ? 'none' : ''; $('sgo').style.display = last ? '' : 'none'; $('snext').disabled = false;
  if (s === 'names') setTimeout(() => $('inA').focus(), 50);
  if (s === 'talk') setMode(inputMode);
  if (s === 'mic') { $('mnote').className = 'note'; $('mnote').textContent = ''; listMics(); micTestStart(); }
  if (s === 'voiceA' || s === 'voiceB') voiceStep(s.slice(-1));
  if (s === 'level') drawLevels();
}
function stepBy(k) {
  const list = setupSteps(), i = list.indexOf(step);
  if (k < 0 && i <= 0) { micTestStop(); stopMic(); vis('setup', false); vis('title', true); return; }
  if (k > 0 && !stepOk()) return;
  goStep(list[clamp(i + k, 0, list.length - 1)]);
}
// what a page needs before Next
function stepOk() {
  if (step === 'names') { $('inA').value = $('inA').value.trim() || 'Minji'; $('inB').value = $('inB').value.trim() || 'Junho'; talk.names.A = $('inA').value; talk.names.B = $('inB').value; }
  if (step === 'talk' && inputMode === 'mic' && !CODE()) { $('snote').className = 'note err'; $('snote').textContent = 'Enter your team code to use the microphone.'; $('inCode').focus(); return false; }
  if (step.startsWith('voice') && !voiced[step.slice(-1)]) return false;
  return true;
}
function setMode(m) {
  inputMode = m; $('mMic').classList.toggle('on', m === 'mic'); $('mKeys').classList.toggle('on', m === 'keys');
  $('snote').className = 'note';
  $('snote').innerHTML = m === 'mic' ? 'Enter the <b>4-digit team code</b> your teacher gave you. Next you check the microphone, and then you each say hello so the game knows your voices.' : 'Enter the <b>4-digit team code</b> your teacher gave you. With it, the AI reads your talk and gives better feedback. Without one, the game uses simple rules.';
  $('inCode').placeholder = m === 'mic' ? '4-digit team code' : '4-digit team code (if you have one)';
  if (step === 'talk') drawSteps();
}
// a voice page: start the microphone (first time), then wait for this player's hello
async function voiceStep(w) {
  const gen = ++voiceGen, o = w === 'A' ? 'B' : 'A', line = `“Hi, I’m ${nm(w)}. Nice to meet you.”`;
  $('vH').textContent = `${nm(w)}, say hello`; $('vnA').textContent = nm('A'); $('vnB').textContent = nm('B'); $('vSay').textContent = line;
  $('vpA').className = `vp a${w === 'A' ? ' now' : voiced.A ? ' ok' : ''}`; $('vpB').className = `vp b${w === 'B' ? ' now' : voiced.B ? ' ok' : ''}`;
  const stat = (html, cls = '') => { $('vStat').className = 'vstat ' + cls; $('vStat').innerHTML = html; };
  const act = btns => { $('vAct').innerHTML = btns.map(([id, t, go]) => `<button type="button" class="btn${go ? ' go' : ''}" data-a="${id}">${t}</button>`).join(''); $('vAct').querySelectorAll('button').forEach(b => (b.onclick = () => VACT[b.dataset.a](w))); };
  $('snext').disabled = !voiced[w];
  if (voiced[w]) { $(`vp${w}`).className = `vp ${w.toLowerCase()} ok`; stat(`Got it. The game knows ${esc(nm(w))}’s voice.`, 'ok'); act([['redo', 'Say it again']]); return; }
  act([]);
  try {
    if (!micOn()) { stat('Starting the microphone…'); await startMic(CODE(), $('micSel').value); }
    if (gen !== voiceGen) return;
    stat(`<b>${esc(nm(w))}</b>, read the line out loud. ${esc(nm(o))}, stay quiet for a moment.`);
    await hearPlayer(w, why => { if (gen === voiceGen) stat(why === 'same' ? `That sounded like ${esc(nm(o))}. <b>${esc(nm(w))}</b>, please say it again.` : `A little longer, please. <b>${esc(nm(w))}</b>, say the whole line.`, 'err'); });
  } catch (e) {
    if (gen !== voiceGen) return;
    const m = String(e && e.message);
    stat(m === 'code' || /token|401/.test(m) ? 'That team code did not work. Check it, or play with the keyboard.' : 'The microphone could not start here. Allow it in the browser, or play with the keyboard.', 'err');
    stopMic(); act([['retry', 'Try again'], ['code', 'Change the code'], ['keys', 'Use the keyboard', true]]); return;
  }
  if (gen !== voiceGen) return;
  voiced[w] = true; $(`vp${w}`).className = `vp ${w.toLowerCase()} ok`; stat(`Got it. The game knows ${esc(nm(w))}’s voice.`, 'ok'); $('snext').disabled = false; act([['redo', 'Say it again']]);
  await wait(1.2); if (gen === voiceGen && step === 'voice' + w) stepBy(1);   // on to the next player by itself
}
const VACT = {
  redo: w => { voiced[w] = false; voiceStep(w); },
  retry: w => voiceStep(w),
  code: () => goStep('talk'),
  keys: () => { setMode('keys'); goStep('level'); },
};
// How to play: four big cards, one at a time; Skip goes straight to the settings
let howI = 0;
function howGo(i) {
  const cards = [...$('how').querySelectorAll('.hc')]; howI = clamp(i, 0, cards.length - 1);
  cards.forEach((c, k) => c.classList.toggle('on', k === howI)); [...$('howDots').children].forEach((c, k) => c.classList.toggle('on', k === howI));
  $('howN').textContent = `${howI + 1} / ${cards.length}`; $('howH').textContent = cards[howI].querySelector(':scope > b').textContent;
  $('howPrev').disabled = howI === 0; $('howSkip').style.visibility = howI === cards.length - 1 ? 'hidden' : ''; $('howNext').textContent = howI === cards.length - 1 ? 'Set up the game ›' : 'Next ›';
}
$('howPrev').onclick = () => howGo(howI - 1); $('howNext').onclick = () => (howI === 3 ? goStep('names') : howGo(howI + 1));
$('howSkip').onclick = () => goStep('names'); $('howBack').onclick = () => stepBy(-1);
[...$('howDots').children].forEach((c, k) => (c.onclick = () => howGo(k))); howGo(0);
$('snext').onclick = () => stepBy(1); $('sback').onclick = () => stepBy(-1);
$('mMic').onclick = () => setMode('mic'); $('mKeys').onclick = () => setMode('keys');
['inA', 'inB', 'inCode'].forEach(id => $(id).addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); stepBy(1); } }));
function drawLevels() {
  $('lvSeg').innerHTML = LEVELS.map(l => `<button type="button" data-l="${l.n}" class="${opt.level === l.n ? 'on' : ''}" title="${esc(l.title)}">${l.n}</button>`).join('');
  $('lvSeg').querySelectorAll('button').forEach(b => (b.onclick = () => { setOption('level', +b.dataset.l); drawLevels(); }));
  const l = curLevel(); $('lvNote').innerHTML = `<b>${esc(l.title)}</b> · ${esc(l.blurb)}`;
}
// microphone: pick a device and see the level move before the voices
const micTest = { stream: null, raf: 0 };
async function listMics() {
  try {
    const devs = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default');
    const cur = $('micSel').value;
    $('micSel').innerHTML = '<option value="">Default microphone</option>' + devs.map((d, i) => `<option value="${esc(d.deviceId)}">${esc(d.label || 'Microphone ' + (i + 1))}</option>`).join('');
    if (devs.some(d => d.deviceId === cur)) $('micSel').value = cur;
  } catch {}
}
function micTestStop() { cancelAnimationFrame(micTest.raf); if (micTest.stream) micTest.stream.getTracks().forEach(t => t.stop()); micTest.stream = null; $('micLv').style.width = '0'; $('micTest').textContent = 'Test'; }
async function micTestStart() {
  micTestStop();
  try {
    const s = micTest.stream = await window.STT.mic($('micSel').value); await listMics();
    const c = new AudioContext(), an = c.createAnalyser(); an.fftSize = 512; c.createMediaStreamSource(s).connect(an); const buf = new Float32Array(an.fftSize);
    $('micTest').textContent = 'Stop'; $('mnote').className = 'note'; $('mnote').textContent = '';
    const loop = () => { if (micTest.stream !== s) { c.close(); return; } an.getFloatTimeDomainData(buf); let x = 0; for (const v of buf) x += v * v; $('micLv').style.width = Math.min(100, Math.sqrt(x / buf.length) * 600) + '%'; micTest.raf = requestAnimationFrame(loop); };
    loop();
  } catch { micTestStop(); $('mnote').className = 'note err'; $('mnote').textContent = 'This microphone could not start. Allow it in the browser, or pick another one. You can also go back and play with the keyboard.'; }
}
$('micTest').onclick = () => (micTest.stream ? micTestStop() : micTestStart());
$('micSel').onchange = () => { if (micTest.stream) micTestStart(); };
if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) navigator.mediaDevices.addEventListener('devicechange', listMics);
// the ring around the player who is saying hello follows the microphone level
onTick(() => { if ($('setup').dataset.p === 'voice') document.querySelectorAll('.vp.now .av u').forEach(u => u.style.setProperty('--lv', 1 + Math.min(0.12, micLevel() * 0.3))); });
$('tstart').onclick = () => { vis('title', false); howGo(0); goStep('how'); vis('setup', true); };
$('tdemo').onclick = () => begin('demo');
$('topt').onclick = () => { drawOptions($('olist')); vis('title', false); vis('options', true); };
$('oback').onclick = () => { vis('options', false); vis('title', true); };
$('sgo').onclick = () => {
  talk.names.A = $('inA').value.trim() || 'Minji'; talk.names.B = $('inB').value.trim() || 'Junho';
  if (inputMode === 'mic' && !(voiced.A && voiced.B && micOn())) { goStep(voiced.A ? 'voiceB' : 'voiceA'); return; }
  micTestStop(); begin(inputMode);
};
function begin(mode) {
  talk.mode = mode; talk.auto = Q.has('agree'); queueMicrotask(nameTags); if (mode === 'demo') { talk.names.A = 'Minji'; talk.names.B = 'Junho'; talk.demo = Q.get('demo') || 'good'; }
  document.body.dataset.input = mode === 'demo' ? 'demo' : mode;
  tipsRun(mode !== 'demo' && (!RECORD || Q.has('tips')));
  // the demo uses the team code too, so a single developer can watch the real AI judge and write the report
  directorConfig({ code: CODE() });
  if (mode === 'demo' && !CODE()) showToast('No team code yet: the demo runs on rules only. Enter a code in setup to use the AI.', 6);
  if (!soundOn && !RECORD) $('sound').click();
  titleDrift?.(); vis('title', false); vis('setup', false); run();
}

// =================== start ===================
window.__say = say; window.__dbg = { GD, mapPts: () => mapPts(), THREE, active, BUN, bundle, heraldSc, ride, camera, show, setShot, HU, hallScene, get station() { return (BUN.s57 || bundle('s57')).sc; }, get SU() { return (BUN.s57 || bundle('s57')).U; }, underground: (k, on) => { const B = bundle(k || 's57'); underground(B.sc, B.ST, on); } }; window.__state = () => ({ trip: tripCode(), best: GD.d && GD.d.best, opts: GD.d && GD.d.options && GD.d.options.map(o => o.id), legs: G.legs.map(l => (l.ok ? "+ " : "x ") + l.text), stage: document.body.dataset.stage, decision: G.decision && G.decision.id, rideLast: !!G.rideLast, level: LV, min: G.min, wrong: G.wrong, done: !!window.__done, turns: talk.turns.length, muted: !!talk.muted });
(async () => {
  await document.fonts.ready;
  start();
  // debug: ?shot=name renders one camera shot with no script
  if (Q.get('shot')) { const n = Q.get('shot'), B = bundle(Q.get('st') || 's57'); B.sc.add(kA, kB);
    if (n.startsWith('hall')) { const sc = hallScene(Q.get('hall') || 'ts1'); sc.add(kA, kB); show(sc); setShot(sc.userData.SHOT[n] || sc.userData.U.hot.find(h => h.key === n.slice(5))?.shot || sc.userData.SHOT.hallIn); setStage('station'); kA.position.set(-0.3, 0, 2.2); kB.position.set(0.7, 0, 2.5); kA.rotation.y = kB.rotation.y = Math.PI; if (Q.has('notice')) sc.userData.U.notice.visible = true; window.__done = true; return; }
    show(n.startsWith('ride') ? ride : n.startsWith('hs') ? heraldSc : B.sc); setShot(SHOT[n]); setStage('station'); if (!n.startsWith('st') && !n.startsWith('e2')) underground(B.sc, B.ST, true);
    kA.position.set(...(Q.get('ka') || '21.2,9.4,1.6').split(',').map(Number)); kB.position.set(kA.position.x + 0.8, kA.position.y, kA.position.z - 1.0);
    if (Q.has('train')) { const t = B.trains[{ q: 'ex', r: 'lc', w: 'upLc' }[Q.get('train')] || Q.get('train')] || B.trains.ex; t.position.x = -13.6 - (-2.0); }
    window.__done = true; return; }
  if (Q.has('demo')) begin('demo'); else if (Q.has('auto')) begin('keys'); else toTitle();
})();
