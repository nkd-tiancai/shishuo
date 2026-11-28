const fs = require('node:fs/promises');
const { createBackup, inspectBackup, restoreBackup } = require('./backup.cjs');
const { configureDesktopVault } = require('./vault.cjs');
const { assertDataLocation } = require('./bootstrap.cjs');

function installDataMenu({ app, Menu, dialog, window, root, configFile, installationRoot, pauseService }) {
  let busy = false;
  async function pick(title) {
    const result = await dialog.showOpenDialog(window, { title, properties: ['openDirectory', 'createDirectory'] });
    return result.canceled ? null : result.filePaths[0];
  }
  async function run(kind) {
    if (busy) return;
    busy = true;
    let stopped = false;
    try {
      if (kind === 'vault') {
        const vault = await pick('选择你自己的 Obsidian 知识库根目录');
        if (!vault) return;
        const output = await pick('选择知识库内的专用导出子目录（可新建）');
        if (!output) return;
        const confirm = await dialog.showMessageBox(window, { type: 'question', buttons: ['取消', '确认并重启'], defaultId: 0, cancelId: 0, message: '连接所选笔记库？', detail: `库：${vault}\n输出：${output}\n\n不会扫描笔记正文。旧浏览授权会撤销，历史记录保留；重启后请在笔记连接页确认启用。正在生成的回复会中断，请先等其结束。` });
        if (confirm.response !== 1) return;
        stopped = true; await pauseService();
        const selected = await configureDesktopVault(root, vault, output);
        const temporary = configFile + '.tmp';
        await fs.writeFile(temporary, JSON.stringify({ root, ...selected }));
        await fs.rename(temporary, configFile);
        return;
      }
      const source = kind === 'restore' ? await pick('选择包含 manifest.json 的 Socratopia 备份文件夹') : root;
      if (!source) return;
      const manifest = kind === 'restore' ? await inspectBackup(source) : null;
      const destination = await pick(kind === 'restore' ? '选择新的空文件夹恢复学习资料' : '选择备份保存位置（不能在学习资料目录内）');
      if (!destination) return;
      await assertDataLocation(destination, installationRoot);
      const confirmation = await dialog.showMessageBox(window, {
        type: 'question', buttons: ['取消', '继续'], defaultId: 0, cancelId: 0,
        message: kind === 'restore' ? `恢复 ${manifest.files.length} 个文件到新目录？` : '备份完整学习资料？',
        detail: `${kind === 'restore' ? '原资料不覆盖。恢复后切换到新目录，需重新填写 API 并确认笔记库授权。' : '包含教材、课堂、私聊和学习进度，是未加密的本地备份，不包含 API 配置密钥或外部 Obsidian 原文。'}\n\n请先等待正在生成的回复结束，未完成回复可能被中断。操作期间本地服务会停止，完成后应用重启。\n目标：${destination}`,
      });
      if (confirmation.response !== 1) return;
      stopped = true;
      await pauseService();
      let saved;
      if (kind === 'restore') {
        const restored = await restoreBackup(source, destination);
        const temporary = configFile + '.tmp';
        await fs.writeFile(temporary, JSON.stringify({ root: restored.root }));
        await fs.rename(temporary, configFile);
        saved = restored.root;
      } else saved = await createBackup(root, destination);
      await dialog.showMessageBox(window, { type: 'info', message: kind === 'restore' ? '资料已恢复' : '备份已完成', detail: saved, buttons: ['重启应用'] });
    } catch (error) {
      dialog.showErrorBox('资料操作未完成', `${error.message}\n原学习资料未删除；若目标有不完整文件，请保留备份并重新选择空目录重试。`);
    } finally {
      busy = false;
      if (stopped) { app.relaunch(); app.quit(); }
    }
  }
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: '资料', submenu: [
      { label: '备份学习数据…', click: () => run('backup') },
      { label: '从备份恢复到新目录…', click: () => run('restore') },
      { label: '选择 Obsidian 库与导出目录…', click: () => run('vault') },
      { type: 'separator' }, { role: 'quit', label: '退出' },
    ] },
    { label: '编辑', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
    { label: '视图', submenu: [{ role: 'reload' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'togglefullscreen' }] },
  ]));
}
module.exports = { installDataMenu };
