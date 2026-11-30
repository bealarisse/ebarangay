const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { createServer } = require('node:net');
const { createHash, randomBytes } = require('node:crypto');
const { existsSync, mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const backendPath = join(__dirname, 'server.cjs');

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
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { response, data: await response.json().catch(() => ({})) };
}

test('verified payment issues one persistent receipt with resident ownership and admin access', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'ebarangay-receipt-'));
  const port = await unusedPort();
  const databasePath = join(directory, 'auth.sqlite');
  const uploadPath = join(directory, 'private-ids');
  const baseUrl = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [backendPath], {
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', AUTH_DB_PATH: databasePath, AUTH_UPLOAD_DIR: uploadPath, AUTH_DEMO_ACCOUNTS: 'true' },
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
  const residentId = residentLogin.data.user.id;
  const residentToken = residentLogin.data.token;
  const adminToken = adminLogin.data.token;

  const db = new DatabaseSync(databasePath);
  const otherResident = db.prepare('SELECT * FROM users WHERE id<>? AND role=? LIMIT 1').get(residentId, 'admin');
  assert.ok(otherResident);
  const otherResidentId = Number(db.prepare(`INSERT INTO users (email,password_salt,password_hash,role,created_at,verification_status)
    VALUES (?,?,?,'resident',?,'Verified')`).run(`other-${Date.now()}@example.test`, otherResident.password_salt, otherResident.password_hash, Date.now()).lastInsertRowid);
  const otherToken = randomBytes(32).toString('base64url');
  db.prepare('INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (?,?,?)')
    .run(createHash('sha256').update(otherToken).digest('hex'), otherResidentId, Date.now() + 60_000);
  const requestedAt = new Date().toISOString();
  const requestId = Number(db.prepare(`INSERT INTO document_requests
    (resident_id,resident_name,mobile,address,document_name,purpose,fulfillment,fee_cents,physical_fee_cents,status,processing_status,requested_at)
    VALUES (?,?,?,?,?,?,?,?,?,'Approved','Not Started',?)`)
    .run(residentId, 'Demo Resident', '09170000000', 'Purok 1', 'Barangay Clearance', 'Employment', 'Pickup', 50000, 50000, requestedAt).lastInsertRowid);
  const submittedAt = new Date().toISOString();
  const paymentId = Number(db.prepare(`INSERT INTO document_request_payments
    (request_id,resident_id,method,reference_number,amount_cents,status,submitted_at)
    VALUES (?,?,? ,?,?,'Pending Verification',?)`)
    .run(requestId, residentId, 'Maya', 'TXN-RECEIPT-TEST', 50000, submittedAt).lastInsertRowid);
  db.close();

  const verified = await jsonRequest(baseUrl, `/admin/document-requests/${requestId}/payments/${paymentId}/review`, {
    method: 'POST', token: adminToken, body: { status: 'Verified' },
  });
  assert.equal(verified.response.status, 200);
  assert.equal(verified.data.payment.status, 'Verified');

  const residentReceipt = await jsonRequest(baseUrl, `/document-requests/${requestId}/receipt`, { token: residentToken });
  assert.equal(residentReceipt.response.status, 200);
  assert.deepEqual({
    receiptNumber: residentReceipt.data.receipt.receiptNumber,
    residentName: residentReceipt.data.receipt.residentName,
    requestReference: residentReceipt.data.receipt.requestReference,
    verificationStatus: residentReceipt.data.receipt.verificationStatus,
    document: residentReceipt.data.receipt.document,
    amountPaid: residentReceipt.data.receipt.amountPaid,
    paymentMethod: residentReceipt.data.receipt.paymentMethod,
    transactionReference: residentReceipt.data.receipt.transactionReference,
    paymentStatus: residentReceipt.data.receipt.paymentStatus,
    issuedAt: residentReceipt.data.receipt.issuedAt,
  }, {
    receiptNumber: verified.data.payment.receiptNumber,
    residentName: 'Demo Resident',
    requestReference: `DR-${new Date(requestedAt).getUTCFullYear()}-${String(requestId).padStart(6, '0')}`,
    document: 'Barangay Clearance',
    amountPaid: 500,
    paymentMethod: 'Maya',
    transactionReference: 'TXN-RECEIPT-TEST',
    paymentStatus: 'Paid',
    verificationStatus: 'Verified',
    issuedAt: verified.data.payment.paidAt,
  });

  const adminReceipt = await jsonRequest(baseUrl, `/admin/document-requests/${requestId}/receipt`, { token: adminToken });
  assert.equal(adminReceipt.response.status, 200);
  assert.equal(adminReceipt.data.receipt.receiptNumber, residentReceipt.data.receipt.receiptNumber);
  const receiptPdf = await fetch(`${baseUrl}/document-requests/${requestId}/receipt.pdf`, { headers: { Authorization: `Bearer ${residentToken}` } });
  assert.equal(receiptPdf.status, 200);
  assert.match(receiptPdf.headers.get('Content-Type') || '', /application\/pdf/i);
  assert.ok((await receiptPdf.arrayBuffer()).byteLength > 100);
  const deniedReceipt = await jsonRequest(baseUrl, `/document-requests/${requestId}/receipt`, { token: otherToken });
  assert.equal(deniedReceipt.response.status, 404);

  const dbAfter = new DatabaseSync(databasePath);
  const stored = dbAfter.prepare('SELECT receipt_number,receipt_pdf_filename,receipt_issued_at,status FROM document_request_payments WHERE id=?').get(paymentId);
  const paymentCount = dbAfter.prepare('SELECT COUNT(*) AS count FROM document_request_payments WHERE request_id=?').get(requestId).count;
  const receiptCount = dbAfter.prepare('SELECT COUNT(*) AS count FROM payment_receipts WHERE request_id=?').get(requestId).count;
  dbAfter.close();
  assert.equal(paymentCount, 1);
  assert.equal(receiptCount, 0);
  assert.equal(stored.status, 'Verified');
  assert.ok(stored.receipt_issued_at);
  assert.ok(existsSync(join(uploadPath, stored.receipt_pdf_filename)));

  const reopened = await jsonRequest(baseUrl, `/document-requests/${requestId}/receipt`, { token: residentToken });
  assert.equal(reopened.response.status, 200);
  assert.equal(reopened.data.receipt.receiptNumber, stored.receipt_number);

  const dbFallback = new DatabaseSync(databasePath);
  const fallbackRequestedAt = new Date().toISOString();
  const fallbackRequestId = Number(dbFallback.prepare(`INSERT INTO document_requests
    (resident_id,resident_name,mobile,address,document_name,purpose,fulfillment,fee_cents,physical_fee_cents,status,processing_status,requested_at)
    VALUES (?,?,?,?,?,?,?,?,?,'Approved','Not Started',?)`)
    .run(residentId,'Demo Resident','09170000000','Purok 1','Barangay Clearance','Employment','Pickup',50000,50000,fallbackRequestedAt).lastInsertRowid);
  dbFallback.prepare(`INSERT INTO document_request_payments
    (request_id,resident_id,method,reference_number,amount_cents,status,submitted_at,reviewed_at,reviewed_by,paid_at)
    VALUES (?,?,'Cash Payment','',50000,'Verified',?,?,?,?)`)
    .run(fallbackRequestId,residentId,submittedAt,verified.data.payment.paidAt,adminLogin.data.user.id,verified.data.payment.paidAt);
  const legacyReceiptNumber = `EB-${new Date().getUTCFullYear()}-${String(fallbackRequestId).padStart(8,'0')}`;
  dbFallback.prepare(`INSERT INTO payment_receipts
    (request_id,receipt_number,resident_id,resident_name,document_name,amount_cents,paid_at,payment_method,payment_status,confirmed_by,receipt_issued_at)
    VALUES (?,?,?,?,?,?,?,'Cash','Paid',?,?)`)
    .run(fallbackRequestId,legacyReceiptNumber,residentId,'Demo Resident','Barangay Clearance',50000,verified.data.payment.paidAt,adminLogin.data.user.id,verified.data.payment.paidAt);
  dbFallback.close();
  const fallback = await jsonRequest(baseUrl, `/document-requests/${fallbackRequestId}/receipt`, { token: residentToken });
  assert.equal(fallback.response.status,200);
  assert.equal(fallback.data.receipt.receiptNumber,legacyReceiptNumber);
  assert.equal(fallback.data.receipt.verificationStatus,'Verified');
  assert.equal(fallback.data.receipt.requestReference,`DR-${new Date(fallbackRequestedAt).getUTCFullYear()}-${String(fallbackRequestId).padStart(6,'0')}`);
});

