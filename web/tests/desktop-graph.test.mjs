import test from 'node:test';
import assert from 'node:assert/strict';
import { sourceLoader } from './source-loader.mjs';

test('graph helpers use the supplied workspace index, not bundled private data', () => {
  const graph = sourceLoader({ '@/data/knowledge-index.json': { knowledgeBases: {} } })('lib/graph-utils.ts');
  const index = { knowledgeBases: { course: { concepts: {
    next: { slug: 'next', title: 'Next lesson', prerequisites: ['first'] },
  } } } };
  assert.deepEqual(graph.getLegacyPrerequisites('next', index), ['first']);
  assert.equal(graph.allPrerequisitesMet('next', [], index), false);
  assert.equal(graph.allPrerequisitesMet('next', ['first'], index), true);
  assert.equal(graph.knowledgeEntryToGraphNode('next', 'course', index).title, 'Next lesson');
  assert.equal(graph.getLegacyConcept('next', { knowledgeBases: {} }), undefined);
});
