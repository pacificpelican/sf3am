import { G, bus, clamp, el } from '../core.js';
import { input } from '../input.js';
import { closePhone } from '../phoneshell.js';
import { toast } from '../ui.js';

let session = null;
export const pointAndShootOpen = () => !!session;

export function openPointAndShoot() {
  if (session) return;
  if (!G.started || G.paused || !G.camera || !G.player?.obj || !G.screenshot) {
    toast('Camera unavailable.');
    return;
  }
  closePhone();
  const cam = G.camera, hero = G.player.obj;
  const zoom = el('output', { 'aria-label': 'Camera zoom' }, '1.0x');
  const shoot = el('button', { class: 'btn primary', onclick: takePhoto }, 'Shoot');
  const zoomOut = el('button', { class: 'btn', onclick: () => changeZoom(1.25) }, 'Zoom out');
  const zoomIn = el('button', { class: 'btn', onclick: () => changeZoom(0.8) }, 'Zoom in');
  const followKite = el('button', { class: 'btn', onclick: () => {
    session.trackingKite = !session.trackingKite;
    session.aimDrag = input.cam.lastDrag;
    if (session.trackingKite) input.cam.dist = 9;
    updatePointAndShoot();
  } }, 'Follow my kite');
  const root = el('section', { id: 'camera-view', 'aria-label': 'Point and shoot camera' },
    el('div', { class: 'camera-frame', 'aria-hidden': 'true' }),
    el('div', { class: 'camera-bullseye', 'aria-hidden': 'true' }),
    el('p', { class: 'camera-hint' }, 'POINT AND SHOOT - Drag / Q / Shift+E to aim'),
    el('div', { class: 'camera-controls' }, zoomOut, zoom, zoomIn, followKite, shoot,
      el('button', { class: 'btn', onclick: closePointAndShoot }, 'Exit camera')));
  session = {
    root, zoom, shoot, zoomIn, zoomOut, followKite, trackingKite: false, aimDrag: input.cam.lastDrag,
    hero, visible: hero.visible, pending: false,
    orbit: { ...input.cam }, fov: cam.fov, near: cam.near,
    position: cam.position.clone(), quaternion: cam.quaternion.clone(),
  };
  Object.assign(input.cam, { yaw: G.player.vehicle?.heading ?? G.player.heading, pitch: 0, dist: 9, min: 2.25, max: 9 });
  hero.visible = false;
  document.body.classList.add('point-and-shoot');
  document.body.append(root);
  updatePointAndShoot();
  shoot.focus({ preventScroll: true });
}

export function closePointAndShoot() {
  if (!session) return;
  const s = session;
  session = null;
  Object.assign(input.cam, s.orbit);
  s.hero.visible = s.visible;
  Object.assign(G.camera, { fov: s.fov, near: s.near });
  G.camera.position.copy(s.position);
  G.camera.quaternion.copy(s.quaternion);
  G.camera.updateProjectionMatrix();
  s.root.remove();
  document.body.classList.remove('point-and-shoot');
}

function changeZoom(factor) {
  input.cam.dist = clamp(input.cam.dist * factor, input.cam.min, input.cam.max);
  updatePointAndShoot();
}

async function takePhoto() {
  const s = session;
  if (!s || s.pending) return;
  s.pending = true;
  s.shoot.disabled = true;
  try {
    updatePointAndShoot();
    await G.screenshot({ title: 'Point and Shoot' });
  } catch (error) {
    console.error('[camera] Photo capture failed', error);
    toast('Unable to take photo. Please try again.');
  } finally {
    s.pending = false;
    s.shoot.disabled = false;
  }
}

export function updatePointAndShoot() {
  if (!session) return false;
  const cam = G.camera, c = input.cam;
  const zoom = 9 / clamp(c.dist, 2.25, 9);
  cam.fov = 2 * Math.atan(Math.tan(session.fov * Math.PI / 360) / zoom) * 180 / Math.PI;
  cam.near = 0.08;
  G.player.obj.getWorldPosition(cam.position);
  cam.position.y += G.camFocus?.eye ?? (G.player.vehicle ? 0.95 : 1.65);
  const kite = G.mods.kites?.flightPosition?.();
  if (kite && !session.followKite.isConnected) session.shoot.before(session.followKite);
  else if (!kite) session.followKite.remove();
  if (!kite || c.lastDrag !== session.aimDrag) session.trackingKite = false;
  if (session.trackingKite) {
    const dx = kite.x - cam.position.x, dy = kite.y - cam.position.y, dz = kite.z - cam.position.z;
    c.yaw = Math.atan2(dx, dz);
    c.pitch = -Math.atan2(dy, Math.hypot(dx, dz));
  }
  session.followKite.textContent = session.trackingKite ? 'Stop following kite' : 'Follow my kite';
  session.followKite.setAttribute('aria-pressed', String(session.trackingKite));
  const cp = Math.cos(c.pitch);
  cam.lookAt(cam.position.x + Math.sin(c.yaw) * cp, cam.position.y - Math.sin(c.pitch), cam.position.z + Math.cos(c.yaw) * cp);
  cam.updateProjectionMatrix();
  session.zoom.textContent = `${zoom.toFixed(1)}x`;
  session.zoomIn.disabled = c.dist <= c.min;
  session.zoomOut.disabled = c.dist >= c.max;
  return true;
}

bus.on('phone:open', closePointAndShoot);
bus.on('state:loaded', closePointAndShoot);
