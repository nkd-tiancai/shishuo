import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { sourceLoader } from './source-loader.mjs';

test('characters keep IDs across rename and deletion; rosters validate membership', async () => {
  const root = await fs.mkdtemp(path.resolve('../work/desktop-release-20260921/characters-'));
  const store = sourceLoader({ './env': { PATHS: {}, pathOrThrow: () => root } })('lib/desktop-characters.ts');
  const initial = await store.listCharacters();
  assert.equal(initial.length, 3);
  const a = await store.saveCharacter({ name: '同名', is_professor: 0 });
  const b = await store.saveCharacter({ name: '同名', is_professor: 0 });
  assert.notEqual(a.id, b.id);
  await store.saveRoster('lesson-a', [initial[0].id, a.id, b.id]);
  await store.saveCharacter({ ...a, name: '改名' });
  assert.equal((await store.getRoster('lesson-a'))[1].id, a.id);
  await assert.rejects(store.saveRoster('lesson-a', [initial[0].id, 'unknown']), /角色/);
  await assert.rejects(store.saveRoster('lesson-a', [a.id]), /老师/);
  await assert.rejects(store.saveCharacter({ ...a, name: 'user' }), /名字/);
  await store.deleteCharacter(a.id);
  await assert.rejects(store.getRoster('lesson-a'), /删除/);
  assert.equal((await store.listCharacters(true)).find(c => c.id === a.id).name, '改名');
  assert.equal((await store.listCharacters()).some(c => c.id === a.id), false);
  await assert.rejects(store.saveCharacter({ ...a, name: '复活' }), /删除/);
});
