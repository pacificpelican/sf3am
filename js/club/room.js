// Foundation Nightclub room geometry + light show (no audio, no gameplay). Local coordinates: room centre at origin,
// +z toward the entrance (south), stage + DJ booth at the north end (z<0).
import * as THREE from 'three';

export const ROOM = { w: 24, d: 38, wallH: 4.2, stageZ: -12, doorZ: 19, floor: { x: 0, z: -1, w: 14, d: 13 } };
const PAL = [0x8a3cff, 0xff8a2b, 0x9ad94a, 0x4fc3ff, 0xff3cac];
const FLOOR_GLOW = [0x4a1fb8, 0x2a4ab0, 0x8a2a80];
const CELL = 8, PX = 32;

function canvasTex(w, h, filter = THREE.LinearFilter) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = filter; t.minFilter = filter; t.generateMipmaps = false;
  return { c, ctx: c.getContext('2d'), tex: t };
}
const hex = n => '#' + n.toString(16).padStart(6, '0');

function signTexture(text, color, sub) {
  const { c, ctx, tex } = canvasTex(1024, 256);
  ctx.clearRect(0, 0, 1024, 256);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '800 150px "Segoe UI", system-ui, sans-serif';
  ctx.shadowColor = color; ctx.shadowBlur = 40; ctx.fillStyle = color; ctx.fillText(text, 512, 112);
  ctx.shadowBlur = 14; ctx.fillStyle = '#fff'; ctx.fillText(text, 512, 112);
  if (sub) { ctx.font = '600 44px "Segoe UI", system-ui, sans-serif'; ctx.shadowBlur = 16; ctx.fillStyle = color; ctx.fillText(sub, 512, 212); }
  tex.needsUpdate = true; return tex;
}

export function buildClubRoom(models) {
  const g = new THREE.Group(); g.name = 'foundation_club';
  const R = ROOM, hw = R.w / 2, hd = R.d / 2;
  const colliders = [];
  const add = (o, x, y, z, ry = 0) => { o.position.set(x, y, z); o.rotation.y = ry; g.add(o); return o; };
  const furn = (kind, x, z, ry = 0, col = null) => {
    const f = models.makeFurniture(kind); add(f, x, 0, z, ry);
    if (col) colliders.push({ x, z, w: col[0], d: col[1], rot: ry });
    return f;
  };

  // ---- floor & walls (walls face inward so the dollhouse camera sees through them from outside)
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x2a1a48, roughness: 0.55, metalness: 0.1, emissive: 0x1a0c36, emissiveIntensity: 1 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(R.w, R.d), floorMat); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; g.add(floor);
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x1b0f32, roughness: 0.85, emissive: 0x1a0c33, emissiveIntensity: 0.9 });
  const wall = (w, h, x, y, z, ry) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), wallMat); return add(m, x, y, z, ry); };
  const H = R.wallH;
  wall(R.w, H, 0, H / 2, -hd, 0);
  wall(R.d, H, -hw, H / 2, 0, Math.PI / 2);
  wall(R.d, H, hw, H / 2, 0, -Math.PI / 2);
  const doorW = 3.4, seg = (R.w - doorW) / 2;
  wall(seg, H, -(doorW / 2 + seg / 2), H / 2, hd, Math.PI);
  wall(seg, H, (doorW / 2 + seg / 2), H / 2, hd, Math.PI);
  wall(doorW, H - 3.0, 0, 3.0 + (H - 3.0) / 2, hd, Math.PI);

  // neon trim (colour animated)
  const trimMats = PAL.map(c => new THREE.MeshBasicMaterial({ color: c }));
  const trim = (len, x, y, z, ry, mi) => { const m = new THREE.Mesh(new THREE.BoxGeometry(len, 0.07, 0.07), trimMats[mi]); return add(m, x, y, z, ry); };
  trim(R.w, 0, 0.25, -hd + 0.05, 0, 0); trim(R.w, 0, H - 0.2, -hd + 0.05, 0, 1);
  trim(R.d, -hw + 0.05, 0.25, 0, Math.PI / 2, 3); trim(R.d, -hw + 0.05, H - 0.2, 0, Math.PI / 2, 2);
  trim(R.d, hw - 0.05, 0.25, 0, Math.PI / 2, 3); trim(R.d, hw - 0.05, H - 0.2, 0, Math.PI / 2, 2);
  for (const sx of [-1, 1]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.12, 3.1, 0.12), trimMats[4]); add(m, sx * (doorW / 2), 1.55, hd - 0.06);
  }
  const lint = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.12, 0.12, 0.12), trimMats[4]); add(lint, 0, 3.05, hd - 0.06);

  // ---- LED wall behind the DJ (spectrum)
  const led = canvasTex(256, 96, THREE.NearestFilter);
  const ledMat = new THREE.MeshBasicMaterial({ map: led.tex, toneMapped: false });
  const ledPlane = new THREE.Mesh(new THREE.PlaneGeometry(13, 4.2), ledMat); add(ledPlane, 0, 2.7, -hd + 0.04);
  const ledFrame = new THREE.Mesh(new THREE.BoxGeometry(13.3, 4.5, 0.08), new THREE.MeshStandardMaterial({ color: 0x0b0614, roughness: 0.5 })); add(ledFrame, 0, 2.7, -hd + 0.0);
  const signs = [];
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 1.8), new THREE.MeshBasicMaterial({ map: signTexture('FOUNDATION', '#ff8a2b', 'N I G H T C L U B'), transparent: true, toneMapped: false, depthWrite: false }));
  add(sign, 0, H - 0.05 - 0.8, -hd + 0.09); sign.position.y = 3.9; sign.scale.setScalar(0.82); signs.push(sign);
  const sign2 = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 1.15), new THREE.MeshBasicMaterial({ map: signTexture('EXIT', '#9ad94a'), transparent: true, toneMapped: false, depthWrite: false }));
  add(sign2, 0, 3.7, hd - 0.1, Math.PI);
  const sign3 = new THREE.Mesh(new THREE.PlaneGeometry(5, 1.25), new THREE.MeshBasicMaterial({ map: signTexture('BAR', '#4fc3ff'), transparent: true, toneMapped: false, depthWrite: false }));
  add(sign3, hw - 0.1, 3.5, -1, -Math.PI / 2);

  // ---- dance floor (8x8 canvas grid)
  const fl = canvasTex(CELL * PX, CELL * PX, THREE.LinearFilter);
  const flMat = new THREE.MeshBasicMaterial({ map: fl.tex, toneMapped: false });
  const dance = new THREE.Mesh(new THREE.PlaneGeometry(R.floor.w, R.floor.d), flMat); dance.rotation.x = -Math.PI / 2; add(dance, R.floor.x, 0.025, R.floor.z, 0); dance.rotation.x = -Math.PI / 2;
  const border = new THREE.Mesh(new THREE.PlaneGeometry(R.floor.w + 0.5, R.floor.d + 0.5), new THREE.MeshBasicMaterial({ color: 0x07030f })); border.rotation.x = -Math.PI / 2; add(border, R.floor.x, 0.012, R.floor.z); border.rotation.x = -Math.PI / 2;
  // stage dais (flat decal) + LED front strip
  const stage = new THREE.Mesh(new THREE.PlaneGeometry(17, 7.2), new THREE.MeshStandardMaterial({ color: 0x26123f, roughness: 0.35, metalness: 0.4 })); stage.rotation.x = -Math.PI / 2; add(stage, 0, 0.02, -15.4); stage.rotation.x = -Math.PI / 2;
  const stageStrip = new THREE.Mesh(new THREE.BoxGeometry(17, 0.06, 0.08), trimMats[0]); add(stageStrip, 0, 0.06, -11.8);

  // ---- DJ booth
  const booth = furn('dj_booth', 0, R.stageZ, 0);
  colliders.push({ x: 0, z: R.stageZ, w: 2.7, d: 1.1, rot: 0 });
  for (const sx of [-1, 1]) { // monitor wedges + speaker stacks
    const sp = new THREE.Group();
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.5, 3.0, 1.2), new THREE.MeshStandardMaterial({ color: 0x0e0816, roughness: 0.7 })); cab.position.y = 1.5; sp.add(cab);
    sp.userData.woofers = [];
    for (const [y, r] of [[0.95, 0.5], [2.1, 0.38]]) {
      const w = new THREE.Mesh(new THREE.CircleGeometry(r, 20), new THREE.MeshBasicMaterial({ color: 0x2c1b44 })); w.position.set(0, y, 0.61); sp.add(w); sp.userData.woofers.push(w);
      const ring = new THREE.Mesh(new THREE.RingGeometry(r, r + 0.05, 20), trimMats[1]); ring.position.set(0, y, 0.615); sp.add(ring);
    }
    add(sp, sx * 8.6, 0, -17.6); sp.rotation.y = sx * 0.2; g.userData.speakers = (g.userData.speakers || []).concat(sp);
    colliders.push({ x: sx * 8.6, z: -17.6, w: 1.6, d: 1.3, rot: 0 });
  }

  // ---- truss, lasers, moving heads, mirror ball
  const trussMat = new THREE.MeshStandardMaterial({ color: 0x2c2c3a, roughness: 0.5, metalness: 0.7 });
  const truss = [];
  for (const z of [-7, -1, 5]) { const m = new THREE.Mesh(new THREE.BoxGeometry(R.w - 1, 0.14, 0.14), trussMat); add(m, 0, 5.4, z); truss.push(m); }
  for (const x of [-7, 7]) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 14), trussMat); add(m, x, 5.4, -1); }
  const lasers = [];
  const beamGeo = new THREE.CylinderGeometry(0.018, 0.018, 1, 4, 1, true); beamGeo.translate(0, 0.5, 0);
  for (let i = 0; i < 12; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: PAL[[2, 3, 4, 2][i % 4]], transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const m = new THREE.Mesh(beamGeo, mat); m.scale.y = 15;
    const x = -9 + (i % 6) * 3.6, z = i < 6 ? -7 : 5;
    m.position.set(x, 5.3, z); m.userData = { ph: i * 0.9, sp: 0.6 + (i % 3) * 0.25, base: Math.atan2(x, 1) * 0.2 };
    g.add(m); lasers.push(m);
  }
  const coneGeo = new THREE.ConeGeometry(1.5, 9, 18, 1, true); coneGeo.translate(0, -4.5, 0);
  const cones = [];
  for (let i = 0; i < 6; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: PAL[i % 5], transparent: true, opacity: 0.09, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    const m = new THREE.Mesh(coneGeo, mat); m.position.set(-8 + i * 3.2, 5.3, i % 2 ? -1 : -6); m.userData = { ph: i * 1.3 };
    g.add(m); cones.push(m);
    const fx = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.12, 0.3, 8), trussMat); fx.position.set(m.position.x, 5.25, m.position.z); g.add(fx);
  }
  const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.62, 1), new THREE.MeshStandardMaterial({ color: 0xe8e8ff, metalness: 1, roughness: 0.15, flatShading: true, emissive: 0x6a5aa0, emissiveIntensity: 0.6 }));
  add(ball, 0, 4.2, -1);
  const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 1.2, 4), trussMat); add(wire, 0, 4.9, -1);
  // sparkles that orbit the ball (additive quads)
  const sparkGeo = new THREE.PlaneGeometry(0.28, 0.28);
  const sparkles = [];
  for (let i = 0; i < 30; i++) {
    const m = new THREE.Mesh(sparkGeo, new THREE.MeshBasicMaterial({ color: PAL[i % 5], transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    m.userData = { a: Math.random() * 6.28, r: 3 + Math.random() * 7, h: 0.4 + Math.random() * 3.5, s: 0.2 + Math.random() * 0.6 };
    g.add(m); sparkles.push(m);
  }

  // ---- bar (east wall)
  for (let i = 0; i < 3; i++) furn('counter', hw - 1.8, -4.4 + i * 2.1, -Math.PI / 2);
  colliders.push({ x: hw - 1.8, z: -1.6, w: 1.0, d: 6.8, rot: 0 });
  furn('shelf', hw - 0.45, -4, -Math.PI / 2); furn('shelf', hw - 0.45, -1.8, -Math.PI / 2); furn('shelf', hw - 0.45, 0.4, -Math.PI / 2);
  colliders.push({ x: hw - 0.45, z: -1.8, w: 0.5, d: 6.8, rot: 0 });
  for (let i = 0; i < 5; i++) furn('barstool', hw - 3.0, -4.2 + i * 1.6, 0);
  const fridge = furn('fridge', hw - 0.7, 3.4, -Math.PI / 2); colliders.push({ x: hw - 0.7, z: 3.4, w: 0.8, d: 0.8, rot: 0 }); fridge.visible = true;

  // ---- lounge (west wall)
  furn('sofa', -hw + 1.3, -3.5, Math.PI / 2, [1.1, 2.1]); furn('sofa', -hw + 1.3, 3.5, Math.PI / 2, [1.1, 2.1]);
  furn('table', -hw + 3.1, 0, 0, [1.5, 0.95]); furn('chair', -hw + 3.6, -3.2, -Math.PI / 2); furn('chair', -hw + 3.6, 3.2, -Math.PI / 2);
  furn('plant', -hw + 0.8, -8.5, 0, [0.5, 0.5]); furn('plant', hw - 0.8, 10.5, 0, [0.5, 0.5]); furn('plant', -hw + 0.8, 10.5, 0, [0.5, 0.5]);
  furn('lamp', -hw + 0.7, 0.2, 0, [0.4, 0.4]);
  furn('rug', -hw + 3.0, 0, 0);

  // ---- entrance: coat check, rope line, posters
  furn('counter', -hw + 1.2, 14.8, Math.PI / 2, [1.0, 2.2]);
  furn('counter', hw - 2.6, 14.6, Math.PI, [2.2, 1.0]);
  const rope = (x) => {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 1.0, 8), new THREE.MeshStandardMaterial({ color: 0xc8a040, metalness: 0.8, roughness: 0.3 })); add(p, x, 0.5, 11.4);
    const t = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshStandardMaterial({ color: 0xc8a040, metalness: 0.8, roughness: 0.3 })); add(t, x, 1.05, 11.4);
  };
  [-6, -3.4, 3.4, 6].forEach(rope);
  for (const [a, b] of [[-6, -3.4], [3.4, 6]]) {
    const r = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, Math.abs(b - a), 5), new THREE.MeshStandardMaterial({ color: 0xe5322d, roughness: 0.8 }));
    r.rotation.z = Math.PI / 2; add(r, (a + b) / 2, 0.95, 11.4); r.rotation.z = Math.PI / 2;
  }
  furn('poster', -hw + 0.06, 9, Math.PI / 2).position.y = 1.2; furn('poster', -hw + 0.06, -9, Math.PI / 2).position.y = 1.2;
  furn('poster', hw - 0.06, 9, -Math.PI / 2).position.y = 1.2; furn('poster', -5.5, hd - 0.06, Math.PI).position.y = 1.2; furn('poster', 5.5, hd - 0.06, Math.PI).position.y = 1.2;

  // ---- static coloured lights handed to the interiors rig + a dark club mood; the beat is shown by pulsing wall/floor glow
  const lights = [
    { x: -6, z: -1, y: 4.4, color: 0x8a3cff, intensity: 38, distance: 18 }, { x: 6, z: -1, y: 4.4, color: 0xff8a2b, intensity: 34, distance: 18 },
    { x: 0, z: -13, y: 3.8, color: 0xff3cac, intensity: 30, distance: 14 }, { x: 0, z: 13.5, y: 3.4, color: 0xb58cff, intensity: 30, distance: 16 },
  ];
  const mood = { bg: 0x07030f, fogNear: 38, fogFar: 110, hemiSky: 0xa88ae0, hemiGround: 0x3a2060, hemiI: 1.55, dirColor: 0xd9c9f5, dirI: 0.9 };

  // ---- per-frame show --------------------------------------------------------------------------------------------
  const col = new THREE.Color(), tmpC = new THREE.Color();
  let fT = 0, flashT = 0, cellBeat = 0;
  const bars = new Float32Array(32);
  const api = {
    group: g, colliders, booth, lights, mood,
    // S = {t, pulse 0..1, bass 0..1, mood 0..1, phase, buildProg, flash 0..1, beatN, fbuf, hue}
    update(dt, S) {
      fT -= dt;
      const act = 0.35 + S.mood * 0.65;
      // trim colours cycle slowly through the palette
      for (let i = 0; i < trimMats.length; i++) trimMats[i].color.setHex(PAL[(i + S.beatN) % 5]).multiplyScalar(0.55 + S.pulse * 0.6 + (S.phase === 'drop' ? 0.3 : 0));
      const gl = S.on ? 0.1 + 0.28 * S.pulse * act + S.flash * 0.5 : 0.04;
      wallMat.emissive.setHex(PAL[S.beatN % 5]).multiplyScalar(gl * 0.5); floorMat.emissive.setHex(FLOOR_GLOW[S.beatN % 3]).multiplyScalar(0.22 + gl * 0.3);
      ball.rotation.y += dt * (0.5 + act); ball.material.emissiveIntensity = 0.4 + S.pulse * 1.2;
      // lasers / cones sweep faster as the crowd heats up
      const sp = 0.6 + act * 1.6 + (S.phase === 'build' ? S.buildProg * 2 : 0);
      for (let i = 0; i < lasers.length; i++) {
        const m = lasers[i], u = m.userData; u.ph += dt * u.sp * sp;
        m.rotation.set(Math.PI + Math.sin(u.ph) * 0.6, 0, Math.cos(u.ph * 0.8 + i) * 0.7 + u.base);
        m.material.opacity = S.on ? (S.phase === 'build' && S.buildProg > 0.7 && ((S.t * 16) | 0) % 2 ? 0.1 : 0.25 + 0.4 * act * (0.5 + S.pulse * 0.5)) : 0;
        m.visible = S.on;
      }
      for (let i = 0; i < cones.length; i++) {
        const m = cones[i], u = m.userData; u.ph += dt * 0.5 * sp;
        m.rotation.set(Math.sin(u.ph) * 0.5, 0, Math.cos(u.ph * 1.2) * 0.5);
        m.material.opacity = S.on ? 0.04 + 0.07 * act + S.pulse * 0.05 : 0; m.visible = S.on;
        m.material.color.setHex(PAL[(S.beatN + i) % 5]);
      }
      for (let i = 0; i < sparkles.length; i++) {
        const m = sparkles[i], u = m.userData; u.a += dt * u.s * (0.4 + act);
        m.position.set(Math.cos(u.a) * u.r, u.h + Math.sin(S.t * 2 + i) * 0.2, -1 + Math.sin(u.a) * u.r * 0.9);
        m.material.opacity = S.on ? Math.max(0, Math.sin(S.t * 3 + i * 2) * 0.5) * act : 0; m.lookAt(S.cam);
      }
      // speaker woofers thump
      const sps = g.userData.speakers || [];
      for (const s of sps) for (const w of s.userData.woofers) w.scale.setScalar(1 + S.bass * 0.2 + S.pulse * 0.12);
      // dance floor + LED wall at ~14 Hz
      if (fT <= 0) {
        fT = 1 / 14;
        const x = fl.ctx;
        x.fillStyle = '#05020c'; x.fillRect(0, 0, CELL * PX, CELL * PX);
        if (S.beatChanged) cellBeat++;
        const t = S.t;
        for (let j = 0; j < CELL; j++) for (let i = 0; i < CELL; i++) {
          const v = S.on ? 0.5 + 0.5 * Math.sin(t * 2.4 * sp * 0.6 + i * 0.8 + j * 0.55 + (S.beatN % 2) * 1.6) : 0.1;
          const lit = Math.min(1, (0.15 + v * 0.85) * (0.35 + act * 0.75) + S.pulse * 0.25 + S.flash * 0.8);
          const ci = (i + j + cellBeat + (S.phase === 'drop' ? (t * 6) | 0 : 0)) % 5;
          col.setHex(PAL[ci]); col.multiplyScalar(lit);
          if (S.flash > 0.05) col.lerp(tmpC.setRGB(1, 1, 1), S.flash * 0.7);
          x.fillStyle = `rgb(${(col.r * 255) | 0},${(col.g * 255) | 0},${(col.b * 255) | 0})`;
          x.fillRect(i * PX + 2, j * PX + 2, PX - 4, PX - 4);
        }
        fl.tex.needsUpdate = true;
        // LED wall: equaliser bars with a mirrored glow
        const lx = led.ctx, W = 256, Hh = 96;
        lx.fillStyle = 'rgba(8,3,18,1)'; lx.fillRect(0, 0, W, Hh);
        const nb = 32, bw = W / nb;
        for (let i = 0; i < nb; i++) {
          const f = S.fbuf ? S.fbuf[Math.min(60, (i * 1.7) | 0)] / 255 : 0;
          const target = S.on ? Math.min(1, 0.12 + f * 0.9 + S.pulse * 0.2 * (1 - i / nb) + 0.08 * Math.sin(t * 3 + i)) : 0.05;
          bars[i] += (target - bars[i]) * 0.5;
          const h = bars[i] * Hh * 0.9;
          const c = PAL[(i + S.beatN) % 5]; lx.fillStyle = hex(c); lx.fillRect(i * bw + 1, Hh - h, bw - 2, h);
          lx.globalAlpha = 0.25; lx.fillRect(i * bw + 1, 0, bw - 2, h * 0.35); lx.globalAlpha = 1;
        }
        if (S.flash > 0.1) { lx.fillStyle = `rgba(255,255,255,${S.flash * 0.6})`; lx.fillRect(0, 0, W, Hh); }
        led.tex.needsUpdate = true;
      }
    },
    dispose() {
      g.traverse(o => { if (o.isMesh && o.material && o.material.map && o.material.map.isCanvasTexture) o.material.map.dispose(); });
    },
  };
  return api;
}
