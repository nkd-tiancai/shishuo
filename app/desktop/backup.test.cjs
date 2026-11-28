const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { initializeWorkspace } = require('./bootstrap.cjs');
const { createBackup, inspectBackup, restoreBackup } = require('./backup.cjs');
const work = path.resolve(__dirname, '../../work/desktop-release-20260921');
async function fixture() {
  const base = await fs.mkdtemp(path.join(work, 'backup-test-'));
  const root = path.join(base, '原始资料');
  await initializeWorkspace(root);
  await fs.writeFile(path.join(root, '辅导/teacher/课堂记录/加法.md'), '真实课堂与纠正');
  await fs.writeFile(path.join(root, 'web/data/pet-state.json'), JSON.stringify({ experience: 20 }));
  await fs.writeFile(path.join(root, 'web/data/desktop-providers.enc.json'), 'must-not-export');
  await fs.writeFile(path.join(root, 'web/data/providers.json'), 'plaintext-key');
  await fs.writeFile(path.join(root, 'web/data/obsidian-config.json'), 'old-vault-grants');
  await fs.writeFile(path.join(root, '.env'), 'SECRET=private');
  return { base, root };
}
test('complete backup restores learning data in a new root without keys or old vault grants', async () => {
  const { base, root } = await fixture();
  const backup = await createBackup(root, base);
  const manifest = await inspectBackup(backup);
  assert.ok(manifest.files.some(f => f.path.endsWith('pet-state.json')));
  assert.ok(!manifest.files.some(f => /providers|obsidian-config|\.env/.test(f.path)));
  const target = path.join(base, '恢复资料'); await fs.mkdir(target);
  await restoreBackup(backup, target);
  assert.equal(await fs.readFile(path.join(target, '辅导/teacher/课堂记录/加法.md'), 'utf8'), '真实课堂与纠正');
  assert.equal(JSON.parse(await fs.readFile(path.join(target, 'web/data/pet-state.json'), 'utf8')).experience, 20);
  await assert.rejects(fs.access(path.join(target, 'web/data/desktop-providers.enc.json')));
  await initializeWorkspace(target);
  await assert.rejects(restoreBackup(backup, root), /空目录/);
  await assert.rejects(createBackup(root, path.join(root, 'web/data')), /资料目录/);
});
test('damaged backups are rejected before writing any restored data', async () => {
  const { base, root } = await fixture(), backup = await createBackup(root, base);
  const target = path.join(base, 'target'); await fs.mkdir(target);
  await fs.writeFile(path.join(backup, 'files/web/data/pet-state.json'), 'tampered');
  await assert.rejects(restoreBackup(backup, target), /校验/);
  assert.deepEqual(await fs.readdir(target), []);
});
test('backup manifest cannot restore traversal, case aliases or credentials', async () => {
  const { base, root } = await fixture(), backup = await createBackup(root, base);
  const file = path.join(backup, 'manifest.json'), manifest = JSON.parse(await fs.readFile(file, 'utf8'));
  for (const name of ['../outside', 'web/data/../outside', 'web/data/CON.txt', 'web/data/desktop-providers.enc.json']) {
    await fs.writeFile(file, JSON.stringify({ ...manifest, files: [...manifest.files, { path: name, bytes: 0, sha256: createHash('sha256').update('').digest('hex') }] }));
    await assert.rejects(inspectBackup(backup));
  }
  await fs.writeFile(file, JSON.stringify({ ...manifest, files: [...manifest.files, { ...manifest.files[0], path: manifest.files[0].path.toUpperCase() }] }));
  await assert.rejects(inspectBackup(backup));
});
test('backup rejects directory junctions rather than including external material', async () => {
  const { base, root } = await fixture();
  const outside = path.join(base, 'outside'); await fs.mkdir(outside);
  await fs.writeFile(path.join(outside, 'private.md'), 'not authorized');
  await fs.symlink(outside, path.join(root, '辅导/markdown/link'), 'junction');
  await assert.rejects(createBackup(root, base), /链接/);
});
