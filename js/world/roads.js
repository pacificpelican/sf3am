// Road graph: grid avenues/streets (with jitter, alleys, voids) plus special curved roads (Presidio, Golden Gate Park, Twin Peaks).
import { hash2 } from './util.js';

export function lerpAxis(list, min, max, key, seed) {
  const n = list.length, pos = new Array(n).fill(null);
  list.forEach((it, i) => { if (it[key] != null) pos[i] = it[key]; });
  if (pos[0] == null) pos[0] = min;
  if (pos[n - 1] == null) pos[n - 1] = max;
  let last = 0;
  for (let i = 1; i < n; i++) {
    if (pos[i] == null) continue;
    for (let k = last + 1; k < i; k++) {
      const t = (k - last) / (i - last);
      pos[k] = pos[last] + (pos[i] - pos[last]) * t + (hash2(k, seed, 7) - 0.5) * 10;
    }
    last = i;
  }
  return pos;
}

export function buildRoads(cfg, terrain) {
  const B = cfg.bounds, RW = cfg.roadWidth;
  const avs = cfg.avenues, sts = cfg.streets;
  const ax = lerpAxis(avs, B.minX + 120, B.maxX, 'x', 11);
  const sz = lerpAxis(sts, B.minZ + 200, B.maxZ, 'z', 23);
  const nA = ax.length, nS = sz.length;
  const typeOf = it => (it.market ? 'market' : it.type || 'street');
  const wA = avs.map(a => RW[typeOf(a)]), wS = sts.map(s => RW[typeOf(s)]);

  const nodes = [], edges = [], adj = new Map();
  const gnode = Array.from({ length: nA }, () => new Array(nS).fill(-1));
  const inVoid = (x, z) => {
    for (const v of cfg.voids) {
      if (v.kind === 'rect') { if (x > v.x0 && x < v.x1 && z > v.z0 && z < v.z1) return v; }
      else if ((x - v.x) ** 2 + (z - v.z) ** 2 < v.r * v.r) return v;
    }
    return null;
  };

  const addNode = (x, z, extra) => {
    const n = { id: nodes.length, x, z, y: terrain.heightAt(x, z), signal: false, streets: [], phase: 0, ...extra };
    nodes.push(n); adj.set(n.id, []); return n;
  };
  const addEdge = (a, b, o) => {
    const A = nodes[a], Bn = nodes[b];
    const len = Math.hypot(Bn.x - A.x, Bn.z - A.z);
    const e = { id: edges.length, a, b, len, width: o.width, lanes: 2, bike: !!o.bike, oneway: false, name: o.name, type: o.type, special: !!o.special, axis: o.axis || null, gi: o.gi, gj: o.gj };
    e.dx = (Bn.x - A.x) / len; e.dz = (Bn.z - A.z) / len;
    edges.push(e); adj.get(a).push(e.id); adj.get(b).push(e.id);
    return e;
  };

  // grid nodes
  for (let i = 0; i < nA; i++) for (let j = 0; j < nS; j++) {
    const x = ax[i], z = sz[j];
    if (terrain.heightAt(x, z) < 2.2 || inVoid(x, z)) continue;
    const n = addNode(x, z, { gi: i, gj: j });
    n.streets = [avs[i].name, sts[j].name];
    gnode[i][j] = n.id;
  }

  const edgeOK = (a, b) => {
    if (a < 0 || b < 0) return false;
    const A = nodes[a], Bn = nodes[b], mx = (A.x + Bn.x) / 2, mz = (A.z + Bn.z) / 2;
    if (inVoid(mx, mz) || terrain.heightAt(mx, mz) < 2.0) return false;
    for (let k = 1; k < 4; k++) { const t = k / 4; if (inVoid(A.x + (Bn.x - A.x) * t, A.z + (Bn.z - A.z) * t)) return false; }
    return true;
  };
  // horizontal (east-west) segment (i,j)->(i+1,j) belongs to street j ; vertical (north-south) (i,j)->(i,j+1) to avenue i
  const hOK = Array.from({ length: nA }, () => new Array(nS).fill(false));
  const vOK = Array.from({ length: nA }, () => new Array(nS).fill(false));
  for (let i = 0; i < nA; i++) for (let j = 0; j < nS; j++) {
    if (i < nA - 1) hOK[i][j] = edgeOK(gnode[i][j], gnode[i + 1][j]);
    if (j < nS - 1) vOK[i][j] = edgeOK(gnode[i][j], gnode[i][j + 1]);
  }

  // alleys: mid-block lanes in some blocks (needs all 4 sides)
  const alleyBlock = Array.from({ length: nA }, () => new Array(nS).fill(false));
  const alleyDistricts = new Set(cfg.alleys.districts);
  const midNode = new Map(); // `${i},${j}` -> node id on avenue i between row j and j+1
  const getMid = (i, j) => {
    const k = i + ',' + j;
    if (!midNode.has(k)) { const A = nodes[gnode[i][j]], Bn = nodes[gnode[i][j + 1]]; const n = addNode((A.x + Bn.x) / 2, (A.z + Bn.z) / 2, { gi: i, gj: j, mid: true }); n.streets = [avs[i].name, 'alley']; midNode.set(k, n.id); }
    return midNode.get(k);
  };
  const districtAt = cfg._districtAt;
  for (let i = 0; i < nA - 1; i++) for (let j = 0; j < nS - 1; j++) {
    if (!(hOK[i][j] && hOK[i][j + 1] && vOK[i][j] && vOK[i + 1][j])) continue;
    const cx = (ax[i] + ax[i + 1]) / 2, cz = (sz[j] + sz[j + 1]) / 2;
    const d = districtAt(cx, cz);
    const p = alleyDistricts.has(d) ? cfg.alleys.chance : cfg.alleyChance * 0.4;
    if (sz[j + 1] - sz[j] > 80 && ax[i + 1] - ax[i] > 100 && hash2(i, j, 99) < p) alleyBlock[i][j] = true;
  }
  for (let i = 0; i < nA - 1; i++) for (let j = 0; j < nS - 1; j++) if (alleyBlock[i][j]) { getMid(i, j); getMid(i + 1, j); }

  const avType = i => typeOf(avs[i]), stType = j => typeOf(sts[j]);
  for (let i = 0; i < nA; i++) for (let j = 0; j < nS - 1; j++) {
    if (!vOK[i][j]) continue;
    const a = gnode[i][j], b = gnode[i][j + 1];
    const o = { name: avs[i].name, type: avType(i), width: wA[i], bike: !!avs[i].bike, axis: 'ns', gi: i, gj: j };
    const m = midNode.get(i + ',' + j);
    if (m != null) { addEdge(a, m, o); addEdge(m, b, o); } else addEdge(a, b, o);
  }
  for (let j = 0; j < nS; j++) for (let i = 0; i < nA - 1; i++) {
    if (!hOK[i][j]) continue;
    addEdge(gnode[i][j], gnode[i + 1][j], { name: sts[j].name, type: stType(j), width: wS[j], bike: !!sts[j].bike, axis: 'ew', gi: i, gj: j });
  }
  for (let i = 0; i < nA - 1; i++) for (let j = 0; j < nS - 1; j++) if (alleyBlock[i][j]) {
    addEdge(midNode.get(i + ',' + j), midNode.get((i + 1) + ',' + j), { name: 'Alley', type: 'alley', width: RW.alley, axis: 'ew', gi: i, gj: j });
  }

  // special roads
  const nodeAt = new Map();
  const key = (x, z) => Math.round(x / 2) + ',' + Math.round(z / 2);
  for (const n of nodes) nodeAt.set(key(n.x, n.z), n.id);
  const resolve = p => {
    if (p.g) { const id = gnode[p.g[0]] && gnode[p.g[0]][p.g[1]]; return id >= 0 ? id : null; }
    const k = key(p[0], p[1]);
    if (nodeAt.has(k)) return nodeAt.get(k);
    const n = addNode(p[0], p[1], { special: true }); nodeAt.set(k, n.id); return n.id;
  };
  for (const r of cfg.specialRoads) {
    let prev = null;
    for (const p of r.pts) {
      const id = resolve(p);
      if (id == null) { prev = null; continue; }
      if (prev != null && prev !== id) {
        addEdge(prev, id, { name: r.name, type: r.type, width: RW[r.type] || 12, bike: !!r.bike, special: true });
        if (!nodes[id].streets.includes(r.name)) nodes[id].streets.push(r.name);
        if (!nodes[prev].streets.includes(r.name)) nodes[prev].streets.push(r.name);
      }
      prev = id;
    }
  }

  // keep the largest connected component
  const comp = new Int32Array(nodes.length).fill(-1);
  let best = -1, bestN = 0, cc = 0;
  for (let s = 0; s < nodes.length; s++) {
    if (comp[s] >= 0) continue;
    let cnt = 0; const st = [s]; comp[s] = cc;
    while (st.length) { const u = st.pop(); cnt++; for (const eid of adj.get(u)) { const e = edges[eid], v = e.a === u ? e.b : e.a; if (comp[v] < 0) { comp[v] = cc; st.push(v); } } }
    if (cnt > bestN) { bestN = cnt; best = cc; }
    cc++;
  }
  // compact ids
  const remap = new Int32Array(nodes.length).fill(-1);
  const nn = [];
  for (const n of nodes) if (comp[n.id] === best) { remap[n.id] = nn.length; nn.push(n); }
  const ne = [];
  for (const e of edges) if (remap[e.a] >= 0 && remap[e.b] >= 0) ne.push(e);
  nn.forEach((n, k) => { n.id = k; });
  ne.forEach((e, k) => { e.id = k; e.a = remap[e.a]; e.b = remap[e.b]; });
  const adj2 = new Map(); nn.forEach(n => adj2.set(n.id, []));
  for (const e of ne) { adj2.get(e.a).push(e.id); adj2.get(e.b).push(e.id); }
  for (let i = 0; i < nA; i++) for (let j = 0; j < nS; j++) { const id = gnode[i][j]; gnode[i][j] = id >= 0 ? remap[id] : -1; }
  for (const k of midNode.keys()) midNode.set(k, remap[midNode.get(k)]);
  for (let i = 0; i < nA; i++) for (let j = 0; j < nS; j++) if (gnode[i][j] < 0) {
    hOK[i][j] = false; if (i > 0) hOK[i - 1][j] = false;
    vOK[i][j] = false; if (j > 0) vOK[i][j - 1] = false;
  }

  // signals at major intersections
  const sc = cfg.signals;
  for (const n of nn) {
    n.edgeCount = adj2.get(n.id).length;
    if (n.gi == null || n.mid || n.special || n.edgeCount < 3) continue;
    const a = avs[n.gi], s = sts[n.gj];
    const both = a.major && s.major;
    const one = (a.major || s.major) && hash2(n.gi, n.gj, 5) < 0.16;
    n.signal = !!(both || one);
    n.phase = hash2(n.gi, n.gj, 3) * sc.cycle;
    n.major = !!(a.major || s.major);
  }

  const nearestNode = (x, z) => {
    let bi = 0, bd = 1e18;
    for (let i = 0; i < nn.length; i++) { const dx = nn[i].x - x, dz = nn[i].z - z, d = dx * dx + dz * dz; if (d < bd) { bd = d; bi = i; } }
    return nn[bi];
  };

  return { ax, sz, nA, nS, wA, wS, avs, sts, nodes: nn, edges: ne, adj: adj2, gnode, hOK, vOK, alleyBlock, midNode, inVoid, nearestNode, typeOf };
}
