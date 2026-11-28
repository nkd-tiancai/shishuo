import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

function load(relative, mocks = {}, globals = {}) {
  const source = readFileSync(new URL("../" + relative, import.meta.url), "utf8");
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const module = { exports: {} };
  new Function("require", "module", "exports", ...Object.keys(globals), code)(
    (name) => { assert.ok(Object.hasOwn(mocks, name), "Unexpected import: " + name); return mocks[name]; },
    module, module.exports, ...Object.values(globals)
  );
  return module.exports;
}
function nodes(tree) {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (!tree || typeof tree !== "object") return [];
  return [tree, ...nodes(tree.props?.children)];
}
function harness(relative, props, globals = {}) {
  const cells = [];
  let cursor = 0;
  const hooks = {
    useState(initial) {
      const index = cursor++;
      if (!(index in cells)) cells[index] = initial;
      return [cells[index], (value) => { cells[index] = typeof value === "function" ? value(cells[index]) : value; }];
    },
    useRef(initial) {
      const index = cursor++;
      if (!(index in cells)) cells[index] = { current: initial };
      return cells[index];
    },
    useEffect() {},
  };
  const jsx = (type, props) => ({ type, props });
  const Component = load(relative, {
    react: hooks, "react/jsx-runtime": { jsx, jsxs: jsx },
    "@/lib/feynman-sanitize": load("lib/feynman-sanitize.ts"),
    "@/lib/feynman-ui": load("lib/feynman-ui.ts"),
    "@/components/common/TextbookSegmentModal": "TextbookSegmentModal",
    "@/components/pet/PetAvatar": "PetAvatar",
    "@/app/components/Markdown": "Markdown",
  }, globals).default;
  const render = () => { cursor = 0; return Component(props); };
  return { render, find: (type) => nodes(render()).find((node) => node.type === type),
    button: (label) => nodes(render()).find((node) => node.type === "button" && node.props.children === label) };
}
const chat = (props) => harness("components/feynman/FeynmanChat.tsx", {
  petName: "小智", petPersonality: "curious", messages: [], loading: false, onEnd() {}, ...props,
});
const enterText = (h, value) => h.find("textarea").props.onChange({ target: { value } });

test("讲解发送失败保留原文，重试成功才清空", async () => {
  let ok = false;
  const h = chat({ onSend: async (value) => { assert.equal(value, "保留这段讲解"); return ok; } });
  enterText(h, "保留这段讲解");
  await h.button("发送").props.onClick();
  assert.equal(h.find("textarea").props.value, "保留这段讲解");
  ok = true;
  await h.button("发送").props.onClick();
  assert.equal(h.find("textarea").props.value, "");
});

test("中文输入法确认和 229 键码不触发发送，普通回车可发送", async () => {
  let calls = 0;
  const h = chat({ onSend: async () => { calls++; return true; } });
  enterText(h, "向量归一化");
  for (const [isComposing, keyCode] of [[true, 13], [false, 229]]) {
    h.find("textarea").props.onKeyDown({ key: "Enter", shiftKey: false, keyCode, nativeEvent: { isComposing },
      preventDefault() { assert.fail("输入法确认不应被阻止"); } });
  }
  assert.equal(calls, 0);
  let prevented = false;
  h.find("textarea").props.onKeyDown({ key: "Enter", shiftKey: false, keyCode: 13, nativeEvent: { isComposing: false },
    preventDefault() { prevented = true; } });
  assert.equal(calls, 1);
  assert.equal(prevented, true);
});

test("快速重复点击只发一次，等待期间新写的内容不会被清空", async () => {
  let release, calls = 0;
  const h = chat({ onSend: () => { calls++; return new Promise((resolve) => { release = resolve; }); } });
  enterText(h, "第一段讲解");
  const click = h.button("发送").props.onClick;
  const first = click(), second = click();
  assert.equal(calls, 1);
  enterText(h, "准备下一段讲解");
  release(true);
  await Promise.all([first, second]);
  assert.equal(h.find("textarea").props.value, "准备下一段讲解");
});

test("完整保留超过四段的萌宠回复和用户输入，未评价时不可结束", () => {
  const h = chat({ onSend: async () => true, messages: [
    { id: "p", role: "pet", content: "第一段\n\n第二段\n\n第三段\n\n第四段\n\n第五段", timestamp: 1 },
    { id: "u", role: "user", content: "I need to normalize this vector. <think>是我输入的文本", timestamp: 2 },
  ] });
  assert.match(JSON.stringify(h.render()), /第五段/);
  assert.match(JSON.stringify(h.render()), /I need to normalize this vector\. <think>/);
  assert.equal(h.button("结束复习").props.disabled, true);
  assert.equal(chat({ canEnd: true, onSend: async () => true }).button("结束复习").props.disabled, false);
});

test("金蛋保存失败展示错误并保留编辑，重试成功后禁用再次保存", async () => {
  let fail = true, saved = 0;
  const saving = [];
  const h = harness("components/feynman/EggDraftCard.tsx", {
    draft: { content: "原始草案" }, sessionId: "test", lessonSlug: "test",
    onSaved: () => { saved++; }, onSavingChange: (value) => saving.push(value),
  }, { fetch: async (_url, init) => {
    assert.equal(JSON.parse(init.body).content, "我的金蛋");
    return { ok: !fail, json: async () => fail ? { error: "保存暂不可用" } : { reward: { awarded: true } } };
  } });
  enterText(h, "我的金蛋");
  await h.button("保存金蛋").props.onClick();
  assert.match(JSON.stringify(h.render()), /保存暂不可用/);
  assert.equal(h.find("textarea").props.value, "我的金蛋");
  assert.equal(saved, 0);
  fail = false;
  await h.button("保存金蛋").props.onClick();
  assert.equal(saved, 1);
  assert.equal(h.button("✓ 已保存").props.disabled, true);
  assert.deepEqual(saving, [true, false, true, false]);
});

test("金蛋拒绝空白和超长内容，重复点击保存仅提交一次", async () => {
  let calls = 0, release;
  const h = harness("components/feynman/EggDraftCard.tsx", {
    draft: { content: "金蛋" }, sessionId: "test", lessonSlug: "test", onSaved() {},
  }, { fetch: () => { calls++; return new Promise((resolve) => { release = resolve; }); } });
  for (const value of ["  ", "字".repeat(201)]) {
    enterText(h, value);
    assert.equal(h.button("保存金蛋").props.disabled, true);
    await h.button("保存金蛋").props.onClick();
  }
  assert.equal(calls, 0);
  enterText(h, "有效金蛋");
  const click = h.button("保存金蛋").props.onClick;
  const first = click(), second = click();
  assert.equal(calls, 1);
  assert.equal(h.find("textarea").props.disabled, true);
  release({ ok: true, json: async () => ({ reward: { awarded: true } }) });
  await Promise.all([first, second]);
});
