const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { randomBytes, scryptSync } = require('node:crypto');
const { mkdtempSync, rmSync, readdirSync, existsSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { test } = require('node:test');

const backendPath = resolve(__dirname, 'server.cjs');
// Valid 1x1 RGBA PNG. Keep this fixture structurally valid because backend
// upload tests deliberately exercise the same strict PNG decoder as production.
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==';
const malformedPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg==';

async function waitForBackend(baseUrl, child) {
  const until = Date.now() + 10000;
  while (Date.now() < until) {
    if (child.exitCode !== null) throw new Error(`Backend exited during startup (${child.exitCode}): ${child.backendOutput || ''}`);
    try { if ((await fetch(`${baseUrl}/health`)).ok) return; } catch {}
    await new Promise((resolveWait) => setTimeout(resolveWait, 75));
  }
  throw new Error('Backend did not become ready.');
}

async function api(baseUrl, path, { method = 'GET', token, body } = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  return { response, data: await response.json().catch(() => ({})) };
}

async function apiMultipart(baseUrl, path, token, requestBody, attachments, partMimeOverrides = {}) {
  const form = new FormData();
  const { attachments: _ignoredAttachments, ...requestFields } = requestBody;
  form.append('request', JSON.stringify(requestFields));
  form.append('attachmentMetadata', JSON.stringify(attachments.map(({ requirementId, name, mimeType }) => ({ requirementId, name, mimeType }))));
  for (const attachment of attachments) {
    const dataUri = /^data:[^,]+;base64,(.+)$/.exec(attachment.data)?.[1];
    assert.ok(dataUri, 'test fixture should have Base64 file data');
    form.append(`attachment_${attachment.requirementId}`, new Blob([Buffer.from(dataUri, 'base64')], { type: partMimeOverrides[attachment.requirementId] || attachment.mimeType }), attachment.name);
  }
  const response = await fetch(`${baseUrl}${path}`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
  return { response, data: await response.json().catch(() => ({})) };
}

function createVerifiedResident(db, email) {
  const password = 'ResidentTest123!';
  const salt = randomBytes(16);
  const passwordHash = scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  const inserted = db.prepare("INSERT INTO users (email,password_salt,password_hash,role,created_at,verification_status) VALUES (?,?,?,'resident',?,'Verified')")
    .run(email, salt, passwordHash, Date.now());
  const id = Number(inserted.lastInsertRowid);
  db.prepare(`INSERT INTO resident_profiles (user_id,first_name,middle_name,last_name,suffix,birthdate,gender,house_number,street,purok,contact_number,id_type,id_number,id_file,residency_file,verification_status,rejection_reason,updated_at)
    VALUES (?, 'Test', '', 'Resident', '', '1990-01-01', 'Prefer not to say', '1', 'Main Road', 'Purok 1', '09171234567', 'National ID', ?, 'unused.png', NULL, 'Verified', '', ?)`)
    .run(id, `TEST-${id}`, Date.now());
  return password;
}

test('GCash multipart proof upload persists and is available to Admin', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'ebarangay-payment-proof-'));
  const databasePath = join(root, 'auth.sqlite');
  const uploadPath = join(root, 'private-uploads');
  const port = 31000 + Math.floor(Math.random() * 20000);
  const baseUrl = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [backendPath], {
    cwd: resolve(__dirname, '..'),
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', AUTH_DB_PATH: databasePath, AUTH_UPLOAD_DIR: uploadPath, AUTH_DEMO_ACCOUNTS: 'true' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.backendOutput = '';
  child.stdout.on('data', (chunk) => { child.backendOutput += chunk.toString(); });
  child.stderr.on('data', (chunk) => { child.backendOutput += chunk.toString(); });
  t.after(async () => {
    if (child.exitCode === null) {
      child.kill('SIGTERM');
      await Promise.race([new Promise((resolveExit) => child.once('exit', resolveExit)), new Promise((resolveTimeout) => setTimeout(resolveTimeout, 3000))]);
    }
    try { rmSync(root, { recursive: true, force: true }); } catch {}
  });
  await waitForBackend(baseUrl, child);

  const ownerEmail = `payment-owner-${Date.now()}@example.test`;
  const seedDb = new DatabaseSync(databasePath);
  const ownerPassword = createVerifiedResident(seedDb, ownerEmail);
  seedDb.close();
  const adminLogin = await api(baseUrl, '/auth/login', { method:'POST', body:{email:'admin@gmail.com',password:'admin123'} });
  const owner = await api(baseUrl, '/auth/login', { method:'POST', body:{email:ownerEmail,password:ownerPassword} });
  assert.equal(adminLogin.response.status, 200);
  assert.equal(owner.response.status, 200);

  const catalog = await api(baseUrl, '/document-catalog', { token:owner.data.token });
  const clearance = catalog.data.documents.find((item) => item.name === 'Barangay Clearance');
  const requestBody = { document:'Barangay Clearance',residentName:'Test Resident',mobile:'09171234567',address:'1, Main Road, Purok 1',purpose:'Employment' };
  const attachments = clearance.requirements.map((item,index) => ({ requirementId:item.id,name:`payment-test-${index}.png`,mimeType:'image/png',data:png }));
  const created = await apiMultipart(baseUrl, '/document-requests', owner.data.token, requestBody, attachments);
  assert.equal(created.response.status, 201, JSON.stringify(created.data));
  assert.equal((await api(baseUrl,`/admin/document-requests/${created.data.id}/status`,{method:'POST',token:adminLogin.data.token,body:{status:'Under Review'}})).response.status,200);
  assert.equal((await api(baseUrl,`/admin/document-requests/${created.data.id}/status`,{method:'POST',token:adminLogin.data.token,body:{status:'Approved'}})).response.status,200);

  const methods = await api(baseUrl, '/document-payment-methods', { token:owner.data.token });
  const enabledMethods = methods.data.methods.map((item) => ({ ...item, enabled:true, instructions:item.instructions || 'Test transfer instructions' }));
  assert.equal((await api(baseUrl,'/admin/document-payment-methods',{method:'PATCH',token:adminLogin.data.token,body:{methods:enabledMethods}})).response.status,200);
  const requestId = created.data.id;
  const validPayment = await apiMultipart(baseUrl,`/document-requests/${requestId}/payments`,owner.data.token,{method:'GCash',referenceNumber:'GC-ANDROID-TEST'},[{requirementId:0,name:'gallery-proof.png',mimeType:'image/png',data:png}]);
  assert.equal(validPayment.response.status,201,JSON.stringify(validPayment.data));
  assert.equal(validPayment.data.payment.status,'Pending Verification');

  const adminProof = await fetch(`${baseUrl}/admin/document-requests/${requestId}/payments/${validPayment.data.payment.id}/proof`,{headers:{Authorization:`Bearer ${adminLogin.data.token}`}});
  assert.equal(adminProof.status,200);
  const receivedBytes = Buffer.from(await adminProof.arrayBuffer());
  assert.deepEqual(receivedBytes,Buffer.from(png.split(',')[1],'base64'));
  const paymentDb = new DatabaseSync(databasePath);
  const record = paymentDb.prepare('SELECT resident_id,request_id,method,reference_number,proof_size_bytes FROM document_request_payments WHERE id=?').get(validPayment.data.payment.id);
  assert.equal(record.resident_id,paymentDb.prepare('SELECT id FROM users WHERE email=?').get(ownerEmail).id);
  assert.equal(record.request_id,requestId);
  assert.equal(record.method,'GCash');
  assert.equal(record.reference_number,'GC-ANDROID-TEST');
  assert.equal(record.proof_size_bytes,receivedBytes.length);
  paymentDb.close();

  const malformedImage = await apiMultipart(baseUrl,`/document-requests/${requestId}/payments`,owner.data.token,{method:'GCash',referenceNumber:'GC-BAD-PROOF'},[{requirementId:0,name:'broken.png',mimeType:'image/png',data:malformedPng}]);
  assert.equal(malformedImage.response.status,409,'duplicate pending payments are rejected before processing another proof');
});

test('document requirements, private attachment validation, permissions, snapshots, and rollback cleanup', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'ebarangay-doc-req-'));
  const databasePath = join(root, 'auth.sqlite');
  const uploadPath = join(root, 'private-uploads');
  const port = 31000 + Math.floor(Math.random() * 20000);
  const baseUrl = `http://127.0.0.1:${port}`;
  const startBackend = () => {
    const processHandle = spawn(process.execPath, [backendPath], {
      cwd: resolve(__dirname, '..'),
      env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', AUTH_DB_PATH: databasePath, AUTH_UPLOAD_DIR: uploadPath, AUTH_DEMO_ACCOUNTS: 'true' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    processHandle.backendOutput = '';
    processHandle.stdout.on('data', (chunk) => { processHandle.backendOutput += chunk.toString(); });
    processHandle.stderr.on('data', (chunk) => { processHandle.backendOutput += chunk.toString(); });
    return processHandle;
  };
  let child = startBackend();
  t.after(async () => {
    if (child.exitCode === null) {
      child.kill('SIGTERM');
      await Promise.race([new Promise((resolveExit) => child.once('exit', resolveExit)), new Promise((resolveTimeout) => setTimeout(resolveTimeout, 3000))]);
    }
    try { rmSync(root, { recursive: true, force: true }); } catch {}
  });
  await waitForBackend(baseUrl, child);
  const ownerEmail = `owner-${Date.now()}@example.test`;
  const otherEmail = `other-${Date.now()}@example.test`;
  const seedDb = new DatabaseSync(databasePath);
  const otherPassword = createVerifiedResident(seedDb, otherEmail);
  const ownerPassword = createVerifiedResident(seedDb, ownerEmail);
  seedDb.close();

  const adminLogin = await api(baseUrl, '/auth/login', { method: 'POST', body: { email: 'admin@gmail.com', password: 'admin123' } });
  const owner = await api(baseUrl, '/auth/login', { method: 'POST', body: { email: ownerEmail, password: ownerPassword } });
  const other = await api(baseUrl, '/auth/login', { method: 'POST', body: { email: otherEmail, password: otherPassword } });
  const db = new DatabaseSync(databasePath);
  assert.equal(adminLogin.response.status, 200);
  assert.equal(owner.response.status, 200);
  assert.equal(other.response.status, 200);

  assert.equal((await api(baseUrl, '/admin/document-requirements')).response.status, 403);
  assert.equal((await api(baseUrl, '/admin/document-requirements', { method: 'POST', token: owner.data.token, body: {} })).response.status, 403);
  assert.equal((await api(baseUrl, '/admin/document-requirements/1', { method: 'PATCH', token: owner.data.token, body: {} })).response.status, 403);
  assert.equal((await api(baseUrl, '/document-catalog', { token: adminLogin.data.token })).response.status, 403);
  const forbiddenManagement = await api(baseUrl, '/admin/document-requirements', { token: adminLogin.data.token });
  assert.equal(forbiddenManagement.response.status, 200);
  const catalog = await api(baseUrl, '/document-catalog', { token: owner.data.token });
  assert.equal(catalog.response.status, 200);
  const clearance = catalog.data.documents.find((item) => item.name === 'Barangay Clearance');
  assert.deepEqual(clearance.requirements.map((item) => item.name), ['Valid government-issued ID', 'Proof of residency']);
  assert.equal(clearance.requirements.every((item) => item.required), true);
  const [idRequirement, residencyRequirement] = clearance.requirements;
  const baseRequest = { document: 'Barangay Clearance', residentName: 'Test Resident', mobile: '09171234567', address: '1, Main Road, Purok 1', purpose: 'Personal Use' };
  const fullAttachments = [
    { requirementId: idRequirement.id, name: 'government-id.png', mimeType: 'image/png', data: png },
    { requirementId: residencyRequirement.id, name: 'proof.png', mimeType: 'image/png', data: png },
  ];

  const missing = await api(baseUrl, '/document-requests', { method: 'POST', token: owner.data.token, body: baseRequest });
  assert.equal(missing.response.status, 400);
  assert.match(missing.data.error, /required document/i);
  const badSignature = await api(baseUrl, '/document-requests', { method: 'POST', token: owner.data.token, body: { ...baseRequest, attachments: fullAttachments.map((entry, index) => index ? entry : { ...entry, data: 'data:image/png;base64,ZmFrZQ==' }) } });
  assert.equal(badSignature.response.status, 400);
  const wrongMime = await api(baseUrl, '/document-requests', { method: 'POST', token: owner.data.token, body: { ...baseRequest, attachments: fullAttachments.map((entry, index) => index ? entry : { ...entry, mimeType: 'application/pdf' }) } });
  assert.equal(wrongMime.response.status, 400);

  const adminRequirement = idRequirement;
  const setTinyLimit = await api(baseUrl, `/admin/document-requirements/${adminRequirement.id}`, { method: 'PATCH', token: adminLogin.data.token, body: { maxFileSizeBytes: 12 } });
  assert.equal(setTinyLimit.response.status, 200);
  const oversized = await api(baseUrl, '/document-requests', { method: 'POST', token: owner.data.token, body: { ...baseRequest, attachments: fullAttachments } });
  assert.equal(oversized.response.status, 400);
  await api(baseUrl, `/admin/document-requirements/${adminRequirement.id}`, { method: 'PATCH', token: adminLogin.data.token, body: { maxFileSizeBytes: 5 * 1024 * 1024 } });

  const pdfData = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n').toString('base64');
  const multipartAttachments = [
    fullAttachments[0],
    { requirementId: residencyRequirement.id, name: 'proof.pdf', mimeType: 'application/pdf', data: `data:application/pdf;base64,${pdfData}` },
  ];
  const submitted = await apiMultipart(baseUrl, '/document-requests', owner.data.token, baseRequest, multipartAttachments, { [idRequirement.id]:'application/octet-stream' });
  assert.equal(submitted.response.status, 201, JSON.stringify(submitted.data));
  const listed = await api(baseUrl, '/document-requests', { token: owner.data.token });
  const request = listed.data.requests.find((item) => item.id === submitted.data.id);
  assert.equal(request.attachments.length, 2);
  assert.equal(request.statusLabel, 'Pending Review');
  assert.equal(request.paymentStatus, 'Unpaid');
  assert.equal(request.attachments[0].originalFilename, 'government-id.png');
  assert.equal(JSON.stringify(request.attachments).includes('privateFilename'), false);
  assert.equal(JSON.stringify(request.attachments).includes('private-uploads'), false);
  const attachmentId = request.attachments[0].id;
  assert.equal((await fetch(`${baseUrl}/document-requests/${request.id}/attachments/${attachmentId}`)).status, 403);
  assert.equal((await fetch(`${baseUrl}/document-requests/${request.id}/attachments/${attachmentId}`, { headers: { Authorization: `Bearer ${other.data.token}` } })).status, 404);
  const downloaded = await fetch(`${baseUrl}/document-requests/${request.id}/attachments/${attachmentId}`, { headers: { Authorization: `Bearer ${owner.data.token}` } });
  assert.equal(downloaded.status, 200);
  assert.equal(downloaded.headers.get('content-type'), 'image/png');
  assert.equal(downloaded.headers.get('cache-control'), 'no-store');
  assert.equal((await fetch(`${baseUrl}/admin/document-requests/${request.id}/attachments/${attachmentId}`, { headers: { Authorization: `Bearer ${adminLogin.data.token}` } })).status, 200);
  const pdfAttachment = request.attachments.find((attachment) => attachment.originalFilename === 'proof.pdf');
  assert.ok(pdfAttachment);
  const downloadedPdf = await fetch(`${baseUrl}/document-requests/${request.id}/attachments/${pdfAttachment.id}`, { headers: { Authorization: `Bearer ${owner.data.token}` } });
  assert.equal(downloadedPdf.status, 200);
  assert.equal(downloadedPdf.headers.get('content-type'), 'application/pdf');
  const adminPdf = await fetch(`${baseUrl}/admin/document-requests/${request.id}/attachments/${pdfAttachment.id}`, { headers: { Authorization: `Bearer ${adminLogin.data.token}` } });
  assert.equal(adminPdf.status, 200);
  assert.equal(adminPdf.headers.get('content-type'), 'application/pdf');
  assert.equal((await fetch(`${baseUrl}/admin/document-requests/${request.id + 1}/attachments/${pdfAttachment.id}`, { headers: { Authorization: `Bearer ${adminLogin.data.token}` } })).status, 404, 'attachment lookup is bound to its document request');

  const earlyPayment = await api(baseUrl, `/document-requests/${request.id}/payments`, { method: 'POST', token: owner.data.token, body: { method:'GCash',referenceNumber:'GC-TEST-1',proofName:'gcash.png',proofData:png } });
  assert.equal(earlyPayment.response.status, 409, 'payment must be blocked before approval');
  const methods = await api(baseUrl, '/document-payment-methods', { token: owner.data.token });
  assert.equal(methods.response.status, 200);
  assert.equal(methods.data.methods.some((item) => item.method === 'GCash' && item.enabled), true);
  const configuredMethods = methods.data.methods.map((item) => item.method === 'GCash' ? { ...item, instructions:'Test receiving account details' } : item);
  assert.equal((await api(baseUrl,'/admin/document-payment-methods',{method:'PATCH',token:adminLogin.data.token,body:{methods:configuredMethods}})).response.status,200);
  const residentMethodSettings = await api(baseUrl,'/document-payment-methods',{token:owner.data.token});
  assert.equal(residentMethodSettings.data.methods.find((item)=>item.method==='GCash').instructions,'Test receiving account details');
  const review = await api(baseUrl, `/admin/document-requests/${request.id}/status`, { method:'POST',token:adminLogin.data.token,body:{status:'Under Review'} });
  assert.equal(review.response.status, 200);
  const approved = await api(baseUrl, `/admin/document-requests/${request.id}/status`, { method:'POST',token:adminLogin.data.token,body:{status:'Approved'} });
  assert.equal(approved.response.status, 200);
  assert.equal(approved.data.statusLabel, 'Approved - Awaiting Payment');
  const unpaidProcessing = await api(baseUrl, `/admin/document-requests/${request.id}/processing`, { method:'POST',token:adminLogin.data.token,body:{status:'Processing'} });
  assert.equal(unpaidProcessing.response.status, 409, 'processing must be blocked until payment is verified');
  const disabledMethods = methods.data.methods.map((item) => ({ ...item, enabled:item.method==='GCash'?false:item.enabled }));
  assert.equal((await api(baseUrl,'/admin/document-payment-methods',{method:'PATCH',token:adminLogin.data.token,body:{methods:disabledMethods}})).response.status,200);
  const disabledPayment = await api(baseUrl, `/document-requests/${request.id}/payments`, { method:'POST',token:owner.data.token,body:{method:'GCash',referenceNumber:'GC-DISABLED',proofName:'gcash.png',proofData:png} });
  assert.equal(disabledPayment.response.status,409);
  assert.equal((await api(baseUrl,'/admin/document-payment-methods',{method:'PATCH',token:adminLogin.data.token,body:{methods:configuredMethods}})).response.status,200);
  const payment = await apiMultipart(baseUrl, `/document-requests/${request.id}/payments`, owner.data.token, {method:'GCash',referenceNumber:'GC-TEST-2'}, [{requirementId:0,name:'gcash-proof.png',mimeType:'image/png',data:png}]);
  assert.equal(payment.response.status, 201, JSON.stringify(payment.data));
  assert.equal(payment.data.payment.status, 'Pending Verification');
  const pendingState = await api(baseUrl, '/document-requests', { token:owner.data.token });
  const pendingRequest = pendingState.data.requests.find((item) => item.id === request.id);
  assert.equal(pendingRequest.status, 'Approved', 'request review status remains separate');
  assert.equal(pendingRequest.paymentStatus, 'Pending Verification');
  assert.equal((await fetch(`${baseUrl}/admin/document-requests/${request.id}/payments/${payment.data.payment.id}/proof`)).status, 403);
  const proofResponse = await fetch(`${baseUrl}/admin/document-requests/${request.id}/payments/${payment.data.payment.id}/proof`, { headers:{Authorization:`Bearer ${adminLogin.data.token}`} });
  assert.equal(proofResponse.status, 200);
  assert.equal(proofResponse.headers.get('cache-control'), 'no-store');
  const storedProofBytes = Buffer.from(await proofResponse.arrayBuffer());
  assert.deepEqual(storedProofBytes, Buffer.from(png.split(',')[1], 'base64'), 'Admin proof endpoint returns the exact uploaded PNG bytes');
  const paymentDb = new DatabaseSync(databasePath);
  const persistedPayment = paymentDb.prepare('SELECT resident_id,request_id,method,reference_number,proof_filename,proof_size_bytes FROM document_request_payments WHERE id=?').get(payment.data.payment.id);
  assert.equal(persistedPayment.resident_id, paymentDb.prepare('SELECT id FROM users WHERE email=?').get(ownerEmail).id);
  assert.equal(persistedPayment.request_id, request.id);
  assert.equal(persistedPayment.method, 'GCash');
  assert.equal(persistedPayment.reference_number, 'GC-TEST-2');
  assert.equal(persistedPayment.proof_size_bytes, storedProofBytes.length);
  paymentDb.close();
  const missingPaymentReason = await api(baseUrl, `/admin/document-requests/${request.id}/payments/${payment.data.payment.id}/review`, { method:'POST',token:adminLogin.data.token,body:{status:'Rejected'} });
  assert.equal(missingPaymentReason.response.status, 400);
  const rejectedPayment = await api(baseUrl, `/admin/document-requests/${request.id}/payments/${payment.data.payment.id}/review`, { method:'POST',token:adminLogin.data.token,body:{status:'Rejected',reason:'Reference number does not match.'} });
  assert.equal(rejectedPayment.response.status, 200);
  const retryPayment = await api(baseUrl, `/document-requests/${request.id}/payments`, { method:'POST',token:owner.data.token,body:{method:'GCash',referenceNumber:'GC-TEST-3',proofName:'gcash-proof.png',proofData:png} });
  assert.equal(retryPayment.response.status, 201, JSON.stringify(retryPayment.data));
  const verified = await api(baseUrl, `/admin/document-requests/${request.id}/payments/${retryPayment.data.payment.id}/review`, { method:'POST',token:adminLogin.data.token,body:{status:'Verified'} });
  assert.equal(verified.response.status, 200);
  assert.equal(verified.data.payment.processingStatus, 'Not Started');
  const paidState = await api(baseUrl, '/document-requests', { token:owner.data.token });
  const paidRequest = paidState.data.requests.find((item) => item.id === request.id);
  assert.equal(paidRequest.status, 'Approved');
  assert.equal(paidRequest.processingStatus, 'Not Started');
  assert.equal(paidRequest.paymentStatus, 'Verified');
  assert.equal(paidRequest.paymentReceipt.paymentStatus, 'Paid');
  assert.equal((await api(baseUrl, `/document-requests/${request.id}/receipt`, { token:owner.data.token })).response.status, 200);
  const officialPdf = await fetch(`${baseUrl}/document-requests/${request.id}/receipt.pdf`, { headers:{Authorization:`Bearer ${owner.data.token}`} });
  assert.equal(officialPdf.status, 200);
  assert.equal(officialPdf.headers.get('content-type'), 'application/pdf');
  const officialPdfBytes = Buffer.from(await officialPdf.arrayBuffer());
  assert.equal(officialPdfBytes.subarray(0, 5).toString('ascii'), '%PDF-');
  assert.equal(officialPdfBytes.subarray(-20).toString('ascii').includes('%%EOF'), true);
  assert.equal((await fetch(`${baseUrl}/admin/document-requests/${request.id}/receipt.pdf`, { headers:{Authorization:`Bearer ${owner.data.token}`} })).status, 403);
  const adminReceiptPdf = await fetch(`${baseUrl}/admin/document-requests/${request.id}/receipt.pdf`, { headers:{Authorization:`Bearer ${adminLogin.data.token}`} });
  assert.equal(adminReceiptPdf.status, 200);
  assert.equal(adminReceiptPdf.headers.get('content-type'), 'application/pdf');
  assert.equal(Buffer.from(await adminReceiptPdf.arrayBuffer()).subarray(0, 5).toString('ascii'), '%PDF-');
  const forbiddenAdminReceipt = await fetch(`${baseUrl}/admin/document-requests/${request.id}/receipt.pdf`, { headers:{Authorization:`Bearer ${owner.data.token}`} });
  assert.equal(forbiddenAdminReceipt.status, 403, 'receipt PDF remains restricted to Admin on its admin route');
  const processing = await api(baseUrl, `/admin/document-requests/${request.id}/processing`, { method:'POST',token:adminLogin.data.token,body:{status:'Processing'} });
  assert.equal(processing.response.status, 200);
  assert.equal(processing.data.statusLabel, 'Processing');
  let residentRequest = (await api(baseUrl, '/document-requests', { token:owner.data.token })).data.requests.find((item) => item.id === request.id);
  assert.equal(residentRequest.status, 'Approved');
  assert.equal(residentRequest.statusLabel, 'Processing');
  assert.equal(residentRequest.processingStatus, 'Processing');
  const ready = await api(baseUrl, `/admin/document-requests/${request.id}/processing`, { method:'POST',token:adminLogin.data.token,body:{status:'Ready for Release'} });
  assert.equal(ready.response.status, 200);
  assert.equal(ready.data.statusLabel, 'Ready for Release');
  residentRequest = (await api(baseUrl, '/document-requests', { token:owner.data.token })).data.requests.find((item) => item.id === request.id);
  assert.equal(residentRequest.statusLabel, 'Ready for Release');
  assert.equal(residentRequest.processingStatus, 'Ready for Release');
  const released = await api(baseUrl, `/admin/document-requests/${request.id}/processing`, { method:'POST',token:adminLogin.data.token,body:{status:'Released'} });
  assert.equal(released.response.status, 200);
  assert.equal(released.data.statusLabel, 'Released');
  const releasedList = await api(baseUrl, '/document-requests', { token:owner.data.token });
  const releasedRequest = releasedList.data.requests.find((item) => item.id === request.id);
  assert.equal(releasedRequest.status, 'Approved');
  assert.equal(releasedRequest.statusLabel, 'Released');
  assert.equal(releasedRequest.processingStatus, 'Released');
  assert.equal(releasedRequest.timeline.at(-1).status, 'Released');
  const persistedStatuses=db.prepare('SELECT status,processing_status FROM document_requests WHERE id=?').get(request.id);
  assert.equal(persistedStatuses.status,'Approved');
  assert.equal(persistedStatuses.processing_status,'Released');
  const adminReleasedRequest=(await api(baseUrl,'/admin/document-requests',{token:adminLogin.data.token})).data.requests.find((item)=>item.id===request.id);
  assert.equal(adminReleasedRequest.status,'Approved');
  assert.equal(adminReleasedRequest.statusLabel,'Released');
  assert.equal(adminReleasedRequest.processingStatus,'Released');

  const rejectedSubmit = await apiMultipart(baseUrl,'/document-requests',owner.data.token,baseRequest,fullAttachments);
  assert.equal(rejectedSubmit.response.status,201);
  const missingRejectionReason = await api(baseUrl,`/admin/document-requests/${rejectedSubmit.data.id}/status`,{method:'POST',token:adminLogin.data.token,body:{status:'Rejected'}});
  assert.equal(missingRejectionReason.response.status,400);
  const rejectedApplication = await api(baseUrl,`/admin/document-requests/${rejectedSubmit.data.id}/status`,{method:'POST',token:adminLogin.data.token,body:{status:'Rejected',reason:'Please provide current residency proof.'}});
  assert.equal(rejectedApplication.response.status,200);
  const rejectedResidentView=await api(baseUrl,'/document-requests',{token:owner.data.token});
  const rejectedRequest=rejectedResidentView.data.requests.find((item)=>item.id===rejectedSubmit.data.id);
  assert.equal(rejectedRequest.status,'Rejected');
  assert.equal(rejectedRequest.rejectionReason,'Please provide current residency proof.');
  assert.equal((await api(baseUrl,`/document-requests/${rejectedRequest.id}/payments`,{method:'POST',token:owner.data.token,body:{method:'GCash',referenceNumber:'GC-REJECTED',proofName:'gcash.png',proofData:png}})).response.status,409);

  const indigency=catalog.data.documents.find((item)=>item.name==='Indigency Certificate');
  const indigencyId=indigency.requirements.find((item)=>item.required);
  const freeRequestBody={...baseRequest,document:'Indigency Certificate',purpose:'Medical Assistance'};
  const freeSubmitted=await apiMultipart(baseUrl,'/document-requests',owner.data.token,freeRequestBody,[{requirementId:indigencyId.id,name:'free-id.png',mimeType:'image/png',data:png}]);
  assert.equal(freeSubmitted.response.status,201);
  const freePayment=await api(baseUrl,`/document-requests/${freeSubmitted.data.id}/payments`,{method:'POST',token:owner.data.token,body:{method:'Cash Payment'}});
  assert.equal(freePayment.response.status,409);
  assert.equal((await api(baseUrl,`/admin/document-requests/${freeSubmitted.data.id}/status`,{method:'POST',token:adminLogin.data.token,body:{status:'Under Review'}})).response.status,200);
  const freeApproved=await api(baseUrl,`/admin/document-requests/${freeSubmitted.data.id}/status`,{method:'POST',token:adminLogin.data.token,body:{status:'Approved'}});
  assert.equal(freeApproved.data.processingStatus,'Not Started');
  assert.equal((await api(baseUrl,`/admin/document-requests/${freeSubmitted.data.id}/processing`,{method:'POST',token:adminLogin.data.token,body:{status:'Processing'}})).response.status,200);
  const freeReady=await api(baseUrl,`/admin/document-requests/${freeSubmitted.data.id}/processing`,{method:'POST',token:adminLogin.data.token,body:{status:'Ready for Release'}});
  assert.equal(freeReady.response.status,200);
  const freeReleased=await api(baseUrl,`/admin/document-requests/${freeSubmitted.data.id}/processing`,{method:'POST',token:adminLogin.data.token,body:{status:'Released'}});
  assert.equal(freeReleased.response.status,200);

  const residency=catalog.data.documents.find((item)=>item.name==='Certificate of Residency');
  const residencyUploads=residency.requirements.map((item,index)=>({requirementId:item.id,name:`residency-${index}.png`,mimeType:'image/png',data:png}));
  const residencySubmitted=await apiMultipart(baseUrl,'/document-requests',owner.data.token,{...baseRequest,document:'Certificate of Residency'},residencyUploads);
  assert.equal(residencySubmitted.response.status,201);
  assert.equal((await api(baseUrl,`/admin/document-requests/${residencySubmitted.data.id}/status`,{method:'POST',token:adminLogin.data.token,body:{status:'Under Review'}})).response.status,200);
  assert.equal((await api(baseUrl,`/admin/document-requests/${residencySubmitted.data.id}/status`,{method:'POST',token:adminLogin.data.token,body:{status:'Approved'}})).response.status,200);
  const residencyPayment=await apiMultipart(baseUrl,`/document-requests/${residencySubmitted.data.id}/payments`,owner.data.token,{method:'GCash',referenceNumber:'GC-RESIDENCY-TEST'},[{requirementId:0,name:'residency-payment.png',mimeType:'image/png',data:png}]);
  assert.equal(residencyPayment.response.status,201,JSON.stringify(residencyPayment.data));
  const residencyPaymentVerified=await api(baseUrl,`/admin/document-requests/${residencySubmitted.data.id}/payments/${residencyPayment.data.payment.id}/review`,{method:'POST',token:adminLogin.data.token,body:{status:'Verified'}});
  assert.equal(residencyPaymentVerified.response.status,200);
  const residencyRequest=(await api(baseUrl,'/document-requests',{token:owner.data.token})).data.requests.find((item)=>item.id===residencySubmitted.data.id);
  assert.equal(residencyRequest.paymentStatus,'Verified');
  const cashProcessing=await api(baseUrl,`/admin/document-requests/${residencyRequest.id}/processing`,{method:'POST',token:adminLogin.data.token,body:{status:'Processing'}});
  assert.equal(cashProcessing.response.status,200);
  assert.equal(cashProcessing.data.status,'Approved');
  assert.equal(cashProcessing.data.statusLabel,'Processing');
  let cashResidentRequest=(await api(baseUrl,'/document-requests',{token:owner.data.token})).data.requests.find((item)=>item.id===residencyRequest.id);
  assert.equal(cashResidentRequest.status,'Approved');
  assert.equal(cashResidentRequest.statusLabel,'Processing');
  assert.equal(cashResidentRequest.processingStatus,'Processing');
  const cashReady=await api(baseUrl,`/admin/document-requests/${residencyRequest.id}/processing`,{method:'POST',token:adminLogin.data.token,body:{status:'Ready for Release'}});
  assert.equal(cashReady.response.status,200);
  assert.equal(cashReady.data.status,'Approved');
  assert.equal(cashReady.data.statusLabel,'Ready for Release');
  cashResidentRequest=(await api(baseUrl,'/document-requests',{token:owner.data.token})).data.requests.find((item)=>item.id===residencyRequest.id);
  assert.equal(cashResidentRequest.statusLabel,'Ready for Release');
  assert.equal(cashResidentRequest.processingStatus,'Ready for Release');
  const cashReleased=await api(baseUrl,`/admin/document-requests/${residencyRequest.id}/processing`,{method:'POST',token:adminLogin.data.token,body:{status:'Released'}});
  assert.equal(cashReleased.response.status,200);
  assert.equal(cashReleased.data.status,'Approved');
  assert.equal(cashReleased.data.statusLabel,'Released');
  const cashReleasedResident=(await api(baseUrl,'/document-requests',{token:owner.data.token})).data.requests.find((item)=>item.id===residencyRequest.id);
  assert.equal(cashReleasedResident.statusLabel,'Released');
  assert.equal(cashReleasedResident.processingStatus,'Released');

  const staffPaymentSubmitted=await apiMultipart(baseUrl,'/document-requests',owner.data.token,{...baseRequest,document:'Certificate of Residency'},residencyUploads);
  assert.equal(staffPaymentSubmitted.response.status,201);
  assert.equal((await api(baseUrl,`/admin/document-requests/${staffPaymentSubmitted.data.id}/status`,{method:'POST',token:adminLogin.data.token,body:{status:'Under Review'}})).response.status,200);
  assert.equal((await api(baseUrl,`/admin/document-requests/${staffPaymentSubmitted.data.id}/status`,{method:'POST',token:adminLogin.data.token,body:{status:'Approved'}})).response.status,200);
  const staffPayment=await apiMultipart(baseUrl,`/document-requests/${staffPaymentSubmitted.data.id}/payments`,owner.data.token,{method:'GCash',referenceNumber:'GC-STAFF-RECEIPT-TEST'},[{requirementId:0,name:'staff-payment.png',mimeType:'image/png',data:png}]);
  assert.equal(staffPayment.response.status,201,JSON.stringify(staffPayment.data));
  const staffPaymentVerified=await api(baseUrl,`/admin/document-requests/${staffPaymentSubmitted.data.id}/payments/${staffPayment.data.payment.id}/review`,{method:'POST',token:adminLogin.data.token,body:{status:'Verified'}});
  assert.equal(staffPaymentVerified.response.status,200);
  const staffPaymentReceipt=await api(baseUrl,`/admin/document-requests/${staffPaymentSubmitted.data.id}/receipt`,{token:adminLogin.data.token});
  assert.equal(staffPaymentReceipt.response.status,200);
  assert.equal(staffPaymentReceipt.data.receipt.paymentStatus,'Paid');

  const beforeSnapshotEdit = request.attachments[0].requirement;
  const renamed = await api(baseUrl, `/admin/document-requirements/${idRequirement.id}`, { method: 'PATCH', token: adminLogin.data.token, body: { name: 'Updated government ID label' } });
  assert.equal(renamed.response.status, 200);
  const afterEdit = await api(baseUrl, '/document-requests', { token: owner.data.token });
  assert.equal(afterEdit.data.requests.find((item) => item.id === request.id).attachments[0].requirement, beforeSnapshotEdit);

  const uploadCountBeforeFailure = readdirSync(uploadPath).length;
  const triggerDb = new DatabaseSync(databasePath);
  triggerDb.exec("CREATE TRIGGER fail_document_attachment BEFORE INSERT ON document_request_attachments BEGIN SELECT RAISE(ABORT,'simulated attachment database failure'); END");
  triggerDb.close();
  const failed = await api(baseUrl, '/document-requests', { method: 'POST', token: owner.data.token, body: { ...baseRequest, attachments: fullAttachments } });
  assert.equal(failed.response.status, 500);
  assert.equal(readdirSync(uploadPath).length, uploadCountBeforeFailure);
  const verifyDb = new DatabaseSync(databasePath);
  assert.equal(verifyDb.prepare('SELECT COUNT(*) AS count FROM document_requests WHERE resident_id=?').get(owner.data.user.id).count, 5);
  assert.equal(verifyDb.prepare('SELECT COUNT(*) AS count FROM schema_migrations WHERE name=?').get('document-requirements-v1').count, 1);
  assert.equal(verifyDb.prepare('SELECT COUNT(*) AS count FROM document_types').get().count, 5);
  verifyDb.exec('DROP TRIGGER fail_document_attachment');
  verifyDb.close();

  const adminCreated = await api(baseUrl, '/admin/document-requirements', { method: 'POST', token: adminLogin.data.token, body: {
    documentType: 'Solicitation', name: 'Optional supporting file', instructions: 'May be attached.', required: false,
    allowedFormats: ['application/pdf'], maxFileSizeBytes: 1024, displayOrder: 10, active: true,
  } });
  assert.equal(adminCreated.response.status, 201);
  assert.equal((await api(baseUrl, '/document-catalog', { token: owner.data.token })).data.documents.find((item) => item.name === 'Solicitation').requirements.some((item) => item.name === 'Optional supporting file'), true);
  const invalidAdminConfig = await api(baseUrl, '/admin/document-requirements', { method: 'POST', token: adminLogin.data.token, body: {
    documentType: 'Solicitation', name: 'Disallowed format', instructions: '', required: false,
    allowedFormats: ['text/html'], maxFileSizeBytes: 1024, displayOrder: 11, active: true,
  } });
  assert.equal(invalidAdminConfig.response.status, 400);
  const solicitationCatalog = await api(baseUrl, '/document-catalog', { token: owner.data.token });
  const solicitation = solicitationCatalog.data.documents.find((item) => item.name === 'Solicitation');
  const solicitationIdRequirement = solicitation.requirements.find((item) => item.name === 'Valid government-issued ID');
  const optionalPdfRequirement = solicitation.requirements.find((item) => item.name === 'Optional supporting file');
  const pdf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF', 'ascii').toString('base64');
  const pdfSubmission = await api(baseUrl, '/document-requests', { method: 'POST', token: owner.data.token, body: {
    ...baseRequest,
    document: 'Solicitation',
    purpose: 'Other',
    digitalCopy: true,
    attachments: [
      { requirementId: solicitationIdRequirement.id, name: 'government-id.png', mimeType: 'image/png', data: png },
      { requirementId: optionalPdfRequirement.id, name: 'supporting-document.pdf', mimeType: 'application/pdf', data: `data:application/pdf;base64,${pdf}` },
    ],
  } });
  assert.equal(pdfSubmission.response.status, 201, JSON.stringify(pdfSubmission.data));
  const digitalRequestId = pdfSubmission.data.id;
  assert.equal((await api(baseUrl, `/admin/document-requests/${digitalRequestId}/status`, { method:'POST', token:adminLogin.data.token, body:{ status:'Under Review' } })).response.status, 200);
  assert.equal((await api(baseUrl, `/admin/document-requests/${digitalRequestId}/status`, { method:'POST', token:adminLogin.data.token, body:{ status:'Approved' } })).response.status, 200);
  const digitalPayment = await api(baseUrl, `/document-requests/${digitalRequestId}/payments`, { method:'POST', token:owner.data.token, body:{ method:'GCash', referenceNumber:'GC-DIGITAL-COPY', proofName:'digital-proof.png', proofData:png } });
  assert.equal(digitalPayment.response.status, 201, JSON.stringify(digitalPayment.data));
  assert.equal((await api(baseUrl, `/admin/document-requests/${digitalRequestId}/payments/${digitalPayment.data.payment.id}/review`, { method:'POST', token:adminLogin.data.token, body:{ status:'Verified' } })).response.status, 200);

  const beforeUpload = await api(baseUrl, '/document-requests', { token:owner.data.token });
  const noCopyRequest = beforeUpload.data.requests.find((request) => request.id === digitalRequestId);
  assert.equal(noCopyRequest.digitalAvailable, false);
  assert.equal(noCopyRequest.digitalAvailableAt, null);
  assert.equal(noCopyRequest.digitalDeliveryStatus, 'Unavailable');
  const beforeUploadFile = await fetch(`${baseUrl}/document-requests/${digitalRequestId}/digital-copy`, { headers:{Authorization:`Bearer ${owner.data.token}`} });
  assert.equal(beforeUploadFile.status, 409);

  const digitalFormats = [
    { name:'signed/release.pdf', mime:'application/pdf', data:`data:application/pdf;base64,${pdf}` },
    { name:'signed-release.png', mime:'image/png', data:png },
    { name:'signed-release.jpg', mime:'image/jpeg', data:`data:image/jpeg;base64,${Buffer.from([0xff,0xd8,0xff,0xd9]).toString('base64')}` },
  ];
  const digitalDb = new DatabaseSync(databasePath);
  for (const digitalFile of digitalFormats) {
    const upload = await api(baseUrl, `/admin/document-requests/${digitalRequestId}/digital-copy`, { method:'POST', token:adminLogin.data.token, body:digitalFile });
    assert.equal(upload.response.status, 201, JSON.stringify(upload.data));
    assert.deepEqual(Object.keys(upload.data).sort(), ['digitalDeliveryStatus','digitalFileMimeType','digitalFileName','digitalFileReference','digitalUploadedAt']);
    assert.equal(upload.data.digitalFileName, digitalFile.name);
    assert.equal(upload.data.digitalFileMimeType, digitalFile.mime);
    assert.ok(upload.data.digitalUploadedAt);
    assert.equal(typeof upload.data.digitalFileReference, 'string');
    assert.ok(upload.data.digitalFileReference.length > 0);
    const storedDigitalFile = digitalDb.prepare('SELECT digital_file,digital_file_name,digital_file_mime_type,digital_copy FROM document_requests WHERE id=?').get(digitalRequestId);
    assert.equal(storedDigitalFile.digital_copy, 1);
    assert.equal(storedDigitalFile.digital_file_name, digitalFile.name);
    assert.equal(storedDigitalFile.digital_file_mime_type, digitalFile.mime);
    assert.equal(upload.data.digitalFileReference, storedDigitalFile.digital_file);
    assert.equal(existsSync(join(uploadPath, storedDigitalFile.digital_file)), true);
    const adminPreview = await fetch(`${baseUrl}/admin/document-requests/${digitalRequestId}/digital-copy/download`, { headers:{Authorization:`Bearer ${adminLogin.data.token}`} });
    assert.equal(adminPreview.status, 200);
    assert.equal(adminPreview.headers.get('content-type'), digitalFile.mime);
    assert.deepEqual(Buffer.from(await adminPreview.arrayBuffer()), Buffer.from(digitalFile.data.split(',')[1], 'base64'));
    const beforeRelease = await api(baseUrl, '/document-requests', { token:owner.data.token });
    const pendingCopyRequest = beforeRelease.data.requests.find((request) => request.id === digitalRequestId);
    assert.equal(pendingCopyRequest.digitalAvailable, false);
    assert.equal(pendingCopyRequest.digitalAvailableAt, null);
    assert.equal(pendingCopyRequest.digitalUploadedAt, upload.data.digitalUploadedAt);
    assert.equal(pendingCopyRequest.digitalDeliveryStatus, 'Pending release');
    const residentFile = await fetch(`${baseUrl}/document-requests/${digitalRequestId}/digital-copy`, { headers:{Authorization:`Bearer ${owner.data.token}`} });
    assert.equal(residentFile.status, 409, 'resident cannot retrieve an uploaded document before release');
    assert.equal((await fetch(`${baseUrl}/document-requests/${digitalRequestId}/digital-copy`, { headers:{Authorization:`Bearer ${other.data.token}`} })).status, 404);
  }
  child.kill('SIGTERM');
  await Promise.race([new Promise((resolveExit) => child.once('exit', resolveExit)), new Promise((resolveTimeout) => setTimeout(resolveTimeout, 3000))]);
  child = startBackend();
  await waitForBackend(baseUrl, child);
  const reopenedPreview = await fetch(`${baseUrl}/admin/document-requests/${digitalRequestId}/digital-copy/download`, { headers:{Authorization:`Bearer ${adminLogin.data.token}`} });
  assert.equal(reopenedPreview.status, 200, 'stored digital copy remains retrievable after backend restart');
  assert.equal(reopenedPreview.headers.get('content-type'), 'image/jpeg');
  assert.equal((await reopenedPreview.arrayBuffer()).byteLength, 4);
  assert.equal((await api(baseUrl, `/admin/document-requests/${digitalRequestId}/processing`, { method:'POST', token:adminLogin.data.token, body:{status:'Processing'} })).response.status, 200);
  const removeDigitalFile = await api(baseUrl, `/admin/document-requests/${digitalRequestId}/digital-copy`, { method:'DELETE', token:adminLogin.data.token });
  assert.equal(removeDigitalFile.response.status, 200);
  const missingRelease = await api(baseUrl, `/admin/document-requests/${digitalRequestId}/processing`, { method:'POST', token:adminLogin.data.token, body:{status:'Ready for Release'} });
  assert.equal(missingRelease.response.status, 409, 'Admin cannot proceed to release without an uploaded file');
  const invalidFileName = 'invalid-digital-copy-test.pdf';
  writeFileSync(join(uploadPath, invalidFileName), Buffer.from('not a PDF'));
  digitalDb.prepare('UPDATE document_requests SET digital_file=?,digital_file_name=?,digital_file_mime_type=? WHERE id=?').run(invalidFileName, invalidFileName, 'application/pdf', digitalRequestId);
  const invalidFileRequests = await api(baseUrl, '/document-requests', { token:owner.data.token });
  const invalidFileRequest = invalidFileRequests.data.requests.find((request) => request.id === digitalRequestId);
  assert.equal(invalidFileRequest.digitalAvailable, false);
  assert.equal(invalidFileRequest.digitalUploadedAt, null);
  const invalidFileDownload = await fetch(`${baseUrl}/document-requests/${digitalRequestId}/digital-copy`, { headers:{Authorization:`Bearer ${owner.data.token}`} });
  assert.equal(invalidFileDownload.status, 409, 'resident remains blocked before release even when the stored file is invalid');
  const invalidAdminDownload = await fetch(`${baseUrl}/admin/document-requests/${digitalRequestId}/digital-copy/download`, { headers:{Authorization:`Bearer ${adminLogin.data.token}`} });
  assert.equal(invalidAdminDownload.status, 404, 'invalid stored file content is not returned as a successful download');
  assert.equal((await api(baseUrl, `/admin/document-requests/${digitalRequestId}/processing`, { method:'POST', token:adminLogin.data.token, body:{status:'Ready for Release'} })).response.status, 409);
  const replacementUpload = await api(baseUrl, `/admin/document-requests/${digitalRequestId}/digital-copy`, { method:'POST', token:adminLogin.data.token, body:digitalFormats[0] });
  assert.equal(replacementUpload.response.status, 201, 'Admin can upload a replacement before release');
  assert.equal((await api(baseUrl, `/admin/document-requests/${digitalRequestId}/processing`, { method:'POST', token:adminLogin.data.token, body:{status:'Ready for Release'} })).response.status, 200);
  assert.equal((await api(baseUrl, `/admin/document-requests/${digitalRequestId}/processing`, { method:'POST', token:adminLogin.data.token, body:{status:'Released'} })).response.status, 200);
  const releasedFile = await fetch(`${baseUrl}/document-requests/${digitalRequestId}/digital-copy`, { headers:{Authorization:`Bearer ${owner.data.token}`} });
  assert.equal(releasedFile.status, 200, 'resident can retrieve the correct uploaded document after release');
  assert.equal(releasedFile.headers.get('content-type'), 'application/pdf');
  const afterRelease = await api(baseUrl, '/document-requests', { token:owner.data.token });
  const availableRequest = afterRelease.data.requests.find((request) => request.id === digitalRequestId);
  assert.equal(availableRequest.digitalAvailable, true);
  assert.equal(availableRequest.digitalDeliveryStatus, 'Available');
  assert.ok(availableRequest.digitalAvailableAt);

  const missingFileName = 'missing-digital-copy-test.pdf';
  digitalDb.prepare('UPDATE document_requests SET digital_file=?,digital_file_name=? WHERE id=?').run(missingFileName, 'missing.pdf', digitalRequestId);
  const missingFileResponse = await api(baseUrl, '/document-requests', { token:owner.data.token });
  const missingFileRequest = missingFileResponse.data.requests.find((request) => request.id === digitalRequestId);
  assert.equal(missingFileRequest.digitalAvailable, false);
  assert.equal(missingFileRequest.digitalAvailableAt, null);
  assert.equal(missingFileRequest.digitalDeliveryStatus, 'Unavailable');
  const missingFileDownload = await fetch(`${baseUrl}/document-requests/${digitalRequestId}/digital-copy`, { headers:{Authorization:`Bearer ${owner.data.token}`} });
  assert.equal(missingFileDownload.status, 404);
  digitalDb.prepare('UPDATE document_requests SET digital_file=?,digital_file_name=? WHERE id=?').run(null, null, digitalRequestId);
  digitalDb.close();
});
