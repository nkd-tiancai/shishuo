import assert from "node:assert/strict";
import test from "node:test";
import { sourceLoader } from "./source-loader.mjs";

const { stripModelReasoning } = sourceLoader()("lib/model-output.ts");

test("model reasoning tags are removed before the reply reaches the UI", () => {
  assert.equal(
    stripModelReasoning("<think>内部分析</think>\n**[九雀]**：正式回答"),
    "**[九雀]**：正式回答",
  );
  assert.equal(stripModelReasoning("<think>未闭合的内部分析"), "");
});

test("obvious unwrapped meta-reasoning is removed while the answer is kept", () => {
  const raw = [
    "The user is asking what this means.",
    "Let me think about how to explain it.",
    "",
    "**[九雀]**：先看导数是否能把梯度传回去。",
  ].join("\n");
  assert.equal(stripModelReasoning(raw), "**[九雀]**：先看导数是否能把梯度传回去。");
});
