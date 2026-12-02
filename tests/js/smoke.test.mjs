import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

async function filesBelow(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...await filesBelow(full));
    else out.push(full);
  }
  return out;
}

test('index shell exposes required UI targets and a module entry point', async () => {
  const html = await readFile(path.join(root, 'index.html'), 'utf8');
  for (const id of ['game', 'hud', 'controller', 'dialogue', 'phone', 'pause', 'title']) {
    assert.match(html, new RegExp(`id="${id}"`));
  }
  assert.match(html, /<script type="module" src="js\/main\.js"><\/script>/);
});

test('all relative JavaScript imports resolve to shipped files', async () => {
  const files = (await filesBelow(path.join(root, 'js'))).filter(file => file.endsWith('.js'));
  const missing = [];

  for (const file of files) {
    const source = await readFile(file, 'utf8');
    for (const match of source.matchAll(/(?:import|export)\s[\s\S]*?from\s+['"](\.[^'"]+\.js)['"]/g)) {
      const target = path.resolve(path.dirname(file), match[1]);
      try {
        const info = await stat(target);
        if (!info.isFile()) missing.push(`${path.relative(root, file)} -> ${match[1]}`);
      } catch {
        missing.push(`${path.relative(root, file)} -> ${match[1]}`);
      }
    }
  }

  assert.deepEqual(missing, []);
});

test('all shipped JSON data is valid and boot data files exist', async () => {
  const dataDir = path.join(root, 'data');
  const files = await filesBelow(dataDir);
  for (const file of files.filter(file => file.endsWith('.json'))) {
    JSON.parse(await readFile(file, 'utf8'));
  }

  const main = await readFile(path.join(root, 'js/main.js'), 'utf8');
  const dataMatch = main.match(/const DATA = \[(.*?)\];/s);
  assert.ok(dataMatch, 'main.js DATA list was not found');
  for (const [, name] of dataMatch[1].matchAll(/'([^']+)'/g)) {
    await stat(path.join(dataDir, `${name}.json`));
  }
});
