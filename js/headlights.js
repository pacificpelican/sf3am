// Player headlights & handheld flashlight: while you drive a lit vehicle (or walk outside holding an active Pocket Flashlight) a single permanent
// spotlight and a soft beam cone shine ahead of you in the dark or the rain, so you can see where you're going.
// Vehicle lights are automatic (dark or rain) by default; the top button flips them while driving, and the override resets every time you get in.
import * as THREE from 'three';
import { G } from './core.js';
import { toast } from './ui.js';

const REACH = 18;                                   // length of the visible beam cone (m)
const FADE = 4;                                     // how fast the beam eases on/off (1/s)
const LIGHT_Y = 0.75, DOWN = 2.2;                   // lamp height and how far the aim point dips below it
const SMALL = { bike: 0.35, scooter: 0.5 };         // fainter lamps on the two-wheelers

let spot = null, rig = null, beamMat = null, glow = 0, mode = null;
let override = null, lastVehicle = null, btnIcon = null, btnDriving = false;
const fwd = new THREE.Vector3(), aim = new THREE.Vector3(), mPos = new THREE.Vector3();

function buildBeam() {
  const L = REACH, g = new THREE.ConeGeometry(4.2, L, 20, 1, true).translate(0, -L / 2, 0).rotateX(-Math.PI / 2);
  const pos = g.attributes.position, col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) { const t = pos.getZ(i) / L, b = Math.pow(1 - t, 1.6); col[i * 3] = b; col[i * 3 + 1] = b * 0.94; col[i * 3 + 2] = b * 0.8; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  beamMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const m = new THREE.Mesh(g, beamMat); m.frustumCulled = false; m.renderOrder = 3;
  return m;
}

export function init() {
  // One permanent light (intensity 0 when unused) so the scene's light count never changes and shaders don't recompile when you get in.
  spot = new THREE.SpotLight(0xfff0d0, 0, 60, 0.5, 0.75, 1.1);
  rig = new THREE.Group(); rig.visible = false; rig.add(buildBeam());
  G.worldGroup.add(spot, spot.target, rig);
}

function autoOn() { return G.clock.daylight() < 0.5 || !!(G.weather && G.weather.rain > 0.5); }
function lampsOn() { return override != null ? override : autoOn(); }

function playerLit() {
  const P = G.player, v = P.vehicle, u = v && v.obj && v.obj.userData;
  return !!(v && u && u.headlights && u.headlights.length && P.state === 'drive' && G.mode !== 'inside');
}

// True while the top button belongs to the headlights (you're driving a vehicle that has lamps).
export function available() { return !!spot && playerLit(); }

// Flip the lamps of the vehicle you're driving; returns false when there's nothing to switch (so the caller can honk instead).
export function toggle() {
  if (!available()) return false;
  override = !lampsOn();
  if (override === autoOn()) override = null;
  toast(lampsOn() ? '💡 Headlights on' : '🌑 Headlights off' + (autoOn() ? ' (auto again next time you get in)' : ''));
  return true;
}

function syncButton(driving) {
  if (driving === btnDriving) return;
  btnDriving = driving;
  if (!btnIcon) { const b = document.querySelector('.act.a-top'); btnIcon = b && b.querySelector('i'); if (!btnIcon) return; }
  btnIcon.textContent = driving ? '💡' : '💬';
  btnIcon.parentElement.setAttribute('aria-label', driving ? 'Headlights' : 'Talk');
}

export function update(dt) {
  if (!spot) return;
  const P = G.player, v = P.vehicle, u = v && v.obj && v.obj.userData;
  if (v !== lastVehicle) { lastVehicle = v; override = null; }
  const driving = playerLit();
  syncButton(driving);
  const fl = !driving && G.mode !== 'inside' && P.state !== 'drive' && G.mods.items?.flashlightState?.();
  const nextMode = driving ? 'drive' : (fl ? 'torch' : null);
  if (nextMode !== mode) { mode = nextMode; glow = 0; }

  const on = driving ? lampsOn() : !!fl;
  glow += ((on ? 1 : 0) - glow) * Math.min(1, dt * FADE);
  // keep the lamp meshes and the beam in step (vehicles boarded outside traffic.js, e.g. rentals, may not have switched their lamps on)
  if (driving && v.lightsOn !== on) { v.lightsOn = on; if (u.setLights) u.setLights(on); }
  if ((glow < 0.01 && !on) || !nextMode) { glow = 0; spot.intensity = 0; rig.visible = false; return; }

  const dusk = Math.min(1, Math.max(0.35, 1.2 - G.clock.daylight()));
  if (driving) {
    const o = v.obj, k = SMALL[v.kind] || 1, h = v.heading != null ? v.heading : o.rotation.y, pitch = o.rotation.x;
    const half = (v.def && v.def.len || 4) * 0.5, cp = Math.cos(pitch);
    fwd.set(Math.sin(h) * cp, -Math.sin(pitch), Math.cos(h) * cp);
    const px = o.position.x + fwd.x * (half - 0.2), pz = o.position.z + fwd.z * (half - 0.2), py = o.position.y + LIGHT_Y + fwd.y * (half - 0.2);
    spot.position.set(px, py, pz);
    aim.set(px + fwd.x * 24, py + fwd.y * 24 - DOWN, pz + fwd.z * 24);
    spot.target.position.copy(aim); spot.target.updateMatrixWorld();

    spot.distance = 60; spot.penumbra = 0.75;
    spot.intensity = 420 * k * glow * dusk;
    spot.angle = k < 1 ? 0.42 : 0.5;
    rig.visible = true; rig.position.set(px, py, pz); rig.lookAt(aim);
    const s = k < 1 ? 0.7 : 1; rig.scale.set(s, s, s);
    beamMat.opacity = 0.16 * k * glow * dusk;
    return;
  }

  // Handheld flashlight: smaller, tighter beam shining ahead from the player's hand
  const h = P.heading || 0;
  fwd.set(Math.sin(h), 0, Math.cos(h));
  if (fl.muzzle) {
    fl.muzzle.getWorldPosition(mPos);
  } else {
    mPos.set(P.pos.x + fwd.x * 0.45, P.pos.y + 1.15, P.pos.z + fwd.z * 0.45);
  }
  spot.position.copy(mPos);
  aim.set(mPos.x + fwd.x * 12, mPos.y - 1.5, mPos.z + fwd.z * 12);
  spot.target.position.copy(aim); spot.target.updateMatrixWorld();

  spot.distance = 28; spot.penumbra = 0.65; spot.angle = 0.34;
  spot.intensity = 150 * glow * dusk;
  rig.visible = true; rig.position.copy(mPos); rig.lookAt(aim);
  rig.scale.set(0.32, 0.32, 0.52);
  beamMat.opacity = 0.14 * glow * dusk;
}
