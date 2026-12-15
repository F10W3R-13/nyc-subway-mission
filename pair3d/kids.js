// The two toy figures (shared by the map game and the station scenes).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
const lambert = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, ...extra });

export function kid({ jacket, hair, pony = false, pants = 0x2f3550 }) {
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
export const KIDS = {
  A: { name: 'Minji', jacket: 0xf0694a, hair: 0x3b2620, pony: true, ring: '#f0694a' },
  B: { name: 'Junho', jacket: 0x3f7fe6, hair: 0x221a18, pony: false, ring: '#3f7fe6' },
};
