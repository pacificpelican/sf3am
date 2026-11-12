// Geometry helpers for the model factories: tiny geometry merger ("Builder"), lofted tubes,
// rigid/blended skinning helpers and shared materials. No world dependencies.
import * as THREE from 'three';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const _v = new THREE.Vector3(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _n3 = new THREE.Matrix3();
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();

export const TAU = Math.PI * 2;
export const col = h => (h && h.isColor) ? h.clone() : new THREE.Color(h);
export const mixCol = (a, b, t) => col(a).lerp(col(b), t);
export const shade = (h, f) => col(h).multiplyScalar(f);
const ss = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- Builder
export class Builder {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.uv = []; this.idx = []; this.si = []; this.sw = []; this.n = 0; }

  // geo: BufferGeometry. o: {p:[x,y,z], r:[rx,ry,rz], s:number|[x,y,z], c:tint, bone, blend:{a,b,axis,from,to}, ao, tri, uvs, order}
  add(geo, o = {}) {
    const posA = geo.attributes.position, norA = geo.attributes.normal, uvA = geo.attributes.uv, colA = geo.attributes.color;
    const cnt = posA.count, p = o.p || [0, 0, 0], r = o.r || [0, 0, 0];
    const sc = o.s == null ? [1, 1, 1] : (typeof o.s === 'number' ? [o.s, o.s, o.s] : o.s);
    _e.set(r[0], r[1], r[2], o.order || 'XYZ'); _q.setFromEuler(_e);
    _m.compose(_v.set(p[0], p[1], p[2]), _q, _s.set(sc[0], sc[1], sc[2]));
    _n3.getNormalMatrix(_m);
    const flip = _m.determinant() < 0;
    const tint = o.c != null ? col(o.c) : null;
    const ao = o.ao == null ? 0.14 : o.ao;
    const bone = o.bone || 0, bl = o.blend;
    const base = this.n;
    for (let i = 0; i < cnt; i++) {
      _v.fromBufferAttribute(posA, i).applyMatrix4(_m);
      this.pos.push(_v.x, _v.y, _v.z);
      _p.fromBufferAttribute(norA, i).applyNormalMatrix(_n3).normalize();
      this.nor.push(_p.x, _p.y, _p.z);
      let cr = 1, cg = 1, cb = 1;
      if (colA) { cr = colA.getX(i); cg = colA.getY(i); cb = colA.getZ(i); }
      if (tint) { cr *= tint.r; cg *= tint.g; cb *= tint.b; }
      const f = 1 - ao * (1 - (_p.y * 0.5 + 0.5)); // cheap sky/ground occlusion
      this.col.push(cr * f, cg * f, cb * f);
      this.uv.push(uvA ? uvA.getX(i) : 0, uvA ? uvA.getY(i) : 0);
      if (bl) {
        const t = ss((_v.getComponent(bl.axis == null ? 1 : bl.axis) - bl.from) / (bl.to - bl.from));
        this.si.push(bl.a, bl.b, 0, 0); this.sw.push(1 - t, t, 0, 0);
      } else { this.si.push(bone, 0, 0, 0); this.sw.push(1, 0, 0, 0); }
    }
    this.n += cnt;
    const idx = geo.index, tris = (idx ? idx.count : cnt) / 3;
    const ix = k => base + (idx ? idx.getX(k) : k);
    if (!o.tri) {
      for (let t = 0; t < tris; t++) {
        const a = ix(t * 3), b = ix(t * 3 + 1), c = ix(t * 3 + 2);
        if (flip) this.idx.push(a, c, b); else this.idx.push(a, b, c);
      }
    } else { // un-welded copy with box-projected uvs (for procedural coat textures)
      const k = o.uvs || 1;
      for (let t = 0; t < tris; t++) {
        const v3 = [ix(t * 3), ix(t * 3 + 1), ix(t * 3 + 2)];
        _a.set(this.pos[v3[0] * 3], this.pos[v3[0] * 3 + 1], this.pos[v3[0] * 3 + 2]);
        _b.set(this.pos[v3[1] * 3], this.pos[v3[1] * 3 + 1], this.pos[v3[1] * 3 + 2]);
        _c.set(this.pos[v3[2] * 3], this.pos[v3[2] * 3 + 1], this.pos[v3[2] * 3 + 2]);
        const nx = _b.sub(_a).cross(_c.sub(_a));
        const ax = Math.abs(nx.x), ay = Math.abs(nx.y), az = Math.abs(nx.z);
        const out = [];
        for (const v of v3) {
          const nv = this.n++;
          for (let j = 0; j < 3; j++) { this.pos.push(this.pos[v * 3 + j]); this.nor.push(this.nor[v * 3 + j]); this.col.push(this.col[v * 3 + j]); }
          for (let j = 0; j < 4; j++) { this.si.push(this.si[v * 4 + j]); this.sw.push(this.sw[v * 4 + j]); }
          const x = this.pos[v * 3], y = this.pos[v * 3 + 1], z = this.pos[v * 3 + 2];
          if (ax >= ay && ax >= az) this.uv.push(z * k, y * k); else if (ay >= az) this.uv.push(x * k, z * k); else this.uv.push(x * k, y * k);
          out.push(nv);
        }
        if (flip) this.idx.push(out[0], out[2], out[1]); else this.idx.push(out[0], out[1], out[2]);
      }
    }
    return this;
  }

  sph(p, r, c, bone = 0, o = {}) {
    const s = typeof r === 'number' ? [r, r, r] : r;
    return this.add(new THREE.SphereGeometry(1, o.w || 10, o.h || 7), { p, s, c, bone, ...o });
  }
  box(p, s, c, bone = 0, o = {}) { return this.add(new THREE.BoxGeometry(1, 1, 1), { p, s, c, bone, ...o }); }
  // cylinder/frustum: radii top/bottom, height; axis along Y (use r to rotate)
  cyl(p, rt, rb, h, c, bone = 0, o = {}) {
    const g = new THREE.CylinderGeometry(rt, rb, h, o.seg || 10, 1, !!o.open);
    return this.add(g, { p, c, bone, ...o });
  }
  cone(p, r, h, c, bone = 0, o = {}) { return this.add(new THREE.ConeGeometry(r, h, o.seg || 8, 1), { p, c, bone, ...o }); }
  torus(p, R, t, c, bone = 0, o = {}) { return this.add(new THREE.TorusGeometry(R, t, o.rs || 5, o.ts || 12, o.arc || TAU), { p, c, bone, ...o }); }
  loft(secs, seg, o = {}) { return this.add(loft(secs, seg, o), { ...o, p: o.at }); }

  build(skinned = true) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    if (skinned) {
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4));
      g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    }
    g.setIndex(this.n > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    g.userData.tris = this.idx.length / 3;
    return g;
  }
}

// ---------------------------------------------------------------- loft
// Sections: {p:[x,y,z] centre, r:[a,b] half sizes, n:superellipse exponent (2=ellipse), c:color}
// axis 'y': ring in XZ (a=x, b=z). axis 'z': ring in XY (a=x, b=y). axis 'x': ring in ZY (a=z, b=y)
// r=[0,0] collapses the ring to a single point (closed pole).
const spow = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);
export function loft(secs, seg = 10, o = {}) {
  const axis = o.axis || 'y', pos = [], uv = [], colr = [], idx = [], ring = [];
  const hasC = secs.some(s => s.c != null);
  for (let i = 0; i < secs.length; i++) {
    const s = secs[i], e = 2 / (s.n || o.n || 2), cc = hasC ? col(s.c != null ? s.c : 0xffffff) : null;
    const pole = Math.abs(s.r[0]) < 1e-6 && Math.abs(s.r[1]) < 1e-6;
    const cnt = pole ? 1 : seg, start = pos.length / 3;
    for (let k = 0; k < cnt; k++) {
      const ph = (k / seg) * TAU, ca = pole ? 0 : spow(Math.cos(ph), e) * s.r[0], sa = pole ? 0 : spow(Math.sin(ph), e) * s.r[1];
      let x = s.p[0], y = s.p[1], z = s.p[2];
      if (axis === 'y') { x += ca; z += sa; } else if (axis === 'z') { x += ca; y += sa; } else { z += ca; y += sa; }
      pos.push(x, y, z); uv.push(k / seg, i / Math.max(1, secs.length - 1));
      if (cc) colr.push(cc.r, cc.g, cc.b);
    }
    ring.push({ start, pole });
  }
  const at = (i, k) => ring[i].pole ? ring[i].start : ring[i].start + (k % seg);
  for (let i = 0; i < secs.length - 1; i++) {
    for (let k = 0; k < seg; k++) {
      const a = at(i, k), b = at(i, k + 1), c = at(i + 1, k), d = at(i + 1, k + 1);
      if (a !== b) idx.push(a, b, c);
      if (c !== d && b !== d) idx.push(b, d, c);
    }
  }
  // orient outward: signed volume around centroid
  let vol = 0; const cx = new THREE.Vector3();
  for (let i = 0; i < pos.length; i += 3) cx.add(_v.set(pos[i], pos[i + 1], pos[i + 2]));
  cx.multiplyScalar(3 / pos.length);
  for (let t = 0; t < idx.length; t += 3) {
    _a.set(pos[idx[t] * 3], pos[idx[t] * 3 + 1], pos[idx[t] * 3 + 2]).sub(cx);
    _b.set(pos[idx[t + 1] * 3], pos[idx[t + 1] * 3 + 1], pos[idx[t + 1] * 3 + 2]).sub(cx);
    _c.set(pos[idx[t + 2] * 3], pos[idx[t + 2] * 3 + 1], pos[idx[t + 2] * 3 + 2]).sub(cx);
    vol += _a.dot(_b.cross(_c));
  }
  if (vol < 0) for (let t = 0; t < idx.length; t += 3) { const x = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = x; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (hasC) g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Section shorthand: S(x,y,z, a,b, color, exponent)
export const S = (x, y, z, a, b, c, n) => ({ p: [x, y, z], r: [a, b], c, n });

// ---------------------------------------------------------------- rig
// defs: [{n:'name', par:index|-1, p:[x,y,z] (rest-pose pivot in model space)}]
export function makeBones(defs) {
  const bones = defs.map(d => { const b = new THREE.Bone(); b.name = d.n; return b; });
  defs.forEach((d, i) => {
    if (d.par >= 0) { const pp = defs[d.par].p; bones[i].position.set(d.p[0] - pp[0], d.p[1] - pp[1], d.p[2] - pp[2]); bones[d.par].add(bones[i]); }
    else bones[i].position.set(d.p[0], d.p[1], d.p[2]);
  });
  return bones;
}

export function skinnedMesh(geo, mat, defs, pad = 1.35) {
  const bones = makeBones(defs);
  const mesh = new THREE.SkinnedMesh(geo, mat);
  mesh.add(bones[0]);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones));
  mesh.boundingSphere = geo.boundingSphere.clone(); mesh.boundingSphere.radius *= pad;
  mesh.boundingBox = geo.boundingBox.clone();
  mesh.castShadow = true;
  return { mesh, bones };
}

// ---------------------------------------------------------------- materials (shared)
export const MAT = {
  vc: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.0 }),
  vcShiny: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.25 }),
  vcMatte: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0.0 }),
  vcDouble: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.0, side: THREE.DoubleSide }),
};

export function plainMesh(geo, mat, shadow = true) {
  const m = new THREE.Mesh(geo, mat); m.castShadow = shadow; return m;
}

// small deterministic RNG for model variety (independent of core.js)
export function hashStr(s) { let h = 2166136261 >>> 0; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
export function mkRng(seed) {
  let s = (typeof seed === 'string' ? hashStr(seed) : (seed == null ? (Math.random() * 4294967296) : seed)) >>> 0 || 1;
  const f = () => { let t = (s += 0x6D2B79F5); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  f.pick = a => a[Math.floor(f() * a.length) % a.length];
  f.range = (a, b) => a + (b - a) * f();
  return f;
}

export function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 4;
  return t;
}
