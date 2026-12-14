// Spatial structures: collider hash grid (OBBs + circles) and the 3m surface-class raster.

// Separating axes are the right and forward axes of each box. Negative means separated.
export function boxPenetration(dx, dz, c, s, hw, hd, c2, s2, hw2, hd2, margin = 0, push) {
  const cos = Math.abs(c * c2 + s * s2), sin = Math.abs(c * s2 - s * c2);
  const x = dx * c - dz * s, z = dx * s + dz * c;
  const px = hw + hw2 * cos + hd2 * sin + margin - Math.abs(x);
  const pz = hd + hw2 * sin + hd2 * cos + margin - Math.abs(z);
  if (px < 0 || pz < 0) return -1;
  const x2 = dx * c2 - dz * s2, z2 = dx * s2 + dz * c2;
  const px2 = hw2 + hw * cos + hd * sin + margin - Math.abs(x2);
  const pz2 = hd2 + hw * sin + hd * cos + margin - Math.abs(z2);
  const depth = Math.min(px, pz, px2, pz2);
  if (push && depth > 0) {
    if (depth === px) { const d = x >= 0 ? -depth : depth; push.x = d * c; push.z = -d * s; }
    else if (depth === pz) { const d = z >= 0 ? -depth : depth; push.x = d * s; push.z = d * c; }
    else if (depth === px2) { const d = x2 >= 0 ? -depth : depth; push.x = d * c2; push.z = -d * s2; }
    else { const d = z2 >= 0 ? -depth : depth; push.x = d * s2; push.z = d * c2; }
  }
  return depth;
}

export class Colliders {
  constructor(minX, minZ, maxX, maxZ, cs = 16) {
    this.minX = minX; this.minZ = minZ; this.cs = cs;
    this.gx = Math.ceil((maxX - minX) / cs) + 1; this.gz = Math.ceil((maxZ - minZ) / cs) + 1;
    this.cells = new Array(this.gx * this.gz).fill(null);
    this.t = []; this.x = []; this.z = []; this.a = []; this.b = []; this.c = []; this.s = []; this.tag = [];
  }
  _push(t, x, z, a, b, c, s, tag) { const id = this.t.length; this.t.push(t); this.x.push(x); this.z.push(z); this.a.push(a); this.b.push(b); this.c.push(c); this.s.push(s); this.tag.push(tag); return id; }
  _reg(id, x0, z0, x1, z1) {
    const cs = this.cs;
    const i0 = Math.max(0, Math.floor((x0 - this.minX) / cs)), i1 = Math.min(this.gx - 1, Math.floor((x1 - this.minX) / cs));
    const j0 = Math.max(0, Math.floor((z0 - this.minZ) / cs)), j1 = Math.min(this.gz - 1, Math.floor((z1 - this.minZ) / cs));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * this.gx + i; (this.cells[k] || (this.cells[k] = [])).push(id); }
  }
  addCircle(x, z, r, tag = null) { const id = this._push(0, x, z, r, r, 1, 0, tag); this._reg(id, x - r, z - r, x + r, z + r); return id; }
  // heading h: local lateral l=(cos h,-sin h), forward f=(sin h, cos h)
  addOBB(cx, cz, hw, hd, h, tag = null) {
    const c = Math.cos(h), s = Math.sin(h), id = this._push(1, cx, cz, hw, hd, c, s, tag);
    const ex = Math.abs(c) * hw + Math.abs(s) * hd, ez = Math.abs(s) * hw + Math.abs(c) * hd;
    this._reg(id, cx - ex, cz - ez, cx + ex, cz + ez); return id;
  }
  // push (x,z) circle radius r out of colliders; writes into out and returns true if moved
  resolve(out, r) {
    let moved = false;
    for (let pass = 0; pass < 3; pass++) {
      let any = false;
      const ci = Math.floor((out.x - this.minX) / this.cs), cj = Math.floor((out.z - this.minZ) / this.cs);
      if (ci < 0 || cj < 0 || ci >= this.gx || cj >= this.gz) return moved;
      for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) {
        if (i < 0 || j < 0 || i >= this.gx || j >= this.gz) continue;
        const cell = this.cells[j * this.gx + i]; if (!cell) continue;
        for (let k = 0; k < cell.length; k++) {
          const id = cell[k];
          const dx = out.x - this.x[id], dz = out.z - this.z[id];
          if (this.t[id] === 0) {
            const rr = this.a[id] + r, d2 = dx * dx + dz * dz;
            if (d2 < rr * rr) { const d = Math.sqrt(d2) || 0.0001; out.x = this.x[id] + dx / d * rr; out.z = this.z[id] + dz / d * rr; any = true; }
          } else {
            const c = this.c[id], s = this.s[id], hw = this.a[id], hd = this.b[id];
            const lx = dx * c - dz * s, lz = dx * s + dz * c;
            if (lx > hw + r || lx < -hw - r || lz > hd + r || lz < -hd - r) continue;
            const cx = lx > hw ? hw : lx < -hw ? -hw : lx, cz = lz > hd ? hd : lz < -hd ? -hd : lz;
            let ox = lx - cx, oz = lz - cz;
            const d2 = ox * ox + oz * oz;
            let nlx, nlz;
            if (d2 > 1e-8) {
              if (d2 >= r * r) continue;
              const d = Math.sqrt(d2); nlx = cx + ox / d * r; nlz = cz + oz / d * r;
            } else { // center inside the box: exit through nearest face
              const px = hw - Math.abs(lx), pz = hd - Math.abs(lz);
              if (px < pz) { nlx = (lx >= 0 ? hw + r : -hw - r); nlz = lz; } else { nlz = (lz >= 0 ? hd + r : -hd - r); nlx = lx; }
            }
            out.x = this.x[id] + nlx * c + nlz * s; out.z = this.z[id] + (-nlx * s + nlz * c); any = true;
          }
        }
      }
      if (!any) break; moved = true;
    }
    return moved;
  }
  // id of the OBB collider containing the point (tag non-null) or -1
  pointIn(x, z, tagOnly = true) {
    const ci = Math.floor((x - this.minX) / this.cs), cj = Math.floor((z - this.minZ) / this.cs);
    if (ci < 0 || cj < 0 || ci >= this.gx || cj >= this.gz) return -1;
    const cell = this.cells[cj * this.gx + ci]; if (!cell) return -1;
    for (let k = 0; k < cell.length; k++) {
      const id = cell[k]; if (this.t[id] !== 1 || (tagOnly && this.tag[id] == null)) continue;
      const dx = x - this.x[id], dz = z - this.z[id], c = this.c[id], s = this.s[id];
      const lx = dx * c - dz * s, lz = dx * s + dz * c;
      if (Math.abs(lx) <= this.a[id] && Math.abs(lz) <= this.b[id]) return id;
    }
    return -1;
  }
  // does an OBB (cx,cz,hw,hd,h) inflated by margin overlap any registered OBB/circle? (SAT)
  overlaps(cx, cz, hw, hd, h, margin = 0, tagOnly = true) {
    const c = Math.cos(h), s = Math.sin(h), R = Math.hypot(hw, hd) + margin + 1;
    const i0 = Math.max(0, Math.floor((cx - R - this.minX) / this.cs)), i1 = Math.min(this.gx - 1, Math.floor((cx + R - this.minX) / this.cs));
    const j0 = Math.max(0, Math.floor((cz - R - this.minZ) / this.cs)), j1 = Math.min(this.gz - 1, Math.floor((cz + R - this.minZ) / this.cs));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const cell = this.cells[j * this.gx + i]; if (!cell) continue;
      for (const id of cell) {
        if (tagOnly && this.tag[id] == null) continue;
        const dx = this.x[id] - cx, dz = this.z[id] - cz;
        if (this.t[id] === 0) {
          const lx = dx * c - dz * s, lz = dx * s + dz * c;
          const px = Math.max(-hw - margin, Math.min(hw + margin, lx)), pz = Math.max(-hd - margin, Math.min(hd + margin, lz));
          if ((lx - px) ** 2 + (lz - pz) ** 2 < this.a[id] ** 2) return true;
          continue;
        }
        if (boxPenetration(dx, dz, c, s, hw, hd, this.c[id], this.s[id], this.a[id], this.b[id], margin) >= 0) return true;
      }
    }
    return false;
  }
}

export const SURF = { grass: 0, road: 1, sidewalk: 2, park: 3, plaza: 4, pier: 5, bridge: 6, beach: 7 };

export class Raster {
  constructor(minX, minZ, maxX, maxZ, res = 3) {
    this.minX = minX; this.minZ = minZ; this.res = res;
    this.w = Math.ceil((maxX - minX) / res) + 1; this.h = Math.ceil((maxZ - minZ) / res) + 1;
    this.data = new Uint8Array(this.w * this.h);
  }
  get(x, z) {
    const i = Math.floor((x - this.minX) / this.res), j = Math.floor((z - this.minZ) / this.res);
    if (i < 0 || j < 0 || i >= this.w || j >= this.h) return 0;
    return this.data[j * this.w + i];
  }
  fillRect(x0, z0, x1, z1, v) {
    const r = this.res;
    const i0 = Math.max(0, Math.floor((x0 - this.minX) / r)), i1 = Math.min(this.w - 1, Math.floor((x1 - this.minX) / r));
    const j0 = Math.max(0, Math.floor((z0 - this.minZ) / r)), j1 = Math.min(this.h - 1, Math.floor((z1 - this.minZ) / r));
    for (let j = j0; j <= j1; j++) this.data.fill(v, j * this.w + i0, j * this.w + i1 + 1);
  }
  fillSeg(ax, az, bx, bz, hw, v) {
    const r = this.res, dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1;
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - hw - this.minX) / r)), i1 = Math.min(this.w - 1, Math.floor((Math.max(ax, bx) + hw - this.minX) / r));
    const j0 = Math.max(0, Math.floor((Math.min(az, bz) - hw - this.minZ) / r)), j1 = Math.min(this.h - 1, Math.floor((Math.max(az, bz) + hw - this.minZ) / r));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const px = this.minX + (i + 0.5) * r, pz = this.minZ + (j + 0.5) * r;
      let t = ((px - ax) * dx + (pz - az) * dz) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = ax + dx * t - px, qz = az + dz * t - pz;
      if (qx * qx + qz * qz <= hw * hw) this.data[j * this.w + i] = v;
    }
  }
  fillEllipse(cx, cz, rx, rz, v) {
    const r = this.res;
    const i0 = Math.max(0, Math.floor((cx - rx - this.minX) / r)), i1 = Math.min(this.w - 1, Math.floor((cx + rx - this.minX) / r));
    const j0 = Math.max(0, Math.floor((cz - rz - this.minZ) / r)), j1 = Math.min(this.h - 1, Math.floor((cz + rz - this.minZ) / r));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const ex = (this.minX + (i + 0.5) * r - cx) / rx, ez = (this.minZ + (j + 0.5) * r - cz) / rz;
      if (ex * ex + ez * ez <= 1) this.data[j * this.w + i] = v;
    }
  }
}
