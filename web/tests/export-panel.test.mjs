import test from 'node:test';
import assert from 'node:assert/strict';
import { sourceLoader } from './source-loader.mjs';
const walk = tree => Array.isArray(tree) ? tree.flatMap(walk) : tree && typeof tree === 'object' ? [tree, ...walk(tree.props?.children)] : [];
const text = tree => Array.isArray(tree) ? tree.map(text).join('') : tree && typeof tree === 'object' ? text(tree.props?.children) : tree == null || typeof tree === 'boolean' ? '' : String(tree);
const settle = () => new Promise(setImmediate);
function panel(t, fetcher) {
  const previous = globalThis.fetch; globalThis.fetch = fetcher; t.after(() => { globalThis.fetch = previous; });
  const cells = []; let cursor = 0;
  const hooks = {
    useState(initial) { const i = cursor++; if (!(i in cells)) cells[i] = initial; return [cells[i], value => { cells[i] = typeof value === 'function' ? value(cells[i]) : value; }]; },
    useRef(initial) { const i = cursor++; if (!(i in cells)) cells[i] = {current:initial}; return cells[i]; },
  };
  const jsx = (type, props) => ({type,props});
  const Component = sourceLoader({react:hooks,'react/jsx-runtime':{jsx,jsxs:jsx}})('components/ExportPanel.tsx').default;
  const render = () => { cursor = 0; return Component({kind:'classroom',id:'fixture'}); };
  return { render, button: label => walk(render()).find(n => n.type === 'button' && text(n) === label) };
}
const preview = {preview:{previewId:'fixture',title:'测试课堂',content:'长预览'},destination:{enabled:true,root:'D:/fixture-vault',output:'generated'}};
const response = data => ({ok:true,json:async()=>data});
test('export shows busy state, blocks duplicate clicks and displays full saved path', async t => {
  let finish, calls = 0;
  const h = panel(t, async (_, init) => {
    if (JSON.parse(init.body).action === 'preview') return response(preview);
    calls++; return new Promise(resolve => {finish = resolve;});
  });
  h.button('预览 Obsidian 导出').props.onClick(); await settle();
  const button = h.button('确认导出到专用输出区'); button.props.onClick(); button.props.onClick();
  assert.equal(calls,1); assert.ok(h.button('正在保存…').props.disabled);
  finish(response({result:{state:'written',relative:'generated/classroom.md'}})); await settle();
  assert.equal(h.button('已保存').props.disabled,true);
  assert.match(text(h.render()),/D:\/fixture-vault\/generated\/classroom.md/);
});
test('export failure is next to the confirmation controls and keeps retryable preview', async t => {
  const h = panel(t, async (_,init) => JSON.parse(init.body).action === 'preview' ? response(preview) : {ok:false,json:async()=>({error:'连接未启用'})});
  h.button('预览 Obsidian 导出').props.onClick(); await settle();
  h.button('确认导出到专用输出区').props.onClick(); await settle();
  const details = walk(h.render()).find(n=>n.type==='details');
  assert.match(text(details),/连接未启用/);
  assert.equal(h.button('确认导出到专用输出区').props.disabled,false);
});
test('disabled vault is explained before save', async t => {
  const h = panel(t, async()=>response({...preview,destination:{...preview.destination,enabled:false}}));
  h.button('预览 Obsidian 导出').props.onClick(); await settle();
  assert.equal(h.button('确认导出到专用输出区').props.disabled,true);
  assert.match(text(h.render()),/尚未启用/);
});
test('unknown export result is reported as an error, not saved', async t => {
  const h = panel(t, async(_,init)=>response(JSON.parse(init.body).action==='preview' ? preview : {result:{state:'unexpected',relative:'x'}}));
  h.button('预览 Obsidian 导出').props.onClick(); await settle();
  h.button('确认导出到专用输出区').props.onClick(); await settle();
  assert.match(text(h.render()),/未收到有效的导出结果/);
  assert.equal(h.button('已保存'),undefined);
});
test('conflict requires an explicit approval and unchanged export shows the existing file', async t => {
  const approval = {relative:'generated/classroom.md',hash:'edited'}; let submitted;
  const h = panel(t, async(_,init)=> {
    const body = JSON.parse(init.body); if(body.action==='preview') return response(preview);
    submitted = body.approval;
    return response({result: submitted ? {state:'unchanged',relative:approval.relative} : {state:'conflict',relative:approval.relative,current:'personal changes',proposed:'new version',approval}});
  });
  h.button('预览 Obsidian 导出').props.onClick(); await settle();
  h.button('确认导出到专用输出区').props.onClick(); await settle();
  assert.equal(submitted,undefined); assert.match(text(h.render()),/不会覆盖/);
  h.button('保留原文件，另存新版本').props.onClick(); await settle();
  assert.deepEqual(submitted,approval); assert.match(text(h.render()),/已有相同内容，未重复创建/);
});
