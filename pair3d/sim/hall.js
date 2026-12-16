// A transfer hall: the tiled room between two lines where riders change trains. Five ways out (left wall, three in
// the far wall with the exit stairs in the middle, right wall), each under its own hanging sign. Nothing on screen
// says which way is right: the pair reads the signs and walks.
import * as THREE from 'three';
import { mat, glow, box, canvasTex, font, sign, signRow, subwayTile, speckle, rng, instanced } from './kit.js';
import { person } from './people.js';

export const HALL = { x0: -8, x1: 8, z0: -6.6, z1: 6.5, h: 3.6, side: -1.6 };
const Z0 = HALL.z0;
// where each slot opens: mouth = the spot just in front of it, deep = inside the passage (out of sight)
const SLOT = [
  { mouth: [-6.4, HALL.side], deep: [-12, HALL.side], sign: [-5.6, 2.6, 1.0], arrow: 'left' },
  { mouth: [-4.7, Z0 + 1.6], deep: [-4.7, Z0 - 5], sign: [-3.8, 3.0, Z0 + 0.8], arrow: 'up' },
  { mouth: [0.1, Z0 + 1.8], deep: [0.1, Z0 - 4.5], sign: [0.1, 3.0, Z0 + 1.0], arrow: 'up', stairs: true },
  { mouth: [4.9, Z0 + 1.6], deep: [4.9, Z0 - 5], sign: [3.8, 3.0, Z0 + 0.8], arrow: 'up' },
  { mouth: [6.4, HALL.side], deep: [12, HALL.side], sign: [5.6, 2.6, 1.0], arrow: 'right' },
];
export const SLOTS = {
  ts1: { seven: 0, shuttle: 1, exit: 2, nqrw: 3, ace: 4 },
  gc: { flushing: 0, shuttle: 1, exit: 2, mn: 3, seven: 4 },
  tsS: { red: 0, ace: 1, exit: 2, nqrw: 4 },
  bp: { seven: 0, up: 1, exit: 2, down: 3 },
};

export function buildHall(def) {
  const sc = new THREE.Scene(); sc.userData.near = 0.1;
  sc.background = new THREE.Color(0x15171c);
  sc.add(new THREE.HemisphereLight(0xfff6e8, 0x4a4238, 1.25));
  const key = new THREE.DirectionalLight(0xfff0dc, 1.1); key.position.set(3, 12, 8); key.target.position.set(0, 0, -2);
  key.castShadow = true; key.shadow.mapSize.set(1024, 1024); Object.assign(key.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 30 }); key.shadow.bias = -0.0008; key.shadow.normalBias = 0.03;
  sc.add(key, key.target);
  const G = new THREE.Group(); sc.add(G);
  const { x0, x1, z0, z1, h } = HALL, band = def.band;
  const tile = mat(0xffffff, { map: subwayTile([10, 2.4]), roughness: 0.32 });
  const tileS = mat(0xffffff, { map: subwayTile([2.4, 2.4]), roughness: 0.32 });
  const bandM = mat(band, { roughness: 0.4 }), trim = mat(0xc49a3c, { roughness: 0.45, metalness: 0.2 });
  const floor = mat(0xffffff, { map: speckle('#a9a49a', [6, 6], 2600, 11), roughness: 0.8 });
  const ceil = mat(0x80848a, { roughness: 0.9 }), dark = mat(0x0e1013, { roughness: 1 }), steel = mat(0x2e4a5c, { roughness: 0.55, metalness: 0.3 });
  const W = x1 - x0, D = z1 - z0;
  G.add(box(W + 0.4, 0.2, D, floor, 0, -0.1, (z0 + z1) / 2, { cast: false }));
  G.add(box(W + 0.4, 0.2, D, ceil, 0, h + 0.1, (z0 + z1) / 2, { cast: false }));
  // walls with openings: a wall is a run of panels between the gaps
  const wallX = (x, gaps) => { let a = z0; for (const [g0, g1] of [...gaps, [z1, z1]]) { if (g0 > a) G.add(box(0.2, h, g0 - a, tile, x, h / 2, (a + g0) / 2, { cast: false })); a = g1; } };
  const wallZ = (z, gaps) => { let a = x0; for (const [g0, g1] of [...gaps, [x1, x1]]) { if (g0 > a) G.add(box(g0 - a, h, 0.2, tile, (a + g0) / 2, h / 2, z, { cast: false })); a = g1; } };
  const SL = def.slots || SLOTS[def.key], used = Object.values(SL);
  const side = s => (used.includes(s) ? [[HALL.side - 1.5, HALL.side + 1.5]] : []);
  wallX(x0, side(0)); wallX(x1, side(4));
  wallZ(z0, [1, 2, 3].filter(s => used.includes(s)).map(s => [SLOT[s].mouth[0] - 1.5, SLOT[s].mouth[0] + 1.5]));
  // above each opening the wall carries on to the ceiling
  for (const s of used) {
    const S = SLOT[s];
    if (s === 0 || s === 4) G.add(box(0.2, h - 2.6, 3, tile, s ? x1 : x0, 2.6 + (h - 2.6) / 2, HALL.side, { cast: false }));
    else G.add(box(3, h - 2.6, 0.2, tile, S.mouth[0], 2.6 + (h - 2.6) / 2, z0, { cast: false }));
  }
  // the coloured band and gold trim along every wall, the station name in it now and then
  for (const [w, d, x, z] of [[0.04, D, x0 + 0.11, (z0 + z1) / 2], [0.04, D, x1 - 0.11, (z0 + z1) / 2], [W, 0.04, 0, z0 + 0.11]]) {
    G.add(box(w, 0.34, d, bandM, x, 2.35, z, { cast: false }), box(w, 0.04, d, trim, x, 2.15, z, { cast: false }), box(w, 0.04, d, trim, x, 2.55, z, { cast: false }));
  }
  const plate = canvasTex(1024, 160, (x, w, hh) => { x.fillStyle = '#f1ece0'; x.fillRect(0, 0, w, hh); x.strokeStyle = '#c49a3c'; x.lineWidth = 10; x.strokeRect(8, 8, w - 16, hh - 16); font(x, 92, 'bold', 'Georgia, serif'); x.fillStyle = typeof band === 'number' ? '#' + band.toString(16).padStart(6, '0') : band; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(def.mosaic, w / 2, hh / 2 + 4); });
  for (const [x, z, ry] of [[x0 + 0.12, 3.4, Math.PI / 2], [x1 - 0.12, 3.4, -Math.PI / 2]]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.4), new THREE.MeshStandardMaterial({ map: plate, roughness: 0.5 })); m.position.set(x, 1.55, z); m.rotation.y = ry; G.add(m); }
  // passages behind the openings: a short dim tunnel, lit at the far end, so each way looks like it goes somewhere
  for (const s of used) {
    const S = SLOT[s], along = s === 0 || s === 4 ? 'x' : 'z', dir = s === 0 ? -1 : s === 4 ? 1 : -1;
    const len = 5.5, cx = along === 'x' ? S.mouth[0] + dir * (len / 2 + 1.6) : S.mouth[0], cz = along === 'z' ? z0 - len / 2 : S.mouth[1];
    const w = 3, pw = along === 'x' ? [len, w] : [w, len];
    G.add(box(pw[0], 0.2, pw[1], floor, cx, -0.1, cz, { cast: false }));
    if (S.stairs) {   // the exit: stairs going up toward daylight
      for (let i = 0; i < 14; i++) G.add(box(3, 0.19, 0.32, tileS, cx, i * 0.19 + 0.095, z0 - 0.3 - i * 0.32, { cast: false }));
      G.add(box(3, 0.05, 3, glow(0xfff4d8, 1.6), cx, 2.75, z0 - 5.2, { cast: false }));
      for (const dx of [-1.55, 1.55]) G.add(box(0.12, 3.4, len, tile, cx + dx, 1.7, cz, { cast: false }));
      G.add(box(3.2, 0.2, len, ceil, cx, 3.5, cz - 0.5, { cast: false }));
      continue;
    }
    G.add(box(pw[0], 0.2, pw[1], ceil, cx, 2.7, cz, { cast: false }));
    for (const off of [-1, 1]) G.add(along === 'x' ? box(len, 2.6, 0.12, tile, cx, 1.3, cz + off * 1.55, { cast: false }) : box(0.12, 2.6, len, tile, cx + off * 1.55, 1.3, cz, { cast: false }));
    const endX = along === 'x' ? S.mouth[0] + dir * (len + 1.6) : cx, endZ = along === 'z' ? z0 - len : cz;
    G.add(along === 'x' ? box(0.12, 2.6, 3, tile, endX, 1.3, endZ, { cast: false }) : box(3, 2.6, 0.12, tile, endX, 1.3, endZ, { cast: false }));
    const tube = []; for (let k = 1; k < 5; k++) tube.push({ p: along === 'x' ? [S.mouth[0] + dir * (k * 1.3 + 1.2), 2.58, cz] : [cx, 2.58, z0 - k * 1.3], r: along === 'x' ? [0, Math.PI / 2, 0] : [0, 0, 0] });
    G.add(instanced(new THREE.BoxGeometry(0.12, 0.05, 1.1), glow(0xf3f6ff, 1.3), tube, { cast: false }));
  }
  // fluorescent tubes and two rows of painted steel columns
  const tubes = []; for (let x = -4.5; x <= 4.5; x += 3) for (let z = -5; z <= 5.5; z += 2.6) tubes.push({ p: [x, h - 0.03, z] });
  G.add(instanced(new THREE.BoxGeometry(0.12, 0.04, 1.4), glow(0xf3f6ff, 0.8), tubes, { cast: false }));
  const cols = []; for (const x of [-6.6, 6.6]) for (const z of [-4.4, 2.6]) cols.push({ p: [x, h / 2, z] });   // along the walls, clear of the signs
  G.add(instanced(new THREE.BoxGeometry(0.32, h, 0.32), steel, cols));
  // a bench, trash cans and a map frame, so it reads as a real passage and not a set
  G.add(box(2.2, 0.08, 0.5, mat(0x8a6a48, { roughness: 0.6 }), -6.9, 0.48, 4.2), box(0.08, 0.48, 0.4, dark, -7.9, 0.24, 4.2), box(0.08, 0.48, 0.4, dark, -5.9, 0.24, 4.2));
  G.add(box(0.55, 0.9, 0.55, mat(0x2c5d3f, { roughness: 0.5 }), 7.2, 0.45, 4.8), box(0.55, 0.9, 0.55, mat(0x2c5d3f, { roughness: 0.5 }), -7.3, 0.45, -5.8));
  const mapT = canvasTex(512, 384, (x, w, hh) => { x.fillStyle = '#f4f1e8'; x.fillRect(0, 0, w, hh); x.lineWidth = 10; [['#fccc0a', 160], ['#ee352e', 120], ['#0039a6', 80], ['#00933c', 380], ['#b933ad', 0]].forEach(([c, xx], i) => { x.strokeStyle = c; x.beginPath(); if (i === 4) { x.moveTo(40, 200); x.lineTo(470, 200); } else { x.moveTo(xx, 20); x.lineTo(xx + (i === 0 ? 40 : 0), 364); } x.stroke(); }); x.fillStyle = '#222'; font(x, 22); x.fillText('Subway map', 24, 40); });
  const mapM = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.05), new THREE.MeshStandardMaterial({ map: mapT, roughness: 0.6 })); mapM.position.set(x1 - 0.12, 1.5, 4.6); mapM.rotation.y = -Math.PI / 2; G.add(mapM);

  // the signs: one hanging over each way, facing the people coming in
  const hot = [], ways = {};
  for (const w of def.ways) {
    const s = SL[w.id], S = SLOT[s];
    const items = [{ arrow: S.arrow }, ...(w.routes || []).map(b => ({ b })), w.exit ? 'Exit' : '', { gap: 6 }].filter(Boolean);
    const sg = sign(1200, 240, (x, W2, H2) => { signRow(x, items, 34, 92, 80); font(x, 60, '600'); x.fillStyle = '#e4e4e4'; x.textAlign = 'left'; x.fillText(w.exit ? w.text.replace(/^Exit · /, '') : w.text, 40, 190, 1120); }, { scale: 1 / 380 });
    sg.position.set(...S.sign); G.add(sg);
    for (const dx of [-1.4, 1.4]) G.add(box(0.03, h - S.sign[1] - 0.37, 0.03, dark, S.sign[0] + dx, (h + S.sign[1] + 0.37) / 2, S.sign[2]));
    const camZ = S.sign[2] + 4.4;
    hot.push({ key: 'w_' + w.id, mesh: sg, name: 'Sign', label: `Sign · <b>${(w.routes || []).join(' ')} ${w.text}</b>`, shot: { pos: [S.sign[0] * 0.8, 1.9, camZ], look: [S.sign[0], S.sign[1] - 0.1, S.sign[2]], fov: 34 } });
    ways[w.id] = { ...S, sg };
  }
  // the shuttle notice: yellow board on a stand at the shuttle passage, shown when the shuttle is out
  let notice = null;
  const nAt = def.noticeAt || 'shuttle', nTx = def.noticeText || { lines: ['No', 'S Shuttle', 'today'], sub: ['Take the 7 to', 'Times Sq–42 St'], label: 'no shuttle today' };
  if (ways[nAt]) {
    const S = ways[nAt], t = canvasTex(512, 640, (x, w, hh) => { x.fillStyle = '#ffd200'; x.fillRect(0, 0, w, hh); x.fillStyle = '#111'; x.fillRect(0, 0, w, 90); font(x, 54); x.fillStyle = '#ffd200'; x.textAlign = 'center'; x.fillText('SERVICE CHANGE', w / 2, 62); x.fillStyle = '#111'; font(x, 64); nTx.lines.forEach((l, i) => x.fillText(l, w / 2, 210 + i * 86)); font(x, 38, '600'); nTx.sub.forEach((l, i) => x.fillText(l, w / 2, 490 + i * 52)); });
    notice = new THREE.Group(); notice.position.set(S.mouth[0] + 0.9, 0, S.mouth[1] + 0.6); G.add(notice);
    notice.add(box(0.06, 1.0, 0.06, dark, 0, 0.5, 0), box(0.85, 1.06, 0.05, dark, 0, 1.45, 0));
    const f = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 1.0), new THREE.MeshBasicMaterial({ map: t, toneMapped: false, color: 0xe6e6e6 })); f.position.set(0, 1.45, 0.03); notice.add(f);
    hot.push({ key: 'notice', mesh: notice, name: 'Notice', label: `<b>Service change</b> · ${nTx.label}`, shot: { pos: [S.mouth[0] + 0.9, 1.6, S.mouth[1] + 3.2], look: [S.mouth[0] + 0.9, 1.45, S.mouth[1] + 0.6], fov: 28 } });
    notice.visible = false;
  }
  // riders crossing the hall
  const extras = [], pr = rng(70 + def.key.length);
  const coats = [0x6a8caf, 0x9c6b5a, 0x5b7a5e, 0xb48a4a, 0x7d6aa3, 0xc06b8a, 0x4f6d7a, 0xd39b52];
  for (let i = 0; i < 9; i++) { const p = person({ jacket: coats[i % 8], hair: [0x2a221e, 0x6b4a2b, 0x1b1716][i % 3], bag: pr() < 0.5, height: 0.95 + pr() * 0.12, hat: pr() < 0.15 ? 0xd0443e : null }); p.position.set(-6 + pr() * 12, 0, -5 + pr() * 9); p.rotation.y = pr() * 6.28; G.add(p); extras.push(p); }
  const lights = [];
  for (const [x, z] of [[-4, -3], [4, -3], [0, 4]]) { const p = new THREE.PointLight(0xfff2de, 6, 14, 1.4); p.position.set(x, h - 0.5, z); G.add(p); lights.push(p); }
  const U = { hot, extras, ways, notice, lights };
  G.userData = U; sc.userData.U = U; sc.userData.ST = G; sc.userData.people = extras;
  sc.userData.SHOT = {
    hallIn: { pos: [0.3, 2.25, 10.2], look: [0, 1.3, -3], fov: 48, explore: { minDist: 2, maxDist: 12, maxPolar: 1.62, box: [[-7.5, 0.2, -7.5], [7.5, 3.3, 7]], cam: [[-7.6, 0.6, -7.6], [7.6, 3.4, 11]] } },
    hallWalk: { pos: [2.4, 2.4, 9.8], look: [0, 1.3, 0.5], fov: 48 },
  };
  return sc;
}
