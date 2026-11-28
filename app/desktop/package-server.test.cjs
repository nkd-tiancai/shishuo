const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { packageServer } = require('./package-server.cjs');

test('materializes build dependencies but refuses private files and external links', async () => {
  const root = await fs.mkdtemp(path.resolve(__dirname, '../../work/desktop-release-20260921/package-'));
  const source = path.join(root, 'standalone'), dependencies = path.join(root, 'node_modules');
  await fs.mkdir(source);
  await fs.mkdir(path.join(dependencies, 'example'), { recursive: true });
  await fs.writeFile(path.join(dependencies, 'example/index.js'), 'module.exports = 42;');
  await fs.symlink(path.join(dependencies, 'example'), path.join(source, 'example'), 'junction');
  const target = path.join(root, 'portable');
  await packageServer(source, target, dependencies);
  assert.equal((await fs.lstat(path.join(target, 'example'))).isSymbolicLink(), false);
  assert.match(await fs.readFile(path.join(target, 'example/index.js'), 'utf8'), /42/);
  await fs.writeFile(path.join(source, '.env.local'), 'fake-secret');
  await assert.rejects(packageServer(source, path.join(root, 'bad'), dependencies), /Private artifact/);
  await fs.unlink(path.join(source, '.env.local'));
  await fs.mkdir(path.join(root, 'private'));
  await fs.symlink(path.join(root, 'private'), path.join(source, 'external'), 'junction');
  await assert.rejects(packageServer(source, path.join(root, 'external-copy'), dependencies), /outside/);
});
