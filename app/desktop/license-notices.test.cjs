const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { writeLicenseNotices } = require('./license-notices.cjs');
test('license inventory preserves shipped notices, excludes dev and flags absent texts', async () => {
  const root = await fs.mkdtemp(path.resolve(__dirname, '../../work/desktop-release-20260921/notices-test-'));
  await fs.writeFile(path.join(root, 'package-lock.json'), JSON.stringify({ packages: {
    '': {}, 'node_modules/public-a': { version: '1.0.0' }, 'node_modules/public-b': { version: '1.0.0' },
    'node_modules/dev-only': { dev: true }, 'node_modules/other-os': { optional: true },
  } }));
  for (const name of ['public-a', 'public-b']) {
    await fs.mkdir(path.join(root, 'node_modules', name), { recursive: true });
    await fs.writeFile(path.join(root, 'node_modules', name, 'package.json'), JSON.stringify({ name, version: '1.0.0', license: 'MIT' }));
  }
  await fs.writeFile(path.join(root, 'node_modules/public-a/LICENSE'), 'Copyright retained verbatim');
  const output = path.join(root, 'notices.txt'), result = await writeLicenseNotices(root, output);
  assert.deepEqual(result, { packages: 2, missing: ['public-b@1.0.0'] });
  const text = await fs.readFile(output, 'utf8');
  assert.match(text, /Copyright retained verbatim/);
  assert.doesNotMatch(text, /dev-only|other-os/);
  assert.ok(!text.includes(root));
});

test('supplementary notices require exact package version and verified source bytes', async () => {
  const root = await fs.mkdtemp(path.resolve(__dirname, '../../work/desktop-release-20260921/notices-test-'));
  const licenses = path.join(root, 'licenses'), folder = path.join(root, 'node_modules/example');
  await fs.mkdir(licenses); await fs.mkdir(folder, { recursive: true });
  await fs.writeFile(path.join(root, 'package-lock.json'), JSON.stringify({ packages: { 'node_modules/example': { version: '1.0.0' } } }));
  await fs.writeFile(path.join(folder, 'package.json'), JSON.stringify({ name: 'example', version: '1.0.0', license: 'MIT' }));
  const text = 'Copyright original author. Permission is hereby granted.';
  await fs.writeFile(path.join(licenses, 'example.txt'), text);
  const manifest = { 'example@1.0.0': { file: 'example.txt', license: 'MIT', source: 'https://example.org/version-1/LICENSE', sha256: createHash('sha256').update(text).digest('hex') } };
  await fs.writeFile(path.join(licenses, 'sources.json'), JSON.stringify(manifest));
  const output = path.join(root, 'notices.txt');
  assert.deepEqual((await writeLicenseNotices(root, output, licenses)).missing, []);
  assert.match(await fs.readFile(output, 'utf8'), /https:\/\/example.org\/version-1\/LICENSE/);
  await fs.writeFile(path.join(licenses, 'example.txt'), 'changed');
  await assert.rejects(writeLicenseNotices(root, output, licenses), /hash/i);
  await fs.writeFile(path.join(folder, 'package.json'), JSON.stringify({ name: 'example', version: '2.0.0', license: 'MIT' }));
  assert.deepEqual((await writeLicenseNotices(root, output, licenses)).missing, ['example@2.0.0']);
});

test('Next bundled dependency licenses are retained, not just the parent MIT notice', async () => {
  const root = await fs.mkdtemp(path.resolve(__dirname, '../../work/desktop-release-20260921/notices-test-'));
  const next = path.join(root, 'node_modules/next');
  await fs.mkdir(path.join(next, 'dist/compiled/example'), { recursive: true });
  await fs.writeFile(path.join(root, 'package-lock.json'), JSON.stringify({ packages: { 'node_modules/next': { version: '1.0.0' } } }));
  await fs.writeFile(path.join(next, 'package.json'), JSON.stringify({ name: 'next', version: '1.0.0', license: 'MIT' }));
  await fs.writeFile(path.join(next, 'LICENSE'), 'Parent copyright');
  await fs.writeFile(path.join(next, 'dist/compiled/example/LICENSE'), 'Bundled author copyright');
  const output = path.join(root, 'notices.txt');
  await writeLicenseNotices(root, output);
  assert.match(await fs.readFile(output, 'utf8'), /Bundled author copyright/);
});
