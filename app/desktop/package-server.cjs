const fs = require('node:fs/promises');
const path = require('node:path');

function within(root, target) {
  const relative = path.relative(root, target);
  return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative));
}
async function audit(dir, roots, ancestors = new Set()) {
  const real = await fs.realpath(dir);
  if (!roots.some(root => within(root, real))) throw new Error('Build link points outside the isolated dependency roots');
  if (ancestors.has(real)) throw new Error('Cyclic build link');
  const next = new Set(ancestors).add(real);
  for (const item of await fs.readdir(dir, { withFileTypes: true })) {
    if (/^\.env(?:\.|$)|\.(?:db|sqlite|log)$/i.test(item.name) || ['providers.json', 'desktop-providers.enc.json', 'pet-state.json', 'obsidian-config.json'].includes(item.name)) throw new Error(`Private artifact rejected: ${item.name}`);
    const file = path.join(dir, item.name);
    if (item.isSymbolicLink()) {
      const resolved = await fs.realpath(file);
      if (!roots.some(root => within(root, resolved))) throw new Error('Build link points outside the isolated dependency roots');
      if ((await fs.stat(file)).isDirectory()) await audit(file, roots, next);
    } else if (item.isDirectory()) await audit(file, roots, next);
  }
}
async function packageServer(source, target, dependencies) {
  await audit(source, [await fs.realpath(source), await fs.realpath(dependencies)]);
  await fs.cp(source, target, { recursive: true, dereference: true, errorOnExist: true, force: false });
  await audit(target, [await fs.realpath(target)]);
}
module.exports = { packageServer };
