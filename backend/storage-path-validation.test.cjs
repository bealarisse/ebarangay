const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const test = require('node:test');

const serverPath = resolve(__dirname, 'server.cjs');

function createFixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'ebarangay-storage-path-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const databaseMount = join(root, 'database-volume');
  const uploadsMount = join(root, 'uploads-volume');
  const databasePath = join(databaseMount, 'auth.sqlite');
  const uploadsPath = join(uploadsMount, 'private');
  mkdirSync(databaseMount, { recursive: true });
  mkdirSync(uploadsPath, { recursive: true });
  const database = new DatabaseSync(databasePath);
  database.close();

  const preloadPath = join(root, 'mount-info-preload.cjs');
  writeFileSync(preloadPath, `
    const fs = require('node:fs');
    const readFileSync = fs.readFileSync;
    const lstatSync = fs.lstatSync;
    const serviceUid = 12345;
    Object.defineProperty(process, 'getuid', { value: () => serviceUid });
    fs.readFileSync = function(path, ...args) {
      if (String(path) === '/proc/self/mountinfo') {
        const encode = (value) => value.replace(/\\\\/g, '\\\\134').replace(/ /g, '\\\\040');
        return JSON.parse(process.env.TEST_MOUNT_POINTS).map((point, index) =>
          String(index + 50) + ' 1 8:1 / ' + encode(point) + ' rw - ext4 /dev/test-volume' + index + ' rw'
        ).join('\\n');
      }
      return readFileSync.call(this, path, ...args);
    };
    fs.lstatSync = function(path, ...args) {
      const stat = lstatSync.call(this, path, ...args);
      return new Proxy(stat, { get(target, key) {
        if (key === 'uid') return serviceUid;
        if (key === 'mode') return (target.mode & 0o170000) | (target.isDirectory() ? 0o700 : 0o600);
        return Reflect.get(target, key, target);
      }});
    };
  `);

  const env = {
    ...process.env,
    NODE_ENV: 'production',
    PORT: '0',
    HOST: '127.0.0.1',
    AUTH_DB_PATH: databasePath,
    AUTH_UPLOAD_DIR: uploadsPath,
    AUTH_DB_MOUNT_POINT: databaseMount,
    AUTH_UPLOAD_MOUNT_POINT: uploadsMount,
    AUTH_ALLOWED_ORIGINS: 'https://example.invalid',
    AUTH_TRUSTED_PROXY_IPS: '127.0.0.1',
    AUTH_STORAGE_DURABLE: 'true',
    AUTH_STORAGE_PRIVATE: 'true',
    AUTH_BOOTSTRAP_ADMIN_EMAIL: 'admin@example.invalid',
    AUTH_BOOTSTRAP_ADMIN_PASSWORD: 'temporary-test-secret-value',
    TEST_MOUNT_POINTS: JSON.stringify([databaseMount, uploadsMount]),
  };
  return { root, databaseMount, uploadsMount, databasePath, uploadsPath, preloadPath, env };
}

function startBackend(fixture, overrides = {}) {
  const env = { ...fixture.env, ...overrides };
  return spawnSync(process.execPath, ['--require', fixture.preloadPath, serverPath], {
    cwd: resolve(__dirname, '..'),
    env,
    encoding: 'utf8',
    timeout: 3000,
  });
}

test('accepts canonical database and upload paths inside their expected mounts', (t) => {
  const fixture = createFixture(t);
  const result = startBackend(fixture);
  assert.equal(result.error?.code, 'ETIMEDOUT', result.stderr || result.stdout);
  assert.match(result.stdout, /auth API listening on port/);
});

test('rejects path traversal outside the expected upload mount', (t) => {
  const fixture = createFixture(t);
  const outsidePath = join(fixture.root, 'outside', 'private');
  mkdirSync(outsidePath, { recursive: true });
  const result = startBackend(fixture, { AUTH_UPLOAD_DIR: outsidePath });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /outside expected mount|resolves to mount/);
});

test('rejects a symlinked upload path that resolves outside its expected mount', (t) => {
  const fixture = createFixture(t);
  const outsidePath = join(fixture.root, 'outside', 'private');
  const linkPath = join(fixture.uploadsMount, 'private-link');
  mkdirSync(outsidePath, { recursive: true });
  try {
    symlinkSync(outsidePath, linkPath, process.platform === 'win32' ? 'junction' : 'dir');
  } catch (error) {
    t.skip(`Directory symlinks are unavailable in this environment (${error.code || 'unknown error'}).`);
    return;
  }
  const result = startBackend(fixture, { AUTH_UPLOAD_DIR: linkPath });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /outside expected mount|resolves to mount/);
});

test('rejects a database file symlink that redirects outside its expected mount', (t) => {
  const fixture = createFixture(t);
  const outsideDatabase = join(fixture.root, 'outside.sqlite');
  const database = new DatabaseSync(outsideDatabase);
  database.close();
  rmSync(fixture.databasePath);
  try {
    symlinkSync(outsideDatabase, fixture.databasePath, 'file');
  } catch (error) {
    t.skip(`File symlinks are unavailable in this environment (${error.code || 'unknown error'}).`);
    return;
  }
  const result = startBackend(fixture);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /database file: symbolic links are not allowed/);
});

test('rejects a database parent path that traverses outside its expected mount', (t) => {
  const fixture = createFixture(t);
  const outsidePath = join(fixture.root, 'outside');
  mkdirSync(outsidePath, { recursive: true });
  const databasePath = join(fixture.databaseMount, '..', 'outside', 'auth.sqlite');
  const database = new DatabaseSync(databasePath);
  database.close();
  const result = startBackend(fixture, { AUTH_DB_PATH: databasePath });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /outside expected mount|resolves to mount/);
});

test('rejects a symbolic link already present in the private upload directory', (t) => {
  const fixture = createFixture(t);
  const outsideFile = join(fixture.root, 'outside.jpg');
  const linkPath = join(fixture.uploadsPath, 'linked.jpg');
  writeFileSync(outsideFile, 'private test marker');
  try {
    symlinkSync(outsideFile, linkPath, 'file');
  } catch (error) {
    t.skip(`File symlinks are unavailable in this environment (${error.code || 'unknown error'}).`);
    return;
  }
  const result = startBackend(fixture);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /private upload entry linked\.jpg: symbolic links are not allowed/);
});
