function isDigitalPreviewRetrieved(request, preview) {
  if (!request?.id || !preview || typeof preview !== 'object') return false;
  if (preview.requestId !== request.id) return false;
  if (typeof request.digitalFileName !== 'string' || !request.digitalFileName) return false;
  if (typeof preview.name !== 'string' || !preview.name || preview.name !== request.digitalFileName) return false;
  if ((preview.uploadedAt || '') !== (request.digitalUploadedAt || '')) return false;
  return typeof preview.uri === 'string' && preview.uri.length > 0
    && typeof preview.mime === 'string' && preview.mime.length > 0;
}

function createVerifiedDigitalPreview(uploadResponse, savedRequest, retrievedFile, requestId) {
  if (!savedRequest || savedRequest.id !== requestId) {
    throw new Error('The uploaded file could not be matched to the selected document request.');
  }
  if (typeof savedRequest.digitalFileName !== 'string' || !savedRequest.digitalFileName
    || typeof savedRequest.digitalFileMimeType !== 'string' || !savedRequest.digitalFileMimeType
    || typeof savedRequest.digitalUploadedAt !== 'string' || !savedRequest.digitalUploadedAt) {
    throw new Error('The saved request does not contain complete digital document details.');
  }
  if (uploadResponse?.digitalFileName && uploadResponse.digitalFileName !== savedRequest.digitalFileName) {
    throw new Error('The upload response filename does not match the saved request filename.');
  }
  if (uploadResponse?.digitalFileMimeType && uploadResponse.digitalFileMimeType !== savedRequest.digitalFileMimeType) {
    throw new Error('The upload response file type does not match the saved request.');
  }
  if (!retrievedFile || typeof retrievedFile.uri !== 'string' || !retrievedFile.uri
    || typeof retrievedFile.name !== 'string' || !retrievedFile.name
    || typeof retrievedFile.mime !== 'string' || !retrievedFile.mime
    || typeof retrievedFile.size !== 'number' || retrievedFile.size <= 0) {
    throw new Error('The stored file could not be retrieved as a complete, nonempty document.');
  }
  if (retrievedFile.mime !== savedRequest.digitalFileMimeType) {
    throw new Error('The retrieved file type does not match the saved request metadata.');
  }
  return {
    ...retrievedFile,
    name: savedRequest.digitalFileName,
    mime: savedRequest.digitalFileMimeType,
    requestId,
    uploadedAt: savedRequest.digitalUploadedAt,
    fileReference: typeof uploadResponse?.digitalFileReference === 'string' ? uploadResponse.digitalFileReference : '',
  };
}

module.exports = { createVerifiedDigitalPreview, isDigitalPreviewRetrieved };
