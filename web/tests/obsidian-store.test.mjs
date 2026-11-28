import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { sourceLoader } from "./source-loader.mjs";

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "socratopia-vault-"));
  const vault = path.join(root, "vault"), data = path.join(root, "data");
  await fs.mkdir(path.join(vault, "Resources"), { recursive: true });
  await fs.mkdir(path.join(vault, ".obsidian"));
  await fs.writeFile(path.join(vault, "Resources", "独立笔记.md"), "# 我的猜想\n也许所有事件都独立。\n[[私人日记]]\n![[另一篇]]");
  await fs.writeFile(path.join(vault, "私人日记.md"), "不能发送的内容");
  await fs.writeFile(path.join(vault, ".obsidian", "config.md"), "程序配置");
  const store = sourceLoader({ "./env": { PATHS: {}, pathOrThrow: () => data }, "./obsidian-paths": { DEFAULT_VAULT: vault, OUTPUT_RELATIVE: "2.Areas/personal-growth/_wiki/Socratopia" } })("lib/obsidian-store.ts");
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return { root, vault, data, store };
}

test("vault is opt-in and only browses authorized filenames, never link targets or hidden configuration", async t => {
  const f = await fixture(t);
  await assert.rejects(f.store.browseNotes(""));
  await f.store.configureVault({ enabled: true, grants: ["Resources"] });
  assert.deepEqual((await f.store.browseNotes("")).files, ["Resources/独立笔记.md"]);
  await assert.rejects(f.store.previewNote({ relative: "私人日记.md", purpose: "discussion" }));
  await assert.rejects(f.store.previewNote({ relative: "../私人日记.md" }));
  await assert.rejects(f.store.configureVault({ enabled: true, grants: [".obsidian"] }));
  const preview = await f.store.previewNote({ relative: "Resources/独立笔记.md", purpose: "discussion" });
  assert.match(preview.content, /也许/);
  assert.doesNotMatch(preview.content, /不能发送/);
  assert.equal((await f.store.listNoteLinks()).length, 0);
  assert.equal(preview.purpose, "discussion");
});

test('a preview from another vault cannot authorize a same-name note', async t => {
  const f = await fixture(t);
  await f.store.configureVault({ enabled: true, grants: ['Resources'] });
  const preview = await f.store.previewNote({ relative: 'Resources/独立笔记.md', purpose: 'discussion' });
  assert.equal(preview.vaultRoot, f.vault);
  const file = path.join(f.data, 'obsidian-previews', `${preview.id}.json`);
  await fs.writeFile(file, JSON.stringify({ ...preview, vaultRoot: 'another-vault' }));
  await assert.rejects(f.store.confirmNote(preview.id), /不属于当前笔记库/);
});

test("permission picker lists one level of names only and does not grant or read notes", async t => {
  const f = await fixture(t);
  const root = await f.store.listVaultLocations("");
  assert.deepEqual(root.entries.map(entry => entry.relative).sort(), ["Resources", "私人日记.md"]);
  assert.equal(JSON.stringify(root).includes("不能发送的内容"), false);
  assert.equal(root.entries.some(entry => "content" in entry), false);
  assert.deepEqual((await f.store.listVaultLocations("Resources")).entries.map(entry => entry.relative), ["Resources/独立笔记.md"]);
  assert.equal((await f.store.vaultConfig()).enabled, false);
  await assert.rejects(f.store.previewNote({ relative: "私人日记.md" }));
  await assert.rejects(f.store.listVaultLocations("../"));
  await assert.rejects(f.store.listVaultLocations(".obsidian"));
  const outside = path.join(f.root, "outside"); await fs.mkdir(outside);
  await fs.symlink(outside, path.join(f.vault, "escape"), process.platform === "win32" ? "junction" : "dir");
  assert.equal((await f.store.listVaultLocations("")).entries.some(entry => entry.relative === "escape"), false);
  await assert.rejects(f.store.listVaultLocations("escape"));
});

test("confirmed snapshots survive source updates, deletion, and disconnect without changing originals", async t => {
  const f = await fixture(t);
  await f.store.configureVault({ enabled: true, grants: ["Resources"] });
  const preview = await f.store.previewNote({ relative: "Resources/独立笔记.md", purpose: "understanding", conceptSlug: "alpha" });
  const link = await f.store.confirmNote(preview.id);
  assert.equal(link.versions.length, 1);
  const file = path.join(f.vault, "Resources", "独立笔记.md");
  await fs.writeFile(file, "# 修改后的笔记\n独立性需要验证。");
  assert.equal((await f.store.noteStatus(link.id)).state, "updated");
  assert.equal((await f.store.listNoteLinks())[0].versions[0].content, preview.content);
  const update = await f.store.previewNote({ relative: link.relative, linkId: link.id, purpose: "understanding", conceptSlug: "alpha" });
  await fs.writeFile(file, "确认前又变化了");
  await assert.rejects(f.store.confirmNote(update.id));
  const current = await f.store.previewNote({ relative: link.relative, linkId: link.id, purpose: "understanding", conceptSlug: "alpha" });
  assert.equal((await f.store.confirmNote(current.id)).versions.length, 2);
  await f.store.disconnectNote(link.id);
  assert.equal(await fs.readFile(file, "utf8"), "确认前又变化了");
  assert.equal((await f.store.listNoteLinks())[0].active, false);
  await fs.unlink(file);
  assert.equal((await f.store.noteStatus(link.id)).state, "missing");
  assert.equal((await f.store.listNoteLinks())[0].versions.length, 2);
});

test("junctions and symbolic links cannot escape grants, including swapped ancestors", async t => {
  const f = await fixture(t);
  const outside = path.join(f.root, "outside"); await fs.mkdir(outside); await fs.writeFile(path.join(outside, "secret.md"), "secret");
  await fs.symlink(outside, path.join(f.vault, "Resources", "outside"), "junction");
  await f.store.configureVault({ enabled: true, grants: ["Resources"] });
  assert.equal((await f.store.browseNotes("")).files.length, 1);
  await assert.rejects(f.store.previewNote({ relative: "Resources/outside/secret.md" }));
  await assert.rejects(f.store.configureVault({ enabled: true, grants: ["Resources/outside"] }));
});

test("model uses only explicitly selected confirmed snapshots; course isolation and revoked grants are enforced", async t => {
  const f = await fixture(t);
  await f.store.configureVault({ enabled: true, grants: ["Resources"] });
  const preview = await f.store.previewNote({ relative: "Resources/独立笔记.md", purpose: "understanding", conceptSlug: "alpha" });
  const link = await f.store.confirmNote(preview.id), references = [{ linkId: link.id, versionId: preview.id }];
  assert.deepEqual(await f.store.confirmedNoteSources("alpha", []), []);
  await assert.rejects(f.store.confirmedNoteSources("beta", references));
  const used = await f.store.recordNoteUse("alpha", "classroom-request-one", references);
  assert.match(f.store.noteSourceContext(used), /个人猜想不得覆盖教材/);
  await fs.writeFile(path.join(f.vault, "Resources", "独立笔记.md"), "新版本不能静默替换");
  assert.equal((await f.store.recordNoteUse("alpha", "classroom-request-one", references))[0].content, preview.content);
  await assert.rejects(f.store.recordNoteUse("alpha", "classroom-request-one", []));
  await f.store.configureVault({ enabled: true, grants: [] });
  await assert.rejects(f.store.confirmedNoteSources("alpha", references));
});

test("disconnect remains possible when the authorized directory was removed", async t => {
  const f = await fixture(t);
  await f.store.configureVault({ enabled: true, grants: ["Resources"] });
  await fs.rename(path.join(f.vault, "Resources"), path.join(f.vault, "Renamed"));
  assert.equal((await f.store.configureVault({ enabled: false, grants: ["Resources"] })).enabled, false);
});
