const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { initializeWorkspace } = require('./bootstrap.cjs');
test('learning data cannot live inside the installation directory, including junction aliases', async () => {
  const base = await fs.mkdtemp(path.resolve(__dirname, '../../work/desktop-release-20260921/install-boundary-'));
  const installation = path.join(base, 'installed'); await fs.mkdir(installation);
  const data = path.join(installation, 'learning');
  await assert.rejects(initializeWorkspace(data, installation), /安装目录/);
  await assert.rejects(fs.access(data));
  const alias = path.join(base, 'alias'); await fs.symlink(installation, alias, 'junction');
  await assert.rejects(initializeWorkspace(path.join(alias, 'learning'), installation), /安装目录/);
  await initializeWorkspace(path.join(base, 'independent-data'), installation);
});
test('fresh workspace is initialized once without personal material, existing folders refused', async () => {
  const work = path.resolve(__dirname, '../../work/desktop-release-20260921');
  await fs.mkdir(work, { recursive: true });
  const root = await fs.mkdtemp(path.join(work, 'bootstrap-'));
  await initializeWorkspace(root);
  const file = path.join(root, 'web/data/knowledge-index.json');
  assert.deepEqual(JSON.parse(await fs.readFile(file, 'utf8')).knowledgeBases, {});
  await fs.writeFile(file, JSON.stringify({ knowledgeBases: { mycourse: {} }, papers: [] }));
  await initializeWorkspace(root);
  assert.ok(JSON.parse(await fs.readFile(file, 'utf8')).knowledgeBases.mycourse);
  const unknown = await fs.mkdtemp(path.join(work, 'not-our-data-'));
  await fs.writeFile(path.join(unknown, 'private.txt'), 'keep');
  await assert.rejects(initializeWorkspace(unknown), /empty/);
  assert.equal(await fs.readFile(path.join(unknown, 'private.txt'), 'utf8'), 'keep');
});

test('initialization resumes only a recognized incomplete workspace without replacing courses', async () => {
  const root = await fs.mkdtemp(path.resolve(__dirname, '../../work/desktop-release-20260921/interrupted-'));
  const marker = path.join(root, 'socratopia-workspace.json');
  await fs.writeFile(marker, JSON.stringify({ version: 1, product: 'socratopia-desktop', initializing: true }));
  await fs.mkdir(path.join(root, 'web/data'), { recursive: true });
  const index = path.join(root, 'web/data/knowledge-index.json');
  await fs.writeFile(index, '{"knowledgeBases":{"saved":{}},"papers":[]}');
  await initializeWorkspace(root);
  await fs.access(path.join(root, '辅导/teacher/课堂记录'));
  assert.ok(JSON.parse(await fs.readFile(index, 'utf8')).knowledgeBases.saved);
  assert.equal(JSON.parse(await fs.readFile(marker, 'utf8')).initializing, false);
});

test('a saved workspace that moved or lost its marker is not silently replaced', async () => {
  const base = await fs.mkdtemp(path.resolve(__dirname, '../../work/desktop-release-20260921/missing-workspace-'));
  const missing = path.join(base, 'moved-away');
  await assert.rejects(initializeWorkspace(missing, undefined, { mustExist: true }), /资料目录/);
  await assert.rejects(fs.access(missing));
  const empty = path.join(base, 'empty');
  await fs.mkdir(empty);
  await assert.rejects(initializeWorkspace(empty, undefined, { mustExist: true }), /资料目录/);
  assert.deepEqual(await fs.readdir(empty), []);
  const valid = path.join(base, 'valid');
  await initializeWorkspace(valid);
  await initializeWorkspace(valid, undefined, { mustExist: true });
});

test('completed workspace with missing or damaged course index is not presented as empty', async () => {
  const root = await fs.mkdtemp(path.resolve(__dirname, '../../work/desktop-release-20260921/damaged-index-'));
  await initializeWorkspace(root);
  const index = path.join(root, 'web/data/knowledge-index.json');
  await fs.rename(index, index + '.saved');
  await assert.rejects(initializeWorkspace(root, undefined, { mustExist: true }), /课程索引/);
  await assert.rejects(fs.access(index));
  for (const invalid of ['{broken', 'null', '{}', '{"knowledgeBases":[],"papers":[]}']) {
    await fs.writeFile(index, invalid);
    await assert.rejects(initializeWorkspace(root, undefined, { mustExist: true }), /课程索引/);
    assert.equal(await fs.readFile(index, 'utf8'), invalid);
  }
});
