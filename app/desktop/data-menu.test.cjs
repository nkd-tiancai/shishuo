const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { installDataMenu } = require('./data-menu.cjs');
const { initializeWorkspace } = require('./bootstrap.cjs');
const { createBackup } = require('./backup.cjs');

async function fixture() {
  const base = await fs.mkdtemp(path.resolve(__dirname, '../../work/desktop-release-20260921/menu-test-'));
  const root = path.join(base, 'learning'), configFile = path.join(base, 'desktop-config.json');
  await initializeWorkspace(root);
  await fs.writeFile(configFile, JSON.stringify({ root, obsidianRoot: 'old-vault' }));
  return { base, root, configFile };
}
function menu(options, selections, confirm = 1) {
  let template;
  const events = [];
  installDataMenu({ ...options, window: {},
    app: { relaunch: () => events.push('relaunch'), quit: () => events.push('quit') },
    Menu: { buildFromTemplate: value => value, setApplicationMenu: value => { template = value; } },
    dialog: {
      showOpenDialog: async () => { const selected = selections.shift(); return { canceled: !selected, filePaths: selected ? [selected] : [] }; },
      showMessageBox: async (_window, message) => { events.push(message.type); return { response: confirm }; },
      showErrorBox: (_title, message) => events.push(`error:${message}`),
    },
    pauseService: async () => { events.push('stop'); },
  });
  return { click: index => template[0].submenu[index].click(), events };
}
test('canceling data operations leaves the running service and profile untouched', async () => {
  const f = await fixture(), original = await fs.readFile(f.configFile, 'utf8');
  const m = menu(f, [f.base], 0);
  await m.click(0);
  assert.deepEqual(m.events, ['question']);
  assert.equal(await fs.readFile(f.configFile, 'utf8'), original);
});
test('backup stops the service, reports its result and relaunches exactly once', async () => {
  const f = await fixture(), m = menu(f, [f.base]);
  await m.click(0);
  assert.deepEqual(m.events, ['question', 'stop', 'info', 'relaunch', 'quit']);
  assert.equal((await fs.readdir(f.base)).filter(name => name.startsWith('Socratopia-backup-')).length, 1);
});
test('backup rejects an installation-directory destination without stopping the service', async () => {
  const f = await fixture(), installation = path.join(f.base, 'installed');
  await fs.mkdir(installation);
  const m = menu({ ...f, installationRoot: installation }, [installation]);
  await m.click(0);
  assert.equal(m.events.length, 1);
  assert.match(m.events[0], /error:.*安装目录/);
  assert.deepEqual(await fs.readdir(installation), []);
});
test('restore switches only to a validated independent copy and clears external vault location', async () => {
  const f = await fixture(), backup = await createBackup(f.root, f.base);
  const restored = path.join(f.base, 'restored'); await fs.mkdir(restored);
  const m = menu(f, [backup, restored]);
  await m.click(1);
  assert.deepEqual(m.events, ['question', 'stop', 'info', 'relaunch', 'quit']);
  assert.deepEqual(JSON.parse(await fs.readFile(f.configFile, 'utf8')), { root: restored });
  await fs.access(path.join(f.root, 'web/data/knowledge-index.json'));
});
