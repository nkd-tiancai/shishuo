import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { sourceLoader } from './source-loader.mjs';

test('desktop private history survives rename/delete, replays once and isolates same-name peers', async () => {
  const root = await fs.mkdtemp(path.resolve('../work/desktop-release-20260921/conversations-'));
  const load = sourceLoader({ './env': { PATHS: {}, pathOrThrow: () => root } });
  const store = load('lib/desktop-characters.ts');
  const conversations = load('lib/conversation-store.ts');
  const a = await store.saveCharacter({ name: '同学', is_professor: 0 });
  const b = await store.saveCharacter({ name: '同学', is_professor: 0 });
  process.env.SOCRATOPIA_DESKTOP = '1';
  try {
    let calls = 0;
    const input = { mode: 'private', targetCharacter: a.id, message: 'hello', requestId: 'request-desktop-1' };
    const generate = async (_history, roster) => { calls++; assert.equal(roster[0].id, a.id); return `[${a.id}]: 私聊回答`; };
    const first = await conversations.saveConversationTurn(input, generate);
    assert.equal(first.messages[1].speakerId, a.id);
    await store.saveCharacter({ ...a, name: '新名字' });
    await conversations.saveConversationTurn(input, generate);
    assert.equal(calls, 1);
    assert.equal((await conversations.readConversation(input)).messages[1].role, '同学');
    assert.equal((await conversations.readConversation({ mode: 'private', targetCharacter: b.id })).messages.length, 0);
    await assert.rejects(conversations.saveConversationTurn({ ...input, requestId: 'request-outsider' }, async () => `[${b.id}]: 串角`), /名单/);
    await store.deleteCharacter(a.id);
    assert.equal((await conversations.readConversation(input)).messages.length, 2);
    assert.equal((await conversations.saveConversationTurn(input, generate)).replayed, true);
    await assert.rejects(conversations.saveConversationTurn({ ...input, requestId: 'request-after-delete' }, generate), /删除/);
  } finally { delete process.env.SOCRATOPIA_DESKTOP; }
});

test('desktop shared relationship memory reads public evidence but never private transcripts', async () => {
  const root = await fs.mkdtemp(path.resolve('../work/desktop-release-20260921/context-'));
  await fs.mkdir(path.join(root, '课堂记录'));
  const mocks = { './env': { PATHS: {}, pathOrThrow: () => root }, './knowledge-index': { getConcept: () => undefined }, './data-adapter': { readTextbookChapter: async () => '' } };
  const load = sourceLoader(mocks);
  const { renderTurn } = load('lib/transcript-format.ts');
  await fs.writeFile(path.join(root, '课堂记录/course.md'), renderTurn('request-shared', [
    { role: 'user', content: '谢谢陪我学习', timestamp: 1700000000000 },
    { role: '同学', speakerId: 'student-a', content: '我们下次继续', timestamp: 1700000000001 },
  ]));
  await fs.writeFile(path.join(root, 'private_student-a.md'), 'DO_NOT_DISCLOSE_PRIVATE');
  const { buildDesktopContext } = load('lib/desktop-context.ts');
  const result = await buildDesktopContext([{ id: 'student-a', name: '同学' }], 'hello', '');
  assert.match(result.messages[0].content, /我们下次继续/);
  assert.ok(!result.messages[0].content.includes('DO_NOT_DISCLOSE_PRIVATE'));
});
