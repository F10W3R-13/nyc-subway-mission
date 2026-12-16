// Times Sq–42 St as a cutaway diorama, like a model cut open along the street:
// street level on top, the mezzanine with the turnstiles in the middle, and the four-track
// Broadway line platforms at the bottom (downtown island in front, uptown island behind the columns).
// x runs along the tracks, z goes from the cut face (+z, the camera side) to the back wall, y is up.
import * as THREE from 'three';
import { mat, metal, glow, box, cyl, canvasTex, font, drawBullet, sign, signRow, drawArrow, instanced, subwayTile, speckle, tactile, earth, rng, HELV, floorTiles, poster } from './kit.js';
import { person } from './people.js';
// a size that fits: long names (47–50 Sts–Rockefeller Ctr) shrink instead of running off the sign
const fitFont = (x, t, s, max, w) => { font(x, s, w); while (s > 12 && x.measureText(t).width > max) font(x, (s -= 2), w); };
import { paving, buildings, tree, lampPost, taxi, umbrella, mailbox, newsBox, trafficLight } from './street.js';

// ---------- the layout (also used by the director for paths and shots) ----------
export const L = {
  front: 5.2, back: -15.7,                // cut face and back wall
  plat: 0, platCeil: 4.3, mezz: 4.8, mezzCeil: 8.6, street: 9.4, railTop: -1.33,
  x0: -26, x1: 26,                        // platform room ends (tunnel portals)
  mx0: -14, mx1: 16,                      // mezzanine room ends
  dtIsland: [-2.3, 2.3], utIsland: [-12.75, -8.15],
  trk: { dtLocal: 3.75, dtExpress: -3.75, utExpress: -6.75, utLocal: -14.25 },
  cols: -5.25,
  dtStair: { top: -3, bot: -10.2, z: 0, w: 1.9 },       // mezzanine → downtown platform
  utStair: { top: -3, bot: -10.2, z: -10.45, w: 1.9 },
  stStair: { top: 16.6, bot: 9.6, z: 0.6, w: 2.0 },     // street → mezzanine
  e2x: -8, poleX: 5.8,                   // the other street entrance, the street-name pole
  gates: 3,                                              // x of the turnstile line
};
const SHOW = new Set();

export function buildStation({ name = 'Times Sq–42 St', mosaic = 'TIMES SQUARE', routes = ['N', 'Q', 'R', 'W'], expressNext = '34 St–Herald Sq', localStops = '34 St · 28 St · 23 St',
  other = { label: '7 Av', routes: ['1', '2', '3'], note: '1 2 3 trains only, not ours' }, streets = ['W 42 St', 'Broadway'], exits = null, seed = 21, band = 0x7c2a24,
  exRoutes = ['N', 'Q'], exText = null, lcRoutes = ['R', 'W'], lcText = null, upName = 'Uptown & Queens', downName = 'Downtown & Brooklyn' } = {}) {
  // the two sides of the downtown island: which trains stop on each track, and the line under the bullets
  exText = exText || 'Next stop ' + expressNext; lcText = lcText || 'Every stop · ' + localStops;
  const exLabel = exRoutes.join(' ') + ' Express', lcLabel = lcRoutes.join(' ') + ' Local', amp = t => t.replace(/&/g, '&amp;');
  const S = new THREE.Group();
  const hot = [];                                    // hotspots for explore mode
  const add = (...o) => (o.forEach(x => S.add(x)), o[0]);

  // ---------- materials ----------
  const M = {
    tile: mat(0xffffff, { map: subwayTile([12, 3]), roughness: 0.35 }),
    tileM: mat(0xffffff, { map: subwayTile([10, 2]), roughness: 0.35 }),
    tileX: mat(0xffffff, { map: subwayTile([0.55, 1.1]), roughness: 0.35 }),
    floor: mat(0xffffff, { map: speckle('#b4b0a8', [10, 2], 2600, 3), roughness: 0.85 }),
    mezzFloor: mat(0xffffff, { map: floorTiles('#b9ad9a', [5, 4]), roughness: 0.5 }),
    side: mat(0xffffff, { map: speckle('#8d8b86', [4, 4], 900, 9), roughness: 0.9 }),
    edge: mat(0xffffff, { map: tactile([90, 1]), roughness: 0.7 }),
    rubbing: mat(0xe9e5dc, { roughness: 0.7 }),
    bed: mat(0x2b2825, { roughness: 0.95 }),
    tie: mat(0x3d3530, { roughness: 0.95 }),
    rail: metal(0xa9a6a2, 0.32),
    third: mat(0x6b5a45, { roughness: 0.9 }),
    col: mat(0x2c3a33, { roughness: 0.55 }),
    colPaint: mat(0x1f6b52, { roughness: 0.5 }),
    ceil: mat(0xd9d3c6, { roughness: 0.95 }),
    girder: mat(0x2b2f33, { roughness: 0.6 }),
    tube: glow(0xfff6e3, 1.25),
    fixture: mat(0xdfe2e4, { roughness: 0.4 }),
    cut: mat(0xffffff, { map: earth([8, 3]), roughness: 1 }),
    lining: mat(0xbdb6aa, { roughness: 0.9 }),
    maroon: mat(band, { roughness: 0.5 }),
    gold: mat(0xc49a3c, { roughness: 0.4, metalness: 0.3 }),
    steel: metal(0xc9cdd1, 0.28),
    cab: metal(0xdfe3e7, 0.3),
    black: mat(0x141517, { roughness: 0.5 }),
    green: mat(0x245c3e, { roughness: 0.45, metalness: 0.2 }),
    wood: mat(0x9a6a3e, { roughness: 0.6 }),
    asphalt: mat(0xffffff, { map: speckle('#43464d', [10, 3], 3000, 13), roughness: 0.92 }),
    walk: mat(0xffffff, { map: paving([10, 2.5]), roughness: 0.88 }),
    curb: mat(0xa9a59c, { roughness: 0.8 }),
  };

  // =====================================================================
  // ground block: cut face with the rooms as holes, lined with concrete
  // =====================================================================
  const rooms = [
    [L.x0, L.x1, L.railTop - 0.12, L.platCeil],     // platform level (track beds included)
    [L.mx0, L.mx1, L.mezz, L.mezzCeil],              // mezzanine
  ];
  // the face is tiled from rectangles on a grid (no polygon holes, so nothing can mis-triangulate)
  const pad = 0.25, top = L.mezzCeil, bot = -3.4, fx0 = L.x0 - 2, fx1 = L.x1 + 2;
  const padded = [[L.x0 - pad, L.x1 + pad, L.railTop - 0.12 - pad, 4.55], [L.mx0 - pad, L.mx1 + pad, 4.55, top]];
  const inR = (r, x, y) => x > r[0] && x < r[1] && y > r[2] && y < r[3];
  function gridFace(test, m, z) {
    const xs = [...new Set([fx0, fx1, ...padded.flatMap(r => [r[0], r[1]]), ...rooms.flatMap(r => [r[0], r[1]])])].filter(v => v >= fx0 && v <= fx1).sort((p, q) => p - q);
    const ys = [...new Set([bot, top, ...padded.flatMap(r => [r[2], r[3]]), ...rooms.flatMap(r => [r[2], r[3]])])].filter(v => v >= bot && v <= top).sort((p, q) => p - q);
    const pos = [], uv = [];
    for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < ys.length - 1; j++) {
      const cx = (xs[i] + xs[i + 1]) / 2, cy = (ys[j] + ys[j + 1]) / 2; if (!test(cx, cy)) continue;
      const [a0, a1, b0, b1] = [xs[i], xs[i + 1], ys[j], ys[j + 1]];
      pos.push(a0, b0, 0, a1, b0, 0, a1, b1, 0, a0, b0, 0, a1, b1, 0, a0, b1, 0);
      for (const [u, v] of [[a0, b0], [a1, b0], [a1, b1], [a0, b0], [a1, b1], [a0, b1]]) uv.push(u / 7, v / 4);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, m); mesh.position.z = z; mesh.receiveShadow = true; return add(mesh);
  }
  M.cut.map.repeat.set(1, 1);
  gridFace((x, y) => !padded.some(r => inR(r, x, y)), M.cut, L.front);
  gridFace((x, y) => padded.some(r => inR(r, x, y)) && !rooms.some(r => inR(r, x, y)), M.lining, L.front + 0.003);
  { const bw = new THREE.Mesh(new THREE.PlaneGeometry(L.x1 - L.x0, L.platCeil - L.railTop + 0.6), mat(0x2a2c31, { roughness: 0.9 })); bw.rotation.y = Math.PI; bw.position.set(0, (L.platCeil + L.railTop - 0.6) / 2, L.front - 0.02); add(bw); }   // faces inward: invisible from the open front
  // sides and bottom of the block
  const depth = L.front - L.back + 2.3;
  add(box(0.2, L.mezzCeil + 3.4, depth, M.side, L.x0 - 2, (L.mezzCeil - 3.4) / 2, L.front - depth / 2, { cast: false }));
  add(box(0.2, L.mezzCeil + 3.4, depth, M.side, L.x1 + 2, (L.mezzCeil - 3.4) / 2, L.front - depth / 2, { cast: false }));

  // slabs with holes for the stairs
  function slab(x0, x1, z0, z1, y0, y1, holes, m, cast = false) {
    const xs = [...new Set([x0, x1, ...holes.flatMap(h => [h[0], h[1]])])].sort((a, b) => a - b);
    const zs = [...new Set([z0, z1, ...holes.flatMap(h => [h[2], h[3]])])].sort((a, b) => a - b);
    for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < zs.length - 1; j++) {
      const cx = (xs[i] + xs[i + 1]) / 2, cz = (zs[j] + zs[j + 1]) / 2;
      if (holes.some(h => cx > h[0] && cx < h[1] && cz > h[2] && cz < h[3])) continue;
      add(box(xs[i + 1] - xs[i], y1 - y0, zs[j + 1] - zs[j], m, cx, (y0 + y1) / 2, cz, { cast, recv: true }));
    }
  }
  const dtHole = [L.dtStair.bot - 0.3, L.dtStair.top, -1.15, 1.15], utHole = [L.utStair.bot - 0.3, L.utStair.top, L.utStair.z - 1.15, L.utStair.z + 1.15];
  slab(L.x0, L.x1, L.back, L.front, L.platCeil, L.mezz - 0.012, [dtHole, utHole], M.ceil);                     // platform ceiling / mezz slab
  slab(L.mx0, L.mx1, L.back, L.front, L.mezz - 0.02, L.mezz, [dtHole, utHole], M.mezzFloor);             // mezz floor finish
  const stHole = [L.stStair.bot, L.stStair.top + 0.15, L.stStair.z - 1.2, L.stStair.z + 1.2];
  slab(L.x0 - 2, L.x1 + 2, L.back - 2.3, L.front, L.mezzCeil, L.street - 0.12, [stHole], M.ceil, true);

  // =====================================================================
  // platform level
  // =====================================================================
  const PL = L.x1 - L.x0;
  // back wall with the mosaic, end walls with tunnel portals
  const wall = box(PL, L.platCeil - L.railTop, 0.3, M.tile, 0, (L.platCeil + L.railTop) / 2, L.back - 0.15, { cast: false }); add(wall);
  const mosaicTex = canvasTex(1024, 160, (x, w, h) => {
    x.fillStyle = '#7c2a24'; x.fillRect(0, 0, w, h);
    x.fillStyle = '#c49a3c'; x.fillRect(0, 10, w, 10); x.fillRect(0, h - 20, w, 10);
    for (let i = 0; i < w; i += 40) { x.fillStyle = (i / 40) % 2 ? '#e7d6a9' : '#3a6b5a'; x.fillRect(i + 8, 26, 24, 10); x.fillRect(i + 8, h - 36, 24, 10); }
    font(x, 70, 'bold', 'Georgia, "Times New Roman", serif'); x.fillStyle = '#f6eed6'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(mosaic.split('').join(' '), w / 2, h / 2 + 3);
  });
  for (const mx of [-16, 0, 16]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 1.0), mat(0xffffff, { map: mosaicTex, roughness: 0.4 })); p.position.set(mx, 2.6, L.back + 0.01); add(p); }
  // maroon band along the whole wall
  add(box(PL, 0.18, 0.04, M.maroon, 0, 3.4, L.back + 0.02, { cast: false }), box(PL, 0.06, 0.05, M.gold, 0, 3.52, L.back + 0.02, { cast: false }));
  for (const e of [-1, 1]) {
    const x = e > 0 ? L.x1 : L.x0;
    add(box(0.3, L.platCeil - L.railTop, L.front - L.back, M.tile, x + e * 0.15, (L.platCeil + L.railTop) / 2, (L.front + L.back) / 2, { cast: false }));
    for (const tz of Object.values(L.trk)) {
      const portal = box(0.32, 4.8, 2.95, glow(0x07080b, 1), x + e * 0.02, L.railTop + 2.4, tz, { cast: false }); add(portal);   // a little wider and taller than a car (2.7 wide, 4.4 from rail to roof)
      const sig = box(0.12, 0.5, 0.25, M.black, x - e * 0.2, L.railTop + 3.95, tz + 1.2); add(sig);
      const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.06, 12), glow(e > 0 ? 0x3cff7a : 0xff3b30, 2)); lamp.position.set(x - e * 0.27, L.railTop + 4.05, tz + 1.2); lamp.rotation.y = -e * Math.PI / 2; add(lamp);
    }
  }
  // islands: floor, tactile strip, white rubbing board, the edge face down to the track
  function island(z0, z1) {
    const w = z1 - z0, cz = (z0 + z1) / 2;
    add(box(PL, 0.02, w - 1.1, M.floor, 0, 0.0, cz, { cast: false }));
    for (const s of [-1, 1]) {
      const ez = s < 0 ? z0 : z1;
      add(box(PL, 0.025, 0.55, M.edge, 0, 0.003, ez - s * 0.36, { cast: false }));
      add(box(PL, 0.04, 0.16, M.rubbing, 0, 0.0, ez - s * 0.08, { cast: false }));
      add(box(PL, -L.railTop + 0.12, 0.25, M.side, 0, (L.railTop - 0.12) / 2, ez - s * 0.13, { cast: false }));
    }
    add(box(PL, -L.railTop, w - 0.5, M.side, 0, L.railTop / 2 - 0.02, cz, { cast: false }));
  }
  island(...L.dtIsland); island(...L.utIsland);
  // track beds, ties, rails, third rail with its wooden cover board
  const ties = [];
  for (const tz of Object.values(L.trk)) {
    add(box(PL, 0.14, 2.9, M.bed, 0, L.railTop - 0.2, tz, { cast: false }));
    for (let x = L.x0 + 0.3; x < L.x1; x += 0.68) ties.push({ p: [x, L.railTop - 0.1, tz] });
    for (const dz of [-0.72, 0.72]) add(box(PL, 0.09, 0.09, M.rail, 0, L.railTop - 0.045, tz + dz, { cast: false }));
    const away = Math.abs(tz - L.dtIsland[0]) < 1.6 || Math.abs(tz - L.utIsland[1]) < 1.6 || Math.abs(tz - L.dtIsland[1]) < 1.6 || Math.abs(tz - L.utIsland[0]) < 1.6;
    const side = tz > L.dtIsland[1] ? 1 : tz < L.utIsland[0] ? -1 : (tz > L.cols ? -1 : 1);
    add(box(PL, 0.1, 0.1, M.steel, 0, L.railTop + 0.02, tz + side * 1.2, { cast: false }));
    add(box(PL, 0.035, 0.3, M.third, 0, L.railTop + 0.14, tz + side * 1.2, { cast: false }));
  }
  add(instanced(new THREE.BoxGeometry(0.22, 0.12, 2.3), M.tie, ties, { cast: false }));
  // ceiling girders and fluorescent fixtures over each island
  for (let x = L.x0; x <= L.x1; x += 4.4) add(box(0.22, 0.32, L.front - L.back, M.girder, x, L.platCeil - 0.16, (L.front + L.back) / 2, { cast: false }));
  const tubes = [];
  for (const [z0, z1] of [L.dtIsland, L.utIsland]) for (const zz of [z0 + 1.1, z1 - 1.1]) for (let x = L.x0 + 2; x < L.x1 - 1; x += 4.4) tubes.push({ p: [x + 0.5, L.platCeil - 0.42, zz] });
  add(instanced(new THREE.BoxGeometry(3.2, 0.05, 0.16), M.tube, tubes, { cast: false }));
  add(instanced(new THREE.BoxGeometry(3.3, 0.1, 0.3), M.fixture, tubes.map(t => ({ p: [t.p[0], t.p[1] + 0.07, t.p[2]] })), { cast: false }));
  // I-beam columns: a row down each island, and the row between the two express tracks
  const colGeo = []; const colPos = [];
  for (let x = L.x0 + 2.2; x < L.x1; x += 4.4) { colPos.push([x, L.cols]); if (Math.abs(x - (L.dtStair.top + L.dtStair.bot) / 2) > 4.2) { colPos.push([x, 0]); colPos.push([x, L.utStair.z]); } }
  const web = [], flange = [], base = [];
  const CH = L.platCeil;
  for (const [x, z] of colPos) {
    const y0 = z === L.cols ? L.railTop - 0.14 : 0;
    const h = CH - y0;
    web.push({ p: [x, y0 + h / 2, z], s: [1, h, 1] });
    flange.push({ p: [x - 0.13, y0 + h / 2, z], s: [1, h, 1] }, { p: [x + 0.13, y0 + h / 2, z], s: [1, h, 1] });
    base.push({ p: [x, y0 + 0.12, z] });
  }
  add(instanced(new THREE.BoxGeometry(0.26, 1, 0.06), M.col, web));
  add(instanced(new THREE.BoxGeometry(0.035, 1, 0.3), M.col, flange));
  add(instanced(new THREE.BoxGeometry(0.34, 0.24, 0.38), M.colPaint, base));
  // station name plates on the island columns: white Helvetica on black
  const plateTex = canvasTex(512, 200, (x, w, h) => { x.fillStyle = '#111'; x.fillRect(0, 0, w, h); x.fillStyle = '#fff'; x.fillRect(0, 12, w, 6); font(x, 64); x.textBaseline = 'middle'; x.textAlign = 'left'; const [a, b] = name.split('–'); x.fillText(a, 26, 80); font(x, 50, '600'); x.fillText(b || '', 26, 150); });
  for (const [x, z] of colPos) if (z === 0 && Math.abs(x) < 20) for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.35), new THREE.MeshBasicMaterial({ map: plateTex, toneMapped: false, color: 0xdddddd })); p.position.set(x, 1.9, z + s * 0.17); if (s < 0) p.rotation.y = Math.PI; add(p); }

  // stairs (also used for the street entrance): steps on a solid tiled wedge, parapets, handrails
  function stair({ top, bot, z, w }, yTop, yBot, wallMat = M.tileX) {
    const run = top - bot, rise = yTop - yBot, n = Math.round(rise / 0.19), tread = run / n, dir = Math.sign(top - bot);
    const g = new THREE.Group(); add(g);
    const prof = new THREE.Shape(); prof.moveTo(bot, yBot); prof.lineTo(top, yTop); prof.lineTo(top, yBot); prof.closePath();
    const wedge = new THREE.Mesh(new THREE.ExtrudeGeometry(prof, { depth: w, bevelEnabled: false }), M.tileX); wedge.position.z = z - w / 2; wedge.receiveShadow = true; g.add(wedge);
    const steps = []; for (let i = 0; i < n; i++) steps.push({ p: [bot + (i + 0.5) * tread, yBot + (i + 1) * rise / n - 0.06, z] });
    g.add(instanced(new THREE.BoxGeometry(Math.abs(tread) + 0.01, 0.12, w), mat(0xb9b3a8, { roughness: 0.8 }), steps));
    g.add(instanced(new THREE.BoxGeometry(0.06, 0.03, w), mat(0xf0bf16, { roughness: 0.6 }), steps.map(s => ({ p: [s.p[0] - tread / 2 + 0.03, s.p[1] + 0.06, z] }))));
    for (const s of [-1, 1]) {
      const pz = z + s * (w / 2 + 0.08);
      const pp = new THREE.Shape(); pp.moveTo(bot - 0.3 * dir, yBot); const ph = s > 0 ? 0.26 : 1.0; pp.lineTo(bot - 0.3 * dir, yBot + ph); pp.lineTo(top, yTop + ph); pp.lineTo(top, yBot); pp.closePath();
      const par = new THREE.Mesh(new THREE.ExtrudeGeometry(pp, { depth: 0.16, bevelEnabled: false }), wallMat); par.position.z = pz - 0.08; par.castShadow = true; par.receiveShadow = true; g.add(par);
      const len = Math.hypot(run, rise) + 0.3, rail = cyl(0.03, 0.03, len, M.steel, 8);
      rail.rotation.z = Math.atan2(rise, run) - Math.PI / 2 * Math.sign(run) * 0 - Math.PI / 2; rail.position.set((top + bot) / 2, (yTop + yBot) / 2 + 1.08, pz); g.add(rail);
      if (s > 0) { const bal = []; for (let i = 0; i <= 6; i++) { const f = i / 6; bal.push({ p: [bot + run * f, yBot + rise * f + 0.67, pz] }); } g.add(instanced(new THREE.BoxGeometry(0.035, 0.82, 0.035), M.steel, bal)); }
    }
    return g;
  }
  stair(L.dtStair, L.mezz, 0); stair(L.utStair, L.mezz, 0);
  // railings around the stair holes on the mezzanine
  function holeRail(h, y) {
    const [x0, x1, z0, z1] = h;
    for (const [a, b, c, d] of [[x0, x1, z0, z0], [x0, x1, z1, z1], [x0, x0, z0, z1]]) {
      const len = Math.hypot(b - a, d - c); const r = box(Math.max(0.05, Math.abs(b - a)), 0.05, Math.max(0.05, Math.abs(d - c)), M.steel, (a + b) / 2, y + 1.0, (c + d) / 2); add(r);
      const posts = []; for (let i = 0; i <= Math.ceil(len / 0.12); i++) { const k = i / Math.ceil(len / 0.12); posts.push({ p: [a + (b - a) * k, y + 0.5, c + (d - c) * k] }); }
      add(instanced(new THREE.BoxGeometry(0.025, 1.0, 0.025), M.steel, posts));
    }
  }
  holeRail(dtHole, L.mezz); holeRail(utHole, L.mezz);

  // benches, trash cans, a help point and the countdown clock on the downtown island
  for (const bx of [-20, 7.5, 16.5]) {
    add(box(2.0, 0.08, 0.5, M.wood, bx, 0.48, 0.0, { r: 0.02 }), box(2.0, 0.42, 0.06, M.wood, bx, 0.78, 0.26, { r: 0.02 }));
    for (const lx of [-0.8, 0.8]) add(box(0.06, 0.46, 0.44, M.black, bx + lx, 0.23, 0.02));
  }
  for (const tx of [-17, 4, 12]) { const can = cyl(0.26, 0.22, 0.78, mat(0x5d6168, { roughness: 0.6, metalness: 0.3 }), 14); can.position.set(tx, 0.39, 0.9); add(can); }
  const help = new THREE.Group(); help.position.set(-6, 0, 1.45); add(help);
  help.add(box(0.36, 2.2, 0.3, mat(0x1f4fa3, { roughness: 0.5 }), 0, 1.1, 0), box(0.3, 0.3, 0.02, glow(0x5cc8ff, 1.6), 0, 2.0, 0.16));
  const hpTex = canvasTex(128, 256, (x, w, h) => { x.fillStyle = '#1f4fa3'; x.fillRect(0, 0, w, h); font(x, 26); x.fillStyle = '#fff'; x.textAlign = 'center'; x.fillText('Help', w / 2, 60); x.fillText('Point', w / 2, 92); x.fillStyle = '#ff3b30'; x.beginPath(); x.arc(w / 2, 150, 20, 0, 7); x.fill(); x.fillStyle = '#7fd6ff'; x.beginPath(); x.arc(w / 2, 205, 16, 0, 7); x.fill(); });
  const hp = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.6), new THREE.MeshBasicMaterial({ map: hpTex, toneMapped: false })); hp.position.set(0, 1.3, 0.155); help.add(hp);

  // countdown clock: route bullet, destination, minutes — redrawn as the train gets closer
  const clockCanvas = document.createElement('canvas'); clockCanvas.width = 768; clockCanvas.height = 256;
  const clockTex = new THREE.CanvasTexture(clockCanvas); clockTex.colorSpace = THREE.SRGBColorSpace; clockTex.anisotropy = 8;
  const rows = [{ r: 'Q', d: 'Coney Island', m: 2 }, { r: 'R', d: 'Bay Ridge–95 St', m: 5 }, { r: 'N', d: 'Coney Island', m: 7 }];
  function drawClock(t = 0) {
    const x = clockCanvas.getContext('2d'), w = 768, h = 256;
    x.fillStyle = '#060708'; x.fillRect(0, 0, w, h);
    rows.forEach((row, i) => {
      const y = 46 + i * 80, m = Math.max(0, Math.ceil(row.m - (i ? 0 : t / 30)));
      drawBullet(x, 50, y, 28, row.r); font(x, 40, 'bold'); x.textAlign = 'left'; x.textBaseline = 'middle';
      x.fillStyle = '#f5f5f5'; x.fillText(row.d, 96, y + 2);
      x.textAlign = 'right'; x.fillStyle = m === 0 || row.late ? '#ffcf3f' : '#f5f5f5'; x.fillText(row.late ? `Delayed  ${m} min` : m === 0 ? 'Arriving' : `${m} min`, w - 30, y + 2);
    });
    x.fillStyle = 'rgba(255,255,255,.05)'; for (let i = 0; i < h; i += 3) x.fillRect(0, i, w, 1);
    clockTex.needsUpdate = true;
  }
  drawClock();
  const clk = new THREE.Group(); clk.position.set(-17.2, 3.2, 0); clk.scale.setScalar(0.7); add(clk);   // centred between two columns so nothing crosses the text
  clk.add(box(3.2, 1.14, 0.16, M.black, 0, 0, 0));
  for (const s of [-1, 1]) { const f = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 1.0), new THREE.MeshBasicMaterial({ map: clockTex, toneMapped: false })); f.position.z = s * 0.085; if (s < 0) f.rotation.y = Math.PI; clk.add(f); }
  clk.add(box(0.07, 2.4, 0.07, M.black, -1.3, 1.75, 0), box(0.07, 2.4, 0.07, M.black, 1.3, 1.75, 0));   // hangers up to the ceiling (group is scaled)
  hot.push({ key: 'clock', pin: clk.children[0], mesh: clk, label: '<b>Countdown clock</b> · minutes until each train', shot: { pos: [-17.2, 2.7, 4.4], look: [-17.2, 3.1, 0], fov: 19 } });

  // overhead signs on the downtown island, facing the riders (+z)
  const dn = sign(1500, 190, (x, w, h) => signRow(x, [downName, { gap: 30 }, ...routes.map(b => ({ b }))], 40, 104, 74), { scale: 1 / 400 });
  dn.position.set(-10.0 + 15, 3.45, 0.0); add(dn);
  hot.push({ key: 'dn', mesh: dn, label: 'Sign · <b>' + amp(downName) + '</b> ' + routes.join(' '), shot: { pos: [5, 2.8, 5.2], look: [5, 3.3, 0], fov: 19 } });
  const ex = sign(1100, 220, (x, w, h) => { signRow(x, [{ arrow: 'up' }, ...exRoutes.map(b => ({ b })), 'Express'], 34, 84, 70); font(x, 54, '600'); x.fillStyle = '#d8d8d8'; x.fillText(exText, 40, 172, 1030); }, { scale: 1 / 400 });
  ex.position.set(-12.6, 3.3, -1.25); add(ex);
  hot.push({ key: 'ex', mesh: ex, label: 'Sign · <b>' + exLabel + '</b> · ' + exText, shot: { pos: [-12.6, 2.4, 3.6], look: [-12.6, 3.2, -1.2], fov: 19 } });
  const lc = sign(1100, 220, (x, w, h) => { signRow(x, [{ arrow: 'down' }, ...lcRoutes.map(b => ({ b })), 'Local'], 34, 84, 70); font(x, 54, '600'); x.fillStyle = '#d8d8d8'; x.fillText(lcText, 40, 172, 1030); }, { scale: 1 / 400 });
  lc.position.set(-8.2, 3.3, 1.25); add(lc);   // next to the Express sign, so both sides can be compared from one spot
  hot.push({ key: 'lc', mesh: lc, label: 'Sign · <b>' + lcLabel + '</b> · ' + lcText, shot: { pos: [-8.2, 2.45, 7.0], look: [-8.2, 3.25, 1.2], fov: 22 } });
  const up = sign(1400, 190, (x, w, h) => signRow(x, [upName, { gap: 30 }, ...routes.map(b => ({ b }))], 40, 104, 74), { scale: 1 / 400 });
  up.position.set(0.4, 3.45, -10.45); add(up);   // centred between two columns
  hot.push({ key: 'up', mesh: up, label: 'Sign · <b>' + amp(upName) + '</b> ' + routes.join(' '), shot: { pos: [0.4, 2.0, -7.9], look: [0.4, 3.3, -10.45], fov: 50 } });   // from the uptown island itself: the tracks and the wall between hide it from the other side
  // the same sign again further down the uptown island, where riders come off the stairs
  const up2 = sign(1400, 190, (x, w, h) => signRow(x, [upName, { gap: 30 }, ...routes.map(b => ({ b }))], 40, 104, 74), { scale: 1 / 400 });
  up2.position.set(-15.2, 3.45, -9.7); add(up2);   // in front of the column row
  if (exits) { ex.position.x = 13; lc.position.x = 17.5; }   // at the far end here: the exit signs need this space
  if (exits) for (const h of hot) if (h.key === 'ex' || h.key === 'lc') { const x = h.mesh.position.x; h.shot = { ...h.shot, pos: [x, ...h.shot.pos.slice(1)], look: [x, ...h.shot.look.slice(1)] }; }   // close-ups follow the moved signs
  for (const s of [dn, ex, lc, up, up2]) s.children.forEach(c => (c.castShadow = false));
  // hanger rods
  for (const s of [dn, ex, lc, up, up2]) { const [w] = s.userData.size; for (const dx of [-w / 2 + 0.2, w / 2 - 0.2]) add(box(0.03, L.platCeil - s.position.y - s.userData.size[1] / 2, 0.03, M.black, s.position.x + dx, (L.platCeil + s.position.y + s.userData.size[1] / 2) / 2, s.position.z)); }

  // =====================================================================
  // mezzanine
  // =====================================================================
  const MW = L.mx1 - L.mx0, mcx = (L.mx0 + L.mx1) / 2, MH = L.mezzCeil - L.mezz;
  add(box(MW, MH, 0.3, M.tileM, mcx, L.mezz + MH / 2, L.back - 0.15, { cast: false }));
  for (const x of [L.mx0, L.mx1]) add(box(0.3, MH, L.front - L.back, M.tileM, x + (x < 0 ? -0.15 : 0.15), L.mezz + MH / 2, (L.front + L.back) / 2, { cast: false }));
  add(box(MW, 0.16, 0.04, M.maroon, mcx, L.mezz + 2.6, L.back + 0.02, { cast: false }));
  // mezzanine lights: long ceiling troffers
  const mt = []; for (let x = L.mx0 + 2; x < L.mx1 - 1; x += 4) for (const z of [-11, -6, -1, 3]) mt.push({ p: [x, L.mezzCeil - 0.06, z] });
  add(instanced(new THREE.BoxGeometry(2.4, 0.06, 0.5), M.tube, mt, { cast: false }));
  add(instanced(new THREE.BoxGeometry(2.6, 0.1, 0.66), M.fixture, mt.map(t => ({ p: [t.p[0], t.p[1] + 0.05, t.p[2]] })), { cast: false }));
  // ceiling beams across the room and a tiled wainscot, so the box reads as a station hall
  { const bm = []; for (let x = L.mx0 + 4; x < L.mx1 - 1; x += 4) bm.push({ p: [x, L.mezzCeil - 0.11, (L.front + L.back) / 2] }); add(instanced(new THREE.BoxGeometry(0.3, 0.22, L.front - L.back), mat(0x8f897e, { roughness: 0.9 }), bm, { cast: false })); }
  // two benches and bins against the back wall, a framed map on it
  for (const bx of [-9.55, -1.75]) { add(box(1.9, 0.08, 0.5, M.wood, bx, L.mezz + 0.48, L.back + 0.42), box(1.9, 0.4, 0.06, M.wood, bx, L.mezz + 0.82, L.back + 0.16)); for (const dx of [-0.8, 0.8]) add(box(0.08, 0.48, 0.44, M.black, bx + dx, L.mezz + 0.24, L.back + 0.42)); }
  for (const bx of [-5.65]) { const bin = cyl(0.26, 0.22, 0.8, mat(0x3a4a44, { roughness: 0.5, metalness: 0.3 }), 14); bin.position.set(bx, L.mezz + 0.4, L.back + 0.45); add(bin, cyl(0.28, 0.28, 0.06, M.black, 14).translateY(0)); bin.add(cyl(0.28, 0.28, 0.05, M.black, 14).translateY(0.42)); }
  // the turnstile line: cabinets with a three-arm rotor and an OMNY reader on top
  const gates = new THREE.Group(); add(gates);
  const gateZ = []; for (let z = -7.2; z <= 3.4; z += 1.32) gateZ.push(z);
  const rotors = [];
  const omnyTex = canvasTex(128, 128, (x, w, h) => { x.fillStyle = '#0b0d12'; x.fillRect(0, 0, w, h); x.strokeStyle = '#3d8bff'; x.lineWidth = 10; x.strokeRect(14, 14, w - 28, h - 28); font(x, 26); x.fillStyle = '#e8f0ff'; x.textAlign = 'center'; x.fillText('OMNY', w / 2, 56); font(x, 18, '600'); x.fillText('TAP HERE', w / 2, 92); });
  gateZ.forEach((z, i) => {
    const g = new THREE.Group(); g.position.set(L.gates, L.mezz, z); gates.add(g);
    g.add(box(1.25, 1.0, 0.32, M.cab, 0, 0.5, 0, { r: 0.04 }));
    g.add(box(1.27, 0.06, 0.36, mat(0x2b2d31, { roughness: 0.4 }), 0, 1.02, 0), box(1.27, 0.12, 0.34, mat(0x2b2d31, { roughness: 0.6 }), 0, 0.06, 0), box(0.02, 0.5, 0.2, mat(0x0039a6, { roughness: 0.4 }), 0.635, 0.6, 0));
    { const go = new THREE.Mesh(new THREE.CircleGeometry(0.05, 12), glow(0x3cff7a, 1.4)); go.rotation.y = Math.PI / 2; go.position.set(0.648, 0.72, 0); g.add(go); }
    const reader = new THREE.Group(); reader.position.set(0.32, 1.08, 0); g.add(reader);
    reader.add(box(0.24, 0.1, 0.3, M.black, 0, 0.02, 0));
    reader.add(box(0.06, 0.3, 0.3, M.black, -0.02, 0.2, 0));
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.26), new THREE.MeshBasicMaterial({ map: omnyTex, toneMapped: false })); scr.rotation.y = Math.PI / 2; scr.position.set(0.012, 0.2, 0); reader.add(scr);   // upright screen facing the rider walking up
    g.userData.reader = scr;
    if (i < gateZ.length - 1) {
      // tripod: the hub axis leans 45 degrees down into the lane; three arms 45 degrees off the axis, so one is always level across the lane
      const hub = new THREE.Group(); hub.position.set(-0.05, 0.84, 0.17); hub.rotation.x = Math.PI * 0.75; g.add(hub);
      hub.add(cyl(0.085, 0.1, 0.1, mat(0x2b2d31, { roughness: 0.4 }), 16));
      const spin = new THREE.Group(); hub.add(spin);
      for (let k = 0; k < 3; k++) { const pivot = new THREE.Group(); pivot.rotation.y = k * Math.PI * 2 / 3; const arm = cyl(0.024, 0.024, 0.6, M.steel, 10); arm.rotation.x = -Math.PI / 4; arm.position.set(0, 0.3 * Math.SQRT1_2 + 0.03, -0.3 * Math.SQRT1_2 - 0.03); const cap = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), M.steel); cap.position.y = 0.3; arm.add(cap); pivot.add(arm); spin.add(pivot); }
      rotors.push({ rotor: spin, z: z + 0.66, x: L.gates - 0.05, turns: 0 });
    }
  });
  // finish: a tactile strip before the gates, a dark base band and framed posters on the back wall
  add(box(0.4, 0.015, 11.4, mat(0xe9b91d, { roughness: 0.7 }), L.gates + 1.35, L.mezz + 0.008, -1.9, { cast: false }));
  add(box(L.mx1 - L.mx0, 0.4, 0.05, mat(0x5b3a32, { roughness: 0.6 }), (L.mx0 + L.mx1) / 2, L.mezz + 0.2, L.back + 0.03, { cast: false }));
  add(box(L.mx1 - L.mx0, 0.08, 0.05, mat(0x8a2f25, { roughness: 0.5 }), (L.mx0 + L.mx1) / 2, L.mezz + 2.75, L.back + 0.03, { cast: false }));
  [[-11.5, ['#2f6fd0', '#7fd0c0']], [-7.6, ['#f2a23a', '#e8523f']], [-3.7, ['#6d4bc4', '#e86aa8']], [0.2, ['#2aa56b', '#f0d24a']]].forEach(([px, [c1, c2]], i) => {
    const t = poster(i);
    add(box(1.5, 2.06, 0.05, M.black, px, L.mezz + 1.6, L.back + 0.04, { cast: false })); const f = new THREE.Mesh(new THREE.PlaneGeometry(1.36, 1.92), new THREE.MeshBasicMaterial({ map: t, toneMapped: false, color: 0xcfcfcf })); f.position.set(px, L.mezz + 1.6, L.back + 0.07); add(f);
  });
  // fences from the turnstiles to the walls
  for (const [z0, z1] of [[L.back, gateZ[0] - 0.2], [gateZ[gateZ.length - 1] + 0.2, L.front - 0.1]]) {
    add(box(0.06, 0.05, z1 - z0, M.steel, L.gates, L.mezz + 1.1, (z0 + z1) / 2));
    const bars = []; for (let z = z0; z <= z1; z += 0.13) bars.push({ p: [L.gates, L.mezz + 0.55, z] }); add(instanced(new THREE.BoxGeometry(0.025, 1.1, 0.025), M.steel, bars));
  }
  // station agent booth and fare machines on the unpaid side
  const booth = new THREE.Group(); booth.position.set(8, L.mezz, -10); add(booth);
  booth.add(box(4, 1.0, 2.6, mat(0x35557a, { roughness: 0.5 }), 0, 0.5, 0), box(4, 1.3, 2.6, mat(0xbfe3f2, { transparent: true, opacity: 0.28, roughness: 0.08, depthWrite: false }), 0, 1.65, 0), box(4.1, 0.5, 2.7, mat(0x23272c), 0, 2.55, 0));
  booth.add(box(4.1, 0.08, 2.75, M.steel, 0, 1.02, 0), box(4.06, 0.14, 2.66, M.gold, 0, 0.1, 0), box(1.0, 0.03, 0.4, M.steel, 0, 1.07, 1.3));   // counter, kick plate, the tray under the window
  for (const px of [-1.98, 1.98]) for (const pz of [-1.28, 1.28]) booth.add(box(0.1, 1.3, 0.1, M.steel, px, 1.65, pz));
  booth.add(box(0.9, 0.5, 0.06, mat(0x1b1d21), -1.1, 1.35, -0.5), box(0.8, 0.42, 0.02, glow(0x8fd0ff, 0.7), -1.1, 1.35, -0.46));   // the agent's screen
  const bTex = canvasTex(512, 96, (x, w, h) => { x.fillStyle = '#111'; x.fillRect(0, 0, w, h); font(x, 46); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('Station Agent', w / 2, h / 2); });
  const bs = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.48), new THREE.MeshBasicMaterial({ map: bTex, toneMapped: false })); bs.position.set(0, 2.55, 1.36); booth.add(bs);
  const agent = person({ jacket: 0x2d3b5a, hair: 0x2a221e, bag: false }); agent.position.set(0, 0.1, -0.2); agent.rotation.y = 0.2; booth.add(agent);
  for (let i = 0; i < 3; i++) {
    const mv = new THREE.Group(); mv.position.set(11.5 + i * 1.3, L.mezz, L.back + 0.55); add(mv);
    mv.add(box(1.1, 1.9, 0.8, mat(0x2c2f35, { roughness: 0.5 }), 0, 0.95, 0, { r: 0.04 }));
    mv.add(box(0.8, 0.5, 0.02, glow(0x2a73d9, 0.9), 0, 1.35, 0.41), box(1.12, 0.2, 0.82, mat(i % 2 ? 0x0039a6 : 0xfccc0a, { roughness: 0.5 }), 0, 1.98, 0));
    mv.add(box(0.5, 0.22, 0.03, M.steel, -0.12, 0.88, 0.41), box(0.18, 0.22, 0.03, mat(0xfccc0a, { roughness: 0.5 }), 0.32, 0.88, 0.41), box(0.7, 0.16, 0.06, M.black, 0, 0.5, 0.41), box(0.3, 0.05, 0.03, glow(0x3cff7a, 1.0), 0.2, 1.06, 0.41));
  }
  // directional signs in the paid area, facing riders walking in (+x side)
  const sDown = sign(1300, 240, (x, w, h) => { signRow(x, [{ arrow: 'downleft' }, downName], 30, 92, 66); signRow(x, routes.map(b => ({ b })), 120, 180, 56); }, { scale: 1 / 450 });
  sDown.rotation.y = Math.PI / 2; sDown.position.set(-1.2, L.mezz + 3.0, L.dtStair.z); add(sDown);
  const sUp = sign(1300, 240, (x, w, h) => { signRow(x, [{ arrow: 'upleft' }, upName], 30, 92, 66); signRow(x, routes.map(b => ({ b })), 120, 180, 56); }, { scale: 1 / 450 });
  sUp.rotation.y = Math.PI / 2; sUp.position.set(-1.2, L.mezz + 3.0, L.utStair.z + 1.2); add(sUp);
  const sIn = sign(1000, 200, (x, w, h) => { signRow(x, ['To all trains', { gap: 12 }, { arrow: 'left' }], 30, 104, 64); }, { scale: 1 / 450 });
  sIn.rotation.y = Math.PI / 2; sIn.position.set(L.gates + 3.6, L.mezz + 3.0, -2.2); add(sIn);
  for (const s of [sDown, sUp, sIn]) add(box(0.03, L.mezzCeil - s.position.y - 0.24, 0.03, M.black, s.position.x, (L.mezzCeil + s.position.y + 0.24) / 2, s.position.z));
  hot.push({ key: 'sDown', mesh: sDown, label: 'Sign · <b>' + amp(downName) + '</b> ' + routes.join(' '), shot: { pos: [6, L.mezz + 2.2, 0.0], look: [-1.2, L.mezz + 2.9, 0], fov: 19 } });
  hot.push({ key: 'sUp', mesh: sUp, label: 'Sign · <b>' + amp(upName) + '</b> ' + routes.join(' '), shot: { pos: [6, L.mezz + 2.2, -9.2], look: [-1.2, L.mezz + 2.9, -9.2], fov: 19 } });
  hot.push({ key: 'gates', mesh: gates, label: '<b>Turnstiles</b> · tap a card or phone on the OMNY reader', shot: { pos: [7.5, L.mezz + 2.0, 2.2], look: [L.gates, L.mezz + 0.9, -0.2] } });

  // =====================================================================
  // street level: sidewalk, the entrance with its green globes, the road, the buildings
  // =====================================================================
  const SY = L.street;
  const sw0 = -5.6;                                 // sidewalk z from the curb to the front edge
  slab(L.x0 - 2, L.x1 + 2, sw0, L.front, SY - 0.12, SY, [stHole, [-20, -14, -2.45, -0.35]], M.walk);   // openings over both stairwells
  add(box(L.x1 - L.x0 + 4, 0.2, 0.3, M.curb, 0, SY - 0.02, sw0 - 0.15, { cast: false }));
  add(box(L.x1 - L.x0 + 4, 0.1, 8.4, M.asphalt, 0, SY - 0.145, sw0 - 4.5, { cast: false }));   // top 2.5 cm above the structural slab under it: two faces at the same height flicker
  for (let x = -6; x <= 6; x += 1.1) add(box(0.6, 0.06, 7.6, mat(0xf2f0ea, { roughness: 0.6 }), 23 + x * 0, SY - 0.10, sw0 - 4.5, { cast: false }).translateX(x));   // paint sits 2 cm proud of the asphalt so it never flickers
  for (let x = L.x0; x < L.x1; x += 4) if (x + 1 < 16.5 || x - 1 > 29.5) add(box(2.0, 0.06, 0.14, mat(0xf2c94c, { roughness: 0.6 }), x, SY - 0.10, sw0 - 4.5, { cast: false }));
  add(box(L.x1 - L.x0 + 4, 0.12, 3.4, M.walk, 0, SY - 0.06, sw0 - 10.4, { cast: false }));
  // buildings: brick and stone fronts with shop windows and awnings at street level
  const bz = sw0 - 12.1;
  add(buildings({ x0: L.x0 - 1.5, x1: L.x1 + 1.5, bz, y: SY, seed }));
  // the entrance: green railings around the stairwell, two globe lamps, a pylon sign
  const st = L.stStair;
  stair(st, L.street, L.mezz, M.tileX);
  const ent = new THREE.Group(); add(ent);
  const rails = []; const z0 = st.z - st.w / 2 - 0.12, z1 = st.z + st.w / 2 + 0.12;
  for (let x = st.bot; x <= st.top; x += 0.16) for (const z of [z0, z1]) rails.push({ p: [x, SY + 0.55, z] });
  for (let z = z0; z <= z1; z += 0.16) rails.push({ p: [st.bot, SY + 0.55, z] });
  ent.add(instanced(new THREE.BoxGeometry(0.035, 1.1, 0.035), M.green, rails));
  for (const z of [z0, z1]) ent.add(box(st.top - st.bot, 0.07, 0.09, M.green, (st.top + st.bot) / 2, SY + 1.12, z));
  ent.add(box(0.09, 0.07, z1 - z0, M.green, st.bot, SY + 1.12, (z0 + z1) / 2));
  const globes = [];
  for (const z of [z0, z1]) {
    const post = cyl(0.07, 0.09, 2.2, M.green, 12); post.position.set(st.top, SY + 1.1, z); ent.add(post);
    const gl = new THREE.Mesh(new THREE.SphereGeometry(0.26, 24, 16), glow(0x4dff8f, 1.35)); gl.position.set(st.top, SY + 2.42, z); ent.add(gl); globes.push(gl);
    const cap = cyl(0.12, 0.2, 0.08, M.green, 12); cap.position.set(st.top, SY + 2.15, z); ent.add(cap);
  }
  const entSign = sign(900, 260, (x, w, h) => { fitFont(x, name, 72, w - 72); x.fillStyle = '#fff'; x.textBaseline = 'middle'; x.fillText(name, 36, 92); signRow(x, routes.map(b => ({ b })), 36, 190, 70); }, { scale: 1 / 430, frame: 0x1d5a37 });
  entSign.position.set(st.top - 2.3, SY + 1.5, z1 + 0.1); ent.add(entSign); for (const dx of [-0.85, 0.85]) ent.add(cyl(0.04, 0.04, 1.3, M.green, 10).translateX(st.top - 2.3 + dx).translateY(SY + 0.65).translateZ(z1 + 0.04));
  const pyl = new THREE.Group(); pyl.position.set(st.top + 1.3, SY, st.z - 2.3); add(pyl);   // behind the stairs as seen from the street camera, so it never hides the entrance
  pyl.add(box(0.9, 3.0, 0.26, M.black, 0, 1.5, 0, { r: 0.04 }));
  const pt = canvasTex(256, 860, (x, w, h) => { x.fillStyle = '#111'; x.fillRect(0, 0, w, h); x.fillStyle = '#fff'; x.fillRect(0, 16, w, 8); x.beginPath(); x.fillStyle = '#4dff8f'; x.arc(w / 2, 100, 44, 0, 7); x.fill(); x.fillStyle = '#fff'; x.textAlign = 'center'; const cut = name.lastIndexOf('–'), na = cut < 0 ? name : name.slice(0, cut), nb = cut < 0 ? '' : name.slice(cut + 1); fitFont(x, na, 40, w - 24); x.fillText(na, w / 2, 210); fitFont(x, nb, 40, w - 24); x.fillText(nb, w / 2, 256); routes.forEach((b, i) => drawBullet(x, w / 2, 340 + i * 92, 38, b)); x.textAlign = 'center'; font(x, 28, '600'); x.fillStyle = '#bbb'; x.fillText('Entrance', w / 2, 760); });
  const ptm = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 2.7), new THREE.MeshBasicMaterial({ map: pt, toneMapped: false, color: 0xdddddd })); ptm.position.set(0, 1.5, 0.135); pyl.add(ptm);
  hot.push({ key: 'ent', mesh: ent, label: '<b>Subway entrance</b> · green globes mean it is open all the time', shot: { pos: [st.top + 4.5, SY + 2.6, st.z + 5.5], look: [st.top - 1, SY + 1.4, st.z] } });
  hot.push({ key: 'pyl', mesh: pyl, label: 'Sign · <b>' + name + '</b> · ' + routes.join(' '), shot: { pos: [st.top + 1.3, SY + 1.9, st.z + 2.4], look: [st.top + 1.3, SY + 1.6, st.z - 2.3] } });
  // a second entrance for the 1 2 3, further west
  const e2 = new THREE.Group(); e2.position.set(L.e2x, SY, -1.4); add(e2);   // nearer the middle of the street view, so both entrances are in plain sight
  const rails2 = []; for (let x = -3; x <= 3; x += 0.16) for (const z of [-1.1, 1.1]) rails2.push({ p: [x, 0.55, z] });
  e2.add(instanced(new THREE.BoxGeometry(0.035, 1.1, 0.035), M.green, rails2));
  e2.add(box(6, 0.03, 2.1, glow(0x050506, 1), 0, -0.1, 0, { cast: false }));
  for (let i = 0; i < 4; i++) e2.add(box(0.5, 0.1 - i * 0.022, 2.06, M.tileX, 2.7 - i * 0.52, -0.065 - i * 0.011, 0, { cast: false }));   // the first steps going down
  for (const z of [-1.1, 1.1]) e2.add(box(6.1, 0.07, 0.09, M.green, 0, 1.12, z)); e2.add(box(0.09, 0.07, 2.2, M.green, -3, 1.12, 0));
  const back2 = []; for (let z = -1.1; z <= 1.1; z += 0.16) back2.push({ p: [-3, 0.55, z] }); e2.add(instanced(new THREE.BoxGeometry(0.035, 1.1, 0.035), M.green, back2));
  for (const z of [-1.1, 1.1]) { const gl = new THREE.Mesh(new THREE.SphereGeometry(0.24, 20, 14), glow(0x4dff8f, 1.2)); gl.position.set(3, 2.3, z); e2.add(gl); const post = cyl(0.07, 0.09, 2.1, M.green, 12); post.position.set(3, 1.05, z); e2.add(post); }
  // the sign over the railing, like the ones on real street entrances: wide, bold, white on black in a green frame
  const s2 = sign(1024, 256, (x, w, h) => { fitFont(x, other.label, 96, w - 80); x.fillStyle = '#fff'; x.textBaseline = 'middle'; x.textAlign = 'left'; x.fillText(other.label, 40, 92); signRow(x, other.routes.map(b => ({ b })), 40, 196, 78); font(x, 44, '600'); x.fillStyle = other.only ? '#ffd23f' : '#cfcfcf'; x.textAlign = 'right'; x.fillText(other.only || 'Entrance', w - 40, 196); }, { scale: 1 / 400, frame: 0x1d5a37 });
  s2.position.set(0, 2.15, 1.18); e2.add(s2); for (const dx of [-1.1, 1.1]) e2.add(cyl(0.045, 0.045, 2.1, M.green, 10).translateX(dx).translateY(1.05).translateZ(1.14));
  hot.push({ key: 'e2', pin: s2, mesh: e2, label: 'Sign · <b>' + other.label + '</b> · ' + other.routes.join(' ') + (other.only ? ' · ' + other.only : ''), shot: { pos: [L.e2x, SY + 2.4, 6.4], look: [L.e2x, SY + 1.9, -1], fov: 22 } });
  // street furniture: lamp posts, a hydrant, a hot dog cart, a few trees in pits
  for (const lx of [-22, -6, 8, 22]) { const p = lampPost(); p.position.set(lx, SY, sw0 + 0.6); add(p); }
  const hyd = new THREE.Group(); hyd.position.set(-9, SY, sw0 + 0.6); add(hyd); hyd.add(cyl(0.15, 0.18, 0.6, mat(0xd8382f, { roughness: 0.5 }), 12).translateY(0.3), cyl(0.17, 0.17, 0.08, mat(0xd8382f), 12).translateY(0.6));
  const cart = new THREE.Group(); cart.position.set(3, SY, sw0 + 1.3); add(cart);
  cart.add(box(1.8, 0.9, 0.9, metal(0xd5d8dc, 0.3), 0, 0.75, 0, { r: 0.05 }));
  cart.add(umbrella(), box(1.84, 0.1, 0.94, mat(0xe8452f, { roughness: 0.5 }), 0, 0.36, 0), box(0.5, 0.22, 0.5, metal(0xd5d8dc, 0.3), 0.45, 1.3, 0, { r: 0.04 }));
  for (const wx of [-0.7, 0.7]) { const wh = cyl(0.22, 0.22, 0.06, M.black, 14); wh.rotation.x = Math.PI / 2; wh.position.set(wx, 0.22, 0.47); cart.add(wh); }
  [[-12, sw0 + 0.9, 1], [13, sw0 + 0.9, 1.08], [-19, sw0 - 9.6, 0.95], [-3, sw0 - 9.6, 1.1], [10.5, sw0 - 9.6, 0.9], [24, sw0 - 9.6, 1.05]].forEach(([tx, tz, k], i) => { const tr = tree(i + seed, k); tr.position.set(tx, SY - (tz < sw0 ? 0.02 : 0), tz); tr.rotation.y = i * 1.7; add(tr); });
  // small things of a Manhattan corner, kept off the walking paths
  { const mb = mailbox(); mb.position.set(-10.2, SY, sw0 + 0.75); add(mb);
    [0xd8382f, 0xf2b632, 0x2f7d5b].forEach((c, i) => { const nb = newsBox(c); nb.position.set(-3.6 + i * 0.5, SY, sw0 + 0.6); nb.rotation.y = Math.PI; add(nb); });
    const tl = trafficLight(); tl.position.set(29.5, SY, sw0 - 9.2); add(tl); }

  // a yellow cab that drives by
  const cab = taxi(); add(cab);
  cab.position.set(L.x0, SY - 0.12, sw0 - 2.6);

  // green NYC street-name signs on a pole at the corner
  const pole = new THREE.Group(); pole.position.set(L.poleX, SY, sw0 + 0.5); add(pole);   // on the sidewalk between the two entrances, in the middle of the view
  pole.add(cyl(0.05, 0.06, 3.6, mat(0x5a5f66, { metalness: 0.4, roughness: 0.5 }), 10).translateY(1.8));
  streets.forEach((t, i) => {
    const tx = canvasTex(512, 96, (x, w, h) => { x.fillStyle = '#0f6b3a'; x.fillRect(0, 0, w, h); x.strokeStyle = '#fff'; x.lineWidth = 4; x.strokeRect(6, 6, w - 12, h - 12); font(x, 56); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(t, w / 2, h / 2 + 2); });
    const sgn = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.28, 0.03), [0, 0, 0, 0, 1, 1].map(k => k ? new THREE.MeshBasicMaterial({ map: tx, toneMapped: false, color: 0xdddddd }) : mat(0x0f6b3a)));
    sgn.position.set(i ? 0.08 : 0, 3.3 + i * 0.32, i ? 0 : 0.08); sgn.rotation.y = i ? Math.PI / 2 : 0; pole.add(sgn);
  });
  hot.push({ key: 'pole', mesh: pole, label: '<b>Street signs</b> · ' + streets.join(' & '), shot: { pos: [L.poleX - 2.5, SY + 3.2, sw0 + 4.5], look: [L.poleX, SY + 3.4, sw0 + 0.5] } });
  // exit signs over the downtown island (used at the arrival station)
  const exitSigns = [];
  if (exits) exits.forEach((e, ei) => {
    const sg = sign(1300, 220, (x, w, h) => { signRow(x, ['Exit', { gap: 8 }, { arrow: e.arrow || 'up' }, { gap: 8 }, e.text], 34, 86, 66); font(x, 40, '600'); x.fillStyle = '#d8d8d8'; x.fillText(e.sub, 40, 170); }, { scale: 1 / 400 });
    sg.position.set(e.x, 3.35, e.z ?? 1.0); add(sg); sg.children.forEach(c => (c.castShadow = false)); exitSigns.push(sg);
    for (const dx of [-1.4, 1.4]) add(box(0.03, L.platCeil - 3.35 - 0.28, 0.03, M.black, e.x + dx, (L.platCeil + 3.35 + 0.28) / 2, e.z ?? 1.0));
    hot.push({ key: 'exit' + ei, mesh: sg, label: `Sign · <b>Exit: ${e.text}</b>`, shot: { pos: [e.x, 2.5, 6.2], look: [e.x, 3.3, 1.0], fov: 22 } });
  });

  // =====================================================================
  // lights for the underground rooms
  // =====================================================================
  const lights = [];
  for (const [x, z] of [[-14, 0], [0, 0], [14, 0], [-8, -10.4], [10, -10.4]]) { const p = new THREE.PointLight(0xffe9c8, 5.6, 16, 1.4); p.position.set(x, L.platCeil - 0.7, z); add(p); lights.push(p); }
  for (const [x, z] of [[-6, -2], [6, -2], [-6, -11]]) { const p = new THREE.PointLight(0xffeed2, 5.6, 16, 1.4); p.position.set(x, L.mezzCeil - 0.6, z); add(p); lights.push(p); }

  // people waiting on both islands and walking in the mezzanine
  const extras = [];
  const coats = [0x6a8caf, 0x9c6b5a, 0x5b7a5e, 0xb48a4a, 0x7d6aa3, 0xc06b8a, 0x4f6d7a, 0xd39b52];
  const pr = rng(33);
  const spots = [[-19, -1.6, Math.PI], [-21.5, 1.2, 0.4], [9, -1.5, Math.PI], [14.5, 0.6, -2.5], [19, -1.4, 3.0], [-4, -9.0, 0.0], [6, -9.2, 0.2], [-16, -11.6, 0.3], [14, -9.4, -0.3]];
  spots.forEach(([x, z, ry], i) => { const p = person({ jacket: coats[i % coats.length], hair: [0x2a221e, 0x6b4a2b, 0x1b1716, 0x8a6a4a][i % 4], pony: pr() < 0.3, hat: pr() < 0.2 ? 0xd0443e : null, height: 0.95 + pr() * 0.12 }); p.position.set(x, 0, z); p.rotation.y = ry; add(p); extras.push(p); });
  [[11, -4.2, -1.6], [6, -12, 2.6], [-6, -6, 1.2], [13.5, 2.6, -2.4]].forEach(([x, z, ry], i) => { const p = person({ jacket: coats[(i + 3) % coats.length], hair: 0x2a221e, height: 1 + pr() * 0.1 }); p.position.set(x, L.mezz, z); p.rotation.y = ry; add(p); extras.push(p); });
  [[-3, 2.4, 1.8], [-24, -1.0, 0.8], [-8, 3.2, -1.2], [9.5, -3.6, 1.6]].forEach(([x, z, ry], i) => { const p = person({ jacket: coats[(i + 5) % coats.length], hair: 0x2a221e, height: 1 + pr() * 0.1, hat: i === 2 ? 0x3d6fd1 : null }); p.position.set(x, SY, z); p.rotation.y = ry; add(p); extras.push(p); });

  S.userData = { hot, entSign, drawClock, rows, rotors, gates, gateZ, globes, cab, extras, lights, M, agent, pole, e2, exitSigns, ent, pyl };
  return S;
}
