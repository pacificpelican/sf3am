// Building mesh generation: every style is composed from facade tiles (windows via texture) + a bit of real geometry
// (bay windows, cornices, stoops, awnings, roofs). Output: one merged facade geometry + one sign geometry per call.
import { MeshBuilder, mixHex, shadeHex, hash2, clamp } from './util.js';
import { TILE } from './textures.js';

const UP = { victorian: [TILE.vict, 3.2], japanese: [TILE.jap, 3.8], apartment: [TILE.apt, 6.2] };
const SPEC = {
  victorian: { g: TILE.vict, gm: 3.2, u: TILE.vict, um: 3.2 },
  painted_lady: { g: TILE.vict, gm: 2.9, u: TILE.vict, um: 2.9 },
  house: { g: TILE.house, gm: 3.6, u: TILE.house, um: 3.6 },
  plain: { g: TILE.house, gm: 3.6, u: TILE.house, um: 3.6 },
  apartment: { g: TILE.apt, gm: 6.2, u: TILE.apt, um: 6.2 },
  tower: { g: TILE.tower, gm: 5.5, u: TILE.tower, um: 5.5 },
  industrial: { g: TILE.ind, gm: 8, u: TILE.ind, um: 8 },
  warehouse: { g: TILE.ind, gm: 8, u: TILE.ind, um: 8 },
  japanese: { g: TILE.jap, gm: 3.8, u: TILE.jap, um: 3.8 },
  brick_admin: { g: TILE.brick, gm: 4.6, u: TILE.brick, um: 4.6 },
  officer_house: { g: TILE.house, gm: 3.8, u: TILE.house, um: 3.8 },
  library: { g: TILE.stone, gm: 5.5, u: TILE.stone, um: 5.5 },
  hotel: { g: TILE.stone, gm: 4.6, u: TILE.apt, um: 6.2 },
  club: { g: TILE.plain, gm: 8, u: TILE.ind, um: 8 },
  garage: { g: TILE.garage, gm: 5, u: TILE.ind, um: 8 },
  shelter: { g: TILE.house, gm: 3.6, u: TILE.house, um: 3.6 },
  shop: { g: TILE.store, gm: 4.5, u: null, um: 0 },
  cafe: { g: TILE.store, gm: 4.5, u: null, um: 0 },
  bar: { g: TILE.brick, gm: 4.6, u: null, um: 0 },
  pawn: { g: TILE.store, gm: 4.5, u: null, um: 0 },
  electronics: { g: TILE.store, gm: 4.5, u: null, um: 0 },
  market: { g: TILE.store, gm: 4.5, u: null, um: 0 },
  campus_library: { g: TILE.stone, gm: 5.5, u: TILE.stone, um: 5.5 },
  campus_hall: { g: TILE.stone, gm: 4.2, u: TILE.stone, um: 4.2 },
  glass: { g: TILE.tower, gm: 3.4, u: TILE.tower, um: 3.4 },
};
const SIGN_STYLE = { shop: 'shop', cafe: 'cafe', bakery: 'cafe', bar: 'bar', cardroom: 'bar', pawn: 'pawn', library: 'library', hotel: 'hotel', club: 'club', electronics: 'electronics', police: 'police', museum: 'museum', shelter: 'shelter', gym: 'gym', apartment: 'apartment', bookstore: 'shop', home: 'apartment', garage: 'shop', comedy: 'comedy', startup: 'startup', uni_library: 'library', music_school: 'museum', uni_hall: 'museum', smoothie: 'cafe' };
const DOORS = [0x5a3d9a, 0xe27a2c, 0x2e7d8a, 0x7a3b1f, 0x3a2f55, 0x3c8f5e, 0x8a4fb8];
const BRICK = 0xa5593d, STONE = 0xcfc6b8;

export function buildCellBuildings(blds, atlas) {
  const mb = new MeshBuilder(true, 4096), sb = new MeshBuilder(true, 512);
  for (const b of blds) {
    try { addBuilding(mb, sb, b, atlas); } catch (e) { console.warn('[world] building failed', b.id, b.style, e); }
  }
  return { facade: mb.n ? mb.toGeometry() : null, signs: sb.n ? sb.toGeometry() : null };
}

function addBuilding(mb, sb, b, atlas) {
  const f = b.f, l = b.l, hw = b.w / 2, hd = b.d / 2, fh = b.floorH, y0 = b.y, nF = b.floors, top = y0 + nF * fh;
  const col = b.colors || {}, body = col.body ?? 0xd9cdb8, trim = col.trim ?? 0xf6f1e6, roofC = col.roof ?? 0x4a4655, awn = col.awning ?? 0xe27a2c, accent = col.accent ?? 0xe27a2c;
  const style = b.style, sp = SPEC[style] || SPEC.plain, seed = b.seed;
  const P = (a, fw) => [b.x + l[0] * a + f[0] * fw, b.z + l[1] * a + f[1] * fw];
  const ent = !!b.enterable;
  mb.seed = seed; mb.lit = ent ? 0.55 : 0.2 + 0.35 * hash2(b.x | 0, b.z | 0, 3); mb.glow = 0; mb.t = trim; mb.c = body;
  const isShopLike = sp.u == null;
  const yLow = Math.min(b.minY, b.groundY) - 0.4;

  const solid = (c, glow = 0) => { mb.tile = -1; mb.c = c; mb.glow = glow; };
  const tiled = (tile, lit) => { mb.tile = tile; mb.c = body; mb.t = trim; mb.glow = 0; if (lit != null) mb.lit = lit; };
  const faceAt = (a, fw, nl, nf, width, ya, yb, ur, vr, off = 0) => {
    mb.face(b.x + l[0] * a + f[0] * fw, b.z + l[1] * a + f[1] * fw, l[0] * nl + f[0] * nf, l[1] * nl + f[1] * nf, width, ya, yb, ur, vr, off);
  };
  const box = (a, fw, ya, sx, sy, sz, skipTop = false) => { const p = P(a, fw); mb.box(p[0], ya, p[1], sx, sy, sz, b.rot, true, skipTop); };

  // ---- foundation skirt (stone) down to the lowest corner
  if (y0 - yLow > 0.04 && style !== 'garage') {
    solid(mixHex(body, 0x8a8478, 0.6));
    faceAt(0, hd, 0, 1, b.w, yLow, y0 + 0.02, 1, 1); faceAt(0, -hd, 0, -1, b.w, yLow, y0 + 0.02, 1, 1);
    faceAt(hw, 0, 1, 0, b.d, yLow, y0 + 0.02, 1, 1); faceAt(-hw, 0, -1, 0, b.d, yLow, y0 + 0.02, 1, 1);
  }

  // ---- walls
  const walls = (ya, yb, tile, mw, floorsN) => {
    tiled(tile);
    const vr = floorsN;
    faceAt(0, hd, 0, 1, b.w, ya, yb, Math.max(1, Math.round(b.w / mw)), vr);
    faceAt(0, -hd, 0, -1, b.w, ya, yb, Math.max(1, Math.round(b.w / mw)), vr);
    faceAt(hw, 0, 1, 0, b.d, ya, yb, Math.max(1, Math.round(b.d / mw)), vr);
    faceAt(-hw, 0, -1, 0, b.d, ya, yb, Math.max(1, Math.round(b.d / mw)), vr);
  };
  let upTile = sp.u, upMw = sp.um;
  if (isShopLike) { const u = UP[b.upper] || UP.apartment; upTile = u[0]; upMw = u[1]; }
  if (style === 'gallery' || style === 'oregon') {
    solid(body);
    faceAt(0, hd, 0, 1, b.w, y0, top, 1, 1);
    faceAt(hw, 0, 1, 0, b.d, y0, top, 1, 1);
    faceAt(-hw, 0, -1, 0, b.d, y0, top, 1, 1);
    if (style === 'oregon') faceAt(0, -hd, 0, -1, b.w, y0, top, 1, 1);
    else { tiled(TILE.apt); faceAt(0, -hd, 0, -1, b.w, y0, top, Math.max(1, Math.round(b.w / 3.5)), nF); }
  } else if (isShopLike || style === 'hotel' || style === 'club' || style === 'garage') {
    const lit0 = mb.lit;
    mb.lit = style === 'club' ? 0.1 : 1; walls(y0, y0 + fh, sp.g, sp.gm, 1);
    mb.lit = lit0;
    if (nF > 1) walls(y0 + fh, top, upTile, upMw, nF - 1);
  } else walls(y0, top, sp.g, sp.gm, nF);

  const doorLat = b.doorLat || 0;
  if (b.key === 'daphne_home') {
    const ground = b.door.y, lat = doorLat - Math.sign(doorLat) * 2;
    solid(trim); box(lat, hd + .08, ground, .72, .9, .16);
    solid(0x392d29); box(lat, hd + .18, ground, .52, .75, .08);
    const [x, z] = P(lat, hd + .18);
    b.dogDoor = { x, z };
  }

  // ---- storefront details
  const door = (w, h, c, glow) => {
    const p = P(doorLat, hd);
    solid(shadeHex(trim, 0.9)); mb.face(p[0], p[1], f[0], f[1], w + 0.5, y0, y0 + h + 0.25, 1, 1, 0.025);
    solid(c, glow); mb.face(p[0], p[1], f[0], f[1], w, y0, y0 + h, 1, 1, 0.06);
  };
  const awning = (w, c, ya, depth) => {
    const cx = b.x + f[0] * hd + l[0] * 0, aw = w / 2;
    solid(c);
    const A = P(-aw, hd), Bp = P(aw, hd), C = P(aw, hd + depth), D = P(-aw, hd + depth);
    for (const below of [true, false]) {
      mb.setRef(P(0, hd + depth / 2)[0], ya + (below ? 3 : -3), P(0, hd + depth / 2)[1]);
      mb.quad(A[0], ya + 0.62, A[1], Bp[0], ya + 0.62, Bp[1], C[0], ya, C[1], D[0], ya, D[1]);
      mb.tri(A[0], ya + 0.62, A[1], D[0], ya, D[1], P(-aw, hd)[0], ya, P(-aw, hd)[1]);
    }
    mb.clearRef();
    // valance
    mb.c = shadeHex(c, 1.15);
    mb.face(b.x + l[0] * 0 + f[0] * (hd + depth) + 0, b.z + f[1] * (hd + depth), f[0], f[1], w, ya - 0.28, ya, Math.max(2, Math.round(w / 0.5)), 1, 0);
    void cx;
  };
  const signBoard = (w, h, ya, off = 0.1, style2) => {
    if (!ent || !b.signText) return;
    const e = atlas.add(b.signText, style2 || b.signStyle || SIGN_STYLE[b.interior] || SIGN_STYLE[b.type] || 'default', Math.floor(seed * 1000));
    const p = P(0, hd), nx = f[0], nz = f[1], rx = nz, rz = -nx, hh = w / 2;
    const px = p[0] + nx * off, pz = p[1] + nz * off;
    sb.c = 0xffffff; sb.tile = 0; sb.glow = e.neon ? 1 : 0;
    sb.quad(px - rx * hh, ya, pz - rz * hh, px + rx * hh, ya, pz + rz * hh, px + rx * hh, ya + h, pz + rz * hh, px - rx * hh, ya + h, pz - rz * hh, e.u0, e.v0, e.u1, e.v1);
  };

  // ---- stoop
  const stoop = () => {
    const dg = b.door.y, rise = y0 - dg;
    if (rise < 0.25) return;
    const n = clamp(Math.round(rise / 0.22), 2, 7), dep = b.stoopDepth;
    solid(0xd8d0c4);
    for (let i = 0; i < n; i++) {
      const topY = y0 - (rise * i) / n, tread = dep / n;
      const fw = hd + dep - tread * (i + 0.5);
      box(doorLat, fw, dg - 0.2, 2.4, topY - dg + 0.2, tread + 0.02);
    }
    box(doorLat, hd + 0.3, dg - 0.2, 2.6, rise + 0.2, 0.6);
  };

  // ---- bay window (polyline of local (lat,fwd) points left->right)
  const bay = (pts, ya, yb, vr, roofCap = true, tile = sp.u || TILE.vict) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const p = pts[i], q = pts[i + 1], dl = q[0] - p[0], df = q[1] - p[1], len = Math.hypot(dl, df);
      const nl = -df / len, nf = dl / len;
      tiled(tile); faceAt((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, nl, nf, len, ya, yb, 1, vr);
      solid(mixHex(body, 0x8a8478, 0.6)); if (ya - yLow > 0.05) faceAt((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, nl, nf, len, yLow, ya + 0.02, 1, 1);
    }
    // cornice slab + cap
    const cl = pts.reduce((s, p) => s + p[0], 0) / pts.length, cf = (pts[0][1] + pts[pts.length - 1][1]) / 2 + (pts.reduce((m, p) => Math.max(m, p[1]), -9) - pts[0][1]) * 0.5;
    solid(trim);
    const P2 = pts.map(p => P(p[0], p[1]));
    mb.setRef(P(cl, cf)[0], yb - 2, P(cl, cf)[1]);
    for (let i = 0; i < P2.length - 1; i++) { const a = P2[i], c = P2[i + 1], m = P(cl, cf); mb.tri(a[0], yb + 0.01, a[1], c[0], yb + 0.01, c[1], m[0], yb + 0.01, m[1]); }
    mb.clearRef();
    if (roofCap) {
      solid(roofC); const m = P(cl, cf), apex = yb + 0.9;
      mb.setRef(m[0], yb - 1, m[1]);
      for (let i = 0; i < P2.length - 1; i++) { const a = P2[i], c = P2[i + 1]; mb.tri(a[0], yb, a[1], c[0], yb, c[1], m[0], apex, m[1]); }
      mb.clearRef();
    }
  };

  // ---- belt cornice at top
  const cornice = (extra = 0.5, hgt = 0.5, c = trim) => { solid(c); const p = P(0, 0); mb.box(p[0], top - hgt * 0.5, p[1], b.w + extra, hgt, b.d + extra, b.rot, true, false); };
  const parapet = (hgt = 0.7, c = trim) => {
    solid(c);
    const t = 0.28;
    box(0, hd - t / 2, top, b.w, hgt, t); box(0, -hd + t / 2, top, b.w, hgt, t);
    box(hw - t / 2, 0, top, t, hgt, b.d - 2 * t); box(-hw + t / 2, 0, top, t, hgt, b.d - 2 * t);
    solid(mixHex(roofC, 0x55525e, 0.4));
    const A = P(-hw, -hd), B2 = P(hw, -hd), C = P(hw, hd), D = P(-hw, hd);
    mb.flat(A[0], top + 0.02, A[1], B2[0], top + 0.02, B2[1], C[0], top + 0.02, C[1], D[0], top + 0.02, D[1]);
  };
  const flatRoof = () => {
    solid(roofC);
    const A = P(-hw, -hd), B2 = P(hw, -hd), C = P(hw, hd), D = P(-hw, hd);
    mb.flat(A[0], top + 0.02, A[1], B2[0], top + 0.02, B2[1], C[0], top + 0.02, C[1], D[0], top + 0.02, D[1]);
  };
  const chimney = (a, fw, h = 2.4) => { solid(BRICK); box(a, fw, top - 0.5, 0.9, h + 0.5, 0.9); solid(0x3a3a3a); box(a, fw, top + h, 1.1, 0.18, 1.1); };
  const gableRoof = (ridgeLat, hgt, ov, endTile) => {
    solid(roofC); mb.gable(b.x, top, b.z, b.w, b.d, hgt, b.rot, ridgeLat, ov, false);
    const hx = hw + ov, hz = hd + ov;
    mb.setRef(b.x, top + hgt * 0.3, b.z);
    const ends = ridgeLat ? [[hx, 1], [-hx, -1]] : [[hz, 1], [-hz, -1]];
    for (const [pos] of ends) {
      let A, Bp, Cp;
      if (ridgeLat) { A = P(pos, -hz); Bp = P(pos, hz); Cp = P(pos, 0); }
      else { A = P(-hx, pos); Bp = P(hx, pos); Cp = P(0, pos); }
      if (endTile != null && !ridgeLat && pos > 0) { tiled(endTile); mb.tri(A[0], top, A[1], Bp[0], top, Bp[1], Cp[0], top + hgt, Cp[1], 0, 0.06, 1, 0.06, 0.5, 0.92); }
      else { solid(shadeHex(body, 0.95)); mb.tri(A[0], top, A[1], Bp[0], top, Bp[1], Cp[0], top + hgt, Cp[1]); }
    }
    mb.clearRef();
  };
  const hipRoof = (hgt, ov, rf) => { solid(roofC); mb.hip(b.x, top, b.z, b.w, b.d, hgt, b.rot, ov, rf); };
  const rooftopBox = (a, fw, sx, sz, h) => { solid(mixHex(body, 0x777777, 0.5)); box(a, fw, top, sx, h, sz); };
  const tier = (ya, wExtra, hgt, c, ridgeFrac = 0) => { solid(c); mb.hip(b.x, ya, b.z, b.w + wExtra, b.d + wExtra, hgt, b.rot, 0.2, ridgeFrac); };
  // old-school C-band satellite dish on a roof post; bowl faces `yaw` (world) at elevation `el`
  const dish = (a, fw, r, post, yaw, el) => {
    const c = P(a, fw), cy = top + post;
    solid(0x6e6e6a); box(a, fw, top, 0.3, post, 0.3);
    const ax = Math.sin(yaw) * Math.cos(el), ay = Math.sin(el), az = Math.cos(yaw) * Math.cos(el);
    const ul = Math.hypot(az, ax), ux = az / ul, uz = -ax / ul;
    const vx = -uz * ay, vy = uz * ax - ux * az, vz = ux * ay;
    const depth = r * 0.3, n = 16;
    const pt = (t, th) => {
      const rr = r * t, dz = depth * t * t, cs = Math.cos(th), sn = Math.sin(th);
      return [c[0] + ax * dz + (ux * cs + vx * sn) * rr, cy + ay * dz + vy * sn * rr, c[1] + az * dz + (uz * cs + vz * sn) * rr];
    };
    solid(0xd8d3c4);
    for (const s of [1, -1]) {
      mb.setRef(c[0] - ax * 6 * s, cy - ay * 6 * s, c[1] - az * 6 * s);
      for (let i = 0; i < n; i++) {
        const t0 = (i / n) * Math.PI * 2, t1 = ((i + 1) / n) * Math.PI * 2;
        const o = pt(0, 0), a0 = pt(0.5, t0), a1 = pt(0.5, t1), b0 = pt(1, t0), b1 = pt(1, t1);
        mb.tri(...o, ...a0, ...a1);
        mb.quad(...a0, ...b0, ...b1, ...a1);
      }
    }
    mb.clearRef();
    const fx = c[0] + ax * r * 0.95, fy = cy + ay * r * 0.95, fz = c[1] + az * r * 0.95;
    mb.c = 0x8a8a86;
    for (let k = 0; k < 3; k++) { const p = pt(0.96, k * Math.PI * 2 / 3 + Math.PI / 2); mb.beam(p[0], p[1], p[2], fx, fy, fz, 0.06); }
    solid(0x55524c); mb.box(fx, fy - 0.16, fz, 0.32, 0.32, 0.32, yaw, false);
    mb.c = 0x6e6e6a; mb.beam(c[0], top + post * 0.4, c[1], c[0] + ax * 0.2, cy - 0.05, c[1] + az * 0.2, 0.12);
  };
  const turret = (a, fw, r, ya, yb, vr) => {
    const n = 8, cx = P(a, fw)[0], cz = P(a, fw)[1];
    const w = 2 * r * Math.sin(Math.PI / n), ap = r * Math.cos(Math.PI / n);
    tiled(TILE.vict);
    for (let i = 0; i < n; i++) {
      const th = (i + 0.5) / n * Math.PI * 2 + b.rot, nx = Math.sin(th), nz = Math.cos(th);
      mb.face(cx + nx * ap, cz + nz * ap, nx, nz, w, ya, yb, 1, vr);
    }
    solid(trim); mb.cyl(cx, yb - 0.3, cz, r + 0.25, r + 0.25, 0.4, n, b.rot, true);
    solid(roofC); mb.cyl(cx, yb + 0.1, cz, r + 0.3, 0.05, r * 2.2, n, b.rot, false);
  };

  // ================================================================ per style
  const hv = hash2(b.x | 0, b.z | 0, 17);
  switch (style) {
    case 'gallery': {
      door(1.7, 2.5, 0x293d39, 0.35);
      signBoard(Math.min(7.5, b.w - 0.8), 0.9, y0 + 2.9, 0.12, 'museum');
      cornice(0.25, 0.2, trim);
      parapet(0.35, trim);
      stoop();
      break;
    }
    case 'oregon': {
      // bare poured concrete: formwork seams per floor, a slit window per upper floor on each side, door + small sign
      solid(shadeHex(body, 0.86));
      for (let i = 1; i < nF; i++) box(0, 0, y0 + i * fh - 0.05, b.w + 0.04, 0.1, b.d + 0.04);
      solid(0x2a3238, ent ? 0.25 : 0);
      for (let i = 1; i < nF; i++) for (const s of [1, -1]) faceAt(s * hw, -hd * 0.25, s, 0, 0.7, y0 + i * fh + 0.7, y0 + i * fh + 2.4, 1, 1, 0.03);
      door(1.5, 2.45, 0x2f3a3f, 0.6);
      solid(shadeHex(body, 0.92)); box(doorLat, hd + 0.55, y0 + 2.6, 2.8, 0.14, 1.1);
      signBoard(Math.min(4.4, b.w - 1), 0.62, y0 + 2.82, 0.12, 'cafe');
      parapet(0.4, shadeHex(body, 0.95));
      dish(-hw * 0.3, -hd * 0.3, 1.6, 1.9, b.rot + 0.45, 0.7);
      stoop();
      break;
    }
    case 'victorian': case 'painted_lady': {
      const lady = style === 'painted_lady';
      const bayL = (b.bayLat ?? (doorLat > 0 ? -1 : 1)) * (hw - (lady ? 2.6 : 2.3));
      if (b.w > 7) {
        const bw = lady ? 4.2 : 3.4, pr = lady ? 1.0 : 0.95;
        if (lady) {
          const pts = []; const seg = 6;
          for (let i = 0; i <= seg; i++) { const th = Math.PI - (i / seg) * Math.PI; pts.push([bayL + Math.cos(th) * bw / 2, hd + Math.sin(th) * pr * 1.25]); }
          bay(pts, y0, top - 0.2, nF, true);
        } else bay([[bayL - bw / 2, hd], [bayL - bw / 4, hd + pr], [bayL + bw / 4, hd + pr], [bayL + bw / 2, hd]], y0, top - 0.2, nF, true);
      }
      door(1.3, 2.3, b.key === 'player_apartment' ? 0xe27a2c : DOORS[Math.floor(seed * 7) % 7], ent ? 0.9 : 0);
      // trim bands
      solid(trim); box(0, hd, y0 + fh - 0.1, b.w + 0.1, 0.22, 0.22);
      cornice(0.55, 0.55, trim);
      const ro = lady ? 1 : hv;
      if (lady || ro >= 0.45 && ro < 0.78) { gableRoof(false, Math.min(b.w * 0.42, 4.2), 0.4, TILE.gable); if (hv > 0.5) chimney(hw * 0.5, 0, 2.6); }
      else if (ro >= 0.78) { hipRoof(2.4, 0.35, 0.5); chimney(-hw * 0.4, -hd * 0.3, 2.2); }
      else { flatRoof(); solid(trim); box(0, hd + 0.2, top + 0.5, b.w + 0.5, 0.5, 0.3); }
      if (lady) { turret(-Math.sign(bayL || 1) * (hw - 1.6), hd - 1.7, 1.6, y0, top + 0.6, nF + 0.2); }
      stoop();
      if (ent) signBoard(Math.min(4.2, b.w - 1), 0.8, y0 + 2.6, 0.12);
      break;
    }
    case 'house': case 'plain': {
      door(1.1, 2.2, DOORS[Math.floor(seed * 7) % 7], 0);
      solid(roofC);
      if (hv < 0.55) gableRoof(true, b.w * 0.3, 0.5, null); else gableRoof(false, Math.min(b.w * 0.36, 3.6), 0.45, TILE.gable);
      if (hv > 0.35) chimney(hw * 0.55, -hd * 0.2, 2.2);
      // porch light slab
      solid(trim); box(doorLat, hd + 0.8, y0 + 2.5, 2.6, 0.18, 1.6);
      stoop();
      break;
    }
    case 'apartment': {
      door(1.6, 2.4, 0x3a2f55, ent ? 0.9 : 0.4);
      solid(trim); box(doorLat, hd + 0.5, y0 + 2.6, 3.2, 0.18, 1.1);
      cornice(0.4, 0.45, trim);
      parapet(0.6, trim);
      rooftopBox(hw * 0.3, -hd * 0.2, 3, 3, 2.4);
      if (nF > 3) { solid(mixHex(body, 0x444444, 0.3)); for (let i = 1; i < nF; i += 1) { box(-hw + 0.8 + (i * 2.2) % (b.w - 1.6), hd + 0.5, y0 + i * fh - 0.1, 0.1, 0.1, 0.1); } }
      if (ent) { signBoard(Math.min(5, b.w - 2), 0.95, y0 + 2.9, 0.12); awning(Math.min(4.6, b.w - 2), awn, y0 + 2.9, 1.2); }
      break;
    }
    case 'tower': {
      door(2.2, 2.8, 0x2b2840, 0.5);
      solid(mixHex(body, 0x333344, 0.5)); box(0, 0, top, b.w * 0.65, 3, b.d * 0.65);
      solid(0xc9c4cc); box(0, 0, top + 3, b.w * 0.25, 1, b.d * 0.25);
      mb.c = 0xe27a2c; mb.beam(P(0, 0)[0], top + 4, P(0, 0)[1], P(0, 0)[0], top + 14, P(0, 0)[1], 0.35);
      solid(trim); cornice(0.3, 0.5, 0xd5d0c8); flatRoof();
      break;
    }
    case 'industrial': case 'warehouse': {
      if (!b.mural) {
        tiled(TILE.garage); mb.c = shadeHex(body, 0.9);
        faceAt(hw * 0.35, hd, 0, 1, Math.min(8, b.w * 0.4), y0, y0 + 4.2, 1, 1, 0.06);
        if (ent) { door(1.8, 2.5, 0x3a1f5a, 0.6); solid(0xffd23c, 1); box(doorLat, hd + 0.1, y0 + 2.75, 2.6, 0.12, 0.12); signBoard(Math.min(b.w - 2, 11), 1.7, y0 + 5.2, 0.2); }
        else door(1.4, 2.2, 0x35505a, 0.2);
      }
      solid(mixHex(roofC, 0x2f2f35, 0.4)); flatRoof();
      parapet(0.5, shadeHex(body, 0.8));
      rooftopBox(-hw * 0.4, 0, 2.2, 3.2, 1.8); rooftopBox(hw * 0.2, hd * 0.2, 1.2, 1.2, 3.2);
      solid(0x3a3a40); mb.cyl(P(hw * 0.5, -hd * 0.2)[0], top, P(hw * 0.5, -hd * 0.2)[1], 0.4, 0.4, 4.2, 6, 0, true);
      break;
    }
    case 'japanese': {
      door(1.4, 2.3, 0x7a3b1f, ent ? 0.9 : 0);
      const rc = roofC;
      for (let i = 1; i < nF; i++) tier(y0 + i * fh - 0.1, 1.9, 0.9, rc, 0);
      tier(top, 2.2, 1.9, rc, 0.4);
      solid(0xe27a2c); box(0, hd + 0.1, y0 + 2.8, b.w * 0.7, 0.14, 0.2);
      stoop();
      if (ent) signBoard(Math.min(4.2, b.w - 1.5), 0.8, y0 + 2.5, 0.14);
      break;
    }
    case 'shop': case 'cafe': case 'bar': case 'pawn': case 'electronics': case 'market': {
      const dw = 1.4;
      door(dw, 2.4, style === 'pawn' ? 0xf2c230 : DOORS[Math.floor(seed * 7) % 7], 1);
      if (!(b.upper === 'japanese')) awning(b.w - 0.8, awn, y0 + 2.75, 1.4); else awning(b.w - 0.8, 0x2f3a44, y0 + 2.75, 1.4);
      signBoard(Math.min(b.w - 1, 5.2), 0.95, y0 + 3.45, 0.12);
      if (b.upper === 'victorian' && nF > 1 && b.w > 9) {
        const bayL = (b.bayLat || ((b.seed * 7 | 0) % 2 ? 1 : -1)) * (hw - 2.3);
        bay([[bayL - 1.7, hd], [bayL - 0.85, hd + 0.9], [bayL + 0.85, hd + 0.9], [bayL + 1.7, hd]], y0 + fh + 0.1, top - 0.2, nF - 1, true, TILE.vict);
      }
      cornice(0.5, 0.55, trim);
      if (b.upper === 'japanese') { tier(top, 1.8, 1.7, roofC, 0.4); }
      else if (b.upper === 'victorian' && hv > 0.55) gableRoof(false, Math.min(b.w * 0.4, 4), 0.4, TILE.gable);
      else { flatRoof(); solid(trim); box(0, hd + 0.2, top + 0.45, b.w + 0.4, 0.45, 0.28); }
      break;
    }
    case 'hotel': {
      door(2.4, 2.9, 0x2b1d44, 1);
      awning(Math.min(b.w - 1, 8), awn, y0 + 3.1, 2.2);
      signBoard(Math.min(b.w - 1, 7.5), 1.3, y0 + 3.5, 0.14);
      cornice(0.5, 0.7, trim);
      parapet(0.7, trim);
      solid(0xe27a2c); mb.cyl(P(hw - 1.5, hd - 1.5)[0], top, P(hw - 1.5, hd - 1.5)[1], 0.12, 0.12, 6, 5, 0, true);
      rooftopBox(-hw * 0.3, -hd * 0.2, 4, 4, 3);
      break;
    }
    case 'club': {
      door(2.6, 2.8, 0x1b1230, 1);
      solid(0x2a2433); box(0, hd + 0.8, y0 + 3.4, b.w * 0.5, 0.25, 1.6);
      // neon strip trim
      solid(0xf08a3c, 1); box(0, hd + 0.08, y0 + 0.9, b.w - 0.4, 0.12, 0.1); box(0, hd + 0.08, top - 0.6, b.w - 0.4, 0.12, 0.1);
      solid(0x8a4fb8, 1); box(0, hd + 0.08, y0 + fh + 0.2, b.w - 0.4, 0.1, 0.1);
      signBoard(Math.min(b.w - 1, 11), 2.1, y0 + 3.8, 0.14);
      parapet(0.6, 0x1c1627);
      rooftopBox(0, -hd * 0.3, 5, 4, 2.6);
      break;
    }
    case 'library': {
      const colN = 4;
      solid(0xe9e2d4);
      for (let i = 0; i < colN; i++) { const a = (i - (colN - 1) / 2) * 2.5, p = P(a, hd + 2.0); mb.cyl(p[0], y0, p[1], 0.38, 0.34, fh * 1.35, 8, 0, true); }
      box(0, hd + 1.3, y0 + fh * 1.35, 9.2, 0.7, 3.4);
      solid(shadeHex(trim, 1.0));
      const A = P(-4.8, hd + 3.0), B2 = P(4.8, hd + 3.0), C = P(0, hd + 3.0);
      mb.setRef(P(0, hd)[0], y0 + fh * 1.5, P(0, hd)[1]); mb.tri(A[0], y0 + fh * 1.35 + 0.7, A[1], B2[0], y0 + fh * 1.35 + 0.7, B2[1], C[0], y0 + fh * 1.35 + 2.2, C[1]); mb.clearRef();
      door(2.4, 3.2, 0x3a2f55, 0.8);
      box(0, hd + 2.2, y0 - 0.4, 10.5, 0.5, 2.0); box(0, hd + 3.0, y0 - 0.6, 11, 0.4, 1.2);
      cornice(0.7, 0.8, 0xf2ece0); flatRoof();
      solid(0x6b8f86); const dp = P(0, 0); for (let i = 0; i < 4; i++) mb.cyl(dp[0], top + i * 0.5, dp[1], 4.2 - i * 0.75, 3.5 - i * 0.75, 0.55, 12, 0, true);
      signBoard(Math.min(b.w - 2, 8), 1.1, y0 + fh * 1.35 + 0.8, 0.28, 'library');
      break;
    }
    case 'campus_library': { // University library: deep portico, pediment, drum + patina dome with a lantern
      const colN = 6, span = Math.min(b.w - 4, 16), ch = fh * 1.6;
      solid(0xeee8dc);
      for (let i = 0; i < colN; i++) { const a = (i - (colN - 1) / 2) * span / (colN - 1), p = P(a, hd + 2.2); mb.cyl(p[0], y0, p[1], 0.45, 0.38, ch, 10, 0, true); }
      box(0, hd + 1.4, y0 + ch, span + 2.2, 0.8, 3.6);
      solid(shadeHex(trim, 1.0));
      { const hs = span / 2 + 1.1, A = P(-hs, hd + 3.2), B2 = P(hs, hd + 3.2), C = P(0, hd + 3.2), yb = y0 + ch + 0.8; mb.setRef(P(0, hd)[0], yb, P(0, hd)[1]); mb.tri(A[0], yb, A[1], B2[0], yb, B2[1], C[0], yb + 2.4, C[1]); mb.clearRef(); }
      door(2.6, 3.4, 0x3a2f55, 0.8);
      solid(0xd8d0c4); box(0, hd + 2.2, y0 - 0.4, span + 2.5, 0.5, 2.2);
      stoop();
      cornice(0.8, 0.9, 0xf2ece0); flatRoof();
      const dp = P(0, -hd * 0.15), R0 = Math.min(hw, hd) * 0.72;
      solid(body); mb.cyl(dp[0], top, dp[1], R0 + 0.3, R0 + 0.3, 2.6, 16, 0, true);
      solid(trim); mb.cyl(dp[0], top + 2.6, dp[1], R0 + 0.6, R0 + 0.6, 0.4, 16, 0, true);
      solid(accent); const N = 6;
      for (let i = 0; i < N; i++) { const a0 = i / N * Math.PI / 2, a1 = (i + 1) / N * Math.PI / 2; mb.cyl(dp[0], top + 3 + R0 * Math.sin(a0), dp[1], R0 * Math.cos(a0), Math.max(0.6, R0 * Math.cos(a1)), R0 * (Math.sin(a1) - Math.sin(a0)) + 0.02, 16, 0, true); }
      solid(trim); mb.cyl(dp[0], top + 3 + R0 - 0.1, dp[1], 0.8, 0.7, 1.4, 8, 0, true);
      solid(accent); mb.cyl(dp[0], top + 4.3 + R0, dp[1], 0.95, 0.05, 1.3, 8, 0, true);
      solid(0xd9a441); mb.cyl(dp[0], top + 5.5 + R0, dp[1], 0.06, 0.04, 1.1, 5, 0, true);
      signBoard(Math.min(span, 11), 0.74, y0 + ch + 0.03, 3.25, 'library');
      break;
    }
    case 'campus_hall': { // Mission-revival hall: arcade along the front, red-tile hip roof, campanile at one corner
      const archN = 2 * Math.max(1, Math.round(b.w / 8)) + 1, ah = fh * 1.05; // odd bay count keeps the door clear
      solid(trim);
      for (let i = 0; i <= archN; i++) { const a = -hw + 0.6 + i * (b.w - 1.2) / archN; box(a, hd + 1.6, y0, 0.7, ah, 0.7); }
      box(0, hd + 1.6, y0 + ah, b.w - 0.4, 0.8, 0.9);
      solid(roofC); mb.hip(P(0, hd + 1.6)[0], y0 + ah + 0.8, P(0, hd + 1.6)[1], b.w + 0.2, 2.6, 0.9, b.rot, 0.15, 0.9);
      door(2.4, 3.0, 0x5a3424, 0.6);
      stoop();
      cornice(0.4, 0.45, trim); hipRoof(3.2, 0.8, 0.55);
      const ta = -hw + 2.6, tf = hd - 2.6, tw = 4.2, ty = top + 9;
      solid(body); box(ta, tf, top - 0.5, tw, ty - top + 0.5, tw);
      solid(trim); box(ta, tf, ty, tw + 0.4, 0.4, tw + 0.4);
      for (const [sa, sf] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) box(ta + sa * (tw / 2 - 0.35), tf + sf * (tw / 2 - 0.35), ty + 0.4, 0.7, 3.2, 0.7);
      solid(0x8a6a3a); { const p = P(ta, tf); mb.cyl(p[0], ty + 1.2, p[1], 0.75, 0.5, 1.1, 10, 0, true); }
      solid(trim); box(ta, tf, ty + 3.6, tw + 0.5, 0.45, tw + 0.5);
      solid(roofC); { const p = P(ta, tf); mb.cyl(p[0], ty + 4.05, p[1], (tw + 0.4) * 0.72, 0.05, 3.2, 4, b.rot + Math.PI / 4, false); }
      solid(0xd9a441); { const p = P(ta, tf); mb.cyl(p[0], ty + 7.2, p[1], 0.06, 0.04, 1.4, 5, 0, true); }
      signBoard(Math.min(b.w - 6, 9), 0.75, y0 + ah + 0.02, 2.1, 'museum');
      break;
    }
    case 'glass': { // glass curtain-wall box: floor fins, deep entry canopy, roof screen
      solid(shadeHex(trim, 0.95));
      for (let i = 1; i <= nF; i++) box(0, 0, y0 + i * fh - 0.11, b.w + 0.3, 0.22, b.d + 0.3);
      for (let i = 0; i <= 8; i++) box(-hw + i * b.w / 8, hd + 0.12, y0, 0.18, top - y0, 0.2);
      door(3.0, 2.8, 0x22303a, 1);
      solid(trim); box(doorLat, hd + 1.8, y0 + 3.1, 9, 0.3, 3.6);
      solid(0x3a3a40); for (const s of [-1, 1]) box(doorLat + s * 4.2, hd + 3.4, y0, 0.2, 3.1, 0.2);
      flatRoof(); parapet(0.5, trim);
      solid(mixHex(roofC, 0x777777, 0.4)); box(hw * 0.3, -hd * 0.1, top, b.w * 0.3, 2.4, b.d * 0.5);
      solid(accent); box(-hw + 1.2, hd + 0.25, y0 + fh, 0.25, top - y0 - fh, 1.4);
      signBoard(Math.min(b.w - 4, 12), 1.1, y0 + 3.5, 1.97, 'museum');
      break;
    }
    case 'brick_admin': {
      door(1.8, 2.9, 0x3a2f55, 0);
      solid(0xe9e2d4); for (const a of [-1.8, 1.8]) { const p = P(a, hd + 1.6); mb.cyl(p[0], y0, p[1], 0.3, 0.3, fh * 1.1, 6, 0, true); }
      box(0, hd + 0.9, y0 + fh * 1.1, 5.6, 0.5, 2.4);
      solid(shadeHex(roofC, 1)); hipRoof(2.8, 0.7, 0.8);
      chimney(hw * 0.7, 0, 2.6); chimney(-hw * 0.7, 0, 2.6);
      cornice(0.5, 0.45, 0xe9e2d4);
      stoop();
      break;
    }
    case 'officer_house': {
      door(1.3, 2.4, 0x2e5a4a, 0);
      solid(0xf1ede2);
      for (const a of [-hw * 0.8, -hw * 0.3, hw * 0.3, hw * 0.8]) { const p = P(a, hd + 2.0); mb.cyl(p[0], y0, p[1], 0.13, 0.13, 2.7, 5, 0, true); }
      box(0, hd + 1.1, y0 + 2.7, b.w * 0.9, 0.22, 2.4); box(0, hd + 1.0, y0 - 0.1, b.w * 0.9, 0.25, 2.3, true);
      gableRoof(true, b.w * 0.26, 0.5, null);
      chimney(hw * 0.6, 0, 2.4);
      stoop();
      break;
    }
    case 'shelter': {
      door(1.5, 2.3, 0x5a3d9a, 1);
      solid(0x7a5a3a); for (const a of [-hw * 0.8, hw * 0.8]) { const p = P(a, hd + 1.4); mb.cyl(p[0], y0, p[1], 0.14, 0.14, 2.7, 5, 0, true); }
      box(0, hd + 0.8, y0 + 2.7, b.w * 0.95, 0.2, 1.8);
      gableRoof(true, b.w * 0.2, 0.7, null);
      signBoard(Math.min(b.w - 1, 5.5), 1.0, y0 + 2.95, 0.15);
      stoop();
      break;
    }
    case 'garage': {
      solid(mixHex(roofC, 0x3a3a40, 0.5)); flatRoof(); parapet(0.45, shadeHex(body, 0.8));
      if (b.signText) { const e = atlas.add(b.signText, 'shop', Math.floor(seed * 1000)); const p = P(0, hd); sb.c = 0xffffff; sb.glow = 0; sb.tile = 0; const rx = f[1], rz = -f[0], px = p[0] + f[0] * 0.15, pz = p[1] + f[1] * 0.15, hh = 3; sb.quad(px - rx * hh, y0 + 4.4, pz - rz * hh, px + rx * hh, y0 + 4.4, pz + rz * hh, px + rx * hh, y0 + 5.4, pz + rz * hh, px - rx * hh, y0 + 5.4, pz - rz * hh, e.u0, e.v0, e.u1, e.v1); }
      break;
    }
    default: { flatRoof(); cornice(0.4, 0.4, trim); }
  }
  // house number plate / glowing windows are shader driven
}
