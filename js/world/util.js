// Math / hashing / mesh-building helpers for the world module.
import * as THREE from 'three';

export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export function hash2(ix, iz, s = 0) {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iz | 0, 668265263) ^ Math.imul(s | 0, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
export function vnoise(x, z, s = 0) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz, s), b = hash2(ix + 1, iz, s), c = hash2(ix, iz + 1, s), d = hash2(ix + 1, iz + 1, s);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}
export function fbm(x, z, oct = 3, s = 0) {
  let v = 0, a = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { v += a * vnoise(x * f, z * f, s + i * 17); f *= 2.03; a *= 0.5; }
  return v;
}

const LUT = new Uint8Array(256); for (let i = 0; i < 256; i++) LUT[i] = Math.round(Math.pow(i / 255, 2.2) * 255);
export function mixHex(c1, c2, t) {
  const r = ((c1 >> 16) & 255) * (1 - t) + ((c2 >> 16) & 255) * t;
  const g = ((c1 >> 8) & 255) * (1 - t) + ((c2 >> 8) & 255) * t;
  const b = (c1 & 255) * (1 - t) + (c2 & 255) * t;
  return ((r | 0) << 16) | ((g | 0) << 8) | (b | 0);
}
export function shadeHex(c, k) {
  const r = clamp(((c >> 16) & 255) * k, 0, 255), g = clamp(((c >> 8) & 255) * k, 0, 255), b = clamp((c & 255) * k, 0, 255);
  return ((r | 0) << 16) | ((g | 0) << 8) | (b | 0);
}

const PHI = (1 + Math.sqrt(5)) / 2, IL = Math.hypot(1, PHI);
const ICO_V = [[-1, PHI, 0], [1, PHI, 0], [-1, -PHI, 0], [1, -PHI, 0], [0, -1, PHI], [0, 1, PHI], [0, -1, -PHI], [0, 1, -PHI], [PHI, 0, -1], [PHI, 0, 1], [-PHI, 0, -1], [-PHI, 0, 1]].map(v => v.map(c => c / IL));
const ICO_F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
// Growable vertex builder. Attributes: position, normal, color(RGBA u8).
// ext=true adds: trim (RGBA u8), uv (repeat units), aux (vec4: seed, tileLayer, litBias, 0) used by the facade shader.
// Solids: call setRef(x,y,z) with an interior point; quads/tris are then auto-wound to face away from it.
// Local frame for oriented primitives: forward f=(sin h, cos h), lateral l=(cos h, -sin h); a building's front is +f.
export class MeshBuilder {
  constructor(ext = false, cap = 2048) {
    this.ext = ext; this.n = 0; this.ni = 0; this.cap = cap;
    this.pos = new Float32Array(cap * 3); this.nrm = new Float32Array(cap * 3); this.col = new Uint8Array(cap * 4);
    this.idx = new Uint32Array(cap * 3);
    if (ext) { this.trim = new Uint8Array(cap * 4); this.uv = new Float32Array(cap * 2); this.aux = new Uint8Array(cap * 4); }
    this.c = 0xffffff; this.t = 0xffffff; this.seed = 0; this.tile = 0; this.lit = 0; this.glow = 0; this.alpha = 255;
    this.hasRef = false; this.rx = 0; this.ry = 0; this.rz = 0;
  }
  setRef(x, y, z) { this.hasRef = true; this.rx = x; this.ry = y; this.rz = z; }
  clearRef() { this.hasRef = false; }
  get count() { return this.n; }
  _grow(add) {
    if (this.n + add <= this.cap) return;
    let cap = this.cap; while (cap < this.n + add) cap *= 2;
    const g = (a, k, T = Float32Array) => { const b = new T(cap * k); b.set(a.subarray(0, this.n * k)); return b; };
    this.pos = g(this.pos, 3); this.nrm = g(this.nrm, 3); this.col = g(this.col, 4, Uint8Array);
    if (this.ext) { this.trim = g(this.trim, 4, Uint8Array); this.uv = g(this.uv, 2); this.aux = g(this.aux, 4, Uint8Array); }
    const ni = new Uint32Array(cap * 3); ni.set(this.idx.subarray(0, this.ni)); this.idx = ni;
    this.cap = cap;
  }
  _v(x, y, z, nx, ny, nz, u, v) {
    const i = this.n++;
    const p = i * 3; this.pos[p] = x; this.pos[p + 1] = y; this.pos[p + 2] = z;
    this.nrm[p] = nx; this.nrm[p + 1] = ny; this.nrm[p + 2] = nz;
    const c = this.c, j = i * 4;
    this.col[j] = LUT[(c >> 16) & 255]; this.col[j + 1] = LUT[(c >> 8) & 255]; this.col[j + 2] = LUT[c & 255]; this.col[j + 3] = this.alpha;
    if (this.ext) {
      const t = this.t;
      this.trim[j] = LUT[(t >> 16) & 255]; this.trim[j + 1] = LUT[(t >> 8) & 255]; this.trim[j + 2] = LUT[t & 255]; this.trim[j + 3] = 255;
      this.uv[i * 2] = u; this.uv[i * 2 + 1] = v;
      this.aux[j] = this.seed * 255; this.aux[j + 1] = this.tile < 0 ? 255 : this.tile; this.aux[j + 2] = this.lit * 255; this.aux[j + 3] = this.glow * 255;
    }
    return i;
  }
  // a(bottom-left) b(bottom-right) c(top-right) d(top-left) seen from outside. uv rect optional.
  quad(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, u0 = 0, v0 = 0, u1 = 1, v1 = 1) {
    this._grow(4);
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = dx - ax, vy = dy - ay, vz = dz - az;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz); if (l < 1e-9) return; nx /= l; ny /= l; nz /= l;
    let flip = false;
    if (this.hasRef) {
      const mx = (ax + cx) * 0.5 - this.rx, my = (ay + cy) * 0.5 - this.ry, mz = (az + cz) * 0.5 - this.rz;
      if (nx * mx + ny * my + nz * mz < 0) flip = true;
    }
    if (flip) { nx = -nx; ny = -ny; nz = -nz; }
    const i = this._v(ax, ay, az, nx, ny, nz, u0, v0);
    this._v(bx, by, bz, nx, ny, nz, u1, v0); this._v(cx, cy, cz, nx, ny, nz, u1, v1); this._v(dx, dy, dz, nx, ny, nz, u0, v1);
    const k = this.ni;
    if (!flip) { this.idx[k] = i; this.idx[k + 1] = i + 1; this.idx[k + 2] = i + 2; this.idx[k + 3] = i; this.idx[k + 4] = i + 2; this.idx[k + 5] = i + 3; }
    else { this.idx[k] = i; this.idx[k + 1] = i + 2; this.idx[k + 2] = i + 1; this.idx[k + 3] = i; this.idx[k + 4] = i + 3; this.idx[k + 5] = i + 2; }
    this.ni += 6;
  }
  tri(ax, ay, az, bx, by, bz, cx, cy, cz, ua = 0, va = 0, ub = 1, vb = 0, uc = 0.5, vc = 1) {
    this._grow(3);
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz); if (l < 1e-9) return; nx /= l; ny /= l; nz /= l;
    let flip = false;
    if (this.hasRef) {
      const mx = (ax + bx + cx) / 3 - this.rx, my = (ay + by + cy) / 3 - this.ry, mz = (az + bz + cz) / 3 - this.rz;
      if (nx * mx + ny * my + nz * mz < 0) flip = true;
    }
    if (flip) { nx = -nx; ny = -ny; nz = -nz; }
    const i = this._v(ax, ay, az, nx, ny, nz, ua, va);
    this._v(bx, by, bz, nx, ny, nz, ub, vb); this._v(cx, cy, cz, nx, ny, nz, uc, vc);
    const k = this.ni;
    if (!flip) { this.idx[k] = i; this.idx[k + 1] = i + 1; this.idx[k + 2] = i + 2; } else { this.idx[k] = i; this.idx[k + 1] = i + 2; this.idx[k + 2] = i + 1; }
    this.ni += 3;
  }
  // wall between two ground points (left->right as seen from outside), uv in repeat units
  wall(x0, z0, x1, z1, y0, y1, ur = 1, vr = 1) {
    this.quad(x0, y0, z0, x1, y0, z1, x1, y1, z1, x0, y1, z0, 0, 0, ur, vr);
  }
  // oriented box: center (cx,cz), bottom y0, sizes sx (lateral) sy sz (forward), heading h
  box(cx, y0, cz, sx, sy, sz, h = 0, skipBottom = true, skipTop = false) {
    const s = Math.sin(h), co = Math.cos(h), hx = sx / 2, hz = sz / 2, y1 = y0 + sy;
    const lx = co, lz = -s, fx = s, fz = co;
    const x00 = cx - lx * hx - fx * hz, z00 = cz - lz * hx - fz * hz; // (-hx,-hz)
    const x10 = cx + lx * hx - fx * hz, z10 = cz + lz * hx - fz * hz; // (+hx,-hz)
    const x11 = cx + lx * hx + fx * hz, z11 = cz + lz * hx + fz * hz; // (+hx,+hz)
    const x01 = cx - lx * hx + fx * hz, z01 = cz - lz * hx + fz * hz; // (-hx,+hz)
    const had = this.hasRef; this.setRef(cx, y0 + sy / 2, cz);
    this.quad(x01, y0, z01, x11, y0, z11, x11, y1, z11, x01, y1, z01);
    this.quad(x10, y0, z10, x00, y0, z00, x00, y1, z00, x10, y1, z10);
    this.quad(x11, y0, z11, x10, y0, z10, x10, y1, z10, x11, y1, z11);
    this.quad(x00, y0, z00, x01, y0, z01, x01, y1, z01, x00, y1, z00);
    if (!skipTop) this.quad(x01, y1, z01, x11, y1, z11, x10, y1, z10, x00, y1, z00);
    if (!skipBottom) this.quad(x00, y0, z00, x10, y0, z10, x11, y0, z11, x01, y0, z01);
    if (!had) this.clearRef();
  }
  // upright n-gon frustum (r0 bottom radius, r1 top radius)
  cyl(cx, y0, cz, r0, r1, hgt, n = 8, rot = 0, capTop = true) {
    const y1 = y0 + hgt, had = this.hasRef; this.setRef(cx, y0 + hgt / 2, cz);
    for (let i = 0; i < n; i++) {
      const a0 = rot + (i / n) * TAU, a1 = rot + ((i + 1) / n) * TAU;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      this.quad(cx + c0 * r0, y0, cz + s0 * r0, cx + c1 * r0, y0, cz + s1 * r0, cx + c1 * r1, y1, cz + s1 * r1, cx + c0 * r1, y1, cz + s0 * r1);
      if (capTop && r1 > 0.001) this.tri(cx, y1, cz, cx + c0 * r1, y1, cz + s0 * r1, cx + c1 * r1, y1, cz + s1 * r1);
    }
    if (!had) this.clearRef();
  }
  // pitched roof. ridgeLat: ridge runs along the lateral axis (building width). ov = eave overhang.
  gable(cx, y0, cz, sx, sz, hgt, h, ridgeLat, ov = 0.3, ends = true) {
    const s = Math.sin(h), co = Math.cos(h), hx = sx / 2 + ov, hz = sz / 2 + ov, y1 = y0 + hgt;
    const lx = co, lz = -s, fx = s, fz = co;
    const P = (a, b) => [cx + lx * a + fx * b, cz + lz * a + fz * b];
    const [ax, az] = P(-hx, -hz), [bx, bz] = P(hx, -hz), [ccx, ccz] = P(hx, hz), [dx, dz] = P(-hx, hz);
    const had = this.hasRef; this.setRef(cx, y0 + hgt * 0.3, cz);
    let r0x, r0z, r1x, r1z;
    if (ridgeLat) { [r0x, r0z] = P(-hx, 0); [r1x, r1z] = P(hx, 0); this.quad(dx, y0, dz, ccx, y0, ccz, r1x, y1, r1z, r0x, y1, r0z); this.quad(bx, y0, bz, ax, y0, az, r0x, y1, r0z, r1x, y1, r1z); if (ends) { this.tri(ax, y0, az, dx, y0, dz, r0x, y1, r0z); this.tri(ccx, y0, ccz, bx, y0, bz, r1x, y1, r1z); } }
    else { [r0x, r0z] = P(0, -hz); [r1x, r1z] = P(0, hz); this.quad(ax, y0, az, dx, y0, dz, r1x, y1, r1z, r0x, y1, r0z); this.quad(ccx, y0, ccz, bx, y0, bz, r0x, y1, r0z, r1x, y1, r1z); if (ends) { this.tri(dx, y0, dz, ccx, y0, ccz, r1x, y1, r1z); this.tri(bx, y0, bz, ax, y0, az, r0x, y1, r0z); } }
    if (!had) this.clearRef();
  }
  // hip roof; ridgeFrac 0 -> pyramid. Ridge along the longer axis.
  hip(cx, y0, cz, sx, sz, hgt, h, ov = 0.3, ridgeFrac = 0.6) {
    const s = Math.sin(h), co = Math.cos(h), hx = sx / 2 + ov, hz = sz / 2 + ov, y1 = y0 + hgt;
    const lx = co, lz = -s, fx = s, fz = co;
    const P = (a, b) => [cx + lx * a + fx * b, cz + lz * a + fz * b];
    const [ax, az] = P(-hx, -hz), [bx, bz] = P(hx, -hz), [ccx, ccz] = P(hx, hz), [dx, dz] = P(-hx, hz);
    const rl = Math.abs(hx - hz) * ridgeFrac;
    const lat = hx >= hz;
    const [r0x, r0z] = lat ? P(-rl, 0) : P(0, -rl), [r1x, r1z] = lat ? P(rl, 0) : P(0, rl);
    const had = this.hasRef; this.setRef(cx, y0 + hgt * 0.3, cz);
    if (lat) {
      this.quad(dx, y0, dz, ccx, y0, ccz, r1x, y1, r1z, r0x, y1, r0z);
      this.quad(bx, y0, bz, ax, y0, az, r0x, y1, r0z, r1x, y1, r1z);
      this.tri(ax, y0, az, dx, y0, dz, r0x, y1, r0z);
      this.tri(ccx, y0, ccz, bx, y0, bz, r1x, y1, r1z);
    } else {
      this.tri(dx, y0, dz, ccx, y0, ccz, r1x, y1, r1z);
      this.tri(bx, y0, bz, ax, y0, az, r0x, y1, r0z);
      this.quad(ax, y0, az, dx, y0, dz, r1x, y1, r1z, r0x, y1, r0z);
      this.quad(ccx, y0, ccz, bx, y0, bz, r0x, y1, r0z, r1x, y1, r1z);
    }
    if (!had) this.clearRef();
  }
  // generic flat quad on the XZ plane facing up
  flat(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, u0 = 0, v0 = 0, u1 = 1, v1 = 1) {
    const had = this.hasRef; this.setRef((ax + cx) / 2, ((ay + cy) / 2) - 1, (az + cz) / 2);
    this.quad(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, u0, v0, u1, v1);
    if (!had) this.clearRef();
  }
  // wall centered at (cx,cz) facing outward normal (nx,nz); u runs left->right as seen from outside
  face(cx, cz, nx, nz, width, y0, y1, ur = 1, vr = 1, off = 0) {
    const rx = nz, rz = -nx, hw = width / 2, px = cx + nx * off, pz = cz + nz * off;
    const had = this.hasRef; this.hasRef = false;
    this.quad(px - rx * hw, y0, pz - rz * hw, px + rx * hw, y0, pz + rz * hw, px + rx * hw, y1, pz + rz * hw, px - rx * hw, y1, pz - rz * hw, 0, 0, ur, vr);
    this.hasRef = had;
  }
  // thin square beam between two points
  beam(x0, y0, z0, x1, y1, z1, t = 0.3) {
    let dx = x1 - x0, dy = y1 - y0, dz = z1 - z0; const L = Math.hypot(dx, dy, dz) || 1; dx /= L; dy /= L; dz /= L;
    let ux = 0, uy = 1, uz = 0; if (Math.abs(dy) > 0.95) { ux = 1; uy = 0; }
    let ax = dy * uz - dz * uy, ay = dz * ux - dx * uz, az = dx * uy - dy * ux; const al = Math.hypot(ax, ay, az) || 1; ax = ax / al * t / 2; ay = ay / al * t / 2; az = az / al * t / 2;
    let bx = dy * az - dz * ay, by = dz * ax - dx * az, bz = dx * ay - dy * ax; const bl = Math.hypot(bx, by, bz) || 1; bx = bx / bl * t / 2; by = by / bl * t / 2; bz = bz / bl * t / 2;
    const P = (x, y, z, s, r) => [x + ax * s + bx * r, y + ay * s + by * r, z + az * s + bz * r];
    const a0 = P(x0, y0, z0, -1, -1), b0 = P(x0, y0, z0, 1, -1), c0 = P(x0, y0, z0, 1, 1), d0 = P(x0, y0, z0, -1, 1);
    const a1 = P(x1, y1, z1, -1, -1), b1 = P(x1, y1, z1, 1, -1), c1 = P(x1, y1, z1, 1, 1), d1 = P(x1, y1, z1, -1, 1);
    const had = this.hasRef; this.setRef((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    const q = (p, r, s, u) => this.quad(p[0], p[1], p[2], r[0], r[1], r[2], s[0], s[1], s[2], u[0], u[1], u[2]);
    q(a0, b0, b1, a1); q(b0, c0, c1, b1); q(c0, d0, d1, c1); q(d0, a0, a1, d1);
    if (!had) this.clearRef();
  }
  // low-poly icosahedron blob; colors lerp bottom->top per face
  blob(cx, cy, cz, rx, ry, rz, rot, cBot, cTop, jit = 0.18, seed = 0) {
    const V = ICO_V, F = ICO_F, p = [];
    const cs = Math.cos(rot), sn = Math.sin(rot);
    for (let i = 0; i < 12; i++) {
      const j = 1 + jit * (hash2(i, seed | 0, 91) - 0.5) * 2;
      const x = V[i][0] * rx * j, y = V[i][1] * ry * j, z = V[i][2] * rz * j;
      p.push([cx + x * cs + z * sn, cy + y, cz - x * sn + z * cs]);
    }
    const had = this.hasRef, c0 = this.c; this.setRef(cx, cy, cz);
    for (let f = 0; f < 20; f++) {
      const a = p[F[f][0]], b = p[F[f][1]], c = p[F[f][2]];
      const k = clamp(((a[1] + b[1] + c[1]) / 3 - (cy - ry)) / (2 * ry), 0, 1);
      this.c = mixHex(cBot, cTop, k * k * 0.5 + k * 0.5 + 0.08 * (hash2(f, seed | 0, 5) - 0.5));
      this.tri(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    }
    this.c = c0; if (!had) this.clearRef();
  }
  toGeometry() {
    const g = new THREE.BufferGeometry();
    const n = this.n;
    g.setAttribute('position', new THREE.BufferAttribute(this.pos.slice(0, n * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nrm.slice(0, n * 3), 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col.slice(0, n * 4), 4, true));
    if (this.ext) {
      g.setAttribute('trim', new THREE.BufferAttribute(this.trim.slice(0, n * 4), 4, true));
      g.setAttribute('uv', new THREE.BufferAttribute(this.uv.slice(0, n * 2), 2));
      g.setAttribute('aux', new THREE.BufferAttribute(this.aux.slice(0, n * 4), 4, true));
    }
    g.setIndex(new THREE.BufferAttribute(this.idx.slice(0, this.ni), 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}
