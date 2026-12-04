// Waypoint: G.waypoint = {x,z,name}; light-blue beacon pillar in the 3D scene + a HUD pill with a direction arrow and distance.
import * as THREE from 'three';
import { G, bus, clamp, $ } from '../core.js';
import { toast } from '../ui.js';
import { input } from '../input.js';

let beacon = null, pill = null, arrow = null, label = null, lastTxt = '', t = 0, mats = null, arrowDeg = -90;

export function initWaypoint() {
  const hud = $('#hud');
  if (hud) {
    pill = document.createElement('div'); pill.id = 'wp-hud'; pill.className = 'hidden';
    pill.innerHTML = '<span class="wp-arrow">➤</span><span class="wp-txt"></span><button class="wp-x" type="button" aria-label="Clear waypoint">✕</button>';
    hud.append(pill);
    arrow = pill.querySelector('.wp-arrow'); label = pill.querySelector('.wp-txt');
    pill.querySelector('.wp-x').addEventListener('click', () => clearWaypoint());
  }
  const saved = G.state && G.state.flags.apps_waypoint;
  G.waypoint = saved && Number.isFinite(saved.x) ? { ...saved } : null;
}

function makeBeacon() {
  const g = new THREE.Group(); g.name = 'waypoint-beacon';
  const add = (c, o) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide });
  mats = { beam: add(0x7fdcff, 0.3), core: add(0xd8f6ff, 0.5), ring: add(0x7fdcff, 0.6) };
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 260, 16, 1, true).translate(0, 130, 0), mats.beam);
  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 260, 8, 1, true).translate(0, 130, 0), mats.core);
  const ring = new THREE.Mesh(new THREE.RingGeometry(2.2, 3.0, 40).rotateX(-Math.PI / 2), mats.ring);
  ring.position.y = 0.25;
  for (const m of [beam, core, ring]) { m.frustumCulled = false; m.renderOrder = 4; g.add(m); }
  g.userData.ring = ring;
  return g;
}

export function setWaypoint(x, z, name, options = {}) {
  G.waypoint = { x, z, name: name || 'Waypoint' };
  if (options.source) G.waypoint.source = options.source;
  G.state.flags.apps_waypoint = { ...G.waypoint };
  if (!beacon) beacon = makeBeacon();
  if (!beacon.parent) G.worldGroup.add(beacon);
  beacon.position.set(x, G.world.groundAt(x, z), z);
  toast(`📍 Waypoint set: ${G.waypoint.name}`);
  bus.emit('waypoint:set', G.waypoint);
}

export function clearWaypoint(silent) {
  if (!G.waypoint) return;
  G.waypoint = null; delete G.state.flags.apps_waypoint;
  if (beacon && beacon.parent) beacon.parent.remove(beacon);
  if (pill) pill.classList.add('hidden');
  if (!silent) toast('Waypoint cleared.');
}

export function syncWaypoint() {
  const saved = G.state.flags.apps_waypoint;
  if (saved && Number.isFinite(saved.x)) { G.waypoint = { ...saved }; if (!beacon) beacon = makeBeacon(); if (!beacon.parent) G.worldGroup.add(beacon); beacon.position.set(saved.x, G.world.groundAt(saved.x, saved.z), saved.z); }
  else { G.waypoint = null; if (beacon && beacon.parent) beacon.parent.remove(beacon); if (pill) pill.classList.add('hidden'); }
}

export function updateWaypoint(dt) {
  const wp = G.waypoint;
  if (!wp) return;
  if (!beacon) { beacon = makeBeacon(); beacon.position.set(wp.x, G.world.groundAt(wp.x, wp.z), wp.z); }
  if (!beacon.parent) G.worldGroup.add(beacon);
  t += dt;
  const P = G.player.pos, dx = wp.x - P.x, dz = wp.z - P.z, d = Math.hypot(dx, dz);
  if (d < 9 && G.mode !== 'inside') {
    toast(`📍 You've arrived: ${wp.name}`); G.audio?.sfx('bell'); clearWaypoint(true); return;
  }
  const near = clamp((d - 20) / 60, 0, 1); // beam fades when you are close
  mats.beam.opacity = (0.12 + 0.18 * near) * (0.85 + 0.15 * Math.sin(t * 3));
  mats.core.opacity = 0.2 + 0.3 * near; mats.ring.opacity = 0.35 + 0.25 * Math.sin(t * 4);
  beacon.userData.ring.scale.setScalar(1 + 0.12 * Math.sin(t * 4));
  if (!pill) return;
  const racing = G.mods.races?.active;
  pill.classList.toggle('hidden', !!racing || G.mode === 'inside');
  const txt = `${wp.name} · ${d >= 1000 ? (d / 1000).toFixed(1) + ' km' : Math.round(d) + ' m'}`;
  if (txt !== lastTxt) { lastTxt = txt; label.textContent = txt; }
  // camera looks along (sin yaw, cos yaw); yaw - th > 0 means the target is to the right.
  // The ➤ glyph points right at 0°, so subtract 90° to make "straight ahead" point up.
  const th = Math.atan2(dx, dz);
  let deg = ((input.cam.yaw - th) * 180) / Math.PI - 90;
  deg += Math.round((arrowDeg - deg) / 360) * 360; // unwrap so the CSS transition takes the short way round
  arrowDeg = deg;
  arrow.style.transform = `rotate(${deg.toFixed(0)}deg)`;
}
