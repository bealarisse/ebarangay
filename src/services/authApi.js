import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as FileSystemLegacy from 'expo-file-system/legacy';
import { fetch as expoFetch } from 'expo/fetch';
import { base64DataUriSizeBytes, MAX_REGISTRATION_IMAGE_BYTES } from '../utils/validation';

const AUTH_API_PORT = Number(process.env.EXPO_PUBLIC_AUTH_API_PORT || 3000);
const AUTH_API_URL = process.env.EXPO_PUBLIC_AUTH_API_URL
  || `http://${Platform.OS === 'android' ? '10.0.2.2' : 'localhost'}:${AUTH_API_PORT}`;
const REGISTRATION_BODY_LIMIT_BYTES = 8 * 1024 * 1024;

function utf8ByteLength(value) {
  let bytes = 0;
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff && index + 1 < value.length
      && value.charCodeAt(index + 1) >= 0xdc00 && value.charCodeAt(index + 1) <= 0xdfff) {
      bytes += 4;
      index += 1;
    } else bytes += 3;
  }
  return bytes;
}

function imageDiagnostic(value) {
  if (typeof value !== 'string') return { attached: false, mime: null, bytes: 0, dataUriValid: false };
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]*={0,2})$/.exec(value);
  return {
    attached: true,
    mime: match?.[1] || null,
    bytes: base64DataUriSizeBytes(value),
    dataUriValid: Boolean(match && match[2].length % 4 === 0),
  };
}

function moduleForPath(path) {
  if (path.includes('document')) return 'document request service';
  if (path.includes('incident')) return 'incident report service';
  if (path.includes('announcement')) return 'announcement service';
  if (path.includes('event')) return 'community calendar service';
  if (path.includes('profile')) return 'profile service';
  if (path.includes('dashboard') || path.includes('activity')) return 'dashboard service';
  return 'account service';
}

function endpointErrorMessage(path) {
  if (path.includes('/events')) return 'Unable to complete the community calendar operation.';
  if (path.includes('announcement')) return 'Unable to complete the announcement operation.';
  if (path.includes('incident')) return 'Unable to complete the incident report operation.';
  if (path.includes('document')) return 'Unable to complete the document request operation.';
  if (path.startsWith('/auth')) return 'Unable to complete the account operation.';
  return 'Unable to complete this operation.';
}

function transportFailureKind(error) {
  const message = String(error?.message || error || '').toLowerCase();
  if (error?.name === 'AbortError' || error?.name === 'TimeoutError' || /timed? ?out|timeout|aborted/.test(message)) return 'timeout';
  if (error?.code === 'ECONNREFUSED' || /econnrefused|connectexception|failed to connect|connection refused/.test(message)) return 'connection-refused';
  return 'network-unreachable';
}

function transportFailureMessage(kind, service) {
  if (kind === 'timeout') return `The ${service} did not respond in time. Check that the local backend is running and try again.`;
  if (kind === 'connection-refused') return `The ${service} refused the connection. Check that the local backend is running on the configured port.`;
  return `Unable to connect to the ${service}. Check the API address, backend, and network connection, then try again.`;
}

async function request(path, { token, applicationStatusToken, nativeUriFileUpload = false, ...options } = {}) {
  let response;
  const isRegistration = path === '/auth/register';
  const method = options.method || 'GET';
  const isDocumentRequestSubmission = path === '/document-requests' && method === 'POST';
  const url = `${AUTH_API_URL}${path}`;
  const startedAt = Date.now();
  const isDocumentApi = path.includes('document');
  const isNativeUriFileUpload = nativeUriFileUpload && typeof FormData !== 'undefined' && options.body instanceof FormData;
  const bodyBytes = isRegistration && typeof options.body === 'string' ? utf8ByteLength(options.body) : null;
  if (isRegistration) {
    console.info('[registration-api] request-start', JSON.stringify({
      url,
      method,
      startedAt: new Date(startedAt).toISOString(),
      bodyBytes,
      bodyWithinBackendLimit: bodyBytes <= REGISTRATION_BODY_LIMIT_BYTES,
      contentType: options.body ? 'application/json' : null,
    }));
  }
  try {
    // React Native's native FormData encoder streams `{ uri, name, type }`
    // parts without reading them through expo-file-system's JS bytes() API.
    // Other FormData uploads use expo/fetch's Blob-compatible implementation.
    const headers = {
      Accept: 'application/json',
      ...(typeof options.body === 'string' ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(applicationStatusToken ? { 'X-Application-Status-Token': applicationStatusToken } : {}),
      ...options.headers,
    };
    if (isNativeUriFileUpload) {
      response = await new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open(method, url, true);
        Object.entries(headers).forEach(([name, value]) => xhr.setRequestHeader(name, value));
        xhr.onload = () => resolve({
          status: xhr.status,
          ok: xhr.status >= 200 && xhr.status < 300,
          json: async () => JSON.parse(xhr.responseText || '{}'),
        });
        xhr.onerror = () => reject(new Error(xhr.responseText || 'Native multipart request failed.'));
        xhr.ontimeout = () => reject(new Error('Native multipart request timed out.'));
        xhr.onabort = () => reject(new Error('Native multipart request was aborted.'));
        xhr.send(options.body);
      });
    } else {
      const fetchImpl = typeof FormData !== 'undefined' && options.body instanceof FormData ? expoFetch : fetch;
      response = await fetchImpl(url, { ...options, headers });
    }
    if (isRegistration) {
      console.info('[registration-api] response-received', JSON.stringify({
        url,
        method,
        startedAt: new Date(startedAt).toISOString(),
        durationMs: Date.now() - startedAt,
        status: response.status,
      }));
    }
    if (isDocumentApi && __DEV__) {
      console.info('[document-request-api] response-received', {
        url,
        method,
        durationMs: Date.now() - startedAt,
        status: response.status,
      });
    }
  } catch (error) {
    const uploadErrorText = String(error?.cause?.message || error?.message || '');
    if (isNativeUriFileUpload && /permission|file|bytes|uri|formdata|multipart|unsupported/i.test(uploadErrorText)) {
      console.error('[document-request-api] native multipart preparation failed', {
        url,
        method,
        errorName: error?.name || null,
        errorMessage: uploadErrorText,
      });
      const attachmentError = new Error('The payment proof could not be prepared for upload. Choose the image again.');
      attachmentError.category = 'attachment';
      attachmentError.cause = error;
      throw attachmentError;
    }
    const failureKind = transportFailureKind(error);
    if (isDocumentRequestSubmission && __DEV__) {
      console.error('[document-request-api] attachment/request upload transport failed', {
        url,
        method,
        responseReceived: false,
        durationMs: Date.now() - startedAt,
        failureKind,
        error: {
          name: error?.name || null,
          message: error?.message || String(error),
          code: error?.code || null,
          cause: error?.cause ? { name: error.cause.name || null, message: error.cause.message || String(error.cause), code: error.cause.code || null } : null,
        },
      });
    }
    if (isRegistration) {
      console.error('[registration-api] fetch-exception', JSON.stringify({
        url,
        method,
        startedAt: new Date(startedAt).toISOString(),
        durationMs: Date.now() - startedAt,
        responseReceived: false,
        exceptionName: error?.name || typeof error,
        exceptionMessage: error?.message || String(error),
      }));
    }
    console.error(`[auth-api] ${failureKind}: ${method} ${url} failed before an HTTP response was received.`, {
      durationMs: Date.now() - startedAt,
      name: error?.name || null,
      message: error?.message || String(error),
      code: error?.code || null,
      cause: error?.cause ? { name: error.cause.name || null, message: error.cause.message || String(error.cause), code: error.cause.code || null } : null,
    });
    const networkError = new Error(transportFailureMessage(failureKind, moduleForPath(path)));
    networkError.category = 'network';
    networkError.code = failureKind;
    throw networkError;
  }

  if (response.status === 204) return null;
  const data = await response.json().catch(() => ({}));
  if (isDocumentRequestSubmission && __DEV__) {
    console.info('[document-request-api] backend upload response', {
      status: response.status,
      ok: response.ok,
      requestId: data.id ?? null,
      reference: data.reference ?? null,
      statusValue: data.status ?? null,
      error: data.error ?? null,
      errorCode: data.code ?? null,
      validationErrors: data.validationErrors ?? null,
    });
  }
  if (!response.ok) {
    const isAuthError = response.status === 401 || response.status === 403;
    const isAttachmentError = ['DOCUMENT_REQUEST_BODY_INVALID', 'DOCUMENT_REQUEST_ATTACHMENTS_INVALID', 'DOCUMENT_REQUEST_TOO_LARGE'].includes(data.code);
    const category = isAuthError ? 'authentication' : (isAttachmentError ? 'attachment' : (response.status >= 500 ? 'server' : 'validation'));
    console.warn(`[auth-api] ${method} ${url} returned HTTP ${response.status}.`, {
      category,
      code: data.code || null,
      message: data.error || null,
      validationErrors: data.validationErrors || null,
      durationMs: Date.now() - startedAt,
    });
    const error = new Error(data.error || endpointErrorMessage(path));
    error.status = response.status;
    error.category = category;
    error.code = data.code || null;
    error.validationErrors = Array.isArray(data.validationErrors) ? data.validationErrors : [];
    error.verificationStatus = data.verificationStatus;
    error.rejectionReason = data.rejectionReason;
    error.activationRequired = data.activationRequired;
    throw error;
  }
  return data;
}

export function signIn(email, password) {
  return request('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
}

export function submitIncidentReport(token, report) {
  return request('/incidents', { method: 'POST', token, body: JSON.stringify(report) });
}

export function listIncidentReports(token) {
  return request('/admin/incidents', { method: 'GET', token });
}

export function listResidentIncidentReports(token) {
  return request('/incidents', { method: 'GET', token });
}

export function updateAdminIncidentReport(token, incidentId, updates) {
  return request(`/admin/incidents/${incidentId}`, { method: 'PATCH', token, body: JSON.stringify(updates) });
}

export async function getIncidentAttachment(token, incidentId, admin = false) {
  const path = admin ? `/admin/incidents/${incidentId}/attachment` : `/incidents/${incidentId}/attachment`;
  let response;
  try {
    response = await fetch(`${AUTH_API_URL}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  } catch {
    throw new Error('Unable to connect to the incident report service.');
  }
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || 'Unable to load the incident photo.');
  }
  const data = await response.arrayBuffer();
  const bytes = new Uint8Array(data);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  const mime = response.headers.get('Content-Type') || 'image/jpeg';
  return `data:${mime};base64,${btoa(binary)}`;
}

export function submitDocumentRequest(token, documentRequest) {
  const attachments = Array.isArray(documentRequest.attachments) ? documentRequest.attachments : [];
  if (__DEV__) {
    console.info('[document-request-api] submission payload summary', {
      mode: attachments.some((attachment) => typeof attachment.uri === 'string') ? 'multipart' : 'json',
      fields: {
        documentType: typeof documentRequest.document === 'string' ? documentRequest.document : null,
        residentNamePresent: typeof documentRequest.residentName === 'string' && Boolean(documentRequest.residentName.trim()),
        mobilePresent: typeof documentRequest.mobile === 'string' && Boolean(documentRequest.mobile.trim()),
        addressPresent: typeof documentRequest.address === 'string' && Boolean(documentRequest.address.trim()),
        purposePresent: typeof documentRequest.purpose === 'string' && Boolean(documentRequest.purpose.trim()),
        digitalCopyType: typeof documentRequest.digitalCopy,
      },
      attachments: attachments.map((attachment) => ({
        requirementId: Number.isSafeInteger(attachment.requirementId) ? attachment.requirementId : null,
        requirementIdType: typeof attachment.requirementId,
        requirementIdPresent: Number.isSafeInteger(attachment.requirementId),
        mimeType: attachment.mimeType || null,
        sizeBytes: Number.isFinite(attachment.size) ? attachment.size : null,
        uriPresent: typeof attachment.uri === 'string',
        base64Present: typeof attachment.data === 'string',
      })),
    });
  }
  if (!attachments.some((attachment) => typeof attachment.uri === 'string')) {
    return request('/document-requests', { method: 'POST', token, body: JSON.stringify(documentRequest) });
  }

  const { attachments: _attachments, ...requestFields } = documentRequest;
  const formData = new FormData();
  formData.append('request', JSON.stringify(requestFields));
  formData.append('attachmentMetadata', JSON.stringify(attachments.map(({ requirementId, name, mimeType }) => ({ requirementId, name, mimeType }))));
  for (const attachment of attachments) {
    if (typeof attachment.uri !== 'string') throw new Error('An attachment is missing its local file URI. Select it again.');
    try {
      const file = new File(attachment.uri);
      if (!file.exists) throw new Error('The selected file is no longer available. Choose it again.');
      if (file.size > 5 * 1024 * 1024) throw new Error('The selected file exceeds the 5 MB limit.');
      // Pass the SDK File object, not the legacy React Native pseudo-file object.
      // The filename argument preserves the resident's original selected name.
      formData.append(`attachment_${attachment.requirementId}`, file, attachment.name);
    } catch (cause) {
      console.error('[document-request-api] attachment preparation failed', {
        requirementId: Number.isSafeInteger(attachment.requirementId) ? attachment.requirementId : null,
        mimeType: attachment.mimeType || null,
        errorName: cause?.name || null,
        errorMessage: cause?.message || String(cause),
      });
      const error = new Error(cause?.message || 'The selected attachment could not be prepared for upload.');
      error.category = 'attachment';
      error.cause = cause;
      throw error;
    }
  }
  return request('/document-requests', { method: 'POST', token, body: formData });
}

export function listDocumentRequests(token) {
  return request('/document-requests', { method: 'GET', token });
}

export function getDocumentRequestNotificationCount(token) {
  return request('/document-request-notifications', { method: 'GET', token });
}

export function listAdminDocumentRequestNotifications(token) {
  return request('/admin/document-request-notifications', { method: 'GET', token });
}

export function markAdminDocumentRequestNotificationsRead(token) {
  return request('/admin/document-request-notifications/read', { method: 'POST', token, body: JSON.stringify({}) });
}

export function listAdminDocumentRequests(token) {
  return request('/admin/document-requests', { method: 'GET', token });
}

export function getDocumentPaymentMethods(token) {
  return request('/document-payment-methods', { method: 'GET', token });
}

export function updateAdminDocumentPaymentMethods(token, methods) {
  return request('/admin/document-payment-methods', { method: 'PATCH', token, body: JSON.stringify({ methods }) });
}

export async function submitDocumentPayment(token, requestId, payment) {
  if (typeof payment.proofUri === 'string' && payment.proofUri) {
    const formData = new FormData();
    const nativeUriFileUpload = Platform.OS !== 'web';
    formData.append('request', JSON.stringify({ method:payment.method, referenceNumber:payment.referenceNumber }));
    formData.append('attachmentMetadata', JSON.stringify([{ requirementId:0, name:payment.proofName, mimeType:payment.proofMimeType }]));
    try {
      const mimeType = String(payment.proofMimeType || '').toLowerCase();
      if (!['image/jpeg', 'image/png'].includes(mimeType)) throw new Error('Choose a JPG or PNG proof image.');
      const sourceFile = new File(payment.proofUri);
      const proofSize = sourceFile.size;
      if (!proofSize || proofSize > 5 * 1024 * 1024) {
        throw new Error('Payment proof must be larger than 0 bytes and no larger than 5 MB.');
      }
      const safeName = String(payment.proofName || (mimeType === 'image/png' ? 'payment-proof.png' : 'payment-proof.jpg')).replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 100);
      if (payment.proofSize && payment.proofSize !== proofSize) throw new Error('The selected payment proof size changed. Choose it again.');
      if (nativeUriFileUpload) {
        formData.append('attachment_0', { uri: payment.proofUri, name: safeName, type: mimeType });
      } else {
        formData.append('attachment_0', sourceFile, safeName);
      }
      console.info('[document-request-api] payment-proof-multipart-appended', {
        requestId,
        byteLength: proofSize,
        fileSize: sourceFile.size,
        mimeType,
        fieldName: 'attachment_0',
        fileName: safeName,
      });
    } catch (cause) {
      if (cause instanceof Error && /Payment proof must/.test(cause.message)) throw cause;
      console.error('[document-request-api] payment proof preparation failed', {
        requestId,
        uriScheme: payment.proofUri.split(':', 1)[0] || null,
        errorName: cause?.name || null,
        errorMessage: cause?.message || String(cause),
      });
      const error = new Error(cause?.message || 'The selected payment proof could not be prepared. Choose it again.');
      error.category = 'attachment';
      error.cause = cause;
      throw error;
    }
    try {
      console.info('[document-request-api] payment-proof-request-sending', { requestId, fieldName: 'attachment_0' });
      const result = await request(`/document-requests/${requestId}/payments`, { method:'POST', token, body:formData, nativeUriFileUpload });
      console.info('[document-request-api] payment-proof-request-accepted', { requestId, status: result?.payment?.status || null, paymentRecordId: result?.payment?.id || null, proofName: result?.payment?.proofName || null, proofMimeType: result?.payment?.proofMimeType || null });
      return result;
    } catch (error) {
      if (error?.category === 'network' && /permission|file|bytes|uri/i.test(String(error?.cause?.message || error?.message || ''))) {
        const fileError = new Error('The selected payment proof could not be accessed. Choose the image again.');
        fileError.category = 'attachment';
        fileError.cause = error.cause || error;
        throw fileError;
      }
      throw error;
    }
  }
  return request(`/document-requests/${requestId}/payments`, { method: 'POST', token, body: JSON.stringify(payment) });
}

export function reviewDocumentPayment(token, requestId, paymentId, status, reason = '') {
  return request(`/admin/document-requests/${requestId}/payments/${paymentId}/review`, { method: 'POST', token, body: JSON.stringify({ status, reason }) });
}

export async function getAdminDocumentPaymentProof(token, requestId, paymentId) {
  let response;
  try {
    response = await fetch(`${AUTH_API_URL}/admin/document-requests/${requestId}/payments/${paymentId}/proof`, {
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch { throw new Error('Unable to connect to the document request service.'); }
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || 'Unable to load payment proof.');
  }
  const mime = (response.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
  const extension = { 'image/jpeg': 'jpg', 'image/png': 'png' }[mime];
  if (!extension) throw new Error('Payment proof has an unsupported file type.');
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (!bytes.length || bytes.length > 5 * 1024 * 1024) throw new Error('Payment proof is empty or exceeds the 5 MB limit.');
  const disposition = response.headers.get('Content-Disposition') || '';
  const originalName = /filename="?([^";]+)"?/i.exec(disposition)?.[1] || `payment-proof-${paymentId}.${extension}`;
  const name = originalName.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 100);
  if (Platform.OS === 'web') {
    let binary = '';
    for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
    return { uri: `data:${mime};base64,${btoa(binary)}`, name, mime, size: bytes.length };
  }
  const file = new File(Paths.cache, 'document-payment-proofs', name);
  await file.create({ intermediates: true, overwrite: true });
  await file.write(bytes);
  return { uri: file.uri, name, mime };
}

export function updateAdminDocumentProcessingStatus(token, requestId, status) {
  return request(`/admin/document-requests/${requestId}/processing`, { method: 'POST', token, body: JSON.stringify({ status }) });
}

export async function getAdminDocumentRequestAttachment(token, requestId, attachmentId) {
  let response;
  try {
    response = await fetch(`${AUTH_API_URL}/admin/document-requests/${requestId}/attachments/${attachmentId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    throw new Error('Unable to connect to the document request service.');
  }
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || 'Unable to load this attachment.');
  }
  const mime = (response.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
  const extension = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[mime];
  if (!extension) throw new Error('The attachment uses an unsupported file type.');
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (!bytes.length || bytes.length > 25 * 1024 * 1024) throw new Error('The attachment is empty or exceeds the 25 MB limit.');
  const disposition = response.headers.get('Content-Disposition') || '';
  const originalName = /filename="?([^";]+)"?/i.exec(disposition)?.[1] || `attachment-${attachmentId}.${extension}`;
  const name = originalName.replace(/[^A-Za-z0-9._-]/g, '_').replace(/\.{2,}/g, '.').slice(0, 100);
  if (Platform.OS === 'web') {
    let binary = '';
    const chunkSize = 0x8000;
    for (let index = 0; index < bytes.length; index += chunkSize) binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
    return { uri: `data:${mime};base64,${btoa(binary)}`, name, mime };
  }
  const file = new File(Paths.cache, 'document-request-attachments', name);
  await file.create({ intermediates: true, overwrite: true });
  await file.write(bytes);
  if (!file.exists || !file.size) throw new Error('The attachment could not be saved to this device.');
  return { uri: file.uri, name, mime };
}

export function updateAdminDocumentRequestStatus(token, requestId, status, reason = '') {
  return request(`/admin/document-requests/${requestId}/status`, { method: 'POST', token, body: JSON.stringify({ status, reason }) });
}

export function confirmDocumentCashPayment(token, requestId) {
  return request(`/admin/document-requests/${requestId}/confirm-cash-payment`, { method: 'POST', token, body: JSON.stringify({}) });
}

export function uploadDigitalDocument(token, requestId, document) {
  return request(`/admin/document-requests/${requestId}/digital-copy`, { method: 'POST', token, body: JSON.stringify(document) });
}

export function deleteAdminDigitalDocument(token, requestId) {
  return request(`/admin/document-requests/${requestId}/digital-copy`, { method: 'DELETE', token });
}

export function getAdminDigitalCopy(token, requestId) {
  return downloadDigitalDocument(token, requestId, true);
}

export async function downloadDigitalDocument(token, requestId, admin = false) {
  const path = admin ? `/admin/document-requests/${requestId}/digital-copy/download` : `/document-requests/${requestId}/digital-copy`;
  let response;
  try { response = await fetch(`${AUTH_API_URL}${path}`, { headers: { Authorization: `Bearer ${token}` } }); }
  catch { throw new Error('Unable to connect to the document service.'); }
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || 'Unable to download the digital document.');
  }
  const mime = (response.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
  const allowedExtensions = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
  if (!Object.prototype.hasOwnProperty.call(allowedExtensions, mime)) {
    throw new Error('The document service returned an unsupported file type.');
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (!bytes.length) throw new Error('The downloaded document is empty or invalid.');
  if (bytes.length > 25 * 1024 * 1024) throw new Error('The digital document exceeds the 25 MiB download limit.');
  const hasSignature = mime === 'application/pdf'
    ? bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d
    : mime === 'image/jpeg'
      ? bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
      : mime === 'image/png'
        ? bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
        : bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
          && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
  if (!hasSignature) throw new Error('The downloaded document is invalid or does not match its file type.');
  const extension = allowedExtensions[mime];
  let binary = '';
  const disposition = response.headers.get('Content-Disposition') || '';
  const rawName = /filename="?([^";]+)"?/i.exec(disposition)?.[1] || `document-${requestId}.${extension}`;
  const name = rawName.replace(/[^A-Za-z0-9._-]/g, '_').replace(/\.{2,}/g, '.').slice(0, 100);
  if (Platform.OS === 'web') {
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    return { uri: `data:${mime};base64,${btoa(binary)}`, name, mime };
  }
  const file = new File(Paths.cache, 'digital-copies', name);
  await file.create({ intermediates: true, overwrite: true });
  await file.write(bytes);
  if (!file.exists || !file.size) throw new Error('The document could not be saved to this device.');
  return { uri: file.uri, name, mime, size: file.size };
}

export async function saveDocumentToAndroidDownloads(file) {
  if (Platform.OS !== 'android') return false;
  const { StorageAccessFramework } = FileSystemLegacy;
  const suggestedDirectory = StorageAccessFramework.getUriForDirectoryInRoot('Download');
  const permission = await StorageAccessFramework.requestDirectoryPermissionsAsync(suggestedDirectory);
  if (!permission.granted) throw new Error('Choose the Downloads folder to save this file.');
  const nameWithoutExtension = file.name.replace(/\.[^.]+$/, '');
  const savedUri = await StorageAccessFramework.createFileAsync(permission.directoryUri, nameWithoutExtension, file.mime);
  const base64 = await FileSystemLegacy.readAsStringAsync(file.uri, { encoding: 'base64' });
  await FileSystemLegacy.writeAsStringAsync(savedUri, base64, { encoding: 'base64' });
  const savedFile = await FileSystemLegacy.getInfoAsync(savedUri);
  if (!savedFile.exists || !savedFile.size) throw new Error('The file could not be verified in Downloads.');
  return true;
}

export function getDocumentRequestReceipt(token, requestId, admin = false) {
  const path = admin ? `/admin/document-requests/${requestId}/receipt` : `/document-requests/${requestId}/receipt`;
  return request(path, { method: 'GET', token });
}

export async function downloadDocumentRequestReceipt(token, requestId, admin = false) {
  const path = admin ? `/admin/document-requests/${requestId}/receipt.pdf` : `/document-requests/${requestId}/receipt.pdf`;
  let response;
  try {
    response = await fetch(`${AUTH_API_URL}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  } catch {
    throw new Error('Unable to connect to the document request service.');
  }
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || 'Unable to download the official receipt.');
  }
  const mime = (response.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
  if (mime !== 'application/pdf') throw new Error('The receipt service returned an unsupported file type.');
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length < 8 || bytes[0] !== 0x25 || bytes[1] !== 0x50 || bytes[2] !== 0x44 || bytes[3] !== 0x46 || bytes[4] !== 0x2d) {
    throw new Error('The official receipt file is empty or invalid.');
  }
  const disposition = response.headers.get('Content-Disposition') || '';
  const name = (/filename="?([^";]+)"?/i.exec(disposition)?.[1] || `receipt-${requestId}.pdf`).replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 100);
  if (Platform.OS === 'web') {
    let binary = '';
    for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
    return { uri: `data:${mime};base64,${btoa(binary)}`, name, mime };
  }
  const file = new File(Paths.cache, 'document-request-receipts', name);
  await file.create({ intermediates: true, overwrite: true });
  await file.write(bytes);
  if (!file.exists || !file.size) throw new Error('The official receipt could not be saved to this device.');
  return { uri: file.uri, name, mime };
}

export function registerResident(application) {
  const imageBytes = base64DataUriSizeBytes(application.idImage) + base64DataUriSizeBytes(application.residencyImage);
  const idImage = imageDiagnostic(application.idImage);
  const residencyImage = imageDiagnostic(application.residencyImage);
  const body = JSON.stringify(application);
  const bodyBytes = utf8ByteLength(body);
  console.info('[registration-api] payload-summary', JSON.stringify({
    idImage,
    residencyImage,
    combinedImageBytes: imageBytes,
    bodyBytes,
    bodyWithinBackendLimit: bodyBytes <= REGISTRATION_BODY_LIMIT_BYTES,
    jsHeapBytes: globalThis.performance?.memory?.usedJSHeapSize ?? null,
  }));
  if (imageBytes > MAX_REGISTRATION_IMAGE_BYTES) {
    throw new Error('Your ID image and proof of residency must total no more than 5 MiB. Resize or remove an image before submitting.');
  }
  return request('/auth/register', { method: 'POST', body });
}

export function getRegistrationApplicationStatus(applicationId, statusToken) {
  return request(`/auth/applications/${encodeURIComponent(applicationId)}/status`, { method: 'GET', applicationStatusToken: statusToken });
}

export function issueResidentActivationToken(applicationId, statusToken) {
  return request(`/auth/applications/${encodeURIComponent(applicationId)}/activation-token`, { method: 'POST', applicationStatusToken: statusToken, body: JSON.stringify({}) });
}

export function activateResidentAccount(applicationId, activationToken, password) {
  return request(`/auth/applications/${encodeURIComponent(applicationId)}/activate`, { method: 'POST', body: JSON.stringify({ activationToken, password }) });
}

export function listResidentApplications(token, { status = 'all', q = '', sort = 'submitted_desc', page = 1, limit = 20 } = {}) {
  const params = new URLSearchParams({ status, q, sort, page: String(page), limit: String(limit) });
  return request(`/admin/residents?${params.toString()}`, { method: 'GET', token });
}

export function getResidentApplication(token, applicationId) {
  return request(`/admin/residents/${encodeURIComponent(applicationId)}`, { method: 'GET', token });
}

export function reviewResidentApplication(token, residentId, action, reason = '') {
  return request(`/admin/residents/${residentId}/${action}`, { method: 'POST', token, body: JSON.stringify({ reason }) });
}

export async function getResidentDocument(token, residentId, kind) {
  let response;
  try {
    response = await fetch(`${AUTH_API_URL}/admin/residents/${residentId}/${kind}`, { headers: { Authorization: `Bearer ${token}` } });
  } catch { throw new Error('Unable to connect to the verification service.'); }
  if (!response.ok) throw new Error('Unable to load this verification document.');
  const data = await response.arrayBuffer();
  const bytes = new Uint8Array(data);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  const mime = response.headers.get('Content-Type') || 'image/jpeg';
  return `data:${mime};base64,${btoa(binary)}`;
}

export function getAdminDashboardSummary(token) { return request('/admin/dashboard/summary', { method: 'GET', token }); }
export function listAdminActivity(token, limit) { return request(`/admin/activity${limit ? `?limit=${encodeURIComponent(limit)}` : ''}`, { method: 'GET', token }); }
export function getAdminActivity(token, activityId) { return request(`/admin/activity/${activityId}`, { method: 'GET', token }); }
export function getDocumentCatalog(token) { return request('/document-catalog', { method: 'GET', token }); }

export function getResidentProfile(token) { return request('/resident/profile', { method: 'GET', token }); }
export function updateResidentProfile(token, updates) { return request('/resident/profile', { method: 'PATCH', token, body: JSON.stringify(updates) }); }
export function recoverPassword(credentials) { return request('/auth/forgot-password', { method: 'POST', body: JSON.stringify(credentials) }); }

export function listAnnouncements() { return request('/announcements', { method: 'GET' }); }
export function listAdminAnnouncements(token) { return request('/admin/announcements', { method: 'GET', token }); }
export function createAdminAnnouncement(token, announcement) { return request('/admin/announcements', { method: 'POST', token, body: JSON.stringify(announcement) }); }
export function updateAdminAnnouncement(token, id, announcement) { return request(`/admin/announcements/${id}`, { method: 'PATCH', token, body: JSON.stringify(announcement) }); }
export function setAdminAnnouncementStatus(token, id, status) { return request(`/admin/announcements/${id}/status`, { method: 'POST', token, body: JSON.stringify({ status }) }); }
export function deleteAdminAnnouncement(token, id) { return request(`/admin/announcements/${id}`, { method: 'DELETE', token }); }
export function listCommunityEvents() { return request('/events', { method: 'GET' }); }
export function listAdminCommunityEvents(token) { return request('/admin/events', { method: 'GET', token }); }
export function createAdminCommunityEvent(token, event) {
  // Creation always lets SQLite assign the primary key, even if a caller
  // accidentally passes an event object that was previously loaded for edit.
  const { id, ...newEvent } = event;
  return request('/admin/events', { method: 'POST', token, body: JSON.stringify(newEvent) });
}
export function updateAdminCommunityEvent(token, id, event) { return request(`/admin/events/${id}`, { method: 'PATCH', token, body: JSON.stringify(event) }); }
export function deleteAdminCommunityEvent(token, id) { return request(`/admin/events/${id}`, { method: 'DELETE', token }); }

export function listEmergencyContacts() { return request('/emergency-contacts', { method: 'GET' }); }
export function listAdminEmergencyContacts(token) { return request('/admin/emergency-contacts', { method: 'GET', token }); }
export function createAdminEmergencyContact(token, contact) { return request('/admin/emergency-contacts', { method: 'POST', token, body: JSON.stringify(contact) }); }
export function updateAdminEmergencyContact(token, id, updates) { return request(`/admin/emergency-contacts/${id}`, { method: 'PATCH', token, body: JSON.stringify(updates) }); }
export function verifyAdminEmergencyContact(token, id) { return request(`/admin/emergency-contacts/${id}/verify`, { method: 'POST', token, body: JSON.stringify({}) }); }

export function signOut(token) {
  return request('/auth/logout', { method: 'POST', token });
}
