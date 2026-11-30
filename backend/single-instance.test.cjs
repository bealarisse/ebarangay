const assert = require('node:assert/strict');
const { fork, spawnSync } = require('node:child_process');
const { mkdtempSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const test = require('node:test');

const serverPath = resolve(__dirname, 'server.cjs');

function createEnvironment(t) {
  const root = mkdtempSync(join(tmpdir(), 'ebarangay-single-instance-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const shutdownPreload = join(root, 'test-shutdown-preload.cjs');
  writeFileSync(shutdownPreload, "process.on('message', (message) => { if (message === 'test-shutdown') { process.emit('SIGTERM'); process.disconnect(); } });");
  return {
    ...process.env,
    NODE_ENV: 'development',
    PORT: '0',
    HOST: '127.0.0.1',
    AUTH_DB_PATH: join(root, 'auth.sqlite'),
    AUTH_UPLOAD_DIR: join(root, 'private-uploads'),
    AUTH_DEMO_ACCOUNTS: 'false',
    TEST_SHUTDOWN_PRELOAD: shutdownPreload,
  };
}

function spawnBackend(env) {
  return fork(serverPath, [], {
    cwd: resolve(__dirname, '..'),
    env,
    execArgv: ['--require', env.TEST_SHUTDOWN_PRELOAD],
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  });
}

function waitUntilListening(child) {
  return new Promise((resolveListening, reject) => {
    let output = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`Backend did not start listening in time. Output: ${output}`));
    }, 10000);
    const collect = (chunk) => {
      output += chunk.toString();
      if (output.includes('auth API listening on port')) {
        clearTimeout(timer);
        resolveListening(output);
      }
    };
    child.stdout.on('data', collect);
    child.stderr.on('data', collect);
    child.once('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.once('close', (code) => {
      if (!output.includes('auth API listening on port')) {
        clearTimeout(timer);
        reject(new Error(`Backend exited before listening (code ${code}). Output: ${output}`));
      }
    });
  });
}

function stopBackend(child, signal = 'SIGTERM') {
  return new Promise((resolveStop, reject) => {
    child.once('error', reject);
    child.once('close', (code, stoppedBy) => resolveStop({ code, signal: stoppedBy }));
    if (!child.kill(signal)) reject(new Error(`Unable to send ${signal} to backend process.`));
  });
}

function requestGracefulShutdown(child) {
  return new Promise((resolveShutdown, reject) => {
    child.once('error', reject);
    child.once('close', (code, signal) => resolveShutdown({ code, signal }));
    child.send('test-shutdown');
  });
}

test('normal startup, duplicate rejection, shutdown, restart, and crash recovery', async (t) => {
  const env = createEnvironment(t);
  const first = spawnBackend(env);
  await waitUntilListening(first);

  const duplicate = spawnSync(process.execPath, [serverPath], {
    cwd: resolve(__dirname, '..'),
    env,
    encoding: 'utf8',
    timeout: 10000,
  });
  assert.equal(duplicate.status, 1, duplicate.stdout || duplicate.stderr);
  assert.match(duplicate.stderr, /Another backend instance is already using this SQLite database/);

  const firstShutdown = await requestGracefulShutdown(first);
  assert.equal(firstShutdown.code, 0);

  const restarted = spawnBackend(env);
  await waitUntilListening(restarted);
  const crashExit = await stopBackend(restarted, 'SIGKILL');
  assert.notEqual(crashExit.code, 0);

  const afterCrash = spawnBackend(env);
  await waitUntilListening(afterCrash);
  const finalShutdown = await requestGracefulShutdown(afterCrash);
  assert.equal(finalShutdown.code, 0);
});
