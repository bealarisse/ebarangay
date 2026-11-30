const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { createServer } = require('node:net');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const backendPath = join(__dirname, 'server.cjs');
const proofData = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg==';

async function unusedPort() {
  const server = createServer();
  await new Promise((resolve, reject) => server.listen(0, '127.0.0.1', resolve).once('error', reject));
  const { port } = server.address();
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function waitForBackend(url, child) {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`Backend exited before ready (code ${child.exitCode}).`);
    try { if ((await fetch(`${url}/health`)).ok) return; } catch {}
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('Backend did not become ready within 10 seconds.');
}

async function jsonRequest(url, path, { method = 'GET', body, token } = {}) {
  const response = await fetch(`${url}${path}`, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { response, data: await response.json().catch(() => ({})) };
}

test('successful resident payment proofs create unread admin notifications and failed submissions do not', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'ebarangay-payment-notifications-'));
  const port = await unusedPort();
  const databasePath = join(directory, 'auth.sqlite');
  const baseUrl = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [backendPath], {
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', AUTH_DB_PATH: databasePath, AUTH_UPLOAD_DIR: join(directory, 'private-ids'), AUTH_DEMO_ACCOUNTS: 'true' },
    stdio: 'ignore',
  });
  t.after(async () => {
    if (child.exitCode === null) {
      child.kill('SIGTERM');
      await Promise.race([new Promise((resolve) => child.once('exit', resolve)), new Promise((resolve) => setTimeout(resolve, 3000))]);
    }
    try { rmSync(directory, { recursive: true, force: true }); } catch {}
  });
  await waitForBackend(baseUrl, child);

  const residentLogin = await jsonRequest(baseUrl, '/auth/login', { method: 'POST', body: { email: 'resident@gmail.com', password: 'resident123' } });
  const adminLogin = await jsonRequest(baseUrl, '/auth/login', { method: 'POST', body: { email: 'admin@gmail.com', password: 'admin123' } });
  assert.equal(residentLogin.response.status, 200);
  assert.equal(adminLogin.response.status, 200);
  const residentToken = residentLogin.data.token;
  const adminToken = adminLogin.data.token;
  const db = new DatabaseSync(databasePath);
  const requestIds = ['Barangay Clearance', 'Certificate of Residency', 'Indigency Certificate'].map((document, index) => Number(db.prepare(`INSERT INTO document_requests
    (resident_id,resident_name,mobile,address,document_name,purpose,fulfillment,fee_cents,physical_fee_cents,status,processing_status,requested_at)
    VALUES (?,?,?,?,?,?,?,?,?,'Approved','Not Started',?)`)
    .run(residentLogin.data.user.id, 'Demo Resident', '09170000000', 'Purok 1', document, 'Testing', 'Physical Only', 50000, 50000, new Date(Date.now() + index).toISOString()).lastInsertRowid));
  db.close();

  const count = async () => (await jsonRequest(baseUrl, '/document-request-notifications', { token: adminToken })).data.count;
  const before = await count();
  for (let index = 0; index < 2; index += 1) {
    const submitted = await jsonRequest(baseUrl, `/document-requests/${requestIds[index]}/payments`, {
      method: 'POST', token: residentToken,
      body: { method: 'GCash', referenceNumber: `PAYMENT-NOTICE-${index}`, proofName: 'proof.png', proofData },
    });
    assert.equal(submitted.response.status, 201);
    assert.equal((await count()), before + index + 1);
  }

  const invalid = await jsonRequest(baseUrl, `/document-requests/${requestIds[2]}/payments`, {
    method: 'POST', token: residentToken,
    body: { method: 'GCash', referenceNumber: 'INVALID-PROOF', proofName: 'invalid.png', proofData: 'data:image/png;base64,AA==' },
  });
  assert.equal(invalid.response.status, 400);
  assert.equal(await count(), before + 2);

  const notificationList = await jsonRequest(baseUrl, '/admin/document-request-notifications', { token: adminToken });
  const paymentNotifications = notificationList.data.notifications.filter((item) => item.type === 'payment_submission');
  assert.equal(paymentNotifications.length, 2);
  assert.deepEqual(paymentNotifications.map((item) => item.reference).sort(), requestIds.slice(0, 2).map((id) => `DR-${new Date().getUTCFullYear()}-${String(id).padStart(6, '0')}`).sort());
  assert.ok(paymentNotifications.every((item) => item.resident === 'Demo Resident' && item.seenAt === null));

  const read = await jsonRequest(baseUrl, '/admin/document-request-notifications/read', { method: 'POST', token: adminToken, body: {} });
  assert.equal(read.response.status, 200);
  assert.equal(await count(), 0);
});
