// Sky dome (gradient, sun/moon, stars, clouds), sun/moon lighting with shadows, fog, weather state and rain streaks.
import * as THREE from 'three';
import { clamp, lerp } from './util.js';
import { U } from './materials.js';
import { makeCloudTex } from './textures.js';

const K = (h, zen, hor, sunC) => ({ h, zen: new THREE.Color(zen), hor: new THREE.Color(hor), sunC: new THREE.Color(sunC) });
// [hour, zenith, horizon, sun colour]  (purple -> orange dusk, deep blue night)
const KEYS = [
  K(0, 0x0b0922, 0x2a1a48, 0x8aa0ff), K(4.6, 0x0d0b28, 0x2e1d4e, 0x8aa0ff), K(5.7, 0x2c2260, 0xd9784a, 0xffa860), K(6.6, 0x5a6fc0, 0xf5b27c, 0xffc890),
  K(8.0, 0x5d90de, 0xd6cfe6, 0xfff0d8), K(12.5, 0x4a86e0, 0xc8d6f0, 0xfff8ec), K(16.2, 0x5a80d4, 0xe8d2c0, 0xffe2b8), K(17.8, 0x5a4aa8, 0xffa860, 0xffb070),
  K(18.9, 0x3a2878, 0xf0743c, 0xff8a48), K(19.8, 0x1c1348, 0x8a3e78, 0xc87a9a), K(20.8, 0x100c30, 0x3e2458, 0x8aa0ff), K(24, 0x0b0922, 0x2a1a48, 0x8aa0ff),
];
const RAIN_ZEN = new THREE.Color(0x5b5f78), RAIN_HOR = new THREE.Color(0x8b8aa0), RAIN_NIGHT = new THREE.Color(0x15122a);
// AR headset look (G.arTint 0..1): a bright, light tropical day whatever the real hour or weather
const TROP_ZEN = new THREE.Color(0x2fd0f0), TROP_HOR = new THREE.Color(0xffd6b4), TROP_SUN = new THREE.Color(0xfff3c4), TROP_HEMI = new THREE.Color(0xd2f8ff), TROP_GROUND = new THREE.Color(0xe0c08e), AR_SUN_DIR = new THREE.Vector3(0.32, 0.82, 0.3).normalize();
const C_WHITE = new THREE.Color(0xffffff), C_MOON = new THREE.Color(0x9fb4ff), C_GROUND_DAY = new THREE.Color(0x6a5a48), C_GROUND_NIGHT = new THREE.Color(0x3a2a4a), C_GREY = new THREE.Color(0x707486);

const DOME_VS = `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w * 0.99999; }`;
const DOME_FS = `
precision highp float;
varying vec3 vDir;
uniform vec3 uZen, uHor, uSunDir, uSunCol, uMoonDir, uCloudCol;
uniform float uNight, uTime, uCover, uRain;
uniform sampler2D uCloud;
float hash13(vec3 p){ p = fract(p*0.1031); p += dot(p, p.zyx+31.32); return fract((p.x+p.y)*p.z); }
void main(){
  vec3 d = normalize(vDir);
  float h = clamp(d.y, 0.0, 1.0);
  vec3 col = mix(uHor, uZen, pow(h, 0.5));
  col = mix(col, uHor * 0.9, smoothstep(0.0, -0.25, d.y));
  float sd = max(dot(d, uSunDir), 0.0);
  col += uSunCol * (pow(sd, 6.0) * 0.28 + pow(sd, 48.0) * 0.35 + pow(sd, 2200.0) * 3.0) * (1.0 - uRain * 0.8);
  float md = max(dot(d, uMoonDir), 0.0);
  col += vec3(0.75, 0.82, 1.0) * (pow(md, 1500.0) * 2.4 + pow(md, 40.0) * 0.12) * uNight * (1.0 - uRain);
  if (uNight > 0.02 && d.y > 0.0) {
    vec3 p = d * 130.0; vec3 id = floor(p); float r = hash13(id);
    float tw = 0.7 + 0.3 * sin(uTime * 2.0 + r * 40.0);
    vec3 f = fract(p) - 0.5; float st = step(0.9935, r) * smoothstep(0.5, 0.0, length(f));
    col += vec3(0.9, 0.9, 1.0) * st * tw * uNight * smoothstep(0.02, 0.25, d.y) * (1.0 - uRain);
  }
  if (d.y > 0.02) {
    vec2 uv = d.xz / (d.y + 0.32) * 0.55 + vec2(uTime * 0.004, uTime * 0.0015);
    float c = texture2D(uCloud, uv).r;
    c = smoothstep(0.62 - uCover * 0.42, 0.98 - uCover * 0.3, c);
    c *= smoothstep(0.02, 0.3, d.y);
    col = mix(col, uCloudCol, c * (0.55 + uRain * 0.4));
  }
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createSky(G, scene, camera) {
  const clock = G.clock;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.ShaderMaterial({
    vertexShader: DOME_VS, fragmentShader: DOME_FS, side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color() },
      uMoonDir: { value: new THREE.Vector3(0, -1, 0) }, uCloudCol: { value: new THREE.Color() }, uNight: { value: 0 }, uTime: { value: 0 }, uCover: { value: 0.3 }, uRain: { value: 0 }, uCloud: { value: makeCloudTex() },
    },
  }));
  dome.scale.setScalar(1800); dome.frustumCulled = false; dome.renderOrder = -10; dome.name = 'sky';
  scene.add(dome);

  const sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera; sc.left = -85; sc.right = 85; sc.top = 85; sc.bottom = -85; sc.near = 5; sc.far = 520;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.45;
  scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight(0xbcc8ff, 0x6a5a48, 1);
  scene.add(hemi);
  const fog = new THREE.Fog(0x9aa8c8, 150, 1000);
  scene.fog = fog; scene.background = null;

  const N = 5000, pos = new Float32Array(N * 6), end = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) {
    const x = Math.random(), y = Math.random(), z = Math.random();
    pos.set([x, y, z, x, y, z], i * 6); end[i * 2] = 0; end[i * 2 + 1] = 1;
  }
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); rg.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
  const rain = new THREE.LineSegments(rg, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uOpacity: { value: 0 }, uColor: { value: new THREE.Color(0xb8c4e8) } },
    vertexShader: `uniform float uTime; uniform vec3 uCam; attribute float aEnd; varying float vA;
      void main(){ vec3 box = vec3(70.0, 44.0, 70.0); vec3 base = uCam - box * 0.5;
        vec3 q = position * box; q.y -= uTime * (24.0 + position.x * 8.0); q.x += uTime * 3.0;
        vec3 w = mod(q - base, box) + base; w.y -= aEnd * 1.1; w.x -= aEnd * 0.14;
        vA = 1.0 - aEnd * 0.6; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`,
    fragmentShader: `uniform float uOpacity; uniform vec3 uColor; varying float vA; void main(){ gl_FragColor = vec4(uColor, uOpacity * vA * 0.55); }`,
  }));
  rain.frustumCulled = false; rain.renderOrder = 5; rain.visible = false; scene.add(rain);

  const S = {
    dome, sun, hemi, fog, rain, enabled: true, wasInside: false, weatherT: 40 + Math.random() * 60, raining: false, nightness: 0,
    tmpZ: new THREE.Color(), tmpH: new THREE.Color(), tmpS: new THREE.Color(), tmpCloud: new THREE.Color(),
    dir: new THREE.Vector3(), sunDir: new THREE.Vector3(0, 1, 0), moonDir: new THREE.Vector3(), focus: new THREE.Vector3(),
    horizon: new THREE.Color(0x9aa8c8),
  };

  function keyColors(hour, wz, wh, ws) {
    let i = 0; while (i < KEYS.length - 2 && hour >= KEYS[i + 1].h) i++;
    const a = KEYS[i], b = KEYS[i + 1], t = clamp((hour - a.h) / (b.h - a.h), 0, 1), s = t * t * (3 - 2 * t);
    wz.copy(a.zen).lerp(b.zen, s); wh.copy(a.hor).lerp(b.hor, s); ws.copy(a.sunC).lerp(b.sunC, s);
  }

  S.update = (dt, focus) => {
    const inside = G.mode === 'inside' || !S.enabled;
    const ar = G.arTint || 0;
    const hour = clock.hour, day = lerp(clock.daylight(), 1, ar), W = G.weather;
    S.weatherT -= dt;
    if (S.weatherT <= 0) {
      if (S.raining) { S.raining = false; S.weatherT = 150 + Math.random() * 200; W.target = 0; }
      else if (Math.random() < 0.34) { S.raining = true; S.weatherT = 55 + Math.random() * 80; W.target = 0.55 + Math.random() * 0.45; }
      else S.weatherT = 60 + Math.random() * 90;
    }
    W.rain += (W.target - W.rain) * Math.min(1, dt * 0.35);
    if (Math.abs(W.rain - W.target) < 0.004) W.rain = W.target;
    const wet = W.rain * (1 - 0.9 * ar);
    U.uWet.value += (clamp(wet * 1.5, 0, 1) - U.uWet.value) * Math.min(1, dt * 0.25);
    U.uTime.value += dt;

    keyColors(hour, S.tmpZ, S.tmpH, S.tmpS);
    const rainGrey = wet * 0.7;
    S.tmpZ.lerp(day > 0.3 ? RAIN_ZEN : RAIN_NIGHT, rainGrey); S.tmpH.lerp(day > 0.3 ? RAIN_HOR : RAIN_NIGHT, rainGrey * 0.85);
    if (ar > 0) { S.tmpZ.lerp(TROP_ZEN, ar * 0.9); S.tmpH.lerp(TROP_HOR, ar * 0.85); S.tmpS.lerp(TROP_SUN, ar * 0.8); }
    const night = clamp(1 - day * 1.25, 0, 1);
    S.nightness = night;
    U.uNight.value = clamp(Math.max(night, wet * 0.4 * day), 0, 1);

    const a = (hour - 5.5) / 13.5 * Math.PI;
    S.sunDir.set(Math.cos(a), Math.sin(a) * 0.86 + 0.05, 0.32).normalize();
    S.moonDir.set(-Math.cos(a), -Math.sin(a) * 0.8 + 0.12, -0.3).normalize();
    if (ar > 0) S.sunDir.lerp(AR_SUN_DIR, ar).normalize();

    const du = dome.material.uniforms;
    du.uZen.value.copy(S.tmpZ); du.uHor.value.copy(S.tmpH); du.uSunDir.value.copy(S.sunDir); du.uSunCol.value.copy(S.tmpS); du.uMoonDir.value.copy(S.moonDir);
    du.uNight.value = night; du.uTime.value = U.uTime.value; du.uRain.value = wet; du.uCover.value = 0.25 + wet * 0.7 + 0.1 * Math.sin(U.uTime.value * 0.01);
    S.tmpCloud.copy(S.tmpH).lerp(C_GREY, 0.1 + wet * 0.5).multiplyScalar(0.85 + 0.3 * day).lerp(C_WHITE, 0.35 * day * (1 - wet));
    du.uCloudCol.value.copy(S.tmpCloud);
    U.uSky.value.copy(S.tmpH).lerp(S.tmpZ, 0.35);
    S.horizon.copy(S.tmpH);

    const sunI = 2.6 * Math.pow(day, 0.9) * (1 - wet * 0.55), moonI = 0.8 * night * (1 - wet * 0.4);
    const w1 = sunI / (sunI + moonI + 1e-4);
    S.dir.copy(S.sunDir).multiplyScalar(w1).addScaledVector(S.moonDir, 1 - w1).normalize();
    if (S.dir.y < 0.14) { S.dir.y = 0.14; S.dir.normalize(); }
    sun.color.copy(S.tmpS).lerp(C_MOON, 1 - w1);
    sun.intensity = Math.max(sunI, moonI);
    hemi.color.copy(S.tmpZ).lerp(S.tmpH, 0.5).lerp(C_WHITE, 0.35 * day);
    hemi.groundColor.copy(C_GROUND_DAY).lerp(C_GROUND_NIGHT, night * 0.7);
    if (ar > 0) { hemi.color.lerp(TROP_HEMI, ar * 0.6); hemi.groundColor.lerp(TROP_GROUND, ar * 0.7); }
    hemi.intensity = lerp(0.58, 1.05, day) * (1 - wet * 0.15);

    if (focus) S.focus.set(Math.round(focus.x / 3) * 3, focus.y, Math.round(focus.z / 3) * 3);
    sun.target.position.copy(S.focus);
    sun.position.copy(S.focus).addScaledVector(S.dir, 260);
    sun.castShadow = !!(G.quality && G.quality.shadows);
    sun.target.updateMatrixWorld();

    dome.position.copy(camera.position);
    dome.visible = !inside;
    rain.visible = !inside && wet > 0.03;
    if (rain.visible) { const ru = rain.material.uniforms; ru.uTime.value = U.uTime.value; ru.uCam.value.copy(camera.position); ru.uOpacity.value = clamp(wet * 1.3, 0, 1); }
    if (!inside) {
      if (S.wasInside) { scene.fog = fog; scene.background = null; S.wasInside = false; }
      fog.color.copy(S.tmpH).lerp(S.tmpZ, 0.12);
      fog.near = lerp(130, 30, wet) * lerp(0.7, 1, day); fog.far = lerp(1000, 430, wet) * lerp(0.8, 1, day);
    } else S.wasInside = true;
  };
  return S;
}
