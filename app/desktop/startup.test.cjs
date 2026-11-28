const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { initializeWorkspace } = require('./bootstrap.cjs');

async function startFixture({ recovery = 0, selected, fresh = false } = {}) {
  const base = await fs.mkdtemp(path.resolve(__dirname, '../../work/desktop-release-20260921/startup-test-'));
  const profile = path.join(base, 'profile');
  await fs.mkdir(profile);
  const oldRoot = path.join(base, 'moved-away'), configFile = path.join(profile, 'desktop-config.json');
  if (!fresh) await fs.writeFile(configFile, JSON.stringify({ root: oldRoot, obsidianRoot: 'old-vault' }));
  const events = [];
  let running;
  const app = new EventEmitter();
  Object.assign(app, { isPackaged: false, requestSingleInstanceLock: () => true, quit: () => events.push('quit'),
    getPath: () => profile, whenReady: () => ({ then: fn => { running = fn(); return running; } }) });
  class Window {
    constructor() { this.webContents = { setWindowOpenHandler() {}, on() {} }; }
    once() {}
    async loadURL() { events.push('loaded'); }
  }
  const electron = { app, BrowserWindow: Window, Menu: {},
    safeStorage: { isEncryptionAvailable: () => true, encryptString: key => Buffer.from(key), decryptString: bytes => bytes.toString() },
    session: { fromPartition: () => ({ setPermissionRequestHandler() {}, on() {}, webRequest: { onBeforeSendHeaders() {} } }) },
    dialog: {
      showMessageBox: async options => { events.push(options.message); return { response: recovery }; },
      showOpenDialog: async () => { events.push('pick'); return { canceled: !selected, filePaths: selected ? [selected] : [] }; },
      showErrorBox: (_title, message) => events.push(`error:${message}`),
    },
  };
  const modules = {
    electron,
    'node:child_process': { spawn: (_exe, _args, options) => { events.push(`spawn:${options.env.CONTENT_ROOT}`); return new EventEmitter(); } },
    './runtime.cjs': { freePort: async () => 12345, waitForServer: async () => {}, stopServer: async () => {} },
    './data-menu.cjs': { installDataMenu() {} },
  };
  new Function('require', '__dirname', await fs.readFile(path.join(__dirname, 'main.cjs'), 'utf8'))(name => modules[name] || require(name), __dirname);
  await running;
  return { events, oldRoot, configFile };
}

test('missing saved directory requires confirmation; cancel never creates data or launches server', async () => {
  const result = await startFixture();
  assert.deepEqual(result.events, ['无法打开原学习资料', 'quit']);
  await assert.rejects(fs.access(result.oldRoot));
  assert.equal(JSON.parse(await fs.readFile(result.configFile, 'utf8')).root, result.oldRoot);
});

test('reselecting a moved workspace preserves its index and resets old external vault location', async () => {
  const selected = await fs.mkdtemp(path.resolve(__dirname, '../../work/desktop-release-20260921/relocated-'));
  await initializeWorkspace(selected);
  const file = path.join(selected, 'web/data/knowledge-index.json');
  const index = JSON.stringify({ knowledgeBases: { retained: { label: 'My course' } }, papers: [] });
  await fs.writeFile(file, index);
  const result = await startFixture({ recovery: 1, selected });
  assert.deepEqual(result.events, ['无法打开原学习资料', 'pick', `spawn:${selected}`, 'loaded']);
  assert.deepEqual(JSON.parse(await fs.readFile(result.configFile, 'utf8')), { root: selected });
  assert.equal(await fs.readFile(file, 'utf8'), index);
  await assert.rejects(fs.access(result.oldRoot));
});

test('canceling a first-run directory picker leaves no configuration', async () => {
  const result = await startFixture({ fresh: true });
  assert.deepEqual(result.events, ['pick', 'quit']);
  await assert.rejects(fs.access(result.configFile));
});
