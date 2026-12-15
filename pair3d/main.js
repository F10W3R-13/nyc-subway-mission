// Diorama NYC style frame: one Three.js scene that later becomes the game's stage.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { STATIONS, LINES, MISSIONS } from './network.js';
import { createGame } from './game.js';
import '../pair/stt.js';

const STILL = new URLSearchParams(location.search).has('still');

// ---------- seeded random so the city is the same every load ----------
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const pick = a => a[Math.floor(rnd() * a.length)];

// ---------- palette ----------
const P = {
  water: 0x4aa6a8, fog: 0x9fd6cf,
  street: 0xc8bfae, walk: 0xf3ecdf, seawall: 0xcdb895, rock: 0x8e7a63,
  park: 0x9cc27a, tree: [0x7fae6a, 0x6a9e5f, 0x93bb72, 0xa6c47a],
  walls: [0xf3e8d2, 0xf3e8d2, 0xeadbbf, 0xeadbbf, 0xe4d6c2, 0xd9cdbd, 0xdca88f, 0xe6b8ab, 0xbfcfb4, 0xbccbd6, 0xd99a7c, 0xf7f1e6],
  tall: [0xe4e5e1, 0xd3d9db, 0xece1cc, 0xc6d0d6, 0xf2eadb],
  navy: 0x1d2440,
};

// ---------- map: real Midtown network (network.js) ----------
const ST = STATIONS;
const MISSION = MISSIONS.empire;
const GOAL = MISSION.goalPos;
const START = ST[MISSION.start];
// every ribbon as a list of axis-aligned segments
const SEGS = [];
for (const l of LINES) for (let i = 0; i < l.path.length - 1; i++) {
  const [ax, az] = l.path[i], [bx, bz] = l.path[i + 1];
  SEGS.push({ line: l, ax, az, bx, bz });
}

// Island outline (a slice of Midtown), x east, z south.
const ISLAND = [
  [-10.1, -8.2], [-5, -8.6], [1, -8.4], [7, -8.8], [10.4, -8.2], [10.9, -4], [10.5, 1],
  [11.0, 5.5], [10.3, 9.4], [5, 9.9], [-1, 9.6], [-6, 10.0], [-10.2, 9.4], [-10.7, 5],
  [-10.2, 0], [-10.6, -4.5],
];
function inPoly(x, z, poly = ISLAND) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}

// ---------- renderer / scene ----------
const W = () => window.innerWidth, H = () => window.innerHeight;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: STILL });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(W(), H());
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.06;
document.getElementById('stage').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(P.fog);
scene.fog = new THREE.Fog(P.fog, 52, 95);

const camera = new THREE.PerspectiveCamera(22, W() / H(), 1, 300);
const target = new THREE.Vector3(0.4, 0, 2.2);
// camera per screen: menus look across the island, play looks down on the map, result is close on the goal
const SHOTS = {
  title:  { t: [-3.4, 0, -2.6], dist: 60, el: 34, az: -32, fov: 22, focus: 0.5, band: 0.16, blur: 3.0 },
  menu:   { t: [-4.6, 0, -2.2], dist: 60, el: 36, az: -26, fov: 22, focus: 0.5, band: 0.14, blur: 3.4 },
  play:   { t: [0.4, 0, 2.2], dist: 52, el: 58, az: -10, fov: 22, focus: 0.47, band: 0.22, blur: 2.6 },
  result: { t: [2.6, 2.4, 5.2], dist: 30, el: 24, az: -22, fov: 24, focus: 0.5, band: 0.12, blur: 3.6 },
};
let shot = SHOTS.play, orbit = 0;
// live camera state; shots and beats tween it
const cam = { t: [...SHOTS.play.t], dist: 52, el: 58, az: -10, fov: 22, focus: 0.47, band: 0.22, blur: 2.6 };
let camAnim = null, follow = null;
const ease = k => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
function camTo(spec, ms = 1500) {
  const to = { ...cam, ...spec, t: spec.t ? [...spec.t] : [...cam.t] };
  if (STILL || !ms) { Object.assign(cam, to); camAnim = null; applyCam(); return Promise.resolve(); }
  const from = { ...cam, t: [...cam.t] };
  return new Promise(res => (camAnim = { from, to, t0: performance.now(), ms, res }));
}
function stepCam(now) {
  if (camAnim) {
    const { from, to, t0, ms, res } = camAnim, k = ease(Math.min(1, (now - t0) / ms));
    for (const key of ['dist', 'el', 'az', 'fov', 'focus', 'band', 'blur']) cam[key] = from[key] + (to[key] - from[key]) * k;
    for (let i = 0; i < 3; i++) cam.t[i] = from.t[i] + (to.t[i] - from.t[i]) * k;
    if (k >= 1) { camAnim = null; res(); }
  } else if (follow) {
    const p = follow.position; cam.t[0] += (p.x + 0.24 - cam.t[0]) * 0.08; cam.t[2] += (p.z - cam.t[2]) * 0.08; cam.t[1] += (0.3 - cam.t[1]) * 0.08;
  }
  applyCam();
}
function applyCam() {
  Object.assign(shot, {}); placeCamera();
  if (typeof tsH !== 'undefined') {
    tsH.uniforms.focus.value = tsV.uniforms.focus.value = cam.focus;
    tsH.uniforms.band.value = tsV.uniforms.band.value = cam.band;
    tsH.uniforms.amount.value = tsV.uniforms.amount.value = cam.blur;
  }
}
function placeCamera() {
  target.set(...cam.t); camera.fov = cam.fov; camera.updateProjectionMatrix();
  const dist = cam.dist, el = THREE.MathUtils.degToRad(cam.el), az = THREE.MathUtils.degToRad(cam.az + orbit);
  camera.position.set(
    target.x + dist * Math.cos(el) * Math.sin(az),
    target.y + dist * Math.sin(el),
    target.z + dist * Math.cos(el) * Math.cos(az));
  camera.lookAt(target);
  camera.updateMatrixWorld();
}
placeCamera();

// light: warm side light from front-left, cool sky fill
scene.add(new THREE.HemisphereLight(0xd9eef3, 0xbfa888, 1.5));
const sun = new THREE.DirectionalLight(0xffdfb4, 2.7);
sun.position.set(-17, 20, 9);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 10, far: 60 });
sun.shadow.bias = -0.0025;
sun.shadow.normalBias = 0.06;
sun.shadow.radius = 3;
scene.add(sun);

const lambert = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, ...extra });
const VC = new THREE.MeshLambertMaterial({ vertexColors: true });

// merged-geometry helpers: everything static goes into a few big meshes
const bucket = [];
function box(w, h, d, x, y, z, color, ry = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (ry) g.rotateY(ry);
  g.translate(x, y + h / 2, z);
  return tint(g, color);
}
function tint(g, color) {
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  if (g.index) return g.toNonIndexed();
  return g;
}
function add(g) { bucket.push(g.index ? g.toNonIndexed() : g); }
function flush(cast = true) {
  const m = new THREE.Mesh(mergeGeometries(bucket.splice(0)), VC);
  m.castShadow = cast; m.receiveShadow = true; scene.add(m); return m;
}

// ---------- water ----------
const water = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), lambert(P.water));
water.rotation.x = -Math.PI / 2; water.position.y = -0.62; water.receiveShadow = true;
scene.add(water);

// ---------- island slab ----------
{
  const shape = new THREE.Shape(ISLAND.map(([x, z]) => new THREE.Vector2(x, -z)));
  const top = new THREE.ExtrudeGeometry(shape, { depth: 0.9, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 1 });
  top.rotateX(-Math.PI / 2); top.translate(0, -0.9, 0);
  const m = new THREE.Mesh(top, [lambert(P.street), lambert(P.seawall)]);
  m.receiveShadow = true; m.castShadow = true; scene.add(m);
  // darker rock skirt under the waterline + white foam ring
  const skirt = new THREE.ExtrudeGeometry(shape, { depth: 0.6, bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.22, bevelSegments: 1 });
  skirt.rotateX(-Math.PI / 2); skirt.translate(0, -1.3, 0);
  scene.add(new THREE.Mesh(skirt, lambert(P.rock)));
  const foamShape = new THREE.Shape(ISLAND.map(([x, z]) => new THREE.Vector2(x * 1.035, -z * 1.035)));
  foamShape.holes.push(new THREE.Path(ISLAND.map(([x, z]) => new THREE.Vector2(x, -z)).reverse()));
  const foam = new THREE.Mesh(new THREE.ShapeGeometry(foamShape), new THREE.MeshBasicMaterial({ color: 0xe9f7f2, transparent: true, opacity: 0.75, fog: true }));
  foam.rotation.x = -Math.PI / 2; foam.position.y = -0.6; scene.add(foam);
  const foam2 = foam.clone(); foam2.scale.setScalar(1.035); foam2.material = foam.material.clone(); foam2.material.opacity = 0.28; foam2.position.y = -0.605; scene.add(foam2);
}

// ---------- grid ----------
const AVES = [-12, -9, -6, -3, 0, 3, 6, 9, 12];          // avenue centre lines (x)
const STREETS = []; for (let k = -5; k <= 10; k++) STREETS.push(-3 + k * 1.3334); // street centre lines (z)
const AVE_W = 0.62, ST_W = 0.34;
// avenues and streets that carry a subway line are wide boulevards so the line reads
const onAve = x => SEGS.some(g => g.ax === g.bx && Math.abs(g.ax - x) < 0.01);
const onSt = z => SEGS.some(g => g.az === g.bz && Math.abs(g.az - z) < 0.01);
const aveW = x => (onAve(x) ? 0.98 : AVE_W);
const stW = z => (onSt(z) ? 0.78 : ST_W);
function nearLine(x, z) {
  let d = 99;
  for (const g of SEGS) {
    const minx = Math.min(g.ax, g.bx), maxx = Math.max(g.ax, g.bx), minz = Math.min(g.az, g.bz), maxz = Math.max(g.az, g.bz);
    const cx = Math.max(minx, Math.min(maxx, x)), cz = Math.max(minz, Math.min(maxz, z));
    d = Math.min(d, Math.hypot(x - cx, z - cz));
  }
  return d;
}

// what sits on each block
// footprints of hand-made landmarks; generic lots that overlap them are skipped
const EXCL = [
  [-7.8, -6.8, -4.1, -3.3], [-5.25, -4.25, -4.1, -3.3], [-6.45, -5.55, -5.7, -5.0], [-7.8, -6.9, -2.6, -1.8], // Times Sq
  [4.9, 7.1, -4.15, -3.25], [5.0, 7.0, -5.2, -4.4], [7.5, 8.5, -4.2, -3.3], // Grand Central, MetLife, Chrysler
  [-1.85, 1.85, 5.1, 6.25], // goal block
];
const park = { x0: -2.69, x1: -0.31, z0: -4.166 + ST_W / 2, z1: -3 - ST_W / 2 };

function heightAt(x, z) {
  let h = 0.55 + rnd() * 0.95;
  if (z < -4.4) h = 1.3 + rnd() * 2.7;                // skyline behind 42nd St
  else if (z < -3) h = 0.9 + rnd() * 1.2;
  if (Math.abs(x) > 7.6 && z > -3) h = 0.7 + rnd() * 1.6;
  const dl = nearLine(x, z);
  if (dl < 1.7) h = Math.min(h, 0.4 + rnd() * 0.25);
  if (Math.hypot(x - GOAL.x, z - GOAL.z) < 3.2) h = Math.min(h, 0.4 + rnd() * 0.3);
  if (z > 7.8) h = Math.min(h, 0.5 + rnd() * 0.7);
  if (z > 6 && Math.abs(x - GOAL.x) < 4) h = Math.min(h, 0.35 + rnd() * 0.2);
  // a line just north of a block hides behind it from the camera: keep the block in front low
  if (SEGS.some(g => g.az === g.bz && z > g.az && z - g.az < 2.2 && x > Math.min(g.ax, g.bx) - 0.5 && x < Math.max(g.ax, g.bx) + 0.5)) h = Math.min(h, 0.45 + rnd() * 0.3);
  return h;
}

// ---------- windows (instanced quads on facades) ----------
const winGeo = new THREE.PlaneGeometry(1, 1);
const winMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
const winList = [];
function windows(x0, x1, z0, z1, y0, y1, wallColor, opts = {}) {
  const rowH = opts.rowH || 0.2, colW = opts.colW || 0.17, ww = opts.ww || 0.085, wh = opts.wh || 0.1;
  const base = new THREE.Color(wallColor);
  const glass = base.clone().lerp(new THREE.Color(0x3d4a63), 0.55);
  const faces = [
    { n: [0, 0, 1], a: x0, b: x1, fixed: z1, axis: 'x' },
    { n: [1, 0, 0], a: z0, b: z1, fixed: x1, axis: 'z' },
    { n: [-1, 0, 0], a: z0, b: z1, fixed: x0, axis: 'z' },
  ];
  for (const f of faces) {
    const len = f.b - f.a, cols = Math.floor((len - 0.08) / colW);
    if (cols < 1) continue;
    const pad = (len - cols * colW) / 2;
    for (let y = y0 + 0.16; y < y1 - 0.12; y += rowH) {
      for (let c = 0; c < cols; c++) {
        const t = f.a + pad + colW * (c + 0.5);
        const lit = rnd() < 0.05;
        winList.push({
          p: f.axis === 'x' ? [t, y, f.fixed + 0.004] : [f.fixed + 0.004 * f.n[0], y, t],
          ry: f.axis === 'x' ? 0 : (f.n[0] > 0 ? Math.PI / 2 : -Math.PI / 2),
          s: [ww, wh], c: lit ? new THREE.Color(0xffd58f) : glass,
        });
      }
    }
  }
}
function flushWindows() {
  const m = new THREE.InstancedMesh(winGeo, winMat, winList.length);
  const o = new THREE.Object3D();
  winList.forEach((w, i) => {
    o.position.set(...w.p); o.rotation.set(0, w.ry, 0); o.scale.set(w.s[0], w.s[1], 1); o.updateMatrix();
    m.setMatrixAt(i, o.matrix); m.setColorAt(i, w.c);
  });
  m.receiveShadow = true; scene.add(m);
}

// ---------- rooftop props ----------
function waterTower(x, y, z) {
  const wood = 0x8b5e3c;
  for (const [dx, dz] of [[-0.06, -0.06], [0.06, -0.06], [-0.06, 0.06], [0.06, 0.06]]) add(box(0.018, 0.1, 0.018, x + dx, y, z + dz, 0x4a3b30));
  const tank = new THREE.CylinderGeometry(0.095, 0.095, 0.15, 10); tank.translate(x, y + 0.1 + 0.075, z); add(tint(tank, wood));
  const roof = new THREE.ConeGeometry(0.105, 0.09, 10); roof.translate(x, y + 0.25 + 0.045, z); add(tint(roof, 0x5c4335));
}
function building(x0, x1, z0, z1, h, color) {
  const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const top = new THREE.Color(color).offsetHSL(0, -0.03, 0.06).getHex();
  add(box(w, h, d, cx, 0.06, cz, color));
  add(box(w + 0.04, 0.07, d + 0.04, cx, 0.06 + h - 0.05, cz, top)); // cornice (top sits above the roof: no z-fighting)
  windows(x0, x1, z0, z1, 0.06, 0.06 + h, color);
  let y = 0.08 + h;
  if (h > 2.1) { // setbacks, art-deco Manhattan
    const k = 0.72, w2 = w * k, d2 = d * k, h2 = 0.4 + rnd() * h * 0.35;
    add(box(w2, h2, d2, cx, y, cz, color));
    add(box(w2 + 0.03, 0.06, d2 + 0.03, cx, y + h2 - 0.04, cz, top));
    windows(cx - w2 / 2, cx + w2 / 2, cz - d2 / 2, cz + d2 / 2, y, y + h2, color);
    y += h2 + 0.02;
    if (rnd() < 0.5) { add(box(w2 * 0.6, 0.25, d2 * 0.6, cx, y, cz, top)); y += 0.25; }
  }
  if (h < 1.9 && w > 0.4 && rnd() < 0.14) waterTower(cx + (rnd() - 0.5) * w * 0.4, y, cz + (rnd() - 0.5) * d * 0.3);
  else if (rnd() < 0.3) add(box(0.16 + rnd() * 0.15, 0.08, 0.12, cx + (rnd() - 0.5) * w * 0.5, y, cz + (rnd() - 0.5) * d * 0.4, 0xb8b4ad));
}

// ---------- blocks ----------
const blocked = (x0, x1, z0, z1) => EXCL.some(e => x1 > e[0] && x0 < e[1] && z1 > e[2] && z0 < e[3]);
for (let i = 0; i < AVES.length - 1; i++) {
  for (let j = 0; j < STREETS.length - 1; j++) {
    const x0 = AVES[i] + aveW(AVES[i]) / 2, x1 = AVES[i + 1] - aveW(AVES[i + 1]) / 2;
    const z0 = STREETS[j] + stW(STREETS[j]) / 2, z1 = STREETS[j + 1] - stW(STREETS[j + 1]) / 2;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const corners = [[x0, z0], [x1, z0], [x0, z1], [x1, z1]].filter(([x, z]) => inPoly(x, z)).length;
    if (corners < 4) { // waterfront: lawns and trees where the grid runs out
      for (let k = 0; k < 7; k++) {
        const tx = x0 + rnd() * (x1 - x0), tz = z0 + rnd() * (z1 - z0);
        if (!inPoly(tx, tz) || !inPoly(tx + 0.3, tz + 0.3) || !inPoly(tx - 0.3, tz - 0.3)) continue;
        const lawn = new THREE.CylinderGeometry(0.35 + rnd() * 0.3, 0.4 + rnd() * 0.3, 0.04, 7); lawn.translate(tx, 0.02, tz); add(tint(lawn, P.park));
        tree(tx + (rnd() - 0.5) * 0.3, tz + (rnd() - 0.5) * 0.3, 0.8 + rnd() * 0.4, 0.04);
      }
      continue;
    }
    add(box(x1 - x0, 0.06, z1 - z0, cx, 0, cz, P.walk)); // sidewalk slab
    if (cx > park.x0 && cx < park.x1 && cz > park.z0 && cz < park.z1) { bryantPark(x0, x1, z0, z1); continue; }
    // split the block into lots: two rows, random widths
    const rows = rnd() < 0.75 ? 2 : 1;
    for (let r = 0; r < rows; r++) {
      const rz0 = z0 + 0.06 + (r * (z1 - z0 - 0.12)) / rows, rz1 = z0 + 0.06 + ((r + 1) * (z1 - z0 - 0.12)) / rows;
      let x = x0 + 0.06;
      while (x < x1 - 0.1) {
        let w = 0.35 + rnd() * 0.75;
        if (x1 - 0.06 - (x + w) < 0.3) w = x1 - 0.06 - x;
        const lx0 = x + 0.01, lx1 = x + w - 0.01, mx = (lx0 + lx1) / 2, mz = (rz0 + rz1) / 2;
        if (blocked(lx0, lx1, rz0, rz1)) { if (rnd() < 0.5) tree(mx, mz, 0.8); x += w; continue; }
        const h = heightAt(mx, mz);
        const palette = h > 2.2 ? P.tall : P.walls;
        building(lx0, lx1, rz0 + 0.01, rz1 - 0.01, h, pick(palette));
        x += w;
      }
    }
  }
}

// ---------- Bryant Park ----------
function tree(x, z, s = 1, base = 0.06) {
  const t = new THREE.CylinderGeometry(0.025 * s, 0.035 * s, 0.16 * s, 5); t.translate(x, base + 0.08 * s, z); add(tint(t, 0x6b4f3a));
  const c = new THREE.IcosahedronGeometry(0.17 * s, 0); c.translate(x, base + 0.24 * s, z); add(tint(c, pick(P.tree)));
}
function bryantPark(x0, x1, z0, z1) {
  add(box(x1 - x0 - 0.1, 0.03, z1 - z0 - 0.1, (x0 + x1) / 2, 0.06, (z0 + z1) / 2, P.park));
  add(box((x1 - x0) * 0.42, 0.012, (z1 - z0) * 0.5, (x0 + x1) / 2 - 0.25, 0.09, (z0 + z1) / 2, 0xb6d58e)); // lawn
  // library at the east end
  add(box(0.6, 0.38, z1 - z0 - 0.2, x1 - 0.38, 0.06, (z0 + z1) / 2, 0xeee3cc));
  add(box(0.66, 0.05, z1 - z0 - 0.14, x1 - 0.38, 0.44, (z0 + z1) / 2, 0xf6efe0));
  for (let i = 0; i < 16; i++) {
    const tx = x0 + 0.15 + rnd() * (x1 - x0 - 0.95), tz = z0 + 0.12 + rnd() * (z1 - z0 - 0.24);
    if (Math.abs(tz - (z0 + z1) / 2) < 0.16 && tx > x0 + 0.5 && tx < x1 - 1.2) continue;
    tree(tx, tz, 0.85 + rnd() * 0.35, 0.09);
  }
}

// ---------- landmarks ----------
function slab(w, h, d, x, y, z, color, win = true, opts) {
  add(box(w, h, d, x, y, z, color));
  if (win) windows(x - w / 2, x + w / 2, z - d / 2, z + d / 2, y, y + h, color, opts);
}
// Empire State Building on the goal block
function empireState(x, z) {
  const start = bucket.length, wstart = winList.length;
  const c = 0xeadfc8, c2 = 0xd9ccb2;
  const narrow = { colW: 0.11, ww: 0.05, rowH: 0.16, wh: 0.1 };
  slab(1.5, 0.55, 0.9, x, 0.06, z, c2, true, narrow);
  slab(1.05, 2.5, 0.68, x, 0.61, z, c, true, narrow);
  add(box(1.12, 0.05, 0.74, x, 3.06, z, 0xf4ecdc));
  slab(0.74, 0.5, 0.48, x, 3.11, z, c, true, narrow);
  slab(0.5, 0.35, 0.34, x, 3.61, z, c, true, narrow);
  slab(0.34, 0.3, 0.26, x, 3.96, z, 0xf0e6d2, false);
  const crown = new THREE.CylinderGeometry(0.1, 0.15, 0.3, 8); crown.translate(x, 4.41, z); add(tint(crown, 0xf4ecdc));
  const mast = new THREE.CylinderGeometry(0.018, 0.05, 0.9, 6); mast.translate(x, 5.0, z); add(tint(mast, 0xd8d2c4));
  for (let i = start; i < bucket.length; i++) bucket[i].scale(1.12, 1.4, 1.12).translate(-x * 0.12, 0, -z * 0.12);
  for (let i = wstart; i < winList.length; i++) { const w = winList[i]; w.p = [x + (w.p[0] - x) * 1.12, w.p[1] * 1.4, z + (w.p[2] - z) * 1.12]; w.s = [w.s[0] * 1.12, w.s[1] * 1.4]; }
}
// Chrysler, behind Grand Central
function chrysler(x, z) {
  const c = 0xd5d9dc;
  slab(0.9, 1.4, 0.8, x, 0.06, z, 0xc6cbd0);
  slab(0.62, 2.2, 0.62, x, 1.46, z, c, true, { colW: 0.12, ww: 0.06 });
  let y = 3.66;
  for (let i = 0; i < 4; i++) { const s = 0.56 - i * 0.11; add(box(s, 0.17, s, x, y, z, i % 2 ? 0xe9ecee : 0xaab3ba)); y += 0.17; }
  const sp = new THREE.ConeGeometry(0.07, 0.75, 6); sp.translate(x, y + 0.37, z); add(tint(sp, 0xe9ecee));
}
// Grand Central terminal + the big slab behind it
function grandCentral(x, z) {
  add(box(2.1, 0.62, 0.78, x, 0.06, z, 0xe9d6af));
  add(box(2.2, 0.06, 0.86, x, 0.68, z, 0xf3e7cc));
  add(box(1.3, 0.1, 0.7, x, 0.74, z, 0x8fb5a3)); // green copper roof
  for (const dx of [-0.45, 0, 0.45]) add(box(0.26, 0.42, 0.02, x + dx, 0.12, z + 0.39, 0x5d6a80)); // arched windows
  for (const dx of [-0.68, -0.23, 0.23, 0.68]) add(box(0.07, 0.56, 0.05, x + dx, 0.06, z + 0.4, 0xf3e7cc)); // columns
  const clock = new THREE.CylinderGeometry(0.09, 0.09, 0.02, 14); clock.rotateX(Math.PI / 2); clock.translate(x, 0.82, z + 0.36); add(tint(clock, 0xf6c453));
  // MetLife slab behind
  slab(1.9, 3.3, 0.7, x, 0.06, z - 1.1, 0xc4ccd2, true, { colW: 0.12, ww: 0.07, rowH: 0.16 });
  add(box(1.95, 0.08, 0.75, x, 3.36, z - 1.1, 0xdde2e6));
}
// Times Square billboards
const signs = [];
function timesSquare() {
  const cols = [0xff4f8b, 0x3fd2ff, 0xffd23f, 0xff7a3d, 0x7d5cff, 0x46e0a0];
  const towers = [
    [-7.3, -3.7, 0.95, 0.75, 2.6, 0xd8d3cb], [-4.75, -3.7, 0.95, 0.75, 2.2, 0xcfc8be],
    [-6.0, -5.35, 0.8, 0.7, 3.2, 0xe1dbd2], [-7.35, -2.2, 0.85, 0.75, 0.8, 0xd6cfc4],
  ];
  for (const [x, z, w, d, h, c] of towers) {
    slab(w, h, d, x, 0.06, z, c, true);
    add(box(w + 0.03, 0.07, d + 0.03, x, h + 0.01, z, 0xeeeae4));
    // billboards on the south face and side
    let y = 0.32;
    while (y < Math.min(h - 0.2, 2.0)) {
      const bh = 0.22 + rnd() * 0.25;
      signs.push({ w: w * (0.6 + rnd() * 0.35), h: bh, x: x + (rnd() - 0.5) * w * 0.15, y: y + bh / 2, z: z + d / 2 + 0.02, ry: 0, c: pick(cols) });
      if (rnd() < 0.8) signs.push({ w: d * 0.7, h: bh * 0.9, x: x + (x < -6 ? w / 2 : -w / 2) + (x < -6 ? 0.02 : -0.02), y: y + bh / 2, z, ry: x < -6 ? Math.PI / 2 : -Math.PI / 2, c: pick(cols) });
      y += bh + 0.08;
    }
  }
  for (const s of signs) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(s.w, s.h), new THREE.MeshBasicMaterial({ color: new THREE.Color(s.c).multiplyScalar(1.15), toneMapped: false }));
    m.position.set(s.x, s.y, s.z); m.rotation.y = s.ry; scene.add(m);
  }
}

timesSquare();
grandCentral(6, -3.7);
chrysler(8.0, -3.75);
empireState(GOAL.x, GOAL.z);

// street trees and waterfront piers
for (let i = 0; i < 70; i++) {
  const ave = pick(AVES), z = -8 + rnd() * 18.5, side = rnd() < 0.5 ? -1 : 1;
  const x = ave + side * (AVE_W / 2 + 0.07);
  if (!inPoly(x, z) || nearLine(x, z) < 0.9 || EXCL.some(e => x > e[0] - 0.1 && x < e[1] + 0.1 && z > e[2] - 0.1 && z < e[3] + 0.1)) continue;
  tree(x, z, 0.55 + rnd() * 0.2);
}
for (const z of [-6.2, -1.6, 2.9, 7.6]) {
  add(box(1.9, 0.12, 0.55, -11.4, -0.6, z, 0xbfae90));
  add(box(1.2, 0.3, 0.4, -11.55, -0.48, z, 0xd9cbb0));
}
for (const z of [-5.0, 3.6]) add(box(1.4, 0.12, 0.45, 11.5, -0.6, z, 0xbfae90));
flush();
flushWindows();

// ---------- subway lines: flat thick ribbons on the street ----------
// Each ribbon is its own mesh (normal + suspended look), so events can switch a line off.
function ribbon(ax, az, bx, bz, color, y = 0.06, w = 0.5) {
  const len = Math.hypot(bx - ax, bz - az), ang = Math.atan2(bx - ax, bz - az);
  const put = g => { g.rotateY(ang); g.translate((ax + bx) / 2, 0, (az + bz) / 2); add(g); };
  put(box(w + 0.2, 0.025, len + w + 0.2, 0, y, 0, 0xfbf6ea));
  put(box(w + 0.05, 0.04, len + w + 0.05, 0, y + 0.01, 0, new THREE.Color(color).multiplyScalar(0.62).getHex()));
  put(box(w, 0.05, len + w, 0, y + 0.03, 0, color));
}
const lineMesh = {};   // id -> { on, off }
LINES.forEach((l, i) => {
  const y = 0.06 + i * 0.012; // stacked a hair apart so crossings never flicker
  for (let k = 0; k < l.path.length - 1; k++) ribbon(...l.path[k], ...l.path[k + 1], l.color, y);
  const on = flush(false);
  for (let k = 0; k < l.path.length - 1; k++) {
    const [ax, az] = l.path[k], [bx, bz] = l.path[k + 1];
    ribbon(ax, az, bx, bz, 0xa79d8c, y, 0.46);
    const len = Math.hypot(bx - ax, bz - az), n = Math.floor(len / 0.45);
    for (let d = 1; d < n; d++) {
      const t = d / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
      add(box(ax === bx ? 0.16 : 0.24, 0.03, ax === bx ? 0.24 : 0.16, x, y + 0.07, z, 0xe5483d));
    }
  }
  const off = flush(false); off.visible = false;
  lineMesh[l.id] = { on, off };
});

// walking dots from the closest exits to the goal (along the street grid)
const goalObjs = [];
for (const id of Object.keys(MISSION.exits).filter(id => MISSION.exits[id] <= 4)) {
  const s = ST[id], pts = [[s.x, s.z], [GOAL.x > s.x ? GOAL.x - 1.0 : GOAL.x + 1.0, s.z]];
  for (let k = 0; k < pts.length - 1; k++) {
    const [ax, az] = pts[k], [bx, bz] = pts[k + 1], len = Math.hypot(bx - ax, bz - az);
    for (let d = 0.75; d < len; d += 0.34) {
      const t = d / len, g = new THREE.CylinderGeometry(0.055, 0.055, 0.02, 10);
      g.translate(ax + (bx - ax) * t, 0.085, az + (bz - az) * t); add(tint(g, 0xffffff));
    }
  }
}
goalObjs.push(flush(false));

// ---------- stations: raised white pucks, bigger for transfers ----------
const pulses = [];
const stationObj = {}; // id -> { closed: [objects] }
const linesAt = id => LINES.filter(l => l.stops.includes(id));
for (const id in ST) {
  const s = ST[id], big = linesAt(id).length > 1, r = big ? 0.58 : 0.46;
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.12, r + 0.14, 0.2, 40), lambert(P.navy));
  rim.position.set(s.x, 0.18, s.z); rim.castShadow = true; rim.receiveShadow = true; scene.add(rim);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.06, 40), lambert(0xfbf7ef));
  top.position.set(s.x, 0.29, s.z); top.receiveShadow = true; scene.add(top);
  // closed look, hidden until an event closes the station
  const closed = [];
  const red = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.005, r + 0.005, 0.07, 40), lambert(0xe5483d));
  red.position.set(s.x, 0.295, s.z); scene.add(red); closed.push(red);
  for (const rot of [Math.PI / 4, -Math.PI / 4]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(r * 1.15, 0.05, 0.12), lambert(0xffffff));
    bar.position.set(s.x, 0.335, s.z); bar.rotation.y = rot; scene.add(bar); closed.push(bar);
  }
  for (let i = 0; i < 2; i++) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(r + 0.2, r + 0.3, 48), new THREE.MeshBasicMaterial({ color: 0xff5a4a, transparent: true, opacity: 0.6, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.set(s.x, 0.1, s.z); scene.add(ring); pulses.push({ m: ring, o: i * 0.5 }); closed.push(ring);
  }
  for (const [dx, dz] of [[-(r + 0.3), -(r + 0.05)], [r + 0.25, -(r + 0.25)], [-(r + 0.1), r + 0.3]]) {
    const c = new THREE.Group(); c.position.set(s.x + dx, 0.06, s.z + dz);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.2, 10), lambert(0xff7a26)); cone.position.y = 0.11; cone.castShadow = true; c.add(cone);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.047, 0.055, 0.035, 10), lambert(0xffffff)); band.position.y = 0.12; c.add(band);
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.02, 0.16), lambert(0xff7a26)); base.position.y = 0.01; c.add(base);
    scene.add(c); closed.push(c);
  }
  closed.forEach(o => (o.visible = false));
  stationObj[id] = { closed, r };
}

// ---------- stage API: what the game (and the AI director) can change on the map ----------
const stage = {
  closed: new Set(), suspended: new Set(),
  closeStation(id, on = true) { if (!stationObj[id]) return; on ? this.closed.add(id) : this.closed.delete(id); stationObj[id].closed.forEach(o => (o.visible = on)); },
  suspendLine(id, on = true) { const m = lineMesh[id]; if (!m) return; on ? this.suspended.add(id) : this.suspended.delete(id); m.on.visible = !on; m.off.visible = on; },
  reset() { [...this.closed].forEach(id => this.closeStation(id, false)); [...this.suspended].forEach(id => this.suspendLine(id, false)); },
  // where to anchor a callout for an event target (station or line)
  anchor(target) {
    if (this.event && this.event.target === target && this.event.at) return this.event.at;
    if (ST[target]) return { x: ST[target].x, z: ST[target].z };
    const l = LINES.find(l => l.id === target);
    if (l) { const m = Math.floor((l.path.length - 1) / 2), a = l.path[m], b = l.path[m + 1]; return { x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2 }; }
    return null;
  },
};
window.stage = stage;

// ---------- goal glow around the Empire State Building ----------
function radialTex(inner, outer) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d'), g = x.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, inner); g.addColorStop(1, outer); x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}
const goalGlow = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 4.2), new THREE.MeshBasicMaterial({ map: radialTex('rgba(255,214,90,0.85)', 'rgba(255,214,90,0)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
goalGlow.rotation.x = -Math.PI / 2; goalGlow.position.set(GOAL.x, 0.1, GOAL.z); scene.add(goalGlow);
const goalRing = new THREE.Mesh(new THREE.RingGeometry(1.08, 1.18, 64), new THREE.MeshBasicMaterial({ color: 0xffd34d, toneMapped: false, transparent: true, opacity: 0.95 }));
goalRing.rotation.x = -Math.PI / 2; goalRing.position.set(GOAL.x, 0.1, GOAL.z); scene.add(goalRing);
const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffe08a, toneMapped: false }));
beacon.position.set(GOAL.x, 5.47 * 1.4, GOAL.z); scene.add(beacon);
goalObjs.push(goalGlow, goalRing, beacon);
const closureObjs = [];

// ---------- toy trains with big MTA bullets ----------
function bulletTex(letter, color, ink) {
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
  x.shadowColor = 'rgba(20,24,45,0.35)'; x.shadowBlur = 14; x.shadowOffsetY = 6;
  x.fillStyle = '#ffffff'; x.beginPath(); x.arc(128, 122, 108, 0, Math.PI * 2); x.fill();
  x.shadowColor = 'transparent';
  x.fillStyle = color; x.beginPath(); x.arc(128, 122, 92, 0, Math.PI * 2); x.fill();
  x.fillStyle = ink; x.font = '800 132px Nunito, Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(letter, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const trains = [], trainOf = {};
function train(line, x, z, axis, cars = 2) {
  const g = new THREE.Group();
  const col = new THREE.Color(line.color);
  for (let i = 0; i < cars; i++) {
    const car = new THREE.Group(); car.position.x = (i - (cars - 1) / 2) * 0.86;
    const body = new THREE.Mesh(new RoundedBoxGeometry(0.82, 0.3, 0.34, 3, 0.07), lambert(0xdfe3e8)); body.position.y = 0.2; body.castShadow = true; car.add(body);
    const roof = new THREE.Mesh(new RoundedBoxGeometry(0.76, 0.05, 0.28, 2, 0.02), lambert(0xf2f4f6)); roof.position.y = 0.36; car.add(roof);
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.09, 0.345), lambert(0x2c3549)); win.position.y = 0.25; car.add(win);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.035, 0.345), lambert(col)); stripe.position.y = 0.14; car.add(stripe);
    for (const dx of [-0.25, 0.25]) { const wh = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.06, 0.3), lambert(0x30333a)); wh.position.set(dx, 0.06, 0); car.add(wh); }
    if (i === 0 || i === cars - 1) {
      const nose = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.1, 0.22), lambert(0x2c3549)); nose.position.set((i === 0 ? -1 : 1) * 0.415, 0.25, 0); car.add(nose);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.03, 0.05), new THREE.MeshBasicMaterial({ color: 0xfff2c0, toneMapped: false }));
      for (const dz of [-0.09, 0.09]) { const l = lamp.clone(); l.position.set((i === 0 ? -1 : 1) * 0.42, 0.13, dz); car.add(l); }
    }
    g.add(car);
  }
  const badge = new THREE.Sprite(new THREE.SpriteMaterial({ map: bulletTex(line.label, '#' + col.getHexString(), line.ink), depthTest: false, toneMapped: false }));
  badge.scale.setScalar(0.78); badge.position.y = 0.95; badge.renderOrder = 10; g.add(badge);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.42, 6), lambert(0xffffff)); stem.position.y = 0.6; g.add(stem);
  g.position.set(x, 0.14, z); if (axis === 'z') g.rotation.y = Math.PI / 2;
  scene.add(g); trains.push(g); return g;
}

// ---------- the two students as toy figures ----------
function kid({ jacket, hair, pony = false, pants = 0x2f3550 }) {
  const g = new THREE.Group();
  const m = c => lambert(c);
  for (const dx of [-0.045, 0.045]) { const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.032, 0.12, 8), m(pants)); leg.position.set(dx, 0.06, 0); g.add(leg); }
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.115, 0.2, 18), m(jacket)); body.position.y = 0.21; g.add(body);
  const pack = new THREE.Mesh(new RoundedBoxGeometry(0.15, 0.15, 0.07, 2, 0.025), m(new THREE.Color(jacket).multiplyScalar(0.7))); pack.position.set(0, 0.23, -0.1); g.add(pack);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 24, 18), m(0xf4caa4)); head.position.y = 0.42; g.add(head);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.128, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.48), m(hair));
  cap.position.y = 0.425; cap.rotation.x = -0.35; g.add(cap);
  const fringe = new THREE.Mesh(new THREE.SphereGeometry(0.126, 20, 10, -Math.PI * 0.42, Math.PI * 0.84, Math.PI * 0.18, Math.PI * 0.16), m(hair));
  fringe.position.y = 0.43; fringe.rotation.y = Math.PI / 2 - Math.PI / 2; g.add(fringe);
  if (pony) { const p = new THREE.Mesh(new THREE.SphereGeometry(0.06, 14, 10), m(hair)); p.position.set(0, 0.47, -0.13); g.add(p);
    const tie = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.012, 6, 12), m(jacket)); tie.position.set(0, 0.48, -0.09); g.add(tie); }
  for (const dx of [-0.042, 0.042]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 8), new THREE.MeshBasicMaterial({ color: 0x1d1a1f })); eye.position.set(dx, 0.425, 0.112); g.add(eye);
    const ch = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), new THREE.MeshBasicMaterial({ color: 0xf29a8c, transparent: true, opacity: 0.75 })); ch.scale.z = 0.4; ch.position.set(dx * 1.6, 0.395, 0.1); g.add(ch);
  }
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.006, 6, 14, Math.PI), new THREE.MeshBasicMaterial({ color: 0x5a2e2a }));
  smile.rotation.z = Math.PI; smile.position.set(0, 0.39, 0.117); g.add(smile);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}
const KIDS = {
  A: { name: 'Minji', jacket: 0xf0694a, hair: 0x3b2620, pony: true, ring: '#f0694a' },
  B: { name: 'Junho', jacket: 0x3f7fe6, hair: 0x221a18, pony: false, ring: '#3f7fe6' },
};
const kidA = kid(KIDS.A), kidB = kid(KIDS.B);
kidA.scale.setScalar(2.5); kidB.scale.setScalar(2.5);
function placeKids(x, z, y = 0.32) {
  kidA.position.set(x - 0.24, y, z + 0.02); kidA.rotation.y = 0.5;
  kidB.position.set(x + 0.24, y, z + 0.1); kidB.rotation.y = -0.4;
}
placeKids(START.x, START.z);
scene.add(kidA, kidB);

// ---------- traffic and boats ----------
const cars = [];
function car(color) {
  const g = new THREE.Group();
  const b = new THREE.Mesh(new RoundedBoxGeometry(0.3, 0.09, 0.15, 2, 0.03), lambert(color)); b.position.y = 0.075; g.add(b);
  const cab = new THREE.Mesh(new RoundedBoxGeometry(0.16, 0.07, 0.13, 2, 0.025), lambert(0x34405a)); cab.position.set(-0.01, 0.14, 0); g.add(cab);
  const top = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.012, 0.11), lambert(color)); top.position.set(-0.01, 0.178, 0); g.add(top);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}
const LANES = [];
for (const z of STREETS) if (Math.abs(z + 3) > 0.1 && Math.abs(z - 5) > 0.1) LANES.push({ axis: 'x', c: z });
for (const x of [-9, -3, 3, 9]) LANES.push({ axis: 'z', c: x });
for (let i = 0; i < 46; i++) {
  const lane = pick(LANES), dir = rnd() < 0.5 ? 1 : -1, off = dir * 0.08;
  const t = -12 + rnd() * 24;
  const x = lane.axis === 'x' ? t : lane.c + off, z = lane.axis === 'x' ? lane.c + off : -8.5 + rnd() * 19;
  if (!inPoly(x, z) || !inPoly(x + 0.4, z) || !inPoly(x - 0.4, z)) continue;
  if (Math.hypot(x - GOAL.x, z - GOAL.z) < 1.4 || Object.values(ST).some(s => Math.hypot(x - s.x, z - s.z) < 0.8)) continue;
  const c = car(rnd() < 0.62 ? 0xf7c531 : pick([0xf4f1ea, 0xd9534a, 0x5f86b8, 0x40495e]));
  c.position.set(x, 0, z); c.rotation.y = lane.axis === 'x' ? (dir > 0 ? 0 : Math.PI) : (dir > 0 ? -Math.PI / 2 : Math.PI / 2);
  scene.add(c); cars.push({ g: c, lane, dir, speed: 0.35 + rnd() * 0.4 });
}
const boats = [];
function boat(x, z, ry, color = 0xffffff, s = 1) {
  const g = new THREE.Group();
  const hull = new THREE.Mesh(new RoundedBoxGeometry(0.9, 0.16, 0.32, 2, 0.06), lambert(color)); hull.position.y = 0.04; g.add(hull);
  const band = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.05, 0.33), lambert(0xc8503f)); band.position.y = -0.03; g.add(band);
  const cabin = new THREE.Mesh(new RoundedBoxGeometry(0.36, 0.14, 0.22, 2, 0.03), lambert(0xf6f2ea)); cabin.position.set(-0.08, 0.18, 0); g.add(cabin);
  const glass = new THREE.Mesh(new THREE.BoxGeometry(0.37, 0.045, 0.225), lambert(0x34405a)); glass.position.set(-0.08, 0.2, 0); g.add(glass);
  const wake = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.4), new THREE.MeshBasicMaterial({ map: radialTex('rgba(255,255,255,0.7)', 'rgba(255,255,255,0)'), transparent: true, depthWrite: false }));
  wake.rotation.x = -Math.PI / 2; wake.position.set(0.55, -0.07, 0); g.add(wake);
  g.traverse(o => { if (o.isMesh && o !== wake) o.castShadow = true; });
  g.scale.setScalar(s); g.position.set(x, -0.58, z); g.rotation.y = ry; scene.add(g); boats.push(g); return g;
}
boat(-12.9, -4.0, 0.2); boat(-12.6, 5.4, -0.1, 0xf4b14a, 1.25); boat(12.8, -1.5, Math.PI + 0.3); boat(12.5, 7.6, Math.PI - 0.2, 0xffffff, 0.8);
boat(-4.5, 11.3, 0.15, 0xffffff, 0.9);

// ---------- post: bloom + tilt-shift + grade ----------
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(W(), H()), 0.28, 0.5, 0.88);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const TiltShift = {
  uniforms: { tDiffuse: { value: null }, dir: { value: new THREE.Vector2() }, focus: { value: 0.47 }, band: { value: 0.22 }, amount: { value: 2.6 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 dir; uniform float focus, band, amount; varying vec2 vUv;
    void main(){
      float d = max(0.0, abs(vUv.y - focus) - band);
      float r = amount * smoothstep(0.0, 0.35, d);
      vec4 s = vec4(0.0); float wsum = 0.0;
      for (int i = -6; i <= 6; i++) { float f = float(i); float w = exp(-f*f/18.0); s += texture2D(tDiffuse, vUv + dir * f * r) * w; wsum += w; }
      gl_FragColor = s / wsum;
    }`,
};
const tsH = new ShaderPass(TiltShift), tsV = new ShaderPass(TiltShift);
composer.addPass(tsH); composer.addPass(tsV);
const Grade = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: TiltShift.vertexShader,
  fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv;
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float l = dot(c, vec3(0.299,0.587,0.114));
      c = mix(vec3(l), c, 1.08);                       // a touch more colour
      c *= vec3(1.02, 1.0, 0.975);                     // warm
      vec2 q = vUv - vec2(0.5, 0.46);
      c *= mix(1.0, 0.8, smoothstep(0.35, 0.85, length(q * vec2(1.25, 1.0))));  // vignette
      gl_FragColor = vec4(c, 1.0);
    }`,
};
composer.addPass(new ShaderPass(Grade));
function sizeAll() {
  renderer.setSize(W(), H()); composer.setSize(W(), H());
  camera.aspect = W() / H(); camera.updateProjectionMatrix();
  const pr = renderer.getPixelRatio();
  tsH.uniforms.dir.value.set(1 / W(), 0); tsV.uniforms.dir.value.set(0, 1 / H());
}
sizeAll();
addEventListener('resize', () => { sizeAll(); placeUI(); if (STILL) composer.render(); });

// ---------- HTML layer anchored to the 3D world ----------
const v = new THREE.Vector3();
function screen(x, y, z) { v.set(x, y, z).project(camera); return [(v.x + 1) / 2 * W(), (1 - v.y) / 2 * H()]; }
function put(id, x, y, z) { const el = typeof id === 'string' ? document.getElementById(id) : id; if (!el) return; const [sx, sy] = screen(x, y, z); el.style.left = sx + 'px'; el.style.top = sy + 'px'; }
// station name tags, placed on the side of the puck where no line leaves
const labels = [];
const LABEL_SIDE = { pa: 'd', times: 'd' }; // crowded corners, set by hand
function buildLabels() {
  const box = document.getElementById('stlabels'); if (!box) return;
  for (const id in ST) {
    const s = ST[id], used = new Set();
    for (const g of SEGS) for (const [px, pz, qx, qz] of [[g.ax, g.az, g.bx, g.bz], [g.bx, g.bz, g.ax, g.az]])
      if (Math.abs(px - s.x) < 0.01 && Math.abs(pz - s.z) < 0.01) used.add(qx > px ? 'r' : qx < px ? 'l' : qz > pz ? 'd' : 'u');
    // a line passing straight through also blocks both sides
    for (const g of SEGS) {
      if (g.ax === g.bx && Math.abs(g.ax - s.x) < 0.01 && s.z > Math.min(g.az, g.bz) + 0.01 && s.z < Math.max(g.az, g.bz) - 0.01) { used.add('u'); used.add('d'); }
      if (g.az === g.bz && Math.abs(g.az - s.z) < 0.01 && s.x > Math.min(g.ax, g.bx) + 0.01 && s.x < Math.max(g.ax, g.bx) - 0.01) { used.add('l'); used.add('r'); }
    }
    const side = LABEL_SIDE[id] || ['r', 'l', 'd', 'u'].find(k => !used.has(k)) || 'r';
    const r = stationObj[id].r + 0.3;
    const el = document.createElement('div'); el.className = 'tag s-' + side; el.dataset.id = id;
    el.textContent = s.name;
    const walk = MISSION.exits[id];
    if (walk && walk <= 4) { const w = document.createElement('small'); w.textContent = `${walk} min walk`; el.append(w); }
    el._off = { r: [r, 0], l: [-r, 0], d: [0, r], u: [0, -r] }[side];
    box.appendChild(el); labels.push(el);
  }
}
function placeUI() {
  camera.updateMatrixWorld();
  for (const el of labels) { const s = ST[el.dataset.id], o = el._off; el.hidden = !!(stage.event && stage.event.target === el.dataset.id); el.classList.toggle('off', !!labelSet && !labelSet.has(el.dataset.id)); put(el, s.x + o[0], 0.3, s.z + o[1]); }
  const ev = stage.event && stage.anchor(stage.event.target), co = document.getElementById('callout');
  if (co) {
    co.hidden = !ev;
    if (ev) { const [sx] = screen(ev.x, 0.3, ev.z), right = sx > W() * 0.62; co.classList.toggle('flip', right); put(co, ev.x + (right ? 0.9 : -0.9), 0.3, ev.z); }
  }
  const bk = bubbleKid || kidA; put('bubble', bk.position.x - 0.1, 1.75, bk.position.z);
  put('lbl-goal', GOAL.x, 8.0, GOAL.z);
  put('lbl-here', kidA.position.x + 0.24, 1.9, kidA.position.z);
}

// ---------- portraits for the turn dock (rendered from the same toy models) ----------
function portrait(spec, el) {
  const size = 320, r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setSize(size, size); r.toneMapping = THREE.NeutralToneMapping;
  const s = new THREE.Scene();
  s.add(new THREE.HemisphereLight(0xe2f0f5, 0xb79f80, 1.6));
  const d = new THREE.DirectionalLight(0xffdcae, 2.4); d.position.set(-1.5, 2, 2.5); s.add(d);
  const k = kid(spec); s.add(k);
  const cam = new THREE.PerspectiveCamera(22, 1, 0.1, 10); cam.position.set(0.1, 0.5, 0.95); cam.lookAt(0, 0.39, 0);
  r.render(s, cam); el.src = r.domElement.toDataURL(); r.dispose();
}

// ---------- screens ----------
const SCREENS = ['title', 'settings', 'players', 'voice', 'missions', 'briefing', 'play', 'result', 'report'];
const shotFor = n => ({ title: 'title', settings: 'title', players: 'menu', voice: 'menu', missions: 'menu', briefing: 'play', play: 'play', result: 'result', report: 'result' })[n];
let screenName = 'play', playStarted = false;
function setScreen(n) {
  if (!SCREENS.includes(n)) n = 'title';
  screenName = n; document.body.dataset.screen = n;
  shot = SHOTS[shotFor(n)]; orbit = 0; follow = null;
  if (!(n === 'play' && playStarted)) camTo(shot, 0);
  const inMission = ['play', 'result'].includes(n);
  goalObjs.forEach(o => (o.visible = ['briefing', 'play', 'result', 'report'].includes(n)));
  if (n === 'result' || n === 'report') {
    kidA.position.set(GOAL.x - 1.55, 0.06, GOAL.z + 0.95); kidA.rotation.y = 0.5;
    kidB.position.set(GOAL.x - 1.05, 0.06, GOAL.z + 1.05); kidB.rotation.y = -0.2;
  } else if (!playStarted) placeKids(START.x, START.z);
  placeUI();
  if (STILL) composer.render();
}
addEventListener('hashchange', () => setScreen(location.hash.slice(1)));
document.addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) { e.preventDefault(); location.hash = b.dataset.go; } });

// mission card pictures, rendered from the same island
function thumb(el, t, pos) {
  const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  r.setSize(480, 300); r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1.06; r.shadowMap.enabled = true;
  const cam = new THREE.PerspectiveCamera(30, 480 / 300, 0.5, 200); cam.position.set(...pos); cam.lookAt(...t);
  const keep = [...closureObjs, ...goalObjs].map(o => o.visible); [...closureObjs, ...goalObjs].forEach(o => (o.visible = false));
  r.render(scene, cam); el.src = r.domElement.toDataURL('image/jpeg', 0.88); r.dispose();
  [...closureObjs, ...goalObjs].forEach((o, i) => (o.visible = keep[i]));
}

// ---------- the board game: the pair is a token that moves as they talk ----------
let trip = null, bubbleKid = null, hop = null;
const sleep = ms => (STILL ? Promise.resolve() : new Promise(r => setTimeout(r, ms)));
const stAt = (x, z) => Object.keys(ST).find(id => Math.abs(ST[id].x - x) < 0.01 && Math.abs(ST[id].z - z) < 0.01);
function legPoints(leg) {
  const a = ST[leg.from], b = ST[leg.to], l = LINES.find(x => x.id === leg.line);
  if (!a || !b) return [];
  if (!l) return [[b.x, b.z]];
  const i = l.path.findIndex(p => p[0] === a.x && p[1] === a.z), j = l.path.findIndex(p => p[0] === b.x && p[1] === b.z);
  if (i < 0 || j < 0) return [[b.x, b.z]];
  const out = []; for (let k = i; k !== j; k += Math.sign(j - i)) out.push(l.path[k + Math.sign(j - i)]);
  return out;
}
const planPoints = legs => { const pts = [[START.x, START.z]]; for (const l of legs || []) pts.push(...legPoints(l)); return pts; };
const tokenXZ = () => [kidA.position.x + 0.24, kidA.position.z - 0.02];

// walk the token through points; the camera can follow
function moveTo(pts, { speed = 4.2, cam: c = true } = {}) {
  return new Promise(res => {
    if (!pts.length) return res();
    if (STILL) { const [x, z] = pts[pts.length - 1]; placeKids(x, z, 0.06); return res(); }
    trip = { pts, i: 0, pos: new THREE.Vector2(...tokenXZ()), res, speed };
    if (c) follow = kidA;
  });
}
function stepTrip(dt) {
  if (!trip) return;
  const [tx, tz] = trip.pts[trip.i], d = new THREE.Vector2(tx - trip.pos.x, tz - trip.pos.y), len = d.length(), sp = trip.speed * dt;
  if (len <= sp) { trip.pos.set(tx, tz); if (++trip.i >= trip.pts.length) { const r = trip.res; trip = null; follow = null; r(); return; } }
  else trip.pos.add(d.multiplyScalar(sp / len));
  const ang = Math.atan2(d.x, d.y), now = performance.now();
  kidA.position.set(trip.pos.x - 0.24, 0.06 + Math.abs(Math.sin(now / 90)) * 0.05, trip.pos.y + 0.02);
  kidB.position.set(trip.pos.x + 0.24, 0.06 + Math.abs(Math.cos(now / 90)) * 0.05, trip.pos.y + 0.1);
  kidA.rotation.y = kidB.rotation.y = ang;
}
// a big board-game jump (e.g. "back to Times Sq!")
function jumpTo(x, z, y = 0.32, ms = 1100) {
  if (STILL) { placeKids(x, z, y); return Promise.resolve(); }
  const [fx, fz] = tokenXZ(), fy = kidB.position.y;
  return new Promise(res => (hop = { fx, fz, fy, x, z, y, t0: performance.now(), ms, res }));
}
function stepHop(now) {
  if (!hop) return;
  const k = Math.min(1, (now - hop.t0) / hop.ms), e = ease(k), arc = Math.sin(Math.PI * k) * 3.2;
  const x = hop.fx + (hop.x - hop.fx) * e, z = hop.fz + (hop.z - hop.fz) * e, y = hop.fy + (hop.y - hop.fy) * e + arc;
  kidA.position.set(x - 0.24, y, z + 0.02); kidB.position.set(x + 0.24, y, z + 0.1);
  kidA.rotation.y = kidB.rotation.y = k * Math.PI * 2;
  if (k >= 1) { const r = hop.res; hop = null; placeKids(x, z, y); r(); }
}

// the planned route glows on the map, drawn from the start like a board-game path
const routeGlow = []; let routeD = 0;
const glowMat = new THREE.MeshBasicMaterial({ color: 0xffd84a, transparent: true, opacity: 0.85, toneMapped: false, depthWrite: false });
function clearRoute() { for (const r of routeGlow) scene.remove(r.g); routeGlow.length = 0; }
function showRoute(pts) {
  clearRoute(); routeD = STILL ? 1e9 : 0;
  let at = 0;
  for (let k = 0; k < pts.length - 1; k++) {
    const [ax, az] = pts[k], [bx, bz] = pts[k + 1], len = Math.hypot(bx - ax, bz - az); if (len < 0.01) continue;
    const g = new THREE.Group(); g.position.set(ax, 0.16, az); g.rotation.y = Math.atan2(bx - ax, bz - az);
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.03, len), glowMat); m.position.z = len / 2; g.add(m);
    scene.add(g); routeGlow.push({ g, at, len }); at += len;
  }
  drawRoute(0);
}
function drawRoute(dt) {
  routeD += dt * 9;
  for (const r of routeGlow) r.g.scale.z = Math.max(0.001, Math.min(1, (routeD - r.at) / r.len));
}
function stepGlow(t) { glowMat.opacity = 0.65 + Math.sin(t * 4) * 0.2; }

// which station names are on screen: only what the current moment needs
let labelSet = null; // null = all
const exitsNear = Object.keys(MISSION.exits).filter(id => MISSION.exits[id] <= 4);
const onLines = lines => [...new Set(lines.flatMap(l => l.stops))];
function showLabels(ids) { labelSet = ids ? new Set(ids) : null; }
const fit = (pts, extra = {}) => {
  const xs = pts.map(p => p[0]), zs = pts.map(p => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2;
  const span = Math.max(Math.max(...xs) - Math.min(...xs), (Math.max(...zs) - Math.min(...zs)) * 1.5);
  return { t: [cx, 0, cz + 0.6], dist: Math.min(54, Math.max(26, 20 + span * 2.3)), el: 56, az: -10, fov: 22, focus: 0.47, band: 0.24, blur: 2.4, ...extra };
};
const setBeat = b => (document.body.dataset.beat = b);

// beats: each step of the talk moves the camera and changes what is shown
const beats = {
  async intro() {
    setBeat('intro'); showLabels([MISSION.start]); placeKids(START.x, START.z);
    await camTo({ t: [GOAL.x, 3.8, GOAL.z], dist: 32, el: 26, az: -24, fov: 22, focus: 0.5, band: 0.2, blur: 3 }, 0);
    if (STILL && /beat=intro/.test(location.search)) return; // screenshot of the opening card
    await sleep(2600);
    setBeat('intro-out');
    await camTo({ t: [START.x + 0.8, 0, START.z + 1.6], dist: 30, el: 52, az: -12, focus: 0.5, band: 0.2, blur: 3 }, 2200);
    setBeat('step');
  },
  async goal() {
    // the goal is known: show start and goal together, and the lines you could take
    showLabels([MISSION.start, ...onLines(LINES.filter(l => l.stops.includes(MISSION.start))), ...exitsNear]);
    await camTo(fit([[START.x, START.z], [GOAL.x, GOAL.z], ...exitsNear.map(id => [ST[id].x, ST[id].z])]), 1800);
  },
  async plan({ plan, event }) {
    // the chosen route lights up; if a problem lies ahead, the token rides until it hits it
    const pts = planPoints(plan);
    const stops = [...new Set(plan.flatMap(l => [l.from, l.to]))];
    showLabels([...stops, ...exitsNear.filter(id => stops.includes(id))]);
    showRoute(pts);
    await camTo(fit(pts), 1400);
    await sleep(900);
    if (!event) return;
    // ride up to the problem
    const blockedLine = LINES.some(l => l.id === event.target);
    const path = [];
    for (const leg of plan) {
      if (blockedLine && leg.line === event.target) break;
      let prev = path.length ? path[path.length - 1] : [START.x, START.z], hit = false;
      for (const p of legPoints(leg)) {
        if (stAt(...p) === event.target) { path.push([prev[0] + (p[0] - prev[0]) * 0.72, prev[1] + (p[1] - prev[1]) * 0.72]); hit = true; break; }
        path.push(p); prev = p;
      }
      if (hit) break;
    }
    if (path.length) { setBeat('ride'); await camTo({ t: [START.x, 0, START.z], dist: 26, el: 54, az: -10, band: 0.2, blur: 3 }, 700); await moveTo(path, { speed: 3.2 }); }
  },
  async event({ event, plan }) {
    setBeat('event');
    // a line event is pinned where the plan meets that line, not at the line's middle
    const leg = plan && plan.find(l => l.line === event.target);
    if (leg) { const p = legPoints(leg)[0], f = ST[leg.from]; if (p) event.at = { x: (f.x + p[0]) / 2, z: (f.z + p[1]) / 2 }; }
    const a = stage.anchor(event.target), [tx, tz] = tokenXZ();
    await camTo({ t: [(a.x + tx) / 2 - 0.6, 0, (a.z + tz) / 2 + 0.4], dist: 24, el: 52, az: -10, focus: 0.5, band: 0.2, blur: 3.2 }, 1100);
    showLabels([...(labelSet || []), stAt(Math.round(tx), Math.round(tz))].filter(Boolean));
    setBeat('step');
  },
  async replan() {
    // back to the start with a jump, then the whole map opens up to find another way
    clearRoute();
    const [tx, tz] = tokenXZ();
    if (Math.hypot(tx - START.x, tz - START.z) > 0.3) await jumpTo(START.x, START.z);
    showLabels(null);
    await camTo({ ...SHOTS.play, dist: 50 }, 1500);
  },
  async preview({ plan }) {
    const pts = planPoints(plan), stops = [...new Set(plan.flatMap(l => [l.from, l.to]))];
    showLabels(stops); showRoute(pts);
    await camTo(fit([...pts, [GOAL.x, GOAL.z]]), 1300);
  },
  async go({ plan }) {
    // ride the agreed route, walk from the exit to the goal, then look up at it
    setBeat('ride');
    const pts = planPoints(plan).slice(1), end = pts.length ? pts[pts.length - 1] : [START.x, START.z];
    pts.push([end[0], GOAL.z + 0.95], [GOAL.x - 1.3, GOAL.z + 0.95]);
    const [sx, sz] = tokenXZ();
    await camTo({ t: [sx, 0, sz], dist: 26, el: 54, az: -10, band: 0.2, blur: 3 }, 800);
    await moveTo(pts, { speed: 4.4 });
    clearRoute();
    if (STILL) { kidA.position.set(GOAL.x - 1.55, 0.06, GOAL.z + 0.95); kidB.position.set(GOAL.x - 1.05, 0.06, GOAL.z + 1.05); }
    await camTo(SHOTS.result, 1800);
    await sleep(500);
  },
};
function beat(name, data = {}) { return (beats[name] || (() => Promise.resolve()))(data); }

// ---------- loop ----------
const clock = new THREE.Clock();
function tick() {
  const t = clock.getElapsedTime(), dt = Math.min(t - (tick.prev ?? t), 0.05); tick.prev = t;
  for (const p of pulses) { const k = ((t * 0.6 + p.o) % 1); p.m.scale.setScalar(1 + k * 0.9); p.m.material.opacity = 0.65 * (1 - k); }
  goalGlow.material.opacity = 0.8 + Math.sin(t * 2) * 0.2;
  stepTrip(dt);
  if (screenName === 'play') placeUI();
  if (shot === SHOTS.title || shot === SHOTS.menu) orbit = Math.sin(t * 0.06) * 8;
  stepCam(performance.now());
  if (!trip && !hop) kidA.position.y = kidB.position.y + Math.abs(Math.sin(t * 3)) * 0.02;
  stepHop(performance.now());
  if (routeGlow.length) drawRoute(dt);
  stepGlow(t);
  for (const c of cars) {
    const step = c.speed * c.dir * 0.016;
    if (c.lane.axis === 'x') { c.g.position.x += step; if (!inPoly(c.g.position.x + c.dir * 0.4, c.g.position.z)) c.g.position.x = -c.dir * 9.4; }
    else { c.g.position.z += step; if (!inPoly(c.g.position.x, c.g.position.z + c.dir * 0.4)) c.g.position.z = -c.dir * 7.6; }
  }
  boats.forEach((b, i) => { b.position.y = -0.58 + Math.sin(t * 1.4 + i) * 0.015; b.rotation.z = Math.sin(t + i) * 0.03; });
  composer.render();
  requestAnimationFrame(tick);
}

(async function start() {
  await document.fonts.ready;
  await Promise.all(['800 40px Nunito', '600 20px Fredoka'].map(f => document.fonts.load(f)));
  // one toy train per line, parked on its longest stretch
  for (const l of LINES) {
    let best = null;
    for (let k = 0; k < l.path.length - 1; k++) { const [ax, az] = l.path[k], [bx, bz] = l.path[k + 1], len = Math.hypot(bx - ax, bz - az); if (!best || len > best.len) best = { ax, az, bx, bz, len }; }
    const t = 0.42, x = best.ax + (best.bx - best.ax) * t, z = best.az + (best.bz - best.az) * t;
    trainOf[l.id] = train(l, x, z, best.ax === best.bx ? 'z' : 'x');
  }
  buildLabels();
  portrait(KIDS.B, document.getElementById('face-B'));
  portrait(KIDS.A, document.getElementById('face-A'));
  const th = id => document.getElementById(id);
  if (th('m-esb')) {
    thumb(th('m-esb'), [0, 2.2, 5.7], [5.5, 6.5, 16]);
    thumb(th('m-gc'), [6.6, 1.2, -3.8], [11, 5.5, 3.5]);
    thumb(th('m-ts'), [-6, 1.0, -3.6], [-1.5, 4.5, 3.2]);
  }
  for (const id of ['face-B2', 'face-B3', 'face-B4', 'face-B5']) if (th(id)) th(id).src = th('face-B').src;
  for (const id of ['face-A2', 'face-A3', 'face-A4', 'face-A5']) if (th(id)) th(id).src = th('face-A').src;
  // ---------- game ----------
  const q = new URLSearchParams(location.search);
  let online = false;
  if (!STILL) try { const ac = new AbortController(); setTimeout(() => ac.abort(), 1500); const r = await fetch('/api/director', { method: 'POST', body: '{}', headers: { 'Content-Type': 'application/json' }, signal: ac.signal }); online = r.status === 401 || r.status === 400; } catch { online = false; }
  const game = createGame({
    stage, offline: !online, placeUI, beat, still: STILL,
    code: () => (document.querySelector('#class-code')?.value || 'team6').trim(),
    setBubbleWho: w => (bubbleKid = w === 'B' ? kidB : kidA),
  });
  window.game = game;
  document.getElementById('chat-btn').onclick = () => { const t = document.getElementById('talk'); t.hidden = !t.hidden; };
  let started = false;
  const boot = async () => {
    const want = STILL && +(q.get('demo') || 0) > 0;
    if (started || (screenName !== 'play' && !want)) return; started = true; playStarted = true;
    const mic = online && !q.has('typing') && (await game.setupMic());
    const demo = !STILL && !mic && !q.has('typing');
    if (!demo) game.setupTyping();
    const run = game.start({ demo, instant: STILL ? +(q.get('demo') || 0) : 0 });
    if (STILL) await run;
  };
  addEventListener('hashchange', boot);
  const first = location.hash.slice(1) || 'title';
  setScreen(first);
  const done = STILL && ['result', 'report'].includes(first) ? new Promise(r => { addEventListener('game:finished', r, { once: true }); setTimeout(r, 15000); }) : null;
  await boot();
  if (done) { await done; if (location.hash.slice(1) !== first) location.hash = first; setScreen(first); }
  if (STILL) { placeUI(); composer.render(); window.__ready = true; } else tick();
})();
