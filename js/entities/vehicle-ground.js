import { clamp, damp } from '../core.js';

const CARS = new Set(['sedan', 'taxi', 'hatch', 'suv', 'van', 'robotaxi', 'pickup', 'truck', 'bus', 'cart', 'racer', 'hotrod']);

export function followSandJump(v, world, height, dt) {
  const o = v.obj, target = height + (v.def.lift || 0);
  const pile = world.sandPileAt?.(o.position.x, o.position.z);
  const onPile = !!pile && pile.profile !== 'smooth';
  const cap = onPile ? pile.launchSpeed : v.sandPileCap;
  // Deep sand on a capped ramp scrubs off excess speed so boosted cars cannot overfly a short landing.
  if (cap && onPile && !v.sandAirborne && Math.abs(v.speed) > cap) v.speed -= (v.speed - Math.sign(v.speed) * cap) * Math.min(1, 5 * dt);
  if (!v.sandAirborne && v.sandOnPile && Math.abs(v.speed) > 6 && v.sandVy > 1 && target < v.sandGround) {
    v.sandAirborne = true;
    o.position.y = Math.max(o.position.y, v.sandGround);
    if (cap && Math.abs(v.speed) > cap) { v.sandVy *= cap / Math.abs(v.speed); v.speed = Math.sign(v.speed) * cap; }
    v.sandLaunchMax = cap ? Math.abs(v.speed) : 0;
  }
  if (v.sandAirborne) {
    // Wheels cannot add speed in the air after a capped launch.
    if (v.sandLaunchMax && Math.abs(v.speed) > v.sandLaunchMax) v.speed = Math.sign(v.speed) * v.sandLaunchMax;
    o.position.y += v.sandVy * dt - 9.81 * dt * dt * 0.5;
    v.sandVy -= 9.81 * dt;
    if (o.position.y <= target) {
      o.position.y = target;
      v.sandAirborne = false;
      v.sandVy = 0;
      v.sandLaunchMax = 0;
    }
  } else {
    v.sandVy = onPile && v.sandOnPile ? (target - v.sandGround) / dt : 0;
    o.position.y = damp(o.position.y, target, 20, dt);
  }
  v.sandGround = target;
  v.sandOnPile = onPile;
  v.sandPileCap = onPile ? pile.launchSpeed || 0 : 0;
  return !!v.sandAirborne;
}

export function followCrossSlope(v, world, height, dt) {
  if (!CARS.has(v.kind)) return height;
  const o = v.obj, half = (o.userData.dims?.w || 1.9) * 0.43;
  const sh = Math.sin(v.heading), ch = Math.cos(v.heading);
  const x = o.position.x, z = o.position.z;
  const right = world.groundAt(x + ch * half, z - sh * half);
  const left = world.groundAt(x - ch * half, z + sh * half);
  const cp = Math.cos(o.rotation.x);
  const roll = clamp(Math.atan2((right - left) * cp, half * 2), -0.45, 0.45);
  o.rotation.z = damp(o.rotation.z, roll, 10, dt);
  // Rolling the whole model lowers its wheel centres slightly; keep the tires above the road.
  const lift = (v.def.wheelR || 0.35) * (1 / Math.cos(o.rotation.z) - 1) / cp;
  return Math.max(height, (right + left) * 0.5 + lift);
}
