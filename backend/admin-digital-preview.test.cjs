const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createVerifiedDigitalPreview, isDigitalPreviewRetrieved } = require('../src/utils/digitalDocumentPreview.cjs');

const request = { id: 7, digitalFileName: 'release.pdf', digitalFileMimeType: 'application/pdf', digitalUploadedAt: '2026-12-06T10:00:00.000Z' };
const preview = { requestId: 7, name: 'release.pdf', uploadedAt: request.digitalUploadedAt, uri: 'file:///cache/release.pdf', mime: 'application/pdf' };

test('Admin digital preview guard safely handles empty, incomplete, stale, and valid metadata', () => {
  assert.equal(isDigitalPreviewRetrieved(null, null), false);
  assert.equal(isDigitalPreviewRetrieved(request, null), false);
  assert.equal(isDigitalPreviewRetrieved({ id: 7 }, preview), false, 'a request without uploaded metadata has no preview');
  assert.equal(isDigitalPreviewRetrieved(request, { ...preview, name: null }), false);
  assert.equal(isDigitalPreviewRetrieved(request, { ...preview, uri: null }), false);
  assert.equal(isDigitalPreviewRetrieved(request, { ...preview, mime: '' }), false);
  assert.equal(isDigitalPreviewRetrieved({ ...request, id: 8 }, preview), false, 'a preview cannot leak across requests');
  assert.equal(isDigitalPreviewRetrieved({ ...request, digitalUploadedAt: '2026-12-06T10:01:00.000Z' }, preview), false, 'a replaced file invalidates its old preview');
  assert.equal(isDigitalPreviewRetrieved(request, preview), true);
  assert.equal(isDigitalPreviewRetrieved({ ...request, digitalFileName: 'release.png' }, { ...preview, name: 'release.png', mime: 'image/png' }), true);
});

test('verified upload preview trusts persisted metadata and retrieved bytes when the upload JSON is incomplete', () => {
  const retrievedFile = { uri: preview.uri, name: 'release_pdf.pdf', mime: 'application/pdf', size: 24 };
  const verified = createVerifiedDigitalPreview({}, request, retrievedFile, request.id);
  assert.equal(verified.name, request.digitalFileName);
  assert.equal(verified.mime, 'application/pdf');
  assert.equal(verified.uri, retrievedFile.uri);
  assert.equal(verified.fileReference, '');
  assert.equal(isDigitalPreviewRetrieved(request, verified), true);
  assert.throws(() => createVerifiedDigitalPreview({}, { ...request, digitalFileMimeType: '' }, retrievedFile, request.id), /complete digital document details/);
  assert.throws(() => createVerifiedDigitalPreview({}, request, null, request.id), /complete, nonempty document/);
  assert.throws(() => createVerifiedDigitalPreview({}, request, { ...retrievedFile, mime: 'image/png' }, request.id), /does not match/);
  assert.throws(() => createVerifiedDigitalPreview({}, request, retrievedFile, request.id + 1), /matched to the selected/);
});
