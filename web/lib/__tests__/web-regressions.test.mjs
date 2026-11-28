import assert from "node:assert/strict";
import test from "node:test";
import { replaceLatestDiaryGain } from "../diary-utils.ts";
import { calculateLearningStreak } from "../learning-utils.ts";

test("updates the latest diary entry on the same day and preserves mood", () => {
  const diary = `## 2026-06-21 - Web 课堂

### 课堂收获
第一节旧内容

### 心情
开心

## 2026-06-21 - Web 课堂

### 课堂收获
第二节旧内容

### 心情
专注
`;

  const updated = replaceLatestDiaryGain(diary, "2026-06-21", "第二节新内容");

  assert.ok(updated);
  assert.match(updated, /第一节旧内容/);
  assert.doesNotMatch(updated, /第二节旧内容/);
  assert.match(updated, /### 课堂收获\n\n第二节新内容\n\n### 心情\n专注/);
});

test("increments streak when study crosses local midnight", () => {
  const previous = new Date(2026, 5, 20, 23, 30).getTime();
  const current = new Date(2026, 5, 21, 8, 0).getTime();

  assert.equal(calculateLearningStreak(3, previous, current), 4);
});

test("does not increment streak twice on the same local day", () => {
  const previous = new Date(2026, 5, 21, 8, 0).getTime();
  const current = new Date(2026, 5, 21, 20, 0).getTime();

  assert.equal(calculateLearningStreak(3, previous, current), 3);
});
