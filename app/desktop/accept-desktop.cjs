const { app } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const work = path.resolve(__dirname, '../../work/desktop-release-20260921');
const testRoot = fs.mkdtempSync(path.join(work, 'desktop-ui-'));
const profile = path.join(testRoot, 'profile');
fs.mkdirSync(profile);
app.setPath('userData', profile);
app.setPath('sessionData', profile);
app.setPath('logs', path.join(testRoot, 'logs'));
fs.writeFileSync(path.join(profile, 'desktop-config.json'), JSON.stringify({ root: path.join(testRoot, 'learning') }));
console.log(`Isolated desktop acceptance: ${testRoot}`);
async function start() {
  if (process.argv.includes('--roles-fixture')) {
    const root = path.join(testRoot, 'learning');
    await require('./bootstrap.cjs').initializeWorkspace(root);
    fs.writeFileSync(path.join(root, 'web/data/knowledge-index.json'), JSON.stringify({ knowledgeBases: { demo: { label: '验收课程', order: ['demo'], concepts: { demo: { slug: 'demo', title: '角色名单验收', file: 'demo.md', concepts: ['加法'], prerequisites: [], professor: '旧名字', difficulty: 1 } } } }, papers: [] }));
    fs.writeFileSync(path.join(root, '辅导/markdown/demo.md'), '# 加法\n1 + 1 = 2');
  }
  if (process.argv.includes('--hidden-fixture')) {
    const electron = require('electron');
    const testElectron = { ...electron, BrowserWindow: class extends electron.BrowserWindow {
      constructor(options) { super({ ...options, webPreferences: { ...options.webPreferences, offscreen: true, backgroundThrottling: false } }); }
      show() {}
    }, dialog: { ...electron.dialog, showErrorBox: (title, message) => { console.error(title, message); app.exit(1); } } };
    new Function('require', '__dirname', fs.readFileSync(path.join(__dirname, 'main.cjs'), 'utf8'))(name => name === 'electron' ? testElectron : require(name), __dirname);
  } else require('./main.cjs');
}
start().catch(error => { console.error(error); app.exit(1); });
