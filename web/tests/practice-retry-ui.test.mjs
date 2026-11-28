import test from "node:test";
import assert from "node:assert/strict";
import { sourceLoader } from "./source-loader.mjs";

const walk = tree => Array.isArray(tree) ? tree.flatMap(walk) : tree && typeof tree === "object" ? [tree, ...walk(tree.props?.children)] : [];
test("practice retry retains original note references, blocks changed sources, and exposes the original version after reload", async t => {
  const original = { fetch: globalThis.fetch, localStorage: globalThis.localStorage };
  const storage = new Map(), calls = [];
  globalThis.localStorage = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) };
  globalThis.fetch = async (_url, init) => {
    if (!init) return { ok: true, json: async () => ({ practices: [] }) };
    calls.push(JSON.parse(init.body));
    return { ok: false, json: async () => ({ error: "模拟断线" }) };
  };
  t.after(() => Object.assign(globalThis, original));
  const Notes = () => null;
  function mount() {
    let cursor = 0, effects = [];
    const cells = [];
    const hooks = {
      useState(initial) { const i = cursor++; if (!(i in cells)) cells[i] = initial; return [cells[i], value => { cells[i] = typeof value === "function" ? value(cells[i]) : value; }]; },
      useRef(initial) { const i = cursor++; if (!(i in cells)) cells[i] = { current: initial }; return cells[i]; },
      useEffect(fn, deps) { const i = cursor++; if (!cells[i] || deps.some((dep, j) => dep !== cells[i][j])) effects.push(fn); cells[i] = deps; },
    };
    const jsx = (type, props) => ({ type, props });
    const Component = sourceLoader({ react: hooks, "react/jsx-runtime": { jsx, jsxs: jsx }, "./NoteSources": Notes, "./ExportPanel": () => null, "@/app/components/Markdown": () => null })("components/PracticePanel.tsx").default;
    const render = () => { cursor = 0; const tree = Component({ conceptSlug: "alpha", count: 1 }); const pending = effects; effects = []; pending.forEach(fn => fn()); return walk(tree); };
    render();
    return { notes: () => render().find(node => node.type === Notes).props, create: async () => { render().find(node => node.type === "button").props.onClick(); await new Promise(setImmediate); } };
  }
  const old = [{ linkId: "old-link", versionId: "old-version" }], changed = [{ linkId: "old-link", versionId: "new-version" }];
  const first = mount(); await new Promise(setImmediate);
  first.notes().onChange(old); await first.create();
  assert.equal(calls.length, 1);
  const second = mount(); await new Promise(setImmediate);
  assert.deepEqual(second.notes().pendingNotes, old);
  second.notes().onChange(changed); await second.create();
  assert.equal(calls.length, 1);
  second.notes().onChange(old); await second.create();
  assert.equal(calls.length, 2);
  assert.equal(calls[0].requestId, calls[1].requestId);
  assert.deepEqual(calls[1].notes, old);
});
