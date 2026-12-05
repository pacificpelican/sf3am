import { expect, test } from '@playwright/test';
import { gameOrigin, serveGameAssets } from './game-assets.mjs';

test('the bike rider sits lower and reaches the handlebars without changing car seating', async ({ page }) => {
  await serveGameAssets(page);
  await page.goto(gameOrigin);
  await page.getByRole('button', { name: 'New Game' }).click({ timeout: 60_000 });
  await expect(page.locator('#hud')).toBeVisible();
  const result = await page.evaluate(async () => {
    const G = window.SF3AM;
    const THREE = await import('three');
    const { spawnVehicle } = await import('/js/traffic.js');
    const P = G.player;
    const bike = spawnVehicle('bike', P.pos.x, P.pos.z, 0, { driver: 'player', keep: true });
    const u = P.obj.userData;
    const settle = () => {
      for (let i = 0; i < 30; i++) u.animate(0.1, 0);
      bike.obj.updateMatrixWorld(true);
    };
    const local = object => bike.obj.worldToLocal(object.getWorldPosition(new THREE.Vector3()));
    const sample = () => ({
      pose: u.pose,
      hips: local(u.mesh.skeleton.bones[0]).y,
      hands: [u.handL, u.handR].map(hand => {
        const p = local(hand);
        return { x: p.x, y: p.y, z: p.z };
      }),
    });
    settle();
    const cycling = sample();
    u.setPose('drive'); settle();
    const driving = sample();
    P.dismount(true);
    const standing = u.pose;
    spawnVehicle('sedan', P.pos.x, P.pos.z, 0, { driver: 'player', keep: true });
    const carPose = u.pose;
    P.dismount(true);
    return { cycling, driving, standing, carPose, seatY: bike.obj.userData.seats[0].y };
  });
  expect(result.cycling.pose).toBe('cycle');
  expect(result.driving.hips - result.cycling.hips).toBeCloseTo(0.1, 2);
  expect(result.cycling.hips - result.seatY).toBeLessThan(0.05);
  for (const hand of result.cycling.hands) {
    expect(Math.abs(hand.y - 1)).toBeLessThan(0.1);
    expect(Math.abs(hand.z - 0.34)).toBeLessThan(0.1);
    expect(Math.abs(Math.abs(hand.x) - 0.28)).toBeLessThan(0.1);
  }
  expect(result.standing).toBe('stand');
  expect(result.carPose).toBe('drive');
});
