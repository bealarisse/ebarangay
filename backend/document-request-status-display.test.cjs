const assert = require('node:assert/strict');
const { test } = require('node:test');
const { getDocumentRequestDisplayStatus } = require('../src/utils/documentRequestStatus.cjs');

test('resident display and filter status prefer fulfillment stage over stale review labels', () => {
  const request = { status:'Approved', statusLabel:'Approved', processingStatus:'Released' };
  assert.equal(getDocumentRequestDisplayStatus(request), 'Released');
  assert.equal(getDocumentRequestDisplayStatus({ ...request, statusLabel:'Approved - Awaiting Payment' }), 'Released');
});

test('resident display status follows every fulfillment stage and preserves review states', () => {
  assert.equal(getDocumentRequestDisplayStatus({ status:'Approved', statusLabel:'Approved - Awaiting Payment', processingStatus:'Processing' }), 'Processing');
  assert.equal(getDocumentRequestDisplayStatus({ status:'Approved', statusLabel:'Approved', processingStatus:'Ready for Release' }), 'Ready for Release');
  assert.equal(getDocumentRequestDisplayStatus({ status:'Approved', statusLabel:'Approved', processingStatus:'Not Started' }), 'Approved');
  assert.equal(getDocumentRequestDisplayStatus({ status:'Pending', statusLabel:'Pending Review', processingStatus:'Not Started' }), 'Pending Review');
});
