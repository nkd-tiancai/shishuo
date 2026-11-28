import test from "node:test";
import assert from "node:assert/strict";
import { sourceLoader } from "./source-loader.mjs";

test("Feynman keeps the selected review point and does not label a note placeholder as textbook", async () => {
  let reads = 0;
  const load = sourceLoader({
    "./knowledge-index": { getConcept: slug => ({ slug, title: "独立性", file: "note.md", materialType: "note", concepts: ["独立性"] }), getPrerequisites: () => [] },
    "./data-adapter": { readTextbookChapter: async () => { reads++; return "PLACEHOLDER-NOT-TEXTBOOK"; } },
    "./textbook-segments": { loadSegments: async () => { reads++; return []; }, formatSegmentsForPrompt: () => "" },
  });
  const context = await load("lib/pet-context-builder.ts").buildFeynmanContext({ conceptSlug: "note", knowledgePoint: "独立性条件", petName: "学习伙伴", petPersonality: "curious", userMessage: "开始", history: "", goldenEggs: [] });
  assert.match(context.systemPrompt, /本次复习考点：独立性条件/);
  assert.doesNotMatch(context.systemPrompt, /PLACEHOLDER-NOT-TEXTBOOK/);
  assert.match(context.systemPrompt, /没有已核对的教材/);
  assert.equal(reads, 0);
});

test("focused Feynman evaluation scores only the chosen point and never cites note placeholders", async () => {
  let prompt = "", reads = 0;
  const dimension = { score: 0.5, evidence: "检查概率乘积", missing: "条件" };
  const load = sourceLoader({
    "./knowledge-index": { getConcept: slug => ({ slug, title: "概率论", materialType: "note" }) },
    "./textbook-segments": { loadSegments: async () => { reads++; return [{ id: "p1", content: "placeholder" }]; }, formatSegmentsForPrompt: () => "" },
    "./llm-router": { routeForFeynman: () => "minimax", chat: async (_model, messages) => { prompt = messages[0].content; return JSON.stringify({ clarity: dimension, completeness: dimension, depth: dimension, goldenEggContent: "独立性：需要检查条件", sourceRef: "p1" }); } },
  });
  const result = await load("lib/egg-extractor.ts").evaluateAndExtract("note", "检查概率乘积", "独立性条件");
  assert.match(prompt, /仅评价本次考点：独立性条件/);
  assert.match(prompt, /不按整门课程覆盖率扣分/);
  assert.equal(result.draft.sourceRef, null);
  assert.equal(reads, 0);
});
