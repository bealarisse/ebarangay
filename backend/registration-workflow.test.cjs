const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { createServer } = require('node:net');
const { mkdirSync, mkdtempSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const backendPath = join(__dirname, 'server.cjs');
const onePixelPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg==';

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
    try {
      const response = await fetch(`${url}/health`);
      if (response.ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('Backend did not become ready within 10 seconds.');
}

async function jsonRequest(url, path, { method = 'GET', body, token, statusToken } = {}) {
  const response = await fetch(`${url}${path}`, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(statusToken ? { 'X-Application-Status-Token': statusToken } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { response, data: await response.json().catch(() => ({})) };
}

function application(email, overrides = {}) {
  return {
    firstName: 'Ari', middleName: '', lastName: 'Sample', suffix: '', birthdate: '1995-05-10', gender: 'Prefer not to say',
    houseNumber: '12', street: 'Main Street', purok: 'Purok 1', contactNumber: '09171234567', email,
    idType: 'National ID', idNumber: `ID-${email}`, idImage: onePixelPng, residencyImage: null, ...overrides,
  };
}

test('registration stays pending without a user and creates one account only after admin approval', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'ebarangay-registration-'));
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

  const adminLogin = await jsonRequest(baseUrl, '/auth/login', { method: 'POST', body: { email: 'admin@gmail.com', password: 'admin123' } });
  assert.equal(adminLogin.response.status, 200);
  const adminToken = adminLogin.data.token;
  const email = `pending-${Date.now()}@example.test`;
  const pendingApplication = application(email, { residencyImage: onePixelPng });
  const invalidImage = await jsonRequest(baseUrl, '/auth/register', { method: 'POST', body: application(`invalid-image-${Date.now()}@example.test`, { idImage: 'data:image/png;base64,ZmFrZQ==' }) });
  assert.equal(invalidImage.response.status, 400);
  const invalidOptionalField = await jsonRequest(baseUrl, '/auth/register', { method: 'POST', body: application(`invalid-field-${Date.now()}@example.test`, { middleName: 42 }) });
  assert.equal(invalidOptionalField.response.status, 400);
  const uploadFailureEmail = `upload-failure-${Date.now()}@example.test`;
  const uploadFailureApplication = application(uploadFailureEmail);
  uploadFailureApplication.idImage = onePixelPng;
  // The upload path is deliberately a regular file, so the backend cannot create a file inside it.
  rmSync(uploadPath, { recursive: true, force: true });
  writeFileSync(uploadPath, 'not a directory');
  const uploadFailure = await jsonRequest(baseUrl, '/auth/register', { method: 'POST', body: uploadFailureApplication });
  assert.equal(uploadFailure.response.status, 500);
  rmSync(uploadPath, { force: true });
  mkdirSync(uploadPath, { recursive: true, mode: 0o700 });
  let db = new DatabaseSync(databasePath);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM registration_applications WHERE email=?').get(uploadFailureEmail).count, 0);
  db.close();
  const submitted = await jsonRequest(baseUrl, '/auth/register', { method: 'POST', body: pendingApplication });
  assert.equal(submitted.response.status, 201);
  assert.equal(submitted.data.status, 'Pending');
  assert.ok(submitted.data.applicationId);
  assert.ok(submitted.data.statusToken);

  db = new DatabaseSync(databasePath);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM users WHERE email=?').get(email).count, 0);
  const storedApplication = db.prepare('SELECT status,status_token_hash FROM registration_applications WHERE id=?').get(submitted.data.applicationId);
  assert.equal(storedApplication.status, 'Pending');
  assert.match(storedApplication.status_token_hash, /^[a-f0-9]{64}$/);
  assert.notEqual(storedApplication.status_token_hash, submitted.data.statusToken);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM pragma_table_info('registration_applications') WHERE name LIKE '%password%'").get().count, 0);
  db.close();

  const noAdmin = await jsonRequest(baseUrl, '/admin/residents');
  assert.equal(noAdmin.response.status, 403);
  const adminList = await jsonRequest(baseUrl, '/admin/residents?status=pending', { token: adminToken });
  assert.equal(adminList.response.status, 200);
  assert.equal(adminList.data.applications.some((item) => item.id === submitted.data.applicationId && item.email === email), true);
  assert.equal(adminList.data.pendingCount, 1);
  const searchedList = await jsonRequest(baseUrl, `/admin/residents?status=pending&q=${encodeURIComponent(email)}&sort=name_asc&page=1&limit=1`, { token: adminToken });
  assert.equal(searchedList.data.total, 1);
  assert.equal(searchedList.data.pageSize, 1);
  const adminDetails = await jsonRequest(baseUrl, `/admin/residents/${submitted.data.applicationId}`, { token: adminToken });
  assert.equal(adminDetails.response.status, 200);
  assert.equal(adminDetails.data.application.id_number, pendingApplication.idNumber);
  const privateDocumentDenied = await fetch(`${baseUrl}/admin/residents/${submitted.data.applicationId}/id`);
  assert.equal(privateDocumentDenied.status, 403);
  const privateDocument = await fetch(`${baseUrl}/admin/residents/${submitted.data.applicationId}/id`, { headers: { Authorization: `Bearer ${adminToken}` } });
  assert.equal(privateDocument.status, 200);
  assert.equal(privateDocument.headers.get('cache-control'), 'no-store');

  const statusBefore = await jsonRequest(baseUrl, `/auth/applications/${submitted.data.applicationId}/status`, { statusToken: submitted.data.statusToken });
  assert.equal(statusBefore.response.status, 200);
  assert.equal(statusBefore.data.status, 'Pending');
  assert.equal(statusBefore.data.applicationId, submitted.data.applicationId);
  assert.equal(statusBefore.data.adminRemarks, '');
  for (const privateField of ['email', 'firstName', 'idNumber', 'idImage', 'residencyImage', 'statusToken']) {
    assert.equal(statusBefore.data[privateField], undefined);
  }
  const badStatusToken = await jsonRequest(baseUrl, `/auth/applications/${submitted.data.applicationId}/status`, { statusToken: 'not-a-secret' });
  assert.equal(badStatusToken.response.status, 404);
  const duplicate = await jsonRequest(baseUrl, '/auth/register', { method: 'POST', body: pendingApplication });
  assert.equal(duplicate.response.status, 409);
  const pendingLogin = await jsonRequest(baseUrl, '/auth/login', { method: 'POST', body: { email, password: 'a-password-never-stored' } });
  assert.equal(pendingLogin.response.status, 401);

  db = new DatabaseSync(databasePath);
  db.exec(`CREATE TRIGGER fail_resident_insert BEFORE INSERT ON users WHEN NEW.email='${email}' BEGIN SELECT RAISE(ABORT,'simulated database failure'); END`);
  db.close();
  const failedApproval = await jsonRequest(baseUrl, `/admin/residents/${submitted.data.applicationId}/approve`, { method: 'POST', token: adminToken, body: {} });
  assert.equal(failedApproval.response.status, 500);
  db = new DatabaseSync(databasePath);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM users WHERE email=?').get(email).count, 0);
  assert.equal(db.prepare('SELECT status FROM registration_applications WHERE id=?').get(submitted.data.applicationId).status, 'Pending');
  db.exec('DROP TRIGGER fail_resident_insert');
  db.close();

  const approvalAttempts = await Promise.all([
    jsonRequest(baseUrl, `/admin/residents/${submitted.data.applicationId}/approve`, { method: 'POST', token: adminToken, body: {} }),
    jsonRequest(baseUrl, `/admin/residents/${submitted.data.applicationId}/approve`, { method: 'POST', token: adminToken, body: {} }),
  ]);
  assert.deepEqual(approvalAttempts.map((attempt) => attempt.response.status).sort(), [200,409]);
  const approved = approvalAttempts.find((attempt) => attempt.response.status === 200);
  assert.equal(approved.response.status, 200);
  assert.equal(approved.data.status, 'Approved');
  db = new DatabaseSync(databasePath);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM users WHERE email=? AND role=\'resident\'').get(email).count, 1);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM registration_applications WHERE id=? AND created_user_id=?').get(submitted.data.applicationId, approved.data.residentId).count, 1);
  assert.equal(db.prepare('SELECT verification_status FROM users WHERE id=?').get(approved.data.residentId).verification_status, 'Pending Activation');
  const reviewRecord = db.prepare('SELECT status,reviewed_by,reviewed_at FROM registration_applications WHERE id=?').get(submitted.data.applicationId);
  assert.equal(reviewRecord.status, 'Approved');
  assert.equal(reviewRecord.reviewed_by, adminLogin.data.user.id);
  assert.ok(reviewRecord.reviewed_at);
  db.close();
  const repeatedApproval = await jsonRequest(baseUrl, `/admin/residents/${submitted.data.applicationId}/approve`, { method: 'POST', token: adminToken, body: {} });
  assert.equal(repeatedApproval.response.status, 409);
  db = new DatabaseSync(databasePath);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM users WHERE email=?').get(email).count, 1);
  db.close();

  const approvedStatus = await jsonRequest(baseUrl, `/auth/applications/${submitted.data.applicationId}/status`, { statusToken: submitted.data.statusToken });
  assert.equal(approvedStatus.data.activationRequired, true);
  const recoveryBeforeActivation = await jsonRequest(baseUrl, '/auth/forgot-password', { method: 'POST', body: { email, birthdate: pendingApplication.birthdate, idNumber: pendingApplication.idNumber, newPassword: 'ApprovedResident123!' } });
  assert.equal(recoveryBeforeActivation.response.status, 400);
  const activationTokenResult = await jsonRequest(baseUrl, `/auth/applications/${submitted.data.applicationId}/activation-token`, { method: 'POST', statusToken: submitted.data.statusToken, body: {} });
  assert.equal(activationTokenResult.response.status, 201);
  assert.ok(activationTokenResult.data.expiresAt > Date.now());
  db = new DatabaseSync(databasePath);
  const activationHash = db.prepare('SELECT activation_token_hash FROM users WHERE id=?').get(approved.data.residentId).activation_token_hash;
  assert.match(activationHash, /^[a-f0-9]{64}$/);
  assert.notEqual(activationHash, activationTokenResult.data.activationToken);
  db.close();
  const activated = await jsonRequest(baseUrl, `/auth/applications/${submitted.data.applicationId}/activate`, { method: 'POST', body: { activationToken: activationTokenResult.data.activationToken, password: 'ApprovedResident123!' } });
  assert.equal(activated.response.status, 200);
  const replay = await jsonRequest(baseUrl, `/auth/applications/${submitted.data.applicationId}/activate`, { method: 'POST', body: { activationToken: activationTokenResult.data.activationToken, password: 'ReplayAttempt123!' } });
  assert.equal(replay.response.status, 400);
  db = new DatabaseSync(databasePath);
  assert.equal(db.prepare('SELECT verification_status,activation_token_hash FROM users WHERE id=?').get(approved.data.residentId).verification_status, 'Verified');
  assert.equal(db.prepare('SELECT activated_at FROM registration_applications WHERE id=?').get(submitted.data.applicationId).activated_at, activated.data.activatedAt);
  db.close();
  const residentLogin = await jsonRequest(baseUrl, '/auth/login', { method: 'POST', body: { email, password: 'ApprovedResident123!' } });
  assert.equal(residentLogin.response.status, 200);
  const statusAfter = await jsonRequest(baseUrl, `/auth/applications/${submitted.data.applicationId}/status`, { statusToken: submitted.data.statusToken });
  assert.equal(statusAfter.data.status, 'Approved');
  assert.equal(statusAfter.data.activationRequired, false);
  const activationAfterUse = await jsonRequest(baseUrl, `/auth/applications/${submitted.data.applicationId}/activation-token`, { method: 'POST', statusToken: submitted.data.statusToken, body: {} });
  assert.equal(activationAfterUse.response.status, 409);

  const rejectedEmail = `rejected-${Date.now()}@example.test`;
  const rejectedForm = application(rejectedEmail);
  const rejectedSubmission = await jsonRequest(baseUrl, '/auth/register', { method: 'POST', body: rejectedForm });
  assert.equal(rejectedSubmission.response.status, 201);
  const crossApplicationStatus = await jsonRequest(baseUrl, `/auth/applications/${rejectedSubmission.data.applicationId}/status`, { statusToken: submitted.data.statusToken });
  assert.equal(crossApplicationStatus.response.status, 404);
  const reason = 'Please submit a clearer valid ID image.';
  const rejection = await jsonRequest(baseUrl, `/admin/residents/${rejectedSubmission.data.applicationId}/reject`, { method: 'POST', token: adminToken, body: { reason } });
  assert.equal(rejection.response.status, 200);
  assert.equal(rejection.data.status, 'Rejected');
  const rejectedStatus = await jsonRequest(baseUrl, `/auth/applications/${rejectedSubmission.data.applicationId}/status`, { statusToken: rejectedSubmission.data.statusToken });
  assert.equal(rejectedStatus.data.status, 'Rejected');
  assert.equal(rejectedStatus.data.rejectionReason, reason);
  assert.equal(rejectedStatus.data.adminRemarks, reason);
  const rejectedLogin = await jsonRequest(baseUrl, '/auth/login', { method: 'POST', body: { email: rejectedEmail, password: 'anything' } });
  assert.equal(rejectedLogin.response.status, 401);
  const reviewed = await jsonRequest(baseUrl, '/admin/residents?status=reviewed', { token: adminToken });
  assert.equal(reviewed.data.applications.some((item) => item.id === rejectedSubmission.data.applicationId && item.rejection_reason === reason), true);
  const correctedSubmission = await jsonRequest(baseUrl, '/auth/register', { method: 'POST', body: application(rejectedEmail, { idNumber: `CORRECTED-${rejectedEmail}` }) });
  assert.equal(correctedSubmission.response.status, 201);
  db = new DatabaseSync(databasePath);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM registration_applications WHERE email=?').get(rejectedEmail).count, 2);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM users WHERE email=?').get(rejectedEmail).count, 0);
  db.close();
});
