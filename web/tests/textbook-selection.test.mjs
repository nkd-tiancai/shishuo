import assert from "node:assert/strict";
import test from "node:test";
import { sourceLoader } from "./source-loader.mjs";

const { selectTextbookSection } = sourceLoader()("lib/textbook-selection.ts");
test("numeric section boundaries do not select 1.10 when 1.1 is requested", () => {
  const content = "## 1.10 Wrong\nwrong\n## 1.1 Right\nright\n### Detail\nkeep\n## 1.2 Next\nskip";
  assert.equal(selectTextbookSection(content, "## 1.1"), "## 1.1 Right\nright\n### Detail\nkeep");
});
test("a selected chapter includes its sections but stops at the next chapter", () => {
  const content = "# Chapter 4: Neural Nets\n## 4.1 A\nkeep\n## 4.2 B\nkeep too\n# Chapter 5: Other\nskip";
  assert.equal(selectTextbookSection(content, "# Chapter 4:"), "# Chapter 4: Neural Nets\n## 4.1 A\nkeep\n## 4.2 B\nkeep too");
});
test("ambiguous headings and mentions in body/code are not silently treated as textbook chapters", () => {
  assert.equal(selectTextbookSection("## Preview of Transformer\nsoon\n## Full Transformer\nactual", "## Transformer"), "");
  assert.equal(selectTextbookSection("## Other\nWe will learn RAG later.", "## RAG"), "");
  assert.equal(selectTextbookSection("```md\n## RAG\n```\n## Other", "## RAG"), "");
});
test("short acronyms, legacy bold headings and calibre headings are supported", () => {
  assert.match(selectTextbookSection("## 2.1 The RNN {.calibre12}\nuseful", "## RNN"), /useful/);
  const content = "**2.1** **Vectors**\nkeep\n**2.2** **Next**\nskip";
  assert.match(selectTextbookSection(content, "## 2.1"), /keep/);
  assert.doesNotMatch(selectTextbookSection(content, "## 2.1"), /skip/);
});
