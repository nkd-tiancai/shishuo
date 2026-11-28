const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { randomUUID, randomBytes } = require('node:crypto');
const http = require('node:http');
const { initializeWorkspace } = require('./bootstrap.cjs');
const { freePort, waitForServer, stopServer } = require('./runtime.cjs');
const { createBackup, restoreBackup } = require('./backup.cjs');

async function main() {
  const work = path.resolve(__dirname, '../../work/desktop-release-20260921');
  const root = await fs.mkdtemp(path.join(work, 'acceptance-'));
  await initializeWorkspace(root);
  await fs.writeFile(path.join(root, 'web/data/knowledge-index.json'), JSON.stringify({ knowledgeBases: { test: { label: 'Fixture', order: ['fixture'], concepts: { fixture: { slug: 'fixture', title: 'Fixture lesson', file: 'fixture.md', concepts: ['addition'], prerequisites: [], professor: 'legacy-name', difficulty: 1 } } } }, papers: [{ slug: 'fixture-paper', title: 'Fixture paper', sourceFile: 'fixture.md' }] }));
  await fs.writeFile(path.join(root, '辅导/markdown/fixture.md'), '# Addition\n1 + 1 = 2');
  const indexFile = path.join(root, 'web/data/knowledge-index.json');
  const seededIndex = JSON.parse(await fs.readFile(indexFile, 'utf8'));
  for (const slug of ['fixture-two', 'fixture-three']) {
    seededIndex.knowledgeBases.test.concepts[slug] = { ...seededIndex.knowledgeBases.test.concepts.fixture, slug, title: slug };
    seededIndex.knowledgeBases.test.order.push(slug);
  }
  await fs.writeFile(indexFile, JSON.stringify(seededIndex));
  const port = await freePort(), origin = `http://127.0.0.1:${port}`;
  const token = randomUUID(), instance = randomUUID();
  const packaged = process.argv.includes('--packaged');
  const server = packaged ? path.join(work, 'dist/win-unpacked/resources/server') : path.join(work, 'server');
  const executable = packaged ? path.join(work, 'dist/win-unpacked/Socratopia.exe') : process.execPath;
  const calls = [];
  let reply = '<think>hidden</think>fixture-answer';
  const modelServer = http.createServer((request, response) => {
    let body = '';
    request.on('data', data => { body += data; });
    request.on('end', () => {
      calls.push({ url: request.url, key: request.headers.authorization, body });
      response.setHeader('Content-Type', 'application/json');
      response.end(JSON.stringify(request.url === '/v1/models' ? { data: [{ id: 'fixture-model' }] } : { choices: [{ finish_reason: 'stop', message: { content: reply } }] }));
    });
  });
  await new Promise(resolve => modelServer.listen(0, '127.0.0.1', resolve));
  const launch = dataRoot => spawn(executable, [path.join(server, 'server.js')], {
    cwd: server, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, ...(packaged ? { ELECTRON_RUN_AS_NODE: '1' } : {}), NODE_ENV: 'production', HOSTNAME: '127.0.0.1', PORT: String(port),
      CONTENT_ROOT: dataRoot, ELECTRON_DATA_DIR: '', SOCRATOPIA_DESKTOP: '1', OBSIDIAN_VAULT_ROOT: path.join(dataRoot, 'unconfigured-vault'),
      SOCRATOPIA_ACCESS_TOKEN: token, SOCRATOPIA_INSTANCE_ID: instance,
      SOCRATOPIA_SECRET_KEY: randomBytes(32).toString('base64'),
      DEEPSEEK_API_KEY: '', MINIMAX_API_KEY: '', OPENAI_API_KEY: '' },
  });
  const child = launch(root);
  let acceptanceSessionId;
  let output = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { output = (output + chunk).slice(-8000); });
  const headers = { 'x-socratopia-desktop': token };
  try {
    await waitForServer(child, origin, token, instance);
    const health = await (await fetch(`${origin}/api/health`, { headers })).json();
    assert.equal(health.root, root);
    for (const url of ['/api/health', '/settings', '/api/providers', '/pets/learning-dragon.svg']) {
      assert.equal((await fetch(origin + url)).status, 403, `unauthenticated ${url}`);
      assert.equal((await fetch(origin + url, { headers: { 'x-socratopia-desktop': 'wrong' } })).status, 403);
    }
    assert.equal((await fetch(`${origin}/settings`, { headers })).status, 200);
    const asset = await fetch(`${origin}/pets/learning-dragon.svg`, { headers });
    assert.equal(asset.status, 200);
    assert.match(await asset.text(), /<svg/);
    assert.equal((await fetch(`${origin}/api/health`, { headers: { ...headers, origin: 'https://untrusted.example', 'sec-fetch-site': 'cross-site' } })).status, 403);
    assert.deepEqual(await (await fetch(`${origin}/api/providers`, { headers })).json(), []);
    const provider = { id: 'fixture', name: 'Fixture', baseURL: `http://127.0.0.1:${modelServer.address().port}/v1`, apiKey: 'fixture-only-secret', model: 'fixture-model', role: 'default' };
    const post = (route, body) => fetch(origin + route, { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    assert.equal((await post('/api/providers', { providers: [provider] })).status, 200);
    const masked = await (await fetch(`${origin}/api/providers`, { headers })).json();
    assert.equal(masked[0].apiKey, '');
    assert.equal(masked[0].hasKey, true);
    assert.equal((await post('/api/providers', { providers: masked })).status, 200);
    assert.equal((await (await post('/api/test-connection', masked[0])).json()).ok, true);
    assert.equal((await (await post('/api/generate-character', { prompt: 'fixture only' })).json()).result, 'fixture-answer');
    assert.equal(calls.length, 2);
    assert.equal(calls[1].key, `Bearer ${provider.apiKey}`);
    assert.equal(JSON.parse(calls[1].body).model, provider.model);
    assert.ok(!(await fs.readFile(path.join(root, 'web/data/desktop-providers.enc.json'), 'utf8')).includes(provider.apiKey));
    await assert.rejects(fs.access(path.join(root, 'web/data/providers.json')));
    console.log('PASS: encrypted provider save, masked reload, blank-key edit, model connection and generation using local mock only');
    const characters = await (await fetch(`${origin}/api/characters`, { headers })).json();
    assert.equal(characters.length, 3);
    const a = (await (await post('/api/characters', { name: 'Same name', is_professor: 0 })).json()).character;
    const b = (await (await post('/api/characters', { name: 'Same name', is_professor: 0 })).json()).character;
    const ids = [characters[0].id, a.id, b.id];
    assert.equal((await post('/api/roster', { scope: 'fixture', ids })).status, 200);
    reply = `[${ids[0]}]: 可以做一道随堂练习\n[${a.id}]: 一个观察\n[${b.id}]: 另一个观察`;
    const lesson = { conceptSlug: 'fixture', requestId: 'desktop-lesson-1', message: 'Teach me' };
    const taught = await (await post('/api/chat', lesson)).json();
    assert.deepEqual(taught.lastTurn.slice(1).map(m => m.speakerId), ids);
    const count = calls.length;
    assert.equal((await (await post('/api/chat', lesson)).json()).replayed, true);
    assert.equal(calls.length, count);
    const observations = JSON.parse(await fs.readFile(path.join(root, 'web/data/learning-observations.json'), 'utf8'));
    assert.equal(observations[0].practiceReady, true);
    assert.equal((await post('/api/roster', { scope: 'group', ids: [a.id, b.id] })).status, 200);
    reply = `[${a.id}]: First\n[${b.id}]: Second`;
    const group = await (await post('/api/chat/group', { mode: 'group', message: 'hello', requestId: 'desktop-group-1' })).json();
    assert.deepEqual(group.lastTurn.slice(1).map(m => m.speakerId), [a.id, b.id]);
    reply = `[${a.id}]: Private answer`;
    const privateInput = { mode: 'private', targetCharacter: a.id, message: 'hello', requestId: 'desktop-private-1' };
    const direct = await (await post('/api/chat/group', privateInput)).json();
    assert.equal(direct.lastTurn[1].speakerId, a.id);
    assert.equal((await fetch(`${origin}/api/characters`, { method: 'PUT', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ ...a, name: 'Renamed' }) })).status, 200);
    const readPrivate = () => fetch(`${origin}/api/chat/group?mode=private&targetCharacter=${a.id}`, { headers }).then(r => r.json());
    assert.equal((await readPrivate()).messages[1].role, 'Same name');
    assert.equal((await fetch(`${origin}/api/characters?id=${a.id}`, { method: 'DELETE', headers })).status, 200);
    assert.equal((await readPrivate()).messages[1].speakerId, a.id);
    assert.equal((await (await post('/api/chat/group', privateInput)).json()).replayed, true);
    console.log('PASS: classroom and group rosters, same-name IDs, practice observation, private rename/delete history and idempotent replay');
    const cardForm = new FormData();
    cardForm.set('file', new File([JSON.stringify({ spec: 'chara_card_v2', spec_version: '2.0', data: { name:'Imported', description:'Test', personality:'Patient', scenario:'Class', first_mes:'Hello', mes_example:'Example', system_prompt:'not-authorized' } })], 'card.json'));
    const previewResponse = await fetch(`${origin}/api/characters/import`, {method:'POST',headers,body:cardForm});
    assert.equal(previewResponse.status,200);
    const preview = await previewResponse.json();
    assert.equal(JSON.stringify(preview.character).includes('not-authorized'),false);
    const beforeImport = await (await fetch(`${origin}/api/characters`,{headers})).json();
    const confirmed = await (await post('/api/characters/import',{id:preview.id,teacher:true})).json();
    const replayImport = await (await post('/api/characters/import',{id:preview.id,teacher:true})).json();
    assert.equal(confirmed.character.id,replayImport.character.id);
    assert.equal(confirmed.character.mes_example,'Example');
    assert.equal((await (await fetch(`${origin}/api/characters`,{headers})).json()).length,beforeImport.length+1);
    console.log('PASS: production V2 preview, excluded high-privilege fields and idempotent confirmation');
    const overrides = ['practice', 'feynman', 'paper'].map(role => ({ ...provider, id: role, role, model: `${role}-model`, apiKey: `${role}-secret` }));
    assert.equal((await post('/api/providers', { providers: [provider, ...overrides] })).status, 200);
    const configuredHealth = await (await fetch(`${origin}/api/health`, { headers })).json();
    assert.equal(configuredHealth.ok, true);
    assert.equal(configuredHealth.checks.activeModel, provider.model);
    const checkPurpose = role => {
      assert.equal(JSON.parse(calls.at(-1).body).model, `${role}-model`);
      assert.equal(calls.at(-1).key, `Bearer ${role}-secret`);
    };
    const jsonPost = async (route, input) => {
      const response = await post(route, input), body = await response.json();
      assert.equal(response.status, 200, `${route}: ${JSON.stringify(body)}`);
      return body;
    };
    await jsonPost('/api/roster', { scope: 'paper:fixture-paper', ids: [confirmed.character.id, b.id] });
    reply = `[${confirmed.character.id}]: Read the addition evidence.\n[${b.id}]: A question about addition.`;
    const paperInput = { paperSlug: 'fixture-paper', message: 'Read the paper', requestId: 'desktop-paper-001' };
    const paper = await jsonPost('/api/chat/paper', paperInput);
    assert.deepEqual(paper.lastTurn.slice(1).map(m => m.speakerId), [confirmed.character.id, b.id]);
    checkPurpose('paper');
    assert.doesNotMatch(calls.at(-1).body, /主讲教师|助教|legacy-name/);
    let previousCalls = calls.length;
    assert.equal((await jsonPost('/api/chat/paper', paperInput)).replayed, true);
    assert.equal(calls.length, previousCalls);
    reply = JSON.stringify({ questions: [{ prompt: '1+1=?', answer: '2', hint: 'Add one', explanation: 'One plus one equals two', concept: 'addition' }] });
    const practiceInput = { action: 'create', conceptSlug: 'fixture', requestId: 'desktop-practice-001', count: 1 };
    const practice = (await jsonPost('/api/practice', practiceInput)).practice;
    checkPurpose('practice');
    previousCalls = calls.length;
    assert.equal((await jsonPost('/api/practice', practiceInput)).practice.id, practice.id);
    assert.equal(calls.length, previousCalls);
    const question = practice.questions[0];
    reply = JSON.stringify({ verdict: 'incorrect', feedback: 'The answer is two', evidence: '1 + 1 = 2' });
    const answerInput = { action: 'answer', id: practice.id, questionId: question.id, roundId: question.round.id, answer: '3' };
    const graded = (await jsonPost('/api/practice', answerInput)).practice;
    checkPurpose('practice');
    previousCalls = calls.length;
    assert.equal((await jsonPost('/api/practice', answerInput)).practice.attempts.length, 1);
    assert.equal(calls.length, previousCalls);
    await jsonPost('/api/practice', { action: 'dispute', id: practice.id, attemptId: graded.attempts[0].id });
    const queue = await (await fetch(`${origin}/api/practice?queue=1`, { headers })).json();
    assert.ok(queue.queue.some(item => item.status === 'pending'));
    reply = '你能解释一加一为什么等于二吗？';
    const openingInput = { lessonSlug: 'fixture', knowledgePoint: 'addition', requestId: 'feynman-opening-001' };
    const session = await jsonPost('/api/feynman/sessions', openingInput);
    acceptanceSessionId = session.sessionId;
    checkPurpose('feynman');
    previousCalls = calls.length;
    assert.equal((await jsonPost('/api/feynman/sessions', openingInput)).sessionId, session.sessionId);
    assert.equal(calls.length, previousCalls);
    for (const content of ['一个苹果再加一个苹果，共有两个苹果。', '所以自然数中一加一等于二。']) {
      const requestId = randomUUID();
      const turn = await jsonPost(`/api/feynman/sessions/${session.sessionId}/messages`, { content, requestId });
      checkPurpose('feynman');
      previousCalls = calls.length;
      assert.deepEqual(await jsonPost(`/api/feynman/sessions/${session.sessionId}/messages`, { content, requestId }), turn);
      assert.equal(calls.length, previousCalls);
    }
    const dimension = { score: 0.8, evidence: '用户解释了加法', missing: '' };
    reply = JSON.stringify({ clarity: dimension, completeness: dimension, depth: dimension, goldenEggContent: '加法：一加一等于二', sourceRef: null });
    const [evaluated, simultaneous] = await Promise.all([jsonPost(`/api/feynman/sessions/${session.sessionId}/evaluate`, {}), jsonPost(`/api/feynman/sessions/${session.sessionId}/evaluate`, {})]);
    assert.deepEqual(evaluated, simultaneous);
    assert.ok(evaluated.eval.overall > 0.7);
    checkPurpose('feynman');
    previousCalls = calls.length;
    await jsonPost(`/api/feynman/sessions/${session.sessionId}/evaluate`, {});
    assert.equal(calls.length, previousCalls);
    await jsonPost(`/api/feynman/sessions/${session.sessionId}/end`, {});
    await jsonPost(`/api/feynman/sessions/${session.sessionId}/end`, {});
    // An invalid flashcard response fails only that step; retry must not regenerate the diary.
    reply = '实际课堂整理，不代表掌握认证。';
    const completion = await jsonPost('/api/end-class', { conceptSlug: 'fixture' });
    assert.equal(completion.steps.diary.status, 'done');
    assert.equal(completion.steps.flashcards.status, 'failed');
    previousCalls = calls.length;
    reply = JSON.stringify([{ question: '1+1=?', answer: '2', concept: 'addition' }]);
    const recovered = await jsonPost('/api/end-class', { conceptSlug: 'fixture', completionId: completion.completionId });
    assert.equal(recovered.complete, true);
    assert.equal(calls.length, previousCalls + 1);
    const note = await jsonPost('/api/notes/export', { action: 'preview', kind: 'classroom', id: completion.completionId });
    const markdown = await fetch(`${origin}/api/notes/export?previewId=${note.preview.previewId}`, { headers });
    assert.equal(markdown.status, 200);
    assert.match(markdown.headers.get('content-disposition'), /attachment/);
    assert.match(await markdown.text(), /Teach me/);
    for (const slug of ['fixture-two', 'fixture-three']) {
      reply = `[${characters[0].id}]: 解释加法。`;
      await jsonPost('/api/chat', { conceptSlug: slug, message: 'Teach me', requestId: `lesson-${slug}-001` });
      reply = '保留真实学习记录。';
      await jsonPost('/api/end-class', { conceptSlug: slug, generateFlashcards: false });
    }
    const pet = await jsonPost('/api/pet/hatch', { name: '验收伙伴', species: 'dragon', personality: 'curious' });
    const initialExp = pet.pet.experience;
    reply = '你能解释加法吗？';
    const petSession = await jsonPost('/api/feynman/sessions', { lessonSlug: 'fixture', requestId: 'pet-opening-001' });
    for (const content of ['一加一等于二。', '两个单位合在一起是两个单位。']) await jsonPost(`/api/feynman/sessions/${petSession.sessionId}/messages`, { content, requestId: randomUUID() });
    reply = JSON.stringify({ clarity: dimension, completeness: dimension, depth: dimension, goldenEggContent: '加法：一加一等于二', sourceRef: null });
    await jsonPost(`/api/feynman/sessions/${petSession.sessionId}/evaluate`, {});
    assert.equal((await jsonPost(`/api/feynman/sessions/${petSession.sessionId}/end`, {})).expGained, 20);
    assert.equal((await jsonPost(`/api/feynman/sessions/${petSession.sessionId}/end`, {})).expGained, 0);
    assert.equal((await (await fetch(`${origin}/api/pet`, { headers })).json()).pet.experience, initialExp + 20);
    console.log('PASS: Feynman request replay, concurrent evaluation, standalone Markdown, pet eligibility/hatch and one-time reward');
    previousCalls = calls.length;
    await jsonPost('/api/end-class', { conceptSlug: 'fixture', completionId: completion.completionId });
    assert.equal(calls.length, previousCalls);
    console.log('PASS: paper roster, model-purpose isolation, exercise dispute/replay, Feynman evaluation/end and partial completion recovery');
    console.log('PASS: production startup, runtime data isolation, token gate, foreign origin, settings and static asset');
  } catch (error) { console.error(output); throw error; }
  finally { try { await stopServer(child); } finally { await new Promise(resolve => modelServer.close(resolve)); } }
  await assert.rejects(fetch(`${origin}/api/health`));
  console.log('PASS: child shutdown releases the port');
  const backup = await createBackup(root, work), restored = await fs.mkdtemp(path.join(work, 'restored-'));
  await restoreBackup(backup, restored);
  const restoredChild = launch(restored);
  try {
    await waitForServer(restoredChild, origin, token, instance);
    const response = await fetch(`${origin}/api/feynman/sessions?id=${acceptanceSessionId}`, { headers });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).session.messages.length, 6);
    assert.deepEqual(await (await fetch(`${origin}/api/providers`, { headers })).json(), []);
    assert.ok((await (await fetch(`${origin}/api/pet`, { headers })).json()).pet.experience > 0);
    assert.ok((await (await fetch(`${origin}/api/practice?queue=1`, { headers })).json()).queue.length > 0);
    console.log('PASS: complete backup restored to new directory and started production with sessions, practice and pet intact; API keys absent');
  } finally { await stopServer(restoredChild); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
