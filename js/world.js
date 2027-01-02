// SF3AM world module: builds the whole map from data/world.json and exposes G.world (see contract).
import * as THREE from 'three';
import { RNG } from './core.js';
import { clamp, lerp, hash2, MeshBuilder } from './world/util.js';
import { createTerrain } from './world/terrain.js';
import { buildLayout, CELL, CELL_X0, CELL_Z0, NCX, NCZ } from './world/layout.js';
import { SURF } from './world/collide.js';
import { buildGround, R_LIFT, S_LIFT } from './world/ground.js';
import { buildProps, buildSignalBulbs } from './world/props.js';
import { buildCellBuildings } from './world/buildings.js';
import { buildLandmarks } from './world/landmarks.js';
import { createSky } from './world/sky.js';
import { U, makeFacadeMaterial, makeSolidMaterial } from './world/materials.js';
import { makeFacadeTiles, makeAsphalt, makeConcrete, makeWaterNormal, makeGlowTex, makeGrassNoise, SignAtlas, makeSignTexture, makeRobotaxiBayTexture } from './world/textures.js';

export { makeSignTexture };
export let lights = null;

const tick = () => new Promise(r => setTimeout(r, 0));
const DEBUG = typeof location !== 'undefined' && /[?&]worlddebug/.test(location.search);
const VIS_DIST = 860;

export async function buildWorld(G) {
  const t0 = performance.now();
  const lap = (n) => { if (DEBUG) console.info('[world]', n, Math.round(performance.now() - t0), 'ms'); };
  let cfg = G.data && G.data.world && G.data.world.terrain ? G.data.world : null;
  if (!cfg) cfg = await (await fetch('data/world.json')).json();
  const B = cfg.bounds;
  const terrain = createTerrain(cfg);
  const L = buildLayout(cfg, terrain);
  lap('layout');
  const { roads, colliders, raster: R } = L;
  await tick();

  // ------------------------------------------------------------------ textures & materials
  const tiles = makeFacadeTiles(), asphalt = makeAsphalt(), concrete = makeConcrete(), grass = makeGrassNoise(), waterN = makeWaterNormal(), glowTex = makeGlowTex(64);
  const atlas = new SignAtlas();
  lap('textures');
  const M = {
    facade: makeFacadeMaterial(tiles), solid: makeSolidMaterial(), solidNoFog: makeSolidMaterial({ fog: false }),
    decal: makeSolidMaterial({ polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
    terrain: new THREE.MeshStandardMaterial({ vertexColors: true, map: grass, roughness: 1, metalness: 0 }),
    road: new THREE.MeshStandardMaterial({ map: asphalt.map, roughnessMap: asphalt.rough, roughness: 0.95, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide }),
    walk: new THREE.MeshStandardMaterial({ map: concrete, vertexColors: true, roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, side: THREE.DoubleSide }),
    paint: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5, side: THREE.DoubleSide }),
    signs: new THREE.MeshStandardMaterial({ map: atlas.texture, emissive: 0xffffff, emissiveMap: atlas.texture, emissiveIntensity: 0.08, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    lamps: new THREE.MeshBasicMaterial({ color: 0x555060, toneMapped: false }),
    glow: new THREE.MeshBasicMaterial({ map: glowTex, color: 0xffa04a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }),
    water: new THREE.MeshStandardMaterial({ color: 0x2c5f8c, roughness: 0.14, metalness: 0.1, normalMap: waterN, normalScale: new THREE.Vector2(0.55, 0.55), transparent: true, opacity: 0.9 }),
    skirt: new THREE.MeshStandardMaterial({ color: 0x78a84a, roughness: 1 }),
  };
  waterN.repeat.set(380, 380);
  const cWaterBase = new THREE.Color(0x2a5a86), cLampOff = new THREE.Color(0x4d4858), cLampOn = new THREE.Color(0xffd9a0).multiplyScalar(1.5);

  // ------------------------------------------------------------------ ground + props + buildings
  const ground = buildGround(cfg, terrain, L);
  lap('ground');
  await tick();
  const props = buildProps(L, terrain, cfg);
  lap('props');
  await tick();
  const root = G.worldGroup; // everything exterior lives here
  const cellGroups = [], glowMeshes = [];
  const holder = new THREE.Group(); holder.name = 'cells'; root.add(holder);
  const mkMesh = (geo, mat, cast, recv = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = recv; m.matrixAutoUpdate = false; return m; };
  let facadeTris = 0;
  for (let ci = 0; ci < NCX * NCZ; ci++) {
    const c = L.cells[ci], gr = ground.cells[ci], pr = props[ci];
    const g = new THREE.Group(); g.matrixAutoUpdate = false; g.name = 'cell' + ci;
    if (gr.terrain) g.add(mkMesh(gr.terrain, M.terrain, false));
    if (gr.road) g.add(mkMesh(gr.road, M.road, false));
    if (gr.walk) g.add(mkMesh(gr.walk, M.walk, false));
    if (gr.paint) g.add(mkMesh(gr.paint, M.paint, false));
    if (c.buildings.length) {
      for (const b of c.buildings) if (b.door) b.door.y = terrain.heightAt(b.door.x, b.door.z) + 0.1;
      const bg = buildCellBuildings(c.buildings, atlas);
      if (bg.facade) { g.add(mkMesh(bg.facade, M.facade, true)); facadeTris += bg.facade.index.count / 3; }
      if (bg.signs) g.add(mkMesh(bg.signs, M.signs, false));
    }
    if (pr) {
      if (pr.solid) g.add(mkMesh(pr.solid, M.solid, true));
      if (pr.lamps) g.add(mkMesh(pr.lamps, M.lamps, false, false));
      if (pr.glow) { const m = mkMesh(pr.glow, M.glow, false, false); glowMeshes.push(m); g.add(m); }
    }
    if (!g.children.length) continue;
    g.userData.cx = CELL_X0 + (ci % NCX + 0.5) * CELL; g.userData.cz = CELL_Z0 + (Math.floor(ci / NCX) + 0.5) * CELL;
    holder.add(g); cellGroups.push(g);
    if (ci % 25 === 24) await tick();
  }
  await tick();

  const murals = L.buildings.filter(b => b.mural || b.murals?.length);
  if (murals.length) {
    const loader = new THREE.TextureLoader();
    const group = new THREE.Group(); group.name = 'murals';
    for (const b of murals) for (const spec of [...(b.mural ? [b.mural] : []), ...(b.murals || [])]) {
      const texture = await loader.loadAsync(spec.image);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 8;
      const maxHeight = Math.max(2, b.floors * b.floorH - 0.45);
      const wall = spec.wall || 'front';
      const side = wall === 'left' || wall === 'right';
      const angle = b.rot + (wall === 'left' ? -Math.PI / 2 : wall === 'right' ? Math.PI / 2 : wall === 'back' ? Math.PI : 0);
      const nx = Math.sin(angle), nz = Math.cos(angle), depth = (side ? b.w : b.d) / 2 + 0.09;
      const lift = typeof spec.bottom === 'number' ? spec.bottom : null;
      let height = Math.min(spec.maxHeight || 6, lift == null ? maxHeight : Math.max(1, maxHeight - lift));
      let width = Math.min(spec.maxWidth || 12, (side ? b.d : b.w) - 1.6, height * 2);
      let bottom = b.y + (lift ?? Math.min(0.25, maxHeight - height)), along = 0;
      if (spec.fit === 'base') {
        // fit inside the windowless foundation that a slope exposes below the ground floor, from the downhill corner
        const aspect = texture.image.width / texture.image.height, len = side ? b.d : b.w;
        const tx = Math.cos(angle), tz = -Math.sin(angle), cx = b.x + nx * depth, cz = b.z + nz * depth;
        const g = s => terrain.heightAt(cx + tx * s, cz + tz * s) + 0.25;
        const dir = g(-len / 2) < g(len / 2) ? 1 : -1, start = -dir * (len / 2 - 0.4), top = b.y - 0.12;
        let best = null;
        for (let w = 0.5; w <= Math.min(spec.maxWidth || 12, len - 0.8); w += 0.1) {
          let low = -Infinity;
          for (let k = 0; k <= 10; k++) low = Math.max(low, g(start + dir * w * k / 10));
          const h = Math.min(w / aspect, spec.maxHeight || 6);
          if (top - low >= h) best = { w: h * aspect, h, low };
        }
        if (!best) { console.warn('[world] no exposed base for mural', spec.image); continue; }
        width = best.w; height = best.h;
        bottom = best.low + (spec.baseAlign === 'bottom' ? (spec.bottomGap ?? 0.12) : (top - best.low - height) / 2);
        along = start + dir * width / 2;
      } else if (spec.fitImage) {
        const aspect = texture.image.width / texture.image.height;
        width = Math.min(width, height * aspect);
        height = width / aspect;
      }
      const material = new THREE.MeshStandardMaterial({
        map: texture, roughness: 0.92, metalness: 0,
        polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      });
      const mural = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
      mural.position.set(
        b.x + nx * depth + Math.cos(angle) * along,
        bottom + height / 2,
        b.z + nz * depth - Math.sin(angle) * along,
      );
      mural.rotation.y = angle;
      mural.receiveShadow = true;
      mural.name = spec.name || b.key + (spec.wall ? '_' + wall : '');
      group.add(mural);
    }
    root.add(group);
  }

  lap('cells');
  // water
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), M.water); sea.rotation.x = -Math.PI / 2; sea.position.y = 0; sea.frustumCulled = false; sea.receiveShadow = false; sea.name = 'sea'; root.add(sea);
  ground.lakeGeos.forEach((geo) => { const m = new THREE.Mesh(geo, M.water); m.receiveShadow = false; root.add(m); });
  // skirt (east / south of the map) so the horizon isn't empty
  const skirtY = ground.skirtH - 0.05;
  for (const [x0, z0, x1, z1] of [[2000, -1500, 9000, 6000], [-2000, 1500, 2000, 6000]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), M.skirt); m.rotation.x = -Math.PI / 2; m.position.set((x0 + x1) / 2, skirtY, (z0 + z1) / 2); root.add(m);
  }

  // landmarks
  const LM = buildLandmarks({ cfg, terrain, L, makeMat: M });
  lap('landmarks');
  root.add(LM.group);
  const signalBulbs = buildSignalBulbs(L, terrain); root.add(signalBulbs);
  await tick();

  // ------------------------------------------------------------------ sky + lights
  const sky = createSky(G, G.scene, G.camera);
  lap('sky');
  lights = { sun: sky.sun, hemi: sky.hemi };

  // ------------------------------------------------------------------ queries
  const _c = { x: 0, z: 0 };
  const piers = L.pierRects, bridge = L.bridge;
  const pierY = (x, z) => {
    for (let i = 0; i < piers.length; i++) {
      const p = piers[i];
      if (x < p.x0 || x > p.x1 || z < p.z0 || z > p.z1) continue;
      if (p.y1 == null) return p.y;
      const t = p.axis === 'x' ? (x - p.x0) / (p.x1 - p.x0) : (z - p.z0) / (p.z1 - p.z0);
      return p.y + (p.y1 - p.y) * t;
    }
    return null;
  };
  const heightAt = (x, z) => terrain.heightAt(x, z);
  // The surface raster is 3 m coarse and its lot-side cell is painted grass, so the inner part of a 3.5 m sidewalk reads as lawn
  // and characters sank 0.22 m below the visible pavement. Near sidewalks, test the real strips (same rects as ground.js walkStrip).
  const SWID = cfg.sidewalk, wRects = [], wBuckets = new Map(), WB = 64;
  for (const b of L.blocks) {
    if (b.virtual) wRects.push(b.park || b.j === -1 ? [b.x0 - SWID, b.z1, b.x1 + SWID, b.z1 + SWID] : [b.x0 - SWID, b.z0 - SWID, b.x1 + SWID, b.z0]);
    else wRects.push([b.x0 - SWID, b.z0 - SWID, b.x1 + SWID, b.z0], [b.x0 - SWID, b.z1, b.x1 + SWID, b.z1 + SWID], [b.x0 - SWID, b.z0, b.x0, b.z1], [b.x1, b.z0, b.x1 + SWID, b.z1]);
  }
  if (L.eastEdge) wRects.push(...L.eastEdge.walks);
  wRects.forEach((r, k) => {
    for (let i = Math.floor(r[0] / WB); i <= Math.floor(r[2] / WB); i++) for (let j = Math.floor(r[1] / WB); j <= Math.floor(r[3] / WB); j++) { const key = i + ',' + j; (wBuckets.get(key) || wBuckets.set(key, []).get(key)).push(k); }
  });
  const onWalk = (x, z) => {
    const a = wBuckets.get(Math.floor(x / WB) + ',' + Math.floor(z / WB)); if (!a) return false;
    for (let n = 0; n < a.length; n++) { const r = wRects[a[n]]; if (x >= r[0] && x <= r[2] && z >= r[1] && z <= r[3]) return true; }
    return false;
  };
  const nearWalk = new Uint8Array(R.data.length); // raster cells touched by a real sidewalk strip: only these need the exact test
  for (const r of wRects) {
    const i0 = Math.max(0, Math.floor((r[0] - R.minX) / R.res)), i1 = Math.min(R.w - 1, Math.floor((r[2] - R.minX) / R.res));
    const j0 = Math.max(0, Math.floor((r[1] - R.minZ) / R.res)), j1 = Math.min(R.h - 1, Math.floor((r[3] - R.minZ) / R.res));
    for (let j = j0; j <= j1; j++) nearWalk.fill(1, j * R.w + i0, j * R.w + i1 + 1);
  }
  const groundAt = (x, z) => {
    const s = R.get(x, z), h = terrain.heightAt(x, z);
    if (s === SURF.sidewalk || s === SURF.plaza) return h + S_LIFT;
    if (s === SURF.road || s === SURF.grass || s === SURF.park) {
      const i = Math.floor((x - R.minX) / R.res), j = Math.floor((z - R.minZ) / R.res);
      if (i >= 0 && j >= 0 && i < R.w && j < R.h && nearWalk[j * R.w + i] && onWalk(x, z)) return h + S_LIFT;
      if (s === SURF.road) return h + R_LIFT;
    }
    if (s === SURF.pier) { const y = pierY(x, z); return y == null ? h : y; }
    if (s === SURF.bridge) return bridge.y;
    return h;
  };
  const isWater = (x, z) => {
    const s = R.get(x, z);
    if (s === SURF.pier || s === SURF.bridge) return false;
    const h = terrain.heightAt(x, z);
    const lk = h < 6 && terrain.lakeAt(x, z);
    if (lk) return h < lk.level - 0.25;
    return h < -0.2;
  };
  const inBuilding = (x, z) => colliders.pointIn(x, z, true) >= 0;
  const surfaceAt = (x, z) => {
    const s = R.get(x, z);
    if (s === SURF.pier) return 'pier';
    if (s === SURF.bridge) return 'bridge';
    if (isWater(x, z)) return 'water';
    if (inBuilding(x, z)) return 'building';
    if (s === SURF.road) return 'road';
    if (s === SURF.sidewalk) return 'sidewalk';
    if (s === SURF.plaza) return 'plaza';
    if (s === SURF.park) return 'park';
    return 'grass';
  };
  const district = (x, z) => cfg._districtAt(x, z);
  // the east edge (towers, barricades, freeway) is walled by colliders, so movement may run past bounds.maxX up to its limit
  const minX = B.minX + 1.5, maxX = (L.eastEdge?.limitX ?? B.maxX) - 1.5, minZ = B.minZ + 1.5, maxZ = (L.southEdge?.limitZ ?? B.maxZ) - 1.5;
  const angs = []; for (let i = 0; i < 16; i++) angs.push([Math.cos(i * Math.PI / 8), Math.sin(i * Math.PI / 8)]);
  const collide = (x, z, r = 0.45) => {
    _c.x = x < minX ? minX : x > maxX ? maxX : x; _c.z = z < minZ ? minZ : z > maxZ ? maxZ : z;
    colliders.resolve(_c, r);
    if (isWater(_c.x, _c.z)) { // push to the nearest dry spot
      const ox = _c.x, oz = _c.z; let done = false;
      for (let d = 1.5; d <= 36 && !done; d += 1.5) for (let k = 0; k < 16; k++) {
        const px = ox + angs[k][0] * d, pz = oz + angs[k][1] * d;
        if (px < minX || px > maxX || pz < minZ || pz > maxZ || isWater(px, pz)) continue;
        _c.x = px; _c.z = pz; colliders.resolve(_c, r); done = true; break;
      }
    }
    _c.x = _c.x < minX ? minX : _c.x > maxX ? maxX : _c.x; _c.z = _c.z < minZ ? minZ : _c.z > maxZ ? maxZ : _c.z;
    return _c;
  };

  // ------------------------------------------------------------------ signals
  const sg = cfg.signals, cyc = sg.cycle, gE = sg.greenEach, yl = sg.yellow, half = cyc / 2;
  const nodes = roads.nodes;
  const signals = {
    cycle: cyc,
    state(node, axis) {
      const n = typeof node === 'number' ? nodes[node] : node;
      if (!n || !n.signal) return 'green';
      let t = ((G.time || 0) + n.phase) % cyc; if (t < 0) t += cyc;
      if (axis === 'ns') return t < gE ? 'green' : t < gE + yl ? 'yellow' : 'red';
      if (t < half) return 'red';
      const u = t - half; return u < gE ? 'green' : u < gE + yl ? 'yellow' : 'red';
    },
    isSignal: (node) => { const n = typeof node === 'number' ? nodes[node] : node; return !!(n && n.signal); },
    // a walk light for pedestrians crossing in direction axis ('ew' = walking east-west): they go when traffic parallel to them is green
    canWalk(node, axis) { const s = this.state(node, axis); return s === 'green'; },
  };
  const COL = { green: new THREE.Color(0x38e07a), yellow: new THREE.Color(0xffd23c), red: new THREE.Color(0xff5a1f), off: new THREE.Color(0x232228) };
  const sigNodes = L.signalNodes, sigCache = new Int8Array(sigNodes.length * 2).fill(-1);
  const SIDX = { green: 0, yellow: 1, red: 2 };
  function updateSignals() {
    let dirty = false;
    for (let k = 0; k < sigNodes.length; k++) {
      const n = sigNodes[k];
      for (let a = 0; a < 2; a++) {
        const st = signals.state(n, a === 0 ? 'ns' : 'ew'), si = SIDX[st];
        if (sigCache[k * 2 + a] === si) continue;
        sigCache[k * 2 + a] = si; dirty = true;
        for (let c = 0; c < 4; c++) for (let b = 0; b < 3; b++) {
          const on = (b === 0 && si === 2) || (b === 1 && si === 1) || (b === 2 && si === 0);
          signalBulbs.setColorAt(k * 24 + (c * 2 + a) * 3 + b, on ? COL[st] : COL.off);
        }
      }
    }
    if (dirty) signalBulbs.instanceColor.needsUpdate = true;
  }
  updateSignals();

  // ------------------------------------------------------------------ road graph helpers
  const gridCS = 160, gridN = new Map();
  for (const n of nodes) { const k = Math.floor(n.x / gridCS) + ',' + Math.floor(n.z / gridCS); (gridN.get(k) || gridN.set(k, []).get(k)).push(n); }
  roads.nearestNode = (x, z) => {
    const ci = Math.floor(x / gridCS), cj = Math.floor(z / gridCS); let best = null, bd = 1e18;
    for (let r = 0; r < 40; r++) {
      for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) {
        if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r) continue;
        const list = gridN.get(i + ',' + j); if (!list) continue;
        for (const n of list) { const d = (n.x - x) ** 2 + (n.z - z) ** 2; if (d < bd) { bd = d; best = n; } }
      }
      if (best && Math.sqrt(bd) <= r * gridCS) break;
    }
    return best || nodes[0];
  };
  roads.otherEnd = (edge, nodeId) => (edge.a === nodeId ? edge.b : edge.a);
  roads.randomNode = (rng) => nodes[Math.floor((rng && rng.next ? rng.next() : Math.random()) * nodes.length)];
  roads.findPath = (fromId, toId) => { // A*: returns array of node ids (inclusive) or null
    if (fromId === toId) return [fromId];
    const g = new Map([[fromId, 0]]), came = new Map(), open = [fromId], f = new Map([[fromId, 0]]), closed = new Set();
    const T = nodes[toId];
    while (open.length) {
      let bi = 0; for (let i = 1; i < open.length; i++) if (f.get(open[i]) < f.get(open[bi])) bi = i;
      const u = open.splice(bi, 1)[0];
      if (u === toId) { const p = [u]; let c = u; while (came.has(c)) { c = came.get(c); p.push(c); } return p.reverse(); }
      closed.add(u);
      for (const eid of roads.adj.get(u)) {
        const e = roads.edges[eid], v = e.a === u ? e.b : e.a; if (closed.has(v)) continue;
        const ng = g.get(u) + e.len * (e.type === 'alley' ? 1.5 : 1);
        if (!g.has(v) || ng < g.get(v)) { g.set(v, ng); came.set(v, u); f.set(v, ng + Math.hypot(nodes[v].x - T.x, nodes[v].z - T.z)); if (!open.includes(v)) open.push(v); }
      }
    }
    return null;
  };

  // ------------------------------------------------------------------ buildings, keys, POIs
  const buildings = L.buildings, byKey = {}, byId = {};
  for (const b of buildings) { byId[b.id] = b; if (b.key) byKey[b.key] = b; }
  const KIND = { shop: 'shop', cafe: 'cafe', bar: 'bar', club: 'club', hotel: 'hotel', library: 'library', shelter: 'shelter', pawn: 'pawn', cardroom: 'cardroom', electronics: 'electronics', bakery: 'bakery', bookstore: 'bookstore', museum: 'museum', gallery: 'gallery', gym: 'gym', police: 'police', apartment: 'apartment', home: 'home', comedy: 'comedy', startup: 'startup', conference: 'conference' };
  const pois = [];
  const lmP = LM.landmarks;
  const addPoi = (name, x, z, kind, extra) => pois.push({ name, x, z, kind, ...extra });
  addPoi('Twin Peaks Tower', lmP.twin_peaks_tower.x, lmP.twin_peaks_tower.z, 'landmark');
  addPoi('Golden Gate Bridge', lmP.golden_gate_bridge.x, -1285, 'landmark');
  addPoi('Japantown Peace Pagoda', lmP.japan_tower.x, lmP.japan_tower.z, 'landmark');
  addPoi('Polo Field & Grandstand', lmP.polo_field.x, lmP.polo_field.z, 'landmark');
  addPoi('Dutch Windmill (North)', lmP.windmill_n.x, lmP.windmill_n.z, 'landmark');
  addPoi('Dutch Windmill (South)', lmP.windmill_s.x, lmP.windmill_s.z, 'landmark');
  if (lmP.windmill_garage) addPoi(cfg.landmarks.windmill_garage.name, lmP.windmill_garage.x, lmP.windmill_garage.z, 'landmark');
  if (lmP.glass_pyramid) addPoi(lmP.glass_pyramid.name, lmP.glass_pyramid.approachX, lmP.glass_pyramid.z, 'landmark');
  if (lmP.sf3am_place) addPoi(cfg.landmarks.sf3am_place.name, lmP.sf3am_place.doorX, lmP.sf3am_place.z, 'landmark');
  addPoi('Buffalo Paddock', lmP.buffalo_paddock.x, lmP.buffalo_paddock.z, 'landmark');
  addPoi('Parade Ground', lmP.presidio_parade.x, lmP.presidio_parade.z, 'landmark');
  addPoi('Marina Harbor', lmP.marina.x, lmP.marina.z, 'landmark');
  addPoi('Sea Lion Pier', lmP.sea_lion_pier.x, lmP.sea_lion_pier.z, 'landmark');
  addPoi('Painted Ladies', lmP.painted_ladies.x, lmP.painted_ladies.z, 'landmark');
  addPoi('Market Street Streetcar', 0, lmP.market_street.z, 'landmark');
  if (L.campus) addPoi(L.campus.name, L.campus.x, L.campus.z, 'landmark');
  if (lmP.park_gate) addPoi(lmP.park_gate.name, lmP.park_gate.x, lmP.park_gate.z, 'landmark');
  if (lmP.rose_garden) addPoi(lmP.rose_garden.name, lmP.rose_garden.x, lmP.rose_garden.z, 'landmark');
  if (lmP.crissy_field) addPoi(lmP.crissy_field.name, lmP.crissy_field.x, lmP.crissy_field.z, 'landmark');
  for (const p of L.parks) addPoi(p.name, p.x, p.z, 'park', { w: p.w, d: p.d });
  for (const b of buildings) {
    if (!b.enterable) continue;
    const kind = b.key === 'player_apartment' ? 'home' : b.key === 'dog_shelter' ? 'shelter' : (KIND[b.interior] || KIND[b.type] || 'shop');
    const search = b.shopKind === 'camping' ? 'camping camp tent outdoor' : (b.shopKind || '');
    addPoi(b.name || b.signText || 'Shop', b.door.x, b.door.z, kind, { building: b.id, key: b.key || null, search });
  }

  // ------------------------------------------------------------------ spawn
  const apt = byKey.player_apartment;
  const spawnP = (() => {
    const b = apt, f = b.f;
    for (const want of [SURF.sidewalk, -1]) for (let t = 0.8; t < 9; t += 0.4) {
      const x = b.door.x + f[0] * t, z = b.door.z + f[1] * t, s = R.get(x, z);
      _c.x = x; _c.z = z; colliders.resolve(_c, 0.6);
      if (Math.hypot(_c.x - x, _c.z - z) < 0.02 && !isWater(x, z) && s !== SURF.road && !inBuilding(x, z) && (want < 0 || s === want)) return { x, z, heading: b.rot };
    }
    return { x: b.door.x, z: b.door.z, heading: b.rot };
  })();

  // robotaxi stands: curbside bays on roads close to key places
  const standTargets = [
    ['Haight Flat', apt.door.x, apt.door.z], ['Redwood Hotel', byKey.redwood_hotel], ['Foundation Club', byKey.foundation_club], ['Golden Sun Library', byKey.golden_sun_library],
    ['Fillmore Circuits', byKey.electronics_wa], ['Japantown', lmP.japan_tower.x, lmP.japan_tower.z + 60], ['Painted Ladies', lmP.painted_ladies.x, lmP.painted_ladies.z],
    ['Marina', 0, -1090], ['Fisherman\'s Wharf', 800, -1100], ['Alamo Square', 480, 560], ['Market St', 0, lmP.market_street.z], ['Golden Gate Park', -690, 640],
    ['Presidio', -850, -520], ['Twin Peaks', -250, 930], ['Hayes Green', 330, 700], ['Civic Center', 1100, 800], ['Pacific Heights', 400, -700],
  ].map(a => (a[1] && a[1].door) ? [a[0], a[1].door.x, a[1].door.z] : a);
  const standDefs = [];
  for (const [name, tx, tz] of standTargets) {
    let best = null, bd = 1e18;
    for (const e of roads.edges) {
      if (e.type === 'alley' || e.len < 40) continue;
      const A = nodes[e.a]; const t = Math.min(clamp(((tx - A.x) * e.dx + (tz - A.z) * e.dz), 14, e.len - 14) + 8, e.len - 14); // 8 m aside so the sign post never blocks a doorway
      const px = A.x + e.dx * t, pz = A.z + e.dz * t, d = (px - tx) ** 2 + (pz - tz) ** 2;
      if (d < bd) { bd = d; best = { e, A, t, px, pz }; }
    }
    if (!best) continue;
    const { e, px, pz } = best, nx = -e.dz, nz = e.dx, side = ((tx - px) * nx + (tz - pz) * nz) >= 0 ? 1 : -1, off = e.width / 2 - 2.4;
    const x = px + nx * side * off, z = pz + nz * side * off;
    standDefs.push({ name, x, z, heading: Math.atan2(e.dx, e.dz), edge: e.id, side, kerb: { x: px + nx * side * (e.width / 2 + 1.2), z: pz + nz * side * (e.width / 2 + 1.2) } });
  }
  { // visual: labelled bay + sign post
    const mb = new MeshBuilder(false, 256); mb.tile = 0;
    const bayPos = [], bayUv = [], bayIdx = [];
    for (const s of standDefs) {
      const kx = s.kerb.x, kz = s.kerb.z, ky = terrain.heightAt(kx, kz) + S_LIFT;
      // bay texture reads from the kerb: its "up" points away from the kerb, its "right" runs along the road
      const ux = s.x - kx, uz = s.z - kz, ul = Math.hypot(ux, uz) || 1, Ux = ux / ul, Uz = uz / ul, Rx = -Uz, Rz = Ux, hx = 3.4, hy = 1.3;
      const base = bayPos.length / 3;
      for (const [a, b2, u, v] of [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]]) {
        const cx = s.x + Rx * hx * a + Ux * hy * b2, cz = s.z + Rz * hx * a + Uz * hy * b2;
        bayPos.push(cx, terrain.heightAt(cx, cz) + R_LIFT + 0.045, cz); bayUv.push(u, v);
      }
      bayIdx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      mb.c = 0x2a2833; mb.cyl(kx, ky, kz, 0.07, 0.07, 3.0, 5, 0, true);
      mb.c = 0x5ac8fa; mb.box(kx, ky + 2.5, kz, 0.9, 0.7, 0.08, s.heading + Math.PI / 2, true, false);
      mb.c = 0xffffff; mb.box(kx, ky + 2.62, kz, 0.5, 0.12, 0.1, s.heading + Math.PI / 2, true, false);
      colliders.addCircle(kx, kz, 0.2, { stand: true });
    }
    if (mb.n) { const m = new THREE.Mesh(mb.toGeometry(), M.decal); m.receiveShadow = true; root.add(m); }
    if (bayPos.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(bayPos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(bayUv, 2));
      g.setIndex(bayIdx); g.computeVertexNormals();
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: makeRobotaxiBayTexture(), roughness: 0.9, metalness: 0, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
      m.receiveShadow = true; root.add(m);
    }
  }

  // car spawn points: along ordinary edges, right-hand lane
  const cr = new RNG(cfg.seed ^ 0xc4a5), carSpawns = [];
  for (const e of roads.edges) {
    if (e.type === 'alley' || e.len < 60 || cr.next() > 0.45) continue;
    const A = nodes[e.a], t = cr.range(20, e.len - 20), s = cr.chance(0.5) ? 1 : -1;
    const dx = e.dx * s, dz = e.dz * s, off = Math.min(Math.max(e.width * 0.2, 1.8), 4.2); // matches traffic.js laneOff; right-hand traffic: right of travel = (-dz, dx)
    carSpawns.push({ x: A.x + e.dx * t - dz * off, z: A.z + e.dz * t + dx * off, heading: Math.atan2(dx, dz), edge: e.id, a: s > 0 ? e.a : e.b, b: s > 0 ? e.b : e.a });
  }

  // animal zones
  const ap = lmP, hg = L.hg && L.hg.blk;
  const smallPark = (n) => L.parks.find(p => p.name === n);
  const zone = (x, z, r) => ({ x, z, r });
  const animalZones = {
    pigeons: [zone(lmP.japan_tower.x, lmP.japan_tower.z, 40), zone(0, -1140, 50), zone(480, 610, 40), zone(hg ? hg.cx : 330, hg ? hg.cz : 800, 30), zone(apt.door.x, apt.door.z, 25), zone(-250, 1110, 40), zone(1100, 800, 40), zone(500, 360, 30), zone(-600, 1000, 30)],
    seagulls: [zone(-100, -1190, 90), zone(700, -1190, 80), zone(900, -1200, 60), zone(1150, -1190, 60), zone(-1400, -1150, 80), zone(0, -1140, 60), zone(-1300, 640, 60)],
    raccoons: [zone(-1100, -800, 160), zone(-1000, -450, 100), zone(-1200, 650, 130), zone(-250, 1060, 70), zone(-520, -90, 50), zone(500, -640, 40), zone(-60, 700, 40)],
    pelicans: [zone(-300, -1230, 60), zone(100, -1235, 60), zone(630, -1240, 50), zone(900, -1270, 40), zone(1150, -1240, 50)],
    geese: [zone(880, 1255, 32)],
    sealions: [zone(910, -1259, 14), zone(960, -1283, 10), zone(-420, -1262, 20), zone(330, -1262, 15)],
    coyotes: [zone(-1100, -800, 200), zone(-1000, 700, 160), zone(-250, 1070, 70), zone(-1350, 650, 90)],
    squirrels: [zone(-1100, 650, 120), zone(-1100, -700, 120), zone(500, 610, 40), zone(-60, 700, 40)],
    cats: [zone(apt.door.x, apt.door.z, 90), zone(-400, 1100, 120), zone(300, 300, 120)],
    buffalo: [{ x: lmP.buffalo_paddock.x, z: lmP.buffalo_paddock.z, r: 30, w: lmP.buffalo_paddock.w - 8, d: lmP.buffalo_paddock.d - 8 }],
    horses: [{ x: lmP.polo_field.x, z: lmP.polo_field.z + 20, r: 40 }],
    ducks: terrain.lakes.map(l => ({ x: l.x, z: l.z, r: Math.min(l.rx, l.rz) * 0.8 })),
  };
  const garage = byKey.garage_rental;
  const spawn = {
    player: spawnP, robotaxiStands: standDefs, carSpawns, animalZones,
    garage: garage ? { x: garage.door.x, z: garage.door.z, heading: garage.rot } : null,
    horse: { x: lmP.polo_field.x - 100, z: lmP.polo_field.z + 40, heading: Math.PI / 2 },
    poloStart: { x: lmP.polo_field.x - lmP.polo_field.w / 2 + 14, z: lmP.polo_field.z, heading: Math.PI / 2 },
  };

  // ------------------------------------------------------------------ sidewalk points
  const swp = L.sidewalkPoints.filter(p => { const s = surfaceAt(p.x, p.z); return s !== 'building' && s !== 'water' && s !== 'road'; });
  const randomSidewalkPoint = (rng) => { const r = rng && typeof rng.next === 'function' ? rng.next() : Math.random(); return swp[Math.floor(r * swp.length) % swp.length]; };

  // ------------------------------------------------------------------ world object
  const parks = L.parks.map(p => ({ name: p.name, x: p.x, z: p.z, w: p.w, d: p.d, kind: p.kind, dogShelter: !!p.dogShelter, plaza: !!p.plaza }));
  const landmarks = { ...lmP };
  const world = {
    bounds: { minX: B.minX, maxX: B.maxX, minZ: B.minZ, maxZ: L.southEdge?.limitZ ?? B.maxZ },
    heightAt, groundAt, surfaceAt, isWater, district, collide, sandPileAt: terrain.sandPileAt,
    lakes: terrain.lakes, lakeAt: terrain.lakeAt,
    roads, signals, crosswalks: L.crosswalks, sidewalkPoints: swp, randomSidewalkPoint,
    buildings, byKey, byId, landmarks, parks, spawn, pois,
    campus: L.campus ? { name: L.campus.name, x: L.campus.x, z: L.campus.z, bounds: L.campus.bounds } : null,
    derelict: L.derelict ? { name: L.derelict.name, cars: L.derelict.cars, buildings: L.derelict.buildings } : null,
    lights, sky, fog: sky.fog, trafficLights: signalBulbs, atlas, makeSignTexture,
    buildingAt(x, z) { const id = colliders.pointIn(x, z, true); return id >= 0 && colliders.tag[id] && colliders.tag[id].door ? colliders.tag[id] : null; },
    nearestGrindRail(x, z, maxR = 5) {
      let best = null, bd = maxR * maxR;
      for (let id = 0; id < colliders.t.length; id++) {
        const t = colliders.tag[id]; if (!t || !t.rail || t.x0 == null) continue;
        const dx = t.x1 - t.x0, dz = t.z1 - t.z0, l2 = dx * dx + dz * dz || 1;
        const q = clamp(((x - t.x0) * dx + (z - t.z0) * dz) / l2, 0, 1);
        const px = t.x0 + dx * q, pz = t.z0 + dz * q, d2 = (px - x) ** 2 + (pz - z) ** 2;
        if (d2 < bd) { bd = d2; best = { ...t, q, x: px, z: pz, heading: Math.atan2(dx, dz), length: Math.sqrt(l2) }; }
      }
      return best;
    },
    nearestEnterable(x, z, maxR = 60) { let best = null, bd = maxR * maxR; for (const b of buildings) { if (!b.enterable) continue; const d = (b.door.x - x) ** 2 + (b.door.z - z) ** 2; if (d < bd) { bd = d; best = b; } } return best; },
    setSkyEnabled(on) { sky.enabled = !!on; if (on) { sky.wasInside = true; } },
    setLightsEnabled(on) { sky.sun.visible = !!on; sky.hemi.visible = !!on; },
    get skyEnabled() { return sky.enabled; },
    isNightLit: () => U.uNight.value,
    addDynamic(obj) { root.add(obj); return obj; },
    meshes: { cells: cellGroups, landmarks: LM.group, sea },
    stats: { buildMs: 0, buildings: buildings.length, enterable: buildings.filter(b => b.enterable).length, facadeTris },
    update: null,
  };

  // ------------------------------------------------------------------ per-frame update
  const _v = new THREE.Vector3(), _f = new THREE.Vector3();
  let sigT = 0, frame = 0, nightGlowOn = true;
  world.update = (dt) => {
    frame++;
    const cam = G.camera, inside = G.mode === 'inside' || !sky.enabled;
    let focus;
    if (G.started && G.player && G.player.pos) focus = G.player.pos;
    else { cam.getWorldDirection(_f); _v.copy(cam.position).addScaledVector(_f, 90); _v.y = terrain.heightAt(_v.x, _v.z); focus = _v; }
    sky.update(dt, focus);
    if (inside) return;
    const t = U.uTime.value, night = U.uNight.value, wet = U.uWet.value;
    sigT -= dt; if (sigT <= 0) { sigT = 0.2; updateSignals(); }
    // visibility by distance (every few frames)
    if (frame % 6 === 1) {
      const cx = cam.position.x, cz = cam.position.z, lim = VIS_DIST * (1 - 0.35 * wet) + 140;
      for (const g of cellGroups) { const d = Math.hypot(g.userData.cx - cx, g.userData.cz - cz); g.visible = d < lim; }
    }
    M.road.roughness = lerp(0.95, 0.4, wet); M.road.color.setScalar(lerp(1, 0.62, wet));
    M.walk.roughness = lerp(0.92, 0.55, wet); M.walk.color.setScalar(lerp(1, 0.75, wet));
    M.terrain.color.setScalar(lerp(1, 0.82, wet)); M.paint.roughness = lerp(0.65, 0.3, wet);
    M.lamps.color.copy(cLampOff).lerp(cLampOn, clamp(night * 1.6 - 0.2, 0, 1));
    M.glow.opacity = clamp(night * 0.55 * (1 + wet * 0.6), 0, 0.8);
    const gl = night > 0.03; if (gl !== nightGlowOn) { nightGlowOn = gl; for (const m of glowMeshes) m.visible = gl; }
    M.signs.emissiveIntensity = 0.06 + night * 0.9;
    M.water.color.copy(cWaterBase).lerp(sky.horizon, 0.16); M.water.emissive.copy(sky.horizon).multiplyScalar(0.05 + night * 0.02); M.water.roughness = lerp(0.14, 0.3, wet);
    waterN.offset.set(t * 0.0021, t * 0.0013);
    for (const w of LM.anim.windmills) w.g.rotation.x += w.speed * dt;
    for (const f of LM.anim.flags) f.rotation.y = Math.sin(t * 1.7) * 0.25;
    for (const b of LM.anim.beacons) b.visible = night > 0.15 && Math.sin(t * 2.6) > -0.25;
    sea.position.x = cam.position.x * 0; // keep centered
  };

  world.stats.buildMs = Math.round(performance.now() - t0);
  console.info(`[world] built in ${world.stats.buildMs} ms: ${buildings.length} buildings (${world.stats.enterable} enterable), ${L.trees.length} trees, ${nodes.length} road nodes, ${sigNodes.length} signals`);
  return world;
}
