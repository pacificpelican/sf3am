export const HIGH_SPEED = 14.5;

export function slopeAccel(frontY, rearY, length = 1.2) {
  return Math.max(-5.5, Math.min(6.5, ((rearY - frontY) / length) * 8.5));
}

export function stepBalance(balance, steer, drift, dt) {
  const next = balance + ((steer || 0) * 1.25 + drift) * dt;
  return Math.max(-1.35, Math.min(1.35, next));
}

export function canSteer(speed) {
  return Math.abs(speed) < HIGH_SPEED;
}
