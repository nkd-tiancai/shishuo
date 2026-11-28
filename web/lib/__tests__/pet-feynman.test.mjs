// 萌宠费曼单元测试
// 覆盖关键修复点：文件锁、等级规则、金蛋校验、宠物派生

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { fileLock } from "../file-lock.ts";
import { computeLevel, computeGrowthStage, levelProgress } from "../pet-derivations.ts";
import { sanitizeEggContent } from "../validation.ts";
import {
  isPetState,
  isGoldenEgg,
  validatePetState,
  validateGoldenEgg,
} from "../validators.ts";

// ── 等级规则 ──

test("computeLevel: 边界值", () => {
  assert.equal(computeLevel(0), 1);
  assert.equal(computeLevel(50), 1);
  assert.equal(computeLevel(99), 1);
  assert.equal(computeLevel(100), 2);
  assert.equal(computeLevel(299), 2);
  assert.equal(computeLevel(300), 3);
  assert.equal(computeLevel(599), 3);
  assert.equal(computeLevel(600), 4);
  assert.equal(computeLevel(999), 4);
  assert.equal(computeLevel(1000), 5);
  assert.equal(computeLevel(1499), 5);
  assert.equal(computeLevel(1500), 6);
  assert.equal(computeLevel(99999), 6);
});

test("computeGrowthStage: 起步是 larva 不是 egg", () => {
  assert.equal(computeGrowthStage(1), "larva");
  assert.equal(computeGrowthStage(2), "juvenile");
  assert.equal(computeGrowthStage(3), "juvenile");
  assert.equal(computeGrowthStage(4), "adult");
  assert.equal(computeGrowthStage(5), "adult");
  assert.equal(computeGrowthStage(6), "enlightened");
});

test("levelProgress: 满级处理", () => {
  const p = levelProgress(1500);
  assert.equal(p.level, 6);
  assert.equal(p.nextLevel, null);
  assert.equal(p.percentage, 1);
});

test("levelProgress: 进度条计算", () => {
  const p = levelProgress(200);
  assert.equal(p.level, 2);
  assert.equal(p.nextLevel, 3);
  assert.equal(p.current, 100);
  assert.equal(p.required, 200);
  assert.equal(p.percentage, 0.5);
});

// ── 金蛋内容校验 (FIX-3) ──

test("sanitizeEggContent: 接受合法字符串", () => {
  assert.equal(sanitizeEggContent("hello"), "hello");
  assert.equal(sanitizeEggContent("  hello  "), "hello");
  assert.equal(sanitizeEggContent("中文也行"), "中文也行");
});

test("sanitizeEggContent: 拒绝非字符串", () => {
  assert.throws(() => sanitizeEggContent({}), /必须是字符串/);
  assert.throws(() => sanitizeEggContent([]), /必须是字符串/);
  assert.throws(() => sanitizeEggContent(123), /必须是字符串/);
  assert.throws(() => sanitizeEggContent(null), /必须是字符串/);
  assert.throws(() => sanitizeEggContent(undefined), /必须是字符串/);
  assert.throws(() => sanitizeEggContent(true), /必须是字符串/);
});

test("sanitizeEggContent: 拒绝空字符串", () => {
  assert.throws(() => sanitizeEggContent(""), /不能为空/);
  assert.throws(() => sanitizeEggContent("    "), /不能为空/);
});

test("sanitizeEggContent: 限制长度 200 字符", () => {
  const long = "a".repeat(201);
  assert.throws(() => sanitizeEggContent(long), /不能超过 200 字符/);
  const exact = "a".repeat(200);
  assert.equal(sanitizeEggContent(exact), exact);
});

// ── 校验器：PetState ──

test("isPetState: 合法结构", () => {
  const valid = {
    hatchInfo: {
      name: "小智",
      species: "dragon",
      personality: "curious",
      hatchedAt: 1000,
    },
    experience: 50,
    rewardEvents: [],
    evolutions: [],
    revision: 1,
  };
  assert.ok(isPetState(valid));
});

test("isPetState: 拒绝损坏结构", () => {
  assert.ok(!isPetState({}));
  assert.ok(!isPetState({ hatchInfo: {} }));
  assert.ok(!isPetState({ hatchInfo: { name: "" } }));
  assert.ok(!isPetState({ hatchInfo: { name: "x" }, experience: -1 }));
});

test("validatePetState: 抛错而非静默", () => {
  assert.throws(() => validatePetState({}), /Invalid PetState/);
  assert.throws(() => validatePetState(null), /Invalid PetState/);
});

// ── 校验器：GoldenEgg (FIX-3/4) ──

test("isGoldenEgg: 接受 sourceRef 为 null", () => {
  const egg = {
    id: "egg-1",
    sessionId: "sess-1",
    lessonSlug: "lesson",
    content: "content",
    sourceRef: null,
    sourceText: "",
    evalSnapshot: {
      clarity: { score: 0.5, evidence: "", missing: "" },
      completeness: { score: 0.5, evidence: "", missing: "" },
      depth: { score: 0.5, evidence: "", missing: "" },
      overall: 0.5,
    },
    isEdited: false,
    createdAt: 1000,
    updatedAt: 1000,
  };
  assert.ok(isGoldenEgg(egg));
});

test("isGoldenEgg: 拒绝损坏结构", () => {
  assert.ok(!isGoldenEgg({}));
  assert.ok(!isGoldenEgg({ sourceRef: 123 }));
});

test("validateGoldenEgg: 抛错", () => {
  assert.throws(() => validateGoldenEgg({}));
});

// ── 文件锁 (FIX-1) ──

test("fileLock: 同一 key 串行执行", async () => {
  const order = [];
  const p1 = fileLock.run("test-key-1", async () => {
    order.push("p1-start");
    await new Promise((r) => setTimeout(r, 30));
    order.push("p1-end");
    return 1;
  });
  const p2 = fileLock.run("test-key-1", async () => {
    order.push("p2-start");
    await new Promise((r) => setTimeout(r, 5));
    order.push("p2-end");
    return 2;
  });
  const results = await Promise.all([p1, p2]);
  assert.deepEqual(results, [1, 2]);
  assert.deepEqual(order, ["p1-start", "p1-end", "p2-start", "p2-end"]);
});

test("fileLock: 不同 key 并发执行", async () => {
  const startA = fileLock.run("key-a-1", () => new Promise((r) => setTimeout(() => r("a"), 50)));
  const startB = fileLock.run("key-b-1", () => new Promise((r) => setTimeout(() => r("b"), 5)));
  const t0 = Date.now();
  const [a, b] = await Promise.all([startA, startB]);
  const elapsed = Date.now() - t0;
  assert.equal(a, "a");
  assert.equal(b, "b");
  assert.ok(elapsed < 100, `elapsed=${elapsed}ms, should be ~50ms`);
});

test("fileLock: 错误不破坏后续请求", async () => {
  await assert.rejects(
    () => fileLock.run("err-key-1", async () => { throw new Error("boom"); })
  );
  const ok = await fileLock.run("err-key-1", async () => 42);
  assert.equal(ok, 42);
});

test("fileLock: 10 个并发请求全部完成", async () => {
  const results = await Promise.all(
    Array.from({ length: 10 }, (_, i) =>
      fileLock.run("parallel-key", async () => {
        await new Promise((r) => setTimeout(r, Math.random() * 10));
        return i;
      })
    )
  );
  assert.equal(results.length, 10);
  assert.deepEqual(
    results.slice().sort((a, b) => a - b),
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]
  );
});

// ── 进化记录并发回写 ──

test("updateEvolutionReflection: 按 evolution id 更新，不覆盖后来记录", async () => {
  const mod = await import("../pet-derivations.ts");
  assert.equal(typeof mod.updateEvolutionReflection, "function");

  const state = {
    hatchInfo: {
      name: "小智",
      species: "dragon",
      personality: "curious",
      hatchedAt: 1000,
    },
    experience: 300,
    rewardEvents: [],
    evolutions: [
      {
        id: "evo-first",
        fromLevel: 1,
        toLevel: 2,
        fromStage: "larva",
        toStage: "juvenile",
        growthReflection: "placeholder-1",
        createdAt: 1000,
      },
      {
        id: "evo-second",
        fromLevel: 2,
        toLevel: 3,
        fromStage: "juvenile",
        toStage: "juvenile",
        growthReflection: "placeholder-2",
        createdAt: 2000,
      },
    ],
    revision: 3,
  };

  const updated = mod.updateEvolutionReflection(
    state,
    "evo-first",
    "第一阶段真正的感言"
  );

  assert.equal(updated.evolutions[0].growthReflection, "第一阶段真正的感言");
  assert.equal(updated.evolutions[1].growthReflection, "placeholder-2");
});

// ── 奖励补发与前端状态 ──

test("grantRewardForExistingPet: 已有业务对象时仍尝试幂等奖励", async () => {
  const mod = await import("../reward-policy.ts").catch(() => null);
  assert.ok(mod, "reward-policy module should exist");

  let calls = 0;
  const result = await mod.grantRewardForExistingPet(
    true,
    "event-1",
    10,
    async () => {
      calls += 1;
      return { awarded: true, reason: "granted" };
    }
  );

  assert.equal(calls, 1);
  assert.equal(result.awarded, true);
});

test("feynman ui: 失败消息回滚并显示真实奖励状态", async () => {
  const mod = await import("../feynman-ui.ts").catch(() => null);
  assert.ok(mod, "feynman-ui module should exist");

  const messages = [
    { id: "saved", content: "已保存" },
    { id: "failed", content: "发送失败" },
  ];
  assert.deepEqual(mod.removeMessageById(messages, "failed"), [messages[0]]);
  assert.equal(mod.eggRewardMessage({ awarded: true }), "已生成金蛋，奖励已发放");
  assert.equal(mod.eggRewardMessage({ awarded: false, reason: "no-pet" }), "已生成金蛋；领养萌宠后可获得经验");
  assert.equal(mod.eggRewardMessage(undefined), "已生成金蛋");
});
test("stripFeynmanReasoning: removed think blocks and trims content", async () => {
  const mod = await import("../feynman-sanitize.ts");
  assert.equal(typeof mod.stripFeynmanReasoning, "function");
  assert.equal(typeof mod.finalizeFeynmanReply, "function");
  assert.equal(
    mod.stripFeynmanReasoning("<think>secret reasoning</think> 终于可以了"),
    "终于可以了"
  );
  assert.equal(
    mod.stripFeynmanReasoning("前面内容 <think>secret reasoning</think>"),
    "前面内容"
  );
  assert.equal(mod.finalizeFeynmanReply("<think>secret</think>", "fallback"), "fallback");
});

test("stripFeynmanReasoning: handles partial and escaped reasoning leaks", async () => {
  const mod = await import("../feynman-sanitize.ts");

  assert.equal(
    mod.stripFeynmanReasoning("&lt;think&gt;secret&lt;/think&gt;（歪头）你能先解释核心概念吗？"),
    "（歪头）你能先解释核心概念吗？"
  );
  assert.equal(
    mod.stripFeynmanReasoning("<think>The user wants me to ask a question."),
    ""
  );
  assert.equal(
    mod.finalizeFeynmanReply(
      "The user wants me to act as the pet.\n\n（眨眼）你能用自己的话讲一遍吗？",
      "fallback"
    ),
    "（眨眼）你能用自己的话讲一遍吗？"
  );
  assert.equal(
    mod.finalizeFeynmanReply("The user wants me to think through the prompt.", "fallback"),
    "fallback"
  );
});

test("buildFeynmanContext: includes classroom pacing contract", async () => {
  const source = await readFile(
    new URL("../pet-context-builder.ts", import.meta.url),
    "utf8"
  );

  assert.match(source, /课堂节奏/);
  assert.match(source, /每轮只执行一种课堂动作/);
  assert.match(source, /连续拓展最多 2 轮/);
  assert.match(source, /拉回教材/);
  assert.match(source, /可以邀请用户点击“评价讲解”/);
  assert.match(source, /优先判断老师本轮发言属于/);
});
