const fs = require('node:fs/promises');
const path = require('node:path');
async function ordinaryDirectory(value) {
  const resolved = path.resolve(value), stat = await fs.lstat(resolved);
  if (!stat.isDirectory() || stat.isSymbolicLink() || (await fs.realpath(resolved)).toLowerCase() !== resolved.toLowerCase()) throw new Error('请选择普通目录，不使用符号链接或目录联接');
  return resolved;
}
async function readJSON(file, fallback) {
  try { return JSON.parse(await fs.readFile(file, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return fallback; throw error; }
}
async function save(file, value) {
  const temporary = file + '.tmp';
  await fs.writeFile(temporary, JSON.stringify(value, null, 2));
  await fs.rename(temporary, file);
}
async function configureDesktopVault(dataRoot, selectedVault, selectedOutput) {
  const root = await ordinaryDirectory(selectedVault), outputPath = await ordinaryDirectory(selectedOutput);
  const relative = path.relative(root, outputPath).replace(/\\/g, '/');
  if (!relative || path.isAbsolute(relative) || relative.split('/').some(p => !p || p.startsWith('.') || /[<>:"|?*\x00-\x1f]/.test(p) || /[. ]$/.test(p))) throw new Error('导出目录必须是知识库内的专用子目录，不能选择库根或隐藏配置目录');
  const configFile = path.join(dataRoot, 'web/data/obsidian-config.json');
  const linksFile = path.join(dataRoot, 'web/data/obsidian-links.json');
  const previous = await readJSON(configFile, null);
  const links = await readJSON(linksFile, []);
  if (!Array.isArray(links) || links.some(link => !link || !Array.isArray(link.versions))) throw new Error('笔记关联记录损坏，未更换目录');
  // Disable access before changing provenance; failure leaves access closed.
  if (previous) await save(configFile, { ...previous, enabled: false, grants: [] });
  if (!previous || path.resolve(previous.root).toLowerCase() !== root.toLowerCase()) {
    await save(linksFile, links.map(link => ({ ...link, active: false, versions: link.versions.map(version => ({ ...version, vaultRoot: version.vaultRoot || previous?.root || 'unknown' })) })));
  }
  await save(configFile, { root, output: relative, enabled: false, grants: [] });
  return { obsidianRoot: root, obsidianOutput: relative };
}
module.exports = { configureDesktopVault };
