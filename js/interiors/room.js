// Generic cozy room builder for SF3AM interiors: textured walls/floor, windows with a time-of-day sky, a lit doorway,
// furniture placement with collision boxes, pendants, string lights, neon signs and shelf products.
// Room local coordinates: origin = room centre, +Z = front (door) wall, the player enters facing -Z.
import * as THREE from 'three';
import { G, clamp, hashStr, RNG } from '../core.js';

const TAU = Math.PI * 2;
export const WALL_H = 3.2;

// ---------------------------------------------------------------- tiny canvas helpers
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function toTex(c, repeat) {
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  return t;
}
const css = (n) => '#' + new THREE.Color(n).getHexString();
const mixHex = (a, b, t) => '#' + new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString();
const shadeHex = (a, f) => '#' + new THREE.Color(a).multiplyScalar(f).getHexString();

// ---------------------------------------------------------------- shared geometry / materials (module cache, never disposed)
const gcache = new Map();
const geo = (k, fn) => { let g = gcache.get(k); if (!g) { g = fn(); gcache.set(k, g); } return g; };
const mcache = new Map();
export function stdMat(color, o = {}) {
  const key = color + '|' + (o.rough ?? 0.8) + '|' + (o.metal ?? 0) + '|' + (o.emissive ?? '') + '|' + (o.side ?? '') + '|' + (o.opacity ?? 1);
  let m = mcache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.8, metalness: o.metal ?? 0, side: o.side ?? THREE.FrontSide });
    if (o.emissive != null) { m.emissive = new THREE.Color(o.emissive); m.emissiveIntensity = o.ei ?? 0.9; }
    if (o.opacity != null && o.opacity < 1) { m.transparent = true; m.opacity = o.opacity; m.depthWrite = false; }
    mcache.set(key, m);
  }
  return m;
}
const basicCache = new Map();
export function glowMat(color) { let m = basicCache.get(color); if (!m) { m = new THREE.MeshBasicMaterial({ color, toneMapped: false }); basicCache.set(color, m); } return m; }
const BOX = () => geo('box', () => new THREE.BoxGeometry(1, 1, 1));
const SPH = () => geo('sph', () => new THREE.SphereGeometry(1, 14, 10));
const CYL = () => geo('cyl', () => new THREE.CylinderGeometry(1, 1, 1, 14));
const CONE = () => geo('cone', () => new THREE.ConeGeometry(1, 1, 14));
const PLANE = () => geo('plane', () => new THREE.PlaneGeometry(1, 1));

export function mesh(g, mat, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx, shadow = true) {
  const m = new THREE.Mesh(g, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = shadow; m.receiveShadow = true; return m;
}
export const box = (x, y, z, w, h, d, color, o) => mesh(BOX(), stdMat(color, o), x, y, z, w, h, d);
export const sphere = (x, y, z, rx, ry, rz, color, o) => mesh(SPH(), stdMat(color, o), x, y, z, rx, ry ?? rx, rz ?? rx);
export const cyl = (x, y, z, r, h, color, o) => mesh(CYL(), stdMat(color, o), x, y, z, r, h, r);
export const cone = (x, y, z, r, h, color, o) => mesh(CONE(), stdMat(color, o), x, y, z, r, h, r);
export const glowBox = (x, y, z, w, h, d, color) => { const m = mesh(BOX(), glowMat(color), x, y, z, w, h, d, false); m.receiveShadow = false; return m; };
export const glowSphere = (x, y, z, r, color) => { const m = mesh(SPH(), glowMat(color), x, y, z, r, r, r, false); m.receiveShadow = false; return m; };

/**
 * Merge the static box/sphere/cylinder/cone props under `group` into a few vertex-coloured meshes, so a big room costs a handful of
 * draw calls instead of one per prop. Call it last. Anything that moves, hides or changes later must sit under an object with
 * `userData.dynamic = true`; textured, transparent and emissive props are left alone.
 */
export function bakeStatic(group) {
  const shared = new Set(gcache.values()), plain = new Set(), glow = new Set(basicCache.values());
  for (const m of mcache.values()) if (!m.transparent && m.emissive.getHex() === 0 && m.side === THREE.FrontSide) plain.add(m);
  const buckets = new Map(), inv = new THREE.Matrix4(), mat = new THREE.Matrix4(), nm = new THREE.Matrix3(), v = new THREE.Vector3();
  group.updateMatrixWorld(true); inv.copy(group.matrixWorld).invert();
  const visit = o => {
    if (o.userData.dynamic || !o.visible) return;
    if (o.isMesh && shared.has(o.geometry) && (plain.has(o.material) || glow.has(o.material))) {
      const m = o.material, key = glow.has(m) ? 'glow' : m.metalness > 0.25 ? 'metal' : m.roughness < 0.5 ? 'gloss' : 'matte';
      (buckets.get(key) || buckets.set(key, []).get(key)).push(o);
    }
    for (const c of o.children) visit(c);
  };
  visit(group);
  for (const [key, list] of buckets) {
    let nv = 0, ni = 0; for (const o of list) { nv += o.geometry.attributes.position.count; ni += o.geometry.index.count; }
    const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), col = new Float32Array(nv * 3), idx = new Uint32Array(ni);
    let b = 0, k = 0;
    for (const o of list) {
      const P = o.geometry.attributes.position, N = o.geometry.attributes.normal, I = o.geometry.index, c = o.material.color;
      mat.multiplyMatrices(inv, o.matrixWorld); nm.getNormalMatrix(mat);
      for (let i = 0; i < P.count; i++) {
        const q = (b + i) * 3;
        v.fromBufferAttribute(P, i).applyMatrix4(mat).toArray(pos, q);
        v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize().toArray(nrm, q);
        col[q] = c.r; col[q + 1] = c.g; col[q + 2] = c.b;
      }
      for (let i = 0; i < I.count; i++) idx[k++] = I.getX(i) + b;
      b += P.count; o.removeFromParent();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.userData.own = true;
    const m = mesh(g, bakedMat(key)); m.name = 'baked_' + key; m.castShadow = m.receiveShadow = key !== 'glow'; group.add(m);
  }
}
const bakedCache = new Map();
function bakedMat(key) {
  let m = bakedCache.get(key);
  if (!m) {
    m = key === 'glow' ? new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })
      : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: key === 'matte' ? 0.85 : 0.35, metalness: key === 'metal' ? 0.5 : 0 });
    bakedCache.set(key, m);
  }
  return m;
}

// ---------------------------------------------------------------- sky for windows (module cache)
let skyTex = null;
function skies() {
  if (skyTex) return skyTex;
  const mk = (stops, draw) => { const c = canvas(64, 128); const x = c.getContext('2d'); const gr = x.createLinearGradient(0, 0, 0, 128); stops.forEach(([p, col]) => gr.addColorStop(p, col)); x.fillStyle = gr; x.fillRect(0, 0, 64, 128); draw && draw(x); return toTex(c); };
  skyTex = {
    day: mk([[0, '#9cc8ee'], [0.7, '#dfeaf2'], [1, '#c8d8c8']], x => { x.fillStyle = 'rgba(255,255,255,.7)'; x.beginPath(); x.ellipse(20, 30, 14, 5, 0, 0, TAU); x.ellipse(44, 44, 12, 4, 0, 0, TAU); x.fill(); x.fillStyle = '#6a8a5a'; x.fillRect(0, 104, 64, 24); x.fillStyle = '#b9a3d8'; x.fillRect(6, 90, 14, 40); x.fillStyle = '#f1e3c8'; x.fillRect(26, 96, 16, 34); }),
    dusk: mk([[0, '#3b2a78'], [0.5, '#c8508a'], [0.85, '#ff9a3c'], [1, '#ffd08a']], x => { x.fillStyle = '#1e1230'; x.beginPath(); x.moveTo(0, 128); x.lineTo(0, 104); x.lineTo(14, 98); x.lineTo(22, 108); x.lineTo(40, 94); x.lineTo(64, 106); x.lineTo(64, 128); x.fill(); x.fillStyle = '#ffd9a0'; for (let i = 0; i < 5; i++) x.fillRect(8 + i * 11, 104 + (i % 2) * 4, 3, 4); }),
    night: mk([[0, '#0b0820'], [0.7, '#241648'], [1, '#3c2060']], x => { x.fillStyle = '#fff'; for (let i = 0; i < 16; i++) { x.globalAlpha = 0.4 + (i % 3) * 0.25; x.fillRect((i * 37) % 62, (i * 53) % 80, 1.6, 1.6); } x.globalAlpha = 1; x.fillStyle = '#10091f'; x.fillRect(0, 100, 64, 28); x.fillStyle = '#ffb347'; for (let i = 0; i < 9; i++) x.fillRect(4 + i * 7, 104 + (i * 7) % 16, 3, 3); x.fillStyle = '#fff2c8'; x.beginPath(); x.arc(50, 22, 6, 0, TAU); x.fill(); }),
  };
  return skyTex;
}
function skyFor(daylight) { const s = skies(); return daylight > 0.7 ? s.day : daylight > 0.22 ? s.dusk : s.night; }

// ---------------------------------------------------------------- wall / floor textures
function wallCanvas(len, h, o) {
  const ppm = 56, W = Math.round(len * ppm), H = Math.round(h * ppm);
  const c = canvas(W, H), x = c.getContext('2d');
  const c1 = css(o.wall ?? 0xd9c3a0), c2 = css(o.wall2 ?? 0xb99a78), trim = css(o.trim ?? 0xf6efdd), wain = css(o.wainscot ?? 0x6a3f2c);
  const rnd = new RNG((o.seed || 1) + len * 13);
  x.fillStyle = c1; x.fillRect(0, 0, W, H);
  const style = o.style || 'plain';
  if (style === 'stripes') {
    for (let px = 0; px < W; px += 0.2 * ppm) { x.fillStyle = c2; x.globalAlpha = 0.38; x.fillRect(px, 0, 0.1 * ppm, H); }
    x.globalAlpha = 1;
  } else if (style === 'damask') {
    x.fillStyle = c2; x.globalAlpha = 0.3;
    const s = 0.3 * ppm;
    for (let py = 0; py < H; py += s) for (let px = 0; px < W; px += s) {
      const ox = ((py / s) % 2) * s / 2;
      x.beginPath(); x.moveTo(px + ox, py - s * 0.3); x.lineTo(px + ox + s * 0.22, py); x.lineTo(px + ox, py + s * 0.3); x.lineTo(px + ox - s * 0.22, py); x.fill();
    }
    x.globalAlpha = 1;
  } else if (style === 'brick') {
    const bw = 0.26 * ppm, bh = 0.085 * ppm;
    x.fillStyle = c2; x.fillRect(0, 0, W, H);
    for (let r = 0, py = 0; py < H; py += bh, r++) for (let px = -(r % 2) * bw / 2; px < W; px += bw) {
      x.fillStyle = shadeHex(o.wall ?? 0xb4623a, 0.85 + rnd.next() * 0.3); x.fillRect(px + 1, py + 1, bw - 2, bh - 2);
    }
  } else if (style === 'panel') {
    for (let px = 0; px < W; px += 0.14 * ppm) { x.fillStyle = shadeHex(o.wall ?? 0x7a4a2c, 0.88 + rnd.next() * 0.22); x.fillRect(px, 0, 0.14 * ppm - 1, H); }
  } else if (style === 'tile') {
    x.fillStyle = c2; x.fillRect(0, 0, W, H);
    const s = 0.2 * ppm;
    for (let py = 0; py < H; py += s * 0.5) for (let px = (Math.round(py / (s * 0.5)) % 2) * s / 2; px < W; px += s) { x.fillStyle = shadeHex(o.wall ?? 0xf1ece0, 0.95 + rnd.next() * 0.08); x.fillRect(px + 1, py + 1, s - 2, s * 0.5 - 2); }
  } else {
    for (let i = 0; i < W * H / 260; i++) { x.fillStyle = rnd.next() < 0.5 ? 'rgba(255,255,255,.04)' : 'rgba(0,0,0,.05)'; x.fillRect(rnd.next() * W, rnd.next() * H, 2 + rnd.next() * 6, 1 + rnd.next() * 3); }
  }
  // wainscot
  const wh = (o.wainscotH ?? 1.0) * ppm;
  if (o.wainscotH !== 0 && style !== 'brick' && style !== 'panel') {
    x.fillStyle = wain; x.fillRect(0, H - wh, W, wh);
    x.strokeStyle = 'rgba(0,0,0,.28)'; x.lineWidth = 2;
    const pw = 0.7 * ppm;
    for (let px = 0.1 * ppm; px < W - pw * 0.5; px += pw) { x.strokeRect(px, H - wh + 0.12 * ppm, pw - 0.2 * ppm, wh - 0.3 * ppm); x.strokeStyle = 'rgba(255,255,255,.1)'; x.strokeRect(px + 3, H - wh + 0.12 * ppm + 3, pw - 0.2 * ppm - 6, wh - 0.3 * ppm - 6); x.strokeStyle = 'rgba(0,0,0,.28)'; }
    x.fillStyle = trim; x.fillRect(0, H - wh - 0.035 * ppm, W, 0.06 * ppm);
  }
  // baseboard + crown
  x.fillStyle = trim; x.fillRect(0, H - 0.13 * ppm, W, 0.13 * ppm); x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(0, H - 0.13 * ppm, W, 2);
  x.fillStyle = trim; x.fillRect(0, 0, W, 0.1 * ppm); x.fillStyle = 'rgba(0,0,0,.3)'; x.fillRect(0, 0.1 * ppm, W, 3);
  // soft top / bottom shading
  const g1 = x.createLinearGradient(0, 0, 0, H); g1.addColorStop(0, 'rgba(20,8,30,.38)'); g1.addColorStop(0.28, 'rgba(20,8,30,0)'); g1.addColorStop(0.85, 'rgba(20,8,30,0)'); g1.addColorStop(1, 'rgba(20,8,30,.28)');
  x.fillStyle = g1; x.fillRect(0, 0, W, H);
  // corner darkening
  const g2 = x.createLinearGradient(0, 0, W, 0); g2.addColorStop(0, 'rgba(20,8,30,.3)'); g2.addColorStop(0.06, 'rgba(20,8,30,0)'); g2.addColorStop(0.94, 'rgba(20,8,30,0)'); g2.addColorStop(1, 'rgba(20,8,30,.3)');
  x.fillStyle = g2; x.fillRect(0, 0, W, H);
  return c;
}

function floorCanvas(o) {
  const S = 256, c = canvas(S, S), x = c.getContext('2d');
  const rnd = new RNG((o.seed || 1) * 7 + 3);
  const a = o.floor1 ?? 0x8a5a38, b = o.floor2 ?? 0x6a4228, kind = o.floor || 'wood';
  if (kind === 'wood') {
    x.fillStyle = shadeHex(a, 0.8); x.fillRect(0, 0, S, S);
    const rows = 10, rh = S / rows;
    for (let r = 0; r < rows; r++) {
      let px = -rnd.next() * 100;
      while (px < S) {
        const len = 70 + rnd.next() * 110;
        x.fillStyle = mixHex(a, b, rnd.next()); x.fillRect(px + 1, r * rh + 1, len - 2, rh - 2);
        x.strokeStyle = 'rgba(0,0,0,.12)'; x.lineWidth = 1;
        for (let k = 0; k < 3; k++) { const gy = r * rh + 3 + rnd.next() * (rh - 6); x.beginPath(); x.moveTo(px + 4, gy); x.lineTo(px + len - 6, gy + (rnd.next() - 0.5) * 2); x.stroke(); }
        px += len;
      }
    }
  } else if (kind === 'checker' || kind === 'tile') {
    const n = kind === 'checker' ? 4 : 8, s = S / n;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      x.fillStyle = (kind === 'checker' ? (i + j) % 2 : (rnd.next() < 0.15 ? 1 : 0)) ? css(b) : css(a);
      x.fillRect(i * s, j * s, s, s);
      x.fillStyle = 'rgba(255,255,255,.07)'; x.fillRect(i * s, j * s, s, 3);
      x.strokeStyle = 'rgba(0,0,0,.25)'; x.lineWidth = 2; x.strokeRect(i * s, j * s, s, s);
    }
  } else if (kind === 'carpet') {
    x.fillStyle = css(a); x.fillRect(0, 0, S, S);
    for (let i = 0; i < 2600; i++) { x.fillStyle = rnd.next() < 0.5 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.07)'; x.fillRect(rnd.next() * S, rnd.next() * S, 2, 2); }
    x.strokeStyle = css(b); x.globalAlpha = 0.22; x.lineWidth = 6;
    for (let i = -S; i < S * 2; i += 64) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + S, S); x.stroke(); x.beginPath(); x.moveTo(i + S, 0); x.lineTo(i, S); x.stroke(); }
    x.globalAlpha = 1;
  } else { // concrete
    x.fillStyle = css(a); x.fillRect(0, 0, S, S);
    for (let i = 0; i < 1800; i++) { x.fillStyle = rnd.next() < 0.5 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.08)'; x.fillRect(rnd.next() * S, rnd.next() * S, 1 + rnd.next() * 3, 1 + rnd.next() * 3); }
    x.strokeStyle = 'rgba(0,0,0,.2)'; x.lineWidth = 2; x.strokeRect(0, 0, S, S); x.strokeRect(S / 2, 0, 0.1, S);
  }
  return c;
}

export function textSign(text, o = {}) {
  const W = o.px || 256, H = o.py || 96, c = canvas(W, H), x = c.getContext('2d');
  if (o.bg) { x.fillStyle = o.bg; const r = 10; x.beginPath(); x.moveTo(r, 0); x.arcTo(W, 0, W, H, r); x.arcTo(W, H, 0, H, r); x.arcTo(0, H, 0, 0, r); x.arcTo(0, 0, W, 0, r); x.fill(); if (o.border) { x.strokeStyle = o.border; x.lineWidth = 4; x.stroke(); } }
  x.textAlign = 'center'; x.textBaseline = 'middle';
  const lines = String(text).split('\n'); const fs = o.fs || Math.min(H / (lines.length + 0.4), W / (Math.max(...lines.map(l => l.length)) * 0.62));
  let size = fs;
  const font = () => `${o.weight || 800} ${size}px ${o.font || "'Trebuchet MS',system-ui,sans-serif"}`;
  x.font = font();
  while (Math.max(...lines.map(line => x.measureText(line).width)) > W - 16 && size > 8) {
    size -= 1;
    x.font = font();
  }
  lines.forEach((ln, i) => {
    const y = H / 2 + (i - (lines.length - 1) / 2) * size * 1.1;
    if (o.glow) { x.shadowColor = o.glow; x.shadowBlur = 14; x.fillStyle = o.fg || '#fff'; x.fillText(ln, W / 2, y); x.fillText(ln, W / 2, y); x.shadowBlur = 0; } else { x.fillStyle = o.fg || '#fff'; x.fillText(ln, W / 2, y); }
  });
  return c;
}

// ---------------------------------------------------------------- the room
/**
 * makeRoom(w, d, o) -> room
 * o: {h, floor:'wood'|'tile'|'checker'|'carpet'|'concrete', floor1, floor2, wall, wall2, wainscot, trim, style, wainscotH, seed, door:{x}, ceiling:true, ceilColor}
 * o.walls.{back,front,left,right} override the look per wall; cap:false drops its top strip (tall front walls put it in the camera's way)
 * room: {group, colliders, w, d, h, place(), wallPlace(), addWindow(), addPendant(), addStringLights(), addNeon(), addSign(), addProducts(), shelfUnit(), lights[], update(dt), dispose()}
 */
export function makeRoom(w, d, o = {}) {
  const H = o.h || WALL_H, group = new THREE.Group(), colliders = [], disposables = [], lights = [], windows = [], anim = [];
  group.name = o.name || 'interior';
  const track = (t) => { disposables.push(t); return t; };
  const models = G.models;
  const seed = o.seed || hashStr(o.name || 'room');
  const room = { group, colliders, w, d, h: H, lights, windows, anim, doorX: o.door?.x ?? 0 };

  // floor
  const ft = track(toTex(floorCanvas({ ...o, seed }), true)); ft.repeat.set(w / 2, d / 2);
  const floorMat = track(new THREE.MeshStandardMaterial({ map: ft, roughness: o.floor === 'tile' || o.floor === 'checker' ? 0.45 : 0.8 }));
  const floor = new THREE.Mesh(PLANE(), floorMat); floor.rotation.x = -Math.PI / 2; floor.scale.set(w, d, 1); floor.receiveShadow = true; group.add(floor);
  // dark plinth around the stage so the room reads as a little diorama
  const base = mesh(BOX(), stdMat(0x1c1230, { rough: 1 }), 0, -0.22, 0, w + 0.6, 0.4, d + 0.6, false); group.add(base);

  // walls (single sided -> invisible when the orbit camera is outside = dollhouse)
  const mkWall = (len, rotY, px, pz, wo, which) => {
    const t = track(toTex(wallCanvas(len, H, { ...o, ...wo, seed: seed + which.length }), false));
    const m = track(new THREE.MeshStandardMaterial({ map: t, roughness: 0.92 }));
    const p = new THREE.Mesh(PLANE(), m); p.scale.set(len, H, 1); p.position.set(px, H / 2, pz); p.rotation.y = rotY; p.receiveShadow = true; group.add(p);
    if (wo.cap === false) return p;
    // cap strip so the wall reads as a thin slab from outside
    const cap = box(0, 0, 0, which === 'back' || which === 'front' ? len + 0.3 : 0.3, 0.12, which === 'back' || which === 'front' ? 0.3 : len + 0.3, 0x2a1840, { rough: 0.9 });
    cap.position.set(px, H + 0.02, pz); cap.castShadow = false; group.add(cap);
    return p;
  };
  mkWall(w, 0, 0, -d / 2, o.walls?.back || {}, 'back');
  mkWall(w, Math.PI, 0, d / 2, o.walls?.front || {}, 'front');
  mkWall(d, Math.PI / 2, -w / 2, 0, o.walls?.left || {}, 'left');
  mkWall(d, -Math.PI / 2, w / 2, 0, o.walls?.right || {}, 'right');

  // ceiling (faces down: visible only while the camera is inside the room)
  if (o.ceiling !== false) {
    const cm = track(new THREE.MeshStandardMaterial({ color: o.ceilColor ?? 0x4a3a52, roughness: 1 }));
    const c = new THREE.Mesh(PLANE(), cm); c.rotation.x = Math.PI / 2; c.scale.set(w, d, 1); c.position.y = H; c.receiveShadow = false; group.add(c);
    const beamMat = track(new THREE.MeshStandardMaterial({ color: o.beamColor ?? 0x3a2418, roughness: 0.9 }));
    for (let x = -w / 2 + 1.6; x < w / 2; x += 3.2) { const b = new THREE.Mesh(PLANE(), beamMat); b.rotation.x = Math.PI / 2; b.scale.set(0.3, d, 1); b.position.set(x, H - 0.01, 0); group.add(b); }
  }

  // doorway on the front wall: frame + glowing street light + mat
  const dx = room.doorX;
  {
    const frame = stdMat(0x3a2418, { rough: 0.7 });
    const dw = 1.5, dh = 2.45;
    group.add(mesh(BOX(), frame, dx - dw / 2 - 0.07, dh / 2, d / 2 - 0.05, 0.14, dh, 0.14));
    group.add(mesh(BOX(), frame, dx + dw / 2 + 0.07, dh / 2, d / 2 - 0.05, 0.14, dh, 0.14));
    group.add(mesh(BOX(), frame, dx, dh + 0.07, d / 2 - 0.05, dw + 0.28, 0.14, 0.14));
    const dc = canvas(64, 128), x = dc.getContext('2d'); const gr = x.createLinearGradient(0, 0, 0, 128);
    gr.addColorStop(0, '#6a4a9a'); gr.addColorStop(0.5, '#ffb866'); gr.addColorStop(1, '#ffd89a'); x.fillStyle = gr; x.fillRect(0, 0, 64, 128);
    const dtex = track(toTex(dc));
    const dm = new THREE.Mesh(PLANE(), track(new THREE.MeshBasicMaterial({ map: dtex, toneMapped: false })));
    dm.scale.set(dw, dh, 1); dm.position.set(dx, dh / 2, d / 2 - 0.01); dm.rotation.y = Math.PI; group.add(dm);
    room.doorGlow = dm;
    const spill = new THREE.Mesh(PLANE(), track(new THREE.MeshBasicMaterial({ color: 0xffc27a, transparent: true, opacity: 0.18, depthWrite: false, toneMapped: false })));
    spill.rotation.x = -Math.PI / 2; spill.scale.set(dw * 1.3, 2.4, 1); spill.position.set(dx, 0.012, d / 2 - 1.3); group.add(spill);
    const mat = mesh(BOX(), stdMat(0x7a3a3a, { rough: 1 }), dx, 0.015, d / 2 - 0.65, 1.3, 0.03, 0.7, false); group.add(mat);
  }

  // ------------------------------------------------ helpers
  const WALLS = {
    back: { z: -d / 2 + 0.03, rot: 0 }, front: { z: d / 2 - 0.03, rot: Math.PI },
    left: { x: -w / 2 + 0.03, rot: Math.PI / 2 }, right: { x: w / 2 - 0.03, rot: -Math.PI / 2 },
  };
  /** pos for something hung on a wall: along = x for back/front, z for left/right */
  room.wallPos = (side, along, y, off = 0) => {
    const W = WALLS[side];
    if (side === 'back' || side === 'front') return { x: along, y, z: W.z + (side === 'back' ? off : -off), rot: W.rot };
    return { x: W.x + (side === 'left' ? off : -off), y, z: along, rot: W.rot };
  };

  room.add = (obj, x, z, rot = 0, y = 0) => { obj.position.set(x, y, z); obj.rotation.y = rot; group.add(obj); return obj; };
  room.collider = (x, z, cw, cd, rot = 0) => { const c = { x, z, w: cw, d: cd, rot }; colliders.push(c); return c; };
  /** place(kind, x, z, rot, {collide:true, scale, y, shrink}) -> furniture group */
  room.place = (kind, x, z, rot = 0, po = {}) => {
    const f = models.makeFurniture(kind);
    if (po.scale) f.scale.setScalar(po.scale);
    f.position.set(x, po.y || 0, z); f.rotation.y = rot; group.add(f);
    const dm = f.userData.dims;
    const noCol = { rug: 1, poster: 1 };
    if (po.collide !== false && !noCol[kind] && dm) {
      const s = (po.scale || 1) * (po.shrink || 0.92);
      room.collider(x, z, dm.w * s, dm.l * s, rot);
    }
    return f;
  };
  room.wallPlace = (kind, side, along, y = 0, po = {}) => {
    const p = room.wallPos(side, along, y, po.off ?? 0.03);
    const f = models.makeFurniture(kind); f.position.set(p.x, p.y, p.z); f.rotation.y = p.rot; if (po.scale) f.scale.setScalar(po.scale); group.add(f);
    return f;
  };

  room.addSign = (text, side, along, y, w2, h2, so = {}) => {
    const p = room.wallPos(side, along, y, 0.04);
    const t = track(toTex(textSign(text, so)));
    const m = track(new THREE.MeshBasicMaterial({ map: t, transparent: true, toneMapped: false, depthWrite: false }));
    if (!so.glow) { m.toneMapped = true; }
    const s = new THREE.Mesh(PLANE(), m); s.scale.set(w2, h2, 1); s.position.set(p.x, p.y, p.z); s.rotation.y = p.rot; group.add(s);
    return s;
  };
  room.addNeon = (text, side, along, y, w2, h2, color = '#ff8a2c', so = {}) => {
    const s = room.addSign(text, side, along, y, w2, h2, { glow: color, fg: '#fff', px: 384, py: 128, ...so });
    if (so.light !== false) lights.push({ x: s.position.x + (side === 'left' ? 0.8 : side === 'right' ? -0.8 : 0), z: s.position.z + (side === 'back' ? 0.8 : side === 'front' ? -0.8 : 0), y: Math.min(y, 2.4), color, intensity: 14, distance: 8 });
    return s;
  };

  room.addWindow = (side, along, wo = {}) => {
    const ww = wo.w ?? 1.3, wh = wo.h ?? 1.45, wy = wo.y ?? 1.0, p = room.wallPos(side, along, wy + wh / 2, 0.02);
    const g = new THREE.Group(); g.position.set(p.x, p.y, p.z); g.rotation.y = p.rot; group.add(g);
    const pane = new THREE.Mesh(PLANE(), track(new THREE.MeshBasicMaterial({ map: skyFor(G.clock ? G.clock.daylight() : 0.5), toneMapped: false })));
    pane.scale.set(ww, wh, 1); pane.position.z = 0.0; g.add(pane); windows.push(pane);
    const fm = stdMat(wo.frame ?? 0xf6efdd, { rough: 0.6 }), t = 0.07;
    g.add(mesh(BOX(), fm, 0, wh / 2 + t / 2, 0.03, ww + t * 2, t, 0.08, false));
    g.add(mesh(BOX(), fm, 0, -wh / 2 - t / 2, 0.05, ww + t * 3, t * 1.4, 0.14, false));
    g.add(mesh(BOX(), fm, -ww / 2 - t / 2, 0, 0.03, t, wh, 0.08, false));
    g.add(mesh(BOX(), fm, ww / 2 + t / 2, 0, 0.03, t, wh, 0.08, false));
    g.add(mesh(BOX(), fm, 0, 0, 0.03, t * 0.7, wh, 0.05, false));
    g.add(mesh(BOX(), fm, 0, wh * 0.12, 0.03, ww, t * 0.7, 0.05, false));
    if (wo.curtains !== false) {
      const cc = stdMat(wo.curtain ?? 0x8a3a6a, { rough: 1, side: THREE.DoubleSide });
      for (const sx of [-1, 1]) { const c = mesh(PLANE(), cc, sx * (ww / 2 + 0.05), 0.08, 0.06, 0.34, wh + 0.3, 1, false); c.rotation.z = sx * 0.04; g.add(c); }
      const rod = mesh(CYL(), stdMat(0xd8a030, { metal: 0.5, rough: 0.4 }), 0, wh / 2 + 0.2, 0.08, 0.025, ww + 0.9, false);
      rod.rotation.z = Math.PI / 2; g.add(rod);
    }
    if (wo.plant !== false) { const pl = models.makeFurniture('plant'); pl.scale.setScalar(0.55); pl.position.set(0, -wh / 2 - 0.1, 0.2); g.add(pl); pl.position.y = -wh / 2 - 0.03; }
    return g;
  };

  room.addPendant = (x, z, po = {}) => {
    const y = po.y ?? (H - 0.85), col = po.color ?? 0xffc27a, shade = po.shade ?? 0x2e1a4a;
    const g = new THREE.Group(); g.position.set(x, 0, z);
    g.add(mesh(CYL(), stdMat(0x1a1a22), 0, (y + H) / 2, 0, 0.01, H - y, false));
    const cn = mesh(CONE(), stdMat(shade, { rough: 0.5, side: THREE.DoubleSide }), 0, y + 0.1, 0, po.r ?? 0.26, 0.3, false); g.add(cn);
    g.add(glowSphere(0, y - 0.05, 0, 0.1, col));
    group.add(g);
    if (po.light !== false) lights.push({ x, z, y: y - 0.2, color: col, intensity: po.intensity ?? 16, distance: po.distance ?? 9 });
    return g;
  };

  room.addStringLights = (x1, z1, x2, z2, y = 2.7, so = {}) => {
    const n = so.count || 14, cols = so.colors || [0xffd08a, 0xffb347, 0xff9ac8, 0xcfa6ff, 0xa6e86a];
    const g = new THREE.Group();
    const A = new THREE.Vector3(x1, y, z1), B = new THREE.Vector3(x2, y, z2);
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n; const p = A.clone().lerp(B, t); p.y -= Math.sin(t * Math.PI) * (so.sag ?? 0.35); pts.push(p);
      if (i > 0 && i < n) g.add(glowSphere(p.x, p.y - 0.04, p.z, 0.045, cols[i % cols.length]));
    }
    const lg = new THREE.BufferGeometry().setFromPoints(pts); track(lg);
    g.add(new THREE.Line(lg, track(new THREE.LineBasicMaterial({ color: 0x1a1a22 }))));
    group.add(g); return g;
  };

  // shelf unit that shows products: tiers of colored silhouettes (low-poly stand-ins for stock)
  room.shelfUnit = (x, z, rot, wd = 1.6, ht = 1.9, tiers = 4, items = [], so = {}) => {
    const g = new THREE.Group(), wood = stdMat(so.wood ?? 0x9a6a42, { rough: 0.8 }), dk = stdMat(so.back ?? 0x5e3d2a, { rough: 0.9 });
    const dep = so.depth ?? 0.4;
    for (const sx of [-1, 1]) g.add(mesh(BOX(), wood, sx * (wd / 2 - 0.02), ht / 2, 0, 0.05, ht, dep));
    g.add(mesh(BOX(), dk, 0, ht / 2, -dep / 2 + 0.02, wd, ht, 0.03));
    g.add(mesh(BOX(), wood, 0, ht + 0.02, 0, wd + 0.06, 0.05, dep + 0.04));
    const th = (ht - 0.25) / tiers;
    for (let i = 0; i < tiers; i++) {
      const y = 0.12 + i * th; g.add(mesh(BOX(), wood, 0, y, 0, wd - 0.04, 0.04, dep));
      if (so.lip !== false) g.add(mesh(BOX(), stdMat(so.lip ?? 0xf08a2c, { rough: 0.7 }), 0, y + 0.025, dep / 2 - 0.015, wd - 0.04, 0.05, 0.02, false));
    }
    group.add(g); g.position.set(x, 0, z); g.rotation.y = rot;
    room.collider(x, z, wd, dep, rot);
    if (items.length) room.addProducts(g, items, wd, th, tiers, 0.12, dep);
    return g;
  };
  room.addProducts = (parent, items, wd, th, tiers, y0, dep) => {
    const perTier = Math.max(1, Math.ceil(items.length / tiers));
    items.forEach((it, i) => {
      const tier = Math.floor(i / perTier), k = i % perTier;
      const px = -wd / 2 + 0.2 + (k + 0.5) * ((wd - 0.4) / perTier);
      const pm = productMesh(it); pm.position.set(px, y0 + tier * th + 0.02, 0.02); pm.rotation.y = ((hashStr(it.id || 'x') % 7) - 3) * 0.08; parent.add(pm);
    });
  };
  room.products = (items, x, y, z, rot = 0, spread = 1.4) => {
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = rot;
    items.forEach((it, i) => { const pm = productMesh(it); pm.position.set(-spread / 2 + (i + 0.5) * (spread / items.length), 0, 0); g.add(pm); });
    group.add(g); return g;
  };

  // update: windows follow time of day
  let skyT = 0, lastSky = null;
  room.update = (dt) => {
    skyT -= dt; if (skyT > 0) return; skyT = 2;
    const s = skyFor(G.clock.daylight());
    if (s !== lastSky) { lastSky = s; for (const p of windows) p.material.map = s; }
    for (const f of anim) f(dt);
  };
  room.dispose = () => { for (const t of disposables) { try { t.dispose(); } catch { /* ignore */ } } disposables.length = 0; };
  return room;
}

// ---------------------------------------------------------------- product silhouettes
const PROD = {
  sphere: ['globe', 'float', 'shell', 'coin', 'gem', 'dice', 'plant', 'duck', 'plush'],
  cyl: ['mug', 'thermos', 'bottle', 'lantern', 'cup', 'tin', 'lighthouse', 'trophy', 'bell', 'knob', 'bubble'],
  cone: ['tent', 'hat', 'umbrella', 'kite', 'pennant', 'crane'],
};
export function productMesh(it) {
  const pal = (it.palette && it.palette.length >= 3) ? it.palette : ['#6a3aa0', '#f08a2c', '#f1e3c8'];
  const g = new THREE.Group(), s = it.shape;
  const c0 = new THREE.Color(pal[0]).getHex(), c1 = new THREE.Color(pal[1]).getHex(), c2 = new THREE.Color(pal[2]).getHex();
  if (PROD.sphere.includes(s)) { g.add(sphere(0, 0.11, 0, 0.1, 0.1, 0.1, c0, { rough: 0.5 })); g.add(cyl(0, 0.015, 0, 0.07, 0.03, c1)); }
  else if (PROD.cyl.includes(s)) { const h = 0.16 + (hashStr(it.id || s) % 5) * 0.015; g.add(cyl(0, h / 2, 0, 0.065, h, c0, { rough: 0.5 })); g.add(cyl(0, h + 0.015, 0, 0.05, 0.03, c1)); }
  else if (PROD.cone.includes(s)) { g.add(cone(0, 0.12, 0, 0.1, 0.24, c0)); g.add(cyl(0, 0.01, 0, 0.1, 0.02, c1)); }
  else { const w = 0.2 + (hashStr(it.id || s) % 4) * 0.02; g.add(box(0, 0.1, 0, w, 0.2, 0.07, c0, { rough: 0.6 })); g.add(box(0, 0.1, 0.036, w * 0.8, 0.14, 0.01, c2)); g.add(box(0, 0.04, 0.04, w * 0.8, 0.03, 0.01, c1)); }
  return g;
}
