import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { sourceLoader } from "./source-loader.mjs";

test("classroom export preserves actual answers, labels AI text, redacts configured secrets, and retries independently", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "socratopia-learning-export-"));
  const vault = path.join(root, "vault"), data = path.join(root, "data");
  await fs.mkdir(vault); await fs.mkdir(data);
  await fs.writeFile(path.join(data, "providers.json"), JSON.stringify([{ apiKey: "private-test-api-key" }]));
  const original = "[user]: 我原先误以为所有事件独立。\n[马超]: 独立需要满足条件。\n[user]: private-test-api-key";
  const load = sourceLoader({
    "./env": { PATHS: {}, pathOrThrow: () => data },
    "./obsidian-paths": { DEFAULT_VAULT: vault, OUTPUT_RELATIVE: "2.Areas/personal-growth/_wiki/Socratopia" },
    "./class-completion": { readCompletion: async () => ({ conceptSlug: "alpha", conceptTitle: "独立性", createdAt: 1000, summary: original, diary: "记录显示用户纠正了一个理解。", steps: { diary: { status: "done" }, flashcards: { status: "failed", error: "生成失败" } } }) },
  });
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const exports = load("lib/learning-export.ts");
  const preview = await exports.prepareLearningExport("classroom", "completion-1");
  assert.match(preview.content, /我原先误以为所有事件独立/);
  assert.match(preview.content, /AI 整理（非用户原话）/);
  assert.match(preview.content, /flashcards: failed/);
  assert.doesNotMatch(preview.content, /private-test-api-key/);
  assert.equal((await exports.prepareLearningExport("classroom", "completion-1")).previewId, preview.previewId);
  await assert.rejects(exports.confirmLearningExport(preview.previewId));
  assert.equal((await exports.readLearningExport(preview.previewId)).content, preview.content);
  await assert.rejects(exports.readLearningExport('../outside'));
  await load("lib/obsidian-store.ts").configureVault({ enabled: true, grants: [] });
  const result = await exports.confirmLearningExport(preview.previewId);
  assert.equal(result.state, "written");
  assert.equal((await exports.confirmLearningExport(preview.previewId)).state, "unchanged");
  await assert.rejects(exports.prepareLearningExport("private", "anything"));
  assert.equal(original.includes("private-test-api-key"), true);
});

test("desktop exports retain stable course identity and do not link old-vault sources into the current vault", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "socratopia-desktop-export-"));
  const oldDesktop = process.env.SOCRATOPIA_DESKTOP;
  process.env.SOCRATOPIA_DESKTOP = "1";
  t.after(async () => {
    if (oldDesktop === undefined) delete process.env.SOCRATOPIA_DESKTOP;
    else process.env.SOCRATOPIA_DESKTOP = oldDesktop;
    await fs.rm(root, { recursive: true, force: true });
  });
  const load = sourceLoader({
    "./env": { PATHS: {}, pathOrThrow: () => root },
    "./class-completion": {},
    "./practice-store": {},
    "./desktop-providers": { readDesktopProviders: async () => [] },
    "./obsidian-paths": { DEFAULT_VAULT: path.join(root, "current"), OUTPUT_RELATIVE: "Socratopia" },
    "./obsidian-store": {
      noteHash: value => "a".repeat(64),
      listNoteLinks: async () => [{ active: true, versions: [{ relative: "ideas/math.md", vaultRoot: path.join(root, "old"), purpose: "discussion", startLine: 1, endLine: 2, hash: "old-source" }] }],
    },
    "./obsidian-export": { listExports: async () => [] },
    "./knowledge-index": { getConcept: () => ({ title: "独立性", file: "math.md" }) },
  });
  const preview = await load("lib/learning-export.ts").prepareLearningExport("course", "alpha");
  assert.match(preview.content, /course: "alpha"/);
  assert.match(preview.content, /ideas\/math.md/);
  assert.match(preview.content, /历史来源/);
  assert.doesNotMatch(preview.content, /127\.0\.0\.1:3000|\]\(\.\.\/ideas/);
});
