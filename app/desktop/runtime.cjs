const http = require('node:http');
const net = require('node:net');

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      server.close(error => error ? reject(error) : resolve(port));
    });
  });
}

function waitForServer(child, origin, token, instance, { timeout = 60000, interval = 250 } = {}) {
  return new Promise((resolve, reject) => {
    let request, poll, deadline, settled = false;
    const finish = error => {
      if (settled) return;
      settled = true;
      clearTimeout(poll); clearTimeout(deadline);
      child.off('error', failed); child.off('exit', exited);
      request?.destroy();
      error ? reject(error) : resolve();
    };
    const failed = error => finish(error);
    const exited = code => finish(new Error(`Local service exited before ready (${code})`));
    const again = () => { if (!settled) poll = setTimeout(check, interval); };
    function check() {
      if (settled) return;
      request = http.get(`${origin}/api/health`, { headers: { 'x-socratopia-desktop': token } }, response => {
        let body = '';
        response.on('data', chunk => {
          body += chunk;
          if (body.length > 65536) request.destroy(new Error('Invalid health response'));
        });
        response.on('error', () => request.destroy());
        response.on('end', () => {
          try {
            const data = JSON.parse(body);
            if (response.statusCode === 200 && data.desktopReady === true && data.instanceId === instance) return finish();
          } catch {}
          again();
        });
      });
      request.setTimeout(1500, () => request.destroy(new Error('Health request timed out')));
      request.once('error', again);
    }
    child.once('error', failed); child.once('exit', exited);
    if (child.exitCode !== null || child.signalCode !== null) return exited(child.exitCode);
    deadline = setTimeout(() => finish(new Error('Local service did not become ready within the startup deadline')), timeout);
    check();
  });
}

function stopServer(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise((resolve, reject) => {
    let timer;
    const done = () => { clearTimeout(timer); child.off('exit', done); resolve(); };
    child.once('exit', done);
    timer = setTimeout(() => {
      child.kill('SIGKILL');
      child.off('exit', done);
      reject(new Error('Local service shutdown timed out'));
    }, 5000);
    child.kill();
  });
}
module.exports = { freePort, waitForServer, stopServer };
