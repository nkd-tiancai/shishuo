import test from 'node:test';
import assert from 'node:assert/strict';
import { PNG } from 'pngjs';
import crc from 'crc-32';
import fs from 'node:fs/promises';
import path from 'node:path';
import { sourceLoader } from './source-loader.mjs';

const card = { spec: 'chara_card_v2', spec_version: '2.0', data: { name: '测试老师', description: '简介', personality: '耐心', scenario: '课堂', first_mes: '你好', mes_example: '{{char}}: 为什么？', system_prompt: 'DO NOT USE', extensions: { script: 'DO NOT RUN' }, character_book: { entries: [] } } };
function pngCard() {
  const png = PNG.sync.write(new PNG({ width: 2, height: 2 }));
  const data = Buffer.from('chara\0' + Buffer.from(JSON.stringify(card)).toString('base64'));
  const chunk = Buffer.alloc(data.length + 12);
  chunk.writeUInt32BE(data.length); chunk.write('tEXt', 4); data.copy(chunk, 8);
  chunk.writeInt32BE(crc.buf(chunk.subarray(4, -4)), chunk.length - 4);
  return Buffer.concat([png.subarray(0, -12), chunk, png.subarray(-12)]);
}
test('V2 import keeps teaching fields but excludes privileged instructions and external avatars', () => {
  const { parseCharacterCard } = sourceLoader()('lib/character-card.ts');
  const result = parseCharacterCard(Buffer.from(JSON.stringify(card)), 'card.json');
  assert.equal(result.character.first_message, '你好');
  assert.equal(result.character.mes_example, '{{char}}: 为什么？');
  assert.equal(JSON.stringify(result.character).includes('DO NOT'), false);
  assert.ok(result.warnings.length);
  assert.throws(() => parseCharacterCard(Buffer.from('{}'), 'card.json'));
  assert.throws(() => parseCharacterCard(Buffer.from(JSON.stringify({...card, spec_version:'3.0'})), 'card.json'));
});
test('PNG cards validate framing, CRC and pixels, returning only re-encoded avatar', () => {
  const { parseCharacterCard } = sourceLoader()('lib/character-card.ts');
  const png = pngCard();
  const result = parseCharacterCard(png, 'card.png');
  assert.equal(result.character.name, '测试老师');
  assert.ok(result.character.avatar.startsWith('data:image/png;base64,'));
  assert.equal(Buffer.from(result.character.avatar.split(',')[1], 'base64').includes(Buffer.from('chara')), false);
  const broken = Buffer.from(png); broken.writeUInt32BE(0xffffffff, 8);
  assert.throws(() => parseCharacterCard(broken, 'card.png'));
  assert.throws(() => parseCharacterCard(png.subarray(0, -1), 'card.png'));
});

// Stored ZIP fixtures need no compressor and make archive paths explicit.
function zip(files) {
  const parts = [], entries = []; let offset = 0;
  for (const [name, value] of Object.entries(files)) {
    const filename = Buffer.from(name), body = Buffer.from(value), checksum = crc.buf(body) >>> 0;
    const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50); local.writeUInt16LE(20,4); local.writeUInt32LE(checksum,14); local.writeUInt32LE(body.length,18); local.writeUInt32LE(body.length,22); local.writeUInt16LE(filename.length,26);
    const central = Buffer.alloc(46); central.writeUInt32LE(0x02014b50); central.writeUInt16LE(20,4); central.writeUInt16LE(20,6); central.writeUInt32LE(checksum,16); central.writeUInt32LE(body.length,20); central.writeUInt32LE(body.length,24); central.writeUInt16LE(filename.length,28); central.writeUInt32LE(offset,42);
    parts.push(local,filename,body); entries.push(central,filename); offset += local.length+filename.length+body.length;
  }
  const directory = Buffer.concat(entries), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50); end.writeUInt16LE(entries.length/2,8); end.writeUInt16LE(entries.length/2,10); end.writeUInt32LE(directory.length,12); end.writeUInt32LE(offset,16);
  return Buffer.concat([...parts,directory,end]);
}
const book = {
  mimetype: 'application/epub+zip',
  'META-INF/container.xml': '<container><rootfiles><rootfile full-path="OPS/book.opf"/></rootfiles></container>',
  'OPS/book.opf': '<package><manifest><item id="a" href="a.xhtml" media-type="application/xhtml+xml"/><item id="b" href="b.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="b"/><itemref idref="a"/></spine></package>',
  'OPS/a.xhtml': '<html><body><h1>第一章</h1><p>甲内容</p></body></html>',
  'OPS/b.xhtml': '<html><body><script>EVIL</script><h1>第二章</h1><p>乙内容</p><img src="https://invalid.test/private"/></body></html>',
};
test('EPUB follows spine order, strips active content, rejects DRM and traversal', async () => {
  const { extractEpub } = sourceLoader()('lib/epub-import.ts');
  const content = await extractEpub(zip(book));
  assert.ok(content.indexOf('乙内容') < content.indexOf('甲内容'));
  assert.equal(content.includes('EVIL'), false);
  assert.equal(content.includes('https://'), false);
  assert.match(content, /^# /m);
  await assert.rejects(extractEpub(zip({...book, '../escape': 'bad'})));
  await assert.rejects(extractEpub(zip({...book, 'META-INF/encryption.xml': '<encryption/>'})));
  await assert.rejects(extractEpub(zip({...book, 'OPS/book.opf': '<!DOCTYPE x [<!ENTITY a "boom">]><package/>'})));
  const damaged = zip(book); damaged[30 + 'mimetype'.length] ^= 1;
  await assert.rejects(extractEpub(damaged), /校验/);
});

test('card preview creates no role; confirmation is idempotent and retains image/example after edits', async () => {
  const root = await fs.mkdtemp(path.resolve('../work/desktop-release-20260921/card-test-'));
  const previous = process.env.SOCRATOPIA_DESKTOP; process.env.SOCRATOPIA_DESKTOP = '1';
  try {
    const env = { PATHS: {}, pathOrThrow: () => root };
    const load = sourceLoader({ './env': env, '@/lib/env': env });
    const store = load('lib/desktop-characters.ts'), route = load('app/api/characters/import/route.ts');
    const form = new FormData(); form.set('file', new File([pngCard()], 'card.png'));
    const preview = await (await route.POST(new Request('http://localhost/api/characters/import', { method:'POST', body: form }))).json();
    assert.ok(preview.id);
    assert.equal((await store.listCharacters()).length, 3);
    const confirm = () => route.POST(new Request('http://localhost/api/characters/import', { method:'POST', headers:{'content-type':'application/json'}, body: JSON.stringify({ id:preview.id, teacher:true }) })).then(r => r.json());
    const [a,b] = await Promise.all([confirm(),confirm()]);
    assert.equal(a.character.id, b.character.id);
    assert.equal((await store.listCharacters()).length, 4);
    const renamed = await store.saveCharacter({ id:a.character.id, name:'新名字', is_professor:1 });
    assert.equal(renamed.avatar, a.character.avatar);
    assert.equal(renamed.mes_example, card.data.mes_example);
    await store.deleteCharacter(renamed.id);
    await confirm();
    assert.equal((await store.listCharacters()).length, 3);
  } finally { if (previous === undefined) delete process.env.SOCRATOPIA_DESKTOP; else process.env.SOCRATOPIA_DESKTOP = previous; }
});

test('EPUB staging and selected chapter commit preserve source ordering and refuse overwrite', async () => {
  const root = await fs.mkdtemp(path.resolve('../work/desktop-release-20260921/epub-test-'));
  const PATHS = { webDataDir:root, knowledgeIndex:path.join(root,'index.json'), markdownDir:path.join(root,'markdown') };
  await fs.writeFile(PATHS.knowledgeIndex, JSON.stringify({knowledgeBases:{base:{concepts:{},order:[]}},papers:[]}));
  const env = { PATHS, pathOrThrow:key=>PATHS[key] };
  const load = sourceLoader({'./env':env,'@/lib/env':env,'@/lib/llm-router':{chat:async()=>'{"title":"预览章节","concepts":[],"difficulty":1}'}});
  const route = load('app/api/library/upload/route.ts');
  const form = new FormData(); form.set('file',new File([zip(book)],'book.epub')); form.set('kbName','base');
  const preview = await (await route.POST(new Request('http://localhost/api/library/upload',{method:'POST',body:form}))).json();
  assert.equal(preview.sections.length,2);
  assert.deepEqual(JSON.parse(await fs.readFile(PATHS.knowledgeIndex,'utf8')).knowledgeBases.base.order,[]);
  const confirm = () => route.POST(new Request('http://localhost/api/library/upload',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id:preview.id,sections:['0']})}));
  assert.equal((await confirm()).status,200); assert.equal((await confirm()).status,200);
  const saved = await fs.readFile(path.join(PATHS.markdownDir,'book.epub.md'),'utf8');
  assert.ok(saved.includes('乙内容')); assert.ok(!saved.includes('甲内容'));
  assert.equal(JSON.parse(await fs.readFile(PATHS.knowledgeIndex,'utf8')).knowledgeBases.base.order.length,1);
});
