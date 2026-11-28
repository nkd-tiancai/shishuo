import test from 'node:test';
import assert from 'node:assert/strict';
import { sourceLoader } from './source-loader.mjs';

test('desktop paper uses its selected roster and never reads personal teacher profiles', async t => {
  const before = process.env.SOCRATOPIA_DESKTOP;
  process.env.SOCRATOPIA_DESKTOP = '1';
  t.after(() => { if (before === undefined) delete process.env.SOCRATOPIA_DESKTOP; else process.env.SOCRATOPIA_DESKTOP = before; });
  const roster = [{ id: 'teacher', name: 'Chosen teacher', is_professor: 1 }];
  let prompt, scope;
  const load = sourceLoader({
    'next/server': { NextResponse: { json: (body, init) => ({ body, status: init?.status || 200 }) } },
    'fs/promises': { readFile: async file => file === 'index' ? JSON.stringify({ papers: [{ slug: 'paper', title: 'My paper', sourceFile: 'paper.md' }] }) : '# Actual paper\nSource evidence.' },
    '@/lib/env': { PATHS: { knowledgeIndex: 'index' }, pathOrThrow: () => 'fixture' },
    '@/lib/llm-router': { chat: async (_type, messages, options) => { assert.equal(options.purpose, 'paper'); prompt = messages; return '[teacher]: Let us read the evidence.'; } },
    '@/lib/file-reader': { readAllTeacherFiles: async () => { throw new Error('Must not read personal profiles'); } },
    '@/lib/classroom-memory': {},
    '@/lib/desktop-characters': { getRoster: async value => { scope = value; return roster; } },
    '@/lib/desktop-context': { buildDesktopContext: async selected => { assert.deepEqual(selected, roster); return { messages: [{ role: 'system', content: 'Selected roster rules' }, { role: 'user', content: 'Read this' }] }; } },
    '@/lib/learning-records': {
      learningIdentity: () => ({}), RecordError: class extends Error {},
      recordLearningTurn: async (_identity, _id, _message, generate) => ({ lastTurn: [{ role: 'user', content: 'Read this' }, ...await generate([])], file: 'paper.md' }),
    },
  });
  const response = await load('app/api/chat/paper/route.ts').POST({ json: async () => ({ paperSlug: 'paper', message: 'Read this', requestId: 'paper-request-1' }) });
  assert.equal(response.status, 200);
  assert.equal(scope, 'paper:paper');
  assert.equal(response.body.lastTurn[1].speakerId, 'teacher');
  assert.equal(response.body.lastTurn[1].role, 'Chosen teacher');
  assert.match(JSON.stringify(prompt), /Source evidence/);
  assert.doesNotMatch(JSON.stringify(prompt), /主讲教师|助教/);
});

test('paper roster is validated separately from course and rejects unknown papers', async t => {
  const before = process.env.SOCRATOPIA_DESKTOP;
  process.env.SOCRATOPIA_DESKTOP = '1';
  t.after(() => { if (before === undefined) delete process.env.SOCRATOPIA_DESKTOP; else process.env.SOCRATOPIA_DESKTOP = before; });
  let selected;
  const route = sourceLoader({
    'next/server': { NextResponse: { json: (body, init) => ({ body, status: init?.status || 200 }) } },
    '@/lib/knowledge-index': { getConcept: () => undefined, getPaper: slug => slug === 'known' ? {} : undefined },
    '@/lib/desktop-characters': { saveRoster: async scope => { selected = scope; return []; } },
  })('app/api/roster/route.ts');
  assert.equal((await route.POST({ json: async () => ({ scope: 'paper:known', ids: ['teacher'] }) })).status, 200);
  assert.equal(selected, 'paper:known');
  assert.equal((await route.POST({ json: async () => ({ scope: 'paper:unknown', ids: ['teacher'] }) })).status, 400);
});
