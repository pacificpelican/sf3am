// Building records: palettes, names, lot packing along blocks, enterable shops, special/mandatory buildings.
import { RNG } from '../core.js';
import { hash2 } from './util.js';

export const PAL = {
  victorian: [0x5b6fb5, 0x4a5ea8, 0x6f84c8, 0x8a9bd6, 0xa597d6, 0x9a8ac9, 0xb7a7e0, 0xf0e2b8, 0xe8d3a0, 0xf4ebd0, 0x9aa3b8, 0x8794ad, 0x7a5aa8, 0x6a4a9a, 0xe39a55, 0xd98a40, 0xa9bd9c, 0x4f9aa6, 0xf2b48a, 0xf4d77a, 0x6d8fc4, 0x8e7cc3],
  victorianW: [3, 3, 3, 2, 3, 2, 2, 3, 2, 2, 2, 2, 1.5, 1.5, 1.5, 1, 1.5, 1, 1.2, 1, 2, 2],
  trim: [0xf6f1e6, 0xf6f1e6, 0xf6f1e6, 0xeadfc0, 0xf0e6d2, 0x3d2f66, 0x2a3566, 0xf4c27a],
  roof: [0x3a3a48, 0x4a3a34, 0x4a4560, 0x5a3e3a, 0x2f3340, 0xb8612f],
  apartment: [0xe8d8b8, 0xd9b99a, 0xcfc8d8, 0xb9c4cf, 0xe3c7a0, 0xc9b8a8, 0xa8b4a2, 0xdcc2d8, 0xf0c48a, 0x9fb0c8],
  industrial: [0x9a8f86, 0xb0a79b, 0x7c8590, 0xa58b73, 0x8a5a48, 0x6f7a84],
  house: [0xe8e0d0, 0xb8cbd8, 0xd8c8e8, 0xf0d9a8, 0xa6c0a0, 0xe8b8a0, 0xcdb6d9],
  tower: [0xb8c7d6, 0xc9bfd8, 0xd6c3a8, 0x9fb0c0, 0xd8d0c8],
  awning: [0xe27a2c, 0x5a3d9a, 0x2e7d8a, 0xf0b13a, 0x8a4fb8, 0x3c8f5e, 0xd96a8a],
};
export function pickW(rng, arr, w) {
  let t = 0; for (const x of w) t += x;
  let r = rng.next() * t;
  for (let i = 0; i < arr.length; i++) { r -= w[i]; if (r <= 0) return arr[i]; }
  return arr[arr.length - 1];
}

const NAME_A = ['Fog City', 'Golden', 'Salt & Pine', 'Lupine', 'Copper Kettle', 'Foxglove', 'Little Fern', 'Ember', 'Lantern', 'Thistle', 'Magpie', 'Cypress', 'Orange Cat', 'Purple Door', 'Tidepool', 'Harbor', 'Bluebird', 'Sutro', 'Bay Leaf', 'Sunset', 'Moss', 'Velvet', 'Foghorn', 'Painted', 'Midnight', 'Marigold', 'Quill', 'Saffron', 'Juniper', 'Tamalpais'];
const NAME_N = {
  grocery: ['Market', 'Grocery', 'Provisions'], bookstore: ['Books', 'Booksellers', 'Bookshop'], toy: ['Toys', 'Toy Box', 'Playhouse'],
  camping: ['Outfitters', 'Camp Supply', 'Trail Co.'], curio: ['Curios', 'Oddities', 'Antiques'], cafe: ['Coffee', 'Cafe', 'Roasters'],
  boutique: ['Boutique', 'Threads', 'Atelier'], record: ['Records', 'Vinyl', 'Wax'], hardware: ['Hardware', 'Tools & Supply', 'Ironworks'],
  bakery: ['Bakery', 'Bread Co.', 'Patisserie'], bar: ['Tavern', 'Taproom', 'Saloon'], pawn: ['Pawn & Loan', 'Pawn'],
  gym: ['Fitness', 'Athletic Club', 'Gym'], hotel: ['Inn', 'Hotel', 'Lodge'], apartment: ['Apartments', 'Flats', 'Residences'],
  museum: ['Museum', 'Gallery'], cardroom: ['Card Room', 'Poker Club'], police: ['Police Station'], club: ['Club'],
};
const NAME_J = ['Sakura', 'Kiku', 'Tanuki', 'Hinode', 'Momiji', 'Yuzu', 'Daruma', 'Origami', 'Shiro', 'Koi', 'Hana', 'Tomo'];
const JNOUN = { grocery: 'Mart', bookstore: 'Books', toy: 'Toys', camping: 'Outdoor', curio: 'Curios', cafe: 'Tea House', boutique: 'Kimono', record: 'Records', hardware: 'Hardware', bakery: 'Bakery', bar: 'Izakaya', pawn: 'Pawn', gym: 'Dojo', hotel: 'Inn', apartment: 'Apartments' };

export function shopName(rng, kind, japan) {
  if (japan && kind !== 'pawn' && kind !== 'police') return `${rng.pick(NAME_J)} ${JNOUN[kind] || 'Shop'}`;
  const n = NAME_N[kind] || ['Shop'];
  return `${rng.pick(NAME_A)} ${rng.pick(n)}`;
}

export const SHOP_KIND_OF = { grocery: 'shop', bookstore: 'bookstore', toy: 'shop', camping: 'shop', curio: 'shop', cafe: 'cafe', boutique: 'shop', record: 'shop', hardware: 'shop', bakery: 'bakery' };

const FLOOR_H = { victorian: 3.3, painted_lady: 3.4, house: 2.9, plain: 2.9, apartment: 3.2, industrial: 4.6, japanese: 3.1, tower: 3.6, shop: 3.4, brick_admin: 3.8, officer_house: 3.2, library: 4.2, hotel: 3.4, bar: 3.4, cafe: 3.4, club: 4.6, pawn: 3.4, electronics: 3.4, market: 3.6, shelter: 3.0, garage: 4.0, warehouse: 4.6, campus_library: 4.2, glass: 3.8, campus_hall: 3.6 };
const RAISE = { victorian: 1.25, painted_lady: 1.4, house: 0.6, plain: 0.5, apartment: 0.3, industrial: 0.2, japanese: 0.5, tower: 0.3, shop: 0.2, brick_admin: 0.9, officer_house: 1.0, library: 1.2, hotel: 0.3, bar: 0.2, cafe: 0.2, club: 0.2, pawn: 0.2, electronics: 0.2, market: 0.2, shelter: 0.4, garage: 0.1, warehouse: 0.2, campus_library: 1.2, glass: 0.3, campus_hall: 0.9 };
export { FLOOR_H, RAISE };

// finish a building record (derived fields). cfg-free; terrain passed for ground height.
export function finishBuilding(b, terrain) {
  const f = [Math.sin(b.rot), Math.cos(b.rot)], l = [Math.cos(b.rot), -Math.sin(b.rot)];
  b.f = f; b.l = l;
  const fh = FLOOR_H[b.style] || 3.2;
  b.floorH = fh;
  b.raise = RAISE[b.style] ?? 0.3;
  const fx = b.x + f[0] * b.d / 2, fz = b.z + f[1] * b.d / 2;
  const gFront = terrain.heightAt(fx, fz);
  let minH = gFront, maxH = gFront;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const px = b.x + l[0] * sx * b.w / 2 + f[0] * sz * b.d / 2, pz = b.z + l[1] * sx * b.w / 2 + f[1] * sz * b.d / 2;
    const h = terrain.heightAt(px, pz); if (h < minH) minH = h; if (h > maxH) maxH = h;
  }
  b.groundY = gFront; b.minY = minH; b.maxY = maxH;
  b.y = gFront + b.raise;
  b.h = b.raise + b.floors * fh + (b.style === 'tower' ? 3 : 0);
  const stoop = b.style === 'victorian' || b.style === 'painted_lady' ? 1.6 : (b.style === 'officer_house' || b.style === 'brick_admin' || b.style === 'library' || b.style === 'campus_library' || b.style === 'campus_hall' ? 2.2 : 0.6);
  b.stoopDepth = stoop;
  const lat = b.doorLat || 0, off = b.d / 2 + stoop + 0.9;
  const dx = b.x + l[0] * lat + f[0] * off, dz = b.z + l[1] * lat + f[1] * off;
  b.door = { x: dx, z: dz, rot: b.rot + Math.PI, y: terrain.heightAt(dx, dz) };
  return b;
}

export function genLots(ctx) {
  const { cfg, roads, terrain, colliders, districtAt, rngSeed } = ctx;
  const B = cfg.bounds, SW = cfg.sidewalk;
  const buildings = [], blocks = [], parks = [];
  const specs = cfg.styleSpecs;
  const west = cfg.westDensity;
  let bid = 0;
  const japanSet = new Set(['Japantown']);

  const newB = (o) => {
    const b = { id: 'b' + (bid++), name: o.name || '', type: o.type || 'residential', style: o.style, upper: o.upper || o.style, x: o.x, z: o.z, y: 0, w: o.w, d: o.d, h: 0, rot: o.rot,
      district: o.district, enterable: false, interior: null, door: null, signText: '', floors: o.floors, seed: o.seed ?? Math.random(), colors: o.colors, setback: o.setback ?? 2, doorLat: o.doorLat || 0, roofKind: o.roofKind };
    finishBuilding(b, terrain);
    buildings.push(b);
    return b;
  };

  const makeColors = (style, rng, district) => {
    switch (style) {
      case 'victorian': case 'painted_lady': {
        const body = pickW(rng, PAL.victorian, PAL.victorianW);
        let trim = rng.pick(PAL.trim);
        if (trim === body) trim = 0xf6f1e6;
        return { body, trim, roof: rng.pick(PAL.roof), accent: pickW(rng, PAL.victorian, PAL.victorianW), awning: rng.pick(PAL.awning) };
      }
      case 'house': case 'plain': return { body: rng.pick(PAL.house), trim: rng.chance(0.6) ? 0xf6f1e6 : 0x4a3a66, roof: rng.pick(PAL.roof), accent: rng.pick(PAL.awning), awning: rng.pick(PAL.awning) };
      case 'apartment': case 'hotel': return { body: rng.pick(PAL.apartment), trim: 0xf2ede2, roof: 0x55525e, accent: rng.pick(PAL.awning), awning: rng.pick(PAL.awning) };
      case 'industrial': case 'warehouse': case 'garage': return { body: rng.pick(PAL.industrial), trim: 0xd8d0c4, roof: 0x4a4a52, accent: rng.pick(PAL.awning), awning: rng.pick(PAL.awning) };
      case 'tower': return { body: rng.pick(PAL.tower), trim: 0xe8e4de, roof: 0x4f4f5a, accent: rng.pick(PAL.awning), awning: rng.pick(PAL.awning) };
      case 'japanese': return { body: rng.chance(0.5) ? 0xf1ebe0 : 0xe6dcc8, trim: 0x3a2a24, roof: rng.chance(0.5) ? 0x37484f : 0x2f3a44, accent: 0xe27a2c, awning: rng.pick([0x2e7d8a, 0x5a3d9a, 0xe27a2c]) };
      default: return { body: rng.pick(PAL.victorian), trim: 0xf6f1e6, roof: rng.pick(PAL.roof), accent: rng.pick(PAL.awning), awning: rng.pick(PAL.awning) };
    }
  };

  const mix = d => cfg.styleMix[d] || cfg.styleMix.default;

  function regBuilding(b) {
    colliders.addOBB(b.x, b.z, b.w / 2 + 0.1, b.d / 2 + 0.1, b.rot, b);
  }

  // ---- block lot generation
  // rows: subset of 'N','S','W','E'; rect = interior rect inside sidewalks
  function fillBlock(blk, rows) {
    const { x0, z0, x1, z1 } = blk;
    const rng = new RNG((hash2(blk.i, blk.j, rngSeed) * 4294967295) >>> 0);
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const district = districtAt(cx, cz);
    blk.district = district;
    const m = mix(district);
    const dom = rng.weighted(m);
    const pick = () => (rng.chance(0.72) ? dom : rng.weighted(m));
    const W = x1 - x0, D = z1 - z0;
    const alley = blk.alley;
    const half = D / 2 - (alley ? 4.5 : 2.5);
    const occ = cx < west.x ? west.occupancy : 0.97;
    const placed = [];

    const placeRow = (side, from, to, maxDepthCap) => {
      const horiz = side === 'N' || side === 'S';
      let pos = from + (rng.next() < 0.3 ? rng.range(0, 3) : 0), depthUsed = 0;
      let guard = 0;
      while (pos < to - 5 && guard++ < 40) {
        let style = blk.painted && side === 'N' ? 'painted_lady' : pick();
        if (blk.forceStyle) style = blk.forceStyle;
        const sp = specs[style === 'painted_lady' ? 'victorian' : style];
        let w = blk.painted && side === 'N' ? (to - from) / 7 - 0.3 : rng.range(sp.w[0], sp.w[1]);
        if (pos + w > to) { const rem = to - pos; if (rem >= sp.w[0] * 0.85) w = rem; else break; }
        let d = rng.range(sp.d[0], sp.d[1]);
        const cap = Math.min(maxDepthCap, horiz ? half - sp.setback : 24);
        d = Math.min(d, cap);
        if (d < 9) { pos += w + 1; continue; }
        const t = pos + w / 2;
        const skip = !blk.painted && rng.next() > occ;
        if (!skip) {
          const floors = style === 'painted_lady' ? 3 : rng.int(sp.floors[0], sp.floors[1]);
          const setback = style === 'painted_lady' ? 4 : sp.setback;
          let x, z, rot;
          if (side === 'N') { x = t; z = z0 + setback + d / 2; rot = Math.PI; }
          else if (side === 'S') { x = t; z = z1 - setback - d / 2; rot = 0; }
          else if (side === 'W') { x = x0 + setback + d / 2; z = t; rot = -Math.PI / 2; }
          else { x = x1 - setback - d / 2; z = t; rot = Math.PI / 2; }
          if (terrain.heightAt(x, z) < 1.8) { pos += w; continue; }
          const colors = makeColors(style, rng, district);
          const b = newB({ style, x, z, w: w - sp.gap, d, rot, floors, district, seed: rng.next(), colors, setback, doorLat: 0 });
          b.row = side;
          if (style === 'victorian' || style === 'painted_lady') { b.doorLat = (rng.chance(0.5) ? -1 : 1) * (b.w / 2 - 1.9); b.bayLat = -Math.sign(b.doorLat); }
          else if (style === 'house' || style === 'plain') b.doorLat = rng.range(-1, 1) * (b.w / 4);
          // re-finish after doorLat
          finishBuilding(b, terrain);
          placed.push(b);
          depthUsed = Math.max(depthUsed, d + setback);
        }
        pos += w + 0.01;
      }
      return depthUsed;
    };

    let dN = 0, dS = 0;
    if (rows.includes('N')) dN = placeRow('N', x0, x1, 28);
    if (rows.includes('S')) dS = placeRow('S', x0, x1, 28);
    if (!alley && rows.includes('W') && !blk.painted) {
      const zf = z0 + dN + 1.5, zt = z1 - dS - 1.5;
      if (zt - zf > 12) placeRow('W', zf, zt, 20);
    }
    if (!alley && rows.includes('E') && !blk.painted) {
      const zf = z0 + dN + 1.5, zt = z1 - dS - 1.5;
      if (zt - zf > 12) placeRow('E', zf, zt, 20);
    }
    for (const b of placed) b.blk = blk;
    blk.buildings = placed;
    return placed;
  }

  // ---- enterable conversion
  const ctx2 = { rngSeed };
  function kindWeights(district) { return cfg.enterables.kinds[district] || cfg.enterables.kinds.default; }

  function makeEnterable(b, kind, rng, o = {}) {
    const japan = japanSet.has(b.district);
    const oldUpper = (b.style === 'victorian' || b.style === 'painted_lady' || b.style === 'japanese') ? b.style : (b.style === 'apartment' || b.style === 'tower' || b.style === 'house' || b.style === 'plain' ? 'apartment' : 'victorian');
    const mapStyle = { shop: 'shop', cafe: 'cafe', bar: 'bar', pawn: 'pawn', bakery: 'shop', bookstore: 'shop', gym: 'shop', hotel: 'hotel', apartment: 'apartment', museum: 'library', cardroom: 'bar', police: 'plain', club: 'club' };
    let shopKind = o.shopKind || null;
    let interior = kind;
    if (kind === 'shop') { shopKind = shopKind || rng.pick(cfg.enterables.shopKinds); interior = SHOP_KIND_OF[shopKind] === 'shop' ? 'shop' : SHOP_KIND_OF[shopKind]; if (shopKind === 'cafe') interior = 'cafe'; }
    if (kind === 'bakery') { shopKind = 'bakery'; interior = 'bakery'; }
    if (kind === 'bookstore') { shopKind = 'bookstore'; interior = 'bookstore'; }
    const style = mapStyle[kind] || 'shop';
    const old = b.setback;
    const ns = style === 'hotel' || style === 'apartment' ? Math.min(old, 1.5) : 0.6;
    const shift = old - ns;
    b.x += b.f[0] * shift * 0; // keep footprint, extend depth toward the street instead
    b.d += shift; b.x += b.f[0] * shift / 2; b.z += b.f[1] * shift / 2; b.setback = ns;
    b.style = style; b.upper = (style === 'hotel' || style === 'apartment') ? 'apartment' : oldUpper;
    if (japan && style === 'shop') b.upper = 'japanese';
    if (b.floors < 2 && style !== 'plain') b.floors = 2;
    if (style === 'hotel' && b.floors < 4) b.floors = 4;
    b.type = kind === 'apartment' ? 'apartment' : kind;
    b.interior = interior; b.shopKind = shopKind; b.enterable = true;
    b.name = o.name || shopName(rng, shopKind || kind, japan);
    b.signText = (o.sign || b.name).toUpperCase().slice(0, 26);
    b.doorLat = style === 'shop' || style === 'cafe' || style === 'bar' || style === 'pawn' ? rng.pick([-1, 1]) * Math.min(b.w / 2 - 1.6, rng.range(1.2, 3)) : 0;
    b.colors = { ...b.colors, awning: rng.pick(PAL.awning) };
    if (japan && style === 'shop') b.colors.body = 0xf1ebe0, b.colors.trim = 0x3a2a24, b.colors.roof = 0x37484f;
    finishBuilding(b, terrain);
    return b;
  }

  return { buildings, blocks, parks, newB, makeColors, fillBlock, makeEnterable, kindWeights, regBuilding, mix, ctx2 };
}
