// Shared building blocks: materials, canvas textures, MTA-style signs, small geometry helpers.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { drawBullet } from './papermap.js';
export { drawBullet };

export const HELV = '"Helvetica Neue", Helvetica, Arial, "Liberation Sans", sans-serif';
const matCache = new Map();
// standard material, cached by its options
export function mat(color, o = {}) {
  const key = color + JSON.stringify(o);
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0, ...o }));
  return matCache.get(key);
}
export const metal = (c, r = 0.35) => mat(c, { metalness: 0.85, roughness: r, envMapIntensity: 1 });
export const glow = (c, i = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), toneMapped: false });

export function canvasTex(w, h, draw, { repeat, srgb = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}
export const font = (x, s, w = 'bold', f = HELV) => (x.font = `${w} ${s}px ${f}`);
// seeded random so every build looks the same (and recordings are repeatable)
export function rng(seed = 1) { return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646; }

// ---------- meshes ----------
export function box(w, h, d, m, x = 0, y = 0, z = 0, { r = 0, cast = true, recv = true } = {}) {
  const g = r ? new RoundedBoxGeometry(w, h, d, 2, r) : new THREE.BoxGeometry(w, h, d);
  const mesh = new THREE.Mesh(g, m); mesh.position.set(x, y, z); mesh.castShadow = cast; mesh.receiveShadow = recv; return mesh;
}
export function cyl(rt, rb, h, m, seg = 16) { const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m); mesh.castShadow = mesh.receiveShadow = true; return mesh; }
// many copies of one geometry as a single draw call
export function instanced(geo, m, transforms, { cast = true, recv = true } = {}) {
  const im = new THREE.InstancedMesh(geo, m, transforms.length), o = new THREE.Object3D();
  transforms.forEach((t, i) => { o.position.set(...t.p); o.rotation.set(...(t.r || [0, 0, 0])); o.scale.set(...(t.s || [1, 1, 1])); o.updateMatrix(); im.setMatrixAt(i, o.matrix); });
  im.castShadow = cast; im.receiveShadow = recv; return im;
}
// Fold every still mesh under root into one mesh per material: a train car is ~380 small boxes, and each one is a
// draw call in the main pass and again in the shadow pass. Moving parts (skip(o) true for them or a parent) stay as they are.
export function bake(root, skip = () => false) {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert(), groups = new Map(), done = [];
  root.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || Array.isArray(o.material) || o.morphTargetInfluences) return;
    for (let q = o; q && q !== root; q = q.parent) if (!q.visible || skip(q)) return;
    const g = o.geometry, key = [o.material.uuid, o.castShadow, o.receiveShadow, g.index ? 1 : 0, Object.keys(g.attributes).sort().join()].join('|');
    let e = groups.get(key); if (!e) groups.set(key, (e = { m: o.material, cast: o.castShadow, recv: o.receiveShadow, geos: [] }));
    e.geos.push(g.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld))); done.push(o);
  });
  for (const o of done) o.parent.remove(o);
  for (const e of groups.values()) {
    const geo = e.geos.length > 1 ? mergeGeometries(e.geos) : e.geos[0]; if (!geo) { console.warn('bake: could not merge', e.geos.length); continue; }
    const m = new THREE.Mesh(geo, e.m); m.castShadow = e.cast; m.receiveShadow = e.recv; root.add(m);
  }
  return root;
}
export function merged(parts, m) { const mesh = new THREE.Mesh(mergeGeometries(parts.map(p => { const g = p.geometry.clone(); p.updateMatrix(); g.applyMatrix4(p.matrix); return g; })), m); mesh.castShadow = mesh.receiveShadow = true; return mesh; }

// ---------- signs ----------
// a black MTA sign: canvas face on a thin box with a white pinstripe on top, like the real ones
export function sign(w, h, draw, { scale = 1 / 250, depth = 0.07, frame = 0x0e0f11, stripe = true } = {}) {
  const t = canvasTex(w, h, (x, W, H) => { x.fillStyle = '#121314'; x.fillRect(0, 0, W, H); if (stripe) { x.fillStyle = '#fff'; x.fillRect(0, 10, W, 5); } draw(x, W, H); });
  const g = new THREE.Group();
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w * scale, h * scale), new THREE.MeshBasicMaterial({ map: t, toneMapped: false, color: 0xe8e8e8 }));
  face.position.z = depth / 2 + 0.002;
  const back = box(w * scale + 0.03, h * scale + 0.03, depth, mat(frame, { roughness: 0.5 }), 0, 0, 0);
  g.add(back, face); g.userData.size = [w * scale, h * scale]; return g;
}
// text + bullets laid out left to right: items are strings, or {b:'Q'} bullets, or {gap:n}
export function signRow(x, items, x0, y, size, color = '#fff') {
  let cx = x0; x.textBaseline = 'middle'; x.textAlign = 'left';
  for (const it of items) {
    if (typeof it === 'string') { font(x, size); x.fillStyle = color; x.fillText(it, cx, y); cx += x.measureText(it).width + size * 0.35; }
    else if (it.b) { const r = size * 0.58; drawBullet(x, cx + r, y, r, it.b); x.textAlign = 'left'; x.textBaseline = 'middle'; cx += r * 2 + size * 0.18; }
    else if (it.gap) cx += it.gap;
    else if (it.arrow) { drawArrow(x, cx + size * 0.5, y, size * 0.9, it.arrow, color); cx += size * 1.2; }
  }
  return cx;
}
// a fat MTA-style arrow inside a white circle-less frame
export function drawArrow(x, cx, cy, s, dir, color = '#fff') {
  const ang = { right: 0, down: Math.PI / 2, left: Math.PI, up: -Math.PI / 2, downleft: Math.PI * 0.75, downright: Math.PI / 4, upleft: -Math.PI * 0.75, upright: -Math.PI / 4 }[dir] ?? 0;
  x.save(); x.translate(cx, cy); x.rotate(ang); x.fillStyle = color; x.beginPath();
  const a = s / 2; x.moveTo(a, 0); x.lineTo(0, -a * 0.9); x.lineTo(0, -a * 0.35); x.lineTo(-a, -a * 0.35); x.lineTo(-a, a * 0.35); x.lineTo(0, a * 0.35); x.lineTo(0, a * 0.9); x.closePath(); x.fill(); x.restore();
}

// ---------- textures ----------
// white 3x6 subway tile with a soft grime gradient near the floor
export function subwayTile(rep = [8, 4], { base = '#f2eee4', grout = 'rgba(110,100,85,.35)', grime = true } = {}) {
  return canvasTex(512, 512, (x, w, h) => {
    x.fillStyle = base; x.fillRect(0, 0, w, h);
    const r = rng(7);
    for (let j = 0; j < 16; j++) for (let i = 0; i < 8; i++) {
      const off = (j % 2) * 32; const v = 236 + Math.floor(r() * 14);
      x.fillStyle = `rgb(${v},${v - 3},${v - 10})`; x.fillRect(i * 64 + off - 64 + 2, j * 32 + 2, 60, 28); x.fillRect(i * 64 + off + 2, j * 32 + 2, 60, 28);
      x.fillStyle = 'rgba(255,255,255,.35)'; x.fillRect(i * 64 + off + 4, j * 32 + 3, 50, 3);
    }
    x.strokeStyle = grout; x.lineWidth = 3;
    for (let j = 0; j <= 16; j++) { x.beginPath(); x.moveTo(0, j * 32); x.lineTo(w, j * 32); x.stroke(); }
    for (let j = 0; j < 16; j++) for (let i = 0; i <= 8; i++) { const xx = i * 64 + (j % 2) * 32; x.beginPath(); x.moveTo(xx, j * 32); x.lineTo(xx, j * 32 + 32); x.stroke(); }
    if (grime) { const g = x.createLinearGradient(0, h * 0.75, 0, h); g.addColorStop(0, 'rgba(90,80,60,0)'); g.addColorStop(1, 'rgba(90,80,60,.18)'); x.fillStyle = g; x.fillRect(0, 0, w, h); }
  }, { repeat: rep });
}
// speckled terrazzo / concrete floor
export function speckle(base, rep, dots = 1800, seed = 3, cols = ['rgba(0,0,0,.08)', 'rgba(255,255,255,.12)']) {
  return canvasTex(512, 512, (x, w, h) => {
    x.fillStyle = base; x.fillRect(0, 0, w, h); const r = rng(seed);
    for (let i = 0; i < dots; i++) { x.fillStyle = cols[i % cols.length]; const s = 1 + r() * 3; x.fillRect(r() * w, r() * h, s, s); }
    for (let i = 0; i < 14; i++) { x.fillStyle = 'rgba(0,0,0,.025)'; x.beginPath(); x.arc(r() * w, r() * h, 30 + r() * 60, 0, 7); x.fill(); }
  }, { repeat: rep });
}
// tactile warning strip: yellow with raised domes
export function tactile(rep) {
  return canvasTex(128, 128, (x, w, h) => {
    x.fillStyle = '#f0bf16'; x.fillRect(0, 0, w, h);
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
      const cx = i * 32 + 16 + (j % 2) * 0, cy = j * 32 + 16; const g = x.createRadialGradient(cx - 3, cy - 3, 1, cx, cy, 10);
      g.addColorStop(0, '#fff2a6'); g.addColorStop(0.6, '#f3c51e'); g.addColorStop(1, '#b98f08'); x.fillStyle = g; x.beginPath(); x.arc(cx, cy, 9, 0, 7); x.fill();
    }
  }, { repeat: rep });
}
// cut face of the ground in a cutaway: dark layered earth with a few stones
export function earth(rep = [6, 2]) {
  return canvasTex(512, 256, (x, w, h) => {
    const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#5a4a3f'); g.addColorStop(1, '#3d322c'); x.fillStyle = g; x.fillRect(0, 0, w, h);
    const r = rng(11);
    for (let i = 0; i < 5; i++) { x.strokeStyle = 'rgba(255,230,200,.06)'; x.lineWidth = 6; x.beginPath(); const y0 = 30 + i * 48; x.moveTo(0, y0); for (let k = 0; k <= 8; k++) x.lineTo(k * 64, y0 + Math.sin(k * 1.3 + i) * 6); x.stroke(); }
    for (let i = 0; i < 70; i++) { x.fillStyle = `rgba(${150 + r() * 40},${130 + r() * 30},${110 + r() * 30},.35)`; x.beginPath(); x.ellipse(r() * w, r() * h, 3 + r() * 9, 2 + r() * 6, r() * 3, 0, 7); x.fill(); }
  }, { repeat: rep });
}

// square terrazzo floor tiles with thin joints
export function floorTiles(base, rep, seed = 5, n = 4) {
  return canvasTex(512, 512, (x, w, h) => {
    const r = rng(seed), c = new THREE.Color(base), s = w / n;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = 0.96 + r() * 0.08; x.fillStyle = '#' + c.clone().multiplyScalar(k).getHexString(); x.fillRect(i * s, j * s, s, s); }
    const cols = ['rgba(60,50,40,.16)', 'rgba(255,255,255,.2)', 'rgba(150,90,60,.14)', 'rgba(40,60,70,.12)'];
    for (let i = 0; i < 2600; i++) { x.fillStyle = cols[i % 4]; const d = 1 + r() * 3; x.fillRect(r() * w, r() * h, d, d * (0.6 + r() * 0.8)); }
    for (let k = 0; k <= n; k++) { x.fillStyle = 'rgba(70,62,52,.5)'; x.fillRect(k * s - 1.5, 0, 3, h); x.fillRect(0, k * s - 1.5, w, 3); }
  }, { repeat: rep });
}
// brand-free posters: a small flat picture each (skyline, bridge, park, harbour), so walls and ad cards have something to look at
const POSTERS = [['#ff9a5a', '#ffd27a', '#3a2c5a'], ['#6ec6e8', '#d8f0f4', '#27506e'], ['#9bd67a', '#f4f0b8', '#2f6b4a'], ['#f2c0d8', '#fff1c9', '#b0456b'], ['#5d7be0', '#b9c8ff', '#1d2452'], ['#ffd45a', '#fff4c4', '#c4532d']];
export function poster(i, w = 256, h = 360) {
  const [a, b, ink] = POSTERS[i % POSTERS.length], kind = i % 4;
  return canvasTex(w, h, (x, W, H) => {
    const r = rng(31 + i * 7), g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, a); g.addColorStop(0.75, b); x.fillStyle = g; x.fillRect(0, 0, W, H);
    x.fillStyle = 'rgba(255,255,255,.85)'; x.beginPath(); x.arc(W * (0.3 + 0.4 * r()), H * 0.3, Math.min(W, H) * 0.13, 0, 7); x.fill();
    x.fillStyle = ink; const y0 = H * 0.78;
    if (kind === 0) { let px = 0; while (px < W) { const bw = W * (0.07 + r() * 0.09), bh = H * (0.15 + r() * 0.35); x.fillRect(px, y0 - bh, bw - 2, bh); px += bw; } }
    else if (kind === 1) { x.lineWidth = Math.max(3, W * 0.02); x.strokeStyle = ink; for (const cx of [W * 0.28, W * 0.72]) { x.fillRect(cx - W * 0.03, y0 - H * 0.42, W * 0.06, H * 0.42); } x.beginPath(); x.moveTo(0, y0 - H * 0.2); x.quadraticCurveTo(W * 0.14, y0 - H * 0.2, W * 0.28, y0 - H * 0.4); x.quadraticCurveTo(W * 0.5, y0 - H * 0.02, W * 0.72, y0 - H * 0.4); x.quadraticCurveTo(W * 0.86, y0 - H * 0.2, W, y0 - H * 0.2); x.stroke(); x.fillRect(0, y0 - H * 0.07, W, H * 0.03); }
    else if (kind === 2) { for (let k = 0; k < 5; k++) { const cx = W * (0.1 + k * 0.2 + r() * 0.05), s = W * (0.1 + r() * 0.06); x.beginPath(); x.arc(cx, y0 - s * 1.5, s, 0, 7); x.fill(); x.fillRect(cx - 3, y0 - s * 1.5, 6, s * 1.5); } }
    else { x.beginPath(); x.moveTo(W * 0.25, y0 - H * 0.1); x.lineTo(W * 0.75, y0 - H * 0.1); x.lineTo(W * 0.66, y0); x.lineTo(W * 0.32, y0); x.fill(); x.fillRect(W * 0.42, y0 - H * 0.2, W * 0.2, H * 0.1); x.fillRect(W * 0.5, y0 - H * 0.3, W * 0.05, H * 0.1); }
    x.fillStyle = ink; x.fillRect(0, y0, W, H - y0);
    x.fillStyle = 'rgba(255,255,255,.9)'; x.fillRect(W * 0.1, y0 + (H - y0) * 0.3, W * 0.55, (H - y0) * 0.16); x.fillStyle = 'rgba(255,255,255,.6)'; x.fillRect(W * 0.1, y0 + (H - y0) * 0.6, W * 0.35, (H - y0) * 0.1);
  });
}
