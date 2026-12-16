// Engine for the on-the-ground simulation.
// Everything that moves runs on one virtual clock (clock.t, in seconds), so a run can be
// played live or stepped frame by frame for recording (?record, driven by window.__advance).
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutlinePass } from 'three/examples/jsm/postprocessing/OutlinePass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export const Q = new URLSearchParams(location.search);
export const RECORD = Q.has('record');
export const STILL = Q.has('still');
export const W = () => innerWidth, H = () => innerHeight;

// ---------- renderer ----------
export const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: RECORD || STILL, powerPreference: 'high-performance' });
// sharp, but never more than about 2560x1440 of real pixels: beyond that the frame rate drops for no visible gain
const maxRatio = () => RECORD ? 1 : Math.max(1, Math.min(devicePixelRatio, 1.5, Math.sqrt(3.7e6 / (W() * H()))));
renderer.setPixelRatio(maxRatio());
renderer.setSize(W(), H());
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 0.88;   // keeps colours as saturated as they were painted
document.getElementById('stage').appendChild(renderer.domElement);
export const camera = new THREE.PerspectiveCamera(32, W() / H(), 0.1, 400);

const pmrem = new THREE.PMREMGenerator(renderer);
export const envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

// ---------- clock and tweens ----------
export const clock = { t: 0, dt: 0, scale: 1 };   // scale > 1 fast-forwards everything (used while the players only watch a walk)
const tweens = [];
export const ease = k => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
export const easeOut = k => 1 - Math.pow(1 - k, 3);
export const easeIn = k => k * k * k;
export const smooth = k => k * k * (3 - 2 * k);
export const lerp = (a, b, k) => a + (b - a) * k;
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
// run fn(k) for `sec` seconds of clock time; resolves when done
export function tween(sec, fn = () => {}, ez = ease) {
  return new Promise(res => { const tw = { t0: clock.t, sec: Math.max(1e-4, sec), fn, ez, res }; tweens.push(tw); fn(ez(0)); });
}
export const wait = sec => tween(sec);
let runId = 0;                       // bump to cancel a running script (Replay)
export const newRun = () => { tweens.length = 0; return ++runId; };
export const alive = id => id === runId;
// per-frame callbacks (animation that is not a tween: idle bobbing, trains, lights)
const tickers = new Set();
export const onTick = fn => (tickers.add(fn), () => tickers.delete(fn));

// ---------- camera rig ----------
// a shot is { pos:[x,y,z], look:[x,y,z], fov, explore?: { minDist, maxDist, minPolar, maxPolar, box:[[x0,y0,z0],[x1,y1,z1]] } }
export const cam = { pos: new THREE.Vector3(0, 10, 30), look: new THREE.Vector3(), fov: 32, roll: 0, shake: 0 };
export function setShot(s) { cam.pos.set(...s.pos); cam.look.set(...s.look); cam.fov = s.fov ?? cam.fov; cam.shot = s; }
// fly to a shot; `arc` lifts the path in the middle, so long moves read as a swoop instead of a slide
export function camTo(s, sec = 1.4, ez = ease, arc = 0) {
  const p0 = cam.pos.clone(), l0 = cam.look.clone(), f0 = cam.fov, p1 = new THREE.Vector3(...s.pos), l1 = new THREE.Vector3(...s.look), f1 = s.fov ?? f0;
  cam.shot = s;
  return tween(sec, k => { cam.pos.lerpVectors(p0, p1, k); cam.pos.y += Math.sin(Math.PI * k) * arc; cam.look.lerpVectors(l0, l1, k); cam.fov = lerp(f0, f1, k); }, ez);
}
// fly to a shot through waypoints ([x,y,z] for the camera), on a smooth curve: used where a straight move would pass
// through a floor, e.g. down a stairwell to the level below
export function camVia(s, via, sec = 2.4, ez = ease) {
  const curve = new THREE.CatmullRomCurve3([cam.pos.clone(), ...via.map(v => new THREE.Vector3(...v)), new THREE.Vector3(...s.pos)], false, 'centripetal');
  const l0 = cam.look.clone(), l1 = new THREE.Vector3(...s.look), f0 = cam.fov, f1 = s.fov ?? f0;
  cam.shot = s;
  return tween(sec, k => { curve.getPointAt(k, cam.pos); cam.look.lerpVectors(l0, l1, k); cam.fov = lerp(f0, f1, k); }, ez);
}
// keep the camera on a moving target with the shot's offset (used to follow walkers and trains)
export function follow(getTarget, offset, lookOffset = [0, 0, 0], stiff = 4) {
  const tgt = new THREE.Vector3();
  const off = new THREE.Vector3(...offset), lo = new THREE.Vector3(...lookOffset);
  return onTick(dt => {
    if (explore.on) return;
    getTarget(tgt);
    const k = 1 - Math.exp(-stiff * dt);
    cam.pos.lerp(tgt.clone().add(off), k); cam.look.lerp(tgt.clone().add(lo), k);
  });
}
// Shots are composed for 16:9. On a narrower window (a 4:3 tablet, a side panel) the vertical angle opens up so the
// same width of the scene stays in frame: nothing at the sides is lost, the extra goes to floor and ceiling.
const WIDE = 16 / 9, RAD = Math.PI / 180;
const fitFov = fov => { const a = W() / H(); return a >= WIDE ? fov : Math.min(110, 2 * Math.atan(Math.tan(fov * RAD / 2) * WIDE / a) / RAD); };
function applyCam() {
  camera.position.copy(cam.pos);
  if (cam.shake) camera.position.add(new THREE.Vector3(Math.sin(clock.t * 37) * cam.shake, Math.sin(clock.t * 53) * cam.shake * 0.6, 0));
  const f = fitFov(cam.fov); if (Math.abs(camera.fov - f) > 1e-3) { camera.fov = f; camera.updateProjectionMatrix(); }
  camera.lookAt(cam.look);
  if (cam.roll) camera.rotateZ(cam.roll);
  camera.updateMatrixWorld();
}

// ---------- explore mode: drag to orbit, wheel to zoom, right-drag to pan, click hotspots ----------
const controls = new OrbitControls(camera, renderer.domElement);
controls.enabled = false; controls.enableDamping = true; controls.dampingFactor = 0.08; controls.screenSpacePanning = false;
controls.rotateSpeed = 0.55; controls.zoomSpeed = 0.8;
// like a map: drag moves you across the scene, right-drag (or Shift+drag) turns the view, W A S D / arrows also move
controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };
const held = new Set(), MOVE = { w: [0, 1], arrowup: [0, 1], s: [0, -1], arrowdown: [0, -1], a: [-1, 0], arrowleft: [-1, 0], d: [1, 0], arrowright: [1, 0] };
addEventListener('keydown', e => { if (e.target?.tagName === 'INPUT') return; const k = e.key.toLowerCase(); if (explore.on && MOVE[k]) { held.add(k); e.preventDefault(); } });
addEventListener('keyup', e => held.delete(e.key.toLowerCase())); addEventListener('blur', () => held.clear());
const fwd = new THREE.Vector3(), side = new THREE.Vector3();
function keyMove(dt) {
  if (!held.size) return;
  let x = 0, z = 0; for (const k of held) { x += MOVE[k][0]; z += MOVE[k][1]; }
  fwd.subVectors(controls.target, camera.position).setY(0); if (fwd.lengthSq() < 1e-6) return; fwd.normalize(); side.set(-fwd.z, 0, fwd.x);
  const sp = Math.max(2, camera.position.distanceTo(controls.target) * 0.6) * dt; fwd.multiplyScalar(z * sp).addScaledVector(side, x * sp);
  controls.target.add(fwd); camera.position.add(fwd);
}
export const explore = { on: false, hotspots: [], onChange: null, claim: null };   // claim(): the game takes this click (a way to go)
let saved = null;
export function setExplore(on) {
  if (on === explore.on) return;
  explore.on = on;
  document.body.classList.toggle('exploring', on);
  if (on) {
    const e = cam.shot?.explore || {};
    saved = { pos: cam.pos.clone(), look: cam.look.clone(), fov: cam.fov };
    controls.target.copy(cam.look); applyCam();
    controls.minDistance = e.minDist ?? 2; controls.maxDistance = e.maxDist ?? 40;
    controls.minPolarAngle = e.minPolar ?? 0.15; controls.maxPolarAngle = e.maxPolar ?? 1.62;
    controls.minAzimuthAngle = e.minAz ?? -Infinity; controls.maxAzimuthAngle = e.maxAz ?? Infinity;
    controls.camBox = e.cam ? new THREE.Box3(new THREE.Vector3(...e.cam[0]), new THREE.Vector3(...e.cam[1])) : null;
    controls.box = e.box ? new THREE.Box3(new THREE.Vector3(...e.box[0]), new THREE.Vector3(...e.box[1])) : null;
    controls.enabled = true; controls.update();
  } else {
    controls.enabled = false; held.clear();
    if (saved) { const s = saved; saved = null; explore.onChange?.(false); return camTo({ pos: s.pos.toArray(), look: s.look.toArray(), fov: s.fov, explore: cam.shot?.explore }, 1.1); }
  }
  explore.onChange?.(on);
}
// hotspots: { mesh, shot, label } — clicking one in explore mode flies the orbit to that close-up
const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
let downAt = null;
renderer.domElement.addEventListener('pointerdown', e => (downAt = [e.clientX, e.clientY]));
renderer.domElement.addEventListener('pointermove', e => {
  if (!explore.on) return;
  renderer.domElement.style.cursor = pick(e) ? 'pointer' : 'grab';
});
renderer.domElement.addEventListener('pointerup', e => {
  if (!explore.on || !downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5 || explore.claim?.()) return;
  const h = pick(e); if (!h) return;
  focusHotspot(h);
});
function pick(e) {
  mouse.set(e.clientX / W() * 2 - 1, -(e.clientY / H()) * 2 + 1); ray.setFromCamera(mouse, camera);
  const list = explore.hotspots.filter(h => h.scene === active.scene);
  const hits = ray.intersectObjects(list.map(h => h.mesh), true);
  if (!hits.length) return null;
  return list.find(h => { let o = hits[0].object; while (o) { if (o === h.mesh) return true; o = o.parent; } return false; });
}
let focusing = null;
export function focusHotspot(h) {
  const p0 = camera.position.clone(), t0 = controls.target.clone(), p1 = new THREE.Vector3(...h.shot.pos), t1 = new THREE.Vector3(...h.shot.look);
  controls.enabled = false;
  focusing = tween(1.0, k => { camera.position.lerpVectors(p0, p1, k); controls.target.lerpVectors(t0, t1, k); camera.lookAt(controls.target); }, ease)
    .then(() => { focusing = null; controls.enabled = explore.on; });
  showToast(h.label);
}
const toastEl = document.getElementById('toast');
let toastT = -9, toastHold = 2.6;
export function showToast(text, hold = 2.6) { if (!toastEl || !text) return; toastEl.innerHTML = text; toastT = clock.t; toastHold = hold; }

// ---------- overlay: elements with data-vis="1" fade in, "0" fade out (on the clock, so recordings match) ----------
export const setStage = s => (document.body.dataset.stage = s);
export const vis = (id, on) => { const el = typeof id === 'string' ? document.getElementById(id) : id; if (el) el.dataset.vis = on ? '1' : '0'; };
const fades = [...document.querySelectorAll('[data-vis]')].map(el => ({ el, o: 0 }));
function overlay(dt) {
  for (const f of fades) {
    const want = f.el.dataset.vis === '1' ? 1 : 0;
    f.o += (want - f.o) * (1 - Math.exp(-dt * 9));
    if (Math.abs(want - f.o) < 0.003) f.o = want;
    f.el.style.opacity = f.o.toFixed(3);
    f.el.style.visibility = f.o < 0.01 ? 'hidden' : 'visible';
    f.el.style.translate = `0 ${((1 - f.o) * (f.el.dataset.rise ?? 10)).toFixed(1)}px`;
  }
  if (toastEl) { const a = clock.t - toastT, o = a < 0.25 ? a / 0.25 : a > toastHold ? Math.max(0, 1 - (a - toastHold) / 0.4) : 1; toastEl.style.opacity = o; }
}

// ---------- scenes and rendering ----------
export const active = { scene: new THREE.Scene() };
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(W(), H(), { type: THREE.HalfFloatType, samples: 4 }));
const rp = new RenderPass(active.scene, camera); composer.addPass(rp);
const AO = !Q.has('noao');
const gtao = AO ? new GTAOPass(active.scene, camera, W(), H()) : null;
if (gtao) { gtao.blendIntensity = 0.85; gtao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.4, thickness: 1.2, scale: 1, samples: 12 }); gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 }); composer.addPass(gtao); }
// the thing under the pointer glows along its own outline (costs nothing while nothing is picked)
const outline = new OutlinePass(new THREE.Vector2(W(), H()), active.scene, camera);
Object.assign(outline, { edgeStrength: 3.2, edgeGlow: 0, edgeThickness: 1.2, pulsePeriod: 0 }); outline.visibleEdgeColor.set(0xffcd46); outline.hiddenEdgeColor.set(0x806418); composer.addPass(outline);
export function setOutline(objs) { const a = objs || []; if (a.length === outline.selectedObjects.length && a.every((o, i) => o === outline.selectedObjects[i])) return; outline.selectedObjects = a; }
export const bloom = new UnrealBloomPass(new THREE.Vector2(W(), H()), 0.3, 0.55, 0.9); composer.addPass(bloom);
composer.addPass(new OutputPass());
export function show(scene) { active.scene = scene; if (!scene.environment) { scene.environment = envMap; scene.environmentIntensity = scene.userData.env ?? 0.35; }   // soft reflections: steel reads as steel
  camera.near = scene.userData.near ?? 0.3; camera.updateProjectionMatrix(); rp.scene = scene; outline.renderScene = scene; outline.selectedObjects = []; if (gtao) gtao.scene = scene; scene.userData.onShow?.(); }

function step(dt) {
  dt *= clock.scale;
  clock.dt = dt; clock.t += dt;
  for (let i = tweens.length - 1; i >= 0; i--) {
    const tw = tweens[i], k = clamp((clock.t - tw.t0) / tw.sec);
    tw.fn(tw.ez(k)); if (k >= 1) { tweens.splice(i, 1); tw.res(); }
  }
  for (const fn of tickers) fn(dt, clock.t);
  if (explore.on) {
    if (!focusing) { keyMove(dt); controls.update(); }
    if (controls.box) { const c = controls.target.clone().clamp(controls.box.min, controls.box.max); const d = c.sub(controls.target); controls.target.add(d); camera.position.add(d); }
    if (controls.camBox) camera.position.clamp(controls.camBox.min, controls.camBox.max);
    cam.pos.copy(camera.position); cam.look.copy(controls.target);
  }
  applyCam();
  overlay(dt);
}
export function render() { composer.render(); }
// quality levels, best first: full → no ambient occlusion → pixel ratio 1.25 and half-size shadows → pixel ratio 1 →
// no bloom, shadows drawn once. Ambient occlusion goes first: it costs the most and is missed the least, while a lower
// pixel ratio blurs the sign text the players have to read.
export const quality = { level: 0, onChange: null };
export function lowerQuality() {
  const l = ++quality.level;
  if (l === 1 && gtao) gtao.enabled = false;
  else if (l === 2) renderer.setPixelRatio(Math.min(maxRatio(), 1.25));
  else if (l === 3) renderer.setPixelRatio(1);
  else if (l === 4) { bloom.enabled = false; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true; }
  else if (l > 4) return;
  quality.onChange?.(l); resize();
}
export function resize() {
  renderer.setSize(W(), H()); composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(W(), H()); gtao?.setSize(W(), H());
  camera.aspect = W() / H(); camera.updateProjectionMatrix();
}
addEventListener('resize', resize);

// live loop, or stepped by the recorder
export function start() {
  resize();
  if (RECORD || STILL) {
    // the recorder calls __advance(dt) for each frame; awaiting a macrotask lets scripts react to finished tweens
    window.__advance = async (dt = 1 / 30, n = 1) => {
      for (let i = 0; i < n; i++) { step(dt); await new Promise(r => setTimeout(r, 0)); }
      applyCam(); render(); return { t: clock.t, stage: document.body.dataset.stage };
    };
    window.__ready = true; return;
  }
  let last = performance.now(), acc = 0, n = 0;
  const loop = now => {
    const raw = (now - last) / 1000, dt = Math.min(0.05, raw); last = now; step(dt); render(); requestAnimationFrame(loop);
    // keep it smooth on weak GPUs: when a 2-second average is under ~35 fps, drop one quality level
    if (raw > 0.2) { acc = 0; n = 0; }   // one long frame is a scene being built, not a slow GPU: start the count again
    else if (document.visibilityState === 'visible') { acc += raw; n++; }
    if (acc > 1.2) { const fps = n / acc; acc = 0; n = 0; if (fps < 40) lowerQuality(); }
  };
  requestAnimationFrame(loop);
}
