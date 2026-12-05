// Skateboarding vehicle: inventory mount, downhill physics, jumps, simple tricks, high-speed balance and grind rails.
import * as THREE from 'three';
import { G, bus, clamp, damp, angDiff } from './core.js';
import { input } from './input.js';
import { toast } from './ui.js';
import { HIGH_SPEED, canSteer, slopeAccel, stepBalance } from './skateboard/physics.js';

let hud = null, helmet = null;
let heroBoard = null;

const DEF = { maxSpeed: 12, boost: 21, accel: 4.2, brake: 15, turn: 2.35, reverse: 1.5, len: 1.0, radius: 0.38, wheelR: 0.055, lift: 0 };
const ST = v => (v.skate ||= { owned: false, fallT: 0, jumpT: 0, jumpDur: 0, jumpH: 0, air: false, grind: null, grindDir: 1, balance: 0, drift: 0.32, paddle: 0, trick: '', trickT: 0, baseY: 0 });

function makeHelmet(faceY = 0.17) {
  const g = new THREE.Group(); g.name = 'skate-helmet';
  const shell = new THREE.Mesh(
    new THREE.SphereGeometry(0.145, 14, 9, 0, Math.PI * 2, 0, Math.PI * 0.58),
    new THREE.MeshStandardMaterial({ color: 0x7fd3ff, roughness: 0.5, metalness: 0.08 }),
  );
  shell.position.set(0, faceY + 0.105, -0.025);
  shell.scale.set(0.86, 0.78, 0.92); shell.castShadow = true; g.add(shell);
  const strapMat = new THREE.MeshStandardMaterial({ color: 0x282333, roughness: 0.8 });
  for (const x of [-0.075, 0.075]) {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.14, 0.01), strapMat);
    strap.position.set(x, faceY + 0.01, 0.03); strap.rotation.z = x < 0 ? -0.22 : 0.22; g.add(strap);
  }
  return g;
}

function showHelmet(v) {
  const person = G.player?.obj?.userData;
  if (helmet || !person?.head) return;
  helmet = makeHelmet(person.faceY); person.head.add(helmet);
  helmet.visible = v?.kind === 'skateboard';
}

function hideHelmet() {
  if (helmet?.parent) helmet.parent.remove(helmet);
  helmet = null;
}

export function create(x, z, heading = 0, o = {}) {
  const obj = G.models.makeVehicle('skateboard', { color: o.color ?? 0x6b3fa0 });
  G.worldGroup.add(obj);
  obj.position.set(x, G.world.groundAt(x, z), z); obj.rotation.set(0, heading, 0);
  return {
    id: o.id || `skateboard_${Math.random().toString(36).slice(2, 7)}`,
    kind: 'skateboard', obj, heading, speed: 0, driver: null, hasPlayer: false, own: !!o.own,
    race: !!o.race, def: { ...DEF },
    canExit() { const s = ST(this); return s.fallT <= 0 && !s.air && !s.grind; },
    noExitMsg: 'Land or finish the grind first.',
    onBoard() { showHelmet(this); },
    onExit() {
      hideHelmet();
      if (this.own) {
        if (this.obj.parent) this.obj.parent.remove(this.obj);
        if (heroBoard === this) heroBoard = null;
      }
    },
  };
}

function actionPad(on) {
  const set = (name, icon, text, aria) => {
    const b = document.querySelector(`.act[data-act="${name}"]`);
    if (b) { const i = b.querySelector('i'); const key = b.querySelector('b'); if (i) i.textContent = icon; if (key) key.textContent = text; b.setAttribute('aria-label', aria); }
  };
  if (on) {
    set('talk', '🦘', '/', 'Jump / leave rail');
    set('act', '🛹', '.', 'Paddle');
    set('stop', '⏏', ',', 'Get off skateboard');
    set('bag', '✊', "'", 'Ollie or grab');
  } else {
    set('talk', '💬', '/', 'Talk');
    set('act', '👍', '.', 'Interact');
    set('stop', '⛔', ',', 'Stop / Exit');
    set('bag', '🎒', "'", 'Bag');
  }
}

export function onBoard(v) { showHelmet(v); actionPad(true); }
export function onExit() { hideHelmet(); actionPad(false); }

export function mount(item) {
  if (!item) return false;
  if (G.mode === 'inside') { toast('Take the skateboard outside first.'); return false; }
  const P = G.player;
  if (P.vehicle) { toast('Get off your ride first.'); return false; }
  if (heroBoard) return P.board(heroBoard, { driver: true, kind: 'vehicle' });
  const h = P.heading, x = P.pos.x + Math.sin(h) * 0.55, z = P.pos.z + Math.cos(h) * 0.55;
  const v = create(x, z, h, { own: true, id: item.uid || item.id });
  ST(v).owned = true; heroBoard = v;
  if (!P.board(v, { driver: true, kind: 'vehicle' })) {
    v.onExit(); return false;
  }
  toast("🛹 Helmet on. Up/. paddle, / jump, ' trick, , get off.");
  return true;
}

function active() {
  const v = G.player?.vehicle;
  return v?.kind === 'skateboard' ? v : null;
}

export function handleButton(name) {
  const v = active(); if (!v) return false;
  const P = G.player, s = ST(v);
  if (name === 'stop') {
    if (v.race) return false;
    if (s.air || s.grind) {
      s.air = false; s.grind = null;
    }
    if (s.fallT > 0) P.unlock();
    P.dismount(true);
    return true;
  }
  if (s.fallT > 0) return true;
  if (name === 'act') { paddle(v); return true; }
  if (name === 'talk') { jump(v); return true; }
  if (name === 'bag') { trick(v); return true; }
  return false;
}

function paddle(v) {
  const s = ST(v);
  if (s.paddle > 0 || s.air || s.grind || v.noControl) return;
  if (v.speed < 0.5) v.speed = 1.8; else v.speed += 1.65;
  s.paddle = 0.14; G.audio?.sfx?.('pop'); toast('🛹 Push!');
}

function jump(v, ollie = false) {
  const s = ST(v);
  if (v.noControl || s.fallT > 0) return;
  if (s.grind) {
    const rail = s.grind; s.grind = null; s.air = true; s.jumpT = 0.48; s.jumpDur = 0.9; s.jumpH = 0.65; s.jumpBase = G.world.groundAt(v.obj.position.x, v.obj.position.z);
    v.heading = rail.heading; toast('Off the rail!');
    return;
  }
  if (s.air) return;
  s.air = true; s.jumpT = 0; s.jumpDur = ollie ? 0.72 : 0.82; s.jumpH = ollie ? 0.8 : 0.65; s.jumpBase = G.world.groundAt(v.obj.position.x, v.obj.position.z);
  s.trick = ollie ? 'OLLIE' : ''; s.trickT = ollie ? 0.6 : 0;
}

function trick(v) {
  const s = ST(v);
  if (s.fallT > 0) return;
  if (s.air) {
    if (s.trick === 'GRAB') { toast('One grab per air!'); return; }
    s.trick = 'GRAB'; s.trickT = 0.75; s.jumpT = Math.min(s.jumpT, s.jumpDur * 0.45);
    toast('✊ Basic grab!');
  } else jump(v, true);
}

function fall(v, reason) {
  const s = ST(v);
  if (s.fallT > 0) return;
  s.fallT = 2.2; s.air = false; s.grind = null; s.balance = 0; v.speed = 0;
  v.noControl = true; G.player.lock('skate-fall', 'sleep');
  toast(reason || 'Wipeout! Helmet saved the day — get ready to stand back up.');
  G.audio?.sfx?.('lose');
}

function recover(v) {
  v.noControl = !!G.mods.races?.isRacing() && G.mods.races.active?.st !== 'racing';
  G.player.unlock(); G.player.setPose('skateboard'); ST(v).fallT = 0;
  toast('🛹 Back on the board.');
}

function findRail(v) {
  if (!G.world.nearestGrindRail) return null;
  const rail = G.world.nearestGrindRail(v.obj.position.x, v.obj.position.z, 3.4);
  if (!rail) return null;
  let dh = angDiff(v.heading, rail.heading);
  if (Math.abs(dh) > Math.PI / 2) { rail.heading += Math.PI; dh = angDiff(v.heading, rail.heading); }
  return Math.abs(dh) < 0.8 ? rail : null;
}

export function drive(v, dt, steer, throttle) {
  const s = ST(v), o = v.obj, w = G.world, P = G.player;
  if (s.fallT > 0) {
    s.fallT -= dt;
    o.rotation.z = damp(o.rotation.z, Math.sin(s.fallT * 5) * 0.4, 9, dt);
    if (s.fallT <= 0) recover(v);
    return;
  }
  o.rotation.z = damp(o.rotation.z, 0, 10, dt);
  s.paddle = Math.max(0, s.paddle - dt); s.trickT = Math.max(0, s.trickT - dt);
  let speed = v.speed || 0;
  if (!v.noControl) {
    if (throttle > 0.05) speed += v.def.accel * throttle * dt;
    if (throttle < -0.05) speed -= v.def.brake * -throttle * dt;
    if (input.held.stop) speed -= Math.sign(speed) * Math.min(Math.abs(speed), v.def.brake * 1.8 * dt);
    if (input.held.act) speed += 0.8 * dt;
  } else throttle = steer = 0;

  const sh = Math.sin(v.heading), ch = Math.cos(v.heading), half = 0.5;
  const gf = w.groundAt(o.position.x + sh * half, o.position.z + ch * half);
  const gb = w.groundAt(o.position.x - sh * half, o.position.z - ch * half);
  speed += slopeAccel(gf, gb) * dt;
  if (Math.abs(throttle) < 0.05 && Math.abs(speed) > 0.02) speed -= Math.sign(speed) * Math.min(Math.abs(speed), 0.75 * dt);
  speed = clamp(speed, -v.def.reverse, v.def.boost);

  const fast = Math.abs(speed) >= HIGH_SPEED;
  if (fast && !v.noControl) {
    s.balance = stepBalance(s.balance, -steer, s.drift, dt);
    if (Math.abs(steer) > 0.5 && s.drift * steer > 0) s.drift *= -0.72;
    if (Math.abs(s.balance) > 1) fall(v, 'Speed wobble! Balance with left and right — too far, you bail out.');
  } else if (!s.grind) {
    s.balance = damp(s.balance, 0, 3.5, dt);
    if (canSteer(speed)) {
      const grip = clamp(Math.abs(speed) / 4.5, 0.15, 1);
      v.heading -= steer * v.def.turn * grip * Math.sign(speed || 1) * dt * 0.72;
    }
  }
  if (s.fallT > 0) speed = 0;

  let nx = o.position.x + Math.sin(v.heading) * speed * dt;
  let nz = o.position.z + Math.cos(v.heading) * speed * dt;
  if (s.grind) {
    const r = s.grind, q = clamp((r.q + (speed * s.grindDir * dt) / r.length), 0, 1);
    r.q = q; nx = r.x0 + (r.x1 - r.x0) * q; nz = r.z0 + (r.z1 - r.z0) * q;
    v.heading = r.heading + (s.grindDir < 0 ? Math.PI : 0);
    s.balance += steer * 0.45 * dt + Math.sin(G.time * 1.7) * 0.18 * dt;
    if (Math.abs(s.balance) > 1 || q <= 0 || q >= 1) {
      s.grind = null; s.balance = 0;
      fall(v, 'The rail got the better of you. Keep the meter centered!');
    }
  } else if (!s.air && w.collide) {
    const c = w.collide(nx, nz, v.def.radius);
    const pushed = Math.hypot(c.x - nx, c.z - nz);
    if (pushed > 0.03) {
      nx = c.x; nz = c.z;
      if (Math.abs(speed) > 8.5 || (Math.abs(speed) > 5 && fast)) fall(v, 'Bailed at the curb! The helmet did its job.');
      speed *= 0.45;
    }
  }
  if (s.fallT > 0) speed = 0;

  const gy = w.groundAt(nx, nz);
  s.baseY = gy;
  if (s.air) {
    s.jumpT += dt;
    const t = clamp(s.jumpT / s.jumpDur, 0, 1);
    o.position.y = s.jumpBase + Math.sin(Math.PI * t) * s.jumpH;
    if (t > 0.45 && t < 0.7) {
      const rail = findRail(v);
      if (rail) {
        rail.q = clamp(((nx - rail.x0) * (rail.x1 - rail.x0) + (nz - rail.z0) * (rail.z1 - rail.z0)) / (rail.length * rail.length), 0, 1);
        s.grind = rail; s.grindDir = Math.cos(angDiff(rail.heading, v.heading)) >= 0 ? 1 : -1;
        s.air = false; s.balance = 0; speed = Math.max(3.5, speed); toast('⚖ Grinding! Keep left and right balanced; / jumps off.');
      }
    }
    if (s.air && t >= 1) { s.air = false; if (Math.abs(speed) > 11 && Math.abs(s.balance) > 0.65) fall(v, 'That landing got loose!'); }
  } else if (s.grind) {
    o.position.y = s.baseY + 0.72;
  } else o.position.y = damp(o.position.y, gy, 18, dt);

  v.speed = speed; o.position.x = nx; o.position.z = nz;
  const pitch = s.air ? -0.18 * Math.cos((s.jumpT / s.jumpDur) * Math.PI * 2) : -Math.atan2(gf - gb, 1.0);
  o.rotation.y = v.heading; o.rotation.x = damp(o.rotation.x, pitch, 12, dt);
  P.setPose(s.air ? 'skateboard' : 'skateboard');
  if (s.trickT > 0) P.obj.rotation.z = Math.sin((1 - s.trickT) * Math.PI) * 0.35;
  else P.obj.rotation.z = damp(P.obj.rotation.z, -s.balance * 0.18, 10, dt);
}

function meterHtml(v) {
  const s = ST(v), fast = Math.abs(v.speed || 0) >= HIGH_SPEED, balance = fast || s.grind || s.fallT > 0;
  if (!hud) return;
  hud.classList.toggle('hidden', !balance && !s.air && !s.trickT);
  if (hud.classList.contains('hidden')) return;
  const pct = clamp((s.balance + 1) * 50, 0, 100);
  const title = s.grind ? 'GRIND' : s.air ? (s.trick || 'AIR') : s.fallT > 0 ? 'WIPEOUT' : 'SPEED BALANCE';
  hud.innerHTML = `<b>${title}</b><span class="sk-meter"><i style="left:${pct}%"></i></span><small>${Math.round(Math.abs(v.speed || 0) * 3.6)} km/h · left/right to recover</small>`;
}

export async function init() {
  if (!document.getElementById('skateboard-css')) {
    const style = document.createElement('style'); style.id = 'skateboard-css';
    style.textContent = `
#skate-hud{position:absolute;left:50%;bottom:128px;transform:translateX(-50%);min-width:220px;padding:8px 12px;border-radius:10px;background:rgba(27,16,51,.82);color:#fff;text-align:center;box-shadow:0 2px 14px #0007;pointer-events:none}
.sk-meter{display:block;position:relative;width:100%;height:8px;margin:6px 0;border-radius:8px;background:linear-gradient(90deg,#f05a4f 0 28%,#9bd04a 38% 62%,#f05a4f 72%)}
.sk-meter i{position:absolute;top:-3px;width:14px;height:14px;border:2px solid #fff;border-radius:50%;background:#6b3fa0;transform:translateX(-50%)}
#skate-hud small{opacity:.82}`;
    document.head.append(style);
  }
  hud = document.createElement('div'); hud.id = 'skate-hud'; hud.className = 'hidden';
  document.getElementById('hud')?.append(hud);
  bus.on('state:loaded', () => {
    if (heroBoard) { if (G.player.vehicle === heroBoard) G.player.dismount(true); heroBoard.onExit(); heroBoard = null; }
    hideHelmet();
  });
}

export function update(dt) {
  const v = active();
  if (v) meterHtml(v);
  else if (hud && !hud.classList.contains('hidden')) hud.classList.add('hidden');
}

export const definition = { ...DEF };
