import test from "node:test";
import assert from "node:assert/strict";
import { sourceLoader } from "./source-loader.mjs";
const dialogue = sourceLoader()("lib/dialogue.ts");

test("bold question headings remain with the speaker, including formulas", () => {
  const text = "**九雀**：先说明。\n\n**那我问你一个**：如果 $\\tanh'(10) \\approx 0$ 呢？\n\n**小华**：我有疑问。";
  const result = dialogue.parseDialogue(text, "马超");
  assert.deepEqual(result.map(m => m.role), ["九雀", "小华"]);
  assert.match(result[0].content, /\*\*那我问你一个\*\*：如果/);
  assert.match(result[0].content, /\\tanh/);
  assert.equal(dialogue.parseDialogue("**结论**：正文", "九雀")[0].content, "**结论**：正文");
});

test("legacy display preserves indices, originals and headings, and resets attribution at user turns", () => {
  const messages = [{role:"小华",content:"疑问",timestamp:1},{role:"user",content:"解释一下",timestamp:2},{role:"那我问你一个",content:"问题",timestamp:3},{role:"牢施",content:"回应",timestamp:4},{role:"补充",content:"内容",timestamp:5}];
  const original = structuredClone(messages);
  const result = dialogue.displayDialogue(messages, "九雀");
  assert.deepEqual(result.map(m => m.role), ["小华","user","九雀","牢施","牢施"]);
  assert.equal(result[2].content,"**那我问你一个**：\n\n问题");
  assert.deepEqual(messages, original);
  assert.equal(result.length, messages.length);
});
