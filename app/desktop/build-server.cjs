const fs = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { initializeWorkspace } = require('./bootstrap.cjs');
const { packageServer } = require('./package-server.cjs');
const { writeLicenseNotices } = require('./license-notices.cjs');
const web = path.resolve(__dirname, '../../web');
const work = path.resolve(__dirname, '../../work/desktop-release-20260921');
const sourceDirs = ['app', 'components', 'lib', 'public', 'types'];
const sourceFiles = ['package.json', 'package-lock.json', 'tsconfig.json', 'next-env.d.ts', 'next.config.ts', 'proxy.ts', 'postcss.config.mjs'];
function run(entry, args, cwd, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [entry, ...args], { cwd, env, windowsHide: true, stdio: 'inherit' });
    child.once('error', reject);
    child.once('exit', code => code === 0 ? resolve() : reject(new Error(`Build step failed (${code})`)));
  });
}
async function main() {
  if (!process.env.npm_execpath) throw new Error('Run with npm run build:server');
  await fs.mkdir(work, { recursive: true });
  const stage = await fs.mkdtemp(path.join(work, 'build-'));
  const buildWorkspace = path.join(stage, 'build-workspace');
  await initializeWorkspace(buildWorkspace);
  for (const item of [...sourceDirs, ...sourceFiles]) {
    try { await fs.cp(path.join(web, item), path.join(stage, item), { recursive: true, filter: src => !src.includes(`${path.sep}__tests__${path.sep}`) && !src.endsWith('.test.ts') }); }
    catch (error) { if (error.code !== 'ENOENT' || !['types', 'public'].includes(item)) throw error; }
  }
  const env = Object.fromEntries(['SYSTEMROOT', 'WINDIR', 'PATH', 'APPDATA', 'LOCALAPPDATA', 'USERPROFILE'].filter(name => process.env[name]).map(name => [name, process.env[name]]));
  await fs.mkdir(path.join(work, 'tmp'), { recursive: true });
  Object.assign(env, { TEMP: path.join(work, 'tmp'), TMP: path.join(work, 'tmp'), CONTENT_ROOT: buildWorkspace, NEXT_TELEMETRY_DISABLED: '1', SOCRATOPIA_BUILD: 'desktop', npm_config_cache: path.join(work, 'npm-cache') });
  await run(process.env.npm_execpath, ['ci', '--ignore-scripts', '--no-audit', '--no-fund'], stage, env);
  await run(path.join(stage, 'node_modules/next/dist/bin/next'), ['build'], stage, env);
  const result = path.join(stage, '.next/standalone');
  await fs.cp(path.join(stage, '.next/static'), path.join(result, '.next/static'), { recursive: true });
  await fs.cp(path.join(stage, 'public'), path.join(result, 'public'), { recursive: true });
  const portable = path.join(stage, 'portable-server');
  await packageServer(result, portable, path.join(stage, 'node_modules'));
  const notices = await writeLicenseNotices(stage, path.join(portable, 'THIRD-PARTY-NOTICES.txt'));
  console.log(`Dependency notices: ${notices.packages} packages; ${notices.missing.length} require manual license review`);
  const target = path.join(work, 'server');
  try { await fs.rename(target, path.join(work, `previous-server-${Date.now()}`)); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  await fs.rename(portable, target);
  console.log(`Desktop server verified and staged: ${target}`);
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
