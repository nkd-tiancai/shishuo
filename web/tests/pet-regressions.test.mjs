import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

async function loadTs(relative, mocks = {}, globals = {}) {
  const source = await readFile(new URL("../" + relative, import.meta.url), "utf8");
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  const module = { exports: {} };
  new Function("require", "module", "exports", ...Object.keys(globals), code)(
    (name) => { assert.ok(Object.hasOwn(mocks, name), "Unexpected import: " + name); return mocks[name]; },
    module, module.exports, ...Object.values(globals)
  );
  return module.exports;
}
const validHatch = { name: "  学伴  ", species: "dragon", personality: "curious" };
const request = (body) => ({ json: async () => body });
const response = (body, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
const pet = { hatchInfo: { name: "学伴", species: "dragon", personality: "curious", hatchedAt: 1000 }, experience: 50, rewardEvents: [], evolutions: [], revision: 1 };
const derived = { level: 1, growthStage: "larva", progress: { current: 50, required: 100, percentage: 0.5, nextLevel: 2 }, eggCount: 0 };

async function hatchHarness(options = {}) {
  let state = null, writes = 0, logs = 0, progressReads = 0;
  const derivations = await loadTs("lib/pet-derivations.ts");
  const locks = await loadTs("lib/file-lock.ts");
  const store = await loadTs("lib/pet-store.ts", {
    "./server-storage": {
      ...locks,
      readPetState: async () => { if (options.readError) throw new Error("storage unavailable"); return structuredClone(state); },
      writePetState: async (next) => { writes++; state = structuredClone(next); },
    },
    "./pet-derivations": derivations,
    "./feynman-session-store": { initPetDialogueLog: async () => { logs++; } },
    "./progress-store": { getProgress: async () => { const count = options.counts?.[progressReads++] ?? 3; return { learned: Array.from({ length: count }, (_, i) => "lesson-" + i) }; } },
  });
  const route = await loadTs("app/api/pet/hatch/route.ts", {
    "next/server": { NextResponse: { json: (body, init = {}) => ({ body, status: init.status ?? 200 }) } },
    "@/lib/pet-store": store, "@/lib/pet-derivations": derivations,
  });
  return { route, store, state: () => ({ pet: state, writes, logs }) };
}

test("孵化拒绝非法 JSON、非对象请求及无效名字，均为 400 且不写状态", async () => {
  const h = await hatchHarness();
  for (const body of [null, [], true, "name", 123]) assert.equal((await h.route.POST(request(body))).status, 400);
  assert.equal((await h.route.POST({ json: async () => { throw new SyntaxError("invalid JSON"); } })).status, 400);
  for (const name of [undefined, null, 5, "", "   ", "x".repeat(21)]) assert.equal((await h.route.POST(request({ ...validHatch, name }))).status, 400);
  assert.equal(h.state().writes, 0);
});

test("十个并发领养只有一次成功，剩余返回 409，不重复写入或初始化日志", async () => {
  const h = await hatchHarness();
  const results = await Promise.all(Array.from({ length: 10 }, () => h.route.POST(request(validHatch))));
  assert.equal(results.filter((r) => r.status === 200).length, 1);
  assert.equal(results.filter((r) => r.status === 409).length, 9);
  assert.equal(h.state().writes, 1);
  assert.equal(h.state().logs, 1);
  assert.equal(h.state().pet.hatchInfo.name, "学伴");
  assert.equal(h.state().pet.experience, 50);
  assert.equal((await h.route.POST(request(validHatch))).status, 409);
  assert.equal(h.state().writes, 1);
});

test("课程不足或资格在取得锁前变化返回 403，真正的存储错误保留 500", async () => {
  for (const counts of [[2], [3, 2]]) {
    const h = await hatchHarness({ counts });
    assert.equal((await h.route.POST(request(validHatch))).status, 403);
    assert.equal(h.state().writes, 0);
  }
  const h = await hatchHarness({ readError: true });
  assert.equal((await h.route.POST(request(validHatch))).status, 500);
  assert.equal(h.state().writes, 0);
});

const settle = () => new Promise((resolve) => setImmediate(resolve));
function nodes(tree) {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (!tree || typeof tree !== "object") return [];
  return [tree, ...nodes(tree.props?.children)];
}
function text(tree) {
  if (Array.isArray(tree)) return tree.map(text).join("");
  if (tree === null || tree === undefined || typeof tree === "boolean") return "";
  return typeof tree === "object" ? text(tree.props?.children) : String(tree);
}
async function uiHarness(relative, fetch, props = {}) {
  const state = [], effects = [];
  let cursor = 0, mounted = false;
  const hooks = {
    useState: (initial) => {
      const index = cursor++;
      if (!(index in state)) state[index] = initial;
      return [state[index], (value) => { state[index] = typeof value === "function" ? value(state[index]) : value; }];
    },
    useEffect: (action) => { if (!mounted) effects.push(action); },
  };
  const jsx = (type, props) => ({ type, props });
  const component = (await loadTs(relative, {
    react: hooks, "react/jsx-runtime": { jsx, jsxs: jsx },
    "@/components/pet/PetAvatar": "PetAvatar",
    "@/components/pet/HatchRitual": "HatchRitual", "@/components/pet/PetStatusCard": "PetStatusCard", "./PetAvatar": "PetAvatar",
  }, { fetch })).default;
  function render() { cursor = 0; const tree = component(props); mounted = true; return tree; }
  return { render, mount: async () => { render(); for (const effect of effects.splice(0)) effect(); await settle(); return render(); } };
}

test("萌宠接口 500 展示错误并允许重试；已有萌宠不读取资格接口", async () => {
  const calls = [];
  let failed = true;
  const h = await uiHarness("app/pet/page.tsx", async (url) => {
    calls.push(url); assert.equal(url, "/api/pet");
    return failed ? response({ error: "状态暂不可用" }, 500) : response({ pet, derived });
  });
  let tree = await h.mount();
  assert.match(text(tree), /状态暂不可用/);
  const retry = nodes(tree).find((node) => node.type === "button");
  assert.ok(retry); failed = false; await retry.props.onClick(); tree = h.render();
  assert.ok(nodes(tree).some((node) => node.type === "PetStatusCard"));
  assert.ok(!nodes(tree).some((node) => node.props?.role === "alert"));
  assert.deepEqual(calls, ["/api/pet", "/api/pet"]);
});

test("资格接口失败不会显示错误领养表单，重试成功后恢复领养", async () => {
  let failed = true;
  const h = await uiHarness("app/pet/page.tsx", async (url) => {
    if (url === "/api/pet") return response({ pet: null });
    assert.equal(url, "/api/pet/eligibility");
    return failed ? response({ error: "资格暂不可用" }, 503) : response({ canHatch: true, learnedCount: 3, reason: "ok" });
  });
  let tree = await h.mount(); assert.match(text(tree), /资格暂不可用/);
  assert.ok(!nodes(tree).some((node) => node.type === "HatchRitual"));
  failed = false; await nodes(tree).find((node) => node.type === "button").props.onClick(); tree = h.render();
  assert.ok(nodes(tree).some((node) => node.type === "HatchRitual"));
});

test("领养表单关联名字标签并经表单提交，状态刷新完成前持续禁止提交", async () => {
  let finishRefresh, payload;
  const h = await uiHarness("components/pet/HatchRitual.tsx", async (_url, init) => {
    payload = JSON.parse(init.body); return response({ pet, derived });
  }, { learnedCount: 3, onComplete: () => new Promise((resolve) => { finishRefresh = resolve; }) });
  let tree = h.render(); assert.equal(tree.type, "form");
  const input = nodes(tree).find((node) => node.type === "input");
  assert.ok(nodes(tree).some((node) => node.type === "label" && node.props.htmlFor === input.props.id));
  input.props.onChange({ target: { value: "  学伴  " } }); tree = h.render();
  let prevented = false; tree.props.onSubmit({ preventDefault: () => { prevented = true; } });
  await settle(); tree = h.render(); assert.equal(prevented, true);
  assert.equal(tree.props["aria-busy"], true);
  assert.equal(nodes(tree).find((node) => node.props?.type === "submit").props.disabled, true);
  assert.equal(payload.name, "学伴"); assert.equal(payload.personality, "curious"); assert.equal(typeof finishRefresh, "function");
  finishRefresh(); await settle(); tree = h.render(); assert.equal(tree.props["aria-busy"], false);
  assert.equal(nodes(tree).find((node) => node.props?.type === "submit").props.disabled, false);
});

test("领养失败保留名字和错误提示，允许重新提交", async () => {
  let completions = 0;
  const h = await uiHarness("components/pet/HatchRitual.tsx", async () => response({ error: "领养暂不可用" }, 503), {
    learnedCount: 3, onComplete: () => { completions++; },
  });
  let tree = h.render(); nodes(tree).find((node) => node.type === "input").props.onChange({ target: { value: "学伴" } });
  tree = h.render(); tree.props.onSubmit({ preventDefault() {} }); await settle(); tree = h.render();
  assert.match(text(tree), /领养暂不可用/);
  assert.equal(nodes(tree).find((node) => node.type === "input").props.value, "学伴");
  assert.equal(nodes(tree).find((node) => node.props?.type === "submit").props.disabled, false);
  assert.equal(completions, 0);
});
