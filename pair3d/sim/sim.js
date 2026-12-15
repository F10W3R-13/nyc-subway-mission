// Mockup of the "on the ground" simulation: a paper map that unfolds on a table,
// then a dive through the Times Sq dot into the real station: the downtown N Q R W platform.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { kid, KIDS } from '../kids.js';
import { drawMap, drawBullet, MAP_W, MAP_H, STATIONS } from './papermap.js';

const Q = new URLSearchParams(location.search);
const STILL = Q.has('still');
const W = () => innerWidth, H = () => innerHeight;
const FONT = '"Helvetica Neue", Helvetica, Arial, "Liberation Sans", sans-serif';

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: STILL });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(W(), H());
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.05;
document.getElementById('stage').appendChild(renderer.domElement);
const camera = new THREE.PerspectiveCamera(30, W() / H(), 0.05, 200);
const lam = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, ...o });
const std = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, metalness: 0, ...o });

// ======================= scene 1: the paper map on a table =======================
const mapScene = new THREE.Scene();
mapScene.background = new THREE.Color(0x8fcdc4);
mapScene.add(new THREE.HemisphereLight(0xe6f4f2, 0x9a8a70, 1.7));
const sun = new THREE.DirectionalLight(0xffe2bd, 2.4); sun.position.set(-8, 14, 7); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 12, bottom: -12, near: 1, far: 40 }); sun.shadow.bias = -0.0015; sun.shadow.radius = 4;
mapScene.add(sun);
const table = new THREE.Mesh(new THREE.PlaneGeometry(80, 60), lam(0x8fcdc4)); table.rotation.x = -Math.PI / 2; table.receiveShadow = true; mapScene.add(table);

const PW = 16, PH = 12, FOLDS = 4, pw = PW / FOLDS;                 // paper size in world units
const tex = new THREE.CanvasTexture(drawMap(FOLDS)); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
const back = lam(0xece4cf, { side: THREE.DoubleSide });
const hinge = [];                                                   // hinge groups, rotated to fold the map
const paper = new THREE.Group(); mapScene.add(paper);
let parent = paper;
for (let i = 0; i < FOLDS; i++) {
  const g = new THREE.Group(); g.position.x = i ? pw : -PW / 2; parent.add(g); hinge.push(g);
  const geo = new THREE.PlaneGeometry(pw, PH); geo.rotateX(-Math.PI / 2); geo.translate(pw / 2, 0, 0);
  const uv = geo.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setX(k, (i + uv.getX(k)) / FOLDS);
  const front = new THREE.Mesh(geo, lam(0xffffff, { map: tex })); front.castShadow = front.receiveShadow = true;
  const rear = new THREE.Mesh(geo.clone().rotateX(Math.PI).translate(0, -0.004, 0), back); rear.castShadow = true;
  g.add(front, rear); parent = g;
}
paper.position.y = 0.02;
// fold amount 0 (flat) .. 1 (closed accordion)
function setFold(k, lift = 0) {
  hinge.forEach((g, i) => { if (i) g.rotation.z = (i % 2 ? 1 : -1) * Math.PI * 0.985 * Math.min(1, Math.max(0, k * 1.15 - (i - 1) * 0.06)); });
  paper.position.y = 0.02 + lift; paper.rotation.y = k * 0.25;
}
const px2w = (x, y) => new THREE.Vector3(-PW / 2 + (x / MAP_W) * PW, 0.03, -PH / 2 + (y / MAP_H) * PH);

// props: a transit card, a pencil and a coffee cup so it reads as a real desk
const card = new THREE.Mesh(new RoundedBoxGeometry(2.2, 0.04, 1.38, 2, 0.08), lam(0xfccc0a)); card.position.set(9.8, 0.03, 3.6); card.rotation.y = 0.35; card.castShadow = true; mapScene.add(card);
const cardBand = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.045, 0.32), lam(0x0039a6)); cardBand.position.copy(card.position); cardBand.position.y += 0.005; cardBand.rotation.y = 0.35; cardBand.translateZ(-0.35); mapScene.add(cardBand);
const pencil = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 3.4, 6), lam(0xf2b632)); pencil.rotation.z = Math.PI / 2; pencil.rotation.y = -0.5; pencil.position.set(-9.6, 0.08, 4.4); pencil.castShadow = true; mapScene.add(pencil);
const cup = new THREE.Group(); cup.position.set(-10.2, 0, -3.4); mapScene.add(cup);
const cupBody = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.7, 1.4, 28), lam(0xfbf7ef)); cupBody.position.y = 0.7; cupBody.castShadow = true; cup.add(cupBody);
const coffee = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.78, 0.02, 28), lam(0x5a3a26)); coffee.position.y = 1.32; cup.add(coffee);
const handle = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.09, 8, 16, Math.PI), lam(0xfbf7ef)); handle.position.set(0.85, 0.75, 0); handle.rotation.z = -Math.PI / 2; cup.add(handle);

// the two players stand on Times Sq like board-game pieces
const T = STATIONS.times, tW = px2w(T.x, T.y);
const pawnA = kid(KIDS.A), pawnB = kid(KIDS.B);
[pawnA, pawnB].forEach((p, i) => { p.scale.setScalar(1.9); p.position.set(tW.x + (i ? 0.95 : 0.4), 0.03, tW.z + 0.75); p.rotation.y = i ? -0.3 : 0.3; mapScene.add(p); });
const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.54, 40), new THREE.MeshBasicMaterial({ color: 0xffcf3f, transparent: true, opacity: 0.9, toneMapped: false }));
ring.rotation.x = -Math.PI / 2; ring.position.set(tW.x, 0.04, tW.z); mapScene.add(ring);

// ======================= scene 2: Times Sq, downtown N Q R W platform =======================
const plat = new THREE.Scene();
plat.background = new THREE.Color(0x232a4d); plat.fog = new THREE.Fog(0x232a4d, 26, 60);
plat.add(new THREE.HemisphereLight(0xfff6e6, 0x4a4136, 1.2));
const key = new THREE.DirectionalLight(0xfff2dd, 1.1); key.position.set(3, 8, 6); key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
Object.assign(key.shadow.camera, { left: -10, right: 10, top: 12, bottom: -12, near: 1, far: 30 }); plat.add(key);

function signTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
function sign(w, h, draw, scale = 1 / 220) {
  const t = signTex(w, h, draw), g = new THREE.Group();
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w * scale, h * scale), new THREE.MeshBasicMaterial({ map: t, toneMapped: false }));
  const box = new THREE.Mesh(new THREE.BoxGeometry(w * scale + 0.04, h * scale + 0.04, 0.08), lam(0x111214)); box.position.z = -0.045;
  g.add(box, face); return g;
}
const txt = (x, s, w = 'bold') => (x.font = `${w} ${s}px ${FONT}`);
const LEN = 40, ISL = 2.3;                       // platform length, island half width
const TRK = { express: -ISL - 1.25, local: ISL + 1.25 };
// floor, tactile edges, track beds
const floor = new THREE.Mesh(new THREE.BoxGeometry(ISL * 2, 0.3, LEN), lam(0xb9b4aa)); floor.position.y = -0.15; floor.receiveShadow = true; plat.add(floor);
const tileTex = signTex(256, 256, (x, w, h) => { x.fillStyle = '#bdb7ac'; x.fillRect(0, 0, w, h); x.strokeStyle = 'rgba(90,80,70,.25)'; x.lineWidth = 3; for (let i = 0; i <= 4; i++) { x.beginPath(); x.moveTo(i * 64, 0); x.lineTo(i * 64, h); x.stroke(); x.beginPath(); x.moveTo(0, i * 64); x.lineTo(w, i * 64); x.stroke(); } });
tileTex.wrapS = tileTex.wrapT = THREE.RepeatWrapping; tileTex.repeat.set(ISL * 2 / 1.2, LEN / 1.2);
const floorTop = new THREE.Mesh(new THREE.PlaneGeometry(ISL * 2, LEN), lam(0xffffff, { map: tileTex })); floorTop.rotation.x = -Math.PI / 2; floorTop.position.y = 0.002; floorTop.receiveShadow = true; plat.add(floorTop);
for (const s of [-1, 1]) {
  const edge = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.02, LEN), lam(0xf2c418)); edge.position.set(s * (ISL - 0.21), 0.012, 0); plat.add(edge);
  const lip = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.3, LEN), lam(0xe8e2d6)); lip.position.set(s * (ISL + 0.03), -0.14, 0); plat.add(lip);
}
function trackBed(x) {
  const bed = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.1, LEN), lam(0x2a2622)); bed.position.set(x, -1.15, 0); bed.receiveShadow = true; plat.add(bed);
  for (const dx of [-0.55, 0.55]) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, LEN), std(0x9a9590, { metalness: 0.6, roughness: 0.4 })); r.position.set(x + dx, -1.04, 0); plat.add(r); }
  for (let z = -LEN / 2; z < LEN / 2; z += 0.7) { const t = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.08, 0.22), lam(0x3b342e)); t.position.set(x, -1.1, z); plat.add(t); }
}
trackBed(TRK.express); trackBed(TRK.local);
trackBed(TRK.express - 2.6); // uptown express, beyond the middle columns
// far island (uptown) and the tiled wall behind the local track
const far = new THREE.Mesh(new THREE.BoxGeometry(4, 1.2, LEN), lam(0xb0aba1)); far.position.set(TRK.express - 2.6 - 1.25 - 2, -0.6, 0); plat.add(far);
const wallTex = signTex(1024, 512, (x, w, h) => {
  x.fillStyle = '#f1ede4'; x.fillRect(0, 0, w, h);
  x.strokeStyle = 'rgba(120,110,95,.22)'; x.lineWidth = 2; for (let i = 0; i < w; i += 32) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, h); x.stroke(); } for (let j = 0; j < h; j += 16) { x.beginPath(); x.moveTo(0, j); x.lineTo(w, j); x.stroke(); }
  x.fillStyle = '#8c3b2b'; x.fillRect(0, 150, w, 70); x.fillStyle = '#c9a24a'; x.fillRect(0, 150, w, 8); x.fillRect(0, 212, w, 8);
  x.fillStyle = '#f6efd9'; txt(x, 44); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('TIMES  SQUARE', w / 2, 186);
});
wallTex.wrapS = THREE.RepeatWrapping; wallTex.repeat.set(4, 1);
// cutaway diorama: the far wall carries the mosaic, the near side is cut open like a model
const farX = far.position.x - 2;
const wall = new THREE.Mesh(new THREE.PlaneGeometry(LEN, 5), lam(0xffffff, { map: wallTex })); wall.rotation.y = Math.PI / 2; wall.position.set(farX, 1.3, 0); plat.add(wall);
const slab = new THREE.Mesh(new THREE.BoxGeometry(TRK.local + 1.3 - farX, 0.5, LEN), lam(0x3a3f55)); slab.position.set((TRK.local + 1.3 + farX) / 2, -1.45, 0); plat.add(slab);
const nearLip = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.0, LEN), lam(0x9a9488)); nearLip.position.set(TRK.local + 1.4, -0.7, 0); plat.add(nearLip);
// light strips
const glow = new THREE.MeshBasicMaterial({ color: 0xfff4da, toneMapped: false });
for (const [x, len] of [[0, LEN / 2 - 0.6], [TRK.express - 1.3, LEN]]) { const girder = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, len), lam(0x23302a)); girder.position.set(x, 3.7, -LEN / 2 + len / 2); plat.add(girder); }
for (let z = -12; z <= 6; z += 6) { const p = new THREE.PointLight(0xfff0d0, 5, 9, 1.6); p.position.set(0, 3.2, z); plat.add(p); }
// I-beam columns: down the island centre and between the two express tracks
const colMat = lam(0x23302a);
function column(x, z, plate) {
  const g = new THREE.Group(); g.position.set(x, 0, z);
  const web = new THREE.Mesh(new THREE.BoxGeometry(0.06, 3.7, 0.24), colMat); web.position.y = 1.85; g.add(web);
  for (const dz of [-0.12, 0.12]) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.7, 0.04), colMat); f.position.set(0, 1.85, dz); g.add(f); }
  g.traverse(o => o.isMesh && (o.castShadow = true));
  if (plate) {
    const p = sign(260, 150, (x, w, h) => { x.fillStyle = '#111'; x.fillRect(0, 0, w, h); x.fillStyle = '#fff'; txt(x, 40); x.textAlign = 'left'; x.fillText('Times Sq', 22, 58); txt(x, 34, '600'); x.fillText('42 St', 22, 108); }, 1 / 420);
    p.position.set(0, 1.85, 0.15); p.rotation.y = 0; g.add(p);
    
  }
  plat.add(g); return g;
}
// cutaway: the island columns stop short of the camera so the players stay in view
for (let z = -LEN / 2 + 1; z < LEN / 2; z += 2.6) { if (z < -0.5) column(0, z, Math.abs(z + 3.4) < 0.1); column(TRK.express - 1.3, z, false); }

// overhead signs: direction over the island, service on each side
const down = sign(1180, 170, (x, w, h) => {
  x.fillStyle = '#111'; x.fillRect(0, 0, w, h); x.fillStyle = '#fff'; x.fillRect(0, 8, w, 4);
  txt(x, 64); x.textBaseline = 'middle'; x.textAlign = 'left'; x.fillText('Downtown & Brooklyn', 40, 96);
  ['N', 'Q', 'R', 'W'].forEach((r, i) => drawBullet(x, w - 300 + i * 84, 96, 36, r));
}, 1 / 300);
down.position.set(0, 3.05, -6.6); down.rotation.y = 0; plat.add(down);
const expr = sign(760, 150, (x, w, h) => {
  x.fillStyle = '#111'; x.fillRect(0, 0, w, h); txt(x, 34, '600'); x.fillStyle = '#c9c9c9'; x.textBaseline = 'middle'; x.textAlign = 'left'; x.fillText('←', 26, 76);
  drawBullet(x, 106, 76, 34, 'N'); drawBullet(x, 186, 76, 34, 'Q'); x.textAlign = 'left'; txt(x, 54); x.fillStyle = '#fff'; x.fillText('Express', 242, 60); txt(x, 26, '600'); x.fillStyle = '#d8d8d8'; x.fillText('34 St · 14 St · Canal St', 244, 112);
}, 1 / 290);
expr.position.set(-1.62, 2.5, -1.0); expr.rotation.y = 0; plat.add(expr);
const loc = sign(760, 150, (x, w, h) => {
  x.fillStyle = '#111'; x.fillRect(0, 0, w, h); x.textBaseline = 'middle'; x.textAlign = 'left';
  drawBullet(x, 46, 76, 34, 'R'); drawBullet(x, 126, 76, 34, 'W'); x.textAlign = 'left'; txt(x, 54); x.fillStyle = '#fff'; x.fillText('Local', 182, 60); txt(x, 26, '600'); x.fillStyle = '#d8d8d8'; x.fillText('Every stop · 28 St · 23 St', 184, 112);
  txt(x, 34, '600'); x.fillStyle = '#c9c9c9'; x.fillText('→', 700, 76);
}, 1 / 290);
loc.position.set(1.62, 2.5, -1.0); loc.rotation.y = 0; plat.add(loc);
const up = sign(900, 150, (x, w, h) => { x.fillStyle = '#111'; x.fillRect(0, 0, w, h); txt(x, 56); x.fillStyle = '#fff'; x.textBaseline = 'middle'; x.textAlign = 'left'; x.fillText('Uptown & Queens', 34, 78); ['N', 'Q', 'R', 'W'].forEach((r, i) => drawBullet(x, 560 + i * 80, 78, 32, r)); }, 1 / 300);
up.position.set(far.position.x + 0.6, 2.6, -6); up.rotation.y = Math.PI / 2; plat.add(up);

// a subway car: stainless body, black window band, bullet and destination sign on the cab
function car(route, dest, lit = true) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new RoundedBoxGeometry(2.25, 2.55, 15, 3, 0.18), std(0xc9ccd0, { metalness: 0.55, roughness: 0.35 })); body.position.y = 0.3; g.add(body);
  for (const s of [-1, 1]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.62, 14.2), new THREE.MeshBasicMaterial({ color: lit ? 0xfdf2c8 : 0x22262c, toneMapped: false })); band.position.set(s * 1.13, 0.75, 0); g.add(band);
    for (let z = -6; z <= 6; z += 4) for (const dz of [-0.38, 0.38]) { const d = new THREE.Mesh(new THREE.BoxGeometry(0.03, 1.95, 0.74), std(0xb5b9be, { metalness: 0.6, roughness: 0.3 })); d.position.set(s * 1.135, 0.1, z + dz); g.add(d); }
    for (let z = -6; z <= 6; z += 4) { const seam = new THREE.Mesh(new THREE.BoxGeometry(0.035, 1.95, 0.02), new THREE.MeshBasicMaterial({ color: 0x3a3f46 })); seam.position.set(s * 1.14, 0.1, z); g.add(seam); }
  }
  const cab = sign(500, 300, (x, w, h) => { x.fillStyle = '#20242a'; x.fillRect(0, 0, w, h); drawBullet(x, 90, 110, 62, route); x.textAlign = 'left'; x.fillStyle = '#ff9a2a'; txt(x, 50); x.textBaseline = 'middle'; x.textAlign = 'left'; x.fillText(dest, 170, 112); x.fillStyle = '#9fa6ad'; txt(x, 30, '600'); x.fillText(route === 'Q' ? 'Express' : 'Local', 172, 200); }, 1 / 250);
  cab.position.set(0, 1.05, 7.53); g.add(cab);
  for (const dx of [-0.75, 0.75]) { const hl = new THREE.Mesh(new THREE.CircleGeometry(0.12, 16), new THREE.MeshBasicMaterial({ color: 0xfff6d8, toneMapped: false })); hl.position.set(dx, -0.6, 7.52); g.add(hl); }
  g.traverse(o => o.isMesh && (o.castShadow = true));
  return g;
}
const qTrain = car('Q', 'Coney Island'); qTrain.position.set(TRK.express, 0.1, -LEN / 2 - 4); plat.add(qTrain);
const qLight = new THREE.SpotLight(0xfff2cc, 30, 22, 0.5, 0.6); qLight.position.set(TRK.express, 0, -LEN / 2 + 4); qLight.target.position.set(TRK.express, -1, 0); plat.add(qLight, qLight.target);

// the players on the platform, people waiting further down
const kA = kid(KIDS.A), kB = kid(KIDS.B);
kA.scale.setScalar(2.6); kB.scale.setScalar(2.6);
kA.position.set(-0.55, 0, 1.6); kB.position.set(0.6, 0, 1.75); kA.rotation.y = 0.5; kB.rotation.y = -0.5; plat.add(kA, kB);
const crowd = [0x6a8caf, 0x9c6b5a, 0x5b7a5e, 0xb48a4a, 0x7d6aa3];
[[-1.2, -7], [1.3, -11], [-0.6, -15], [1.2, -2.6], [-1.5, -12.5]].forEach(([x, z], i) => { const p = kid({ jacket: crowd[i], hair: 0x2a221e }); p.scale.setScalar(2.6); p.position.set(x, 0, z); p.rotation.y = i % 2 ? -1.2 : 1.4; plat.add(p); });

// ======================= camera shots and the transition =======================
const SHOT = {
  mapWide:  { pos: [0, 21.5, 13.5], look: [0, 0, 0.6], fov: 30 },
  mapStart: { pos: [tW.x + 3.2, 7.4, tW.z + 6.2], look: [tW.x + 0.4, 0, tW.z + 0.4], fov: 30 },
  mapDive:  { pos: [tW.x + 0.06, 1.6, tW.z + 0.5], look: [tW.x, 0, tW.z], fov: 30 },
  platTop:  { pos: [3, 14, 20], look: [-1, 0, -3], fov: 36 },
  platEye:  { pos: [1.2, 6.2, 11.2], look: [-0.4, 0.9, -4], fov: 40 },
};
let active = mapScene;
const cam = { pos: new THREE.Vector3(...SHOT.mapWide.pos), look: new THREE.Vector3(...SHOT.mapWide.look), fov: 30 };
function applyCam() { camera.position.copy(cam.pos); camera.fov = cam.fov; camera.updateProjectionMatrix(); camera.lookAt(cam.look); camera.updateMatrixWorld(); }
const ease = k => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const tweens = [];
function tween(ms, fn, ez = ease) { return new Promise(res => { if (STILL) { fn(1); return res(); } tweens.push({ t0: performance.now(), ms, fn, ez, res }); }); }
function camTo(s, ms = 1400, ez = ease) {
  const p0 = cam.pos.clone(), l0 = cam.look.clone(), f0 = cam.fov, p1 = new THREE.Vector3(...s.pos), l1 = new THREE.Vector3(...s.look);
  return tween(ms, k => { cam.pos.lerpVectors(p0, p1, k); cam.look.lerpVectors(l0, l1, k); cam.fov = f0 + (s.fov - f0) * k; }, ez);
}
const sleep = ms => (STILL ? Promise.resolve() : new Promise(r => setTimeout(r, ms)));
const $ = id => document.getElementById(id);
const setStage = s => (document.body.dataset.stage = s);

// iris wipe that closes on a point on screen, then opens on the new scene
function wipe(closing, cx, cy, ms = 650) {
  const el = $('wipe'), max = Math.hypot(W(), H());
  return tween(ms, k => { const r = closing ? (1 - k) * max : k * max; el.style.clipPath = `circle(${r}px at ${cx}px ${cy}px)`; el.style.opacity = 1; }, k => k * k * (3 - 2 * k))
    .then(() => { if (!closing) el.style.opacity = 0; });
}
function screenOf(v) { const p = v.clone().project(camera); return [(p.x + 1) / 2 * W(), (1 - p.y) / 2 * H()]; }

async function playMap() {
  active = mapScene; setStage('unfold');
  Object.assign(cam, { fov: 30 }); cam.pos.set(...SHOT.mapWide.pos); cam.look.set(...SHOT.mapWide.look); applyCam();
  setFold(1, 1.6); await sleep(350);
  await tween(1500, k => setFold(1 - k, 1.6 * (1 - k) * (1 - k)), k => 1 - Math.pow(1 - k, 3) * Math.cos(k * 4.2) * 1);
  setFold(0, 0); setStage('map');
}
async function toPlatform() {
  setStage('dive');
  await camTo(SHOT.mapStart, 1300);
  await sleep(500);
  await camTo(SHOT.mapDive, 900, k => k * k);
  const [cx, cy] = screenOf(tW);
  $('wipe').classList.add('navy');
  await wipe(true, cx, cy, 550);
  active = plat; cam.pos.set(...SHOT.platTop.pos); cam.look.set(...SHOT.platTop.look); cam.fov = SHOT.platTop.fov; applyCam();
  setStage('arrive');
  await wipe(false, W() / 2, H() * 0.42, 700);
  await camTo(SHOT.platEye, 1600);
  setStage('platform');
  // the Q pulls in on the express track
  tween(5200, k => (qTrain.position.z = -LEN / 2 - 4 + k * 9.5), k => 1 - Math.pow(1 - k, 3));
}
async function run() {
  await playMap();
  await sleep(STILL ? 0 : 3800);
  await toPlatform();
}

// screenshots: ?still&scene=fold|map|dive|platform
function still(scene) {
  if (scene === 'fold') { active = mapScene; setFold(0.55, 0.6); cam.pos.set(...SHOT.mapWide.pos); cam.look.set(...SHOT.mapWide.look); setStage('unfold'); }
  else if (scene === 'map') { active = mapScene; setFold(0, 0); cam.pos.set(...SHOT.mapWide.pos); cam.look.set(...SHOT.mapWide.look); setStage('map'); }
  else if (scene === 'dive') { active = mapScene; setFold(0, 0); cam.pos.set(...SHOT.mapStart.pos); cam.look.set(...SHOT.mapStart.look); setStage('dive'); }
  else { active = plat; cam.pos.set(...SHOT.platEye.pos); cam.look.set(...SHOT.platEye.look); cam.fov = SHOT.platEye.fov; qTrain.position.z = -LEN / 2 + 5.5; setStage('platform'); }
  applyCam();
}

// ---------- render ----------
const composer = new EffectComposer(renderer);
const rp = new RenderPass(mapScene, camera); composer.addPass(rp);
const bloom = new UnrealBloomPass(new THREE.Vector2(W(), H()), 0.35, 0.5, 0.92); composer.addPass(bloom);
composer.addPass(new OutputPass());
function frame() {
  const now = performance.now();
  for (let i = tweens.length - 1; i >= 0; i--) { const t = tweens[i], k = Math.min(1, (now - t.t0) / t.ms); t.fn(t.ez(k)); if (k >= 1) { tweens.splice(i, 1); t.res(); } }
  applyCam(); rp.scene = active; bloom.strength = active === plat ? 0.28 : 0.18;
  ring.material.opacity = 0.6 + Math.sin(now / 300) * 0.3;
  composer.render();
}
addEventListener('resize', () => { renderer.setSize(W(), H()); composer.setSize(W(), H()); camera.aspect = W() / H(); camera.updateProjectionMatrix(); });
camera.aspect = W() / H();

(async () => {
  await document.fonts.ready;
  $('replay').onclick = () => { tweens.length = 0; qTrain.position.z = -LEN / 2 - 4; run(); };
  $('go').onclick = () => { if (document.body.dataset.stage === 'map') toPlatform(); };
  if (STILL) { still(Q.get('scene') || 'map'); frame(); window.__ready = true; return; }
  const loop = () => { frame(); requestAnimationFrame(loop); }; loop();
  run();
})();
