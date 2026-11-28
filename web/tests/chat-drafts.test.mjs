import assert from "node:assert/strict";
import test from "node:test";
import { sourceLoader } from "./source-loader.mjs";

function nodes(tree) {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (!tree || typeof tree !== "object") return [];
  return [tree, ...nodes(tree.props?.children)];
}
function storage(t) {
  const original = globalThis.localStorage;
  const map = new Map();
  globalThis.localStorage = { getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, value), removeItem: key => map.delete(key) };
  t.after(() => { globalThis.localStorage = original; });
  return map;
}
function input(props) {
  const cells = [];
  let cursor = 0, effects = [];
  const hooks = {
    useState(initial) { const i = cursor++; if (!(i in cells)) cells[i] = initial; return [cells[i], value => { cells[i] = typeof value === "function" ? value(cells[i]) : value; }]; },
    useRef(initial) { const i = cursor++; if (!(i in cells)) cells[i] = { current: initial }; return cells[i]; },
    useEffect(fn, deps) { const i = cursor++; if (!cells[i] || deps.some((dep, j) => dep !== cells[i][j])) effects.push(fn); cells[i] = deps; },
  };
  const jsx = (type, props) => ({ type, props });
  const Component = sourceLoader({ react: hooks, "react/jsx-runtime": { jsx, jsxs: jsx } })("components/ChatInput.tsx").default;
  const render = () => { cursor = 0; const tree = Component(props); const pending = effects; effects = []; pending.forEach(effect => effect()); return tree; };
  render();
  const find = type => nodes(render()).find(node => node.type === type);
  return { type: value => find("textarea").props.onChange({ target: { value } }), value: () => find("textarea").props.value, send: () => find("button").props.onClick(), key: event => find("textarea").props.onKeyDown(event) };
}

test("draft survives page unmount and is isolated by course and private chat", t => {
  storage(t);
  input({ draftKey: "classroom:alpha", onSend() {} }).type("还没写完的推导");
  assert.equal(input({ draftKey: "classroom:beta", onSend() {} }).value(), "");
  assert.equal(input({ draftKey: "chat:private-xiaohua", onSend() {} }).value(), "");
  assert.equal(input({ draftKey: "classroom:alpha", onSend() {} }).value(), "还没写完的推导");
});

test("failed send keeps draft and successful retry clears it", async t => {
  const map = storage(t);
  let ok = false;
  const h = input({ draftKey: "paper:a", onSend: async () => ok });
  h.type("论文问题");
  await h.send();
  assert.equal(h.value(), "论文问题");
  ok = true;
  await h.send();
  assert.equal(h.value(), "");
  assert.equal(map.has("socratopia-draft:paper:a"), false);
});

test("IME confirmation does not send and rapid clicks produce one request", async t => {
  storage(t);
  let count = 0, finish;
  const h = input({ draftKey: "classroom:a", onSend: () => { count++; return new Promise(resolve => { finish = resolve; }); } });
  h.type("条件概率");
  for (const [isComposing, keyCode] of [[true, 13], [false, 229]]) h.key({ key: "Enter", nativeEvent: { isComposing }, keyCode, preventDefault() { assert.fail(); } });
  assert.equal(count, 0);
  const first = h.send();
  await h.send();
  assert.equal(count, 1);
  h.type("下一段还没发送");
  finish(true);
  await first;
  assert.equal(h.value(), "下一段还没发送");
});

test("a late success after navigation cannot erase a newer draft on the same course", async t => {
  const map = storage(t);
  let finish;
  const old = input({ draftKey: "classroom:a", onSend: () => new Promise(resolve => { finish = resolve; }) });
  old.type("正在发送");
  const request = old.send();
  const reopened = input({ draftKey: "classroom:a", onSend() {} });
  reopened.type("新的草稿");
  finish(true);
  await request;
  assert.equal(map.get("socratopia-draft:classroom:a"), "新的草稿");
});
