import test from "node:test";
import assert from "node:assert/strict";
import { sourceLoader } from "./source-loader.mjs";
const dialogue = sourceLoader()("lib/dialogue.ts");

test("bold question headings remain with the speaker, including formulas", () => {
  const text = "**助教**：先说明。\n\n**那我问你一个**：如果 $\\tanh'(10) \\approx 0$ 呢？\n\n**同学甲**：我有疑问。";
  const result = dialogue.parseDialogue(text, "主讲教师");
  assert.deepEqual(result.map(m => m.role), ["助教", "同学甲"]);
  assert.match(result[0].content, /\*\*那我问你一个\*\*：如果/);
  assert.match(result[0].content, /\\tanh/);
  assert.equal(dialogue.parseDialogue("**结论**：正文", "助教")[0].content, "**结论**：正文");
});

test("legacy display preserves indices, originals and headings, and resets attribution at user turns", () => {
  const messages = [{role:"同学甲",content:"疑问",timestamp:1},{role:"user",content:"解释一下",timestamp:2},{role:"那我问你一个",content:"问题",timestamp:3},{role:"同学乙",content:"回应",timestamp:4},{role:"补充",content:"内容",timestamp:5}];
  const original = structuredClone(messages);
  const result = dialogue.displayDialogue(messages, "助教");
  assert.deepEqual(result.map(m => m.role), ["同学甲","user","助教","同学乙","同学乙"]);
  assert.equal(result[2].content,"**那我问你一个**：\n\n问题");
  assert.deepEqual(messages, original);
  assert.equal(result.length, messages.length);
});
