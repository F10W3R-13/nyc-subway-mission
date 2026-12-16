// Toy people with hips and shoulders, so they can walk, wave and tap a card.
// Same look as the board-game pawns: round head, cheeks, a backpack.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { tween, onTick, clock, lerp } from './core.js';

const cache = new Map();
const m = (c, o = {}) => { const k = c + JSON.stringify(o); if (!cache.has(k)) cache.set(k, new THREE.MeshStandardMaterial({ color: c, roughness: 0.82, ...o })); return cache.get(k); };
const basic = c => { const k = 'b' + c; if (!cache.has(k)) cache.set(k, new THREE.MeshBasicMaterial({ color: c })); return cache.get(k); };
const G = {
  leg: new THREE.CapsuleGeometry(0.036, 0.09, 4, 10).translate(0, -0.075, 0),
  shoe: new RoundedBoxGeometry(0.07, 0.04, 0.1, 2, 0.018),
  arm: new THREE.CapsuleGeometry(0.027, 0.1, 4, 8).translate(0, -0.07, 0),
  hand: new THREE.SphereGeometry(0.03, 10, 8),
  body: new THREE.CylinderGeometry(0.09, 0.118, 0.21, 20),
  head: new THREE.SphereGeometry(0.122, 28, 20),
  eye: new THREE.SphereGeometry(0.015, 10, 8),
  cheek: new THREE.SphereGeometry(0.019, 10, 8),
};

export function person({ jacket = 0x6a8caf, hair = 0x2a221e, pony = false, pants = 0x2f3550, skin = 0xf4caa4, bag = true, hat = null, height = 1 } = {}) {
  const g = new THREE.Group(), rig = new THREE.Group(); g.add(rig);
  const parts = {};
  for (const s of [-1, 1]) {
    const hip = new THREE.Group(); hip.position.set(s * 0.046, 0.15, 0); rig.add(hip);
    const leg = new THREE.Mesh(G.leg, m(pants)); hip.add(leg);
    const shoe = new THREE.Mesh(G.shoe, m(0x24242a)); shoe.position.set(0, -0.135, 0.015); hip.add(shoe);
    parts[s < 0 ? 'legL' : 'legR'] = hip;
    const sh = new THREE.Group(); sh.position.set(s * 0.108, 0.295, 0); sh.rotation.z = s * 0.12; rig.add(sh);
    const arm = new THREE.Mesh(G.arm, m(jacket)); sh.add(arm);
    const hand = new THREE.Mesh(G.hand, m(skin)); hand.position.y = -0.15; sh.add(hand);
    parts[s < 0 ? 'armL' : 'armR'] = sh;
  }
  const body = new THREE.Mesh(G.body, m(jacket)); body.position.y = 0.235; rig.add(body);
  const zip = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.17, 0.01), m(new THREE.Color(jacket).multiplyScalar(0.75).getHex())); zip.position.set(0, 0.235, 0.104); zip.rotation.x = -0.13; rig.add(zip);
  if (bag) { const pack = new THREE.Mesh(new RoundedBoxGeometry(0.15, 0.16, 0.075, 2, 0.028), m(new THREE.Color(jacket).multiplyScalar(0.62).getHex())); pack.position.set(0, 0.25, -0.115); rig.add(pack); }
  const head = new THREE.Group(); head.position.y = 0.45; rig.add(head); parts.head = head;
  head.add(new THREE.Mesh(G.head, m(skin)));
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.13, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.5), m(hair)); cap.position.y = 0.006; cap.rotation.x = -0.38; head.add(cap);
  const fringe = new THREE.Mesh(new THREE.SphereGeometry(0.128, 22, 10, -Math.PI * 0.42, Math.PI * 0.84, Math.PI * 0.18, Math.PI * 0.16), m(hair)); fringe.position.y = 0.01; head.add(fringe);
  if (pony) {
    const p = new THREE.Mesh(new THREE.SphereGeometry(0.062, 14, 10), m(hair)); p.position.set(0, 0.04, -0.14); p.scale.set(1, 1.15, 1); head.add(p); parts.pony = p;
    const tie = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.012, 6, 12), m(jacket)); tie.position.set(0, 0.05, -0.1); head.add(tie);
  }
  if (hat) { const h = new THREE.Mesh(new THREE.SphereGeometry(0.135, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.45), m(hat)); h.position.y = 0.012; head.add(h); const pom = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), m(0xffffff)); pom.position.y = 0.15; head.add(pom); }
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(G.eye, basic(0x1d1a1f)); eye.position.set(s * 0.043, 0.0, 0.113); head.add(eye);
    const ch = new THREE.Mesh(G.cheek, m(0xf29a8c, { transparent: true, opacity: 0.7 })); ch.scale.z = 0.4; ch.position.set(s * 0.068, -0.03, 0.1); head.add(ch);
  }
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.006, 6, 14, Math.PI), basic(0x5a2e2a)); smile.rotation.z = Math.PI; smile.position.set(0, -0.035, 0.118); head.add(smile);
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.scale.setScalar(2.6 * height);
  g.userData = { parts, rig, phase: Math.random() * 6, walk: 0, idle: true, look: 0, gesture: null };
  return g;
}

// pose every frame: walk cycle blends with an idle sway; gestures override one arm
export function animate(p, dt) {
  const u = p.userData, P = u.parts, w = u.walk;
  u.phase += dt * (w > 0.01 ? 9.5 * (u.speedK || 1) : 2.2);
  const s = Math.sin(u.phase);
  P.legL.rotation.x = s * 0.75 * w; P.legR.rotation.x = -s * 0.75 * w;
  P.armL.rotation.x = -s * 0.65 * w; P.armR.rotation.x = s * 0.65 * w;
  u.rig.position.y = Math.abs(Math.cos(u.phase)) * 0.018 * w + (1 - w) * Math.sin(u.phase) * 0.003;
  u.rig.rotation.z = Math.sin(u.phase) * 0.03 * w;
  P.head.rotation.y = lerp(P.head.rotation.y, u.look, 1 - Math.exp(-dt * 6));
  if (P.pony) P.pony.position.x = Math.sin(u.phase * 0.5) * 0.012 * (0.4 + w);
  if (u.gesture) u.gesture(P, clock.t - u.gestureT);
}
export function gesture(p, kind, dur = 1.2, which = 'armR') {
  const u = p.userData; u.gestureT = clock.t;
  const arm = u.parts[which], sg = which === 'armL' ? -1 : 1;
  u.gesture = (P, a) => {
    const k = Math.min(1, a / 0.25) * Math.min(1, Math.max(0, (dur - a) / 0.3));
    if (kind === 'tap') { arm.rotation.x = -1.35 * k; arm.rotation.z = sg * (0.12 + 0.55 * k); }
    if (kind === 'wave') { arm.rotation.x = -2.6 * k; arm.rotation.z = 0.5 * k + Math.sin(a * 14) * 0.35 * k; }
    if (kind === 'point') { arm.rotation.x = -1.5 * k; arm.rotation.z = -0.2 * k; }
    if (kind === 'talk') { P.head.position.y = 0.45 + Math.abs(Math.sin(a * 12)) * 0.006 * k; arm.rotation.x = -0.6 * k * (0.6 + 0.4 * Math.sin(a * 5)); }
    if (a > dur) { u.gesture = null; arm.rotation.z = sg * 0.12; }
  };
}
// walk along points [[x,y,z],...] at `speed` units/s; stairs are just points with a different y
export const WALKING = { n: 0 };   // how many of the players' characters are walking right now
export function walkPath(p, pts, speed = 1.6, { face } = {}) {
  const kid = !!p.userData.kid; if (kid) WALKING.n++;
  const v = pts.map(q => new THREE.Vector3(...q));
  v.unshift(p.position.clone());
  const seg = []; let L = 0;
  for (let i = 1; i < v.length; i++) { const d = v[i].distanceTo(v[i - 1]); seg.push([L, d]); L += d; }
  const u = p.userData; const y0 = p.rotation.y;
  return tween(L / speed, k => {
    const s = k * L; let i = seg.findIndex(([a, d]) => s <= a + d + 1e-6); if (i < 0) i = seg.length - 1;
    const [a, d] = seg[i], kk = d ? (s - a) / d : 1;
    p.position.lerpVectors(v[i], v[i + 1], kk);
    const dir = v[i + 1].clone().sub(v[i]); const flat = Math.hypot(dir.x, dir.z);
    if (flat > 0.05) { const want = Math.atan2(dir.x, dir.z); p.rotation.y = turnToward(p.rotation.y, want, 0.25); }
    u.speedK = flat > 0.05 && Math.abs(dir.y) / flat > 0.3 ? 0.75 : 1;
    u.walk = Math.min(1, k * L / 0.3, (L - k * L) / 0.3 + 0.05);
  }, k => k).then(() => { if (kid) WALKING.n--; u.walk = 0; if (face !== undefined) return turnTo(p, face); });
}
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const turnToward = (a, b, k) => a + wrap(b - a) * k;
export const turnTo = (p, ang, sec = 0.35) => { const a0 = p.rotation.y, d = wrap(ang - a0); return tween(sec, k => (p.rotation.y = a0 + d * k)); };
// people get animated every frame
export function crowdTick(list) { return onTick(dt => list.forEach(p => animate(p, dt))); }
