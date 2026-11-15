const { createServer } = require('node:http');
const { DatabaseSync } = require('node:sqlite');
const {
  createHash,
  randomBytes,
  scrypt,
  timingSafeEqual,
} = require('node:crypto');
const { promisify } = require('node:util');
const { mkdirSync } = require('node:fs');
const { dirname, resolve } = require('node:path');

const scryptAsync = promisify(scrypt);
const PORT = Number(process.env.PORT || 3000);
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const DB_PATH = resolve(process.env.AUTH_DB_PATH || `${__dirname}/data/auth.sqlite`);
const ALLOWED_ORIGIN = process.env.AUTH_ALLOWED_ORIGIN || '*';
const DEMO_ACCOUNTS = [
  { email: process.env.DEMO_RESIDENT_EMAIL || 'resident@gmail.com', password: process.env.DEMO_RESIDENT_PASSWORD || 'resident123', role: 'resident' },
  { email: process.env.DEMO_ADMIN_EMAIL || 'admin@gmail.com', password: process.env.DEMO_ADMIN_PASSWORD || 'admin123', role: 'admin' },
];
const failedLogins = new Map();

mkdirSync(dirname(DB_PATH), { recursive: true });
const db = new DatabaseSync(DB_PATH);
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_salt BLOB NOT NULL,
    password_hash BLOB NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('resident', 'admin')),
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL,
    revoked_at INTEGER
  );
  CREATE INDEX IF NOT EXISTS sessions_user_id ON sessions(user_id);
`);

async function seedDemoAccounts() {
  const insertUser = db.prepare('INSERT OR IGNORE INTO users (email, password_salt, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)');
  for (const account of DEMO_ACCOUNTS) {
    const salt = randomBytes(16);
    const hash = await scryptAsync(account.password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
    insertUser.run(account.email.trim().toLowerCase(), salt, hash, account.role, Date.now());
  }
}

function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

function setHeaders(req, res) {
  const origin = req.headers.origin;
  res.setHeader('Vary', 'Origin');
  if (ALLOWED_ORIGIN === '*' || (origin && origin === ALLOWED_ORIGIN)) {
    res.setHeader('Access-Control-Allow-Origin', ALLOWED_ORIGIN === '*' ? '*' : origin);
  }
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
}

function sendJson(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(value));
}

function readJson(req) {
  return new Promise((resolveBody, rejectBody) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (Buffer.byteLength(body) > 16 * 1024) {
        rejectBody(new Error('Request body too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        resolveBody(JSON.parse(body || '{}'));
      } catch {
        rejectBody(new Error('Invalid JSON'));
      }
    });
    req.on('error', rejectBody);
  });
}

function getSession(req) {
  const match = /^Bearer\s+([A-Za-z0-9_-]+)$/i.exec(req.headers.authorization || '');
  if (!match) return null;
  const row = db.prepare(`
    SELECT sessions.token_hash, sessions.expires_at, sessions.revoked_at, users.id, users.email, users.role
    FROM sessions JOIN users ON users.id = sessions.user_id
    WHERE sessions.token_hash = ?
  `).get(hashToken(match[1]));
  if (!row || row.revoked_at || row.expires_at <= Date.now()) return null;
  return { id: row.id, email: row.email, role: row.role, tokenHash: row.token_hash, expiresAt: row.expires_at };
}

function loginLimit(ip) {
  const now = Date.now();
  const bucket = failedLogins.get(ip);
  if (!bucket || bucket.resetAt <= now) {
    failedLogins.set(ip, { count: 0, resetAt: now + 15 * 60 * 1000 });
    return false;
  }
  return bucket.count >= 10;
}

function recordFailure(ip) {
  const bucket = failedLogins.get(ip);
  if (bucket) bucket.count += 1;
}

function clearFailures(ip) {
  failedLogins.delete(ip);
}

async function handle(req, res) {
  setHeaders(req, res);
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }
  const url = new URL(req.url, 'http://localhost');
  if (req.method === 'GET' && url.pathname === '/health') {
    db.prepare('SELECT COUNT(*) AS account_count FROM users').get();
    sendJson(res, 200, { status: 'ok' });
    return;
  }
  if (req.method === 'POST' && url.pathname === '/auth/login') {
    const ip = req.socket.remoteAddress || 'unknown';
    if (loginLimit(ip)) {
      sendJson(res, 429, { error: 'Too many sign-in attempts. Try again in 15 minutes.' });
      return;
    }
    let body;
    try {
      body = await readJson(req);
    } catch (error) {
      sendJson(res, error.message === 'Request body too large' ? 413 : 400, { error: 'Invalid sign-in request.' });
      return;
    }
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (!email || !password || password.length > 256) {
      console.warn('[auth] Sign-in rejected: missing or invalid credential fields.');
      recordFailure(ip);
      sendJson(res, 401, { error: 'Email or password is incorrect.' });
      return;
    }
    const user = db.prepare('SELECT id, email, password_salt, password_hash, role FROM users WHERE email = ?').get(email);
    const salt = user ? user.password_salt : Buffer.alloc(16);
    const expectedHash = user ? user.password_hash : Buffer.alloc(64);
    const suppliedHash = await scryptAsync(password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
    const validPassword = timingSafeEqual(expectedHash, suppliedHash);
    if (!user || !validPassword) {
      console.warn(`[auth] Sign-in rejected: ${user ? 'password mismatch' : 'account not found'}.`);
      recordFailure(ip);
      sendJson(res, 401, { error: 'Email or password is incorrect.' });
      return;
    }
    clearFailures(ip);
    const token = randomBytes(32).toString('base64url');
    const expiresAt = Date.now() + SESSION_TTL_MS;
    db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(hashToken(token), user.id, expiresAt);
    sendJson(res, 200, { token, expiresAt, user: { id: user.id, email: user.email, role: user.role } });
    return;
  }
  if (req.method === 'GET' && url.pathname === '/auth/session') {
    const session = getSession(req);
    if (!session) {
      sendJson(res, 401, { error: 'Your session has expired. Sign in again.' });
      return;
    }
    sendJson(res, 200, { user: { id: session.id, email: session.email, role: session.role }, expiresAt: session.expiresAt });
    return;
  }
  if (req.method === 'POST' && url.pathname === '/auth/logout') {
    const session = getSession(req);
    if (session) db.prepare('UPDATE sessions SET revoked_at = ? WHERE token_hash = ?').run(Date.now(), session.tokenHash);
    res.writeHead(204);
    res.end();
    return;
  }
  sendJson(res, 404, { error: 'Not found.' });
}

async function start() {
  await seedDemoAccounts();
  const server = createServer((req, res) => {
    handle(req, res).catch((error) => {
      const pathname = new URL(req.url, 'http://localhost').pathname;
      console.error(`[auth] ${req.method} ${pathname} failed:`, error);
      if (!res.headersSent) sendJson(res, 500, { error: 'Unable to complete the request.' });
      else res.destroy();
    });
  });
  server.listen(PORT, process.env.HOST || '0.0.0.0', () => {
    console.log(`e-Barangay auth API listening on port ${PORT}`);
    console.log(`SQLite database: ${DB_PATH}`);
    console.log('Resident and administrator demo accounts are available.');
  });
}

start().catch((error) => {
  console.error('Unable to initialize auth database:', error.message);
  process.exitCode = 1;
});
