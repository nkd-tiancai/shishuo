import test from 'node:test';
import assert from 'node:assert/strict';
import { sourceLoader } from './source-loader.mjs';

test('opening requests are persisted with initial messages for replay', async () => {
  let sessions = [];
  const load = sourceLoader({
    './server-storage': {
      readFeynmanSessions: async () => structuredClone(sessions),
      writeFeynmanSessions: async value => { sessions = structuredClone(value); },
      fileLock: { run: async (_key, action) => action() },
    },
    './pet-dialogue-store': {},
  });
  const store = load('lib/feynman-session-store.ts');
  const session = await store.createSession({ lessonSlug: 'fixture', petName: 'Test', petPersonality: 'curious', requestId: 'opening-request-001', messages: [{ id: 'u', role: 'user', content: '(开始会话)', timestamp: 1 }, { id: 'p', role: 'pet', content: '请解释加法', timestamp: 2 }], openingSegments: [] });
  assert.equal(session.requestId, 'opening-request-001');
  assert.equal(session.messages.length, 2);
  assert.equal((await store.getSessionByRequest('opening-request-001')).id, session.id);
  assert.equal((await store.latestOpenSession('fixture')).id, session.id);
  assert.equal(await store.latestOpenSession('other-course'), null);
});

function harness() {
  let sessions = [], calls = 0, fail = false;
  const fileLock = sourceLoader()('lib/file-lock.ts').fileLock;
  const storage = { readFeynmanSessions: async () => structuredClone(sessions), writeFeynmanSessions: async value => { sessions = structuredClone(value); }, readPetState: async () => null, fileLock };
  const load = sourceLoader({
    'next/server': { NextResponse: { json: (body, init) => ({ body, status: init?.status || 200 }) } },
    './server-storage': storage, '@/lib/server-storage': storage,
    './pet-dialogue-store': {},
    '@/lib/knowledge-index': { getConcept: slug => ({ slug, title: slug }) },
    '@/lib/pet-context-builder': { buildFeynmanContext: async () => ({ messages: [], segments: [{ id: 'p1', preview: '来源快照' }] }) },
    '@/lib/golden-egg-store': { listEggs: async () => [], getEggBySessionId: async () => null },
    '@/lib/llm-router': { routeForFeynman: () => 'minimax', chat: async () => { calls++; await new Promise(setImmediate); if (fail) throw new Error('model failed'); return '请解释这一步。'; } },
    '@/lib/egg-extractor': { FeynmanEvaluationError: class extends Error {}, evaluateAndExtract: async () => { calls++; await new Promise(setImmediate); return { eval: { overall: 0.8 }, draft: { content: '加法', sourceRef: null } }; } },
  });
  const start = load('app/api/feynman/sessions/route.ts');
  const message = load('app/api/feynman/sessions/[id]/messages/route.ts');
  const evaluate = load('app/api/feynman/sessions/[id]/evaluate/route.ts');
  return { state: () => ({ sessions, calls }), fail: value => { fail = value; },
    read: id => start.GET({ nextUrl: new URL(`http://localhost/api/feynman/sessions?id=${id}`) }),
    start: input => start.POST({ json: async () => input }),
    send: (id, input) => message.POST({ json: async () => input }, { params: Promise.resolve({ id }) }),
    evaluate: id => evaluate.POST({}, { params: Promise.resolve({ id }) }),
  };
}

test('concurrent opening requests replay one session and reject changed course', async () => {
  const h = harness(), input = { lessonSlug: 'first', requestId: 'opening-request-002' };
  const [a, b] = await Promise.all([h.start(input), h.start(input)]);
  assert.equal(a.status, 200); assert.equal(b.status, 200);
  assert.equal(a.body.sessionId, b.body.sessionId);
  assert.equal(h.state().calls, 1); assert.equal(h.state().sessions.length, 1);
  assert.deepEqual(a.body.segments, b.body.segments);
  assert.equal((await h.start({ ...input, lessonSlug: 'second' })).status, 409);
});

test('failed opening creates no empty session and explicit retry can succeed', async () => {
  const h = harness(), input = { lessonSlug: 'first', requestId: 'opening-request-003' };
  h.fail(true); assert.equal((await h.start(input)).status, 500);
  assert.equal(h.state().sessions.length, 0);
  h.fail(false); assert.equal((await h.start(input)).status, 200);
  assert.equal(h.state().sessions.length, 1);
});

test('messages replay, reject changed content and cannot race evaluation', async () => {
  const h = harness(), opened = await h.start({ lessonSlug: 'first', requestId: 'opening-request-004' });
  const id = opened.body.sessionId, input = { content: '一个加一个等于两个。', requestId: 'message-request-001' };
  const [a, b] = await Promise.all([h.send(id, input), h.send(id, input)]);
  assert.equal(a.status, 200); assert.deepEqual(a.body, b.body);
  assert.equal(h.state().calls, 2); assert.equal(h.state().sessions[0].messages.length, 4);
  assert.equal((await h.send(id, { ...input, content: '不同答案' })).status, 409);
  const second = { content: '这是自然数的加法运算。', requestId: 'message-request-002' };
  await h.send(id, second);
  const before = h.state().calls;
  const results = await Promise.all([h.evaluate(id), h.evaluate(id), h.send(id, { content: '不能评价后追加', requestId: 'message-request-003' })]);
  assert.equal(results[0].status, 200); assert.equal(results[1].status, 200); assert.equal(results[2].status, 409);
  assert.equal(h.state().calls, before + 1);
  assert.equal((await h.send(id, second)).status, 200);
  assert.equal(h.state().calls, before + 1);
  assert.equal((await h.read(id)).body.session.messages.length, 6);
});

test('client retries survive reload and only successful requests are cleared', () => {
  const old = globalThis.localStorage, items = new Map();
  globalThis.localStorage = { getItem: key => items.get(key), setItem: (key, value) => items.set(key, value), removeItem: key => items.delete(key) };
  try {
    const ui = sourceLoader()('lib/feynman-ui.ts');
    const first = ui.pendingFeynmanRequest('session-1', 'answer');
    assert.equal(ui.pendingFeynmanRequest('session-1', 'answer'), first);
    assert.notEqual(ui.pendingFeynmanRequest('session-2', 'answer'), first);
    ui.finishFeynmanRequest('session-1', 'not-the-current-request');
    assert.equal(ui.pendingFeynmanRequest('session-1', 'answer'), first);
    ui.finishFeynmanRequest('session-1', first);
    assert.notEqual(ui.pendingFeynmanRequest('session-1', 'answer'), first);
  } finally { if (old === undefined) delete globalThis.localStorage; else globalThis.localStorage = old; }
});
