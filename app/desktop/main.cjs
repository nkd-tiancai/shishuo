const { app, BrowserWindow, dialog, session, safeStorage, Menu } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { randomBytes, randomUUID } = require('node:crypto');
const { freePort, waitForServer, stopServer } = require('./runtime.cjs');
const { initializeWorkspace } = require('./bootstrap.cjs');
const { installDataMenu } = require('./data-menu.cjs');

let child, window, quitting = false, maintenance = false;
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (window) { window.restore(); window.focus(); } });
  app.whenReady().then(start).catch(async error => {
    dialog.showErrorBox('Socratopia 启动失败', `${error.message}\n\n没有打开其他正在运行的服务。请检查资料目录与安装文件后重试。`);
    app.quit();
  });
}
async function readJSON(file) {
  try { return JSON.parse(await fs.readFile(file, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}
async function start() {
  const configDir = app.getPath('userData');
  await fs.mkdir(configDir, { recursive: true });
  const configFile = path.join(configDir, 'desktop-config.json');
  let config = await readJSON(configFile);
  const installationRoot = app.isPackaged ? path.dirname(app.getPath('exe')) : undefined;
  if (config) {
    try {
      if (typeof config.root !== 'string' || !path.isAbsolute(config.root)) throw new Error('资料目录配置无效');
      await initializeWorkspace(config.root, installationRoot, { mustExist: true });
    } catch (error) {
      const recovery = await dialog.showMessageBox({ type: 'warning', message: '无法打开原学习资料',
        detail: `${error.message}\n\n原位置：${config.root || '未设置'}\n可以重新选择移动后的原目录，或显式建立新空库。不会删除原资料；更换目录后需要重新确认笔记库。`,
        buttons: ['退出', '重新选择目录'], defaultId: 0, cancelId: 0 });
      if (recovery.response !== 1) return app.quit();
      config = null;
    }
  }
  if (!config) {
    const choice = await dialog.showOpenDialog({ title: '选择空文件夹或已有的 Socratopia 学习资料目录', properties: ['openDirectory', 'createDirectory'] });
    if (choice.canceled) return app.quit();
    config = { root: choice.filePaths[0] };
    if (typeof config.root !== 'string' || !path.isAbsolute(config.root)) throw new Error('资料目录配置无效');
    await initializeWorkspace(config.root, installationRoot);
  }
  await fs.writeFile(configFile + '.tmp', JSON.stringify(config));
  await fs.rename(configFile + '.tmp', configFile);
  if (!safeStorage.isEncryptionAvailable()) throw new Error('系统密钥保护不可用，未改用明文保存');
  const keyFile = path.join(configDir, 'secret-key.bin');
  let key;
  try { key = safeStorage.decryptString(await fs.readFile(keyFile)); }
  catch (error) {
    if (error.code !== 'ENOENT') throw new Error('无法解锁本机密钥，请勿删除原文件；可恢复学习资料并重新配置 API');
    key = randomBytes(32).toString('base64');
    await fs.writeFile(keyFile, safeStorage.encryptString(key), { flag: 'wx' });
  }
  const port = await freePort(), origin = `http://127.0.0.1:${port}`;
  const token = randomBytes(32).toString('hex'), instance = randomUUID();
  const serverDir = app.isPackaged ? path.join(process.resourcesPath, 'server') : path.resolve(__dirname, '../../work/desktop-release-20260921/server');
  await fs.access(path.join(serverDir, 'server.js'));
  const env = Object.fromEntries(['SYSTEMROOT', 'WINDIR', 'PATH', 'TEMP', 'TMP', 'APPDATA', 'LOCALAPPDATA', 'USERPROFILE'].filter(name => process.env[name]).map(name => [name, process.env[name]]));
  Object.assign(env, {
    ELECTRON_RUN_AS_NODE: '1', NODE_ENV: 'production', HOSTNAME: '127.0.0.1', PORT: String(port),
    CONTENT_ROOT: config.root, SOCRATOPIA_DESKTOP: '1', SOCRATOPIA_ACCESS_TOKEN: token,
    SOCRATOPIA_INSTANCE_ID: instance, SOCRATOPIA_SECRET_KEY: key,
    DEEPSEEK_API_KEY: '', MINIMAX_API_KEY: '', OPENAI_API_KEY: '',
    OBSIDIAN_VAULT_ROOT: config.obsidianRoot || path.join(config.root, 'unconfigured-vault'),
    OBSIDIAN_OUTPUT_RELATIVE: config.obsidianOutput || 'Socratopia',
  });
  child = spawn(process.execPath, [path.join(serverDir, 'server.js')], { cwd: serverDir, env, windowsHide: true, stdio: ['ignore', 'ignore', 'ignore'] });
  await waitForServer(child, origin, token, instance);
  child.on('error', () => { if (!quitting && !maintenance) { dialog.showErrorBox('本地服务出错', '请关闭后重新打开应用。学习文件不会因此被删除。'); app.quit(); } });
  child.on('exit', () => { if (!quitting && !maintenance) { dialog.showErrorBox('本地服务已停止', '请重新打开应用后重试未完成的操作。'); app.quit(); } });
  const localSession = session.fromPartition('persist:socratopia-desktop');
  localSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  localSession.on('will-download', (event, item) => {
    const url = new URL(item.getURL());
    if (url.origin !== origin || url.pathname !== '/api/notes/export') { event.preventDefault(); return; }
    item.setSaveDialogOptions({ title: '保存学习笔记', defaultPath: path.join(config.root, path.basename(item.getFilename())), filters: [{ name: 'Markdown', extensions: ['md'] }] });
  });
  localSession.webRequest.onBeforeSendHeaders({ urls: [`${origin}/*`] }, (details, callback) => {
    callback({ requestHeaders: { ...details.requestHeaders, 'x-socratopia-desktop': token } });
  });
  window = new BrowserWindow({ width: 1200, height: 850, minWidth: 650, minHeight: 500, title: 'Socratopia', show: false,
    webPreferences: { session: localSession, contextIsolation: true, nodeIntegration: false, sandbox: true } });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event, url) => { if (new URL(url).origin !== origin) event.preventDefault(); });
  window.once('ready-to-show', () => window.show());
  installDataMenu({ app, Menu, dialog, window, root: config.root, configFile, installationRoot, pauseService: async () => {
    maintenance = true;
    window.setEnabled(false);
    await stopServer(child);
  } });
  await window.loadURL(`${origin}/settings`);
}
app.on('window-all-closed', () => app.quit());
app.on('before-quit', event => {
  if (quitting) return;
  event.preventDefault(); quitting = true;
  stopServer(child).catch(error => dialog.showErrorBox('关闭服务失败', error.message)).finally(() => app.quit());
});
