// Layout assembly: roads + blocks + lots + parks + landmarks sites + trees/lamps + surface raster + colliders.
import { RNG } from '../core.js';
import { hash2, fbm, clamp } from './util.js';
import { buildRoads } from './roads.js';
import { Colliders, Raster, SURF } from './collide.js';
import { genLots, finishBuilding } from './lots.js';
import { buildSouthEdge } from './south.js';
import { buildDerelict } from './derelict.js';
import { buildParkGate } from './parkgate.js';
import { buildRoseGarden } from './rosegarden.js';
import { buildConference } from './conference.js';

export const CELL = 200, CELL_X0 = -2000, CELL_Z0 = -1500, NCX = 20, NCZ = 15;
export const cellIndex = (x, z) => {
  const i = Math.floor((x - CELL_X0) / CELL), j = Math.floor((z - CELL_Z0) / CELL);
  return i < 0 || j < 0 || i >= NCX || j >= NCZ ? -1 : j * NCX + i;
};

export const TREE = { round: 0, cypress: 1, euc: 2, pine: 3, palm: 4, cherry: 5, oak: 6 };

export function buildLayout(cfg, terrain) {
  const B = cfg.bounds, SW = cfg.sidewalk, seed = cfg.seed & 0xffff;
  const rngG = new RNG(cfg.seed);
  const dRects = cfg.districts;
  const districtAt = (x, z) => {
    for (let i = dRects.length - 1; i >= 0; i--) { const r = dRects[i].rect; if (x >= r[0] && x <= r[2] && z >= r[1] && z <= r[3]) return dRects[i].name; }
    return 'Western Addition';
  };
  cfg._districtAt = districtAt;

  const roads = buildRoads(cfg, terrain);
  const { ax, sz, nA, nS, wA, wS } = roads;
  const southLimit = cfg.southEdge?.limitZ ?? B.maxZ;
  const colliders = new Colliders(B.minX - 100, B.minZ - 100, B.maxX + 100, southLimit + 100, 16);
  const raster = new Raster(B.minX - 60, B.minZ - 60, B.maxX + 60, southLimit + 60, 3);
  const lots = genLots({ cfg, roads, terrain, colliders, districtAt, rngSeed: seed });
  const { buildings, newB, fillBlock, makeEnterable, kindWeights, regBuilding } = lots;
  const blocks = [], parks = [], trees = [], lamps = [], props = [], plazas = [], pierRects = [];

  // -------- blocks
  const mkBlock = (i, j, x0, z0, x1, z1, extra) => {
    const blk = { i, j, x0, z0, x1, z1, valid: true, park: null, plaza: null, alley: false, painted: false, buildings: [], ...extra };
    blk.cx = (x0 + x1) / 2; blk.cz = (z0 + z1) / 2; blk.district = districtAt(blk.cx, blk.cz);
    blocks.push(blk); return blk;
  };
  const grid = Array.from({ length: nA }, () => new Array(nS).fill(null));
  for (let i = 0; i < nA - 1; i++) for (let j = 0; j < nS - 1; j++) {
    if (!(roads.hOK[i][j] && roads.hOK[i][j + 1] && roads.vOK[i][j] && roads.vOK[i + 1][j])) continue;
    const x0 = ax[i] + wA[i] / 2 + SW, x1 = ax[i + 1] - wA[i + 1] / 2 - SW, z0 = sz[j] + wS[j] / 2 + SW, z1 = sz[j + 1] - wS[j + 1] / 2 - SW;
    const blk = mkBlock(i, j, x0, z0, x1, z1, { alley: roads.alleyBlock[i][j], rows: ['N', 'S', 'W', 'E'] });
    grid[i][j] = blk;
  }
  // virtual strips: north waterfront (wharf lots / marina green) and south-of-Market strip
  for (let i = 0; i < nA - 1; i++) {
    if (roads.hOK[i][0]) {
      const x0 = ax[i] + wA[i] / 2 + SW, x1 = ax[i + 1] - wA[i + 1] / 2 - SW, z1 = sz[0] - wS[0] / 2 - SW, z0 = z1 - 46;
      mkBlock(i, -1, x0, z0, x1, z1, { rows: ['S'], virtual: true });
    }
    const L = nS - 1;
    if (roads.hOK[i][L]) {
      const x0 = ax[i] + wA[i] / 2 + SW, x1 = ax[i + 1] - wA[i + 1] / 2 - SW, z0 = sz[L] + wS[L] / 2 + SW, z1 = B.maxZ - 3;
      mkBlock(i, L, x0, z0, x1, z1, { rows: ['N'], virtual: true });
    }
  }
  const findBlock = (x, z, excludePark = true) => {
    let best = null, bd = 1e18;
    for (const b of blocks) {
      if (b.virtual || (excludePark && (b.park || b.plaza))) continue;
      if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1) return b;
      const d = (b.cx - x) ** 2 + (b.cz - z) ** 2; if (d < bd) { bd = d; best = b; }
    }
    return best;
  };

  // -------- parks
  for (const p of cfg.bigParks) parks.push({ name: p.name, x: p.x, z: p.z, w: p.w, d: p.d, kind: 'big' });
  for (const p of cfg.smallParks) {
    const blk = findBlock(p.at[0], p.at[1]);
    if (!blk) continue;
    blk.park = { name: p.name, dogShelter: !!p.dogShelter };
    parks.push({ name: p.name, x: blk.cx, z: blk.cz, w: blk.x1 - blk.x0, d: blk.z1 - blk.z0, kind: 'small', dogShelter: !!p.dogShelter, blk });
  }
  // marina green + japan plaza
  const mgBlocks = blocks.filter(b => b.virtual && b.j === -1 && b.cx < 480);
  if (mgBlocks.length) {
    const x0 = Math.min(...mgBlocks.map(b => b.x0)), x1 = Math.max(...mgBlocks.map(b => b.x1));
    for (const b of mgBlocks) b.park = { name: 'Marina Green', marina: true, virtual: true };
    parks.push({ name: 'Marina Green', x: (x0 + x1) / 2, z: -1150, w: x1 - x0, d: 70, kind: 'big' });
  }
  const jt = cfg.landmarks.japan_tower.at;
  const jBlock = findBlock(jt[0], jt[1]);
  jBlock.plaza = { name: 'Peace Plaza' };
  parks.push({ name: 'Japantown Peace Plaza', x: jBlock.cx, z: jBlock.cz, w: jBlock.x1 - jBlock.x0, d: jBlock.z1 - jBlock.z0, kind: 'small', plaza: true });
  const pl = cfg.landmarks.painted_ladies.at;
  const plBlock = findBlock(pl[0], pl[1]);
  plBlock.painted = true;

  // -------- lots
  for (const blk of blocks) {
    if (blk.park || blk.plaza) continue;
    fillBlock(blk, blk.rows);
  }

  // -------- enterables (random per block), then specials
  const rng = new RNG(cfg.seed ^ 0x5151);
  const commercialOK = new Set(['victorian', 'shop', 'apartment', 'plain', 'japanese', 'industrial', 'house']);
  for (const blk of blocks) {
    if (blk.park || blk.plaza || !blk.buildings.length) continue;
    if (rng.next() > cfg.enterables.perBlock) continue;
    const cand = blk.buildings.filter(b => !b.enterable && commercialOK.has(b.style) && b.w >= 9 && b.row !== 'W' && b.row !== 'E' && !blk.painted);
    if (!cand.length) continue;
    const b = rng.pick(cand);
    const kw = kindWeights(blk.district);
    makeEnterable(b, rng.weighted(kw), rng);
  }
  const specialMinW = { library: 16, hotel: 16, club: 20, museum: 16, police: 12 };
  const specialsOut = [];
  for (const s of cfg.specials) {
    if (s.free) continue;
    const near = s.near;
    let cands = buildings.filter(b => !b.key && b.style !== 'painted_lady' && (!specialMinW[s.style] || b.w >= specialMinW[s.style]) && (!s.row ? (b.row !== 'W' && b.row !== 'E') : b.row === s.row));
    if (s.style === 'victorian') cands = cands.filter(b => b.style === 'victorian');
    if (s.style === 'industrial') cands = s.mural ? cands.filter(b => b.w >= 20) : cands.filter(b => b.style === 'industrial' && b.w >= 20);
    if (s.style === 'club' || s.style === 'garage') cands = cands.filter(b => b.style === 'industrial' || b.style === 'apartment' || b.style === 'tower' || b.style === 'shop');
    cands.sort((a, b) => ((a.x - near[0]) ** 2 + (a.z - near[1]) ** 2) - ((b.x - near[0]) ** 2 + (b.z - near[1]) ** 2));
    const b = cands[0]; if (!b) { console.warn('[world] no site for special', s.key); continue; }
    applySpecial(b, s);
    specialsOut.push(b);
  }
  function applySpecial(b, s) {
    const r = new RNG(hash2(b.x | 0, b.z | 0, 4) * 4e9 >>> 0);
    b.key = s.key; b.name = s.name; b.signText = s.sign; b.interior = s.interior; b.type = s.type; b.enterable = !!s.enterable;
    if (s.signStyle) b.signStyle = s.signStyle;
    if (s.shopKind) b.shopKind = s.shopKind;
    if (s.mural) b.mural = { ...s.mural };
    if (s.murals) b.murals = s.murals.map(m => ({ ...m }));
    const wasStyle = b.style;
    if (s.style === 'victorian') {
      b.style = 'victorian'; b.upper = 'victorian'; b.floors = s.floors || 3;
      if (s.colors) b.colors = { ...b.colors, ...s.colors };
      b.doorLat = (b.bayLat ? -b.bayLat : 1) * (b.w / 2 - 1.9);
    } else {
      b.style = s.style; b.upper = (wasStyle === 'victorian' || wasStyle === 'japanese') ? wasStyle : 'apartment';
      if (s.colors) b.colors = { ...b.colors, ...s.colors };
      if (s.floors) b.floors = s.floors;
      if (b.style === 'shop' || b.style === 'bar' || b.style === 'pawn' || b.style === 'electronics') {
        const ns = 0.6, shift = b.setback - ns; b.d += shift; b.x += b.f[0] * shift / 2; b.z += b.f[1] * shift / 2; b.setback = ns; if (b.floors < 2) b.floors = 2;
        b.doorLat = r.pick([-1, 1]) * Math.min(b.w / 2 - 1.6, 2);
      } else if (b.style === 'industrial') {
        b.doorLat = -Math.min(b.w * 0.3, 7); // the roll-up door texture sits on the other side of the front
      } else if (b.style === 'hotel' || b.style === 'club' || b.style === 'library' || b.style === 'garage') {
        const ns = b.style === 'library' ? 4 : 1.2, shift = b.setback - ns; b.d += shift; b.x += b.f[0] * shift / 2; b.z += b.f[1] * shift / 2; b.setback = ns; b.doorLat = 0;
        if (b.style === 'club') { b.floors = 2; b.colors = { ...b.colors, body: 0x3b2c52, trim: 0xf08a3c, roof: 0x2a2433 }; }
        if (b.style === 'library') b.colors = { ...b.colors, body: 0xd9c9a4, trim: 0xf6f1e6, roof: 0x5a5a66 };
        if (b.style === 'hotel') b.colors = { ...b.colors, body: 0xc9a98a, trim: 0xf6f1e6, awning: 0xe27a2c };
      }
    }
    if (s.shopKind) b.shopKind = s.shopKind;
    finishBuilding(b, terrain);
    return b;
  }
  // Fisherman's Wharf rebuild (world.json "wharf"): drop the generated waterfront strip so the landfill promenade, piers and
  // curated old-school buildings (placed further down) have room. Removing after generation keeps every other building's id/rng intact.
  const WH = cfg.wharf;
  if (WH && WH.clear) {
    const [cx0, cz0, cx1, cz1] = WH.clear, gone = new Set(buildings.filter(b => !b.key && b.x > cx0 && b.x < cx1 && b.z > cz0 && b.z < cz1));
    for (let i = buildings.length - 1; i >= 0; i--) if (gone.has(buildings[i])) buildings.splice(i, 1);
    for (const blk of blocks) if (blk.buildings.length) blk.buildings = blk.buildings.filter(b => !gone.has(b));
  }
  for (const b of buildings) regBuilding(b);

  // -------- raster bake
  const R = raster;
  for (const p of parks) if (p.kind === 'big') R.fillRect(p.x - p.w / 2, p.z - p.d / 2, p.x + p.w / 2, p.z + p.d / 2, SURF.park);
  for (const b of blocks) {
    if (b.virtual && !b.park) continue;
    R.fillRect(b.x0 - SW, b.z0 - SW, b.x1 + SW, b.z1 + SW, SURF.sidewalk);
    R.fillRect(b.x0, b.z0, b.x1, b.z1, b.plaza ? SURF.plaza : b.park ? SURF.park : SURF.grass);
  }
  for (const b of blocks) if (b.virtual && b.park) R.fillRect(b.x0 - SW, b.z0, b.x1 + SW, b.z1 + SW, SURF.park);
  for (const e of roads.edges) { const A = roads.nodes[e.a], Bn = roads.nodes[e.b]; R.fillSeg(A.x, A.z, Bn.x, Bn.z, e.width / 2, SURF.road); }
  // north/south virtual blocks that are lots keep grass; sidewalks for virtual blocks only on the street side
  for (const b of blocks) {
    if (!b.virtual || b.park) continue;
    if (b.j === -1) R.fillRect(b.x0 - SW, b.z1, b.x1 + SW, b.z1 + SW, SURF.sidewalk);
    else R.fillRect(b.x0 - SW, b.z0 - SW, b.x1 + SW, b.z0, SURF.sidewalk);
  }

  // -------- compounds & free-placed buildings
  const fits = (x, z, w, d, rot, margin = 2) => {
    if (colliders.overlaps(x, z, w / 2, d / 2, rot, margin)) return false;
    const f = [Math.sin(rot), Math.cos(rot)], l = [Math.cos(rot), -Math.sin(rot)];
    for (const sx of [-1, 0, 1]) for (const sz2 of [-1, 0, 1]) {
      const px = x + l[0] * sx * w / 2 + f[0] * sz2 * d / 2, pz = z + l[1] * sx * w / 2 + f[1] * sz2 * d / 2;
      if (terrain.sandClearAt(px, pz, margin)) return false;
      const s = R.get(px, pz);
      if (s === SURF.road || s === SURF.sidewalk || s === SURF.plaza || s === SURF.pier || terrain.heightAt(px, pz) < 1.2) return false;
      if (roads.inVoid(px, pz) === null && s !== SURF.park && s !== SURF.grass) return false;
    }
    return true;
  };
  const placeFree = (style, x, z, w, d, rot, o = {}) => {
    if (!o.force && !fits(x, z, w, d, rot, o.margin ?? 2)) return null;
    const district = districtAt(x, z), r = new RNG(hash2(x | 0, z | 0, 12) * 4e9 >>> 0);
    const b = newB({ style, x, z, w, d, rot, floors: o.floors || 2, district, seed: r.next(), colors: o.colors || lots.makeColors(style, r, district), setback: 2, doorLat: o.doorLat || 0, type: o.type });
    if (o.name) { b.name = o.name; b.signText = (o.sign || o.name).toUpperCase(); }
    if (o.interior) { b.interior = o.interior; b.enterable = true; b.type = o.type || o.interior; }
    if (o.key) b.key = o.key;
    if (o.shopKind) b.shopKind = o.shopKind;
    if (o.upper) b.upper = o.upper;
    finishBuilding(b, terrain); regBuilding(b);
    return b;
  };
  // frontage buildings along special roads, facing them
  const frontage = (names, style, o) => {
    const out = [];
    for (const e of roads.edges) {
      if (!e.special || !names.includes(e.name)) continue;
      const A = roads.nodes[e.a];
      for (let t = o.start ?? 14; t < e.len - 14; t += o.spacing) {
        for (const side of o.sides || [-1, 1]) {
          const w = o.w[0] + (o.w[1] - o.w[0]) * hash2(Math.round(A.x + t), Math.round(A.z), 31 + side);
          if (hash2(Math.round(A.x + t * 3), Math.round(A.z), 77 + side) > (o.prob ?? 0.7)) continue;
          const d = o.d[0] + (o.d[1] - o.d[0]) * hash2(Math.round(A.x), Math.round(A.z + t), 21 + side);
          const px = A.x + e.dx * t, pz = A.z + e.dz * t;
          const nx = -e.dz * side, nz = e.dx * side;
          const off = e.width / 2 + (o.setback ?? 8) + d / 2;
          const x = px + nx * off, z = pz + nz * off, rot = Math.atan2(-nx, -nz);
          const b = placeFree(typeof style === 'function' ? style(x, z) : style, x, z, w, d, rot, { floors: o.floors ? o.floors[0] + Math.floor(hash2(Math.round(x), Math.round(z), 8) * (o.floors[1] - o.floors[0] + 1)) : 2, upper: o.upper });
          if (b) out.push(b);
        }
      }
    }
    return out;
  };
  const presidioHouses = [];
  presidioHouses.push(...frontage(['Parade Loop'], 'brick_admin', { spacing: 46, w: [34, 40], d: [13, 15], setback: 7, prob: 0.9, floors: [2, 3] }));
  presidioHouses.push(...frontage(['Presidio Blvd', 'Mason St', 'Infantry Row', 'Funston Rd'], 'officer_house', { spacing: 28, w: [12, 15], d: [11, 13], setback: 10, prob: 0.75, floors: [2, 2] }));
  presidioHouses.push(...frontage(['Lincoln Blvd', 'Washington Blvd'], 'officer_house', { spacing: 44, w: [12, 15], d: [11, 13], setback: 16, prob: 0.5, floors: [2, 2] }));
  frontage(['Twin Peaks Blvd'], (x, z) => (hash2(x | 0, z | 0, 3) < 0.5 ? 'house' : 'victorian'), { spacing: 36, w: [10, 13], d: [12, 16], setback: 7, prob: 0.55, floors: [1, 2] });
  frontage(['Kennedy Dr', 'Park Presidio South'], 'house', { spacing: 90, w: [8, 10], d: [8, 10], setback: 22, prob: 0.2, floors: [1, 1], sides: [1] });
  for (const b of presidioHouses) { b.type = 'historic'; }
  // free specials
  for (const s of cfg.specials) {
    if (!s.free) continue;
    for (let k = 0; k < 40; k++) {
      const jx = (hash2(k, 1, 5) - 0.5) * 2 * k * 3, jz = (hash2(k, 2, 5) - 0.5) * 2 * k * 3;
      const b = placeFree(s.style, s.at[0] + jx, s.at[1] + jz, s.w || 30, s.d || 20, s.rot || 0, { floors: s.floors || 2, key: s.key, name: s.name, sign: s.sign, interior: s.interior, type: s.type, colors: s.colors });
      if (b) {
        b.enterable = !!s.enterable;
        if (s.mural) b.mural = { ...s.mural };
        if (s.murals) b.murals = s.murals.map(m => ({ ...m }));
        break;
      }
    }
  }
  // dog shelter lodge inside Hayes Green
  const hg = parks.find(p => p.dogShelter);
  if (hg) {
    const blk = hg.blk;
    const b = placeFree('shelter', blk.cx, blk.z1 - 18, 15, 10, 0, { floors: 1, key: 'dog_shelter', name: 'Hayes Green Dog Shelter', sign: 'HAYES GREEN DOG SHELTER', interior: 'shelter', type: 'shelter', force: true, colors: { body: 0xb9915f, trim: 0xf6f1e6, roof: 0x4a6a4a, accent: 0xe27a2c, awning: 0x5a3d9a } });
    if (b) { b.doorLat = 0; finishBuilding(b, terrain); }
    blk.park.shelter = b;
  }
  // yacht club on Marina Green + wharf tourist strip handled by virtual blocks
  placeFree('cafe', -190, -1152, 20, 12, Math.PI, { floors: 2, name: 'Marina Yacht Club', sign: 'MARINA YACHT CLUB', interior: 'cafe', type: 'cafe', force: true });
  placeFree('cafe', 120, -1148, 14, 10, Math.PI, { floors: 1, name: 'Harbor Light Cafe', sign: 'HARBOR LIGHT CAFE', interior: 'cafe', type: 'cafe', force: true });
  // Fisherman's Wharf promenade: paved landfill + curated waterfront buildings (world.json "wharf")
  if (WH) {
    for (const p of WH.paved || []) { plazas.push({ x0: p[0], z0: p[1], x1: p[2], z1: p[3], col: WH.paveColor ?? 0xd6cfc2 }); R.fillRect(p[0], p[1], p[2], p[3], SURF.plaza); }
    for (const s of WH.buildings || []) {
      const b = placeFree(s.style, s.at[0], s.at[1], s.w, s.d, s.rot ?? Math.PI, { force: true, floors: s.floors || 2, name: s.name, sign: s.sign, interior: s.interior, type: s.type, shopKind: s.shopKind, colors: s.colors, key: s.key });
      if (!b) continue;
      b.enterable = !!s.interior; if (!s.interior) b.type = s.type || 'landmark';
      b.wharf = true;
      if (s.doorLat != null) { b.doorLat = s.doorLat; finishBuilding(b, terrain); }
    }
  }

  // -------- piers (registered for raster/groundAt)
  // o: y1+axis ('x'|'z') = sloped ramp (y at the low-coordinate end, y1 at the high end); rails = sides to rail ('-x','+x','-z','+z');
  // gaps = [a,b] spans along a railed side left open; railCol = railings block movement; solid = concrete sides instead of piles.
  const addPier = (xa, za, xb, zb, y, o = {}) => { const x0 = Math.min(xa, xb), x1 = Math.max(xa, xb), z0 = Math.min(za, zb), z1 = Math.max(za, zb); pierRects.push({ x0, z0, x1, z1, y, ...o }); R.fillRect(x0, z0, x1, z1, SURF.pier); };
  // marina harbor: pile piers from the green out into the basin + breakwater walk
  for (const px of [-400, -280, -160, -40, 80, 200, 300]) addPier(px - 2.2, -1192, px + 2.2, -1250, 1.7);
  addPier(-460, -1262, 360, -1257, 2.2);
  // wharf: ramps/decks first (pierY takes the first rect that matches), then the seawall apron, piers and sea lion floats
  const wy = 2.42; // landfill (2.2) + sidewalk lift, so the apron and piers sit flush with the promenade paving
  const wharfPiers = [580, 680, 780, 886, 1106, 1206], ferryX = 1206;
  // skate/bike quirks: raised boardwalk with ramps, a cannery loading dock, and the gangway down to the sea lion floats
  addPier(1008, -1178, 1080, -1163, wy + 1.2, { solid: true, rails: ['-z'], deck: 0x8a6a48 });
  addPier(992, -1178, 1008, -1163, wy, { y1: wy + 1.2, axis: 'x', solid: true, rails: [], deck: 0x8a6a48 });
  addPier(1080, -1178, 1096, -1163, wy + 1.2, { y1: wy, axis: 'x', solid: true, rails: [], deck: 0x8a6a48 });
  addPier(528, -1166, 572, -1159, wy + 0.7, { solid: true, rails: [], deck: 0x9a968e });
  addPier(528, -1174, 572, -1166, wy, { y1: wy + 0.7, axis: 'z', solid: true, rails: [], deck: 0x9a968e });
  addPier(883, -1246, 889, -1232, 0.62, { y1: wy, axis: 'z', rails: ['-x', '+x'] });
  // seawall apron around the landfill (covers its drop-off); railings block the water except at the pier heads
  const gaps = wharfPiers.map(px => (px === ferryX ? [px - 8, px + 8] : px === 886 ? [px - 6, px + 6] : [px - 5, px + 5]));
  addPier(512.5, -1187.5, 1268.75, -1181.25, wy, { rails: ['-z'], gaps, railCol: true });
  addPier(512.5, -1181.25, 518.75, -1147.5, wy, { rails: ['-x'], railCol: true });
  addPier(1262.5, -1181.25, 1268.75, -1131.25, wy, { rails: ['+x'], railCol: true });
  for (const px of [580, 680, 780]) addPier(px - 5, -1187.5, px + 5, -1275, wy);
  addPier(880, -1187.5, 892, -1232, wy);
  addPier(1100, -1187.5, 1112, -1265, wy);
  addPier(ferryX - 8, -1187.5, ferryX + 8, -1262, wy);
  addPier(860, -1272, 960, -1246, 0.6, { rails: [], deck: 0x8c867c });
  addPier(930, -1294, 990, -1272, 0.55, { rails: [], deck: 0x8c867c });
  // golden gate bridge deck (walkable approach)
  const bridge = { x0: -1514, x1: -1486, zFrom: -1236, zTo: -1330, y: 25.35 };
  R.fillRect(bridge.x0, bridge.zTo, bridge.x1, bridge.zFrom, SURF.bridge);

  // -------- east edge (world.json "eastEdge"): downtown tower wall east of Polk, dead-end stubs with barricades, elevated freeway.
  // Runs after every other building so existing building ids stay stable.
  const EE = cfg.eastEdge;
  let eastEdge = null;
  if (EE) {
    const iE = nA - 1, curb = ax[iE] + wA[iE] / 2, front = curb + EE.walk, xs = front + EE.stubLen;
    const street = name => { const j = cfg.streets.findIndex(s => s.name === name); return j < 0 ? null : { name, z: sz[j], w: wS[j] }; };
    const walks = [], stubs = [], pads = [], cuts = [];
    const pave = (x0, z0, x1, z1) => { pads.push([x0, z0, x1, z1]); plazas.push({ x0, z0, x1, z1, col: 0x6a6870, road: true }); R.fillRect(x0, z0, x1, z1, SURF.road); };
    const walk = (x0, z0, x1, z1, curbSide) => { walks.push([x0, z0, x1, z1]); plazas.push({ x0, z0, x1, z1, col: 0xffffff, curb: curbSide }); R.fillRect(x0, z0, x1, z1, SURF.sidewalk); };
    const hv = (a, b, s) => hash2(Math.round(a), Math.round(b), s);
    const tower = (z0, z1, x0, depth, floors, tag) => {
      const d = depth[0] + (depth[1] - depth[0]) * hv(z0, x0, 41), f = floors[0] + Math.floor(hv(z1, x0, 43) * (floors[1] - floors[0] + 1));
      const b = placeFree('tower', x0 + d / 2, (z0 + z1) / 2, z1 - z0, d, -Math.PI / 2, { force: true, floors: f });
      if (b) b.eastEdge = tag;
      return b;
    };
    let k = 0;
    for (const W of EE.walls) {
      const cov = W.covered.map(street).filter(Boolean), st = W.stubs.map(street).filter(Boolean);
      const cor = st.map(s => [s.z - s.w / 2 - EE.walk, s.z + s.w / 2 + EE.walk, s]).sort((a, b) => a[0] - b[0]);
      let a = W.from;
      for (const c of [...cor, [W.to, W.to]]) {
        const b0 = Math.min(c[0], W.to);
        if (b0 - a > 1) {
          const cv = cov.find(s => s.z > a && s.z < b0);
          if (cv) { // one tall tower spanning the covered street, slimmer infill either side
            let m0 = cv.z - 0.7 * (cv.z - a), m1 = cv.z + 0.7 * (b0 - cv.z);
            if (m0 - a < 14) m0 = a; else tower(a, m0, front, W.depth, W.floors, 'wall');
            if (b0 - m1 < 14) m1 = b0; else tower(m1, b0, front, W.depth, W.floors, 'wall');
            tower(m0, m1, front, W.depth, W.main, 'wall');
          } else {
            const n = Math.max(1, Math.round((b0 - a) / 60));
            for (let i = 0; i < n; i++) tower(a + (b0 - a) * i / n, a + (b0 - a) * (i + 1) / n, front, W.depth, W.floors, 'wall');
          }
        }
        if (c[2]) {
          const s = c[2], r0 = s.z - s.w / 2, r1 = s.z + s.w / 2;
          cuts.push([r0, r1]);
          walk(front, c[0], xs, r0, '+z'); walk(front, r1, xs, c[1], '-z');
          pave(curb, r0, xs, r1);
          const kind = EE.barricades[k++ % EE.barricades.length];
          stubs.push({ name: s.name, z: s.z, r0, r1, c0: c[0], c1: c[1], x0: curb, x1: xs, kind });
          colliders.addOBB(xs + 0.6, s.z, 0.6, (c[1] - c[0]) / 2 + 1, 0, { landmark: true, barricade: true });
          // the closed street's view ends at a building just past the work zone; dirt underfoot in between
          tower(c[0] - 12, c[1] + 12, xs + EE.capGap, W.depth, W.floors, 'cap');
          plazas.push({ x0: xs + 1.2, z0: c[0], x1: xs + EE.capGap + 0.5, z1: c[1], col: 0x8a7457, road: true, closed: true });
        }
        a = Math.max(a, c[1]);
      }
    }
    let fwy = null;
    const F = EE.freeway;
    if (F) {
      const x0 = front, x1 = front + F.width, xm = (x0 + x1) / 2, [zS, zN] = F.deck;
      const n = Math.max(2, Math.round((zS - zN) / 40)), zs = [], raw = [];
      for (let i = 0; i <= n; i++) {
        const z = zS + (zN - zS) * i / n; let m = -1e9;
        for (let dz = -50; dz <= 50; dz += 10) for (const x of [x0, xm, x1]) m = Math.max(m, terrain.heightAt(x, z + dz));
        zs.push(z); raw.push(m + F.clear);
      }
      let Y = raw.slice();
      for (let pass = 0; pass < 2; pass++) Y = Y.map((y, i) => 0.25 * Y[Math.max(0, i - 1)] + 0.5 * y + 0.25 * Y[Math.min(n, i + 1)]);
      Y = Y.map((y, i) => Math.max(y, raw[i] - 1.5));
      const yFoot = terrain.heightAt(xm, F.foot) + 0.1, yEnd = terrain.heightAt(xm, F.end) + 0.1;
      // south on-ramp, deck segments (north = -z), north off-ramp; pierY slopes y (at z0) -> y1 (at z1)
      addPier(x0, zS, x1, F.foot, Y[0], { y1: yFoot, axis: 'z', fwy: 'ramp' });
      for (let i = 0; i < n; i++) addPier(x0, zs[i + 1], x1, zs[i], Y[i + 1], { y1: Y[i], axis: 'z', fwy: 'deck' });
      addPier(x0, F.end, x1, zN, yEnd, { y1: Y[n], axis: 'z', fwy: 'ramp' });
      const apS = [F.foot, F.foot + F.apron], apN = [F.end - F.apron, F.end];
      pave(curb, apS[0], x1, apS[1]); pave(curb, apN[0], x1, apN[1]);
      cuts.push(apS, apN);
      const tag = { landmark: true, freeway: true }, w0 = F.end + F.open, w1 = F.foot - F.open;
      colliders.addOBB(x0, (w0 + w1) / 2, 0.35, (w1 - w0) / 2, 0, tag);
      colliders.addOBB(x1, (apN[0] + apS[1]) / 2, 0.35, (apS[1] - apN[0]) / 2, 0, tag);
      // filler towers behind the freeway (unreachable; skyline only)
      const bd = F.backdrop;
      if (bd) for (let z = apN[0]; z < apS[1] - 20;) {
        const w = Math.min(apS[1] - z, 46 + 34 * hv(z, 3, 47));
        tower(z, z + w - 3, x1 + 4, bd.depth, bd.floors, 'backdrop'); z += w;
      }
      fwy = { name: F.name, x0, x1, foot: F.foot, end: F.end, deck: F.deck, zs, Y, yFoot, yEnd, open: F.open, apS, apN };
    }
    // Polk's east sidewalk, broken only where a stub street or freeway apron meets the avenue
    const zLo = Math.min(...EE.walls.map(W => W.from)), zHi = Math.max(...EE.walls.map(W => W.to));
    cuts.sort((p, q) => p[0] - q[0]);
    let za = zLo;
    for (const c of [...cuts, [zHi, zHi]]) { if (c[0] - za > 0.5) walk(curb, za, front, c[0], '-x'); za = Math.max(za, c[1]); }
    // the 3 m raster cell straddling Polk's curb stays road so the right lane isn't lifted; the exact strip rects handle the walk
    R.fillRect(curb - 0.5, zLo, curb + 0.5, zHi, SURF.road);
    eastEdge = { curb, front, xs, limitX: EE.limitX, stubs, walks, pads, fwy };
  }

  // -------- University of the City (world.json "university"): campus built around a small park's fountain.
  // Placed after every other building so existing building ids stay stable; trees later avoid its pavers + colliders.
  let campus = null;
  const UC = cfg.university, ucPark = UC && parks.find(p => p.name === UC.park && p.blk);
  if (ucPark) {
    const blk = ucPark.blk, col = UC.paveColor ?? 0xc9c4ba, tag = { landmark: true, campus: true };
    blk.park.campus = true; ucPark.campus = true;
    const paved = (UC.paved || []).map(p => ({ x0: p[0], z0: p[1], x1: p[2], z1: p[3], col, campus: true, closed: true }));
    for (const p of paved) { plazas.push(p); R.fillRect(p.x0, p.z0, p.x1, p.z1, SURF.plaza); }
    const cb = [];
    for (const s of UC.buildings || []) {
      const b = placeFree(s.style, s.at[0], s.at[1], s.w, s.d, s.rot ?? 0, { force: true, floors: s.floors || 2, name: s.name, sign: s.sign, interior: s.interior, type: s.type, shopKind: s.shopKind, colors: s.colors, key: s.key });
      if (!b) continue;
      b.enterable = !!s.interior; b.campus = true; cb.push(b);
    }
    const fx = blk.cx, fz = blk.cz, fr = (UC.fountain && UC.fountain.r) || 4.2, P = UC.props || {};
    colliders.addCircle(fx, fz, fr + 0.3, tag);
    for (const [x, z, r] of P.benches || []) colliders.addOBB(x, z, 0.9, 0.3, r, tag);
    for (const a of P.art || []) { if (a.kind === 'arcs') colliders.addOBB(a.at[0], a.at[1], 3.2, 0.6, a.rot || 0, tag); else colliders.addCircle(a.at[0], a.at[1], 1.6, tag); }
    for (const [x0, z0, x1, z1, n] of P.bollards || []) for (let i = 0; i < n; i++) { const t = n > 1 ? i / (n - 1) : 0.5; colliders.addCircle(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, 0.22, tag); }
    for (const [x, z, w, d, r] of P.planters || []) colliders.addOBB(x, z, w / 2, d / 2, r || 0, tag);
    for (const [x0, z0, x1, z1] of P.rails || []) colliders.addOBB((x0 + x1) / 2, (z0 + z1) / 2, 0.08, Math.hypot(x1 - x0, z1 - z0) / 2, Math.atan2(x1 - x0, z1 - z0), { landmark: true, campus: true, rail: true, x0, z0, x1, z1 });
    if (P.sign) colliders.addOBB(P.sign.at[0], P.sign.at[1], 2.6, 0.4, P.sign.rot || 0, tag);
    campus = { name: UC.name || 'University of the City', x: fx, z: fz, blk, park: ucPark, buildings: cb, paved, fountain: { x: fx, z: fz, r: fr }, props: P, spacing: UC.spacing || 7, bounds: { x0: blk.x0, z0: blk.z0, x1: blk.x1, z1: blk.z1 } };
  }

  const southEdge = buildSouthEdge(cfg, terrain, { colliders, raster, plazas, placeFree, eastEdge, buildings });
  const derelict = buildDerelict(cfg, { colliders, raster, plazas, placeFree });
  const parkGate = buildParkGate(cfg, { colliders, raster, plazas });
  const roseGarden = buildRoseGarden(cfg, { colliders });
  const conference = buildConference(cfg, terrain, { colliders, raster, plazas, pierRects, newB, districtAt });

  const pyramid = cfg.landmarks.glass_pyramid;
  if (pyramid) {
    const { x, z, w, d, plaza } = pyramid, hw = w / 2 + plaza, hd = d / 2 + plaza;
    plazas.push({ x0: x - hw, z0: z - hd, x1: x + hw, z1: z + hd, col: 0xd4d5ca, closed: true });
    raster.fillRect(x - hw, z - hd, x + hw, z + hd, SURF.plaza);
    colliders.addOBB(x, z, w / 2 + 0.6, d / 2 + 0.6, 0, { landmark: true, pyramid: true });
  }

  const garage = cfg.landmarks.windmill_garage;
  if (garage) {
    const { x, z, rot, w, d } = garage, s = Math.sin(rot), c = Math.cos(rot);
    const wall = (u, v, hw, hd) => colliders.addOBB(x + c * u + s * v, z - s * u + c * v, hw, hd, rot, { landmark: true, garage: true });
    wall(-w / 2 + 0.5, -d / 2, 0.5, d / 2);
    wall(w / 2 - 0.5, -d / 2, 0.5, d / 2);
    wall(0, -d + 0.5, w / 2, 0.5);
    for (const side of [-1, 1]) wall(side * (w / 2 + 6) / 2, 0, (w / 2 - 6) / 2, 0.5);
    const cx = x - s * d / 2, cz = z - c * d / 2, hw = (c * w + s * d) / 2 + 2, hd = (s * w + c * d) / 2 + 2;
    plazas.push({ x0: cx - hw, z0: cz - hd, x1: cx + hw, z1: cz + hd, col: 0x66686b });
    R.fillRect(cx - hw, cz - hd, cx + hw, cz + hd, SURF.plaza);
  }
  const ufo = cfg.landmarks.sf3am_place;
  if (ufo) {
    const { x, z, rx, rz, ringW } = ufo, N = 32;
    const mrx = rx - ringW / 2, mrz = rz - ringW / 2;
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * Math.PI * 2, a1 = ((i + 1) / N) * Math.PI * 2, am = (a0 + a1) / 2;
      // Leave the east (streetside) entrance portal open so players can walk into the grassy woodsy courtyard.
      const angDiff = Math.abs(Math.atan2(Math.sin(am), Math.cos(am)));
      if (angDiff < 0.14) continue;
      const x0 = x + Math.cos(a0) * mrx, z0 = z + Math.sin(a0) * mrz;
      const x1 = x + Math.cos(a1) * mrx, z1 = z + Math.sin(a1) * mrz;
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, segLen = Math.hypot(x1 - x0, z1 - z0);
      const rot = Math.atan2(x1 - x0, z1 - z0);
      colliders.addOBB(cx, cz, ringW / 2, segLen / 2 + 0.35, rot, { landmark: true, sf3amPlace: true });
    }
    // Entry plaza apron connecting the streetside front door to Octavia Construction's sidewalk
    plazas.push({ x0: x + rx - ringW - 1, z0: z - 5, x1: x + rx + 6.5, z1: z + 5, col: 0xc8ccd2, closed: true });
    R.fillRect(x + rx - ringW - 1, z - 5, x + rx + 6.5, z + 5, SURF.plaza);
  }

  // standalone murals: attach to whichever building footprint is closest to `near` (the building itself is unchanged)
  for (const m of cfg.murals || []) {
    const [px, pz] = m.near;
    const gap = b => {
      const dx = px - b.x, dz = pz - b.z, u = Math.abs(dx * b.l[0] + dz * b.l[1]) - b.w / 2, v = Math.abs(dx * b.f[0] + dz * b.f[1]) - b.d / 2;
      return Math.hypot(Math.max(u, 0), Math.max(v, 0));
    };
    let best = null, bestGap = 25;
    for (const b of buildings) { const g = gap(b); if (g < bestGap) { best = b; bestGap = g; } }
    if (!best) { console.warn('[world] no building for mural', m.name || m.image); continue; }
    const { near, ...spec } = m;
    (best.murals ||= []).push(spec);
  }

  // -------- trees
  const addTree = (x, z, k, s = 1, v = 0.5) => {
    const id = trees.length; trees.push({ x, z, k, s, v });
    colliders.addCircle(x, z, k === TREE.cypress ? 0.5 * s : 0.42 * s, null); return id;
  };
  const CF = cfg.landmarks.crissy_field; // open lawn for kites: no trees
  const treeOK = (x, z, margin = 1.8, gateClear = true) => {
    if (x < B.minX + 3 || x > B.maxX - 3 || z < B.minZ + 3 || z > southLimit - 3) return false;
    if (gateClear && parkGate && parkGate.near(x, z)) return false;
    if (roseGarden && roseGarden.near(x, z)) return false;
    if (terrain.sandClearAt(x, z, 20)) return false;
    if (CF && ((x - CF.x) / (CF.rx + 6)) ** 2 + ((z - CF.z) / (CF.rz + 6)) ** 2 < 1) return false;
    const s = R.get(x, z);
    if (s === SURF.road || s === SURF.pier || s === SURF.bridge || s === SURF.plaza) return false;
    if (terrain.heightAt(x, z) < 1.4 || terrain.lakeAt(x, z)) return false;
    return !colliders.overlaps(x, z, 0.5, 0.5, 0, margin);
  };
  const trng = new RNG(cfg.seed ^ 0x7777);
  // street trees along block sidewalks
  for (const b of blocks) {
    if (b.virtual && !b.park) continue;
    const west = b.cx < cfg.westDensity.x, p = b.park ? 0.3 : west ? 0.62 : 0.5;
    const place = (x, z) => { if (trng.next() < p && treeOK(x, z, 1.4)) addTree(x, z, b.district === 'Japantown' ? TREE.cherry : TREE.round, trng.range(0.8, 1.15), trng.next()); };
    const step = 17;
    for (let t = b.x0 + 8; t < b.x1 - 4; t += step) { place(t, b.z0 - SW + 0.9); place(t + 5, b.z1 + SW - 0.9); }
    for (let t = b.z0 + 8; t < b.z1 - 4; t += step) { place(b.x0 - SW + 0.9, t); place(b.x1 + SW - 0.9, t + 5); }
  }
  // park interiors
  for (const b of blocks) {
    if (!b.park || b.park.virtual) continue;
    const area = (b.x1 - b.x0) * (b.z1 - b.z0);
    const n = Math.floor(area / 230);
    for (let k = 0; k < n; k++) {
      const x = trng.range(b.x0 + 4, b.x1 - 4), z = trng.range(b.z0 + 4, b.z1 - 4);
      const kind = trng.weighted({ round: 3, oak: 3, cypress: 2, euc: 1, pine: 1 });
      if (treeOK(x, z, 3.5)) addTree(x, z, TREE[kind], trng.range(0.9, 1.4), trng.next());
    }
  }
  // yards (west is leafier)
  for (const b of blocks) {
    if (b.park || b.plaza || b.virtual) continue;
    const west = b.cx < cfg.westDensity.x;
    const n = Math.floor((west ? cfg.westDensity.yardTrees * 7 : 3) * trng.next());
    for (let k = 0; k < n; k++) {
      const x = trng.range(b.x0 + 4, b.x1 - 4), z = trng.range(b.z0 + 4, b.z1 - 4);
      if (treeOK(x, z, 1.5)) addTree(x, z, trng.chance(0.2) ? TREE.cypress : TREE.round, trng.range(0.8, 1.2), trng.next());
    }
  }
  // woods
  const wood = (x0, z0, x1, z1, grid, thr, kinds, o = {}) => {
    for (let x = x0; x < x1; x += grid) for (let z = z0; z < z1; z += grid) {
      const px = x + (hash2(x | 0, z | 0, 61) - 0.5) * grid * 0.9, pz = z + (hash2(x | 0, z | 0, 62) - 0.5) * grid * 0.9;
      if (o.mask && !o.mask(px, pz)) continue;
      const n = fbm(px * 0.012, pz * 0.012, 3, 44);
      if (n < thr || hash2(x | 0, z | 0, 63) > (o.density ?? 0.8)) continue;
      const kind = (() => { let r = hash2(x | 0, z | 0, 64) * kinds.reduce((a, k) => a + k[1], 0); for (const k of kinds) { r -= k[1]; if (r <= 0) return k[0]; } return kinds[0][0]; })();
      if (treeOK(px, pz, 3)) addTree(px, pz, TREE[kind], 0.9 + hash2(x | 0, z | 0, 65) * 0.8, hash2(x | 0, z | 0, 66));
    }
  };
  const notIn = (r) => (x, z) => !(x > r[0] && x < r[2] && z > r[1] && z < r[3]);
  const presidioMask = (x, z) => notIn([-1190, -580, -910, -450])(x, z) && roads.inVoid(x, z);
  wood(-1610, -1280, -780, -340, 12, 0.46, [['cypress', 4], ['euc', 4], ['pine', 2]], { mask: presidioMask, density: 0.85 });
  const ggMask = (x, z) => notIn([-1290, 625, -1010, 775])(x, z) && notIn([-1010, 480, -880, 560])(x, z) && roads.inVoid(x, z);
  wood(-1620, 465, -690, 860, 16, 0.55, [['cypress', 3], ['euc', 3], ['oak', 3], ['pine', 1], ['round', 2]], { mask: ggMask, density: 0.6 });
  wood(-480, 880, -20, 1170, 18, 0.5, [['euc', 5], ['cypress', 2], ['pine', 1]], { mask: (x, z) => (x + 250) ** 2 + (z - 1030) ** 2 > 60 * 60 && terrain.heightAt(x, z) > 10 && R.get(x, z) === SURF.grass && !colliders.overlaps(x, z, 1, 1, 0, 6), density: 0.5 });
  if (southEdge) for (const s of southEdge.sections.filter(s => s.kind === 'woods')) {
    wood(s.from + 5, s.z - 45, s.to - 5, s.z + 28, 7, 0.1, [['cypress', 4], ['pine', 4], ['euc', 2]], { density: 0.95 });
  }
  // marina palms
  for (let x = -740; x < 500; x += 26) if (treeOK(x, -1132, 1)) addTree(x, -1132, TREE.palm, 1.1, hash2(x | 0, 3, 3));
  // wharf lawn under the bluff: a loose row of cypress and palms
  if (WH) for (let x = 532; x < 1255; x += 21) { const z = -1124 + (hash2(x | 0, 9, 4) - 0.5) * 8; if (treeOK(x, z, 2)) addTree(x, z, hash2(x | 0, 5, 4) < 0.4 ? TREE.palm : TREE.cypress, 0.9 + hash2(x | 0, 6, 4) * 0.4, hash2(x | 0, 7, 4)); }
  // hand-placed groves (world.json "groves"): a ring of trees around a spot, leaving the middle open
  for (const g of cfg.groves || []) {
    const gr = new RNG(cfg.seed ^ (g.x | 0) ^ ((g.z | 0) << 8));
    for (let k = 0; k < (g.n || 8); k++) {
      const a = gr.next() * Math.PI * 2, r = gr.range(g.rMin || 10, g.rMax || 30), x = g.x + Math.cos(a) * r, z = g.z + Math.sin(a) * r;
      const kind = (g.kinds || ['oak'])[Math.floor(gr.next() * (g.kinds || ['oak']).length)];
      if (treeOK(x, z, 3)) addTree(x, z, TREE[kind] ?? TREE.oak, gr.range(0.95, 1.4), gr.next());
    }
  }
  // hand-placed trees framing the Golden Gate Park entrance
  if (parkGate) for (const [x, z, k, s] of parkGate.trees) if (treeOK(x, z, 1.2, false)) addTree(x, z, TREE[k] ?? TREE.oak, s || 1.1, hash2(x | 0, z | 0, 74));
  // thick wood between the Rose Garden and Kennedy Dr: dense jittered grid, no noise gaps
  const RW = roseGarden?.woods;
  if (RW) for (const [x0, z0, x1, z1] of RW.rects || []) {
    const g = RW.grid || 5, kinds = RW.kinds || [['oak', 1]], tot = kinds.reduce((a, k) => a + k[1], 0);
    for (let x = x0 + g / 2; x < x1; x += g) for (let z = z0 + g / 2; z < z1; z += g) {
      const px = x + (hash2(x | 0, z | 0, 91) - 0.5) * g * 0.8, pz = z + (hash2(x | 0, z | 0, 92) - 0.5) * g * 0.8;
      if (!roseGarden.inWoods(px, pz) || hash2(x | 0, z | 0, 93) > (RW.density ?? 0.9)) continue;
      let r = hash2(x | 0, z | 0, 94) * tot, kind = kinds[0][0];
      for (const k of kinds) { r -= k[1]; if (r <= 0) { kind = k[0]; break; } }
      if (treeOK(px, pz, 1.0)) addTree(px, pz, TREE[kind] ?? TREE.oak, 0.95 + hash2(x | 0, z | 0, 95) * 0.6, hash2(x | 0, z | 0, 96));
    }
  }
  // grassy woodsy courtyard inside 3 SF3AM Place
  if (ufo) {
    const gr = new RNG(cfg.seed ^ 0x35f3a);
    const irx = ufo.rx - ufo.ringW - 3.2, irz = ufo.rz - ufo.ringW - 3.2;
    const kinds = ['oak', 'oak', 'cypress', 'round'];
    for (let k = 0; k < 28; k++) {
      const a = (k / 28) * Math.PI * 2 + gr.range(-0.18, 0.18);
      const f = 0.22 + Math.sqrt(gr.next()) * 0.74;
      const tx = ufo.x + Math.cos(a) * irx * f, tz = ufo.z + Math.sin(a) * irz * f;
      if (tx > ufo.x + irx * 0.4 && Math.abs(tz - ufo.z) < 4.5) continue;
      if (treeOK(tx, tz, 1.8)) addTree(tx, tz, TREE[kinds[k % kinds.length]] ?? TREE.oak, gr.range(0.9, 1.45), gr.next());
    }
  }
  // japan town cherries ringing the plaza
  for (let a = 0; a < 20; a++) { const t = (a / 20) * Math.PI * 2; const x = jBlock.cx + Math.cos(t) * 52, z = jBlock.cz + Math.sin(t) * 38; if (treeOK(x, z, 1)) addTree(x, z, TREE.cherry, 1.1, a / 20); }

  // -------- lamps along block sidewalks
  for (const b of blocks) {
    if (b.virtual && !b.park) continue;
    const L = (x, z, dx, dz) => lamps.push({ x, z, dx, dz });
    for (let t = b.x0 + 14; t < b.x1 - 10; t += 38) { L(t, b.z0 - 0.7, 0, -1); L(t + 19, b.z1 + 0.7, 0, 1); }
    for (let t = b.z0 + 14; t < b.z1 - 10; t += 40) { L(b.x0 - 0.7, t + 8, -1, 0); L(b.x1 + 0.7, t + 20, 1, 0); }
  }
  // wharf promenade: old-school green banner lamps along the seawall, skipping the pier heads
  if (WH && WH.lamps) {
    const [lx0, lx1, step] = WH.lamps.x;
    for (const lz of WH.lamps.z) for (let x = lx0; x <= lx1; x += step) {
      if (wharfPiers.some(px => Math.abs(px - x) < 9)) continue;
      if (!colliders.overlaps(x, lz, 0.3, 0.3, 0, 0.6)) { lamps.push({ x, z: lz, dx: 0, dz: lz < -1170 ? -1 : 1, style: 'wharf', banner: (x / step | 0) & 1 }); colliders.addCircle(x, lz, 0.25, null); }
    }
  }
  // -------- signal poles & crosswalks
  const crosswalks = [];
  const signalNodes = [];
  for (const n of roads.nodes) {
    if (n.gi == null || n.mid || n.special) continue;
    const eids = roads.adj.get(n.id);
    if (eids.length < 3) continue;
    const aHalf = wA[n.gi] / 2, sHalf = wS[n.gj] / 2;
    for (const eid of eids) {
      const e = roads.edges[eid]; if (e.special || !e.axis) continue;
      const other = e.a === n.id ? roads.nodes[e.b] : roads.nodes[e.a];
      const ax2 = Math.sign(other.x - n.x), az2 = Math.sign(other.z - n.z);
      const crossHalf = e.axis === 'ns' ? sHalf : aHalf;
      const armHalf = e.width / 2;
      const cxp = n.x + (e.axis === 'ew' ? ax2 * (crossHalf + 2.4) : 0), czp = n.z + (e.axis === 'ns' ? az2 * (crossHalf + 2.4) : 0);
      const walk = e.axis === 'ns' ? 'ew' : 'ns';
      const px = walk === 'ew' ? 1 : 0, pz = walk === 'ew' ? 0 : 1;
      crosswalks.push({ x: cxp, z: czp, axis: walk, node: n.id, len: e.width, w: 3.2, a: { x: cxp - px * (armHalf + 1.8), z: czp - pz * (armHalf + 1.8) }, b: { x: cxp + px * (armHalf + 1.8), z: czp + pz * (armHalf + 1.8) } });
    }
    if (n.signal) signalNodes.push(n);
  }

  // -------- sidewalk points
  const sidewalkPoints = [];
  const spt = (x, z, kind) => sidewalkPoints.push({ x, z, kind });
  for (const b of blocks) {
    if (b.virtual && !b.park) continue;
    const i0 = SW / 2;
    const rx0 = b.x0 - i0, rx1 = b.x1 + i0, rz0 = b.z0 - i0, rz1 = b.z1 + i0;
    for (let t = rx0; t <= rx1; t += 14) { spt(t, rz0, 'sidewalk'); spt(t, rz1, 'sidewalk'); }
    for (let t = rz0 + 14; t < rz1; t += 14) { spt(rx0, t, 'sidewalk'); spt(rx1, t, 'sidewalk'); }
    if (b.park || b.plaza) {
      const n = Math.floor((b.x1 - b.x0) * (b.z1 - b.z0) / 900);
      for (let k = 0; k < n; k++) spt(trng.range(b.x0 + 3, b.x1 - 3), trng.range(b.z0 + 3, b.z1 - 3), b.plaza ? 'plaza' : 'park');
    }
  }
  for (const e of roads.edges) {
    if (!e.special) continue;
    const A = roads.nodes[e.a];
    for (let t = 6; t < e.len; t += 20) for (const s of [-1, 1]) spt(A.x + e.dx * t - e.dz * s * (e.width / 2 + 2), A.z + e.dz * t + e.dx * s * (e.width / 2 + 2), 'park');
  }
  for (const p of parks) if (p.kind === 'big') { const n = Math.floor(p.w * p.d / 14000); for (let k = 0; k < n; k++) { const x = p.x + (trng.next() - 0.5) * p.w, z = p.z + (trng.next() - 0.5) * p.d; if (R.get(x, z) === SURF.park && !colliders.overlaps(x, z, 0.5, 0.5, 0, 0.5) && terrain.heightAt(x, z) > 1.5 && !terrain.lakeAt(x, z)) spt(x, z, 'park'); } }
  if (parkGate) for (const p of parkGate.walkPoints) spt(p.x, p.z, 'park');
  if (roseGarden) for (const p of roseGarden.walkPoints) spt(p.x, p.z, 'park');
  for (const p of plazas) if (!p.closed) for (let x = p.x0 + 5; x < p.x1 - 3; x += 13) for (let z = p.z0 + 4; z < p.z1 - 3; z += 11) spt(x, z, 'plaza');
  if (campus) { // denser campus walk points so students can mill about the quad
    const sp = campus.spacing;
    for (const p of campus.paved) for (let x = p.x0 + 2.5; x < p.x1 - 2; x += sp) for (let z = p.z0 + 2.5; z < p.z1 - 2; z += sp) sidewalkPoints.push({ x, z, kind: 'plaza', campus: true });
  }
  const pts = sidewalkPoints.filter(p => { const s = R.get(p.x, p.z); return s !== SURF.road && terrain.heightAt(p.x, p.z) > 1.2 && !colliders.overlaps(p.x, p.z, 0.3, 0.3, 0, 0.3); });

  // -------- cell lists
  const cells = Array.from({ length: NCX * NCZ }, () => ({ buildings: [], blocks: [], edges: [], trees: [], lamps: [], crosswalks: [], signals: [], pierRects: [], props: [] }));
  const put = (arr, x, z, key, item) => { const c = cellIndex(x, z); if (c >= 0) cells[c][key].push(item); };
  for (const b of buildings) if (!b.raised) put(null, b.x, b.z, 'buildings', b); // raised halls draw themselves
  for (const b of blocks) put(null, b.cx, b.cz, 'blocks', b);
  for (const e of roads.edges) { const A = roads.nodes[e.a], Bn = roads.nodes[e.b]; put(null, (A.x + Bn.x) / 2, (A.z + Bn.z) / 2, 'edges', e); }
  for (const t of trees) put(null, t.x, t.z, 'trees', t);
  for (const l of lamps) put(null, l.x, l.z, 'lamps', l);
  for (const c of crosswalks) put(null, c.x, c.z, 'crosswalks', c);
  for (const n of signalNodes) put(null, n.x, n.z, 'signals', n);

  return { roads, blocks, grid, buildings, parks, trees, lamps, props, plazas, pierRects, bridge, crosswalks, signalNodes, sidewalkPoints: pts, colliders, raster, cells, districtAt, jBlock, plBlock, specialsOut, placeFree, hg, eastEdge, southEdge, derelict, parkGate, roseGarden, conference, campus };
}
