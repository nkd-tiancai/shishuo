const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { EventEmitter } = require('node:events');
const { waitForServer, freePort, stopServer } = require('./runtime.cjs');

async function fixture(t, handler) {
  const server = http.createServer(handler);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  return `http://127.0.0.1:${server.address().port}`;
}
function child() { const value = new EventEmitter(); value.exitCode = null; value.signalCode = null; return value; }
test('readiness requires successful HTTP, ready flag and matching instance', async t => {
  let mode = 0;
  const url = await fixture(t, (req, res) => {
    assert.equal(req.headers['x-socratopia-desktop'], 'test-token');
    res.statusCode = mode === 0 ? 500 : 200;
    res.end(JSON.stringify({ desktopReady: mode === 2, instanceId: mode === 1 ? 'other' : 'ours' }));
  });
  await assert.rejects(waitForServer(child(), url, 'test-token', 'ours', { timeout: 80, interval: 5 }));
  mode = 1;
  await assert.rejects(waitForServer(child(), url, 'test-token', 'ours', { timeout: 80, interval: 5 }));
  mode = 2;
  await waitForServer(child(), url, 'test-token', 'ours', { timeout: 500, interval: 5 });
});
test('clean early exit and spawn errors reject instead of hanging', async t => {
  const url = await fixture(t, (_req, res) => res.end('{}'));
  for (const event of ['exit', 'error']) {
    const proc = child();
    const promise = waitForServer(proc, url, 'token', 'id', { timeout: 1000, interval: 5 });
    setImmediate(() => proc.emit(event, event === 'exit' ? 0 : new Error('spawn failed')));
    await assert.rejects(promise);
    assert.equal(proc.listenerCount('exit'), 0);
    assert.equal(proc.listenerCount('error'), 0);
  }
});
test('occupied port is not reused and child shutdown is awaited', async t => {
  const url = await fixture(t, (_req, res) => res.end('{}'));
  assert.notEqual(await freePort(), Number(new URL(url).port));
  const proc = child();
  proc.kill = () => { setImmediate(() => { proc.exitCode = 0; proc.emit('exit', 0); }); return true; };
  await stopServer(proc);
  assert.equal(proc.exitCode, 0);
});
