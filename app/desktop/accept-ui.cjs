const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const http = require('node:http');
const { _electron: electron } = require(process.env.SOCRATOPIA_PLAYWRIGHT || 'playwright');
const { PNG } = require('../../web/node_modules/pngjs');
const crc = require('../../web/node_modules/crc-32');
const work = path.resolve(__dirname, '../../work/desktop-release-20260921');

function pngCard() {
  const card = { spec: 'chara_card_v2', spec_version: '2.0', data: { name: '星禾验收', description: '耐心的学习同伴', personality: '好奇', scenario: '共同学习', first_mes: '我们从一个例子开始。', mes_example: '{{char}}: 可以解释一下吗？' } };
  const avatar = new PNG({ width: 32, height: 32 }); avatar.data.fill(200);
  const png = PNG.sync.write(avatar), data = Buffer.from('chara\0' + Buffer.from(JSON.stringify(card)).toString('base64'));
  const chunk = Buffer.alloc(data.length + 12);
  chunk.writeUInt32BE(data.length); chunk.write('tEXt', 4); data.copy(chunk, 8);
  chunk.writeInt32BE(crc.buf(chunk.subarray(4, -4)), chunk.length - 4);
  return Buffer.concat([png.subarray(0, -12), chunk, png.subarray(-12)]);
}
// A tiny stored ZIP fixture; no untrusted archive is unpacked by this helper.
function epub() {
  const files = {
    mimetype: 'application/epub+zip',
    'META-INF/container.xml': '<container><rootfiles><rootfile full-path="book.opf"/></rootfiles></container>',
    'book.opf': '<package><manifest><item id="a" href="chapter.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="a"/></spine></package>',
    'chapter.xhtml': '<html><body><h1>加法与例子</h1><p>一个苹果加一个苹果是两个苹果。1 + 1 = 2。</p></body></html>',
  };
  const parts = [], entries = []; let offset = 0;
  for (const [name, value] of Object.entries(files)) {
    const filename = Buffer.from(name), body = Buffer.from(value), checksum = crc.buf(body) >>> 0;
    const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50); local.writeUInt16LE(20, 4); local.writeUInt32LE(checksum, 14); local.writeUInt32LE(body.length, 18); local.writeUInt32LE(body.length, 22); local.writeUInt16LE(filename.length, 26);
    const central = Buffer.alloc(46); central.writeUInt32LE(0x02014b50); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt32LE(checksum, 16); central.writeUInt32LE(body.length, 20); central.writeUInt32LE(body.length, 24); central.writeUInt16LE(filename.length, 28); central.writeUInt32LE(offset, 42);
    parts.push(local, filename, body); entries.push(central, filename); offset += local.length + filename.length + body.length;
  }
  const directory = Buffer.concat(entries), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50); end.writeUInt16LE(entries.length / 2, 8); end.writeUInt16LE(entries.length / 2, 10); end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, directory, end]);
}
async function main() {
  const output = await fs.mkdtemp(path.join(work, 'ui-evidence-'));
  const env = { ...process.env, TEMP: path.join(work, 'tmp'), TMP: path.join(work, 'tmp') };
  delete env.ELECTRON_RUN_AS_NODE;
  const application = await electron.launch({ executablePath: path.resolve(__dirname, '../node_modules/electron/dist/electron.exe'), args: [path.join(__dirname, 'accept-desktop.cjs'), '--roles-fixture', '--hidden-fixture'], cwd: path.resolve(__dirname, '..'), env, timeout: 60000 });
  let modelServer;
  try {
    const page = await application.firstWindow();
    page.setDefaultTimeout(15000);
    async function screenshot(name) {
      await page.waitForLoadState('networkidle');
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const base64 = await application.evaluate(async ({ BrowserWindow }) => {
        const image = await BrowserWindow.getAllWindows()[0].webContents.capturePage(undefined, { stayHidden: true, stayAwake: true });
        return image.toPNG().toString('base64');
      });
      const buffer = Buffer.from(base64, 'base64'), pixels = PNG.sync.read(buffer);
      assert.ok(pixels.width > 600 && new Set(pixels.data).size > 20, 'screenshot must not be blank');
      await fs.writeFile(path.join(output, name), buffer);
    }
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.waitForURL('**/settings');
    await page.locator('h1').waitFor();
    const origin = new URL(page.url()).origin;
    await page.goto(origin + '/import');
    const picker = page.locator('input[type=file][accept=".png,.json"]');
    await picker.setInputFiles({ name: '星禾.png', mimeType: 'image/png', buffer: pngCard() });
    const preview = page.locator('section[aria-label="酒馆角色卡导入"]');
    await preview.getByRole('heading', { name: '星禾验收' }).waitFor();
    assert.equal(await preview.locator('img').evaluate(img => img.complete && img.naturalWidth > 0), true);
    await screenshot('character-preview.png');
    await preview.getByRole('button', { name: '确认导入', exact: true }).click();
    await preview.getByRole('status').filter({ hasText: '已导入「星禾验收」' }).waitFor();
    await page.goto(origin + '/characters');
    await page.getByText(/^星禾验收 /).waitFor();
    await page.goto(origin + '/library');
    await page.locator('input[type=file]').setInputFiles({ name: '验收教材.epub', mimeType: 'application/epub+zip', buffer: epub() });
    const material = page.locator('section[aria-label="教材导入预览"]');
    await material.waitFor();
    assert.match(await material.locator('pre').innerText(), /1 \+ 1 = 2/);
    await screenshot('epub-preview.png');
    await material.getByRole('button', { name: '确认并导入', exact: true }).click();
    await material.waitFor({ state: 'detached' });
    assert.match(await page.locator('body').innerText(), /导入成功|已导入/);
    for (const route of ['feynman', 'pet', 'notes']) {
      await page.goto(origin + '/' + route);
      await page.locator('h1').waitFor();
      if (route === 'feynman') {
        let calls = 0;
        modelServer = http.createServer((request, response) => {
          request.resume();
          request.on('end', () => {
            calls++;
            response.setHeader('Content-Type', 'application/json');
            response.end(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: calls === 1 ? '请给我解释一个加法例子。' : '我理解了这个例子，可以再举一个吗？' } }] }));
          });
        });
        await new Promise(resolve => modelServer.listen(0, '127.0.0.1', resolve));
        const status = await page.evaluate(async port => (await fetch('/api/providers', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ providers: [{ id: 'ui-fixture', name: 'Local fixture', baseURL: `http://127.0.0.1:${port}/v1`, model: 'ui-fixture', apiKey: 'ui-only-not-real-key', role: 'default' }] }) })).status, modelServer.address().port);
        assert.equal(status, 200);
        await page.locator('select').selectOption('demo');
        await page.getByRole('button', { name: '开始复习', exact: true }).click();
        await page.getByText('请给我解释一个加法例子。', { exact: true }).waitFor();
        await page.getByRole('textbox', { name: '你的讲解' }).fill('一个苹果加一个苹果是两个苹果。');
        await page.getByRole('button', { name: '发送', exact: true }).click();
        await page.getByText('我理解了这个例子，可以再举一个吗？', { exact: true }).waitFor();
        assert.equal(calls, 2);
        await page.evaluate(() => localStorage.removeItem('socratopia-feynman-active'));
        await page.reload();
        await page.getByRole('textbox', { name: '你的讲解' }).waitFor();
        await page.getByText('一个苹果加一个苹果是两个苹果。', { exact: true }).waitFor();
        assert.equal(calls, 2, 'restoring a saved conversation must not regenerate it');
      }
      await screenshot(`${route}.png`);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, `${route} desktop overflow`);
    }
    assert.deepEqual(errors, []);
    console.log(`PASS: real Electron PNG import/avatar, EPUB preview/confirmation and Feynman send/restore without regeneration; pet and notes render without page errors. Screenshots: ${output}`);
  } finally {
    await application.close();
    if (modelServer) await new Promise(resolve => modelServer.close(resolve));
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
