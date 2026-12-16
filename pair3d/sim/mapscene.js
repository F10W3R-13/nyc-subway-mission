// Scene 1: the paper subway map on a table. It unfolds, the players stand on Times Sq like board-game pieces.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { person } from './people.js';
import { drawMap, MAP_W, MAP_H, STATIONS } from './papermap.js';
const lam = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, ...o });

export function buildMap() {
// ======================= scene 1: the paper map on a table =======================
const mapScene = new THREE.Scene();
mapScene.background = new THREE.Color(0x8fcdc4);
mapScene.userData.env = 0.08;   // the paper is white: keep the light low enough that the print stays dark on it
mapScene.add(new THREE.HemisphereLight(0xf2f6f5, 0xb5a78e, 0.5));
const sun = new THREE.DirectionalLight(0xffe9cc, 0.72); sun.position.set(-8, 14, 7); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 12, bottom: -12, near: 1, far: 40 }); sun.shadow.bias = -0.0015; sun.shadow.radius = 4;
mapScene.add(sun);
const table = new THREE.Mesh(new THREE.PlaneGeometry(80, 60), lam(0x8fcdc4)); table.rotation.x = -Math.PI / 2; table.receiveShadow = true; mapScene.add(table);

const PW = 16, PH = 12, FOLDS = 4, pw = PW / FOLDS;                 // paper size in world units
const mapCanvas = drawMap(FOLDS);
const tex = new THREE.CanvasTexture(mapCanvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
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
const T = STATIONS.s57, tW = px2w(T.x, T.y);
const pawnA = person(KIDS.A), pawnB = person(KIDS.B);
[pawnA, pawnB].forEach((p, i) => { p.scale.setScalar(1.9); p.position.set(tW.x + (i ? 0.85 : 0.25), 0.03, tW.z - 0.7); p.rotation.y = i ? -0.3 : 0.3; mapScene.add(p); });
const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.54, 40), new THREE.MeshBasicMaterial({ color: 0xffcf3f, transparent: true, opacity: 0.9, toneMapped: false }));
ring.rotation.x = -Math.PI / 2; ring.position.set(tW.x, 0.04, tW.z); mapScene.add(ring);


  const SHOT = {
    wide:  { pos: [0, 21.5, 13.5], look: [0, 0, 0.6], fov: 30, explore: { minDist: 8, maxDist: 34, maxPolar: 1.2, box: [[-8, 0, -6], [8, 2, 6]] } },
    start: { pos: [tW.x + 3.2, 7.4, tW.z + 6.2], look: [tW.x + 0.4, 0, tW.z + 0.4], fov: 30 },
    dive:  { pos: [tW.x + 0.06, 1.6, tW.z + 0.5], look: [tW.x, 0, tW.z], fov: 30 },
  };
  // each level starts somewhere else: move the pawns, the ring and the two start shots there
  function setStart(key) {
    const S = STATIONS[key], p = px2w(S.x, S.y); tW.copy(p); U.tW = tW;
    ring.position.set(p.x, 0.04, p.z); [pawnA, pawnB].forEach((q, i) => q.position.set(p.x + (i ? 0.85 : 0.25), 0.03, p.z - 0.7));
    Object.assign(SHOT.start, { pos: [p.x + 3.2, 7.4, p.z + 6.2], look: [p.x + 0.4, 0, p.z + 0.4] }); Object.assign(SHOT.dive, { pos: [p.x + 0.06, 1.6, p.z + 0.5], look: [p.x, 0, p.z] });
  }
  const U = { setFold, ring, pawns: [pawnA, pawnB], SHOT, tW, hot: [], px2w, mapCanvas, STATIONS, setStart, people: [pawnA, pawnB] };
  mapScene.userData = U;
  return mapScene;
}
export const KIDS = {
  A: { name: 'Minji', jacket: 0xf0694a, hair: 0x3b2620, pony: true },
  B: { name: 'Junho', jacket: 0x3f7fe6, hair: 0x221a18 },
};
