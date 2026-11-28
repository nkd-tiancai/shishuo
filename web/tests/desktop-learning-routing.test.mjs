import test from 'node:test';
import assert from 'node:assert/strict';
import { sourceLoader } from './source-loader.mjs';

test('desktop health reports the saved default model without requiring legacy environment keys', async t => {
  const before = process.env.SOCRATOPIA_DESKTOP;
  process.env.SOCRATOPIA_DESKTOP = '1';
  t.after(() => { if (before === undefined) delete process.env.SOCRATOPIA_DESKTOP; else process.env.SOCRATOPIA_DESKTOP = before; });
  let providers = [];
  const load = sourceLoader({
    'next/server': { NextResponse: { json: value => value } },
    'fs/promises': { access: async () => {} },
    '@/lib/env': { PATHS: { tutoringRoot: 't', teacherDir: 't', markdownDir: 'm', webDataDir: 'd', knowledgeIndex: 'i' } },
    '@/lib/llm-router': { getModel: () => 'legacy-model' },
    '@/lib/desktop-providers': { listDesktopProviders: async () => providers },
  });
  const get = load('app/api/health/route.ts').GET;
  assert.equal((await get()).checks.providerConfigured, false);
  providers = [{ role: 'default', name: 'Chosen API', model: 'chosen-model', hasKey: true }];
  const health = await get();
  assert.equal(health.checks.providerConfigured, true);
  assert.equal(health.checks.activeModel, 'chosen-model');
  assert.equal(health.checks.activeProvider, 'Chosen API');
});

test('pet reflection requests the Feynman provider purpose', async () => {
  let options;
  const state = { hatchInfo: { name: 'Test', personality: 'curious' }, evolutions: [{ id: 'event', fromLevel: 1, toLevel: 2, fromStage: 'baby', toStage: 'young', growthReflection: '' }] };
  const load = sourceLoader({
    './llm-router': { routeForFeynman: () => 'minimax', chat: async (_type, _messages, value) => { options = value; return 'A meaningful reflection'; } },
    './server-storage': { readPetState: async () => state, writePetState: async () => {}, fileLock: { run: async (_key, action) => action() } },
    './pet-derivations': { updateEvolutionReflection: value => value },
  });
  await load('lib/evolution-engine.ts').finalizeEvolutionReflection('event');
  assert.equal(options.purpose, 'feynman');
});
