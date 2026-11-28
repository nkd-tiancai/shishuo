const fs = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { createRequire } = require('node:module');
const work = path.resolve(__dirname, '../../work/desktop-release-20260921');
const { listPackage, extractFile } = createRequire(path.join(work, 'packaging-tools/package.json'))('@electron/asar');

async function files(root, prefix = '') {
  const result = [];
  for (const entry of await fs.readdir(path.join(root, prefix), { withFileTypes: true })) {
    const relative = path.join(prefix, entry.name);
    assert.ok(!entry.isSymbolicLink(), `Unexpected link: ${relative}`);
    if (entry.isDirectory()) result.push(...await files(root, relative));
    else result.push(relative);
  }
  return result;
}
async function auditRelease() {
  const app = path.join(work, 'dist/win-unpacked'), target = path.join(app, 'resources/server');
  const allowed = new Set(['/desktop', '/package.json', ...['main', 'runtime', 'bootstrap', 'backup', 'data-menu', 'vault'].map(name => `/desktop/${name}.cjs`)]);
  const entries = listPackage(path.join(app, 'resources/app.asar')).map(name => name.replace(/\\/g, '/'));
  assert.deepEqual(new Set(entries), allowed, 'desktop shell must contain only the explicit runtime files');
  for (const entry of entries.filter(name => name.endsWith('.cjs'))) {
    const archived = extractFile(path.join(app, 'resources/app.asar'), entry.slice(1));
    assert.ok(archived.equals(await fs.readFile(path.resolve(__dirname, '..', entry.slice(1)))), `Stale shell file: ${entry}`);
  }
  const expected = (await files(path.join(work, 'server'))).sort(), actual = (await files(target)).sort();
  assert.deepEqual(actual, expected, 'packaged service is incomplete or contains unexpected files');
  for (const relative of actual) {
    const name = path.basename(relative);
    assert.ok(!/^\.env(?:\.|$)|\.(?:db|sqlite|log)$/i.test(name) && !['providers.json', 'desktop-providers.enc.json', 'pet-state.json', 'obsidian-config.json'].includes(name), `Private artifact: ${relative}`);
    const hash = async root => createHash('sha256').update(await fs.readFile(path.join(root, relative))).digest('hex');
    assert.equal(await hash(target), await hash(path.join(work, 'server')), `Packaged file changed: ${relative}`);
  }
  await fs.access(path.join(target, 'node_modules/next/package.json'));
  await fs.access(path.join(app, 'LICENSE.electron.txt'));
  await fs.access(path.join(app, 'LICENSES.chromium.html'));
  console.log(`PASS: explicit shell whitelist; ${actual.length} service files match staging hashes; runtime dependencies and license notices present; no named private artifacts`);
}
auditRelease().catch(error => { console.error(error.message); process.exitCode = 1; });
