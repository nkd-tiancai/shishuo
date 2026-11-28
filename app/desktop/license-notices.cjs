const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const noticeName = /^(licen[sc]e|copying|notice)([.-]|$)/i;

async function bundledNotices(folder, relative = 'dist/compiled') {
  let entries;
  try { entries = await fs.readdir(path.join(folder, relative), { withFileTypes: true }); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
  const result = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const child = path.join(relative, entry.name);
    if (entry.isDirectory()) result.push(...await bundledNotices(folder, child));
    else if (entry.isFile() && noticeName.test(entry.name)) result.push(`Bundled notice: ${child.replace(/\\/g, '/')}\n${await fs.readFile(path.join(folder, child), 'utf8')}`);
  }
  return result;
}

async function writeLicenseNotices(stage, output, licenseDir = path.join(__dirname, 'licenses')) {
  const lock = JSON.parse(await fs.readFile(path.join(stage, 'package-lock.json'), 'utf8'));
  const supplements = JSON.parse(await fs.readFile(path.join(licenseDir, 'sources.json'), 'utf8'));
  const sections = ['Socratopia third-party dependency notices\nGenerated from the locked production dependency tree.\nElectron and Chromium notices are distributed beside the executable.\nThis inventory is not a statement that the application itself has a settled redistribution license.'];
  const missing = [];
  for (const [relative, dependency] of Object.entries(lock.packages || {}).sort(([a], [b]) => a.localeCompare(b))) {
    if (!relative || dependency.dev) continue;
    if (!relative.startsWith('node_modules/') || relative.split('/').some(part => part === '..') || path.isAbsolute(relative)) throw new Error('Invalid dependency path');
    const folder = path.join(stage, relative);
    let metadata;
    try { metadata = JSON.parse(await fs.readFile(path.join(folder, 'package.json'), 'utf8')); }
    catch (error) { if (error.code === 'ENOENT' && dependency.optional) continue; throw error; }
    const identity = `${metadata.name}@${metadata.version}`;
    const license = typeof metadata.license === 'string' ? metadata.license : metadata.license?.type || dependency.license || 'UNDECLARED';
    const texts = [];
    for (const entry of await fs.readdir(folder, { withFileTypes: true })) {
      if (entry.isFile() && noticeName.test(entry.name)) {
        texts.push(`${entry.name}\n${await fs.readFile(path.join(folder, entry.name), 'utf8')}`);
      }
    }
    const extra = supplements[identity];
    if (!texts.length && extra) {
      if (!/^[a-z0-9.-]+\.txt$/i.test(extra.file) || extra.license !== license || !/^https:\/\//.test(extra.source)) throw new Error(`Invalid license source: ${identity}`);
      const original = await fs.readFile(path.join(licenseDir, extra.file));
      if (createHash('sha256').update(original).digest('hex') !== extra.sha256) throw new Error(`License source hash mismatch: ${identity}`);
      texts.push(`Upstream license source: ${extra.source}\nSource SHA-256: ${extra.sha256}\n${original.toString('utf8')}`);
    }
    if (!texts.length || license === 'UNDECLARED') missing.push(identity);
    if (metadata.name === 'next') texts.push(...await bundledNotices(folder));
    sections.push(`${identity}\nDeclared license: ${license}\n${texts.length ? texts.join('\n\n') : 'License text not present at package root; manual review required.'}`);
  }
  sections.push(`Manual license review required (${missing.length}):\n${missing.join('\n') || 'None identified by this limited dependency notice inventory.'}`);
  await fs.writeFile(output, sections.join('\n\n' + '='.repeat(72) + '\n\n') + '\n');
  return { packages: sections.length - 2, missing };
}
module.exports = { writeLicenseNotices };
