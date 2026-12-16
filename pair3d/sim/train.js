// An R160-style car: smooth stainless body, black-framed windows, 4 door pairs a side,
// LED route signs, and a real interior (benches, poles, ceiling lights, strip map) you can see and walk into.
// Cars run along x; the floor of the car is at local y = 0 (platform height).
import * as THREE from 'three';
import { mat, metal, glow, box, cyl, canvasTex, font, drawBullet, HELV, instanced, bake, speckle, poster } from './kit.js';
import { tween, onTick, clock, ease } from './core.js';

export const CAR = { L: 16, W: 2.7, H: 2.95, floor: 0, bottom: -0.42 };
const DOORS = [-5.9, -2.0, 2.0, 5.9];           // door centres along the car
const DW = 1.34, DH = 2.0;                       // door opening

const brushed = canvasTex(512, 64, (x, w, h) => {
  x.fillStyle = '#dfe3e7'; x.fillRect(0, 0, w, h);
  for (let i = 0; i < 90; i++) { x.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '90,98,108'},${0.03 + Math.random() * 0.04})`; x.fillRect(0, Math.random() * h, w, 1); }
}, { repeat: [2, 2] });
const M = {
  steel: new THREE.MeshStandardMaterial({ color: 0xf2f4f6, map: brushed, metalness: 0.5, roughness: 0.34 }),
  stripe: mat(0xf6c21a, { roughness: 0.4 }),
  steelDark: metal(0x8d939a, 0.4),
  black: mat(0x18191c, { roughness: 0.45 }),
  glass: new THREE.MeshStandardMaterial({ color: 0x1a2430, transparent: true, opacity: 0.32, roughness: 0.05, metalness: 0.2, depthWrite: false }),
  floor: mat(0x8c8f93, { roughness: 0.9 }),
  wallIn: mat(0xe9eaec, { roughness: 0.55 }),
  seat: mat(0x51729c, { roughness: 0.45 }),
  seat2: mat(0x45638a, { roughness: 0.45 }),
  pole: metal(0xeef0f2, 0.18),
  bogie: mat(0x2a2b2e, { roughness: 0.8 }),
  ceilLight: glow(0xfff4dc, 1.05),
  floorIn: mat(0xffffff, { map: speckle('#4a4f58', [10, 2], 2400, 23, ['rgba(255,255,255,.14)', 'rgba(0,0,0,.12)', 'rgba(140,170,200,.12)']), roughness: 0.8 }),
  warn: mat(0xf2c21a, { roughness: 0.6 }),
  vent: mat(0x9aa0a6, { roughness: 0.5, metalness: 0.4 }),
  seatPad: mat(0x6f95c6, { roughness: 0.5 }),
};

// ad cards above the windows: wide posters, shared by every car
const adMats = [];
const adMat = i => (adMats[i % 6] ||= new THREE.MeshStandardMaterial({ map: poster(i % 6, 320, 64), roughness: 0.6 }));

function ledTex(route, dest, sub, w = 512, h = 128) {
  return canvasTex(w, h, (x, W, H) => {
    x.fillStyle = '#0b0b0c'; x.fillRect(0, 0, W, H);
    drawBullet(x, H * 0.5, H * 0.5, H * 0.36, route);
    font(x, H * 0.32, 'bold'); x.fillStyle = '#ffb347'; x.textBaseline = 'middle'; x.textAlign = 'left'; x.fillText(dest, H * 0.98, H * (sub ? 0.36 : 0.5));
    if (sub) { font(x, H * 0.22, '600'); x.fillStyle = '#d68a2c'; x.fillText(sub, H * 0.98, H * 0.72); }
    // LED dot mask
    x.fillStyle = 'rgba(0,0,0,.35)'; for (let i = 0; i < W; i += 4) x.fillRect(i, 0, 1, H); for (let j = 0; j < H; j += 4) x.fillRect(0, j, W, 1);
  });
}
// a strip map above the doors: the stops of this run, with the next stop lit
export function stripMapTex(stops, next) {
  return canvasTex(1024, 96, (x, W, H) => {
    x.fillStyle = '#f7f7f5'; x.fillRect(0, 0, W, H); x.fillStyle = '#fccc0a'; x.fillRect(40, 40, W - 80, 10);
    stops.forEach((s, i) => {
      const cx = 60 + i * (W - 120) / (stops.length - 1);
      x.fillStyle = s.skip ? '#111' : '#fff'; x.strokeStyle = '#111'; x.lineWidth = 3; x.beginPath(); x.arc(cx, 45, s.skip ? 6 : 11, 0, 7); x.fill(); if (!s.skip) x.stroke();
      if (i === next) { x.fillStyle = '#e8352e'; x.beginPath(); x.arc(cx, 45, 7, 0, 7); x.fill(); }
      font(x, 17, i === next ? 'bold' : '600'); x.fillStyle = s.skip ? '#888' : '#111'; x.textAlign = 'center'; x.fillText(s.name, cx, 82);
    });
  });
}

function car(route, dest, sub, { cab = false, tail = false, stops } = {}) {
  const g = new THREE.Group(); const { L, W, H, bottom } = CAR, hw = W / 2;
  // --- side walls built in strips so the door openings and windows are real holes ---
  const xs = []; // [x0,x1,type]
  const edges = [-L / 2, ...DOORS.flatMap(d => [d - DW / 2, d + DW / 2]), L / 2];
  for (let i = 0; i < edges.length - 1; i++) xs.push([edges[i], edges[i + 1], i % 2 ? 'door' : 'wall']);
  for (const s of [-1, 1]) {
    const z = s * hw;
    for (const [a, b, t] of xs) {
      const w = b - a, cx = (a + b) / 2;
      if (t === 'wall') {
        g.add(box(w, 0.42 - bottom + 0.48, 0.06, M.steel, cx, (bottom + 0.9) / 2, z, { cast: true }));     // below windows
        g.add(box(w, H - 2.05, 0.06, M.steel, cx, (2.05 + H) / 2, z));                                       // above windows
        g.add(box(w, 0.09, 0.075, M.stripe, cx, 0.78, z), box(w, 0.03, 0.075, M.steelDark, cx, 0.3, z));     // the line's colour as a belt, and a rub rail
        // window: black frame + glass. Beside each door a solid panel is the pocket the open leaf slides over,
        // so an open door never shows through the glass.
        const pa = a > -L / 2 + 0.01 ? DW / 2 : 0.1, pb = b < L / 2 - 0.01 ? DW / 2 : 0.1, g0 = a + pa, g1 = b - pb;
        if (pa > 0.1) g.add(box(pa, 1.19, 0.06, M.steel, a + pa / 2, 1.48, z));
        if (pb > 0.1) g.add(box(pb, 1.19, 0.06, M.steel, b - pb / 2, 1.48, z));
        if (g1 - g0 > 0.25) {
          g.add(box(g1 - g0, 1.12, 0.02, M.glass, (g0 + g1) / 2, 1.48, z));
          g.add(box(g1 - g0 + 0.08, 0.08, 0.07, M.black, (g0 + g1) / 2, 0.92, z), box(g1 - g0 + 0.08, 0.08, 0.07, M.black, (g0 + g1) / 2, 2.03, z));
          g.add(box(0.1, 1.19, 0.07, M.steel, g0 - 0.05, 1.48, z), box(0.1, 1.19, 0.07, M.steel, g1 + 0.05, 1.48, z));
        } else g.add(box(g1 - g0 + 0.2, 1.19, 0.06, M.steel, (g0 + g1) / 2, 1.48, z));
      } else {
        g.add(box(w + 0.02, H - DH, 0.06, M.steel, cx, (DH + H) / 2, z));                                   // header over the door
        g.add(box(w, -bottom, 0.06, M.steel, cx, bottom / 2, z));                                             // step below the sill
        g.add(box(w + 0.04, 0.04, 0.12, M.steelDark, cx, 0.0, z));                                            // threshold
      }
    }
  }
  // a big route bullet at each end of the side, like a toy train
  { const bt = canvasTex(128, 128, (x, w, h) => { x.clearRect(0, 0, w, h); drawBullet(x, w / 2, h / 2, w * 0.47, route); }), bm = new THREE.MeshBasicMaterial({ map: bt, transparent: true, toneMapped: false, color: 0xe6e6e6 });
    for (const s of [-1, 1]) for (const e of [-1, 1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), bm); p.position.set(e * (L / 2 - 0.42), 1.5, s * (hw + 0.036)); p.rotation.y = s > 0 ? 0 : Math.PI; g.add(p); } }
  // roof and floor
  g.add(box(L, 0.1, W - 0.02, M.steel, 0, H + 0.02, 0));
  g.add(box(L - 0.4, 0.14, W - 0.5, M.steelDark, 0, H + 0.12, 0));
  g.add(box(L, 0.12, W - 0.05, M.floor, 0, -0.06, 0, { cast: false }));
  const skirt = box(L, 0.3, W - 0.2, M.bogie, 0, bottom - 0.12, 0); g.add(skirt);
  // bogies and wheels
  for (const bx of [-L / 2 + 2.6, L / 2 - 2.6]) {
    g.add(box(2.4, 0.35, W - 0.6, M.bogie, bx, bottom - 0.42, 0));
    for (const wx of [-0.75, 0.75]) for (const s of [-1, 1]) { const wh = cyl(0.36, 0.36, 0.12, M.steelDark, 18); wh.rotation.x = Math.PI / 2; wh.position.set(bx + wx, bottom - 0.55, s * 0.72); g.add(wh); }
  }
  // --- doors: two leaves per opening on each side, slid open by openDoors() ---
  const leaves = [];
  const leafGeo = new THREE.BoxGeometry(DW / 2, DH, 0.05);
  for (const s of [-1, 1]) for (const d of DOORS) for (const k of [-1, 1]) {
    const leaf = new THREE.Group(); leaf.position.set(d + k * DW / 4, DH / 2, s * (hw - 0.01));
    const panel = new THREE.Mesh(leafGeo, M.steel); panel.castShadow = true; leaf.add(panel);
    const win = box(DW / 2 - 0.16, 0.85, 0.06, M.glass, -k * 0.0, 0.42, 0); leaf.add(win);
    leaf.add(box(DW / 2 - 0.1, 0.05, 0.07, M.black, 0, 0.88, 0), box(DW / 2 - 0.1, 0.05, 0.07, M.black, 0, -0.04, 0));
    leaf.add(box(0.03, DH, 0.07, M.black, -k * (DW / 4 - 0.015), 0, 0));   // rubber edge where leaves meet
    leaf.userData = { x0: leaf.position.x, k, side: s };
    g.add(leaf); leaves.push(leaf);
  }
  // side LED signs, one each side near the middle
  const led = ledTex(route, dest, sub);
  for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 0.31), new THREE.MeshBasicMaterial({ map: led, toneMapped: false })); p.position.set(0, 2.47, s * (hw + 0.035)); p.rotation.y = s > 0 ? 0 : Math.PI; g.add(p); }
  // --- interior ---
  const inner = new THREE.Group(); g.add(inner);
  inner.add(box(L - 0.1, 0.02, W - 0.14, M.floorIn, 0, 0.01, 0, { cast: false }));
  for (const d of DOORS) for (const s of [-1, 1]) inner.add(box(DW, 0.012, 0.16, M.warn, d, 0.026, s * (hw - 0.15), { cast: false }));   // yellow strip at each doorway
  inner.add(box(L - 0.8, 0.03, 0.5, M.vent, 0, H - 0.09, 0, { cast: false }));                                                          // ceiling vent down the middle
  const ceil = box(L - 0.1, 0.06, W - 0.14, M.wallIn, 0, H - 0.05, 0, { cast: false }); inner.add(ceil);
  for (const s of [-1, 1]) { const strip = box(L - 0.6, 0.05, 0.22, M.ceilLight, 0, H - 0.1, s * 0.62, { cast: false }); inner.add(strip); }
  // inner lining over the steel, so the inside reads white, not brushed metal
  for (const s of [-1, 1]) for (const [a, b, ty] of xs) { const w = b - a, cx = (a + b) / 2; inner.add(box(w, H - 2.05, 0.02, M.wallIn, cx, (2.05 + H) / 2, s * (hw - 0.045), { cast: false })); if (ty === 'wall') inner.add(box(w, 0.9, 0.02, M.wallIn, cx, 0.45, s * (hw - 0.045), { cast: false }), box(0.1, 1.19, 0.02, M.wallIn, a + 0.05, 1.48, s * (hw - 0.045), { cast: false }), box(0.1, 1.19, 0.02, M.wallIn, b - 0.05, 1.48, s * (hw - 0.045), { cast: false })); }
  // longitudinal benches between the doors, and the end benches
  const benchX = [[-L / 2 + 0.25, DOORS[0] - DW / 2 - 0.05], [DOORS[0] + DW / 2 + 0.05, DOORS[1] - DW / 2 - 0.05], [DOORS[1] + DW / 2 + 0.05, DOORS[2] - DW / 2 - 0.05], [DOORS[2] + DW / 2 + 0.05, DOORS[3] - DW / 2 - 0.05], [DOORS[3] + DW / 2 + 0.05, L / 2 - 0.25]];
  for (const s of [-1, 1]) for (const [a, b] of benchX) {
    const w = b - a, cx = (a + b) / 2, z = s * (hw - 0.3);
    inner.add(box(w, 0.1, 0.48, M.seat, cx, 0.5, z, { r: 0.03 }), box(w, 0.55, 0.08, M.seat2, cx, 0.82, s * (hw - 0.08), { r: 0.03 }));
    // seat places: a lighter pad each, and steel end panels with a rail, like the real benches
    { const n = Math.max(1, Math.round(w / 0.5)), pw = w / n; for (let k = 0; k < n; k++) inner.add(box(pw - 0.07, 0.03, 0.36, M.seatPad, a + pw * (k + 0.5), 0.56, z + s * 0.02, { cast: false }), box(pw - 0.07, 0.36, 0.03, M.seatPad, a + pw * (k + 0.5), 0.84, s * (hw - 0.125), { cast: false })); }
    if (w > 1) for (const ex of [a - 0.02, b + 0.02]) inner.add(box(0.03, 0.56, 0.5, M.steel, ex, 0.76, z, { cast: false }));
    inner.add(box(w, 0.45, 0.4, mat(0xb8bcc1, { roughness: 0.5 }), cx, 0.22, s * (hw - 0.26), { cast: false }));
  }
  // stainless poles at the doors and a ceiling grab rail
  const poleGeo = new THREE.CylinderGeometry(0.025, 0.025, H, 10);
  const poles = []; for (const d of DOORS) for (const s of [-1, 1]) poles.push({ p: [d, H / 2, s * 0.42] });
  for (const [a, b] of benchX) poles.push({ p: [(a + b) / 2, H / 2, 0] });
  inner.add(instanced(poleGeo, M.pole, poles));
  for (const s of [-1, 1]) { const rail = cyl(0.022, 0.022, L - 0.6, M.pole, 8); rail.rotation.z = Math.PI / 2; rail.position.set(0, H - 0.42, s * 0.75); inner.add(rail); }
  // ad cards above the windows and a strip map above each door
  const ads = [0xf2a541, 0x6cc3b9, 0xe86a5d, 0x8a7fd1, 0x9cc46a, 0xf3d36b];
  let ai = 0;
  for (const s of [-1, 1]) for (const [a, b] of benchX) { const w = b - a; if (w < 1) continue; const ad = box(Math.min(1.6, w - 0.3), 0.32, 0.02, adMat(ai++), (a + b) / 2, 2.38, s * (hw - 0.05), { cast: false }); inner.add(ad); }
  const sm = stops ? stripMapTex(stops.list, stops.next) : null;
  g.userData.stripMats = [];
  if (sm) for (const s of [-1, 1]) for (const d of DOORS) { const mm = new THREE.MeshBasicMaterial({ map: sm, toneMapped: false }); const p = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.13), mm); p.position.set(d, 2.2, s * (hw - 0.06)); p.rotation.y = s > 0 ? Math.PI : 0; inner.add(p); g.userData.stripMats.push(mm); }
  // interior light so the inside reads through the windows
  const pl = new THREE.PointLight(0xfff1d6, 3.2, 9, 1.6); pl.position.set(0, H - 0.5, 0); inner.add(pl);
  // --- ends: a cab with headlights and a destination sign, or a gangway ---
  for (const e of [-1, 1]) {
    const isCab = (e > 0 && cab) || (e < 0 && tail);
    const endWall = new THREE.Group(); endWall.position.x = e * L / 2; g.add(endWall);
    endWall.add(box(0.08, H - bottom, W, isCab ? M.steel : M.wallIn, 0, (H + bottom) / 2, 0));
    if (isCab) {
      endWall.add(box(0.1, 1.0, 0.75, M.glass, e * 0.02, 1.55, -0.62), box(0.1, 1.0, 0.75, M.glass, e * 0.02, 1.55, 0.62));
      endWall.add(box(0.1, 1.7, 0.62, M.black, e * 0.02, 1.0, 0));                           // storm door
      const dst = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.25), new THREE.MeshBasicMaterial({ map: ledTex(route, '', null, 128, 64), toneMapped: false }));
      dst.position.set(e * 0.07, 2.25, -0.62); dst.rotation.y = e * Math.PI / 2; endWall.add(dst);
      const dst2 = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.22), new THREE.MeshBasicMaterial({ map: led, toneMapped: false })); dst2.position.set(e * 0.07, 2.25, 0.58); dst2.rotation.y = e * Math.PI / 2; endWall.add(dst2);
      for (const s of [-1, 1]) { const hl = new THREE.Mesh(new THREE.CircleGeometry(0.1, 16), e > 0 ? glow(0xfff6dc, 1.6) : glow(0xff3020, 1.2)); hl.position.set(e * 0.07, 0.2, s * 0.85); hl.rotation.y = e * Math.PI / 2; endWall.add(hl); }
    } else {
      endWall.add(box(0.12, 2.2, 1.1, mat(0x26272a, { roughness: 0.9 }), e * 0.1, 1.1, 0));   // gangway bellows
    }
  }
  g.userData.leaves = leaves;
  return bake(g, o => leaves.includes(o));   // the doors move, the rest is one mesh per material
}

// a train of n cars; position the group at the train's centre line, floor at platform height
export function train({ route = 'Q', dest = 'Coney Island', sub = 'Express', cars = 5, stops } = {}) {
  const g = new THREE.Group(); const gap = 0.32, step = CAR.L + gap;
  const list = [];
  for (let i = 0; i < cars; i++) {
    const c = car(route, dest, sub, { cab: i === cars - 1, tail: i === 0, stops }); c.position.x = (i - (cars - 1) / 2) * step; g.add(c); list.push(c);
  }
  const head = new THREE.SpotLight(0xfff2cc, 40, 30, 0.42, 0.7, 1.4); head.position.set(((cars - 1) / 2) * step + CAR.L / 2 + 0.3, 0.6, 0); head.target.position.set(head.position.x + 10, -0.8, 0); g.add(head, head.target);
  g.userData = { isTrain: true, cars: list, length: cars * step - gap, step, head };
  return g;
}
// world x of a door centre: car i (0 = tail), door j (0..3)
export const doorX = (t, i, j) => t.position.x + t.userData.cars[i].position.x + DOORS[j];
// open/close the doors on one side (s = -1 or +1 along z, in the train's own space)
export function doors(t, s, open, sec = 1.6) {
  const leaves = t.userData.cars.flatMap(c => c.userData.leaves).filter(l => l.userData.side === s);
  return tween(sec, k => leaves.forEach(l => { const u = l.userData; l.position.x = u.x0 + u.k * (open ? k : 1 - k) * (DW / 2 - 0.04); l.position.z = u.side * (CAR.W / 2 - 0.01 + (open ? Math.min(1, k * 4) : Math.min(1, (1 - k) * 4)) * 0.08); }), ease);   // out of the wall plane first, then along the outside of the pocket
}
// realistic stopping: constant deceleration from speed v0 so it stops exactly at x1
export function arrive(t, x1, sec = 6) {
  const x0 = t.position.x;
  return tween(sec, k => (t.position.x = x0 + (x1 - x0) * (1 - (1 - k) * (1 - k))), k => k);
}
export function depart(t, dist, sec = 6) {
  const x0 = t.position.x;
  return tween(sec, k => (t.position.x = x0 + dist * k * k), k => k);
}
