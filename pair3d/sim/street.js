// Street-level set dressing: the block of buildings with shopfronts, trees, lamp posts, the cab, small street furniture.
// Each kind of thing is merged into a few meshes, so a richer street costs fewer draw calls than the plain one did.
import * as THREE from 'three';
import { mat, glow, box, cyl, canvasTex, font, rng, bake } from './kit.js';

const hex = c => '#' + new THREE.Color(c).getHexString();
const shade = (c, k) => hex(new THREE.Color(c).multiplyScalar(k));
const tintTo = (c, to, k) => hex(new THREE.Color(c).lerp(new THREE.Color(to), k));

// concrete sidewalk flags with joints, a few darker flags and old gum spots
export function paving(rep) {
  return canvasTex(512, 512, (x, w, h) => {
    const r = rng(17); x.fillStyle = '#cdc6b8'; x.fillRect(0, 0, w, h);
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const v = (r() - 0.5) * 7; x.fillStyle = `rgb(${205 + v},${198 + v},${184 + v})`; x.fillRect(i * 128, j * 128, 128, 128); }
    for (let i = 0; i < 2600; i++) { x.fillStyle = i % 2 ? 'rgba(0,0,0,.05)' : 'rgba(255,255,255,.09)'; const s = 1 + r() * 2.5; x.fillRect(r() * w, r() * h, s, s); }
    for (let i = 0; i < 14; i++) { x.fillStyle = 'rgba(70,64,56,.16)'; x.beginPath(); x.arc(r() * w, r() * h, 2 + r() * 3, 0, 7); x.fill(); }
    for (let k = 0; k <= 4; k++) { x.fillStyle = 'rgba(95,88,76,.55)'; x.fillRect(k * 128 - 1.5, 0, 3, h); x.fillRect(0, k * 128 - 1.5, w, 3); x.fillStyle = 'rgba(255,255,255,.25)'; x.fillRect(k * 128 + 1.5, 0, 1.5, h); x.fillRect(0, k * 128 + 1.5, w, 1.5); }
  }, { repeat: rep });
}

// ---------- buildings ----------
const WALLS = [0xb85a44, 0xe6d3b3, 0x9a6249, 0xd9b48a, 0x8ea6bd, 0xe9e2d4, 0xc9744f, 0xa9b89f];
const SHOPS = [['DELI', 0x2f7d5b], ['PIZZA', 0xc8372d], ['BAGELS', 0xd99a2b], ['BOOKS', 0x35507e], ['COFFEE', 0x6b4634], ['FLOWERS', 0xc45a86], ['BAKERY', 0x2c8a8a], ['DINER', 0xb03a48]];
const PX = 44;   // texture pixels per metre of wall
function facade(w, h, wall, shop, r) {
  return canvasTex(Math.round(w * PX), Math.round(h * PX), (x, W, H) => {
    const g0 = 3.3 * PX, brick = new THREE.Color(wall).getHSL({}).s > 0.3;
    x.fillStyle = hex(wall); x.fillRect(0, 0, W, H);
    // courses of brick or stone, drawn light so they read as texture, not as lines
    x.fillStyle = 'rgba(0,0,0,.04)'; for (let y = 0; y < H - g0; y += brick ? 7 : 22) x.fillRect(0, y, W, brick ? 1.5 : 2);
    const gr = x.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, 'rgba(255,240,210,.16)'); gr.addColorStop(1, 'rgba(40,30,50,.14)'); x.fillStyle = gr; x.fillRect(0, 0, W, H);
    // windows: stone surround, dark frame, glass that mirrors the sky or glows from inside, a sill
    const cols = Math.max(2, Math.round(w / 1.7)), rows = Math.max(2, Math.floor((h - 4.4) / 1.75)), cw = W / cols, rh = (H - g0 - 0.9 * PX) / rows, ww = cw * 0.52, wh = rh * 0.62;
    const trim = tintTo(wall, 0xffffff, 0.55), dark = shade(wall, 0.42);
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const cx = (i + 0.5) * cw, y = 0.7 * PX + j * rh + (rh - wh) / 2, x0 = cx - ww / 2, lit = r() < 0.22;
      x.fillStyle = trim; x.fillRect(x0 - 4, y - 5, ww + 8, wh + 10);
      x.fillStyle = dark; x.fillRect(x0 - 1, y - 1, ww + 2, wh + 2);
      const gg = x.createLinearGradient(0, y, 0, y + wh);
      if (lit) { gg.addColorStop(0, '#ffe9b0'); gg.addColorStop(1, '#f3c777'); } else { gg.addColorStop(0, '#9fc4e2'); gg.addColorStop(0.55, '#5d7fa3'); gg.addColorStop(1, '#3f5878'); }
      x.fillStyle = gg; x.fillRect(x0 + 1.5, y + 1.5, ww - 3, wh - 3);
      if (!lit) { x.fillStyle = 'rgba(255,255,255,.22)'; x.beginPath(); x.moveTo(x0 + 2, y + wh * 0.55); x.lineTo(x0 + ww * 0.6, y + 2); x.lineTo(x0 + ww - 2, y + 2); x.lineTo(x0 + 2, y + wh - 2); x.fill(); }
      else if (r() < 0.6) { x.fillStyle = 'rgba(190,120,70,.5)'; x.fillRect(x0 + 2, y + 2, ww * 0.26, wh - 4); x.fillRect(x0 + ww * 0.74 - 2, y + 2, ww * 0.26, wh - 4); }
      x.fillStyle = dark; x.fillRect(cx - 1, y, 2, wh); x.fillRect(x0, y + wh * 0.5 - 1, ww, 2);
      x.fillStyle = 'rgba(0,0,0,.22)'; x.fillRect(x0 - 4, y + wh + 5, ww + 8, 4);
      x.fillStyle = trim; x.fillRect(x0 - 7, y + wh + 1, ww + 14, 5);
    }
    // the shopfront: a dark frame, a signboard in the shop's colour, warm windows with a door in the middle
    const y0 = H - g0, sc = shop[1];
    x.fillStyle = shade(sc, 0.38); x.fillRect(0, y0, W, g0);
    x.fillStyle = hex(sc); x.fillRect(6, y0 + 6, W - 12, 0.8 * PX);
    font(x, 0.52 * PX, '800'); x.fillStyle = '#fff6e2'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(shop[0], W / 2, y0 + 6 + 0.42 * PX);
    const sy = y0 + 1.15 * PX, sh = g0 - 1.15 * PX - 0.42 * PX, dw = 1.0 * PX, bays = [[10, W / 2 - dw / 2 - 8], [W / 2 + dw / 2 + 8, W - 10]];
    for (const [a, b] of bays) {
      const gg = x.createLinearGradient(0, sy, 0, sy + sh); gg.addColorStop(0, '#fff0c2'); gg.addColorStop(1, '#f0bd68'); x.fillStyle = gg; x.fillRect(a, sy, b - a, sh);
      x.fillStyle = 'rgba(120,70,40,.45)'; for (let k = 0; k < 5; k++) { const bx = a + 8 + r() * (b - a - 40), bh = sh * (0.25 + r() * 0.35); x.fillRect(bx, sy + sh - bh, 14 + r() * 22, bh); }   // things on display, as shapes
      x.fillStyle = 'rgba(255,255,255,.28)'; x.beginPath(); x.moveTo(a, sy + sh * 0.7); x.lineTo(a + sh * 0.7, sy); x.lineTo(a + sh * 1.1, sy); x.lineTo(a, sy + sh); x.fill();
      x.strokeStyle = shade(sc, 0.3); x.lineWidth = 4; x.strokeRect(a, sy, b - a, sh);
    }
    x.fillStyle = shade(sc, 0.62); x.fillRect(W / 2 - dw / 2, sy - 4, dw, g0 - 1.15 * PX + 4);
    x.fillStyle = '#ffe2a0'; x.fillRect(W / 2 - dw / 2 + 7, sy + 4, dw - 14, sh * 0.6);
    x.fillStyle = '#e9c46a'; x.fillRect(W / 2 + dw / 2 - 14, sy + sh * 0.72, 5, 12);
  });
}
// one block of buildings along x, fronts at z = bz. Returns a group of a few merged meshes.
export function buildings({ x0, x1, bz, y, seed = 21 }) {
  const g = new THREE.Group(), r = rng(seed), awn = [];
  let bx = x0, n = 0, last = -1;
  while (bx < x1) {
    const w = 5.5 + r() * 4.5, h = 10 + r() * 15, depth = 5;
    let ci = Math.floor(r() * WALLS.length); if (ci === last) ci = (ci + 3) % WALLS.length; last = ci;
    const wall = WALLS[ci], shop = SHOPS[(n + Math.floor(seed)) % SHOPS.length], cx = bx + w / 2;
    const side = mat(new THREE.Color(wall).multiplyScalar(0.86).getHex(), { roughness: 0.9 }), trimM = mat(new THREE.Color(wall).lerp(new THREE.Color(0xffffff), 0.5).getHex(), { roughness: 0.8 }), roofM = mat(0x5b5560, { roughness: 0.95 });
    const front = mat(0xffffff, { map: facade(w - 0.2, h, wall, shop, r), roughness: 0.85 });
    const b = new THREE.Mesh(new THREE.BoxGeometry(w - 0.2, h, depth), [side, side, roofM, side, front, side]); b.position.set(cx, y + h / 2, bz - depth / 2); b.castShadow = b.receiveShadow = true; g.add(b);
    // what sticks out of the wall: cornice, the ledge over the shop, an awning, things on the roof
    g.add(box(w, 0.45, depth + 0.5, trimM, cx, y + h + 0.1, bz - depth / 2 + 0.12), box(w - 0.1, 0.22, 0.3, trimM, cx, y + 3.4, bz + 0.1));
    awn.push({ cx, w: w - 1.4, c: shop[1] });
    if (r() < 0.6) { const t = new THREE.Group(); t.position.set(cx + (r() - 0.5) * (w - 3), y + h + 0.3, bz - 2.4); const wood = mat(0x8a5f3f, { roughness: 0.9 });
      t.add(cyl(0.75, 0.8, 1.5, wood, 14).translateY(1.55)); const cap = new THREE.Mesh(new THREE.ConeGeometry(0.9, 0.6, 14), mat(0x4a4f58, { roughness: 0.8 })); cap.position.y = 2.6; cap.castShadow = true; t.add(cap);
      for (const [lx, lz] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) t.add(box(0.08, 0.85, 0.08, mat(0x33363c), lx, 0.42, lz)); g.add(t); }
    else g.add(box(1.4, 0.7, 1.0, mat(0xb9bdc2, { roughness: 0.6, metalness: 0.4 }), cx - w * 0.2, y + h + 0.65, bz - 2.2), box(0.5, 1.1, 0.5, mat(0x8c6a5a, { roughness: 0.9 }), cx + w * 0.25, y + h + 0.85, bz - 3.2));
    bx += w; n++;
  }
  // striped awnings: a slanted roof and a front valance each
  for (const a of awn) {
    const tex = canvasTex(256, 32, (x, W, H) => { for (let i = 0; i < 16; i++) { x.fillStyle = i % 2 ? '#fff4e0' : hex(a.c); x.fillRect(i * 16, 0, 16, H); } }), m = mat(0xffffff, { map: tex, roughness: 0.8, side: THREE.DoubleSide });
    tex.repeat.set(Math.max(1, Math.round(a.w / 3)), 1); tex.wrapS = THREE.RepeatWrapping;
    const top = box(a.w, 0.06, 1.25, m, a.cx, y + 2.3, bz + 0.55); top.rotation.x = 0.42; g.add(top, box(a.w, 0.26, 0.05, m, a.cx, y + 1.94, bz + 1.12));
  }
  return bake(g);
}

// ---------- trees, lamp posts, small furniture ----------
// a round street tree in a pit with a low iron guard; crown = overlapping low-poly lumps in three greens
export function tree(seed = 1, s = 1) {
  const g = new THREE.Group(), r = rng(seed * 97 + 3), greens = [0x4f9a52, 0x6fb35a, 0x3f8349];
  const trunk = cyl(0.07, 0.13, 2.3, mat(0x6f4c36, { roughness: 0.9 }), 8); trunk.position.y = 1.15; g.add(trunk);
  for (const [a, len] of [[0.5, 0.9], [2.6, 0.8], [4.4, 0.7]]) { const br = cyl(0.03, 0.05, len, mat(0x6f4c36, { roughness: 0.9 }), 6); br.position.set(Math.cos(a) * 0.22, 2.2, Math.sin(a) * 0.22); br.rotation.z = -Math.cos(a) * 0.7; br.rotation.x = Math.sin(a) * 0.7; g.add(br); }
  const lumps = [[0, 3.05, 0, 0.95], [0.55, 2.75, 0.2, 0.68], [-0.55, 2.8, -0.1, 0.7], [0.1, 2.7, -0.55, 0.62], [-0.15, 2.72, 0.55, 0.64], [0.25, 3.55, 0.1, 0.6], [-0.35, 3.4, 0.25, 0.5]];
  lumps.forEach(([x, y, z, rad], i) => { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(rad * (0.92 + r() * 0.16), 1), mat(greens[i % 3], { flatShading: true, roughness: 0.85 })); m.position.set(x, y, z); m.rotation.set(r() * 3, r() * 3, 0); m.castShadow = m.receiveShadow = true; g.add(m); });
  g.add(box(1.3, 0.04, 1.3, mat(0x4a3a30, { roughness: 1 }), 0, 0.02, 0, { cast: false }));
  const iron = mat(0x23282b, { roughness: 0.5, metalness: 0.4 });
  for (const [x, z, w, d] of [[0, 0.65, 1.3, 0.04], [0, -0.65, 1.3, 0.04], [0.65, 0, 0.04, 1.3], [-0.65, 0, 0.04, 1.3]]) g.add(box(w, 0.04, d, iron, x, 0.3, z), box(w, 0.04, d, iron, x, 0.12, z));
  for (const x of [-0.65, 0.65]) for (const z of [-0.65, 0.65]) g.add(box(0.05, 0.36, 0.05, iron, x, 0.18, z));
  g.scale.setScalar(s); return bake(g);
}
// a lamp post with a flared base and a curved arm over the road
export function lampPost() {
  const g = new THREE.Group(), m = mat(0x2c4a3e, { roughness: 0.45, metalness: 0.35 });
  g.add(cyl(0.11, 0.17, 0.5, m, 12).translateY(0.25), cyl(0.055, 0.075, 4.3, m, 10).translateY(2.6));
  const arm = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.035, 6, 12, Math.PI / 2), m); arm.position.set(0, 4.7, -0.75); arm.rotation.y = -Math.PI / 2; arm.castShadow = true; g.add(arm);
  g.add(box(0.2, 0.1, 0.5, m, 0, 5.43, -0.95, { r: 0.04 }));
  const b = bake(g); b.add(box(0.14, 0.04, 0.4, glow(0xfff2cf, 1.3), 0, 5.37, -0.95, { cast: false })); return b;
}
// the yellow cab, as a toy: rounded body, glass all round, roof light, chrome bumpers
export function taxi() {
  const g = new THREE.Group(), Y = mat(0xf7c61a, { roughness: 0.3, metalness: 0.05 }), glass = mat(0x25384d, { roughness: 0.08, metalness: 0.5 }), chrome = mat(0xd8dde2, { roughness: 0.25, metalness: 0.9 }), tyre = mat(0x1b1c1f, { roughness: 0.8 });
  g.add(box(2.9, 0.52, 1.36, Y, 0, 0.6, 0, { r: 0.16 }), box(1.75, 0.5, 1.26, Y, -0.1, 1.05, 0, { r: 0.18 }));
  g.add(box(1.62, 0.34, 1.29, glass, -0.1, 1.07, 0, { r: 0.1 }), box(1.78, 0.36, 1.1, glass, -0.1, 1.07, 0, { r: 0.1 }));
  for (const x of [-0.42, 0.28]) g.add(box(0.07, 0.4, 1.3, Y, x, 1.06, 0));                      // door pillars
  g.add(box(2.5, 0.07, 1.375, mat(0x1b1c1f, { roughness: 0.5 }), 0, 0.62, 0));                   // belt stripe
  g.add(box(0.5, 0.16, 0.26, glow(0xfff3c4, 1.2), -0.1, 1.38, 0, { r: 0.04, cast: false }));     // roof light
  for (const s of [-1, 1]) g.add(box(0.1, 0.13, 1.42, chrome, s * 1.44, 0.42, 0, { r: 0.04 }));
  for (const z of [-0.46, 0.46]) g.add(box(0.05, 0.11, 0.24, glow(0xfff6dc, 1.4), 1.455, 0.66, z, { cast: false }), box(0.05, 0.1, 0.2, glow(0xff3b30, 1.1), -1.455, 0.66, z, { cast: false }));
  for (const [wx, wz] of [[-0.9, 0.6], [0.9, 0.6], [-0.9, -0.6], [0.9, -0.6]]) { const wh = cyl(0.28, 0.28, 0.2, tyre, 16); wh.rotation.x = Math.PI / 2; wh.position.set(wx, 0.28, wz); const hub = cyl(0.13, 0.13, 0.22, chrome, 12); hub.rotation.x = Math.PI / 2; hub.position.copy(wh.position); g.add(wh, hub); }
  return bake(g);
}
// a striped umbrella for the hot dog cart
export function umbrella() {
  const tex = canvasTex(256, 16, (x, W, H) => { for (let i = 0; i < 12; i++) { x.fillStyle = i % 2 ? '#fff4e0' : '#e8452f'; x.fillRect(i * W / 12, 0, W / 12 + 1, H); } });
  const g = new THREE.Group(), top = new THREE.Mesh(new THREE.ConeGeometry(1.35, 0.55, 12, 1, true), mat(0xffffff, { map: tex, side: THREE.DoubleSide, roughness: 0.7 })); top.position.y = 2.42; top.castShadow = true;
  g.add(top, cyl(0.03, 0.03, 1.7, mat(0x3a3d42, { metalness: 0.6, roughness: 0.4 }), 6).translateY(1.6)); return g;
}
// the small things a Manhattan corner has: a blue mailbox, newspaper boxes, a wire bin, a traffic light
export function mailbox() {
  const g = new THREE.Group(), b = mat(0x2b4f9c, { roughness: 0.45 });
  g.add(box(0.5, 0.75, 0.5, b, 0, 0.6, 0, { r: 0.05 })); const top = cyl(0.25, 0.25, 0.5, b, 14); top.rotation.z = Math.PI / 2; top.position.y = 0.97; g.add(top);
  for (const x of [-0.2, 0.2]) for (const z of [-0.2, 0.2]) g.add(box(0.05, 0.25, 0.05, b, x, 0.12, z));
  g.add(box(0.36, 0.05, 0.02, mat(0x16284f), 0, 0.98, 0.255)); return bake(g);
}
export function newsBox(c) {
  const g = new THREE.Group(), m = mat(c, { roughness: 0.5 });
  g.add(box(0.42, 0.62, 0.4, m, 0, 0.72, 0, { r: 0.04 }), box(0.3, 0.34, 0.02, mat(0xe8eef2, { roughness: 0.2 }), 0, 0.78, 0.205), box(0.1, 0.42, 0.1, mat(0x2a2c30), 0, 0.21, 0), box(0.4, 0.04, 0.36, mat(0x2a2c30), 0, 0.02, 0)); return bake(g);
}
export function trafficLight() {
  const g = new THREE.Group(), y = mat(0xe5b019, { roughness: 0.5 }), pole = mat(0x4b5057, { roughness: 0.5, metalness: 0.4 });
  g.add(cyl(0.07, 0.1, 5.2, pole, 10).translateY(2.6)); const arm = cyl(0.05, 0.05, 3.2, pole, 8); arm.rotation.x = Math.PI / 2; arm.position.set(0, 5.1, 1.6); g.add(arm);
  const head = (z, yy) => { g.add(box(0.36, 1.0, 0.3, y, 0, yy, z, { r: 0.05 })); [[0xff4b3e, 0.3, 0.25], [0xffc53d, 0, 0.25], [0x3dff7a, -0.3, 1.5]].forEach(([c, dy, k]) => { const l = new THREE.Mesh(new THREE.CircleGeometry(0.1, 14), glow(c, k)); l.position.set(0.185, yy + dy, z); l.rotation.y = Math.PI / 2; g.add(l); }); };
  head(3.0, 4.55); head(0.0, 3.4);
  g.add(box(0.34, 0.34, 0.22, mat(0x1d1e21, { roughness: 0.5 }), 0, 2.6, 0.2)); const walk = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.24), glow(0xf2f2f2, 1.1)); walk.position.set(0, 2.6, 0.32); g.add(walk);
  return g;
}
