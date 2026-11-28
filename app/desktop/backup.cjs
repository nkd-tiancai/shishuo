const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');

const roots = ['辅导/markdown', '辅导/teacher', '辅导/机器学习论文', 'web/data'];
const marker = 'socratopia-workspace.json';
const MAX_FILE = 256 * 1024 * 1024, MAX_TOTAL = 2 * 1024 * 1024 * 1024, MAX_FILES = 20000;
const hash = buffer => createHash('sha256').update(buffer).digest('hex');
function allowed(relative) {
  if (typeof relative !== 'string' || relative.length > 1000 || relative.includes('\\')) return false;
  const parts = relative.split('/');
  if (parts.some(p => !p || p.startsWith('.') || /[<>:"|?*\x00-\x1f]/.test(p) || /[. ]$/.test(p) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(p))) return false;
  if (parts.some(p => /^(?:desktop-providers\.enc\.json|providers\.json|obsidian-config\.json|secret-key\.bin)$/i.test(p) || /\.log$|\.tmp(?:\.|$)/i.test(p))) return false;
  return relative === marker || roots.some(root => relative.startsWith(root + '/'));
}
async function realDirectory(directory) {
  const resolved = path.resolve(directory), stat = await fs.lstat(resolved);
  const real = await fs.realpath(resolved);
  if (!stat.isDirectory() || stat.isSymbolicLink() || real.toLowerCase() !== resolved.toLowerCase()) throw new Error('目录不能是符号链接或目录联接');
  return resolved;
}
function inside(root, target) {
  const relative = path.relative(root, target);
  return !relative || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative));
}
async function checkedFile(root, relative) {
  let current = root;
  for (const component of relative.split('/')) {
    current = path.join(current, component);
    if ((await fs.lstat(current)).isSymbolicLink()) throw new Error('不备份或恢复符号链接');
  }
  const stat = await fs.stat(current);
  if (!stat.isFile() || stat.nlink > 1 || stat.size > MAX_FILE) throw new Error('文件类型或大小不符合备份限制');
  return current;
}
async function readStable(file) {
  const before = await fs.stat(file);
  if (before.size > MAX_FILE) throw new Error('文件超过备份限制');
  const bytes = await fs.readFile(file), after = await fs.stat(file);
  if (bytes.length !== before.size || before.size !== after.size || before.mtimeMs !== after.mtimeMs) throw new Error('资料在备份期间发生变化，请关闭学习操作后重试');
  return bytes;
}
async function workspaceMarker(root) {
  const data = JSON.parse(await fs.readFile(await checkedFile(root, marker), 'utf8'));
  if (data.version !== 1 || data.product !== 'socratopia-desktop' || data.initializing) throw new Error('不是已初始化的桌面学习资料目录');
}

// Caller stops the local service first so related files form one consistent snapshot.
async function createBackup(source, destination) {
  const root = await realDirectory(source), parent = await realDirectory(destination);
  if (inside(root, parent)) throw new Error('备份位置不能位于当前资料目录内');
  await workspaceMarker(root);
  const selected = [marker];
  async function walk(relative) {
    const directory = path.join(root, relative);
    if ((await fs.lstat(directory)).isSymbolicLink()) throw new Error('不备份符号链接或目录联接');
    for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
      const name = `${relative}/${entry.name}`;
      if (entry.isSymbolicLink()) throw new Error('不备份符号链接或目录联接');
      if (!allowed(name)) continue;
      if (entry.isDirectory()) await walk(name);
      else if (entry.isFile()) selected.push(name);
      else throw new Error('资料含不支持的文件类型');
      if (selected.length > MAX_FILES) throw new Error('备份文件数量超过限制');
    }
  }
  for (const rootPath of roots) await walk(rootPath);
  const directory = await fs.mkdtemp(path.join(parent, 'Socratopia-backup-'));
  const manifest = { product: 'socratopia-backup', version: 1, createdAt: new Date().toISOString(), files: [] };
  let total = 0;
  for (const relative of selected) {
    const bytes = await readStable(await checkedFile(root, relative));
    total += bytes.length;
    if (total > MAX_TOTAL) throw new Error('备份超过 2GB 限制');
    const dest = path.join(directory, 'files', relative);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.writeFile(dest, bytes, { flag: 'wx' });
    manifest.files.push({ path: relative, bytes: bytes.length, sha256: hash(bytes) });
  }
  // A manifest is the completion marker; interrupted copies are never restorable.
  await fs.writeFile(path.join(directory, 'manifest.json'), JSON.stringify(manifest, null, 2), { flag: 'wx' });
  return directory;
}
async function inspectBackup(source) {
  const root = await realDirectory(source);
  const manifestFile = await checkedFile(root, 'manifest.json');
  if ((await fs.stat(manifestFile)).size > 8 * 1024 * 1024) throw new Error('备份清单过大');
  const manifest = JSON.parse(await fs.readFile(manifestFile, 'utf8'));
  if (manifest.product !== 'socratopia-backup' || manifest.version !== 1 || !Array.isArray(manifest.files) || !manifest.files.length || manifest.files.length > MAX_FILES) throw new Error('备份清单无效或版本不支持');
  const names = new Set(); let total = 0;
  for (const entry of manifest.files) {
    if (!entry || !allowed(entry.path) || names.has(entry.path.toLowerCase()) || !Number.isSafeInteger(entry.bytes) || entry.bytes < 0 || entry.bytes > MAX_FILE || !/^[a-f0-9]{64}$/.test(entry.sha256)) throw new Error('备份清单含非法路径、密钥或重复文件');
    names.add(entry.path.toLowerCase()); total += entry.bytes;
    if (total > MAX_TOTAL) throw new Error('备份总量超过限制');
    const file = await checkedFile(root, `files/${entry.path}`), bytes = await readStable(file);
    if (bytes.length !== entry.bytes || hash(bytes) !== entry.sha256) throw new Error('备份文件校验失败，未恢复');
  }
  if (!names.has(marker) || !names.has('web/data/knowledge-index.json')) throw new Error('备份缺少工作区标识或课程索引');
  await workspaceMarker(path.join(root, 'files'));
  return manifest;
}
async function restoreBackup(source, destination) {
  const root = await realDirectory(source), target = await realDirectory(destination);
  if (inside(root, target) || inside(target, root) || (await fs.readdir(target)).length) throw new Error('恢复必须选择独立的新空目录，不覆盖现有资料');
  const manifest = await inspectBackup(root);
  // Validate every file before touching the target; recheck each during copying.
  for (const entry of manifest.files.filter(entry => entry.path !== marker)) {
    const bytes = await readStable(await checkedFile(root, `files/${entry.path}`));
    if (bytes.length !== entry.bytes || hash(bytes) !== entry.sha256) throw new Error('备份在恢复期间改变，校验失败；请保留源备份并改用新空目录');
    const file = path.join(target, entry.path);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, bytes, { flag: 'wx' });
  }
  for (const relative of [...roots, '辅导/teacher/课堂记录', 'web/data/characters']) await fs.mkdir(path.join(target, relative), { recursive: true });
  await fs.writeFile(path.join(target, marker), JSON.stringify({ version: 1, product: 'socratopia-desktop', initializing: false }), { flag: 'wx' });
  return { root: target, files: manifest.files.length };
}
module.exports = { createBackup, inspectBackup, restoreBackup };
