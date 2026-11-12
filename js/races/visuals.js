// Light-blue race route dressing: instanced flare posts on both sides, checkpoint arches, finish line, next-checkpoint beam, hurdles.
import * as THREE from 'three';
import { G } from '../core.js';
import { sampleRoute } from './route.js';

const BLUE = 0x7fdcff;
let shared = null;

// soft gradient textures: 'r' = radial glow, 'v' = vertical fade (bright at the bottom)
function gradTex(kind) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d');
  if (kind === 'r') {
    const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,.55)'); gr.addColorStop(0.6, 'rgba(255,255,255,.14)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
  } else {
    const gr = x.createLinearGradient(0, 64, 0, 0);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function mats() {
  if (shared) return shared;
  const g = {
    pole: new THREE.CylinderGeometry(0.07, 0.11, 1.5, 6).translate(0, 0.75, 0),
    lamp: new THREE.SphereGeometry(0.2, 12, 8),
    shaft: new THREE.CylinderGeometry(0.07, 0.3, 6, 10, 1, true).translate(0, 3.2, 0),
    arch: new THREE.TorusGeometry(1, 0.075, 6, 28, Math.PI),
    beam: new THREE.CylinderGeometry(1.1, 1.1, 80, 14, 1, true).translate(0, 40, 0),
    post: new THREE.CylinderGeometry(0.07, 0.07, 1.25, 6).translate(0, 0.62, 0),
    rail: new THREE.BoxGeometry(1, 0.13, 0.13),
    strip: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
  };
  const add = (c, o, blend = THREE.AdditiveBlending) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, blending: blend, depthWrite: false, fog: false, side: THREE.DoubleSide });
  const m = {
    pole: new THREE.MeshStandardMaterial({ color: 0x2b3a5a, roughness: 0.6, emissive: 0x2d7fc0, emissiveIntensity: 0.55 }),
    lamp: new THREE.MeshBasicMaterial({ color: 0xe8fbff, toneMapped: false, fog: false }),
    shaft: new THREE.MeshBasicMaterial({ map: gradTex('v'), color: 0x8fdcff, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide }),
    pool: new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
    glow: new THREE.PointsMaterial({ map: gradTex('r'), color: 0xa6e6ff, size: 3.6, sizeAttenuation: true, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
    arch: new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, fog: false, transparent: true, opacity: 0.9 }),
    beam: add(BLUE, 0.22),
    post: new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.7 }),
    rail: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }),
  };
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 16;
  const x = cv.getContext('2d');
  for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) { x.fillStyle = (i + j) % 2 ? '#1b1033' : '#f6f1e6'; x.fillRect(i * 4, j * 4, 4, 4); }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.NearestFilter;
  m.finish = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.92, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  m.start = new THREE.MeshBasicMaterial({ color: BLUE, transparent: true, opacity: 0.55, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false });
  shared = { g, m };
  return shared;
}

const _o = new THREE.Object3D(), _s = { x: 0, z: 0, tx: 0, tz: 0, y: 0, h: 0 }, _c = new THREE.Color();

function inst(geo, mat, count) {
  const im = new THREE.InstancedMesh(geo, mat, Math.max(1, count));
  im.frustumCulled = false; im.castShadow = false; im.receiveShadow = false; im.count = count;
  return im;
}

/**
 * @param route built by buildRoute
 * @param o {lapLen, cpPos:[s..] for one lap, jumpS:[s..], startS:0, finishS: D}
 */
export function buildVisuals(route, o) {
  const { g, m } = mats(), grp = new THREE.Group(); grp.name = 'race-route';
  const hw = route.hw, W = G.world;
  const spacing = o.flareEvery || 14, L = route.len;
  const nPost = route.closed ? Math.floor(L / spacing) : Math.floor(L / spacing) + 1;
  const total = nPost * 2;
  const poles = inst(g.pole, m.pole, total), lamps = inst(g.lamp, m.lamp, total), shafts = inst(g.shaft, m.shaft, total);
  const glowPos = new Float32Array(total * 3);
  let k = 0;
  for (let i = 0; i < nPost; i++) {
    sampleRoute(route, i * (L / (route.closed ? nPost : Math.max(1, nPost - 1))), _s);
    for (const side of [-1, 1]) {
      const px = _s.x + -_s.tz * hw * side, pz = _s.z + _s.tx * hw * side, py = W.groundAt(px, pz);
      _o.position.set(px, py, pz); _o.rotation.set(0, 0, 0); _o.scale.set(1, 1, 1); _o.updateMatrix(); poles.setMatrixAt(k, _o.matrix);
      _o.position.set(px, py + 1.6, pz); _o.updateMatrix(); lamps.setMatrixAt(k, _o.matrix);
      _o.position.set(px, py + 1.4, pz); _o.updateMatrix(); shafts.setMatrixAt(k, _o.matrix);
      glowPos[k * 3] = px; glowPos[k * 3 + 1] = py + 1.62; glowPos[k * 3 + 2] = pz;
      k++;
    }
  }
  const glowGeo = new THREE.BufferGeometry(); glowGeo.setAttribute('position', new THREE.BufferAttribute(glowPos, 3));
  const glow = new THREE.Points(glowGeo, m.glow); glow.frustumCulled = false; glow.renderOrder = 4;
  shafts.renderOrder = 3;

  // glowing light-blue edge ribbons that hug the terrain (one per side); vertex colours fade to black (additive) at the edges
  const segN = route.closed ? route.n : route.n - 1, rv = [], rc = [], ri = [];
  for (const side of [-1, 1]) {
    const base = rv.length / 3, e = hw - 0.6;
    for (let i = 0; i <= segN; i++) {
      const j = i % route.n, tx = route.TX[j], tz = route.TZ[j];
      for (const off of [-1, 0, 1]) {
        const px = route.X[j] + -tz * (e * side + off), pz = route.Z[j] + tx * (e * side + off);
        rv.push(px, W.groundAt(px, pz) + 0.2, pz);
        if (off) rc.push(0, 0, 0); else rc.push(0.16, 0.5, 1);
      }
      if (i < segN) { const a = base + i * 3; ri.push(a, a + 1, a + 3, a + 1, a + 4, a + 3, a + 1, a + 2, a + 4, a + 2, a + 5, a + 4); }
    }
  }
  const ribGeo = new THREE.BufferGeometry();
  ribGeo.setAttribute('position', new THREE.Float32BufferAttribute(rv, 3)); ribGeo.setAttribute('color', new THREE.Float32BufferAttribute(rc, 3)); ribGeo.setIndex(ri);
  const ribbons = new THREE.Mesh(ribGeo, m.pool); ribbons.frustumCulled = false; ribbons.renderOrder = 1;
  grp.add(poles, lamps, ribbons, shafts, glow);

  // checkpoint arches (one lap's worth, repeated by position for later laps)
  const arches = inst(g.arch, m.arch, o.cpPos.length);
  o.cpPos.forEach((s, i) => {
    sampleRoute(route, s, _s);
    _o.position.set(_s.x, W.groundAt(_s.x, _s.z), _s.z); _o.rotation.set(0, _s.h, 0); _o.scale.set(hw, hw * 0.95, hw * 0.8); _o.updateMatrix();
    arches.setMatrixAt(i, _o.matrix); arches.setColorAt(i, _c.set(0x9fdcff));
  });
  grp.add(arches);

  // start + finish strips
  const strip = (s, mat, depth) => {
    sampleRoute(route, s, _s);
    const mesh = new THREE.Mesh(g.strip, mat);
    mesh.position.set(_s.x, W.groundAt(_s.x, _s.z) + 0.14, _s.z); mesh.rotation.y = _s.h; mesh.scale.set(hw * 2, 1, depth);
    mesh.renderOrder = 2; grp.add(mesh); return mesh;
  };
  if (!route.closed) strip(0, m.start, 1.2);
  strip(o.finishS, m.finish, 3);

  // next-checkpoint beam
  const beam = new THREE.Mesh(g.beam, m.beam); beam.frustumCulled = false; beam.renderOrder = 3; grp.add(beam);

  // hurdles
  let jumpPosts = null, jumpRails = null;
  if (o.jumpS && o.jumpS.length) {
    const n = o.jumpS.length;
    jumpPosts = inst(g.post, m.post, n * 2); jumpRails = inst(g.rail, m.rail, n * 2);
    o.jumpS.forEach((s, i) => {
      sampleRoute(route, s, _s);
      const w2 = hw * 0.62, rx = -_s.tz, rz = _s.tx, cy = W.groundAt(_s.x, _s.z);
      for (const side of [-1, 1]) {
        _o.position.set(_s.x + rx * w2 * side, cy, _s.z + rz * w2 * side); _o.rotation.set(0, 0, 0); _o.scale.set(1, 1, 1); _o.updateMatrix(); jumpPosts.setMatrixAt(i * 2 + (side > 0 ? 1 : 0), _o.matrix);
      }
      for (let r = 0; r < 2; r++) {
        _o.position.set(_s.x, cy + 0.55 + r * 0.45, _s.z); _o.rotation.set(0, _s.h, 0); _o.scale.set(w2 * 2, 1, 1); _o.updateMatrix();
        jumpRails.setMatrixAt(i * 2 + r, _o.matrix); jumpRails.setColorAt(i * 2 + r, _c.set(r ? 0xff8a2b : 0xf6f1e6));
      }
    });
    grp.add(jumpPosts, jumpRails);
  }
  let nextIdx = -1;
  const api = {
    group: grp,
    setNext(lapIdx, pos) {
      if (lapIdx !== nextIdx) {
        if (nextIdx >= 0) arches.setColorAt(nextIdx, _c.set(0x9fdcff));
        if (lapIdx >= 0) arches.setColorAt(lapIdx, _c.set(0xffffff));
        arches.instanceColor && (arches.instanceColor.needsUpdate = true);
        nextIdx = lapIdx;
      }
      beam.visible = !!pos; if (pos) beam.position.set(pos.x, W.groundAt(pos.x, pos.z), pos.z);
    },
    update(t) {
      m.pool.opacity = 0.75 + 0.15 * Math.sin(t * 4); m.shaft.opacity = 0.36 + 0.06 * Math.sin(t * 4 + 1); m.glow.size = 3.6 + 0.35 * Math.sin(t * 5);
      m.beam.opacity = 0.18 + 0.07 * Math.sin(t * 3);
    },
    dispose() {
      grp.parent && grp.parent.remove(grp);
      for (const c of grp.children) { if (c.isInstancedMesh) c.dispose(); else if (c.isPoints || c.isMesh) c.geometry.dispose(); }
    },
  };
  return api;
}
