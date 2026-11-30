const PROCESSING_STATUSES = new Set(['Processing', 'Ready for Release', 'Released']);

function getDocumentRequestDisplayStatus(request) {
  const processingStatus = request?.processingStatus || request?.processing_status;
  if (PROCESSING_STATUSES.has(processingStatus)) return processingStatus;
  if (request?.statusLabel) return request.statusLabel;

  const status = request?.status;
  if (status === 'Pending') return 'Pending Review';
  if (status === 'Ready for Pickup') return 'Ready for Release';
  if (status === 'Completed') return 'Released';
  return status || '';
}

module.exports = { getDocumentRequestDisplayStatus };
