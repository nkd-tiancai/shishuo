const fs = require('node:fs/promises');
const path = require('node:path');
async function assertDataLocation(root, installationRoot) {
  if (!installationRoot) return;
  let ancestor = path.resolve(root);
  const suffix = [];
  while (true) {
    try { ancestor = await fs.realpath(ancestor); break; }
    catch (error) {
      if (error.code !== 'ENOENT' || path.dirname(ancestor) === ancestor) throw error;
      suffix.unshift(path.basename(ancestor)); ancestor = path.dirname(ancestor);
    }
  }
  const relative = path.relative(await fs.realpath(installationRoot), path.join(ancestor, ...suffix));
  if (!relative || (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith(`..${path.sep}`))) {
    throw new Error('学习资料和备份必须保存在安装目录之外，请选择独立文件夹。');
  }
}
async function initializeWorkspace(root, installationRoot, { mustExist = false } = {}) {
  await assertDataLocation(root, installationRoot);
  const marker = path.join(root, 'socratopia-workspace.json');
  let existing;
  try { existing = JSON.parse(await fs.readFile(marker, 'utf8')); }
  catch (error) {
    if (error.code !== 'ENOENT') throw new Error('学习资料目录标识无法读取，请保留原目录并从备份恢复。');
    if (mustExist) throw new Error('找不到原学习资料目录或其标识。若移动过文件夹，请重新选择原目录；未创建空库。');
  }
  if (existing) {
    if (existing.version !== 1 || existing.product !== 'socratopia-desktop') throw new Error('Unsupported workspace version');
    if (!existing.initializing) {
      let index;
      try { index = JSON.parse(await fs.readFile(path.join(root, 'web/data/knowledge-index.json'), 'utf8')); }
      catch { throw new Error('课程索引缺失或无法读取，请保留原资料并从备份恢复；未重建空索引。'); }
      if (!index?.knowledgeBases || typeof index.knowledgeBases !== 'object' || Array.isArray(index.knowledgeBases) || !Array.isArray(index.papers)) {
        throw new Error('课程索引格式损坏，请保留原资料并从备份恢复。');
      }
      return;
    }
  } else {
    await fs.mkdir(root, { recursive: true });
    if ((await fs.readdir(root)).length) throw new Error('Choose an empty folder or an existing Socratopia desktop workspace');
    await fs.writeFile(marker, JSON.stringify({ version: 1, product: 'socratopia-desktop', initializing: true }), { flag: 'wx' });
  }
  for (const relative of ['辅导/markdown', '辅导/teacher/课堂记录', '辅导/机器学习论文', 'web/data/characters']) {
    await fs.mkdir(path.join(root, relative), { recursive: true });
  }
  try {
    await fs.writeFile(path.join(root, 'web/data/knowledge-index.json'), JSON.stringify({ knowledgeBases: {}, papers: [] }), { flag: 'wx' });
  } catch (error) { if (error.code !== 'EEXIST') throw error; }
  const pending = `${marker}.tmp`;
  await fs.writeFile(pending, JSON.stringify({ version: 1, product: 'socratopia-desktop', initializing: false }));
  await fs.rename(pending, marker);
}
module.exports = { initializeWorkspace, assertDataLocation };
