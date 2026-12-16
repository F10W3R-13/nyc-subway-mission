// Toy people with hips and shoulders, so they can walk, wave and tap a card.
// Same look as the board-game pawns: round head, cheeks, a backpack.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { tween, onTick, clock, lerp } from './core.js';

// A figure is six meshes (body, head, two legs, two arms): every small piece is merged into its limb and coloured
// per vertex, so one material draws the whole crowd.
const SKIN = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.58 });
const col = (c, k = 1) => new THREE.Color(c).multiplyScalar(k);
const mix = (a, b, k) => new THREE.Color(a).lerp(new THREE.Color(b), k);
const _o = new THREE.Object3D();
function put(list, geo, color, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) {
  _o.position.set(...p); _o.rotation.set(...r); _o.scale.set(...(typeof s === 'number' ? [s, s, s] : s)); _o.updateMatrix();
  const g = (geo.index ? geo.toNonIndexed() : geo.clone()).applyMatrix4(_o.matrix), n = g.attributes.position.count, c = new Float32Array(n * 3), k = color.isColor ? color : new THREE.Color(color);
  for (let i = 0; i < n; i++) { c[i * 3] = k.r; c[i * 3 + 1] = k.g; c[i * 3 + 2] = k.b; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.deleteAttribute('uv'); list.push(g);
}
const fuse = list => { const m = new THREE.Mesh(mergeGeometries(list), SKIN); m.castShadow = m.receiveShadow = true; return m; };
const sph = (r, w = 16, h = 12, ...a) => new THREE.SphereGeometry(r, w, h, ...a);
const lathe = (pts, seg = 22) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
const G = {
  ball: sph(1, 10, 7), ballHi: sph(1, 24, 16), dome: sph(1, 22, 9, 0, Math.PI * 2, 0, Math.PI * 0.54),
  leg: new THREE.CylinderGeometry(0.041, 0.035, 0.12, 10, 1, true).translate(0, -0.06, 0),
  arm: new THREE.CapsuleGeometry(0.03, 0.085, 3, 8).translate(0, -0.062, 0),
  rbox: new RoundedBoxGeometry(1, 1, 1, 1, 0.22),
  // a puffer coat: three soft rolls from hem to chest, then the shoulders
  coat: lathe((() => { const pts = [[0, 0.122]]; for (let i = 0; i <= 18; i++) { const k = i / 18, y = 0.122 + k * 0.178, base = 0.119 - 0.02 * k - 0.012 * k * k; pts.push([base + 0.0075 * Math.abs(Math.sin(k * Math.PI * 3)) - 0.004, y]); } pts.push([0.078, 0.322], [0.056, 0.342], [0, 0.348]); return pts; })(), 20),
  hem: new THREE.CylinderGeometry(0.113, 0.11, 0.022, 20, 1, true),
  fringe: sph(1, 14, 4, Math.PI / 2 - 1.2, 2.4, Math.PI * 0.2, Math.PI * 0.175),
  bob: sph(1, 18, 6, Math.PI / 2 + 0.95, Math.PI * 2 - 1.9, Math.PI * 0.3, Math.PI * 0.36),
  ring: new THREE.TorusGeometry(1, 0.22, 6, 16).rotateX(Math.PI / 2),
  smile: new THREE.TorusGeometry(0.016, 0.0045, 5, 10, Math.PI).rotateZ(Math.PI),
  cone: new THREE.ConeGeometry(1, 1, 8),
};
const geoCache = new Map();
// contrast colour for the bag and scarf, so the two players read apart even when they are small on screen
const accent = jacket => { const h = {}; new THREE.Color(jacket).getHSL(h); return new THREE.Color().setHSL((h.h + 0.52) % 1, Math.min(0.75, h.s * 0.9 + 0.1), 0.62); };

function parts3({ jacket, hair, pony, pants, skin, bag, hat }) {
  const key = [jacket, hair, pony, pants, skin, bag, hat].join();
  if (geoCache.has(key)) return geoCache.get(key);
  const J = col(jacket), Jd = col(jacket, 0.72), Jl = mix(jacket, 0xffffff, 0.22), acc = accent(jacket), S = col(skin), Sd = mix(skin, 0xe0705c, 0.45), Hc = col(hair), Hl = mix(hair, 0xffffff, 0.08);
  const sole = col(0xf6f3ec), shoeC = mix(jacket, 0x30303a, 0.75), ink = col(0x1d1a1f);
  // ---- body: a short puffer coat with a hem, two seams, a scarf, and the backpack
  const body = [];
  put(body, G.coat, J);
  put(body, G.hem, Jd, [0, 0.128, 0]);
  put(body, G.rbox, Jd, [0, 0.225, 0.107], [-0.115, 0, 0], [0.011, 0.19, 0.012]);                // zip
  put(body, G.ring, acc, [0, 0.35, 0.004], [0.1, 0, 0], [0.064, 0.11, 0.068]);                   // scarf
  put(body, G.rbox, acc, [0.042, 0.315, 0.082], [-0.2, 0, -0.1], [0.045, 0.06, 0.02]);           // scarf end
  put(body, G.ball, Jl, [0, 0.325, -0.085], [0.5, 0, 0], [0.085, 0.05, 0.055]);                  // hood, folded down
  if (bag) {
    const B = mix(acc, 0x2a2f4a, 0.35), Bd = mix(acc, 0x20243a, 0.6);
    put(body, G.rbox, B, [0, 0.245, -0.128], [0.06, 0, 0], [0.165, 0.185, 0.085]);
    put(body, G.rbox, Bd, [0, 0.205, -0.172], [0.06, 0, 0], [0.115, 0.075, 0.03]);               // front pocket
    put(body, G.rbox, sole, [0, 0.212, -0.189], [0.06, 0, 0], [0.03, 0.012, 0.008]);             // zip pull
    put(body, G.ring, Bd, [0, 0.345, -0.118], [Math.PI / 2, 0, 0], [0.022, 0.03, 0.022]);        // top handle
    for (const s of [-1, 1]) put(body, G.rbox, Bd, [s * 0.076, 0.285, 0.062], [-0.3, 0, s * 0.16], [0.02, 0.085, 0.012]);   // straps
  }
  // ---- legs: trousers into chunky sneakers with a white sole
  const leg = [];
  put(leg, G.leg, col(pants)); put(leg, G.ball, col(pants), [0, -0.002, 0], [0, 0, 0], 0.041);
  put(leg, G.rbox, shoeC, [0, -0.128, 0.017], [0, 0, 0], [0.078, 0.05, 0.122]);
  put(leg, G.rbox, sole, [0, -0.15, 0.018], [0, 0, 0], [0.084, 0.02, 0.13]);
  put(leg, G.ball, sole, [0, -0.133, 0.066], [0, 0, 0], [0.034, 0.02, 0.022]);                   // toe cap
  put(leg, G.rbox, acc, [0, -0.108, 0.03], [0.3, 0, 0], [0.05, 0.012, 0.045]);                   // laces
  // ---- arms: sleeve, cuff, mitten
  const arm = [];
  put(arm, G.arm, J); put(arm, G.ring, Jd, [0, -0.118, 0], [0, 0, 0], [0.029, 0.03, 0.029]);
  put(arm, G.ball, S, [0, -0.15, 0], [0, 0, 0], [0.031, 0.034, 0.031]); put(arm, G.ball, S, [0, -0.145, 0.024], [0, 0, 0], 0.014);
  // ---- head: big, slightly flattened, with ears and a real haircut
  const head = [];
  put(head, G.ballHi, S, [0, -0.004, 0], [0, 0, 0], [0.129, 0.119, 0.124]);
  for (const s of [-1, 1]) {
    put(head, G.ball, S, [s * 0.124, -0.012, 0.004], [0, 0, 0], [0.018, 0.027, 0.022]);
    put(head, G.ball, ink, [s * 0.046, 0.0, 0.112], [0, s * 0.38, 0], [0.0165, 0.0235, 0.012]);  // eyes
    put(head, G.ball, col(0xffffff, 1.6), [s * 0.046 + 0.006, 0.009, 0.122], [0, 0, 0], 0.0058); // glint
    put(head, G.rbox, Hc, [s * 0.047, 0.035, 0.115], [0, s * 0.38, -s * 0.16], [0.03, 0.007, 0.008]);   // eyebrow
    put(head, G.ball, Sd, [s * 0.079, -0.034, 0.092], [0, s * 0.72, 0], [0.021, 0.015, 0.006]);  // blush
  }
  put(head, G.smile, col(0x7a4038), [0, -0.036, 0.1145]);
  put(head, G.ball, mix(skin, 0xd98a6a, 0.35), [0, -0.012, 0.125], [0, 0, 0], [0.011, 0.009, 0.008]);   // nose
  if (hat) {
    put(head, G.dome, col(hat), [0, 0.012, -0.004], [-0.16, 0, 0], [0.136, 0.14, 0.134]);
    put(head, G.ring, col(hat, 0.78), [0, 0.03, -0.006], [-0.16, 0, 0], [0.126, 0.095, 0.126]);
    put(head, G.ball, sole, [0, 0.162, -0.03], [0, 0, 0], 0.036);
    put(head, G.ball, Hc, [0, -0.03, -0.07], [0, 0, 0], [0.11, 0.08, 0.07]);                     // hair under the hat
  } else {
    put(head, G.dome, Hc, [0, 0.008, -0.008], [-0.42, 0, 0], [0.137, 0.136, 0.137]);
    put(head, G.ball, Hc, [0, -0.02, -0.072], [0, 0, 0], [0.118, 0.1, 0.075]);                   // back of the head
    if (pony) {
      // straight fringe, a bob down to the jaw, and a high ponytail in a scrunchie
      put(head, G.fringe, Hc, [0, 0.0, 0.002], [0.1, 0, 0], [0.1315, 0.137, 0.1295]);
      put(head, G.bob, Hc, [0, 0.004, 0], [0, 0, 0], [0.1335, 0.134, 0.13]);
      put(head, G.ring, acc, [0, 0.092, -0.108], [0.9, 0, 0], [0.03, 0.05, 0.03]);
    } else {
      // side-swept fringe, short sides and a tuft on the crown
      put(head, G.fringe, Hc, [0, 0.004, 0.002], [0.1, 0, -0.2], [0.1315, 0.137, 0.1295]);
      put(head, G.bob, Hc, [0, 0.022, 0], [0, 0, 0], [0.1335, 0.11, 0.13]);
      put(head, G.cone, Hc, [0.012, 0.14, -0.02], [0.2, 0, -0.5], [0.016, 0.045, 0.016]);
    }
  }
  const tail = [];
  if (pony && !hat) { put(tail, G.ball, Hc, [0, -0.025, -0.02], [0.5, 0, 0], [0.045, 0.08, 0.042]); put(tail, G.cone, Hc, [0, -0.1, -0.052], [Math.PI + 0.45, 0, 0], [0.03, 0.07, 0.028]); }
  const out = { body: mergeGeometries(body), leg: mergeGeometries(leg), arm: mergeGeometries(arm), head: mergeGeometries(head), tail: tail.length ? mergeGeometries(tail) : null };
  geoCache.set(key, out); return out;
}
const piece = g => { const m = new THREE.Mesh(g, SKIN); m.castShadow = m.receiveShadow = true; return m; };

export function person({ jacket = 0x6a8caf, hair = 0x2a221e, pony = false, pants = 0x2f3550, skin = 0xf6cfae, bag = true, hat = null, height = 1 } = {}) {
  const g = new THREE.Group(), rig = new THREE.Group(); g.add(rig);
  const geo = parts3({ jacket, hair, pony, pants, skin, bag, hat }), parts = {};
  for (const s of [-1, 1]) {
    const hip = new THREE.Group(); hip.position.set(s * 0.048, 0.15, 0); rig.add(hip); hip.add(piece(geo.leg)); parts[s < 0 ? 'legL' : 'legR'] = hip;
    const sh = new THREE.Group(); sh.position.set(s * 0.112, 0.3, 0); sh.rotation.z = s * 0.12; rig.add(sh); sh.add(piece(geo.arm)); parts[s < 0 ? 'armL' : 'armR'] = sh;
  }
  rig.add(piece(geo.body));
  const head = new THREE.Group(); head.position.y = 0.45; rig.add(head); parts.head = head; head.add(piece(geo.head));
  if (geo.tail) { const p = new THREE.Group(); p.position.set(0, 0.095, -0.125); p.add(piece(geo.tail)); head.add(p); parts.pony = p; parts.ponyX = 0; }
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
  if (P.pony) { P.pony.rotation.z = Math.sin(u.phase * 0.5) * 0.16 * (0.3 + w); P.pony.rotation.x = Math.abs(Math.sin(u.phase)) * 0.25 * w; }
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
