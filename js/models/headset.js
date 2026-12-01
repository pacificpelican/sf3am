// The silly AR headset the player wears while the AR Headset app is on: a chunky teal visor with goggle-eyes, a head strap, ear pods and
// a wobbling antenna with a pulsing orb. Origin = the head bone pivot (neck); `faceY` is the eye height in that space. Facing +z.
import * as THREE from 'three';
import { Builder } from './util.js';

const BODY = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.2 });
const GLOW = new THREE.MeshBasicMaterial({ color: 0x7ff6ff });
const ORB = new THREE.MeshBasicMaterial({ color: 0xff4fd8 });
const LENS = new THREE.SphereGeometry(1, 12, 8), STALK = new THREE.CylinderGeometry(0.004, 0.004, 0.16, 5);

export function makeHeadset(faceY = 0.15) {
  const g = new THREE.Group(); g.name = 'headset';
  const TEAL = 0x0e9aa7, DARK = 0x16313a, PINK = 0xff4fd8;
  const b = new Builder();
  b.box([0, faceY, 0.128], [0.27, 0.095, 0.09], TEAL, 0, { ao: 0 });
  b.sph([0, faceY, 0.128], [0.145, 0.06, 0.052], TEAL, 0, { w: 10, h: 6, ao: 0 });
  b.box([0, faceY - 0.058, 0.15], [0.05, 0.018, 0.05], DARK, 0, { ao: 0 }); // nose bridge
  b.torus([0, faceY + 0.01, 0], 0.113, 0.014, DARK, 0, { rs: 5, ts: 16, r: [Math.PI / 2, 0, 0] }); // strap around the head
  b.torus([0, faceY - 0.02, -0.005], 0.13, 0.011, DARK, 0, { rs: 5, ts: 16, r: [0, Math.PI / 2, 0], s: [1, 1, 0.9] }); // strap over the top
  for (const s of [-1, 1]) b.cyl([s * 0.118, faceY - 0.005, 0.0], 0.04, 0.04, 0.05, PINK, 0, { seg: 9, r: [0, 0, Math.PI / 2] }); // ear pods
  const body = new THREE.Mesh(b.build(false), BODY); body.castShadow = true; g.add(body);

  // oversized bug-eye lenses poking out of the visor
  const eyes = [];
  for (const s of [-1, 1]) {
    const rim = new THREE.Mesh(LENS, new THREE.MeshStandardMaterial({ color: DARK, roughness: 0.5 })); rim.scale.set(0.058, 0.058, 0.03); rim.position.set(s * 0.058, faceY, 0.178);
    const lens = new THREE.Mesh(LENS, GLOW.clone()); lens.scale.set(0.045, 0.045, 0.026); lens.position.set(s * 0.058, faceY, 0.186);
    g.add(rim, lens); eyes.push(lens);
  }

  // antenna with a pulsing orb
  const ant = new THREE.Group(); ant.position.set(0.05, faceY + 0.1, 0.05);
  const stalk = new THREE.Mesh(STALK, new THREE.MeshStandardMaterial({ color: DARK })); stalk.position.y = 0.08;
  const orb = new THREE.Mesh(LENS, ORB.clone()); orb.scale.setScalar(0.03); orb.position.y = 0.17;
  ant.add(stalk, orb); g.add(ant);

  g.userData.faceY = faceY;
  g.userData.update = t => {
    ant.rotation.z = Math.sin(t * 5) * 0.25; ant.rotation.x = Math.sin(t * 3.7) * 0.18;
    orb.scale.setScalar(0.03 * (1 + 0.35 * Math.sin(t * 8)));
    const h = (t * 0.25) % 1;
    for (let i = 0; i < eyes.length; i++) eyes[i].material.color.setHSL((h + i * 0.08) % 1, 1, 0.65);
    orb.material.color.setHSL((h + 0.5) % 1, 1, 0.62);
  };
  return g;
}
