export const MAX_REGISTRATION_IMAGE_BYTES = 5 * 1024 * 1024;

export function base64DataUriSizeBytes(value) {
  if (typeof value !== 'string') return 0;
  const separator = value.indexOf(',');
  if (separator < 0) return 0;
  const payload = value.slice(separator + 1);
  const padding = payload.endsWith('==') ? 2 : payload.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor(payload.length * 3 / 4) - padding);
}

export function isValidPhilippineMobile(value) {
  if (typeof value !== 'string') return false;
  return /^(?:09\d{9}|\+639\d{9})$/.test(value.trim().replace(/[\s()-]/g, ''));
}

export function isValidBirthdate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) return false;
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date()).reduce((result, part) => ({ ...result, [part.type]: part.value }), {});
  return value <= `${parts.year}-${parts.month}-${parts.day}`;
}

export function formatPhilippineDateTime(value) {
  if (!value || Number.isNaN(new Date(value).getTime())) return 'Not available';
  return `${new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))} PHT`;
}
