// Map app: offscreen city map (terrain tint, parks, roads, buildings) with pan/zoom, player marker, POI list and waypoints.
import { G, el, esc, clamp, money, hashStr } from '../core.js';
import { setWaypoint, clearWaypoint } from './waypoint.js';

let off = null, offScale = 0.64, labels = null;
const ICON = {
  landmark: '⭐', park: '🌳', cafe: '☕', bakery: '🥐', bar: '🍸', shop: '🛍', bookstore: '📚', pawn: '💎', electronics: '🔌', hotel: '🛏',
  library: '📖', club: '🎧', startup: '🚀', comedy: '🎤', cardroom: '🃏', gym: '🏋', museum: '🏛', gallery: '🖼', police: '🚓', apartment: '🏢', home: '🏠', shelter: '🐕', race: '🏁',   garage: '🚗', conference: '🎪',
};
const CATS = [
  ['all', 'All', null], ['landmark', '⭐ Sights', ['landmark', 'conference']], ['race', '🏁 Races', ['race']], ['park', '🌳 Parks', ['park']],
  ['eat', '☕ Eats', ['cafe', 'bakery', 'gallery']], ['shop', '🛍 Shops', ['shop', 'bookstore', 'pawn', 'electronics', 'museum', 'gallery', 'startup']],
  ['fun', '🍸 Nightlife', ['bar', 'club', 'comedy', 'cardroom']], ['stay', '🛏 Stay', ['hotel', 'apartment', 'home', 'police', 'gym', 'library', 'shelter']],
];
export const poiIcon = k => ICON[k] || '📍';

/** All points of interest for pickers: world POIs + races + home. */
export function allPois() {
  const W = G.world, out = [];
  for (const p of W.pois || []) out.push({ name: p.key === 'player_apartment' ? 'Your apartment' : p.name, x: p.x, z: p.z, kind: p.kind, search: p.search });
  try {
    for (const r of G.mods.races?.list?.() || []) if (r.unlocked) out.push({ name: `${r.name} (${r.npcName})`, x: r.x, z: r.z, kind: 'race' });
  } catch { /* races optional */ }
  return out;
}

function buildMap() {
  const W = G.world, b = W.bounds, mw = b.maxX - b.minX, mh = b.maxZ - b.minZ;
  const S = offScale, cw = Math.round(mw * S), ch = Math.round(mh * S);
  const c = document.createElement('canvas'); c.width = cw; c.height = ch;
  const x = c.getContext('2d');
  const X = wx => (wx - b.minX) * S, Z = wz => (wz - b.minZ) * S;
  x.fillStyle = '#1c2750'; x.fillRect(0, 0, cw, ch);
  // terrain tint with simple hillshade
  const cell = 14, nx = Math.ceil(mw / cell), nz = Math.ceil(mh / cell), px = cell * S + 0.6;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const wx = b.minX + (i + 0.5) * cell, wz = b.minZ + (j + 0.5) * cell;
    if (W.isWater(wx, wz)) { const k = (Math.sin(i * 0.9) + Math.cos(j * 0.7)) * 2; x.fillStyle = `rgb(${28 + k},${40 + k},${84 + k})`; x.fillRect(X(wx) - px / 2, Z(wz) - px / 2, px, px); continue; }
    const h = W.heightAt(wx, wz), sh = (W.heightAt(wx - 14, wz - 14) - W.heightAt(wx + 14, wz + 14)) * 0.9;
    const t = clamp(h / 90, 0, 1), l = clamp(sh, -14, 14);
    const r = 70 + t * 80 + l, g = 56 + t * 52 + l, bl = 104 - t * 20 + l;
    x.fillStyle = `rgb(${r | 0},${g | 0},${bl | 0})`; x.fillRect(X(wx) - px / 2, Z(wz) - px / 2, px, px);
  }
  // parks
  for (const p of W.parks || []) {
    x.fillStyle = p.kind === 'big' ? 'rgba(86,160,88,.78)' : 'rgba(120,196,92,.8)';
    x.fillRect(X(p.x - p.w / 2), Z(p.z - p.d / 2), p.w * S, p.d * S);
  }
  // buildings
  const footprint = bd => x.fillRect(X(bd.x) - Math.max(0.7, bd.w * S * 0.5), Z(bd.z) - Math.max(0.7, bd.d * S * 0.5), Math.max(1.4, bd.w * S), Math.max(1.4, bd.d * S));
  x.fillStyle = 'rgba(32,18,56,.55)';
  for (const bd of W.buildings || []) if (!bd.raised) footprint(bd);
  // roads
  const R = W.roads; x.lineCap = 'round';
  for (const pass of [0, 1]) {
    for (const e of R.edges) {
      const major = e.type === 'avenue' || e.type === 'blvd' || e.type === 'market';
      if ((pass === 1) !== major || e.type === 'alley') continue;
      const A = R.nodes[e.a], B = R.nodes[e.b];
      x.strokeStyle = major ? '#ffcf8f' : '#d6c4ee'; x.lineWidth = Math.max(1.1, e.width * S * (major ? 1.0 : 0.9));
      x.beginPath(); x.moveTo(X(A.x), Z(A.z)); x.lineTo(X(B.x), Z(B.z)); x.stroke();
    }
  }
  // halls that span a street sit on top of it, translucent so the road still reads
  x.fillStyle = 'rgba(14,10,24,.72)';
  for (const bd of W.buildings || []) if (bd.raised) footprint(bd);
  // streetcar track
  const tr = W.landmarks.streetcar_track;
  if (tr && tr.length) { x.strokeStyle = '#ff8a2b'; x.lineWidth = 1.5; x.setLineDash([5, 4]); x.beginPath(); tr.forEach((p, i) => (i ? x.lineTo(X(p.x), Z(p.z)) : x.moveTo(X(p.x), Z(p.z)))); x.stroke(); x.setLineDash([]); }
  // district label anchors
  const acc = new Map();
  for (let zz = b.minZ + 50; zz < b.maxZ; zz += 100) for (let xx = b.minX + 50; xx < b.maxX; xx += 100) {
    const n = W.district(xx, zz); if (!n) continue;
    const a = acc.get(n) || { x: 0, z: 0, n: 0 }; a.x += xx; a.z += zz; a.n++; acc.set(n, a);
  }
  labels = [...acc.entries()].filter(([, a]) => a.n >= 3).map(([name, a]) => ({ name, x: a.x / a.n, z: a.z / a.n }));
  off = c;
}

export function renderMap(root, api) {
  const W = G.world;
  if (!off) { try { buildMap(); } catch (e) { console.error('[map]', e); root.append(el('p', {}, 'The map could not be drawn.')); return; } }
  const b = W.bounds, mw = b.maxX - b.minX, mh = b.maxZ - b.minZ;
  const cvH = 290, cv = el('canvas', { class: 'map-cv', style: `width:100%;height:${cvH}px;touch-action:none;border-radius:14px;background:#1c2750;display:block` });
  root.append(el('div', { class: 'row sp' }, el('h3', { style: 'margin:4px 0;color:var(--amber)' }, '🗺 Map'),
    el('div', { class: 'row', style: 'gap:4px' },
      ...[['−', 0.7], ['+', 1.45]].map(([t, f]) => el('button', { class: 'btn small', onclick: () => { view.k = clamp(view.k * f, kMin, 1.3); draw(); } }, t)),
      el('button', { class: 'btn small', onclick: () => { follow = true; view.k = 0.22; draw(); } }, '◎'))));
  root.append(cv);
  const info = el('div', { class: 'card', style: 'margin-top:8px' }, el('span', { class: 'fine' }, 'Tap the map or pick a place below.'));
  root.append(info);
  const P = G.player.pos;
  let kMin = 0.1, follow = true;
  const view = { cx: P.x, cz: P.z, k: 0.22 }, sel = { v: null };
  const ctx = cv.getContext('2d');
  let cw = 0, chh = 0, dpr = 1;
  const fit = () => {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(200, cv.clientWidth || 330);
    cw = w; chh = cvH; cv.width = Math.round(w * dpr); cv.height = Math.round(chh * dpr);
    kMin = Math.max(w / mw, chh / mh);
    view.k = Math.max(view.k, kMin);
  };
  const toScreen = (wx, wz) => [cw / 2 + (wx - view.cx) * view.k, chh / 2 + (wz - view.cz) * view.k];
  const toWorld = (sx, sy) => [view.cx + (sx - cw / 2) / view.k, view.cz + (sy - chh / 2) / view.k];
  function draw() {
    if (!cv.isConnected) return;
    if (!cw) fit();
    if (follow) { view.cx = G.player.pos.x; view.cz = G.player.pos.z; }
    view.cx = clamp(view.cx, b.minX + cw / 2 / view.k, b.maxX - cw / 2 / view.k);
    view.cz = clamp(view.cz, b.minZ + chh / 2 / view.k, b.maxZ - chh / 2 / view.k);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#1c2750'; ctx.fillRect(0, 0, cw, chh);
    const sx = (view.cx - b.minX - cw / 2 / view.k) * offScale, sy = (view.cz - b.minZ - chh / 2 / view.k) * offScale;
    const sw = cw / view.k * offScale, sh = chh / view.k * offScale;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(off, sx, sy, sw, sh, 0, 0, cw, chh);
    // district labels
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (view.k < 0.8) for (const l of labels) {
      const [x, y] = toScreen(l.x, l.z); if (x < -60 || x > cw + 60 || y < -10 || y > chh + 10) continue;
      ctx.font = `700 ${clamp(9 + view.k * 14, 9, 13)}px system-ui,sans-serif`; ctx.fillStyle = 'rgba(255,244,230,.85)'; ctx.strokeStyle = 'rgba(20,8,40,.75)'; ctx.lineWidth = 3;
      ctx.strokeText(l.name.toUpperCase(), x, y); ctx.fillText(l.name.toUpperCase(), x, y);
    }
    // landmark / race markers
    ctx.font = '13px system-ui,sans-serif';
    for (const p of pois) {
      if (p.kind !== 'landmark' && p.kind !== 'race' && p.kind !== 'conference' && !(view.k > 0.45 && p.kind !== 'park')) continue;
      const [x, y] = toScreen(p.x, p.z); if (x < -10 || x > cw + 10 || y < -10 || y > chh + 10) continue;
      ctx.fillText(poiIcon(p.kind), x, y);
      if (view.k > 0.5) { ctx.font = '600 10px system-ui,sans-serif'; ctx.fillStyle = '#fff'; ctx.strokeStyle = 'rgba(20,8,40,.8)'; ctx.lineWidth = 3; ctx.strokeText(p.name, x, y + 12); ctx.fillText(p.name, x, y + 12); ctx.font = '13px system-ui,sans-serif'; }
    }
    // waypoint + selection
    const wp = G.waypoint;
    if (wp) { const [x, y] = toScreen(wp.x, wp.z); ctx.fillStyle = '#7fdcff'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 7, 0, 7); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#1b1033'; ctx.fillText('📍', x, y - 12); }
    if (sel.v) { const [x, y] = toScreen(sel.v.x, sel.v.z); ctx.strokeStyle = '#ffe27a'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(x, y, 9, 0, 7); ctx.stroke(); }
    // player
    const [px, py] = toScreen(G.player.pos.x, G.player.pos.z), h = G.player.heading;
    ctx.save(); ctx.translate(px, py); ctx.rotate(Math.PI - h); // heading 0 = +z = down the map
    ctx.fillStyle = '#ff8a2b'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(7, 8); ctx.lineTo(0, 4); ctx.lineTo(-7, 8); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
    ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.font = '9px system-ui'; ctx.textAlign = 'right'; ctx.fillText('N ↑', cw - 8, 10); ctx.textAlign = 'center';
  }
  const pois = allPois();
  const nearestName = (wx, wz) => {
    let best = null, bd = 60 * 60;
    for (const p of pois) { const d = (p.x - wx) ** 2 + (p.z - wz) ** 2; if (d < bd) { bd = d; best = p; } }
    return best;
  };
  function select(p) {
    sel.v = p; draw();
    const d = Math.hypot(p.x - G.player.pos.x, p.z - G.player.pos.z);
    const dist = d >= 1000 ? (d / 1000).toFixed(1) + ' km' : Math.round(d) + ' m';
    info.innerHTML = '';
    info.append(
      el('div', { class: 'row sp' }, el('b', {}, `${poiIcon(p.kind)} ${p.name}`), el('span', { class: 'tag' }, dist)),
      el('div', { class: 'fine' }, `${W.district(p.x, p.z) || 'San Francisco'}${p.kind === 'race' ? ' · meet the race host' : ''}`),
      el('div', { class: 'row', style: 'gap:6px;margin-top:6px;flex-wrap:wrap' },
        el('button', { class: 'btn small primary', onclick: () => { setWaypoint(p.x, p.z, p.name); select(p); } }, '📍 Set waypoint'),
        el('button', { class: 'btn small', onclick: () => { G.mods.apps?.taxiTo?.({ x: p.x, z: p.z, name: p.name }); } }, '🚕 Robotaxi here'),
        G.waypoint ? el('button', { class: 'btn small', onclick: () => { clearWaypoint(); select(p); } }, 'Clear') : null),
      el('div', { class: 'fine' }, `Robotaxi fare ≈ ${money(5 + d * 0.012)}`));
  }
  // pointer interaction: drag to pan, tap to select
  let drag = null;
  cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); drag = { x: e.clientX, y: e.clientY, moved: 0 }; });
  cv.addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
    if (drag.moved > 6) { follow = false; view.cx -= dx / view.k; view.cz -= dy / view.k; draw(); }
  });
  cv.addEventListener('pointerup', e => {
    if (drag && drag.moved <= 6) {
      const r = cv.getBoundingClientRect(), [wx, wz] = toWorld(e.clientX - r.left, e.clientY - r.top), n = nearestName(wx, wz);
      select(n && Math.hypot(n.x - wx, n.z - wz) < 40 / view.k ? n : { name: `${W.district(wx, wz) || 'Dropped pin'} pin`, x: wx, z: wz, kind: 'pin' });
    }
    drag = null;
  });
  cv.addEventListener('wheel', e => { e.preventDefault(); view.k = clamp(view.k * Math.exp(-e.deltaY * 0.0015), kMin, 1.3); draw(); }, { passive: false });

  // place list
  let cat = 'all', q = '';
  const listEl = el('div', {});
  const chips = el('div', { class: 'tabs' });
  const search = el('input', { type: 'search', placeholder: 'Search places…', style: 'width:100%;margin:6px 0;box-sizing:border-box' });
  search.addEventListener('input', () => { q = search.value.trim().toLowerCase(); fill(); });
  search.addEventListener('keydown', e => e.stopPropagation());
  CATS.forEach(([id, label]) => chips.append(el('button', { class: id === cat ? 'on' : '', onclick: ev => { cat = id; [...chips.children].forEach(c => c.classList.remove('on')); ev.currentTarget.classList.add('on'); fill(); } }, label)));
  root.append(search, chips, listEl);
  function fill() {
    listEl.innerHTML = '';
    const kinds = CATS.find(c => c[0] === cat)[2], P2 = G.player.pos;
    let arr = pois.filter(p => (!kinds || kinds.includes(p.kind)) && (!q || `${p.name} ${p.search || ''}`.toLowerCase().includes(q)));
    arr = arr.map(p => ({ p, d: Math.hypot(p.x - P2.x, p.z - P2.z) })).sort((a, b2) => a.d - b2.d).slice(0, 40);
    if (!arr.length) listEl.append(el('p', { class: 'fine' }, 'Nothing found.'));
    for (const { p, d } of arr) {
      listEl.append(el('button', { class: 'btn small', style: 'display:flex;width:100%;justify-content:space-between;text-align:left;gap:8px;margin:3px 0', onclick: () => { follow = false; view.cx = p.x; view.cz = p.z; view.k = Math.max(view.k, 0.35); select(p); cv.scrollIntoView({ block: 'nearest' }); } },
        el('span', {}, `${poiIcon(p.kind)} ${p.name}`), el('span', { class: 'fine', style: 'margin:0;white-space:nowrap' }, d >= 1000 ? (d / 1000).toFixed(1) + ' km' : Math.round(d) + ' m')));
    }
  }
  fill();
  requestAnimationFrame?.(() => draw());
  setTimeout(draw, 30);
  const iv = setInterval(() => { if (!cv.isConnected) { clearInterval(iv); return; } draw(); }, 350);
  if (G.waypoint) select({ name: G.waypoint.name, x: G.waypoint.x, z: G.waypoint.z, kind: 'pin' });
  return () => clearInterval(iv);
}
