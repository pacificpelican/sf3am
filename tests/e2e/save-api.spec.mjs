import { expect, test } from '@playwright/test';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

test('PHP saves preserve illustrated states above 512 KiB and enforce the 8 MiB boundary', async ({ request }) => {
  const root = await mkdtemp(join(tmpdir(), 'sf3am-save-api-'));
  let php;
  try {
    await mkdir(join(root, 'api'));
    for (const name of ['bootstrap.php', 'auth.php', 'save.php']) {
      await copyFile(fileURLToPath(new URL(`../../api/${name}`, import.meta.url)), join(root, 'api', name));
    }
    await writeFile(join(root, 'config.php'), `<?php return [
      'db' => ['driver' => 'file'],
      'store_dir' => __DIR__ . '/store',
      'session_dir' => __DIR__ . '/sessions',
    ];`);
    const portServer = createServer();
    portServer.listen(0, '127.0.0.1');
    await once(portServer, 'listening');
    const port = portServer.address().port;
    await new Promise(resolve => portServer.close(resolve));
    const origin = `http://127.0.0.1:${port}`;
    php = spawn('php', ['-S', `127.0.0.1:${port}`, '-t', root], { stdio: 'ignore' });
    let launchError;
    php.on('error', error => { launchError = error; });
    await expect.poll(async () => {
      if (launchError) throw launchError;
      try { return (await request.get(`${origin}/api/auth.php`)).status(); }
      catch { return 0; }
    }).toBe(200);
    const registered = await request.post(`${origin}/api/auth.php`, {
      data: { action: 'register', username: 'Save Regression', password: 'test-password' },
    });
    expect(await registered.json()).toMatchObject({ ok: true });

    const max = 8 * 1024 * 1024;
    const state = {
      player: { money: 723 },
      flags: {
        psychedelicIce: { specials: [{ name: 'Cosmic Cow', image: 'data:image/jpeg;base64,' + 'A'.repeat(600 * 1024) }] },
        kiteFest: { accepted: true, flew: true },
      },
    };
    const save = data => request.post(`${origin}/api/save.php`, { data: { action: 'save', state: data } });
    expect((await save(state)).status()).toBe(200);
    const load = await request.post(`${origin}/api/save.php`, { data: { action: 'load' } });
    expect((await load.json()).state).toEqual(state);

    const exact = { art: '' };
    exact.art = 'A'.repeat(max - Buffer.byteLength(JSON.stringify(exact)));
    expect(Buffer.byteLength(JSON.stringify(exact))).toBe(max);
    expect((await save(exact)).status()).toBe(200);
    const tooLarge = await save({ art: exact.art + 'A' });
    expect(tooLarge.status()).toBe(413);
    expect(await tooLarge.json()).toMatchObject({ ok: false, error: 'Save too large (8 MiB limit)' });
    const oversizedBody = await save({ art: exact.art + 'A'.repeat(8192) });
    expect(oversizedBody.status()).toBe(413);
    const retained = await request.post(`${origin}/api/save.php`, { data: { action: 'load' } });
    expect((await retained.json()).state).toEqual(exact);
  } finally {
    if (php && php.exitCode === null && php.pid) {
      const exited = once(php, 'exit');
      php.kill();
      await exited;
    }
    await rm(root, { recursive: true, force: true });
  }
});
