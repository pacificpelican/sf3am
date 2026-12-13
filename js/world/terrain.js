// Terrain height field: rolling SF hills, flattened landmark pads, lakes and the bay/ocean coast.
import { sstep, fbm, clamp, lerp } from './util.js';

export function createTerrain(cfg) {
  const T = cfg.terrain;
  const hills = T.hills.map(h => ({ x: h.x, z: h.z, ix: 1 / (2 * h.sx * h.sx), iz: 1 / (2 * h.sz * h.sz), rx: h.sx * 3.4, rz: h.sz * 3.4, h: h.h, name: h.name }));
  const valleys = (T.valleys || []).map(h => ({ x: h.x, z: h.z, ix: 1 / (2 * h.sx * h.sx), iz: 1 / (2 * h.sz * h.sz), rx: h.sx * 3.4, rz: h.sz * 3.4, h: h.h }));
  const coast = T.coastNorth;
  const coastWest = T.coastWest;
  const sandPiles = T.sandPiles || [];
  const sandPileAt = (x, z, margin = 0) => sandPiles.find(p => x >= p.x0 - margin && x <= p.x1 + margin && z >= p.z0 - margin && z <= p.z1 + margin) || null;
  const sandClearAt = (x, z, margin = 0) => !!sandPileAt(x, z, margin) || sandPiles.some(p => {
    const r = p.landing;
    return r && x >= r.x0 - margin && x <= r.x1 + margin && z >= r.z0 - margin && z <= r.z1 + margin;
  });
  function sandHeightAt(x, z) {
    const p = sandPileAt(x, z);
    if (!p) return 0;
    const acrossZ = p.axis === 'z';
    const u = acrossZ ? z : x, start = acrossZ ? p.z0 : p.x0, end = acrossZ ? p.z1 : p.x1;
    const crest = acrossZ ? p.crestZ : p.crestX;
    const along = u <= crest ? (u - start) / (crest - start) : (end - u) / (end - crest);
    const side = sstep(0, p.sideFeather, acrossZ ? Math.min(x - p.x0, p.x1 - x) : Math.min(z - p.z0, p.z1 - z));
    return p.height * (p.profile === 'smooth' ? sstep(0, 1, along) : along) * side;
  }

  function coastZ(x) {
    if (x <= coast[0][0]) return coast[0][1];
    for (let i = 1; i < coast.length; i++) {
      if (x <= coast[i][0]) {
        const a = coast[i - 1], b = coast[i], t = sstep(0, 1, (x - a[0]) / (b[0] - a[0]));
        return a[1] + (b[1] - a[1]) * t;
      }
    }
    return coast[coast.length - 1][1];
  }

  function raw(x, z) {
    let h = T.base + T.noise * (fbm(x * 0.0042, z * 0.0042, 3, 5) - 0.5) * 2 + 1.2 * (fbm(x * 0.02, z * 0.02, 2, 9) - 0.5);
    for (let i = 0; i < hills.length; i++) {
      const p = hills[i], dx = x - p.x, dz = z - p.z;
      if (dx > p.rx || dx < -p.rx || dz > p.rz || dz < -p.rz) continue;
      h += p.h * Math.exp(-(dx * dx * p.ix + dz * dz * p.iz));
    }
    for (let i = 0; i < valleys.length; i++) {
      const p = valleys[i], dx = x - p.x, dz = z - p.z;
      if (dx > p.rx || dx < -p.rx || dz > p.rz || dz < -p.rz) continue;
      h += p.h * Math.exp(-(dx * dx * p.ix + dz * dz * p.iz));
    }
    return h;
  }

  const zones = T.flatten.map(f => ({ ...f, hw: f.w / 2, hd: f.d / 2 }));
  for (const f of zones) f.target = f.h != null ? f.h : raw(f.x, f.z);

  const lakes = (T.lakes || []).map(l => ({ ...l, level: 0 }));
  function landNoCoast(x, z, skipLakes) {
    let h = raw(x, z);
    for (let i = 0; i < zones.length; i++) {
      const f = zones[i], dx = Math.max(Math.abs(x - f.x) - f.hw, 0), dz = Math.max(Math.abs(z - f.z) - f.hd, 0);
      if (dx > f.feather || dz > f.feather) continue;
      const d = Math.hypot(dx, dz);
      if (d >= f.feather) continue;
      h = lerp(h, f.target, f.blend * (1 - sstep(0, f.feather, d)));
    }
    if (!skipLakes) {
      for (let i = 0; i < lakes.length; i++) {
        const l = lakes[i], ex = (x - l.x) / l.rx, ez = (z - l.z) / l.rz, d = Math.sqrt(ex * ex + ez * ez);
        if (d > 1.7) continue;
        const bed = l.level - l.depth * (1 - sstep(0.15, 1.0, d));
        h = lerp(h, d < 1 ? bed : l.level, 1 - sstep(1.0, 1.7, d));
      }
    }
    return h;
  }
  for (const l of lakes) l.level = landNoCoast(l.x, l.z, true) - 0.4;

  // Landfill (world.json terrain.fills): raises low ground inside a rect to h. Outside it drops back to the natural height within
  // one `edge` (default one 6.25 m terrain-mesh step), so grid-aligned rects get a crisp seawall a deck apron can cover.
  const fills = (T.fills || []).map(f => ({ ...f, edge: f.edge ?? 6.25 }));
  function applyFills(x, z, h) {
    for (let i = 0; i < fills.length; i++) {
      const f = fills[i];
      if (h >= f.h) continue;
      const d = Math.max(f.x0 - x, x - f.x1, f.z0 - z, z - f.z1, 0);
      if (d >= f.edge) continue;
      h = d <= 0 ? f.h : lerp(f.h, h, d / f.edge);
    }
    return h;
  }

  function heightAt(x, z) {
    let hl = landNoCoast(x, z, false) + sandHeightAt(x, z);
    for (const s of cfg.southEdge?.sections || []) {
      if (s.kind !== 'hill' || x < s.from - 12 || x > s.to + 12 || z < s.z) continue;
      const edge = sstep(s.from - 12, s.from + 12, x) * (1 - sstep(s.to - 12, s.to + 12, x));
      const foot = s.z + 4 + Math.sin(x * 0.035) * 4 + Math.sin(x * 0.11) * 2;
      const ridge = 1 + Math.sin(x * 0.037) * 0.12 + Math.sin(x * 0.081) * 0.07;
      hl += s.height * ridge * edge * sstep(foot, foot + 18, z);
    }
    const dN = z - coastZ(x), dW = x - (coastWest + 10 * (fbm(z * 0.01, 3, 2, 2) - 0.5));
    const d = dN < dW ? dN : dW;
    if (d > 14) return fills.length ? applyFills(x, z, hl) : hl;
    const L = sstep(-4, 14, d);
    const sea = Math.max(-9, -1.8 + Math.min(0, d) * 0.06);
    const h = L * hl + (1 - L) * sea;
    return fills.length ? applyFills(x, z, h) : h;
  }

  function lakeAt(x, z) {
    for (let i = 0; i < lakes.length; i++) {
      const l = lakes[i], ex = (x - l.x) / l.rx, ez = (z - l.z) / l.rz;
      if (ex * ex + ez * ez < 1.0) return l;
    }
    return null;
  }

  return { heightAt, coastZ, lakes, lakeAt, hills, fills, sandPiles, sandPileAt, sandClearAt, sandHeightAt, rawHeight: raw };
}
