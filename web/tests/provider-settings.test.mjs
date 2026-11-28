import test from 'node:test';
import assert from 'node:assert/strict';
import { sourceLoader } from './source-loader.mjs';

const walk = tree => Array.isArray(tree) ? tree.flatMap(walk) : tree && typeof tree === 'object' ? [tree, ...walk(tree.props?.children)] : [];
async function options(t, desktop) {
  const oldFetch = globalThis.fetch, oldStorage = globalThis.localStorage;
  globalThis.fetch = async url => ({ ok: true, json: async () => url === '/api/health' ? { desktop } : [] });
  globalThis.localStorage = { getItem: () => null, setItem: () => {} };
  t.after(() => { globalThis.fetch = oldFetch; if (oldStorage === undefined) delete globalThis.localStorage; else globalThis.localStorage = oldStorage; });
  const cells = []; let cursor = 0;
  const effects = [];
  const hooks = {
    useState(initial) { const i = cursor++; if (!(i in cells)) cells[i] = initial; return [cells[i], value => { cells[i] = value; }]; },
    useRef(initial) { const i = cursor++; if (!(i in cells)) cells[i] = { current: initial }; return cells[i]; },
    useEffect(effect) { const i = cursor++; if (!(i in cells)) { cells[i] = true; effects.push(effect); } },
  };
  const jsx = (type, props) => ({ type, props });
  const Page = sourceLoader({ react: hooks, 'react/jsx-runtime': { jsx, jsxs: jsx } })('app/settings/page.tsx').default;
  const render = () => { cursor = 0; return Page(); };
  render(); effects.forEach(effect => effect());
  await new Promise(setImmediate);
  const add = walk(render()).find(n => n.type === 'button' && String(n.props.children).includes('添加 API'));
  add.props.onClick();
  const form = walk(render()).find(n => typeof n.type === 'function' && n.type.name === 'ProviderForm');
  return walk(form.type(form.props)).filter(n => n.type === 'option').map(n => n.props.value);
}
test('desktop settings expose private, practice and Feynman overrides', async t => {
  assert.deepEqual((await options(t, true)).sort(), ['classroom', 'default', 'feynman', 'groupchat', 'paper', 'practice', 'private']);
});
test('personal Web keeps its original provider choices', async t => {
  assert.deepEqual((await options(t, false)).sort(), ['classroom', 'default', 'groupchat', 'paper']);
});
