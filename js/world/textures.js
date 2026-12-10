// Procedural canvas textures: facade tile array, asphalt, concrete, water normal, clouds, glow sprites, sign atlas.
import * as THREE from 'three';
import { hash2, TAU } from './util.js';

const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

function tnoise(x, y, P, s) { // tileable value noise with period P
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const m = v => ((v % P) + P) % P;
  const a = hash2(m(ix), m(iy), s), b = hash2(m(ix + 1), m(iy), s), c = hash2(m(ix), m(iy + 1), s), d = hash2(m(ix + 1), m(iy + 1), s);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
function tfbm(x, y, P, oct, s) {
  let v = 0, a = 0.5, p = P, f = 1;
  for (let i = 0; i < oct; i++) { v += a * tnoise(x * f, y * f, p, s + i * 13); f *= 2; p *= 2; a *= 0.5; }
  return v;
}

// ---------------------------------------------------------------- facade tile array
// R = shade multiplier for body colour, G = trim mask (uses trim colour), B = glass mask.
export const TILE = { vict: 0, apt: 1, brick: 2, store: 3, jap: 4, ind: 5, tower: 6, base: 7, house: 8, plain: 9, stone: 10, garage: 11, gable: 12, roofdeck: 13 };
const TILE_N = 14, TS = 256;

export function makeFacadeTiles() {
  const data = new Uint8Array(TS * TS * 4 * TILE_N);
  const draw = (layer, fn) => {
    const c = mk(TS, TS), g = c.getContext('2d', { willReadFrequently: true });
    g.fillStyle = 'rgb(235,0,0)'; g.fillRect(0, 0, TS, TS);
    fn(g);
    data.set(g.getImageData(0, 0, TS, TS).data, layer * TS * TS * 4);
  };
  const R = (r, gm = 0, b = 0) => `rgb(${r | 0},${gm | 0},${b | 0})`;
  const rect = (g, x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  const speckle = (g, n, lo, hi, s) => { for (let i = 0; i < n; i++) { const v = lo + hash2(i, s, 1) * (hi - lo); g.fillStyle = R(v); g.fillRect(hash2(i, s, 2) * TS, hash2(i, s, 3) * TS, 2 + hash2(i, s, 4) * 3, 1 + hash2(i, s, 5) * 2); } };
  const glassPane = (g, x, y, w, h, panesX = 1, panesY = 2, frame = 6) => {
    rect(g, x, y, w, h, R(255, 255, 0)); // frame (trim)
    const iw = w - frame * 2, ih = h - frame * 2;
    rect(g, x + frame, y + frame, iw, ih, R(150, 0, 255));
    const pw = iw / panesX, ph = ih / panesY;
    for (let i = 1; i < panesX; i++) rect(g, x + frame + i * pw - 1.5, y + frame, 3, ih, R(255, 255, 0));
    for (let j = 1; j < panesY; j++) rect(g, x + frame, y + frame + j * ph - 1.5, iw, 3, R(255, 255, 0));
  };

  // 0 victorian: siding + tall double-hung window with lintel + sill
  draw(TILE.vict, g => {
    for (let y = 0; y < TS; y += 10) { rect(g, 0, y, TS, 8, R(236)); rect(g, 0, y + 8, TS, 2, R(196)); }
    rect(g, 62, 18, 132, 14, R(255, 255, 0)); rect(g, 70, 32, 116, 6, R(205, 255, 0)); // lintel + shadow
    glassPane(g, 78, 38, 100, 176, 1, 2, 9);
    rect(g, 64, 214, 128, 12, R(255, 255, 0)); rect(g, 72, 226, 112, 6, R(215, 255, 0)); // sill
    rect(g, 92, 236, 72, 14, R(250, 255, 0)); // apron panel
  });
  // 1 apartment: stucco with pair of windows and ledge
  draw(TILE.apt, g => {
    rect(g, 0, 0, TS, TS, R(232)); speckle(g, 320, 205, 240, 4);
    for (const x of [30, 140]) { glassPane(g, x, 56, 86, 118, 2, 2, 7); rect(g, x - 6, 174, 98, 8, R(255, 255, 0)); }
    rect(g, 0, 236, TS, 20, R(205));
  });
  // 2 brick: courses with arched-less windows and stone lintels
  draw(TILE.brick, g => {
    for (let r = 0; r < 22; r++) {
      const y = r * 12, off = (r % 2) * 14;
      for (let x = -28; x < TS + 28; x += 28) { const v = 165 + hash2(r, x, 7) * 55; rect(g, x + off + 1, y + 1, 26, 10, R(v)); }
      rect(g, 0, y + 11, TS, 1, R(110));
    }
    glassPane(g, 70, 60, 116, 130, 2, 3, 8);
    rect(g, 58, 46, 140, 14, R(255, 255, 0)); rect(g, 58, 190, 140, 10, R(255, 255, 0));
  });
  // 3 storefront: transom, big glass, kick plate
  draw(TILE.store, g => {
    rect(g, 0, 0, TS, TS, R(215));
    rect(g, 0, 0, TS, 46, R(255, 255, 0));
    rect(g, 10, 54, 236, 150, R(255, 255, 0));
    rect(g, 16, 60, 224, 138, R(160, 0, 255));
    for (const x of [92, 164]) rect(g, x, 60, 4, 138, R(255, 255, 0));
    rect(g, 0, 206, TS, 50, R(150));
  });
  // 4 japanese: plaster, dark timber frame, shoji window
  draw(TILE.jap, g => {
    rect(g, 0, 0, TS, TS, R(244)); speckle(g, 140, 220, 248, 8);
    rect(g, 0, 0, 14, TS, R(255, 255, 0)); rect(g, TS - 14, 0, 14, TS, R(255, 255, 0));
    rect(g, 0, 0, TS, 22, R(255, 255, 0)); rect(g, 0, TS - 26, TS, 26, R(255, 255, 0));
    rect(g, 48, 58, 160, 136, R(255, 255, 0)); rect(g, 56, 66, 144, 120, R(200, 0, 255));
    for (let i = 1; i < 4; i++) rect(g, 56 + i * 36 - 1, 66, 3, 120, R(255, 255, 0));
    for (let j = 1; j < 3; j++) rect(g, 56, 66 + j * 40 - 1, 144, 3, R(255, 255, 0));
  });
  // 5 industrial: corrugated metal + ribbon windows
  draw(TILE.ind, g => {
    for (let x = 0; x < TS; x += 8) { rect(g, x, 0, 4, TS, R(228)); rect(g, x + 4, 0, 4, TS, R(190)); }
    rect(g, 0, 70, TS, 76, R(255, 255, 0)); rect(g, 6, 76, TS - 12, 64, R(140, 0, 255));
    for (let i = 1; i < 4; i++) rect(g, i * 64 - 2, 76, 4, 64, R(255, 255, 0));
  });
  // 6 tower: curtain wall
  draw(TILE.tower, g => {
    rect(g, 0, 0, TS, TS, R(255, 255, 0));
    for (let i = 0; i < 2; i++) rect(g, 6 + i * 124, 8, 120, 188, R(150 + i * 25, 0, 255));
    rect(g, 0, 196, TS, 60, R(210, 70, 0));
  });
  // 7 base: rusticated stone with barred basement window
  draw(TILE.base, g => {
    for (let r = 0; r < 8; r++) { const off = (r % 2) * 32; for (let x = -64; x < TS + 64; x += 64) { const v = 150 + hash2(r, x, 3) * 60; rect(g, x + off + 2, r * 32 + 2, 60, 28, R(v)); } }
    rect(g, 80, 100, 96, 58, R(255, 255, 0)); rect(g, 86, 106, 84, 46, R(110, 0, 255));
    for (let i = 1; i < 5; i++) rect(g, 86 + i * 14, 106, 3, 46, R(255, 255, 0));
  });
  // 8 clapboard house with shutters
  draw(TILE.house, g => {
    for (let y = 0; y < TS; y += 12) { rect(g, 0, y, TS, 10, R(240)); rect(g, 0, y + 10, TS, 2, R(185)); }
    glassPane(g, 82, 52, 92, 130, 2, 2, 7);
    rect(g, 50, 52, 28, 130, R(255, 255, 0)); rect(g, 178, 52, 28, 130, R(255, 255, 0));
    rect(g, 74, 182, 108, 10, R(255, 255, 0));
  });
  // 9 plain wall
  draw(TILE.plain, g => { rect(g, 0, 0, TS, TS, R(228)); speckle(g, 260, 205, 238, 12); rect(g, 100, 200, 56, 10, R(190)); });
  // 10 classical stone: ashlar + arched window with keystone
  draw(TILE.stone, g => {
    for (let r = 0; r < 10; r++) { const off = (r % 2) * 40; for (let x = -80; x < TS + 80; x += 80) { const v = 205 + hash2(r, x, 9) * 30; rect(g, x + off + 1, r * 26 + 1, 78, 24, R(v)); } }
    rect(g, 58, 70, 140, 164, R(255, 255, 0));
    rect(g, 68, 102, 120, 126, R(170, 0, 255));
    g.fillStyle = R(170, 0, 255); g.beginPath(); g.arc(128, 104, 60, Math.PI, 0); g.fill();
    g.strokeStyle = R(255, 255, 0); g.lineWidth = 8; g.beginPath(); g.arc(128, 104, 64, Math.PI, 0); g.stroke();
    rect(g, 124, 30, 8, 14, R(255, 255, 0)); rect(g, 126, 100, 4, 128, R(255, 255, 0));
  });
  // 11 garage / roller door
  draw(TILE.garage, g => {
    rect(g, 0, 0, TS, TS, R(150)); for (let y = 0; y < TS; y += 14) { rect(g, 16, y, TS - 32, 11, R(215)); rect(g, 16, y + 11, TS - 32, 3, R(120)); }
    rect(g, 0, 0, 16, TS, R(255, 255, 0)); rect(g, TS - 16, 0, 16, TS, R(255, 255, 0));
  });
  // 12 gable shingles (scalloped)
  draw(TILE.gable, g => {
    rect(g, 0, 0, TS, TS, R(200));
    for (let r = 0; r < 12; r++) for (let x = -20; x < TS + 20; x += 32) { const cx = x + (r % 2) * 16; g.fillStyle = R(215 + (r % 3) * 12); g.beginPath(); g.arc(cx, r * 22, 16, 0, Math.PI); g.fill(); g.strokeStyle = R(150); g.lineWidth = 2; g.stroke(); }
    glassPane(g, 98, 120, 60, 100, 1, 2, 7);
  });
  // 13 roof deck: horizontal-ish for visible parapet wall (plain with coping)
  draw(TILE.roofdeck, g => { rect(g, 0, 0, TS, TS, R(215)); rect(g, 0, 0, TS, 26, R(255, 255, 0)); speckle(g, 160, 190, 235, 20); });

  const tex = new THREE.DataArrayTexture(data, TS, TS, TILE_N);
  tex.format = THREE.RGBAFormat; tex.type = THREE.UnsignedByteType;
  tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = true;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; tex.anisotropy = 4; tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------- road / ground textures
export function makeAsphalt() {
  const S = 256, c = mk(S, S), g = c.getContext('2d');
  const id = g.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const n = tfbm(x / 16, y / 16, 16, 3, 3), sp = hash2(x, y, 5);
    const v = 52 + n * 26 + (sp > 0.94 ? 18 : 0) + (sp < 0.05 ? -12 : 0);
    const i = (y * S + x) * 4; id.data[i] = v; id.data[i + 1] = v; id.data[i + 2] = v + 6; id.data[i + 3] = 255;
  }
  g.putImageData(id, 0, 0);
  g.strokeStyle = 'rgba(20,20,26,0.55)'; g.lineWidth = 1.2;
  for (let k = 0; k < 6; k++) { g.beginPath(); let x = hash2(k, 1, 1) * S, y = hash2(k, 2, 1) * S; g.moveTo(x, y); for (let s = 0; s < 6; s++) { x += (hash2(k, s, 3) - 0.5) * 40; y += (hash2(k, s, 4) - 0.2) * 30; g.lineTo(x, y); } g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  // roughness (puddle) map: green channel
  const c2 = mk(S, S), g2 = c2.getContext('2d'), id2 = g2.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const n = tfbm(x / 40, y / 40, 6, 3, 21);
    const puddle = Math.min(1, Math.max(0, (n - 0.5) * 5));
    const v = 255 * (1 - 0.88 * puddle) * (0.92 + 0.08 * hash2(x, y, 9));
    const i = (y * S + x) * 4; id2.data[i] = v; id2.data[i + 1] = v; id2.data[i + 2] = v; id2.data[i + 3] = 255;
  }
  g2.putImageData(id2, 0, 0);
  const r = new THREE.CanvasTexture(c2); r.wrapS = r.wrapT = THREE.RepeatWrapping;
  return { map: t, rough: r };
}

export function makeConcrete() {
  const S = 256, c = mk(S, S), g = c.getContext('2d'), id = g.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const n = tfbm(x / 20, y / 20, 12, 3, 8);
    let v = 188 + n * 36 + (hash2(x, y, 2) - 0.5) * 14;
    if (x % 128 < 2 || y % 128 < 2) v -= 38;
    const i = (y * S + x) * 4; id.data[i] = v; id.data[i + 1] = v - 2; id.data[i + 2] = v - 6; id.data[i + 3] = 255;
  }
  g.putImageData(id, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export function makeWaterNormal() {
  const S = 256, c = mk(S, S), g = c.getContext('2d'), id = g.createImageData(S, S);
  const h = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) h[y * S + x] = tfbm(x / 32, y / 32, 8, 4, 31) * 1.0 + 0.4 * tfbm(x / 12, y / 12, 21, 2, 77);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = h[y * S + (x + 1) % S] - h[y * S + (x + S - 1) % S], dy = h[((y + 1) % S) * S + x] - h[((y + S - 1) % S) * S + x];
    const nx = -dx * 5, ny = -dy * 5, nz = 1, l = Math.hypot(nx, ny, nz);
    const i = (y * S + x) * 4; id.data[i] = (nx / l * 0.5 + 0.5) * 255; id.data[i + 1] = (ny / l * 0.5 + 0.5) * 255; id.data[i + 2] = (nz / l * 0.5 + 0.5) * 255; id.data[i + 3] = 255;
  }
  g.putImageData(id, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}

export function makeRobotaxiBayTexture() {
  const W = 512, H = 196, c = mk(W, H), g = c.getContext('2d');
  g.fillStyle = '#4fb8ee'; g.fillRect(0, 0, W, H);
  g.strokeStyle = '#ffffff'; g.lineWidth = 8; g.strokeRect(10, 10, W - 20, H - 20);
  // little robotaxi, seen from the side
  g.fillStyle = '#ffffff';
  g.beginPath(); g.moveTo(40, 120); g.lineTo(46, 94); g.quadraticCurveTo(52, 82, 66, 82); g.lineTo(108, 82); g.quadraticCurveTo(122, 82, 130, 94); g.lineTo(150, 100); g.quadraticCurveTo(162, 104, 162, 118); g.lineTo(162, 130); g.lineTo(40, 130); g.closePath(); g.fill();
  g.fillStyle = '#4fb8ee'; g.fillRect(62, 90, 24, 18); g.fillRect(92, 90, 24, 18);
  g.fillStyle = '#1b1033'; for (const x of [70, 134]) { g.beginPath(); g.arc(x, 132, 13, 0, Math.PI * 2); g.fill(); }
  g.fillStyle = '#ffffff'; g.fillRect(96, 66, 20, 6); // roof sensor
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '800 58px "Trebuchet MS", "Segoe UI", system-ui, sans-serif'; g.fillText('ROBOTAXI', 336, 84);
  g.font = '700 25px "Trebuchet MS", "Segoe UI", system-ui, sans-serif'; g.fillText('PICK-UP · DROP-OFF', 336, 138);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export function makeCloudTex() {
  const W = 512, H = 256, c = mk(W, H), g = c.getContext('2d'), id = g.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const n = tfbm(x / 64, y / 64, 8, 5, 91) * 0.62 + 0.38 * tfbm(x / 22, y / 22, 23, 3, 12);
    const v = Math.max(0, Math.min(1, (n - 0.42) * 2.4));
    const i = (y * W + x) * 4; id.data[i] = id.data[i + 1] = id.data[i + 2] = v * 255; id.data[i + 3] = 255;
  }
  g.putImageData(id, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

export function makeGlowTex(size = 64) {
  const c = mk(size, size), g = c.getContext('2d');
  const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.55)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.12)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c); return t;
}

export function makeGrassNoise() {
  const S = 128, c = mk(S, S), g = c.getContext('2d'), id = g.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const v = 205 + tfbm(x / 10, y / 10, 12, 3, 41) * 60 + (hash2(x, y, 6) - 0.5) * 18;
    const i = (y * S + x) * 4; id.data[i] = v * 0.97; id.data[i + 1] = v; id.data[i + 2] = v * 0.92; id.data[i + 3] = 255;
  }
  g.putImageData(id, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

// ---------------------------------------------------------------- signs
export const SIGN_STYLES = {
  shop: [['#fff3d6', '#5a3d9a'], ['#2e3a5c', '#ffd28a'], ['#e27a2c', '#fff7e6'], ['#5a3d9a', '#ffe9b0'], ['#2e7d8a', '#fffbe8'], ['#f3e1c4', '#7a3b1f']],
  bar: [['#2a1c14', '#f3c46a'], ['#1d2a22', '#f6e7b8']], pawn: [['#f2c230', '#201a10']], library: [['#efe4c8', '#3a2f55']],
  hotel: [['#2b1d44', '#f6c36a']], club: [['#0b0715', '#ff9a3c', true]], electronics: [['#0d2a33', '#6fe8ff', true]], police: [['#1d2a52', '#f4f6ff']],
  cafe: [['#f3e7d0', '#6a3b20'], ['#3a5a4a', '#fff4d8']], museum: [['#e8dcc4', '#2f3d5e']], shelter: [['#d8e8c8', '#3a5a2a']], gym: [['#222233', '#ffd24a']],
  apartment: [['#d9d2e6', '#3a2f55']], comedy: [['#1a0a2a', '#ffd23c', true]], startup: [['#1d4ed8', '#ffffff', true]], snake: [['#12231b', '#f2c24a', true]], cow: [['#2a0f46', '#ffe36e', true]], default: [['#f3e1c4', '#4a3470']],
};

/** Psychedelic Ice Cream's mascot: a purple cow head on a rainbow sunburst medallion with spiral eyes. */
export function drawCowLogo(g, cx, cy, r) {
  g.save();
  g.translate(cx, cy);
  g.beginPath(); g.arc(0, 0, r * 0.98, 0, Math.PI * 2); g.clip();
  const rays = ['#ff4fa3', '#ffb13b', '#ffe36e', '#5fe08a', '#4fc3ff', '#a46bff'];
  for (let i = 0; i < 18; i++) {
    g.fillStyle = rays[i % rays.length];
    g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, r, (i / 18) * Math.PI * 2, ((i + 1) / 18) * Math.PI * 2); g.closePath(); g.fill();
  }
  g.restore(); g.save(); g.translate(cx, cy);
  g.strokeStyle = '#ffe36e'; g.lineWidth = Math.max(1.2, r * 0.08); g.beginPath(); g.arc(0, 0, r * 0.96, 0, Math.PI * 2); g.stroke();
  const ink = '#2a0f46', purple = '#9b4dff', lilac = '#d7b4ff';
  g.lineWidth = Math.max(1, r * 0.05); g.strokeStyle = ink;
  // horns and ears
  g.fillStyle = '#fff4d6';
  for (const s of [-1, 1]) { g.beginPath(); g.moveTo(s * r * 0.24, -r * 0.42); g.quadraticCurveTo(s * r * 0.5, -r * 0.62, s * r * 0.44, -r * 0.84); g.quadraticCurveTo(s * r * 0.34, -r * 0.6, s * r * 0.14, -r * 0.48); g.closePath(); g.fill(); g.stroke(); }
  g.fillStyle = purple;
  for (const s of [-1, 1]) { g.beginPath(); g.ellipse(s * r * 0.56, -r * 0.3, r * 0.22, r * 0.1, s * -0.45, 0, Math.PI * 2); g.fill(); g.stroke(); }
  // head with a lilac patch
  g.beginPath(); g.ellipse(0, -r * 0.08, r * 0.38, r * 0.44, 0, 0, Math.PI * 2); g.fill(); g.stroke();
  g.fillStyle = lilac; g.beginPath(); g.ellipse(r * 0.14, -r * 0.3, r * 0.14, r * 0.11, 0.5, 0, Math.PI * 2); g.fill();
  // pink muzzle
  g.fillStyle = '#ff8fcf'; g.beginPath(); g.ellipse(0, r * 0.24, r * 0.3, r * 0.19, 0, 0, Math.PI * 2); g.fill(); g.stroke();
  g.fillStyle = ink; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(s * r * 0.11, r * 0.24, r * 0.04, r * 0.06, 0, 0, Math.PI * 2); g.fill(); }
  // spiral eyes
  for (const s of [-1, 1]) {
    const ex = s * r * 0.16, ey = -r * 0.12;
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(ex, ey, r * 0.1, 0, Math.PI * 2); g.fill(); g.stroke();
    g.beginPath(); for (let k = 0; k <= 24; k++) { const a = k * 0.55, rr = r * 0.085 * (k / 24); const px = ex + Math.cos(a) * rr, py = ey + Math.sin(a) * rr; k ? g.lineTo(px, py) : g.moveTo(px, py); }
    g.lineWidth = Math.max(0.8, r * 0.03); g.stroke(); g.lineWidth = Math.max(1, r * 0.05);
  }
  g.restore();
}

const SIGN_LOGOS = {
  snake: { draw: (g, x, y, r) => drawSnakeLogo(g, x, y, r), sub: 'NOODLE HOUSE', subColor: '#9ff0b8' },
  cow: { draw: (g, x, y, r) => drawCowLogo(g, x, y, r), sub: 'ICE CREAM', subColor: '#ff8fcf' },
};

export function drawSnakeLogo(g, cx, cy, r) {
  g.save();
  g.translate(cx, cy);
  // Subtle dark jade medallion backing
  g.fillStyle = '#0a1610';
  g.beginPath(); g.arc(0, 0, r * 0.96, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#f2c24a'; g.lineWidth = Math.max(1.2, r * 0.09); g.stroke();
  // Coiled emerald S-body
  g.strokeStyle = '#38c97a'; g.lineCap = 'round'; g.lineJoin = 'round';
  g.lineWidth = Math.max(2.2, r * 0.28);
  g.beginPath();
  g.moveTo(r * 0.42, r * 0.56);
  g.bezierCurveTo(-r * 0.65, r * 0.62, -r * 0.58, r * 0.05, r * 0.12, r * 0.06);
  g.bezierCurveTo(r * 0.68, r * 0.07, r * 0.48, -r * 0.46, -r * 0.06, -r * 0.34);
  g.stroke();
  // Gold belly highlight
  g.strokeStyle = '#9ff0b8'; g.lineWidth = Math.max(0.8, r * 0.08); g.stroke();
  // Head
  g.fillStyle = '#2db86b';
  g.beginPath(); g.ellipse(-r * 0.14, -r * 0.34, r * 0.25, r * 0.17, -0.2, 0, Math.PI * 2); g.fill();
  // Eye
  g.fillStyle = '#ffd94a';
  g.beginPath(); g.arc(-r * 0.18, -r * 0.38, Math.max(1, r * 0.065), 0, Math.PI * 2); g.fill();
  // Forked red tongue
  g.strokeStyle = '#ff4d4d'; g.lineWidth = Math.max(1, r * 0.07);
  g.beginPath();
  g.moveTo(-r * 0.36, -r * 0.31); g.lineTo(-r * 0.56, -r * 0.27);
  g.moveTo(-r * 0.56, -r * 0.27); g.lineTo(-r * 0.68, -r * 0.36);
  g.moveTo(-r * 0.56, -r * 0.27); g.lineTo(-r * 0.68, -r * 0.19);
  g.stroke();
  // Tiny 3-point gold king crown
  g.fillStyle = '#f5c842';
  g.beginPath();
  g.moveTo(-r * 0.26, -r * 0.49);
  g.lineTo(-r * 0.24, -r * 0.72);
  g.lineTo(-r * 0.14, -r * 0.58);
  g.lineTo(-r * 0.06, -r * 0.76);
  g.lineTo(r * 0.02, -r * 0.58);
  g.lineTo(r * 0.1, -r * 0.70);
  g.lineTo(r * 0.08, -r * 0.49);
  g.closePath();
  g.fill();
  g.restore();
}

export function drawSign(g, W, H, text, o = {}) {
  const bg = o.bg || '#f3e1c4', fg = o.fg || '#3a2f55', neon = !!o.neon;
  g.save();
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  g.strokeStyle = fg; g.lineWidth = Math.max(2, H * 0.06); g.strokeRect(g.lineWidth, g.lineWidth, W - g.lineWidth * 2, H - g.lineWidth * 2);
  const logo = SIGN_LOGOS[o.logo];
  if (logo) {
    const r = H * 0.38, lx = H * 0.56;
    logo.draw(g, lx, H * 0.5, r);
    const tx0 = lx + r + H * 0.14, tw = W - tx0 - H * 0.14, tcx = tx0 + tw / 2;
    let fs = H * 0.42; const font = n => `800 ${n}px "Trebuchet MS", "Segoe UI", system-ui, sans-serif`;
    g.font = font(fs);
    while (g.measureText(text).width > tw && fs > 8) { fs -= 1.5; g.font = font(fs); }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    if (neon) { g.shadowColor = fg; g.shadowBlur = H * 0.25; }
    g.fillStyle = fg; g.fillText(text, tcx, H * 0.4);
    g.shadowBlur = 0;
    g.fillStyle = logo.subColor; g.font = `700 ${Math.max(7, H * 0.22)}px "Trebuchet MS", system-ui, sans-serif`;
    g.fillText(logo.sub, tcx, H * 0.74);
    g.restore();
    return;
  }
  let fs = H * 0.62; const font = n => `800 ${n}px "Trebuchet MS", "Segoe UI", system-ui, sans-serif`;
  g.font = font(fs);
  while (g.measureText(text).width > W * 0.9 && fs > 8) { fs -= 2; g.font = font(fs); }
  g.textAlign = 'center'; g.textBaseline = 'middle';
  if (neon) { g.shadowColor = fg; g.shadowBlur = H * 0.35; }
  g.fillStyle = fg; g.fillText(text, W / 2, H / 2 + H * 0.04);
  g.restore();
}
export function makeSignTexture(text, opts = {}) {
  const W = opts.width || 512, H = opts.height || 96;
  const c = mk(W, H), g = c.getContext('2d');
  drawSign(g, W, H, text, opts);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export class SignAtlas {
  constructor(W = 2048, H = 2048, cw = 256, ch = 48) {
    this.W = W; this.H = H; this.cw = cw; this.ch = ch; this.cols = Math.floor(W / cw); this.rows = Math.floor(H / ch); this.n = 0;
    this.canvas = mk(W, H); this.g = this.canvas.getContext('2d'); this.g.fillStyle = '#888'; this.g.fillRect(0, 0, W, H);
    this.texture = new THREE.CanvasTexture(this.canvas); this.texture.colorSpace = THREE.SRGBColorSpace; this.texture.anisotropy = 4;
    this.cache = new Map();
  }
  add(text, style = 'default', seed = 0) {
    const key = text + '|' + style + '|' + seed;
    if (this.cache.has(key)) return this.cache.get(key);
    const slot = this.n++ % (this.cols * this.rows), cx = slot % this.cols, cy = Math.floor(slot / this.cols);
    const list = SIGN_STYLES[style] || SIGN_STYLES.default, st = list[Math.floor(hash2(seed | 0, text.length, 3) * list.length) % list.length];
    this.g.save(); this.g.translate(cx * this.cw, cy * this.ch);
    this.g.beginPath(); this.g.rect(0, 0, this.cw, this.ch); this.g.clip();
    drawSign(this.g, this.cw, this.ch, text, { bg: st[0], fg: st[1], neon: !!st[2], logo: SIGN_LOGOS[style] ? style : null });
    this.g.restore();
    this.texture.needsUpdate = true;
    const e = { u0: (cx * this.cw + 2) / this.W, u1: ((cx + 1) * this.cw - 2) / this.W, v1: 1 - (cy * this.ch + 2) / this.H, v0: 1 - ((cy + 1) * this.ch - 2) / this.H, neon: !!st[2] };
    this.cache.set(key, e); return e;
  }
}
