// Hayes Green Dog Shelter room geometry. Local coordinates: room centre at origin, entrance on the south wall (+z).
import * as THREE from 'three';

export const SHELTER = { w: 22, d: 28, wallH: 3.4, doorW: 3.2, yard: { x0: -4.5, x1: 9.5, z0: -11.5, z1: 4.2 }, priya: { x: 3.4, z: 9.7 } };

function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}
function paw(x, cx, cy, s, col) {
  x.fillStyle = col; x.beginPath(); x.ellipse(cx, cy + s * 0.25, s * 0.5, s * 0.42, 0, 0, 7); x.fill();
  for (const [dx, dy] of [[-0.55, -0.25], [-0.2, -0.65], [0.2, -0.65], [0.55, -0.25]]) { x.beginPath(); x.ellipse(cx + dx * s, cy + dy * s, s * 0.2, s * 0.26, 0, 0, 7); x.fill(); }
}
function signTex(text, sub) {
  return canvasTex(1024, 256, (x, w, h) => {
    x.fillStyle = '#2d6a4f'; x.beginPath(); x.roundRect ? x.roundRect(8, 8, w - 16, h - 16, 40) : x.rect(8, 8, w - 16, h - 16); x.fill();
    x.strokeStyle = '#ffe27a'; x.lineWidth = 8; x.stroke();
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#fbf3e6';
    let titleSize = 92;
    do { x.font = `800 ${titleSize}px "Segoe UI",system-ui,sans-serif`; } while (x.measureText(text).width > 760 && --titleSize > 36);
    x.fillText(text, w / 2 + 40, 100);
    let subSize = 46;
    do { x.font = `600 ${subSize}px "Segoe UI",system-ui,sans-serif`; } while (x.measureText(sub).width > 760 && --subSize > 18);
    x.fillStyle = '#ffe27a'; x.fillText(sub, w / 2 + 40, 187);
    paw(x, 110, 128, 56, '#ffb454');
  });
}

export function buildShelterRoom(models) {
  const g = new THREE.Group(); g.name = 'dog_shelter';
  const R = SHELTER, hw = R.w / 2, hd = R.d / 2, H = R.wallH, colliders = [];
  const add = (o, x, y, z, ry = 0) => { o.position.set(x, y, z); o.rotation.y = ry; g.add(o); return o; };
  const furn = (kind, x, z, ry = 0, col = null) => {
    const f = models.makeFurniture(kind); add(f, x, 0, z, ry);
    if (col) colliders.push({ x, z, w: col[0], d: col[1], rot: ry });
    return f;
  };
  const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });

  // floor: warm planks + mowing-stripe turf play yard
  const floorTex = canvasTex(256, 256, (x, w, h) => {
    x.fillStyle = '#9b7a55'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#8e6e4b' : '#a58460'; x.fillRect(0, i * 32, w, 30); x.fillStyle = 'rgba(0,0,0,.12)'; x.fillRect(0, i * 32 + 30, w, 2); }
  }, [R.w / 4, R.d / 4]);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(R.w, R.d), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.8, emissive: 0x3a2a1a, emissiveIntensity: 0.35 }));
  floor.rotation.x = -Math.PI / 2; g.add(floor);
  const Y = R.yard, yw = Y.x1 - Y.x0, yd = Y.z1 - Y.z0;
  const turfTex = canvasTex(256, 256, (x, w, h) => {
    for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#5fa04a' : '#6cb356'; x.fillRect(i * 32, 0, 32, h); }
    for (let i = 0; i < 1400; i++) { x.fillStyle = `rgba(${40 + Math.random() * 60},${110 + Math.random() * 80},${40},.22)`; x.fillRect(Math.random() * w, Math.random() * h, 2, 3); }
  }, [yw / 3, yd / 3]);
  const turf = new THREE.Mesh(new THREE.PlaneGeometry(yw, yd), new THREE.MeshStandardMaterial({ map: turfTex, roughness: 0.95, emissive: 0x1d3a18, emissiveIntensity: 0.4 }));
  turf.rotation.x = -Math.PI / 2; add(turf, (Y.x0 + Y.x1) / 2, 0.02, (Y.z0 + Y.z1) / 2); turf.rotation.x = -Math.PI / 2;

  // walls (inward facing)
  const wallMat = std(0xd8cbb0, { emissive: 0x6a5a40, emissiveIntensity: 0.4 }), wainMat = std(0x5b8f66, { emissive: 0x1e3a28, emissiveIntensity: 0.4 });
  const wall = (w, h, x, y, z, ry, mat = wallMat) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); return add(m, x, y, z, ry); };
  const dw = R.doorW, seg = (R.w - dw) / 2;
  const walls = [[R.w, 0, -hd, 0], [R.d, -hw, 0, Math.PI / 2], [R.d, hw, 0, -Math.PI / 2]];
  for (const [w, x, z, ry] of walls) { wall(w, H, x, H / 2, z, ry); wall(w, 1.1, x + Math.sin(ry) * 0.01, 0.55, z + Math.cos(ry) * 0.01, ry, wainMat); }
  for (const sx of [-1, 1]) { const cx = sx * (dw / 2 + seg / 2); wall(seg, H, cx, H / 2, hd, Math.PI); wall(seg, 1.1, cx, 0.55, hd - 0.01, Math.PI, wainMat); }
  wall(dw, H - 2.7, 0, 2.7 + (H - 2.7) / 2, hd, Math.PI);
  const trimMat = std(0xfbf3e6);
  for (const sx of [-1, 1]) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.7, 0.14), trimMat); add(m, sx * dw / 2, 1.35, hd - 0.07); }
  add(new THREE.Mesh(new THREE.BoxGeometry(dw + 0.14, 0.14, 0.14), trimMat), 0, 2.7, hd - 0.07);
  // baseboards / crown
  for (const [w, x, z, ry] of walls) add(new THREE.Mesh(new THREE.BoxGeometry(w, 0.1, 0.06), trimMat), x + Math.sin(ry) * 0.03, 1.12, z + Math.cos(ry) * 0.03, ry);

  // windows on the east wall (soft blue light) + sign over reception
  const winMat = new THREE.MeshBasicMaterial({ color: 0xbfe3f2, toneMapped: false });
  for (const z of [-8, -2, 4]) { const w = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.5), winMat); add(w, hw - 0.03, 1.9, z, -Math.PI / 2); const f = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.6, 2.3), trimMat); add(f, hw - 0.03, 1.9, z); }
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 0.725), new THREE.MeshBasicMaterial({ map: signTex('HAYES GREEN', 'DOG SHELTER · VOLUNTEERS WELCOME'), transparent: true, toneMapped: false }));
  add(sign, 0, 3.05, hd - 0.1, Math.PI);
  const sign2 = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.9), new THREE.MeshBasicMaterial({ map: signTex('PLAY YARD', 'be gentle · wag often'), transparent: true, toneMapped: false }));
  add(sign2, 2.5, 2.2, -hd + 0.05, 0);

  // ---- kennel runs along the west wall ---------------------------------------------------------------------------
  const kennels = [];
  const barGeo = new THREE.CylinderGeometry(0.014, 0.014, 1.5, 5);
  const runs = 6, runD = 2.5, rz0 = -12 + runD / 2, depth = 2.6;
  const bars = new THREE.InstancedMesh(barGeo, std(0x9aa3b0, { metalness: 0.7, roughness: 0.4 }), runs * 22);
  const mtx = new THREE.Matrix4(); let bi = 0;
  const padMat = std(0x3a3345), blanketCols = [0xb9a3e3, 0xffb454, 0x9ad94a, 0x8fb3d9, 0xff8a2b, 0xe9d8a6];
  for (let r = 0; r < runs; r++) {
    const cz = rz0 + r * runD, cx = -hw + depth / 2 + 0.05;
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(depth, runD - 0.1), padMat); pad.rotation.x = -Math.PI / 2; add(pad, cx, 0.015, cz); pad.rotation.x = -Math.PI / 2;
    const bl = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.6, 0.12, 14), std(blanketCols[r])); add(bl, cx - 0.5, 0.07, cz + 0.2);
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.1, 0.07, 10), std(0xc0c4cc, { metalness: 0.8, roughness: 0.3 })); add(bowl, cx + 0.5, 0.04, cz - 0.6);
    for (let k = 0; k < 22; k++) { mtx.makeTranslation(-hw + depth + 0.05, 0.85, cz - runD / 2 + 0.05 + k * ((runD - 0.1) / 21)); bars.setMatrixAt(bi++, mtx); }
    if (r > 0) { const div = new THREE.Mesh(new THREE.BoxGeometry(depth, 1.2, 0.05), std(0x4a5b6a)); add(div, cx, 0.6, cz - runD / 2); }
    const card = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.32), std(0xfbf3e6, { emissive: 0x806040, emissiveIntensity: 0.4 })); add(card, -hw + depth + 0.07, 1.45, cz, Math.PI / 2);
    kennels.push({ x: cx - 0.45, z: cz + 0.15 });
  }
  g.add(bars);
  for (const y of [0.05, 1.55]) add(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, runs * runD), std(0x9aa3b0, { metalness: 0.7 })), -hw + depth + 0.05, y, rz0 + (runs - 1) * runD / 2);
  add(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, runs * runD), std(0x9aa3b0, { metalness: 0.7 })), -hw + depth + 0.05, 0.85, rz0 + (runs - 1) * runD / 2);
  colliders.push({ x: -hw + depth + 0.05, z: rz0 + (runs - 1) * runD / 2, w: 0.25, d: runs * runD, rot: 0 });
  colliders.push({ x: -hw + depth / 2, z: rz0 + (runs - 1) * runD / 2, w: depth - 0.2, d: runs * runD, rot: 0 }); // kennel interiors are display-only

  // ---- play-yard fence with a gate on the south side -------------------------------------------------------------
  const fenceMat = std(0xfbf3e6, { emissive: 0x403830, emissiveIntensity: 0.3 });
  const rail = (len, x, z, ry, solid = true) => {
    const post = (px, pz) => add(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.0, 6), fenceMat), px, 0.5, pz);
    const dx = Math.cos(ry), dz = -Math.sin(ry);
    for (let i = 0; i <= Math.round(len / 1.5); i++) post(x + dx * (-len / 2 + i * len / Math.round(len / 1.5)), z + dz * (-len / 2 + i * len / Math.round(len / 1.5)));
    for (const y of [0.4, 0.85]) add(new THREE.Mesh(new THREE.BoxGeometry(len, 0.05, 0.05), fenceMat), x, y, z, ry);
    if (solid) colliders.push({ x, z, w: ry ? 0.2 : len, d: ry ? len : 0.2, rot: 0 });
  };
  const ycx = (Y.x0 + Y.x1) / 2, ycz = (Y.z0 + Y.z1) / 2;
  rail(yw, ycx, Y.z0, 0); rail(yd, Y.x0, ycz, Math.PI / 2); rail(yd, Y.x1, ycz, Math.PI / 2);
  const gateGap = 3.4, sl = (yw - gateGap) / 2 - 0.5;
  rail(sl, Y.x0 + sl / 2, Y.z1, 0); rail(sl, Y.x1 - sl / 2, Y.z1, 0);

  // ---- agility toys + beds ----------------------------------------------------------------------------------------
  const tunnel = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 3, 14, 1, true, -Math.PI / 2, Math.PI), std(0xff8a2b, { side: THREE.DoubleSide, emissive: 0x602a08, emissiveIntensity: 0.3 }));
  tunnel.rotation.x = -Math.PI / 2; add(tunnel, 6.5, 0.02, -8.8);
  colliders.push({ x: 6.5, z: -8.8, w: 1.5, d: 3.1, rot: 0 });
  const cone = (x, z, c) => add(new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.5, 10), std(c, { emissive: c, emissiveIntensity: 0.25 })), x, 0.27, z);
  for (let i = 0; i < 5; i++) cone(-2.5 + i * 1.1, -4.6, i % 2 ? 0xff8a2b : 0xb9a3e3);
  const hoopStand = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.05, 6, 20), std(0x9ad94a)); add(hoopStand, 0.8, 0.7, -9.3);
  add(new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.7, 6), std(0x9ad94a)), 0.8 - 0.55, 0.35, -9.3);
  add(new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.7, 6), std(0x9ad94a)), 0.8 + 0.55, 0.35, -9.3);
  const seesaw = new THREE.Group(); const plank = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.06, 0.5), std(0xb08050)); plank.rotation.z = 0.12; plank.position.y = 0.3; seesaw.add(plank);
  const fulc = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.5, 8), std(0x7a2f8f)); fulc.rotation.x = Math.PI / 2; fulc.position.y = 0.2; seesaw.add(fulc); add(seesaw, -1.2, 0, -9.4);
  const ballCols = [0xc8f060, 0xff8a2b, 0xb9a3e3, 0xffe27a];
  const balls = [];
  for (let i = 0; i < 6; i++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), std(ballCols[i % 4], { emissive: ballCols[i % 4], emissiveIntensity: 0.25 })); add(b, -3 + (i * 2.3) % 11, 0.1, -7 + ((i * 3.1) % 6)); balls.push(b); }
  const bed = (x, z, c) => { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.7, 0.2, 14), std(c)); add(b, x, 0.12, z); const pl = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.06, 14), std(0xfbf3e6)); add(pl, x, 0.23, z); };
  bed(8.5, -10.4, 0xb9a3e3); bed(-3.4, 2.4, 0xffb454); bed(8.8, 2.8, 0x8fb3d9);
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.15, 0.1, 10), std(0x4fc3ff, { metalness: 0.5 })); add(bowl, 9.0, 0.07, -1.0);

  // ---- reception, lobby, decor ----------------------------------------------------------------------------------------
  furn('counter', R.priya.x - 1.0, R.priya.z + 0.95, 0, [2.2, 0.8]); furn('counter', R.priya.x + 1.1, R.priya.z + 0.95, 0, [2.2, 0.8]);
  furn('shelf', 7.8, 12.4, Math.PI, [1.3, 0.5]); furn('shelf', 9.4, 12.4, Math.PI, [1.3, 0.5]);
  furn('bookshelf', hw - 0.4, 8.2, -Math.PI / 2, [0.5, 1.1]);
  furn('sofa', -6.5, 11.8, 0, [2.2, 1.0]); furn('table', -3.6, 11.6, 0, [1.6, 1.0]); furn('chair', -3.6, 12.9, Math.PI);
  furn('rug', -5.2, 10.8, 0); furn('plant', -hw + 0.8, 13.0, 0, [0.5, 0.5]); furn('plant', hw - 0.9, 5.8, 0, [0.5, 0.5]); furn('lamp', -9.2, 8.7, 0, [0.4, 0.4]);
  furn('lamp', hw - 0.8, -11.8, 0, [0.4, 0.4]); furn('dog_crate', 9.4, -12.3, Math.PI, [1.0, 0.7]); furn('dog_crate', 9.4, 7.0, -Math.PI / 2, [0.7, 1.0]);
  furn('poster', -hw + 0.06, 9.8, Math.PI / 2).position.y = 1.3; furn('poster', -3.2, hd - 0.06, Math.PI).position.y = 1.3; furn('poster', hw - 0.06, 11.4, -Math.PI / 2).position.y = 1.3;
  // adoption board
  const board = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.3), new THREE.MeshBasicMaterial({ map: canvasTex(256, 128, (x, w, h) => {
    x.fillStyle = '#8b6b45'; x.fillRect(0, 0, w, h);
    const cols = ['#ffe27a', '#b9a3e3', '#ffb454', '#9ad94a', '#8fb3d9'];
    for (let i = 0; i < 9; i++) { x.fillStyle = cols[i % 5]; x.fillRect(10 + (i % 5) * 48, 12 + ((i / 5) | 0) * 58, 40, 46); paw(x, 30 + (i % 5) * 48, 38 + ((i / 5) | 0) * 58, 10, '#5b3a2a'); }
  }), toneMapped: false })); add(board, 4.6, 1.8, -hd + 0.05, 0);

  // warm static lights handed to the interiors rig
  const lights = [{ x: 2, z: 5, y: 3, color: 0xffd9a0, intensity: 16, distance: 16 }, { x: 2.5, z: -7, y: 3, color: 0xfff0d0, intensity: 14, distance: 15 }, { x: -9, z: -4, y: 2.8, color: 0xffd9a0, intensity: 8, distance: 10 }];
  const mood = { bg: 0x1a1230, fogNear: 34, fogFar: 100, hemiSky: 0xffe9c8, hemiGround: 0x5a4a3a, hemiI: 1.15, dirColor: 0xffe0b0, dirI: 0.9 };
  return {
    group: g, colliders, kennels, yard: Y, balls, lights, mood,
    dispose() { g.traverse(o => { if (o.isMesh && o.material && o.material.map && o.material.map.isCanvasTexture) o.material.map.dispose(); }); },
  };
}
