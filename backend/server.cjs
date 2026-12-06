const { createServer } = require('node:http');
const { DatabaseSync } = require('node:sqlite');
const {
  createHash,
  randomBytes,
  scrypt,
  timingSafeEqual,
} = require('node:crypto');
const { promisify } = require('node:util');
const { inflateSync } = require('node:zlib');
const { mkdirSync, writeFileSync, readFileSync, unlinkSync, existsSync, chmodSync, readdirSync, lstatSync, realpathSync, openSync, closeSync, fstatSync, constants } = require('node:fs');
const { dirname, resolve, isAbsolute, relative, sep } = require('node:path');

const scryptAsync = promisify(scrypt);
const PORT = Number(process.env.PORT || 3000);
const API_BUILD = 'digital-copy-persistence-v2';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';
let DB_PATH = resolve(process.env.AUTH_DB_PATH || `${__dirname}/data/auth.sqlite`);
let PRIVATE_UPLOAD_DIR = resolve(process.env.AUTH_UPLOAD_DIR || `${dirname(DB_PATH)}/private-ids`);
const APP_ROOT = resolve(__dirname, '..');
const configuredOrigins = process.env.AUTH_ALLOWED_ORIGINS || process.env.AUTH_ALLOWED_ORIGIN || '';
const ALLOWED_ORIGINS = new Set((configuredOrigins || (IS_PRODUCTION ? '' : 'http://localhost:19006,http://127.0.0.1:19006,http://localhost:8081,http://127.0.0.1:8081'))
  .split(',').map((origin) => origin.trim()).filter(Boolean));
const TRUSTED_PROXY_IPS = new Set((process.env.AUTH_TRUSTED_PROXY_IPS || '').split(',').map((ip) => ip.trim()).filter(Boolean));
const DEMO_ACCOUNTS_ENABLED = !IS_PRODUCTION && process.env.AUTH_DEMO_ACCOUNTS !== 'false';
const DEMO_ACCOUNTS = [
  { email: process.env.DEMO_RESIDENT_EMAIL || 'resident@gmail.com', password: process.env.DEMO_RESIDENT_PASSWORD || 'resident123', role: 'resident' },
  { email: process.env.DEMO_ADMIN_EMAIL || 'admin@gmail.com', password: process.env.DEMO_ADMIN_PASSWORD || 'admin123', role: 'admin' },
];
const DOCUMENT_PAYMENT_METHODS = ['GCash', 'Maya'];

function inspectStoragePath(path, label, expectedType, serviceUid, allowMissing = false) {
  let info;
  try {
    info = lstatSync(path);
  } catch (error) {
    if (allowMissing && error.code === 'ENOENT') return false;
    throw new Error(`Production storage check failed for ${label}: cannot inspect the configured path (${error.code || 'filesystem error'}).`);
  }
  if (info.isSymbolicLink()) throw new Error(`Production storage check failed for ${label}: symbolic links are not allowed.`);
  if (expectedType === 'directory' && !info.isDirectory()) throw new Error(`Production storage check failed for ${label}: expected a directory.`);
  if (expectedType === 'file' && !info.isFile()) throw new Error(`Production storage check failed for ${label}: expected a regular file.`);
  if (info.uid !== serviceUid) throw new Error(`Production storage check failed for ${label}: owner UID ${info.uid} does not match backend service UID ${serviceUid}.`);
  const mode = info.mode & 0o777;
  const requiredOwnerMode = expectedType === 'directory' ? 0o700 : 0o600;
  if ((mode & 0o077) !== 0) throw new Error(`Production storage check failed for ${label}: group or other permissions are enabled (mode ${mode.toString(8)}).`);
  if ((mode & requiredOwnerMode) !== requiredOwnerMode || (expectedType === 'file' && (mode & 0o111) !== 0)) {
    throw new Error(`Production storage check failed for ${label}: owner permissions must be ${expectedType === 'directory' ? 'at least 0700' : 'read/write only (0600)'}.`);
  }
  return true;
}

function assertOutsideApplicationDirectory(path, label, applicationRoot) {
  let canonicalPath;
  try {
    canonicalPath = realpathSync(path);
  } catch (error) {
    throw new Error(`Production storage check failed for ${label}: cannot resolve the configured directory (${error.code || 'filesystem error'}).`);
  }
  const pathRelative = relative(applicationRoot, canonicalPath);
  if (pathRelative === '' || (!pathRelative.startsWith(`..${sep}`) && pathRelative !== '..')) {
    throw new Error(`Production storage check failed for ${label}: resolved path must be outside the application directory.`);
  }
}

function isPathWithinDirectory(directory, path) {
  const pathRelative = relative(directory, path);
  return pathRelative === '' || (pathRelative !== '..' && !pathRelative.startsWith(`..${sep}`) && !isAbsolute(pathRelative));
}

function resolvePrivateUploadPath(name) {
  if (typeof name !== 'string' || !name || name === '.' || name === '..' || /[\\/]/.test(name)) return null;
  const candidate = resolve(PRIVATE_UPLOAD_DIR, name);
  if (!isPathWithinDirectory(PRIVATE_UPLOAD_DIR, candidate)) return null;
  try {
    const entry = lstatSync(candidate);
    if (!entry.isFile() || entry.isSymbolicLink()) return null;
    const canonicalPath = realpathSync(candidate);
    return isPathWithinDirectory(PRIVATE_UPLOAD_DIR, canonicalPath) ? canonicalPath : null;
  } catch {
    return null;
  }
}

function readPrivateUpload(name) {
  const path = resolvePrivateUploadPath(name);
  if (!path) return null;
  let descriptor;
  try {
    descriptor = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
    if (!fstatSync(descriptor).isFile()) return null;
    return readFileSync(descriptor);
  } catch {
    return null;
  } finally {
    if (descriptor !== undefined) closeSync(descriptor);
  }
}

function getDigitalDocumentMime(record) {
  if (['application/pdf','image/jpeg','image/png','image/webp'].includes(record?.digital_file_mime_type)) return record.digital_file_mime_type;
  const extension = (record?.digital_file_name || '').split('.').pop().toLowerCase();
  return extension === 'pdf' ? 'application/pdf'
    : ['jpg','jpeg'].includes(extension) ? 'image/jpeg'
      : extension === 'png' ? 'image/png'
        : extension === 'webp' ? 'image/webp' : '';
}

function readValidDigitalUpload(record) {
  const bytes = readPrivateUpload(record?.digital_file);
  if (!bytes?.length || bytes.length > 5 * 1024 * 1024) return null;
  const mime = getDigitalDocumentMime(record);
  const valid = mime === 'application/pdf'
    ? bytes.subarray(0,5).toString('ascii') === '%PDF-'
    : mime === 'image/jpeg'
      ? bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
      : mime === 'image/png'
        ? bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
        : mime === 'image/webp'
          ? bytes.subarray(0,4).toString('ascii') === 'RIFF' && bytes.subarray(8,12).toString('ascii') === 'WEBP'
          : false;
  return valid ? bytes : null;
}

function acquireDatabaseInstanceLock() {
  const lockPath = `${DB_PATH}.instance-lock.sqlite`;
  let existingLock;
  try {
    existingLock = lstatSync(lockPath);
  } catch (error) {
    if (error.code !== 'ENOENT') throw new Error(`Cannot inspect the SQLite instance lock (${error.code || 'storage error'}).`);
  }
  if (existingLock && (existingLock.isSymbolicLink() || !existingLock.isFile())) {
    throw new Error('SQLite instance lock path must be a regular file, not a symbolic link or directory.');
  }
  if (IS_PRODUCTION) {
    inspectStoragePath(lockPath, 'database instance lock file', 'file', process.getuid(), true);
    inspectStoragePath(`${lockPath}-journal`, 'database instance lock journal', 'file', process.getuid(), true);
  }

  let lockDatabase;
  try {
    // SQLite holds this OS-backed exclusive lock until the connection closes.
    // The lock is released by the OS after a crash, so no stale marker cleanup
    // or PID-reuse heuristics are needed.
    lockDatabase = new DatabaseSync(lockPath);
    lockDatabase.exec('PRAGMA busy_timeout = 0; BEGIN EXCLUSIVE;');
    if (IS_PRODUCTION) {
      inspectStoragePath(lockPath, 'database instance lock file', 'file', process.getuid());
    }
    return lockDatabase;
  } catch (error) {
    try { lockDatabase?.close(); } catch {}
    if (/busy|locked/i.test(error.message || '')) {
      throw new Error('Another backend instance is already using this SQLite database. Stop it before starting another instance.');
    }
    throw new Error(`Unable to acquire the SQLite instance lock (${error.code || 'storage error'}).`);
  }
}

function decodeMountInfoPath(value) {
  return value.replace(/\\([0-7]{3})/g, (_, octal) => String.fromCharCode(Number.parseInt(octal, 8)));
}

function readProductionMountInfo() {
  let contents;
  try {
    contents = readFileSync('/proc/self/mountinfo', 'utf8');
  } catch (error) {
    throw new Error(`Production storage mount check failed: /proc/self/mountinfo is unavailable (${error.code || 'filesystem error'}); expose reliable mount information or block startup with a platform-level mount preflight.`);
  }
  const mounts = new Map();
  for (const line of contents.split('\n')) {
    const separator = line.indexOf(' - ');
    if (separator < 0) continue;
    const mountFields = line.slice(0, separator).split(' ');
    const filesystemFields = line.slice(separator + 3).split(' ');
    if (mountFields.length < 5 || filesystemFields.length < 2) continue;
    mounts.set(decodeMountInfoPath(mountFields[4]), decodeMountInfoPath(filesystemFields[1]));
  }
  if (!mounts.size) throw new Error('Production storage mount check failed: mount information is empty or invalid; refusing to start.');
  return mounts;
}

function assertStorageUsesExpectedMount(label, expectedMountPath, storagePath, mounts) {
  if (!expectedMountPath || !isAbsolute(expectedMountPath)) {
    throw new Error(`Production requires an absolute expected mount path for ${label}; configure ${label === 'database' ? 'AUTH_DB_MOUNT_POINT' : 'AUTH_UPLOAD_MOUNT_POINT'}.`);
  }
  let expectedMount;
  let resolvedStorage;
  try {
    expectedMount = realpathSync(resolve(expectedMountPath));
    resolvedStorage = realpathSync(storagePath);
  } catch (error) {
    throw new Error(`Production storage mount check failed for ${label}: expected mount or storage path cannot be resolved (${error.code || 'filesystem error'}).`);
  }
  if (expectedMount === sep) throw new Error(`Production storage mount check failed for ${label}: the filesystem root cannot be used as a durable storage mount.`);
  if (!mounts.has(expectedMount)) {
    throw new Error(`Production storage mount check failed for ${label}: expected mount point ${expectedMount} is not mounted in this process.`);
  }
  if (!isPathWithinDirectory(expectedMount, resolvedStorage)) {
    throw new Error(`Production storage mount check failed for ${label}: configured storage path is outside expected mount ${expectedMount}.`);
  }
  let actualMount = null;
  for (const mountPoint of mounts.keys()) {
    const containsStorage = isPathWithinDirectory(mountPoint, resolvedStorage);
    if (containsStorage && (!actualMount || mountPoint.length > actualMount.length)) actualMount = mountPoint;
  }
  if (actualMount !== expectedMount) {
    throw new Error(`Production storage mount check failed for ${label}: configured path resolves to mount ${actualMount || 'unknown'}, expected ${expectedMount}.`);
  }
}

if (IS_PRODUCTION) {
  if (!process.env.AUTH_DB_PATH || !process.env.AUTH_UPLOAD_DIR || !isAbsolute(process.env.AUTH_DB_PATH) || !isAbsolute(process.env.AUTH_UPLOAD_DIR)) {
    throw new Error('Production requires absolute AUTH_DB_PATH and AUTH_UPLOAD_DIR paths on durable protected storage.');
  }
  if (!process.env.AUTH_DB_MOUNT_POINT || !process.env.AUTH_UPLOAD_MOUNT_POINT) {
    throw new Error('Production requires AUTH_DB_MOUNT_POINT and AUTH_UPLOAD_MOUNT_POINT to identify the mounted volumes containing database and upload storage.');
  }
  if (!ALLOWED_ORIGINS.size || [...ALLOWED_ORIGINS].some((origin) => origin === '*' || !/^https:\/\//i.test(origin))) {
    throw new Error('Production requires AUTH_ALLOWED_ORIGINS with one or more explicit HTTPS origins.');
  }
  if (!TRUSTED_PROXY_IPS.size) throw new Error('Production requires AUTH_TRUSTED_PROXY_IPS for the HTTPS-terminating reverse proxy.');
  const dbRelative = relative(APP_ROOT, DB_PATH);
  const uploadsRelative = relative(APP_ROOT, PRIVATE_UPLOAD_DIR);
  if (!dbRelative.startsWith(`..${sep}`) && dbRelative !== '..') throw new Error('Production AUTH_DB_PATH must be outside the application directory.');
  if (!uploadsRelative.startsWith(`..${sep}`) && uploadsRelative !== '..') throw new Error('Production AUTH_UPLOAD_DIR must be outside the application directory.');
  if (process.env.AUTH_STORAGE_DURABLE !== 'true' || process.env.AUTH_STORAGE_PRIVATE !== 'true') throw new Error('Production requires AUTH_STORAGE_DURABLE=true and AUTH_STORAGE_PRIVATE=true after verifying protected persistent storage mounts.');
  if (!process.env.AUTH_BOOTSTRAP_ADMIN_EMAIL || !process.env.AUTH_BOOTSTRAP_ADMIN_PASSWORD) throw new Error('Production requires AUTH_BOOTSTRAP_ADMIN_EMAIL and AUTH_BOOTSTRAP_ADMIN_PASSWORD for the first administrator.');
}

if (!IS_PRODUCTION) {
  mkdirSync(dirname(DB_PATH), { recursive: true });
  mkdirSync(PRIVATE_UPLOAD_DIR, { recursive: true, mode: 0o700 });
}
if (IS_PRODUCTION) {
  process.umask(0o077);
  if (typeof process.getuid !== 'function') throw new Error('Production storage checks require a POSIX service account with a numeric UID.');
  const serviceUid = process.getuid();
  if (serviceUid === 0) throw new Error('Production storage checks require the API to run as a non-root service account.');
  let applicationRoot;
  try { applicationRoot = realpathSync(APP_ROOT); }
  catch (error) { throw new Error(`Production storage check failed for application directory: cannot resolve its path (${error.code || 'filesystem error'}).`); }
  assertOutsideApplicationDirectory(dirname(DB_PATH), 'database parent directory', applicationRoot);
  assertOutsideApplicationDirectory(PRIVATE_UPLOAD_DIR, 'private upload directory', applicationRoot);
  const mounts = readProductionMountInfo();
  assertStorageUsesExpectedMount('database', process.env.AUTH_DB_MOUNT_POINT, dirname(DB_PATH), mounts);
  assertStorageUsesExpectedMount('uploads', process.env.AUTH_UPLOAD_MOUNT_POINT, PRIVATE_UPLOAD_DIR, mounts);
  inspectStoragePath(dirname(DB_PATH), 'database parent directory', 'directory', serviceUid);
  inspectStoragePath(PRIVATE_UPLOAD_DIR, 'private upload directory', 'directory', serviceUid);
  for (const name of readdirSync(PRIVATE_UPLOAD_DIR)) {
    inspectStoragePath(resolve(PRIVATE_UPLOAD_DIR, name), `private upload entry ${name}`, 'file', serviceUid);
  }
  // Production must never let SQLite create a database on an accidentally
  // unmounted host directory. Provision the database file deliberately first.
  inspectStoragePath(DB_PATH, 'database file', 'file', serviceUid);
  inspectStoragePath(`${DB_PATH}-wal`, 'database WAL file', 'file', serviceUid, true);
  inspectStoragePath(`${DB_PATH}-shm`, 'database shared-memory file', 'file', serviceUid, true);

  // Use canonical paths for all later database and upload operations. This
  // permits deployment aliases only when their targets remain on the approved
  // mounts, and prevents a later operation from following an unchecked alias.
  let canonicalDatabaseMount;
  let canonicalUploadsMount;
  try {
    DB_PATH = realpathSync(DB_PATH);
    PRIVATE_UPLOAD_DIR = realpathSync(PRIVATE_UPLOAD_DIR);
    canonicalDatabaseMount = realpathSync(process.env.AUTH_DB_MOUNT_POINT);
    canonicalUploadsMount = realpathSync(process.env.AUTH_UPLOAD_MOUNT_POINT);
  } catch (error) {
    throw new Error(`Production storage check failed: cannot canonicalize a configured storage path (${error.code || 'filesystem error'}).`);
  }
  if (!isPathWithinDirectory(canonicalDatabaseMount, DB_PATH)
    || !isPathWithinDirectory(canonicalUploadsMount, PRIVATE_UPLOAD_DIR)) {
    throw new Error('Production storage check failed: a canonical storage path resolves outside its expected mount.');
  }
} else {
  try {
    chmodSync(PRIVATE_UPLOAD_DIR, 0o700);
    for (const name of readdirSync(PRIVATE_UPLOAD_DIR)) {
      try { chmodSync(resolve(PRIVATE_UPLOAD_DIR, name), 0o600); } catch {}
    }
  } catch {}
}
const dbInstanceLock = acquireDatabaseInstanceLock();
const db = new DatabaseSync(DB_PATH);
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  PRAGMA synchronous = FULL;
  PRAGMA busy_timeout = 5000;
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_salt BLOB NOT NULL,
    password_hash BLOB NOT NULL,
    activation_token_hash TEXT UNIQUE,
    activation_expires_at INTEGER,
    role TEXT NOT NULL CHECK (role IN ('resident', 'admin')),
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL,
    revoked_at INTEGER
  );
  CREATE INDEX IF NOT EXISTS sessions_user_id ON sessions(user_id);
  CREATE TABLE IF NOT EXISTS resident_preferences (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    announcements_enabled INTEGER NOT NULL DEFAULT 1 CHECK (announcements_enabled IN (0,1)),
    document_requests_enabled INTEGER NOT NULL DEFAULT 1 CHECK (document_requests_enabled IN (0,1)),
    event_reminders_enabled INTEGER NOT NULL DEFAULT 0 CHECK (event_reminders_enabled IN (0,1)),
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS resident_profiles (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    first_name TEXT NOT NULL, middle_name TEXT NOT NULL DEFAULT '', last_name TEXT NOT NULL,
    suffix TEXT NOT NULL DEFAULT '', birthdate TEXT NOT NULL, gender TEXT NOT NULL,
    house_number TEXT NOT NULL, street TEXT NOT NULL, purok TEXT NOT NULL,
    contact_number TEXT NOT NULL, id_type TEXT NOT NULL, id_number TEXT NOT NULL,
    id_file TEXT NOT NULL, residency_file TEXT, verification_status TEXT NOT NULL DEFAULT 'Pending Verification'
      CHECK (verification_status IN ('Pending Verification','Verified','Rejected')),
    rejection_reason TEXT NOT NULL DEFAULT '', updated_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS resident_profiles_status ON resident_profiles(verification_status);
  CREATE TABLE IF NOT EXISTS incident_reports (
    id INTEGER PRIMARY KEY,
    resident_id INTEGER NOT NULL REFERENCES users(id),
    category TEXT NOT NULL, title TEXT NOT NULL, description TEXT NOT NULL,
    incident_at TEXT, incident_time_accuracy TEXT NOT NULL DEFAULT 'unknown', location TEXT NOT NULL, directions TEXT NOT NULL DEFAULT '',
    submitted_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'New', admin_notes TEXT NOT NULL DEFAULT '',
    attachment_file TEXT, attachment_name TEXT
  );
  CREATE INDEX IF NOT EXISTS incident_reports_submitted_at ON incident_reports(submitted_at);
  CREATE TABLE IF NOT EXISTS document_requests (
    id INTEGER PRIMARY KEY,
    resident_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    resident_name TEXT NOT NULL,
    mobile TEXT NOT NULL,
    address TEXT NOT NULL,
    document_name TEXT NOT NULL,
    purpose TEXT NOT NULL,
    fulfillment TEXT NOT NULL,
    fee_cents INTEGER NOT NULL CHECK (fee_cents >= 0),
    physical_fee_cents INTEGER NOT NULL DEFAULT 0 CHECK (physical_fee_cents >= 0),
    digital_copy INTEGER NOT NULL DEFAULT 0 CHECK (digital_copy IN (0,1)),
    digital_fee_cents INTEGER NOT NULL DEFAULT 0 CHECK (digital_fee_cents >= 0),
    status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending','Under Review','Approved','Ready for Pickup','Completed','Rejected')),
    processing_status TEXT NOT NULL DEFAULT 'Not Started',
    rejection_reason TEXT NOT NULL DEFAULT '',
    digital_file TEXT,
    digital_file_name TEXT,
    digital_uploaded_at TEXT,
    requested_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS document_requests_resident ON document_requests(resident_id, requested_at);
  CREATE INDEX IF NOT EXISTS document_requests_status ON document_requests(status, requested_at);
  CREATE TABLE IF NOT EXISTS document_request_notifications (
    id INTEGER PRIMARY KEY,
    recipient_role TEXT NOT NULL CHECK (recipient_role IN ('admin','resident')),
    recipient_user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    request_id INTEGER NOT NULL REFERENCES document_requests(id) ON DELETE CASCADE,
    event_key TEXT NOT NULL,
    created_at TEXT NOT NULL,
    seen_at TEXT
  );
  CREATE INDEX IF NOT EXISTS document_request_notifications_unseen
    ON document_request_notifications(recipient_role, recipient_user_id, seen_at);
  CREATE UNIQUE INDEX IF NOT EXISTS document_request_notifications_admin_event
    ON document_request_notifications(event_key) WHERE recipient_role='admin';
  CREATE UNIQUE INDEX IF NOT EXISTS document_request_notifications_resident_event
    ON document_request_notifications(recipient_user_id,event_key) WHERE recipient_role='resident';
  CREATE TABLE IF NOT EXISTS document_request_status_history (
    id INTEGER PRIMARY KEY,
    request_id INTEGER NOT NULL REFERENCES document_requests(id) ON DELETE CASCADE,
    status TEXT NOT NULL,
    reason TEXT NOT NULL DEFAULT '',
    changed_by INTEGER NOT NULL REFERENCES users(id),
    changed_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS document_types (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS document_requirements (
    id INTEGER PRIMARY KEY,
    document_type_id INTEGER NOT NULL REFERENCES document_types(id) ON DELETE RESTRICT,
    name TEXT NOT NULL,
    instructions TEXT NOT NULL DEFAULT '',
    is_required INTEGER NOT NULL CHECK (is_required IN (0,1)),
    allowed_formats TEXT NOT NULL,
    max_file_size_bytes INTEGER NOT NULL CHECK (max_file_size_bytes > 0),
    display_order INTEGER NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (document_type_id,name)
  );
  CREATE INDEX IF NOT EXISTS document_requirements_type_active ON document_requirements(document_type_id,active,display_order,id);
  CREATE TABLE IF NOT EXISTS document_request_attachments (
    id INTEGER PRIMARY KEY,
    request_id INTEGER NOT NULL REFERENCES document_requests(id) ON DELETE CASCADE,
    requirement_id INTEGER NOT NULL REFERENCES document_requirements(id) ON DELETE RESTRICT,
    private_filename TEXT NOT NULL UNIQUE,
    original_filename TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    file_size_bytes INTEGER NOT NULL CHECK (file_size_bytes > 0),
    uploaded_at TEXT NOT NULL,
    requirement_name_snapshot TEXT NOT NULL,
    requirement_instructions_snapshot TEXT NOT NULL,
    requirement_required_snapshot INTEGER NOT NULL CHECK (requirement_required_snapshot IN (0,1)),
    requirement_allowed_formats_snapshot TEXT NOT NULL,
    requirement_max_file_size_bytes_snapshot INTEGER NOT NULL,
    requirement_display_order_snapshot INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS document_request_attachments_request ON document_request_attachments(request_id,id);
  CREATE TABLE IF NOT EXISTS payment_receipts (
    id INTEGER PRIMARY KEY,
    request_id INTEGER NOT NULL UNIQUE REFERENCES document_requests(id) ON DELETE CASCADE,
    receipt_number TEXT NOT NULL UNIQUE,
    resident_id INTEGER NOT NULL REFERENCES users(id),
    resident_name TEXT NOT NULL,
    document_name TEXT NOT NULL,
    amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
    physical_fee_cents INTEGER NOT NULL DEFAULT 0 CHECK (physical_fee_cents >= 0),
    digital_copy INTEGER NOT NULL DEFAULT 0 CHECK (digital_copy IN (0,1)),
    digital_fee_cents INTEGER NOT NULL DEFAULT 0 CHECK (digital_fee_cents >= 0),
    paid_at TEXT NOT NULL,
    receipt_issued_at TEXT,
    payment_method TEXT NOT NULL CHECK (payment_method = 'Cash'),
    payment_status TEXT NOT NULL CHECK (payment_status = 'Paid'),
    confirmed_by INTEGER NOT NULL REFERENCES users(id)
  );
  CREATE TABLE IF NOT EXISTS announcements (
    id INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    category TEXT NOT NULL,
    display_date TEXT NOT NULL,
    image_uri TEXT NOT NULL DEFAULT '',
    emergency INTEGER NOT NULL DEFAULT 0 CHECK (emergency IN (0,1)),
    status TEXT NOT NULL DEFAULT 'Draft' CHECK (status IN ('Draft','Published','Archived')),
    previous_status TEXT,
    created_by INTEGER NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS announcements_status_date ON announcements(status,display_date);
  CREATE TABLE IF NOT EXISTS community_events (
    id INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    category TEXT NOT NULL,
    event_date TEXT NOT NULL,
    event_time TEXT NOT NULL,
    location TEXT NOT NULL,
    time_zone TEXT NOT NULL DEFAULT 'Asia/Manila',
    reminder_enabled INTEGER NOT NULL DEFAULT 0 CHECK (reminder_enabled IN (0,1)),
    reminder_schedules TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active','Archived','Cancelled')),
    cancelled_at TEXT,
    created_by INTEGER NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS community_events_date_status ON community_events(event_date,status);
  CREATE TABLE IF NOT EXISTS emergency_contacts (
    id INTEGER PRIMARY KEY,
    category TEXT NOT NULL CHECK (category IN ('Barangay Office','Police','Fire','Health / Medical','Other')),
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    address TEXT NOT NULL DEFAULT '',
    hours TEXT NOT NULL DEFAULT '',
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
    is_verified INTEGER NOT NULL DEFAULT 0 CHECK (is_verified IN (0,1)),
    verified_by INTEGER REFERENCES users(id),
    verified_at TEXT,
    source TEXT NOT NULL DEFAULT '',
    source_url TEXT NOT NULL DEFAULT '',
    created_by INTEGER NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS emergency_contacts_visibility ON emergency_contacts(is_active,is_verified,category,name);
  CREATE TABLE IF NOT EXISTS admin_activity (
    id INTEGER PRIMARY KEY,
    actor_user_id INTEGER REFERENCES users(id),
    entity_type TEXT NOT NULL,
    entity_id INTEGER,
    action TEXT NOT NULL,
    title TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT '',
    meta TEXT NOT NULL DEFAULT '',
    occurred_at TEXT NOT NULL,
    details_json TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS admin_activity_occurred_at ON admin_activity(occurred_at DESC,id DESC);
  CREATE TABLE IF NOT EXISTS auth_rate_limits (
    key_hash TEXT PRIMARY KEY,
    failures INTEGER NOT NULL DEFAULT 0,
    window_started_at INTEGER NOT NULL,
    blocked_until INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS schema_migrations (
    name TEXT PRIMARY KEY,
    applied_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS registration_applications (
    id INTEGER PRIMARY KEY,
    first_name TEXT NOT NULL,
    middle_name TEXT NOT NULL DEFAULT '',
    last_name TEXT NOT NULL,
    suffix TEXT NOT NULL DEFAULT '',
    birthdate TEXT NOT NULL,
    gender TEXT NOT NULL,
    house_number TEXT NOT NULL,
    street TEXT NOT NULL,
    purok TEXT NOT NULL,
    contact_number TEXT NOT NULL,
    email TEXT NOT NULL COLLATE NOCASE,
    id_type TEXT NOT NULL,
    id_number TEXT NOT NULL,
    id_file TEXT NOT NULL,
    residency_file TEXT,
    submitted_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending','Approved','Rejected')),
    reviewed_by INTEGER REFERENCES users(id),
    reviewed_at TEXT,
    rejection_reason TEXT NOT NULL DEFAULT '',
    activated_at TEXT,
    status_token_hash TEXT UNIQUE,
    legacy_user_id INTEGER REFERENCES users(id),
    created_user_id INTEGER UNIQUE REFERENCES users(id)
  );
  CREATE UNIQUE INDEX IF NOT EXISTS registration_applications_active_email
    ON registration_applications(email COLLATE NOCASE) WHERE status IN ('Pending','Approved');
  CREATE INDEX IF NOT EXISTS registration_applications_status_date
    ON registration_applications(status,submitted_at DESC);
`);
if (IS_PRODUCTION) {
  inspectStoragePath(DB_PATH, 'database file', 'file', process.getuid());
  inspectStoragePath(`${DB_PATH}-wal`, 'database WAL file', 'file', process.getuid(), true);
  inspectStoragePath(`${DB_PATH}-shm`, 'database shared-memory file', 'file', process.getuid(), true);
} else {
  try { chmodSync(DB_PATH, 0o600); } catch {}
}
try { db.exec("ALTER TABLE users ADD COLUMN verification_status TEXT NOT NULL DEFAULT 'Verified'"); } catch (error) { if (!/duplicate column/i.test(error.message)) throw error; }
for (const statement of [
  'ALTER TABLE users ADD COLUMN activation_token_hash TEXT',
  'ALTER TABLE users ADD COLUMN activation_expires_at INTEGER',
]) { try { db.exec(statement); } catch (error) { if (!/duplicate column/i.test(error.message)) throw error; } }
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_activation_token_hash ON users(activation_token_hash) WHERE activation_token_hash IS NOT NULL');
try { db.exec("ALTER TABLE admin_activity ADD COLUMN meta TEXT NOT NULL DEFAULT ''"); } catch (error) { if (!/duplicate column/i.test(error.message)) throw error; }
for (const statement of [
  "ALTER TABLE emergency_contacts ADD COLUMN source TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE emergency_contacts ADD COLUMN source_url TEXT NOT NULL DEFAULT ''",
]) { try { db.exec(statement); } catch (error) { if (!/duplicate column/i.test(error.message)) throw error; } }
for (const statement of [
  'ALTER TABLE incident_reports ADD COLUMN attachment_file TEXT',
  'ALTER TABLE incident_reports ADD COLUMN attachment_name TEXT',
  "ALTER TABLE incident_reports ADD COLUMN incident_time_accuracy TEXT NOT NULL DEFAULT 'unknown'",
]) { try { db.exec(statement); } catch (error) { if (!/duplicate column/i.test(error.message)) throw error; } }
try { db.exec('ALTER TABLE registration_applications ADD COLUMN activated_at TEXT'); } catch (error) { if (!/duplicate column/i.test(error.message)) throw error; }
for (const statement of [
  'ALTER TABLE document_requests ADD COLUMN physical_fee_cents INTEGER NOT NULL DEFAULT 0 CHECK (physical_fee_cents >= 0)',
  'ALTER TABLE document_requests ADD COLUMN digital_copy INTEGER NOT NULL DEFAULT 0 CHECK (digital_copy IN (0,1))',
  'ALTER TABLE document_requests ADD COLUMN digital_fee_cents INTEGER NOT NULL DEFAULT 0 CHECK (digital_fee_cents >= 0)',
  'ALTER TABLE document_requests ADD COLUMN digital_file TEXT',
  'ALTER TABLE document_requests ADD COLUMN digital_file_name TEXT',
  'ALTER TABLE document_requests ADD COLUMN digital_file_mime_type TEXT',
  'ALTER TABLE document_requests ADD COLUMN digital_uploaded_at TEXT',
  'ALTER TABLE document_requests ADD COLUMN digital_released_at TEXT',
  'ALTER TABLE payment_receipts ADD COLUMN physical_fee_cents INTEGER NOT NULL DEFAULT 0 CHECK (physical_fee_cents >= 0)',
  'ALTER TABLE payment_receipts ADD COLUMN digital_copy INTEGER NOT NULL DEFAULT 0 CHECK (digital_copy IN (0,1))',
  'ALTER TABLE payment_receipts ADD COLUMN digital_fee_cents INTEGER NOT NULL DEFAULT 0 CHECK (digital_fee_cents >= 0)',
  'ALTER TABLE payment_receipts ADD COLUMN receipt_pdf_filename TEXT',
  'ALTER TABLE payment_receipts ADD COLUMN receipt_issued_at TEXT',
]) { try { db.exec(statement); } catch (error) { if (!/duplicate column/i.test(error.message)) throw error; } }
try { db.exec("ALTER TABLE document_requests ADD COLUMN processing_status TEXT NOT NULL DEFAULT 'Not Started'"); } catch (error) { if (!/duplicate column/i.test(error.message)) throw error; }
for (const row of db.prepare("SELECT id,digital_file,digital_file_name,digital_file_mime_type FROM document_requests WHERE digital_file IS NOT NULL AND coalesce(digital_file_mime_type,'')=''").all()) {
  const inferredMime = getDigitalDocumentMime(row);
  if (inferredMime && readValidDigitalUpload({ ...row, digital_file_mime_type: inferredMime })) {
    db.prepare('UPDATE document_requests SET digital_file_mime_type=? WHERE id=? AND digital_file=?').run(inferredMime,row.id,row.digital_file);
  }
}
db.exec('UPDATE document_requests SET physical_fee_cents=fee_cents WHERE physical_fee_cents=0 AND fee_cents>0 AND digital_copy=0');
db.exec('UPDATE payment_receipts SET physical_fee_cents=amount_cents WHERE physical_fee_cents=0 AND amount_cents>0 AND digital_copy=0');
db.exec(`CREATE TABLE IF NOT EXISTS document_payment_methods (
  method TEXT PRIMARY KEY,
  enabled INTEGER NOT NULL CHECK (enabled IN (0,1)),
  instructions TEXT NOT NULL DEFAULT '',
  updated_by INTEGER REFERENCES users(id),
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS document_payment_method_details (
  method TEXT PRIMARY KEY CHECK (method IN ('GCash','Maya')),
  account_number TEXT NOT NULL DEFAULT '',
  account_name TEXT NOT NULL DEFAULT '',
  instructions TEXT NOT NULL DEFAULT '',
  qr_code_data_uri TEXT NOT NULL DEFAULT '',
  updated_by INTEGER REFERENCES users(id),
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS document_request_payments (
  id INTEGER PRIMARY KEY,
  request_id INTEGER NOT NULL REFERENCES document_requests(id) ON DELETE CASCADE,
  resident_id INTEGER NOT NULL REFERENCES users(id),
  method TEXT NOT NULL CHECK (method IN ('GCash','Maya','Bank Transfer','Cash Payment')),
  reference_number TEXT NOT NULL DEFAULT '',
  proof_filename TEXT,
  proof_name TEXT NOT NULL DEFAULT '',
  proof_mime_type TEXT NOT NULL DEFAULT '',
  proof_size_bytes INTEGER NOT NULL DEFAULT 0 CHECK (proof_size_bytes >= 0),
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  status TEXT NOT NULL CHECK (status IN ('Pending Verification','Verified','Rejected')),
  reason TEXT NOT NULL DEFAULT '',
  submitted_at TEXT NOT NULL,
  reviewed_at TEXT,
  reviewed_by INTEGER REFERENCES users(id),
  paid_at TEXT,
  receipt_number TEXT UNIQUE
);
CREATE INDEX IF NOT EXISTS document_request_payments_latest ON document_request_payments(request_id,id DESC);`);
for (const statement of [
  'ALTER TABLE document_request_payments ADD COLUMN receipt_pdf_filename TEXT',
  'ALTER TABLE document_request_payments ADD COLUMN receipt_issued_at TEXT',
]) { try { db.exec(statement); } catch (error) { if (!/duplicate column/i.test(error.message)) throw error; } }
try { db.exec("ALTER TABLE document_payment_methods ADD COLUMN instructions TEXT NOT NULL DEFAULT ''"); } catch (error) { if (!/duplicate column/i.test(error.message)) throw error; }
const seedPaymentMethod = db.prepare('INSERT OR IGNORE INTO document_payment_methods(method,enabled,updated_at) VALUES(?,1,?)');
for (const method of DOCUMENT_PAYMENT_METHODS) seedPaymentMethod.run(method, new Date().toISOString());
const seedPaymentDetails = db.prepare('INSERT OR IGNORE INTO document_payment_method_details(method,updated_at) VALUES(?,?)');
for (const method of DOCUMENT_PAYMENT_METHODS) seedPaymentDetails.run(method, new Date().toISOString());
db.prepare("UPDATE document_payment_methods SET enabled=0,updated_at=? WHERE method IN ('Bank Transfer','Cash Payment')").run(new Date().toISOString());
db.exec("UPDATE document_requests SET processing_status=CASE WHEN status='Ready for Pickup' THEN 'Ready for Release' WHEN status='Completed' THEN 'Released' ELSE processing_status END WHERE processing_status='Not Started'");
db.exec("UPDATE document_requests SET status='Approved' WHERE status IN ('Ready for Pickup','Completed')");

async function seedDemoAccounts() {
  if (!DEMO_ACCOUNTS_ENABLED) return;
  const insertUser = db.prepare('INSERT OR IGNORE INTO users (email, password_salt, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)');
  for (const account of DEMO_ACCOUNTS) {
    const salt = randomBytes(16);
    const hash = await scryptAsync(account.password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
    insertUser.run(account.email.trim().toLowerCase(), salt, hash, account.role, Date.now());
  }
  ensureDemoResidentProfile();
}

// The demo resident is created directly, without going through registration
// and approval, so it had no resident profile. Document requests and the
// Profile screen require one. Give it a verified sample profile with a
// placeholder ID image so the demo account can use every resident feature.
const DEMO_ID_PLACEHOLDER_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYGAAAAAEAAH2FzhVAAAAAElFTkSuQmCC', 'base64');
function ensureDemoResidentProfile() {
  const demoResident = DEMO_ACCOUNTS.find((account) => account.role === 'resident');
  if (!demoResident) return;
  const user = db.prepare("SELECT id FROM users WHERE email=? AND role='resident'").get(demoResident.email.trim().toLowerCase());
  if (!user || db.prepare('SELECT 1 AS found FROM resident_profiles WHERE user_id=?').get(user.id)) return;
  const idFile = saveImage({ data: DEMO_ID_PLACEHOLDER_PNG, ext: 'png' });
  try {
    db.prepare(`INSERT INTO resident_profiles(user_id,first_name,middle_name,last_name,suffix,birthdate,gender,house_number,street,purok,contact_number,id_type,id_number,id_file,residency_file,verification_status,rejection_reason,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,NULL,'Verified','',?)`)
      .run(user.id, 'Demo', '', 'Resident', '', '2000-01-01', 'Prefer not to say', '1', 'Sample Street', 'Purok 1', '09170000000', 'Barangay ID', 'DEMO-0001', idFile, Date.now());
    db.prepare("UPDATE users SET verification_status='Verified' WHERE id=?").run(user.id);
  } catch (error) {
    try { unlinkSync(resolve(PRIVATE_UPLOAD_DIR, idFile)); } catch {}
    throw error;
  }
}

async function ensureProductionAdmin() {
  if (!IS_PRODUCTION) return;
  const email = (process.env.AUTH_BOOTSTRAP_ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.AUTH_BOOTSTRAP_ADMIN_PASSWORD || '';
  if (!email && !password) return;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 20 || password.length > 256) {
    throw new Error('Bootstrap administrator credentials must include a valid email and a password of 20-256 characters.');
  }
  if (db.prepare("SELECT 1 AS found FROM users WHERE role='admin' LIMIT 1").get()) return;
  if (db.prepare('SELECT 1 AS found FROM users WHERE email=?').get(email)) {
    throw new Error('Bootstrap administrator email already belongs to an existing account; no account was changed.');
  }
  const salt = randomBytes(16);
  const hash = await scryptAsync(password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  db.prepare("INSERT INTO users (email,password_salt,password_hash,role,created_at,verification_status) VALUES (?,?,?,'admin',?,'Verified')")
    .run(email, salt, hash, Date.now());
}

function seedPublicEmergencyContacts() {
  const admin = db.prepare("SELECT id FROM users WHERE role='admin' ORDER BY id LIMIT 1").get();
  if (!admin) return;
  const contacts = [
    ...['(046) 404-0183', '0952-652-9267', '0969-518-7504', '0975-031-6822'].map((phone) => ({ category: 'Other', name: 'Indang Municipal Hotline', phone, description: 'Municipality-wide emergency hotline', source: 'Provincial Government of Cavite official directory; direct confirmation with Indang Municipal Government pending.', sourceUrl: 'https://cavite.gov.ph/directory/' })),
    ...['0949-184-9145', '0998-598-5603'].map((phone) => ({ category: 'Police', name: 'Indang Municipal Police Station', phone, description: '', source: 'User-provided publicly listed number; direct confirmation with the police station pending.', sourceUrl: '' })),
    ...['(046) 415-1217', '0915-603-4245'].map((phone) => ({ category: 'Fire', name: 'Indang Municipal Fire Station', phone, description: '', source: 'User-provided publicly listed number; direct confirmation with the fire station pending.', sourceUrl: '' })),
    { category: 'Health / Medical', name: 'Indang Municipal Health Office', phone: '(046) 840-1705', description: '', source: 'User-provided publicly listed number; direct confirmation with the health office pending.', sourceUrl: '' },
  ];
  const exists = db.prepare('SELECT id FROM emergency_contacts WHERE category=? AND phone=? LIMIT 1');
  const insert = db.prepare("INSERT INTO emergency_contacts (category,name,phone,description,source,source_url,is_active,is_verified,created_by,created_at,updated_at) VALUES (?,?,?,?,?,?,1,0,?,?,?)");
  const now = new Date().toISOString();
  for (const contact of contacts) {
    if (!exists.get(contact.category, contact.phone)) {
      insert.run(contact.category, contact.name, contact.phone, contact.description, contact.source, contact.sourceUrl, admin.id, now, now);
    }
  }
}

function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

function setHeaders(req, res) {
  const origin = req.headers.origin;
  res.setHeader('Vary', 'Origin');
  if (origin && ALLOWED_ORIGINS.has(origin)) res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-Application-Status-Token');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
  if (IS_PRODUCTION) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
}

function sendJson(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(value));
}

function registrationDiagnostic(event, details) {
  console.info(`[registration-api] ${JSON.stringify({ event, ...details })}`);
}

function readJson(req, maxBytes = 16 * 1024) {
  return new Promise((resolveBody, rejectBody) => {
    const chunks = [];
    let bytes = 0;
    let tooLarge = false;
    req.on('data', (chunk) => {
      if (tooLarge) return;
      bytes += chunk.length;
      if (bytes > maxBytes) {
        tooLarge = true;
        chunks.length = 0;
        rejectBody(new Error('Request body too large'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (tooLarge) return;
      try {
        resolveBody(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
      } catch {
        rejectBody(new Error('Invalid JSON'));
      }
    });
    req.on('error', rejectBody);
  });
}

function getSession(req) {
  const match = /^Bearer\s+([A-Za-z0-9_-]+)$/i.exec(req.headers.authorization || '');
  if (!match) return null;
  const row = db.prepare(`
    SELECT sessions.token_hash, sessions.expires_at, sessions.revoked_at, users.id, users.email, users.role, users.verification_status
    FROM sessions JOIN users ON users.id = sessions.user_id
    WHERE sessions.token_hash = ?
  `).get(hashToken(match[1]));
  if (!row || row.revoked_at || row.expires_at <= Date.now()) return null;
  return { id: row.id, email: row.email, role: row.role, verificationStatus: row.verification_status, tokenHash: row.token_hash, expiresAt: row.expires_at };
}

function validText(value, max = 200) { return typeof value === 'string' && value.trim().length > 0 && value.trim().length <= max; }
function normalizeEventTime(value) {
  if (typeof value !== 'string') return null;
  const normalized = value.replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ').trim();
  return /^\d{1,2}:\d{2} [AP]M$/.test(normalized) ? normalized : null;
}
function validEventDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day;
}
function validBirthdate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) return false;
  const todayPht = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return value <= todayPht;
}
function validPhilippineMobile(value) {
  if (typeof value !== 'string') return false;
  const normalized = value.trim().replace(/[\s()-]/g, '');
  return /^(?:09\d{9}|\+639\d{9})$/.test(normalized);
}
function endpointErrorMessage(pathname) {
  if (pathname.startsWith('/document-requests') || pathname.startsWith('/admin/document-requests') || pathname==='/document-catalog') return 'Unable to complete the document request operation.';
  if (pathname.startsWith('/incidents') || pathname.startsWith('/admin/incidents')) return 'Unable to complete the incident report operation.';
  if (pathname.includes('announcements')) return 'Unable to complete the announcement operation.';
  if (pathname.includes('/events')) return 'Unable to complete the community calendar operation.';
  if (pathname.startsWith('/resident/profile')) return 'Unable to complete the resident profile operation.';
  if (pathname.startsWith('/admin/dashboard') || pathname.startsWith('/admin/activity')) return 'Unable to load dashboard activity.';
  if (pathname.startsWith('/auth')) return 'Unable to complete the account operation.';
  return 'Unable to complete this operation.';
}

function mapAnnouncement(row) {
  return { id: row.id, title: row.title, description: row.description, details: row.description, summary: row.summary || row.description, instructions: row.instructions || '', category: row.category, date: row.display_date, imageUri: row.image_uri || '', emergency: Boolean(row.emergency), calendarEvent: Boolean(row.calendar_event), eventDate: row.event_date || '', eventTime: row.event_time || '', eventLocation: row.event_location || '', eventCategory: row.event_category || '', status: row.status, previousStatus: row.previous_status || null, createdAt: row.created_at, updatedAt: row.updated_at };
}

function normalizeAnnouncementCalendarFields(body, existing = null) {
  const calendarEvent = body.calendarEvent === undefined ? Boolean(existing?.calendar_event) : body.calendarEvent;
  const eventDate = body.eventDate === undefined ? (existing?.event_date || '') : body.eventDate;
  const eventTime = body.eventTime === undefined ? (existing?.event_time || '') : body.eventTime;
  const eventLocation = body.eventLocation === undefined ? (existing?.event_location || '') : body.eventLocation;
  const eventCategory = body.eventCategory === undefined ? (existing?.event_category || '') : body.eventCategory;
  if (typeof calendarEvent !== 'boolean'
    || typeof eventDate !== 'string'
    || typeof eventTime !== 'string'
    || typeof eventLocation !== 'string'
    || typeof eventCategory !== 'string') return null;
  const normalizedTime = normalizeEventTime(eventTime);
  const validCategories = ['Health Programs', 'Clean-up Drives', 'Meetings', 'Community Activities', 'Public Announcements'];
  if (calendarEvent && (!validEventDate(eventDate) || !normalizedTime || !validText(eventLocation, 200) || !validCategories.includes(eventCategory))) return null;
  return {
    calendarEvent,
    eventDate: calendarEvent ? eventDate.trim() : '',
    eventTime: calendarEvent ? normalizedTime : '',
    eventLocation: calendarEvent ? eventLocation.trim() : '',
    eventCategory: calendarEvent ? eventCategory : '',
  };
}

function mapEvent(row) {
  return { id: row.id, title: row.title, description: row.description, category: row.category, date: row.event_date, time: row.event_time, location: row.location, timeZone: row.time_zone, reminderSettings: { enabled: Boolean(row.reminder_enabled), schedules: JSON.parse(row.reminder_schedules || '[]') }, status: row.status, cancelledAt: row.cancelled_at || null, createdAt: row.created_at, updatedAt: row.updated_at };
}

function mapAnnouncementCalendarEvent(row) {
  return {
    id: `announcement-${row.id}`,
    sourceAnnouncementId: row.id,
    title: row.title,
    description: row.description,
    category: row.event_category,
    date: row.event_date,
    time: normalizeEventTime(row.event_time),
    location: row.event_location,
    timeZone: 'Asia/Manila',
    reminderSettings: { enabled: false, schedules: [] },
    status: 'Active',
    cancelledAt: null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const EMERGENCY_CONTACT_CATEGORIES = ['Barangay Office', 'Police', 'Fire', 'Health / Medical', 'Other'];
function validEmergencyPhone(value) {
  if (typeof value !== 'string' || !/^\+?[0-9][0-9\s().-]{5,24}$/.test(value.trim())) return false;
  const digits = value.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
}
function mapEmergencyContact(row) {
  return {
    id: row.id,
    category: row.category,
    name: row.name,
    phone: row.phone,
    description: row.description,
    address: row.address,
    hours: row.hours,
    active: Boolean(row.is_active),
    verified: Boolean(row.is_verified),
    verifiedAt: row.verified_at,
    source: row.source || '',
    sourceUrl: row.source_url || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function withTransaction(work) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    try {
      db.exec('ROLLBACK');
    } catch (rollbackError) {
      error.rollbackError = rollbackError;
    }
    throw error;
  }
}

function migrateLegacyResidentApplications() {
  const migrationName = 'registration-applications-v1';
  if (db.prepare('SELECT 1 AS found FROM schema_migrations WHERE name=?').get(migrationName)) return;
  withTransaction(() => {
    db.prepare(`INSERT OR IGNORE INTO registration_applications (
      first_name,middle_name,last_name,suffix,birthdate,gender,house_number,street,purok,
      contact_number,email,id_type,id_number,id_file,residency_file,submitted_at,status,
      rejection_reason,legacy_user_id,created_user_id
    )
    SELECT p.first_name,p.middle_name,p.last_name,p.suffix,p.birthdate,p.gender,p.house_number,
      p.street,p.purok,p.contact_number,u.email,p.id_type,p.id_number,p.id_file,p.residency_file,
      strftime('%Y-%m-%dT%H:%M:%fZ',p.updated_at/1000.0,'unixepoch'),
      CASE WHEN p.verification_status='Rejected' OR u.verification_status='Rejected' THEN 'Rejected'
        WHEN p.verification_status='Pending Verification' OR u.verification_status='Pending Verification' THEN 'Pending'
        ELSE 'Approved' END,
      p.rejection_reason,u.id,CASE WHEN p.verification_status='Verified' AND u.verification_status='Verified' THEN u.id ELSE NULL END
    FROM resident_profiles p JOIN users u ON u.id=p.user_id
    WHERE u.role='resident'`).run();
    db.prepare('INSERT INTO schema_migrations(name,applied_at) VALUES (?,?)').run(migrationName,new Date().toISOString());
  });
}

function recordActivity({ actorId, entityType, entityId, action, title, status = '', meta = '', occurredAt = new Date().toISOString(), details = [] }) {
  db.prepare('INSERT INTO admin_activity (actor_user_id,entity_type,entity_id,action,title,status,meta,occurred_at,details_json) VALUES (?,?,?,?,?,?,?,?,?)')
    .run(actorId, entityType, entityId, action, title, status, meta, occurredAt, JSON.stringify(details));
}

function cleanActivityText(value) {
  return typeof value === 'string' ? value.replace(/\bAccident A Accident\b/g, 'Accident Accident') : value;
}

function mapActivity(row) {
  let details = [];
  try { details = JSON.parse(row.details_json); } catch {}
  const activityDetails = [{label:'Action',value:row.action},{label:'Recorded at',value:row.occurred_at},{label:'Related record',value:`${row.entity_type} #${row.entity_id}`},...(row.actor_email?[{label:'Recorded by',value:row.actor_email}]:[]),...(Array.isArray(details) ? details : [])]
    .map((detail) => detail && typeof detail === 'object' ? { ...detail, label: cleanActivityText(detail.label), value: cleanActivityText(detail.value) } : detail);
  return { id: row.id, entityType: row.entity_type, entityId: row.entity_id, action: row.action, title: cleanActivityText(row.title), status: row.status || '', occurredAt: row.occurred_at, actorEmail: row.actor_email || '', meta: cleanActivityText(row.meta || row.actor_email || ''), details: activityDetails };
}

function backfillDashboardActivity() {
  const hasActivity=db.prepare('SELECT 1 AS found FROM admin_activity WHERE entity_type=? AND entity_id=? AND action=? LIMIT 1');
  withTransaction(()=>{
    const requests=db.prepare('SELECT * FROM document_requests').all();
    for(const row of requests){
      if(!hasActivity.get('document_request',row.id,'submitted'))recordActivity({actorId:row.resident_id,entityType:'document_request',entityId:row.id,action:'submitted',title:'Document request submitted',status:'Pending',meta:row.resident_name,occurredAt:row.requested_at,details:[{label:'Resident',value:row.resident_name},{label:'Document',value:row.document_name},{label:'Purpose',value:row.purpose},{label:'Fulfillment',value:row.fulfillment},{label:'Total',value:`â‚±${(row.fee_cents/100).toFixed(2)}`},{label:'Submitted',value:row.requested_at}]});
    }
    const decisions=db.prepare("SELECT h.*,d.resident_id,d.resident_name,d.document_name,d.purpose,d.fulfillment,d.fee_cents FROM document_request_status_history h JOIN document_requests d ON d.id=h.request_id WHERE h.status IN ('Approved','Rejected') ORDER BY h.id").all();
    for(const row of decisions){const action=row.status.toLowerCase();if(!hasActivity.get('document_request',row.request_id,action))recordActivity({actorId:row.changed_by,entityType:'document_request',entityId:row.request_id,action,title:row.status==='Approved'?'Document request approved':'Document request rejected',status:row.status,meta:row.resident_name,occurredAt:row.changed_at,details:[{label:'Resident',value:row.resident_name},{label:'Document',value:row.document_name},{label:'Purpose',value:row.purpose},{label:'Fulfillment',value:row.fulfillment},{label:'Request total',value:`â‚±${(row.fee_cents/100).toFixed(2)}`},{label:'Decision',value:row.status},...(row.reason?[{label:'Rejection reason',value:row.reason}]:[])]});}
    const receipts=db.prepare('SELECT * FROM payment_receipts').all();
    for(const row of receipts){if(!hasActivity.get('document_request',row.request_id,'payment-confirmed'))recordActivity({actorId:row.confirmed_by,entityType:'document_request',entityId:row.request_id,action:'payment-confirmed',title:'Cash payment confirmed',status:'Paid',meta:row.resident_name,occurredAt:row.paid_at,details:[{label:'Receipt number',value:row.receipt_number},{label:'Resident',value:row.resident_name},{label:'Document',value:row.document_name},{label:'Total paid',value:`â‚±${(row.amount_cents/100).toFixed(2)}`},{label:'Payment method',value:'Cash'},{label:'Payment status',value:'Paid'},{label:'Paid at',value:row.paid_at}]});}
    const incidents=db.prepare('SELECT r.*,p.first_name,p.middle_name,p.last_name,p.suffix FROM incident_reports r LEFT JOIN resident_profiles p ON p.user_id=r.resident_id').all();
    for(const row of incidents){const name=[row.first_name,row.middle_name,row.last_name,row.suffix].filter(Boolean).join(' ');if(!hasActivity.get('incident',row.id,'submitted'))recordActivity({actorId:row.resident_id,entityType:'incident',entityId:row.id,action:'submitted',title:'Incident report submitted',status:row.status,meta:name,occurredAt:row.submitted_at,details:[{label:'Resident',value:name},{label:'Category',value:row.category},{label:'Title',value:row.title},{label:'Submitted at',value:row.submitted_at},{label:'Status',value:row.status}]});}
    const announcements=db.prepare("SELECT * FROM announcements WHERE status='Published'").all();
    for(const row of announcements){if(!hasActivity.get('announcement',row.id,'published'))recordActivity({actorId:row.created_by,entityType:'announcement',entityId:row.id,action:'published',title:'Announcement published',status:'Published',meta:row.title,occurredAt:row.updated_at,details:[{label:'Announcement',value:row.title},{label:'Category',value:row.category},{label:'Date',value:row.display_date},{label:'Details',value:row.description}]});}
  });
}

const DOCUMENT_FEES_CENTS = new Map([
  ['Barangay Clearance', { physical: 5000, digital: 0 }],
  ['Certificate of Residency', { physical: 3000, digital: 0 }],
  ['Indigency Certificate', { physical: 0, digital: 0 }],
  ['Business Permit', { physical: 20000, digital: 0 }],
  ['Solicitation', { physical: 0, digital: 5000 }],
]);

const DOCUMENT_REQUIREMENT_SEEDS = [
  { document: 'Barangay Clearance', name: 'Valid government-issued ID', instructions: 'Upload a clear image or PDF of a valid government-issued ID.', required: true, order: 1 },
  { document: 'Barangay Clearance', name: 'Proof of residency', instructions: 'Upload a recent document showing your residence.', required: true, order: 2 },
  { document: 'Certificate of Residency', name: 'Valid government-issued ID', instructions: 'Upload a clear image or PDF of a valid government-issued ID.', required: true, order: 1 },
  { document: 'Certificate of Residency', name: 'Proof of residency', instructions: 'Upload a recent document showing your residence.', required: true, order: 2 },
  { document: 'Indigency Certificate', name: 'Valid government-issued ID', instructions: 'Upload a clear image or PDF of a valid government-issued ID.', required: true, order: 1 },
  { document: 'Indigency Certificate', name: 'Supporting documents for stated purpose may be requested', instructions: 'Optional supporting documents for the stated purpose.', required: false, order: 2 },
  { document: 'Business Permit', name: 'Business registration documents', instructions: 'Upload business registration documents relevant to this permit request.', required: true, order: 1 },
  { document: 'Business Permit', name: 'Valid government-issued ID', instructions: 'Upload a clear image or PDF of a valid government-issued ID.', required: true, order: 2 },
  { document: 'Solicitation', name: 'Valid government-issued ID', instructions: 'Upload a clear image or PDF of a valid government-issued ID.', required: true, order: 1 },
  { document: 'Solicitation', name: 'Brief request details', instructions: 'Optional supporting file; describe your request in the existing purpose field.', required: false, order: 2 },
];
const DOCUMENT_ALLOWED_FORMATS = ['image/jpeg', 'image/png', 'application/pdf'];
const DOCUMENT_DEFAULT_MAX_FILE_BYTES = 5 * 1024 * 1024;
 migrateDocumentRequirements();

function migrateDocumentRequirements() {
  const migrationName = 'document-requirements-v1';
  if (db.prepare('SELECT 1 AS found FROM schema_migrations WHERE name=?').get(migrationName)) return;
  const now = new Date().toISOString();
  withTransaction(() => {
    const insertType = db.prepare('INSERT OR IGNORE INTO document_types (name,active,created_at,updated_at) VALUES (?,1,?,?)');
    const getType = db.prepare('SELECT id FROM document_types WHERE name=?');
    const insertRequirement = db.prepare(`INSERT OR IGNORE INTO document_requirements
      (document_type_id,name,instructions,is_required,allowed_formats,max_file_size_bytes,display_order,active,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,1,?,?)`);
    for (const name of DOCUMENT_FEES_CENTS.keys()) {
      insertType.run(name, now, now);
      const documentType = getType.get(name);
      for (const requirement of DOCUMENT_REQUIREMENT_SEEDS.filter((entry) => entry.document === name)) {
        insertRequirement.run(documentType.id, requirement.name, requirement.instructions, Number(requirement.required), JSON.stringify(DOCUMENT_ALLOWED_FORMATS), DOCUMENT_DEFAULT_MAX_FILE_BYTES, requirement.order, now, now);
      }
    }
    db.prepare('INSERT INTO schema_migrations(name,applied_at) VALUES (?,?)').run(migrationName, now);
  });
}

function migrateAnnouncementCalendarFields() {
  const migrationName = 'announcement-calendar-event-fields-v1';
  if (db.prepare('SELECT 1 AS found FROM schema_migrations WHERE name=?').get(migrationName)) return;
  withTransaction(() => {
    const columns = new Set(db.prepare('PRAGMA table_info(announcements)').all().map((column) => column.name));
    const additions = [
      ['calendar_event', 'INTEGER NOT NULL DEFAULT 0 CHECK (calendar_event IN (0,1))'],
      ['event_date', 'TEXT'],
      ['event_time', 'TEXT'],
      ['event_location', 'TEXT'],
      ['event_category', 'TEXT'],
    ];
    for (const [name, definition] of additions) {
      if (!columns.has(name)) db.exec(`ALTER TABLE announcements ADD COLUMN ${name} ${definition}`);
    }
    db.exec("CREATE INDEX IF NOT EXISTS announcements_calendar_events ON announcements(status,calendar_event,event_date)");
    db.prepare('INSERT INTO schema_migrations(name,applied_at) VALUES (?,?)').run(migrationName, new Date().toISOString());
  });
}

function receiptResponse(row) {
  if (!row) return null;
  const requestDate = row.requested_at ? new Date(row.requested_at) : null;
  const requestReference = row.request_reference || (row.request_id && requestDate && !Number.isNaN(requestDate.getTime())
    ? `DR-${requestDate.getUTCFullYear()}-${String(row.request_id).padStart(6, '0')}`
    : '');
  return {
    barangayName: 'Barangay Indang, Cavite',
    title: 'Official Payment Receipt',
    receiptNumber: row.receipt_number,
    residentName: row.resident_name,
    requestReference,
    document: row.document_name,
    amountPaid: row.amount_cents / 100,
    physicalFee: row.physical_fee_cents / 100,
    digitalCopy: Boolean(row.digital_copy),
    digitalFee: row.digital_fee_cents / 100,
    digitalAvailable: Boolean(row.digital_copy && row.digital_file),
    paidAt: row.paid_at,
    paymentMethod: row.payment_method,
    transactionReference: row.reference_number || '',
    paymentStatus: row.payment_status,
    issuedAt: row.receipt_issued_at || '',
    paymentReference: row.reference_number || '',
    transactionId: row.transaction_id || row.transaction_reference || '',
    reviewedAt: row.reviewed_at || row.paid_at || '',
    verificationStatus: row.verification_status || '',
    paymentId: row.payment_id || row.id || null,
  };
}

function mapDocumentRequest(row, history = []) {
  const date = new Date(row.requested_at);
  const reference = `DR-${date.getUTCFullYear()}-${String(row.id).padStart(6, '0')}`;
  const payment = row.payment_id ? {
    id: row.payment_id,
    method: row.payment_method,
    referenceNumber: row.payment_reference_number || '',
    proofName: row.payment_proof_name || '',
    proofMimeType: row.payment_proof_mime_type || '',
    proofSizeBytes: row.payment_proof_size_bytes || 0,
    status: row.payment_status,
    reason: row.payment_reason || '',
    submittedAt: row.payment_submitted_at,
    reviewedAt: row.payment_reviewed_at,
    paidAt: row.payment_paid_at,
    receiptNumber: row.payment_receipt_number,
    amount: row.payment_amount_cents / 100,
  } : null;
  const paymentStatus = payment?.status || (row.receipt_id ? 'Paid' : (row.fee_cents > 0 ? 'Unpaid' : 'Not Required'));
  const statusLabel = row.processing_status === 'Released' ? 'Released'
    : row.processing_status === 'Ready for Release' ? 'Ready for Release'
      : row.processing_status === 'Processing' ? 'Processing'
        : row.status === 'Pending' ? 'Pending Review'
    : row.status === 'Approved' && row.fee_cents > 0 && paymentStatus !== 'Verified' && !row.receipt_id ? 'Approved - Awaiting Payment'
      : row.status === 'Ready for Pickup' ? 'Ready for Release'
        : row.status === 'Completed' ? 'Released' : row.status;
  const digitalFileExists = Boolean(row.digital_file && readValidDigitalUpload(row));
  const digitalAvailable = Boolean(row.digital_copy && digitalFileExists && row.processing_status === 'Released');
  const digitalDeliveryStatus = !row.digital_copy
    ? 'Not included'
    : !digitalFileExists
      ? 'Unavailable'
      : row.processing_status === 'Released'
        ? 'Available'
        : 'Pending release';
  return {
    id: row.id,
    reference,
    document: row.document_name,
    resident: row.resident_name,
    mobile: row.mobile,
    address: row.address,
    purpose: row.purpose,
    fulfillment: row.fulfillment,
    fee: `â‚±${(row.fee_cents / 100).toFixed(2)}`,
    physicalFee: row.physical_fee_cents / 100,
    digitalCopy: Boolean(row.digital_copy),
    digitalFee: row.digital_fee_cents / 100,
    digitalAvailable,
    digitalDeliveryStatus,
    digitalAvailableAt: digitalAvailable ? row.digital_released_at || row.digital_uploaded_at || null : null,
    digitalUploadedAt: digitalFileExists ? row.digital_uploaded_at || null : null,
    digitalFileName: digitalFileExists ? row.digital_file_name || '' : '',
    digitalFileMimeType: digitalFileExists ? row.digital_file_mime_type || '' : '',
    status: row.status,
    statusLabel,
    processingStatus: row.processing_status || (row.status === 'Ready for Pickup' ? 'Ready for Release' : row.status === 'Completed' ? 'Released' : 'Not Started'),
    paymentStatus,
    payment,
    rejectionReason: row.rejection_reason || '',
    requested: row.requested_at,
    timeline: history,
    documentRequirements: row.documentRequirements || [],
    attachments: (row.attachments || []).map((attachment) => ({
      id: attachment.id,
      requirementId: attachment.requirement_id,
      requirement: attachment.requirement_name_snapshot,
      instructions: attachment.requirement_instructions_snapshot,
      required: Boolean(attachment.requirement_required_snapshot),
      allowedFormats: JSON.parse(attachment.requirement_allowed_formats_snapshot),
      maxFileSizeBytes: attachment.requirement_max_file_size_bytes_snapshot,
      displayOrder: attachment.requirement_display_order_snapshot,
      originalFilename: attachment.original_filename,
      mimeType: attachment.mime_type,
      fileSizeBytes: attachment.file_size_bytes,
      uploadedAt: attachment.uploaded_at,
    })),
    paymentReceipt: receiptResponse(row.receipt_id ? {
      receipt_number: row.receipt_number,
      resident_name: row.receipt_resident_name,
      document_name: row.receipt_document_name,
      amount_cents: row.amount_cents,
      physical_fee_cents: row.receipt_physical_fee_cents,
      digital_copy: row.receipt_digital_copy,
      digital_fee_cents: row.receipt_digital_fee_cents,
      paid_at: row.paid_at,
      payment_method: row.receipt_payment_method,
      payment_status: row.receipt_payment_status,
      reference_number: row.payment_reference_number,
      transaction_id: row.payment_id || row.receipt_id,
      reviewed_at: row.payment_reviewed_at || row.paid_at,
      request_id: row.id,
      requested_at: row.requested_at,
      receipt_issued_at: row.receipt_issued_at,
    } : payment?.status === 'Verified' ? {
      receipt_number: payment.receiptNumber,
      resident_name: row.resident_name,
      document_name: row.document_name,
      amount_cents: row.payment_amount_cents,
      physical_fee_cents: row.physical_fee_cents,
      digital_copy: row.digital_copy,
      digital_fee_cents: row.digital_fee_cents,
      paid_at: row.payment_paid_at,
      payment_method: row.payment_method,
      payment_status: 'Paid',
      reference_number: payment.referenceNumber,
      transaction_id: payment.id,
      reviewed_at: row.payment_reviewed_at,
      receipt_issued_at: row.payment_issued_at,
      requested_at: row.requested_at,
      request_id: row.id,
    } : null),
  };
}

function mapDocumentRequirement(row) {
  return {
    id: row.id,
    name: row.name,
    instructions: row.instructions,
    required: Boolean(row.is_required),
    allowedFormats: JSON.parse(row.allowed_formats),
    maxFileSizeBytes: row.max_file_size_bytes,
    displayOrder: row.display_order,
    active: Boolean(row.active),
  };
}

function getActiveDocumentRequirements(documentName) {
  const type = db.prepare('SELECT id FROM document_types WHERE name=?').get(documentName);
  if (!type) return [];
  return db.prepare('SELECT * FROM document_requirements WHERE document_type_id=? AND active=1 ORDER BY display_order,id')
    .all(type.id)
    .map(mapDocumentRequirement);
}

function getRequestAttachments(requestId) {
  return db.prepare(`SELECT id,requirement_id,original_filename,mime_type,file_size_bytes,uploaded_at,
    requirement_name_snapshot,requirement_instructions_snapshot,requirement_required_snapshot,
    requirement_allowed_formats_snapshot,requirement_max_file_size_bytes_snapshot,requirement_display_order_snapshot
    FROM document_request_attachments WHERE request_id=? ORDER BY requirement_display_order_snapshot,id`).all(requestId);
}

function validateDocumentAttachments(documentName, attachments) {
  if (attachments === undefined) attachments = [];
  if (!Array.isArray(attachments) || attachments.length > 10) throw new Error('Provide valid document requirement attachments.');
  const type = db.prepare('SELECT id FROM document_types WHERE name=? AND active=1').get(documentName);
  if (!type) throw new Error('Choose an available document type.');
  const requirements = db.prepare(`SELECT * FROM document_requirements WHERE document_type_id=? AND active=1 ORDER BY display_order,id`).all(type.id);
  const byId = new Map(requirements.map((item) => [item.id, item]));
  const seen = new Set();
  const validated = [];
  let totalBytes = 0;
  for (const attachment of attachments) {
    if (!attachment || !Number.isSafeInteger(attachment.requirementId) || seen.has(attachment.requirementId)) throw new Error('Each requirement may have one attachment.');
    const requirement = byId.get(attachment.requirementId);
    const multipartBytes = Buffer.isBuffer(attachment.fileData);
    if (!requirement || !validText(attachment.name, 200) || typeof attachment.mimeType !== 'string' || (!multipartBytes && typeof attachment.data !== 'string')) throw new Error('An attachment does not match an active requirement for this document.');
    seen.add(attachment.requirementId);
    const allowedFormats = JSON.parse(requirement.allowed_formats);
    const match = multipartBytes ? null : /^data:(image\/jpeg|image\/png|application\/pdf);base64,([A-Za-z0-9+/]+={0,2})$/.exec(attachment.data);
    const mimeType = multipartBytes ? attachment.mimeType.toLowerCase() : match?.[1];
    if (!mimeType || (!multipartBytes && mimeType !== attachment.mimeType) || !allowedFormats.includes(mimeType)) throw new Error(`${requirement.name} must use an allowed file format.`);
    const base64 = match?.[2];
    const bytes = multipartBytes ? attachment.fileData : Buffer.from(base64 || '', 'base64');
    if (!bytes.length || (!multipartBytes && bytes.toString('base64') !== base64) || bytes.length > requirement.max_file_size_bytes) throw new Error(`${requirement.name} exceeds its file size limit or is invalid.`);
    totalBytes += bytes.length;
    if (totalBytes > 10 * 1024 * 1024) throw new Error('Combined attachment size must not exceed 10 MiB.');
    let ext;
    if (mimeType === 'image/jpeg') {
      if (!validateJpeg(bytes)) throw new Error(`${requirement.name} does not contain valid image data for its file type.`);
      ext = 'jpg';
    } else if (mimeType === 'image/png') {
      if (!validatePng(bytes)) throw new Error(`${requirement.name} does not contain valid image data for its file type.`);
      ext = 'png';
    } else {
      const hasPdfHeader = bytes.subarray(0, 8).toString('ascii').startsWith('%PDF-');
      const tail = bytes.subarray(Math.max(0, bytes.length - 2048)).toString('latin1');
      if (!hasPdfHeader || !tail.includes('%%EOF')) throw new Error(`${requirement.name} does not contain a valid PDF file.`);
      ext = 'pdf';
    }
    const safeName = attachment.name.replace(/[/\\]/g, '_').replace(/[\x00-\x1f\x7f]/g, '').trim();
    if (!safeName || safeName === '.' || safeName === '..') throw new Error('Provide a valid attachment filename.');
    const extension = safeName.split('.').pop().toLowerCase();
    const expectedExtension = mimeType === 'image/jpeg' ? ['jpg','jpeg'] : mimeType === 'image/png' ? ['png'] : ['pdf'];
    if (!expectedExtension.includes(extension)) throw new Error(`${requirement.name} filename extension must match its file type.`);
    validated.push({ requirement, originalFilename: safeName, mimeType, data: bytes, ext, allowedFormats });
  }
  for (const requirement of requirements) {
    if (requirement.is_required && !seen.has(requirement.id)) throw new Error(`Attach the required document: ${requirement.name}.`);
  }
  return validated;
}

function saveDocumentAttachment(attachment) {
  const privateFilename = `${randomBytes(24).toString('hex')}.${attachment.ext}`;
  const path = resolve(PRIVATE_UPLOAD_DIR, privateFilename);
  try { writeFileSync(path, attachment.data, { flag: 'wx', mode: 0o600 }); }
  catch (error) { try { if (existsSync(path)) unlinkSync(path); } catch {} throw error; }
  return privateFilename;
}

function createReceiptPdf(receipt) {
  const safe = (value) => String(value ?? '').replace(/[^\x20-\x7E]/g, '?').replace(/([\\()])/g, '\\$1').slice(0, 180);
  const lines = [
    'e-Barangay - Indang, Cavite',
    'OFFICIAL PAYMENT RECEIPT',
    `Receipt number: ${receipt.receiptNumber}`,
    `Resident: ${receipt.residentName}`,
    `Document request: ${receipt.requestReference}`,
    `Document type: ${receipt.document}`,
    `Amount paid: PHP ${(receipt.amountCents / 100).toFixed(2)}`,
    `Payment method: ${receipt.paymentMethod}`,
    `Payment date: ${receipt.paidAt}`,
    `Transaction/reference: ${receipt.referenceNumber || 'Not applicable'}`,
    `Issued: ${receipt.issuedAt}`,
    'Barangay Indang, Cavite',
  ];
  const commands = ['BT', '/F1 16 Tf', '50 790 Td', `(${safe(lines[0])}) Tj`, '/F1 12 Tf'];
  for (const line of lines.slice(1)) commands.push('0 -30 Td', `(${safe(line)}) Tj`);
  commands.push('ET');
  const stream = `${commands.join('\n')}\n`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${Buffer.byteLength(stream, 'ascii')} >>\nstream\n${stream}endstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(pdf, 'ascii'));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xrefOffset = Buffer.byteLength(pdf, 'ascii');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, 'ascii');
}

function saveOfficialReceipt(receipt) {
  const filename = `receipt-${randomBytes(24).toString('hex')}.pdf`;
  writeFileSync(resolve(PRIVATE_UPLOAD_DIR, filename), createReceiptPdf(receipt), { flag: 'wx', mode: 0o600 });
  return filename;
}

const MAX_REGISTRATION_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_REGISTRATION_BODY_BYTES = 8 * 1024 * 1024;
const MAX_VALIDATED_IMAGE_PIXELS = 12 * 1024 * 1024;

const PNG_CRC_TABLE = Array.from({ length: 256 }, (_, value) => {
  let current = value;
  for (let bit = 0; bit < 8; bit += 1) current = (current & 1) ? (0xedb88320 ^ (current >>> 1)) : (current >>> 1);
  return current >>> 0;
});

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = PNG_CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function validatePng(data) {
  const signature = Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]);
  if (data.length < 45 || !data.subarray(0, 8).equals(signature)) return false;
  let offset = 8, width = 0, height = 0, bitDepth = 0, colorType = -1, interlace = 0, seenHeader = false, seenData = false, ended = false;
  const compressed = [];
  while (offset + 12 <= data.length) {
    const length = data.readUInt32BE(offset);
    if (length > MAX_REGISTRATION_IMAGE_BYTES || offset + 12 + length > data.length) return false;
    const type = data.toString('ascii', offset + 4, offset + 8);
    const chunk = data.subarray(offset + 4, offset + 8 + length);
    if (crc32(chunk) !== data.readUInt32BE(offset + 8 + length)) return false;
    const payloadStart = offset + 8;
    if (!seenHeader && type !== 'IHDR') return false;
    if (type === 'IHDR') {
      if (seenHeader || length !== 13 || offset !== 8) return false;
      width = data.readUInt32BE(payloadStart); height = data.readUInt32BE(payloadStart + 4);
      bitDepth = data[payloadStart + 8]; colorType = data[payloadStart + 9];
      if (!width || !height || width * height > MAX_VALIDATED_IMAGE_PIXELS) return false;
      const supportedDepths = { 0: [1,2,4,8,16], 2: [8,16], 3: [1,2,4,8], 4: [8,16], 6: [8,16] };
      if (!supportedDepths[colorType]?.includes(bitDepth) || data[payloadStart + 10] !== 0 || data[payloadStart + 11] !== 0) return false;
      interlace = data[payloadStart + 12]; if (interlace > 1) return false;
      seenHeader = true;
    } else if (type === 'IDAT') {
      if (ended) return false;
      seenData = true; compressed.push(data.subarray(payloadStart, payloadStart + length));
    } else if (type === 'IEND') {
      if (length !== 0 || !seenData) return false;
      ended = true; offset += 12;
      if (offset !== data.length) return false;
      break;
    } else if (seenData && /^[A-Z]/.test(type)) return false;
    offset += 12 + length;
  }
  if (!ended || !seenHeader || !seenData) return false;
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType];
  const passes = interlace === 0 ? [[0,0,1,1]] : [[0,0,8,8],[4,0,8,8],[0,4,4,8],[2,0,4,4],[0,2,2,4],[1,0,2,2],[0,1,1,2]];
  let decodedLength = 0;
  const rowLengths = [];
  for (const [startX,startY,stepX,stepY] of passes) {
    const passWidth = width <= startX ? 0 : Math.ceil((width - startX) / stepX);
    const passHeight = height <= startY ? 0 : Math.ceil((height - startY) / stepY);
    if (!passWidth || !passHeight) continue;
    const rowLength = Math.ceil(passWidth * channels * bitDepth / 8) + 1;
    decodedLength += rowLength * passHeight;
    rowLengths.push({ rowLength, passHeight });
  }
  if (decodedLength > 64 * 1024 * 1024) return false;
  let pixels;
  try { pixels = inflateSync(Buffer.concat(compressed), { maxOutputLength: decodedLength + 1 }); } catch { return false; }
  if (pixels.length !== decodedLength) return false;
  let pixelOffset = 0;
  for (const { rowLength, passHeight } of rowLengths) {
    for (let row = 0; row < passHeight; row += 1) {
      if (pixels[pixelOffset] > 4) return false;
      pixelOffset += rowLength;
    }
  }
  return true;
}

function validateJpeg(data) {
  if (data.length < 16 || data[0] !== 0xff || data[1] !== 0xd8 || data[data.length - 2] !== 0xff || data[data.length - 1] !== 0xd9) return false;
  let offset = 2, hasFrame = false, hasScan = false;
  while (offset < data.length - 2) {
    if (data[offset] !== 0xff) return false;
    while (data[offset] === 0xff) offset += 1;
    const marker = data[offset++];
    if (marker === 0xd9) break;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (offset + 2 > data.length) return false;
    const length = data.readUInt16BE(offset);
    if (length < 2 || offset + length > data.length) return false;
    if ([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)) {
      if (length < 8) return false;
      const height = data.readUInt16BE(offset + 3), width = data.readUInt16BE(offset + 5);
      if (!width || !height || width * height > MAX_VALIDATED_IMAGE_PIXELS) return false;
      hasFrame = true;
    }
    offset += length;
    if (marker === 0xda) { hasScan = offset < data.length - 2; break; }
  }
  return hasFrame && hasScan;
}

function validateWebp(data) {
  if (data.length < 25 || data.toString('ascii',0,4) !== 'RIFF' || data.toString('ascii',8,12) !== 'WEBP' || data.readUInt32LE(4) !== data.length - 8) return false;
  let offset = 12, hasImageChunk = false;
  while (offset + 8 <= data.length) {
    const kind = data.toString('ascii',offset,offset + 4), length = data.readUInt32LE(offset + 4), start = offset + 8;
    if (start + length + (length & 1) > data.length) return false;
    if (kind === 'VP8 ' && length >= 10) {
      if ((data[start] & 1) !== 0 || data[start + 3] !== 0x9d || data[start + 4] !== 0x01 || data[start + 5] !== 0x2a) return false;
      const width = data.readUInt16LE(start + 6) & 0x3fff, height = data.readUInt16LE(start + 8) & 0x3fff;
      if (!width || !height || width * height > MAX_VALIDATED_IMAGE_PIXELS) return false;
      hasImageChunk = true;
    } else if (kind === 'VP8L' && length >= 5) {
      if (data[start] !== 0x2f) return false;
      const bits = data.readUInt32LE(start + 1), width = (bits & 0x3fff) + 1, height = ((bits >>> 14) & 0x3fff) + 1;
      if (width * height > MAX_VALIDATED_IMAGE_PIXELS) return false;
      hasImageChunk = true;
    } else if (kind === 'VP8X' && length !== 10) return false;
    offset = start + length + (length & 1);
  }
  return offset === data.length && hasImageChunk;
}

function parseImage(value, label, optional = false) {
  if (optional && !value) return null;
  if (typeof value !== 'string' || value.length > Math.ceil(MAX_REGISTRATION_IMAGE_BYTES * 4 / 3) + 128) throw new Error(`${label} must be an image no larger than 5 MiB.`);
  const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(value);
  if (!match) throw new Error(`${label} must be a JPEG, PNG, or WebP image.`);
  const data = Buffer.from(match[2], 'base64');
  if (!data.length || data.length > MAX_REGISTRATION_IMAGE_BYTES) throw new Error(`${label} must be an image no larger than 5 MiB.`);
  const isJpeg = match[1] === 'jpeg' && validateJpeg(data);
  const isPng = match[1] === 'png' && validatePng(data);
  const isWebp = match[1] === 'webp' && validateWebp(data);
  if (!isJpeg && !isPng && !isWebp) throw new Error(`${label} does not contain valid image data for its file type.`);
  return { data, ext: match[1] === 'jpeg' ? 'jpg' : match[1] };
}
function saveImage(image) {
  if (!image) return null;
  const name = `${randomBytes(24).toString('hex')}.${image.ext}`;
  const path=resolve(PRIVATE_UPLOAD_DIR,name);
  try { writeFileSync(path,image.data,{flag:'wx',mode:0o600}); }
  catch (error) { try { if(existsSync(path))unlinkSync(path); } catch {} throw error; }
  return name;
}

function readRawBody(req, maxBytes = 16 * 1024) {
  return new Promise((resolveBody, rejectBody) => {
    const chunks=[]; let bytes=0;
    req.on('data',(chunk)=>{bytes+=chunk.length;if(bytes>maxBytes){rejectBody(new Error('Request body too large'));req.destroy();return;}chunks.push(chunk);});
    req.on('end',()=>resolveBody(Buffer.concat(chunks)));
    req.on('error',rejectBody);
  });
}

async function readBody(req, maxBytes = 16 * 1024) {
  const raw = await readRawBody(req, maxBytes);
  try { return JSON.parse(raw.toString('utf8') || '{}'); }
  catch { throw new Error('Invalid JSON'); }
}

async function readDocumentRequestMultipart(req, maxBytes = 16 * 1024 * 1024) {
  const contentType = String(req.headers['content-type'] || '');
  const boundary = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(contentType);
  if (!/^multipart\/form-data\s*;/i.test(contentType) || !boundary) throw new Error('Invalid multipart document request.');
  const boundaryValue = boundary[1] || boundary[2];
  if (!boundaryValue || boundaryValue.length > 200) throw new Error('Invalid multipart boundary.');
  const raw = await readRawBody(req, maxBytes);
  const delimiter = Buffer.from(`--${boundaryValue}`);
  const separator = Buffer.from(`\r\n--${boundaryValue}`);
  const fields = new Map();
  const files = new Map();
  let cursor = raw.indexOf(delimiter);
  if (cursor !== 0) throw new Error('Invalid multipart body.');
  while (cursor >= 0) {
    cursor += delimiter.length;
    if (raw.subarray(cursor, cursor + 2).equals(Buffer.from('--'))) break;
    if (!raw.subarray(cursor, cursor + 2).equals(Buffer.from('\r\n'))) throw new Error('Invalid multipart body.');
    const headerStart = cursor + 2;
    const headerEnd = raw.indexOf(Buffer.from('\r\n\r\n'), headerStart);
    if (headerEnd < 0) throw new Error('Invalid multipart headers.');
    const headers = raw.subarray(headerStart, headerEnd).toString('latin1');
    const disposition = /^content-disposition:\s*form-data;([^\r\n]+)$/im.exec(headers)?.[1] || '';
    const fieldName = /(?:^|;)\s*name="([^"]+)"/i.exec(disposition)?.[1];
    if (!fieldName) throw new Error('Invalid multipart field.');
    const dataStart = headerEnd + 4;
    const nextBoundary = raw.indexOf(separator, dataStart);
    if (nextBoundary < 0) throw new Error('Invalid multipart termination.');
    const content = raw.subarray(dataStart, nextBoundary);
    const filename = /(?:^|;)\s*filename="([^"]*)"/i.exec(disposition)?.[1];
    if (filename !== undefined) {
      const attachmentId = /^attachment_(\d+)$/.exec(fieldName)?.[1];
      const mimeType = /^content-type:\s*([^\r\n]+)/im.exec(headers)?.[1]?.trim().toLowerCase();
      if (!attachmentId || files.has(attachmentId) || !mimeType) throw new Error('Invalid document attachment part.');
      files.set(attachmentId, { name: filename, mimeType, data: content });
    } else {
      if (fields.has(fieldName)) throw new Error('Duplicate multipart field.');
      fields.set(fieldName, content.toString('utf8'));
    }
    cursor = nextBoundary + 2;
  }
  let requestFields;
  let metadata;
  try {
    requestFields = JSON.parse(fields.get('request') || '');
    metadata = JSON.parse(fields.get('attachmentMetadata') || '');
  } catch { throw new Error('Invalid document request metadata.'); }
  if (!requestFields || typeof requestFields !== 'object' || Array.isArray(requestFields) || !Array.isArray(metadata) || metadata.length > 10) {
    throw new Error('Invalid document request metadata.');
  }
  const attachments = metadata.map((item) => {
    if (!item || !Number.isSafeInteger(item.requirementId) || typeof item.name !== 'string' || typeof item.mimeType !== 'string') {
      throw new Error('Invalid document attachment metadata.');
    }
    const file = files.get(String(item.requirementId));
    if (!file) throw new Error('A selected document attachment was not received.');
    files.delete(String(item.requirementId));
    const declaredType = file.mimeType.toLowerCase();
    const metadataType = item.mimeType.toLowerCase();
    // Android document providers and Expo's file-backed FormData can label a
    // real image/PDF as octet-stream. Use the metadata MIME only when generic;
    // validateDocumentAttachments still verifies the bytes and extension.
    if (declaredType !== metadataType && declaredType !== 'application/octet-stream') {
      throw new Error(`Attachment MIME mismatch for requirement ${item.requirementId}: part=${declaredType}, metadata=${metadataType}.`);
    }
    return { requirementId: item.requirementId, name: item.name, mimeType: metadataType, fileData: file.data };
  });
  if (files.size) throw new Error('An unrecognized document attachment was received.');
  return { ...requestFields, attachments };
}

function clientIp(req) {
  const remote = req.socket.remoteAddress || 'unknown';
  if (TRUSTED_PROXY_IPS.has(remote) && typeof req.headers['x-forwarded-for'] === 'string') {
    return req.headers['x-forwarded-for'].split(',')[0].trim() || remote;
  }
  return remote;
}

function throttleKey(type, value) { return hashToken(`${type}:${value}`); }
function limited(keys, now = Date.now()) {
  const query = db.prepare('SELECT blocked_until FROM auth_rate_limits WHERE key_hash=?');
  return keys.some((key) => Number(query.get(key)?.blocked_until || 0) > now);
}
function incrementThrottle(key, { windowMs, threshold, baseLockMs, clearOnSuccess = false }) {
  const now = Date.now();
  db.prepare('DELETE FROM auth_rate_limits WHERE window_started_at<? AND blocked_until<?').run(now - 24 * 60 * 60 * 1000, now);
  const current = db.prepare('SELECT failures,window_started_at FROM auth_rate_limits WHERE key_hash=?').get(key);
  const inWindow = current && now - current.window_started_at < windowMs;
  const failures = inWindow ? current.failures + 1 : 1;
  const windowStartedAt = inWindow ? current.window_started_at : now;
  const lockStep = failures >= threshold ? Math.floor((failures - threshold) / threshold) : -1;
  const previousLockStep = inWindow && current.failures >= threshold ? Math.floor((current.failures - threshold) / threshold) : -1;
  const blockedUntil = lockStep >= 0 ? now + Math.min(baseLockMs * (2 ** Math.max(lockStep, previousLockStep)), 24 * 60 * 60 * 1000) : 0;
  db.prepare(`INSERT INTO auth_rate_limits (key_hash,failures,window_started_at,blocked_until) VALUES (?,?,?,?)
    ON CONFLICT(key_hash) DO UPDATE SET failures=excluded.failures,window_started_at=excluded.window_started_at,blocked_until=excluded.blocked_until`)
    .run(key, failures, windowStartedAt, blockedUntil);
}
function recordLoginFailure(ip, email) {
  incrementThrottle(throttleKey('login-ip', ip), { windowMs: 15 * 60 * 1000, threshold: 10, baseLockMs: 30 * 60 * 1000 });
  incrementThrottle(throttleKey('login-account', email || 'invalid'), { windowMs: 30 * 60 * 1000, threshold: 5, baseLockMs: 30 * 60 * 1000 });
}
function loginLimit(ip, email) {
  return limited([throttleKey('login-ip', ip), throttleKey('login-account', email || 'invalid')]);
}
function clearLoginFailures(ip, email) {
  const remove = db.prepare('DELETE FROM auth_rate_limits WHERE key_hash=?');
  remove.run(throttleKey('login-ip', ip));
  remove.run(throttleKey('login-account', email || 'invalid'));
}
function registrationLimit(ip) {
  const key = throttleKey('registration-ip', ip);
  const now = Date.now();
  const entry = db.prepare('SELECT failures,window_started_at FROM auth_rate_limits WHERE key_hash=?').get(key);
  return Boolean(entry && now - entry.window_started_at < 60 * 60 * 1000 && entry.failures >= 5);
}
function recordRegistrationAttempt(ip) {
  incrementThrottle(throttleKey('registration-ip', ip), { windowMs: 60 * 60 * 1000, threshold: 5, baseLockMs: 60 * 60 * 1000 });
}
function registrationAccountLimit(email) { return limited([throttleKey('registration-account', email || 'invalid')]); }
function recordRegistrationAccountAttempt(email) {
  incrementThrottle(throttleKey('registration-account', email || 'invalid'), { windowMs: 24 * 60 * 60 * 1000, threshold: 3, baseLockMs: 60 * 60 * 1000 });
}
function recoveryLimit(ip, email) {
  return limited([throttleKey('recovery-ip', ip), throttleKey('recovery-account', email || 'invalid')]);
}
function recordRecoveryFailure(ip, email) {
  incrementThrottle(throttleKey('recovery-ip', ip), { windowMs: 60 * 60 * 1000, threshold: 20, baseLockMs: 30 * 60 * 1000 });
  incrementThrottle(throttleKey('recovery-account', email || 'invalid'), { windowMs: 60 * 60 * 1000, threshold: 5, baseLockMs: 30 * 60 * 1000 });
}
function clearRecoveryFailures(ip, email) {
  const remove = db.prepare('DELETE FROM auth_rate_limits WHERE key_hash=?');
  remove.run(throttleKey('recovery-ip', ip));
  remove.run(throttleKey('recovery-account', email || 'invalid'));
}

async function handle(req, res) {
  setHeaders(req, res);
  const origin = req.headers.origin;
  if (origin && !ALLOWED_ORIGINS.has(origin)) {
    sendJson(res, 403, { error: 'This origin is not allowed to access the API.' });
    return;
  }
  if (IS_PRODUCTION && (!TRUSTED_PROXY_IPS.has(req.socket.remoteAddress || '') || !String(req.headers['x-forwarded-proto'] || '').split(',').every((protocol) => protocol.trim().toLowerCase() === 'https'))) {
    sendJson(res, 426, { error: 'HTTPS is required.' });
    return;
  }
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }
  const url = new URL(req.url, 'http://localhost');
  if (req.method === 'GET' && url.pathname === '/health') {
    db.prepare('SELECT COUNT(*) AS account_count FROM users').get();
    sendJson(res, 200, { status: 'ok', build: API_BUILD });
    return;
  }
  if (req.method === 'GET' && url.pathname === '/announcements') {
    const rows=db.prepare("SELECT * FROM announcements WHERE status='Published' ORDER BY display_date DESC,id DESC").all();
    sendJson(res,200,{announcements:rows.map(mapAnnouncement)});return;
  }
  if (req.method === 'GET' && url.pathname === '/admin/dashboard/summary') {
    const session=getSession(req);if(!session||session.role!=='admin'){sendJson(res,403,{error:'Administrator access is required.'});return;}
    const counts={
      pendingRequests:db.prepare("SELECT COUNT(*) AS count FROM document_requests WHERE status='Pending'").get().count,
      approvedRequests:db.prepare("SELECT COUNT(*) AS count FROM document_requests WHERE status='Approved'").get().count,
      rejectedRequests:db.prepare("SELECT COUNT(*) AS count FROM document_requests WHERE status='Rejected'").get().count,
      pendingResidentAccounts:db.prepare("SELECT COUNT(*) AS count FROM registration_applications WHERE status='Pending'").get().count,
      newIncidentReports:db.prepare("SELECT COUNT(*) AS count FROM incident_reports WHERE status='New'").get().count,
      publishedAnnouncements:db.prepare("SELECT COUNT(*) AS count FROM announcements WHERE status='Published'").get().count,
    };
    sendJson(res,200,{counts});return;
  }
  const adminActivityDetailRoute=/^\/admin\/activity\/(\d+)$/.exec(url.pathname);
  if (adminActivityDetailRoute && req.method === 'GET') {
    const session=getSession(req);if(!session||session.role!=='admin'){sendJson(res,403,{error:'Administrator access is required.'});return;}
    const row=db.prepare('SELECT a.*,u.email AS actor_email FROM admin_activity a LEFT JOIN users u ON u.id=a.actor_user_id WHERE a.id=?').get(Number(adminActivityDetailRoute[1]));
    if(!row){sendJson(res,404,{error:'Activity record not found.'});return;}
    sendJson(res,200,{activity:mapActivity(row)});return;
  }
  if (req.method === 'GET' && url.pathname === '/admin/activity') {
    const session=getSession(req);if(!session||session.role!=='admin'){sendJson(res,403,{error:'Administrator access is required.'});return;}
    const requestedLimit=url.searchParams.get('limit');
    if(requestedLimit!==null&&(!/^\d+$/.test(requestedLimit)||Number(requestedLimit)<1||Number(requestedLimit)>100)){sendJson(res,400,{error:'Activity limit must be between 1 and 100.'});return;}
    const rows=requestedLimit
      ? db.prepare('SELECT a.*,u.email AS actor_email FROM admin_activity a LEFT JOIN users u ON u.id=a.actor_user_id ORDER BY a.occurred_at DESC,a.id DESC LIMIT ?').all(Number(requestedLimit))
      : db.prepare('SELECT a.*,u.email AS actor_email FROM admin_activity a LEFT JOIN users u ON u.id=a.actor_user_id ORDER BY a.occurred_at DESC,a.id DESC').all();
    sendJson(res,200,{activities:rows.map(mapActivity)});return;
  }
  if ((req.method === 'GET' && url.pathname === '/document-payment-methods') || (req.method === 'PATCH' && url.pathname === '/admin/document-payment-methods')) {
    const session = getSession(req);
    const isAdminUpdate = req.method === 'PATCH';
    if (!session || (isAdminUpdate ? session.role !== 'admin' : !['admin','resident'].includes(session.role))) {
      sendJson(res,403,{error:isAdminUpdate?'Administrator access is required.':'A signed-in account is required.'}); return;
    }
    if (isAdminUpdate) {
      let body; try { body = await readBody(req,2_100_000); } catch { sendJson(res,400,{error:'Invalid payment method settings.'}); return; }
      if (!Array.isArray(body.methods) || body.methods.length !== DOCUMENT_PAYMENT_METHODS.length
        || new Set(body.methods.map((item) => item?.method)).size !== DOCUMENT_PAYMENT_METHODS.length
        || body.methods.some((item) => !DOCUMENT_PAYMENT_METHODS.includes(item?.method) || typeof item.enabled !== 'boolean' || typeof item.instructions !== 'string' || item.instructions.length > 500
          || (item.accountNumber !== undefined && (typeof item.accountNumber !== 'string' || item.accountNumber.length > 40))
          || (item.accountName !== undefined && (typeof item.accountName !== 'string' || item.accountName.length > 120))
          || (item.qrCodeDataUri !== undefined && (typeof item.qrCodeDataUri !== 'string' || item.qrCodeDataUri.length > 2_000_000 || (item.qrCodeDataUri && !/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+=*$/.test(item.qrCodeDataUri)))))) {
        sendJson(res,400,{error:'Provide valid GCash and Maya settings, account details, and payment instructions.'}); return;
      }
      const changedAt = new Date().toISOString();
      withTransaction(() => {
        const updateMethod = db.prepare('UPDATE document_payment_methods SET enabled=?,instructions=?,updated_by=?,updated_at=? WHERE method=?');
        const updateDetails = db.prepare(`INSERT INTO document_payment_method_details(method,account_number,account_name,instructions,qr_code_data_uri,updated_by,updated_at)
          VALUES(?,?,?,?,?,?,?) ON CONFLICT(method) DO UPDATE SET account_number=excluded.account_number,account_name=excluded.account_name,instructions=excluded.instructions,qr_code_data_uri=excluded.qr_code_data_uri,updated_by=excluded.updated_by,updated_at=excluded.updated_at`);
        for (const item of body.methods) {
          updateMethod.run(Number(item.enabled),item.instructions.trim(),session.id,changedAt,item.method);
          if (item.accountNumber !== undefined || item.accountName !== undefined || item.qrCodeDataUri !== undefined) {
            updateDetails.run(item.method,(item.accountNumber || '').trim(),(item.accountName || '').trim(),item.instructions.trim(),item.qrCodeDataUri || '',session.id,changedAt);
          }
        }
      });
    }
    const methods = db.prepare(`SELECT m.method,m.enabled,m.instructions,d.account_number,d.account_name,d.qr_code_data_uri
      FROM document_payment_methods m LEFT JOIN document_payment_method_details d ON d.method=m.method
      WHERE m.method IN ('GCash','Maya') ORDER BY CASE m.method WHEN 'GCash' THEN 0 ELSE 1 END`).all()
      .map((item) => ({ method:item.method, enabled:Boolean(item.enabled), instructions:item.instructions || '', accountNumber:item.account_number || '', accountName:item.account_name || '', qrCodeDataUri:item.qr_code_data_uri || '' }));
    sendJson(res,200,{methods}); return;
  }

  if (req.method === 'GET' && url.pathname === '/document-catalog') {
    const session=getSession(req);if(!session||session.role!=='resident'||session.verificationStatus!=='Verified'){sendJson(res,403,{error:'A verified resident account is required to view document pricing.'});return;}
    const documents=Array.from(DOCUMENT_FEES_CENTS,([name,fees])=>{
      const type=db.prepare('SELECT id FROM document_types WHERE name=? AND active=1').get(name);
      const requirements=type?db.prepare('SELECT * FROM document_requirements WHERE document_type_id=? AND active=1 ORDER BY display_order,id').all(type.id).map(mapDocumentRequirement):[];
      return {name,physicalFeeCents:fees.physical,digitalFeeCents:fees.digital,digitalAvailable:name==='Solicitation',requirements};
    });
    sendJson(res,200,{documents});return;
  }
  if (url.pathname === '/admin/document-requirements' && req.method === 'GET') {
    const session=getSession(req);if(!session||session.role!=='admin'){sendJson(res,403,{error:'Administrator access is required.'});return;}
    const rows=db.prepare(`SELECT r.*,t.name AS document_type FROM document_requirements r JOIN document_types t ON t.id=r.document_type_id ORDER BY t.name,r.display_order,r.id`).all();
    sendJson(res,200,{requirements:rows.map((row)=>({...mapDocumentRequirement(row),documentType:row.document_type}))});return;
  }
  if (url.pathname === '/admin/document-requirements' && req.method === 'POST') {
    const session=getSession(req);if(!session||session.role!=='admin'){sendJson(res,403,{error:'Administrator access is required.'});return;}
    let body;try{body=await readBody(req);}catch{sendJson(res,400,{error:'Invalid document requirement.'});return;}
    const type=db.prepare('SELECT id FROM document_types WHERE name=? AND active=1').get(body.documentType);
    if(!type||!validText(body.name,160)||typeof body.instructions!=='string'||body.instructions.length>1000||typeof body.required!=='boolean'||!Array.isArray(body.allowedFormats)||!body.allowedFormats.length||body.allowedFormats.some((format)=>!DOCUMENT_ALLOWED_FORMATS.includes(format))||!Number.isSafeInteger(body.maxFileSizeBytes)||body.maxFileSizeBytes<1||body.maxFileSizeBytes>DOCUMENT_DEFAULT_MAX_FILE_BYTES||!Number.isSafeInteger(body.displayOrder)||body.displayOrder<0||typeof body.active!=='boolean'){
      sendJson(res,400,{error:'Provide a valid document type and requirement configuration.'});return;
    }
    const now=new Date().toISOString();
    try {
      const result=withTransaction(()=>db.prepare(`INSERT INTO document_requirements (document_type_id,name,instructions,is_required,allowed_formats,max_file_size_bytes,display_order,active,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)`).run(type.id,body.name.trim(),body.instructions.trim(),Number(body.required),JSON.stringify([...new Set(body.allowedFormats)]),body.maxFileSizeBytes,body.displayOrder,Number(body.active),now,now));
      const row=db.prepare('SELECT * FROM document_requirements WHERE id=?').get(Number(result.lastInsertRowid));
      sendJson(res,201,{requirement:{...mapDocumentRequirement(row),documentType:body.documentType}});
    } catch(error) { if(/SQLITE_CONSTRAINT_UNIQUE|UNIQUE constraint failed/i.test(error.message||'')){sendJson(res,409,{error:'A requirement with that name already exists for this document type.'});return;} throw error; }
    return;
  }
  if (req.method === 'GET' && url.pathname === '/document-request-notifications') {
    const session=getSession(req);
    if(!session||!['admin','resident'].includes(session.role)){sendJson(res,403,{error:'A signed-in account is required.'});return;}
    const count=session.role==='admin'
      ? db.prepare("SELECT COUNT(*) AS count FROM document_request_notifications WHERE recipient_role='admin' AND seen_at IS NULL").get().count
      : db.prepare("SELECT COUNT(*) AS count FROM document_request_notifications WHERE recipient_role='resident' AND recipient_user_id=? AND seen_at IS NULL").get(session.id).count;
    sendJson(res,200,{count});return;
  }
  if (req.method === 'GET' && url.pathname === '/admin/document-request-notifications') {
    const session=getSession(req);
    if(!session||session.role!=='admin'){sendJson(res,403,{error:'Administrator access is required.'});return;}
    const notifications=db.prepare(`SELECT n.id,n.request_id,n.event_key,n.created_at,n.seen_at,d.resident_name,d.document_name,d.requested_at
      FROM document_request_notifications n JOIN document_requests d ON d.id=n.request_id
      WHERE n.recipient_role='admin' ORDER BY n.created_at DESC,n.id DESC LIMIT 100`).all();
    sendJson(res,200,{notifications:notifications.map((item)=>({id:item.id,requestId:item.request_id,eventKey:item.event_key,createdAt:item.created_at,seenAt:item.seen_at,resident:item.resident_name,document:item.document_name,reference:`DR-${new Date(item.requested_at).getUTCFullYear()}-${String(item.request_id).padStart(6,'0')}`,type:item.event_key.includes(':payment-submitted:')?'payment_submission':'document_request'}))});return;
  }
  if (req.method === 'POST' && url.pathname === '/admin/document-request-notifications/read') {
    const session=getSession(req);
    if(!session||session.role!=='admin'){sendJson(res,403,{error:'Administrator access is required.'});return;}
    const now=new Date().toISOString();
    withTransaction(()=>db.prepare("UPDATE document_request_notifications SET seen_at=? WHERE recipient_role='admin' AND seen_at IS NULL").run(now));
    sendJson(res,200,{readAt:now});return;
  }
  const adminRequirementRoute=/^\/admin\/document-requirements\/(\d+)$/.exec(url.pathname);
  if(adminRequirementRoute&&req.method==='PATCH'){
    const session=getSession(req);if(!session||session.role!=='admin'){sendJson(res,403,{error:'Administrator access is required.'});return;}
    let body;try{body=await readBody(req);}catch{sendJson(res,400,{error:'Invalid document requirement.'});return;}
    const id=Number(adminRequirementRoute[1]);const existing=db.prepare('SELECT r.*,t.name AS document_type FROM document_requirements r JOIN document_types t ON t.id=r.document_type_id WHERE r.id=?').get(id);
    if(!existing){sendJson(res,404,{error:'Document requirement not found.'});return;}
    const next={name:body.name??existing.name,instructions:body.instructions??existing.instructions,required:body.required??Boolean(existing.is_required),allowedFormats:body.allowedFormats??JSON.parse(existing.allowed_formats),maxFileSizeBytes:body.maxFileSizeBytes??existing.max_file_size_bytes,displayOrder:body.displayOrder??existing.display_order,active:body.active??Boolean(existing.active)};
    if(!validText(next.name,160)||typeof next.instructions!=='string'||next.instructions.length>1000||typeof next.required!=='boolean'||!Array.isArray(next.allowedFormats)||!next.allowedFormats.length||next.allowedFormats.some((format)=>!DOCUMENT_ALLOWED_FORMATS.includes(format))||!Number.isSafeInteger(next.maxFileSizeBytes)||next.maxFileSizeBytes<1||next.maxFileSizeBytes>DOCUMENT_DEFAULT_MAX_FILE_BYTES||!Number.isSafeInteger(next.displayOrder)||next.displayOrder<0||typeof next.active!=='boolean'){sendJson(res,400,{error:'Provide a valid document requirement configuration.'});return;}
    const now=new Date().toISOString();
    try{withTransaction(()=>db.prepare('UPDATE document_requirements SET name=?,instructions=?,is_required=?,allowed_formats=?,max_file_size_bytes=?,display_order=?,active=?,updated_at=? WHERE id=?').run(next.name.trim(),next.instructions.trim(),Number(next.required),JSON.stringify([...new Set(next.allowedFormats)]),next.maxFileSizeBytes,next.displayOrder,Number(next.active),now,id));}
    catch(error){if(/SQLITE_CONSTRAINT_UNIQUE|UNIQUE constraint failed/i.test(error.message||'')){sendJson(res,409,{error:'A requirement with that name already exists for this document type.'});return;}throw error;}
    const row=db.prepare('SELECT * FROM document_requirements WHERE id=?').get(id);sendJson(res,200,{requirement:{...mapDocumentRequirement(row),documentType:existing.document_type}});return;
  }
  if (req.method === 'GET' && url.pathname === '/admin/announcements') {
    const session=getSession(req);if(!session||session.role!=='admin'){sendJson(res,403,{error:'Administrator access is required.'});return;}
    const rows=db.prepare('SELECT * FROM announcements ORDER BY updated_at DESC,id DESC').all();sendJson(res,200,{announcements:rows.map(mapAnnouncement)});return;
  }
  if (req.method === 'POST' && url.pathname === '/admin/announcements') {
    const session=getSession(req);if(!session||session.role!=='admin'){sendJson(res,403,{error:'Administrator access is required.'});return;}
    let body;try{body=await readJson(req,256*1024);}catch{sendJson(res,400,{error:'Invalid announcement.'});return;}
    const categories=['Emergency Alerts','Class Suspensions','Health Advisories','Community Activities','Clean-up Drives','General Announcements'];
    const calendarFields=normalizeAnnouncementCalendarFields(body);
    if(!validText(body.title,100)||!validText(body.description,1500)||!categories.includes(body.category)||!validText(body.date,100)|| (body.imageUri!==undefined&&(typeof body.imageUri!=='string'||body.imageUri.length>200000)) || (body.emergency!==undefined&&typeof body.emergency!=='boolean') || (body.status!==undefined&&!['Draft','Published'].includes(body.status)) || !calendarFields){sendJson(res,400,{error:'Complete the announcement details and, for calendar events, provide a valid event date, time, location, and category.'});return;}
    const now=new Date().toISOString();const status=body.status==='Published'?'Published':'Draft';
    const announcementId=withTransaction(()=>{const result=db.prepare('INSERT INTO announcements (title,description,category,display_date,image_uri,emergency,calendar_event,event_date,event_time,event_location,event_category,status,created_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(body.title.trim(),body.description.trim(),body.category,body.date.trim(),body.imageUri||'',Number(Boolean(body.emergency)),Number(calendarFields.calendarEvent),calendarFields.eventDate||null,calendarFields.eventTime||null,calendarFields.eventLocation||null,calendarFields.eventCategory||null,status,session.id,now,now);const id=Number(result.lastInsertRowid);if(status==='Published')recordActivity({actorId:session.id,entityType:'announcement',entityId:id,action:'published',title:'Announcement published',status,meta:body.title.trim(),occurredAt:now,details:[{label:'Announcement',value:body.title.trim()},{label:'Category',value:body.category},{label:'Date',value:body.date.trim()},{label:'Details',value:body.description.trim()}]});return id;});
    sendJson(res,201,{announcement:mapAnnouncement(db.prepare('SELECT * FROM announcements WHERE id=?').get(announcementId))});return;
  }
  const adminAnnouncementRoute=/^\/admin\/announcements\/(\d+)$/.exec(url.pathname);
  if(adminAnnouncementRoute&&req.method==='PATCH'){
    const session=getSession(req);if(!session||session.role!=='admin'){sendJson(res,403,{error:'Administrator access is required.'});return;}
    let body;try{body=await readJson(req,256*1024);}catch{sendJson(res,400,{error:'Invalid announcement update.'});return;}
    const existing=db.prepare('SELECT * FROM announcements WHERE id=?').get(Number(adminAnnouncementRoute[1]));if(!existing){sendJson(res,404,{error:'Announcement not found.'});return;}
    const next={title:body.title??existing.title,description:body.description??existing.description,category:body.category??existing.category,date:body.date??existing.display_date,imageUri:body.imageUri??existing.image_uri,emergency:body.emergency??Boolean(existing.emergency)};
    const calendarFields=normalizeAnnouncementCalendarFields(body,existing);
    const categories=['Emergency Alerts','Class Suspensions','Health Advisories','Community Activities','Clean-up Drives','General Announcements'];
    if(!validText(next.title,100)||!validText(next.description,1500)||!categories.includes(next.category)||!validText(next.date,100)||typeof next.imageUri!=='string'||next.imageUri.length>200000||typeof next.emergency!=='boolean'||!calendarFields){sendJson(res,400,{error:'Complete the announcement details and, for calendar events, provide a valid event date, time, location, and category.'});return;}
    db.prepare('UPDATE announcements SET title=?,description=?,category=?,display_date=?,image_uri=?,emergency=?,calendar_event=?,event_date=?,event_time=?,event_location=?,event_category=?,updated_at=? WHERE id=?').run(next.title.trim(),next.description.trim(),next.category,next.date.trim(),next.imageUri,Number(next.emergency),Number(calendarFields.calendarEvent),calendarFields.eventDate||null,calendarFields.eventTime||null,calendarFields.eventLocation||null,calendarFields.eventCategory||null,new Date().toISOString(),existing.id);
    sendJson(res,200,{announcement:mapAnnouncement(db.prepare('SELECT * FROM announcements WHERE id=?').get(existing.id))});return;
  }
  const announcementStatusRoute=/^\/admin\/announcements\/(\d+)\/status$/.exec(url.pathname);
  if(announcementStatusRoute&&req.method==='POST'){
    const session=getSession(req);if(!session||session.role!=='admin'){sendJson(res,403,{error:'Administrator access is required.'});return;}
    let body;try{body=await readJson(req);}catch{sendJson(res,400,{error:'Invalid announcement status.'});return;}
    if(!['Draft','Published','Archived'].includes(body.status)){sendJson(res,400,{error:'Choose a valid announcement status.'});return;}
    const id=Number(announcementStatusRoute[1]);const existing=db.prepare('SELECT * FROM announcements WHERE id=?').get(id);if(!existing){sendJson(res,404,{error:'Announcement not found.'});return;}
    const previousStatus=body.status==='Archived'?(existing.status==='Archived'?existing.previous_status||'Draft':existing.status):null;
    const restoredStatus=body.status==='Archived'?'Archived':(existing.status==='Archived'?(body.status==='Draft'?'Draft':body.status):body.status);
    const now=new Date().toISOString();withTransaction(()=>{db.prepare('UPDATE announcements SET status=?,previous_status=?,updated_at=? WHERE id=?').run(restoredStatus,body.status==='Archived'?previousStatus:null,now,id);if(restoredStatus==='Published'&&existing.status!=='Published')recordActivity({actorId:session.id,entityType:'announcement',entityId:id,action:'published',title:'Announcement published',status:'Published',meta:existing.title,occurredAt:now,details:[{label:'Announcement',value:existing.title},{label:'Category',value:existing.category},{label:'Date',value:existing.display_date},{label:'Details',value:existing.description}]});});
    sendJson(res,200,{announcement:mapAnnouncement(db.prepare('SELECT * FROM announcements WHERE id=?').get(id))});return;
  }
  if(adminAnnouncementRoute&&req.method==='DELETE'){
    const session=getSession(req);if(!session||session.role!=='admin'){sendJson(res,403,{error:'Administrator access is required.'});return;}
    const result=db.prepare('DELETE FROM announcements WHERE id=?').run(Number(adminAnnouncementRoute[1]));if(!result.changes){sendJson(res,404,{error:'Announcement not found.'});return;}sendJson(res,200,{deleted:true});return;
  }
  if (req.method === 'GET' && url.pathname === '/events') {
    const communityRows=db.prepare("SELECT * FROM community_events WHERE status='Active'").all();
    const announcementRows=db.prepare("SELECT id,title,description,event_date,event_time,event_location,event_category,created_at,updated_at FROM announcements WHERE status='Published' AND calendar_event=1 AND event_date IS NOT NULL AND event_time IS NOT NULL AND event_location IS NOT NULL AND event_category IS NOT NULL").all()
      .filter((row)=>validEventDate(row.event_date)&&Boolean(normalizeEventTime(row.event_time))&&validText(row.event_location,200)&&['Health Programs','Clean-up Drives','Meetings','Community Activities','Public Announcements'].includes(row.event_category));
    const events=[...communityRows.map(mapEvent),...announcementRows.map(mapAnnouncementCalendarEvent)]
      .sort((left,right)=>left.date.localeCompare(right.date)||left.time.localeCompare(right.time)||String(left.id).localeCompare(String(right.id)));
    sendJson(res,200,{events});return;
  }
  if (req.method === 'GET' && url.pathname === '/admin/events') {
    const session=getSession(req);if(!session||session.role!=='admin'){sendJson(res,403,{error:'Administrator access is required.'});return;}
    const rows=db.prepare('SELECT * FROM community_events').all();
    const announcementRows=db.prepare("SELECT id,title,description,event_date,event_time,event_location,event_category,created_at,updated_at FROM announcements WHERE status='Published' AND calendar_event=1 AND event_date IS NOT NULL AND event_time IS NOT NULL AND event_location IS NOT NULL AND event_category IS NOT NULL").all()
      .filter((row)=>validEventDate(row.event_date)&&Boolean(normalizeEventTime(row.event_time))&&validText(row.event_location,200)&&['Health Programs','Clean-up Drives','Meetings','Community Activities','Public Announcements'].includes(row.event_category));
    const events=[...rows.map(mapEvent),...announcementRows.map(mapAnnouncementCalendarEvent)]
      .sort((left,right)=>left.date.localeCompare(right.date)||left.time.localeCompare(right.time)||String(left.id).localeCompare(String(right.id)));
    sendJson(res,200,{events});return;
  }
  if (req.method === 'POST' && url.pathname === '/admin/events') {
    const session=getSession(req);if(!session||session.role!=='admin'){sendJson(res,403,{error:'Administrator access is required.'});return;}
    let body;try{body=await readJson(req);}catch{sendJson(res,400,{error:'Invalid event.'});return;}
    // Accept reminder IDs from both the current client and already-installed
    // native bundles. Native apps keep their bundled JS until rebuilt, so
    // rejecting the older IDs can make a valid form fail after an API update.
    const categories=['Health Programs','Clean-up Drives','Meetings','Community Activities','Public Announcements'];const schedules=['1-day','1-hour','30-minutes','day-before','event-day','hour-before'];
    if(!validText(body.title,100)||!validText(body.description,1200)||!categories.includes(body.category)||!/^\d{4}-\d{2}-\d{2}$/.test(body.date||'')||!normalizeEventTime(body.time)||!validText(body.location,200)||body.timeZone!=='Asia/Manila'||!body.reminderSettings||typeof body.reminderSettings.enabled!=='boolean'||!Array.isArray(body.reminderSettings.schedules)||body.reminderSettings.schedules.some((item)=>!schedules.includes(item))||(body.reminderSettings.enabled&&!body.reminderSettings.schedules.length)){sendJson(res,400,{error:'Complete valid event details and reminder options.'});return;}
    const now=new Date().toISOString();const status=['Active','Archived','Cancelled'].includes(body.status)?body.status:'Active';const result=db.prepare('INSERT INTO community_events (title,description,category,event_date,event_time,location,time_zone,reminder_enabled,reminder_schedules,status,cancelled_at,created_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(body.title.trim(),body.description.trim(),body.category,body.date,normalizeEventTime(body.time),body.location.trim(),body.timeZone,Number(body.reminderSettings.enabled),JSON.stringify(body.reminderSettings.schedules),status,body.cancelledAt||null,session.id,now,now);sendJson(res,201,{event:mapEvent(db.prepare('SELECT * FROM community_events WHERE id=?').get(Number(result.lastInsertRowid)))});return;
  }
  const adminEventRoute=/^\/admin\/events\/(\d+)$/.exec(url.pathname);
  if(adminEventRoute&&req.method==='PATCH'){
    const session=getSession(req);if(!session||session.role!=='admin'){sendJson(res,403,{error:'Administrator access is required.'});return;}
    let body;try{body=await readJson(req);}catch{sendJson(res,400,{error:'Invalid event update.'});return;}
    const existing=db.prepare('SELECT * FROM community_events WHERE id=?').get(Number(adminEventRoute[1]));if(!existing){sendJson(res,404,{error:'Event not found.'});return;}
    const reminderSettings=body.reminderSettings||{enabled:Boolean(existing.reminder_enabled),schedules:JSON.parse(existing.reminder_schedules||'[]')};const next={title:body.title??existing.title,description:body.description??existing.description,category:body.category??existing.category,date:body.date??existing.event_date,time:body.time??existing.event_time,location:body.location??existing.location,timeZone:body.timeZone??existing.time_zone,status:body.status??existing.status,cancelledAt:body.cancelledAt===undefined?existing.cancelled_at:body.cancelledAt};
    const categories=['Health Programs','Clean-up Drives','Meetings','Community Activities','Public Announcements'];const schedules=['1-day','1-hour','30-minutes','day-before','event-day','hour-before'];
    if(!validText(next.title,100)||!validText(next.description,1200)||!categories.includes(next.category)||!/^\d{4}-\d{2}-\d{2}$/.test(next.date)||!normalizeEventTime(next.time)||!validText(next.location,200)||next.timeZone!=='Asia/Manila'||!['Active','Archived','Cancelled'].includes(next.status)||!reminderSettings||typeof reminderSettings.enabled!=='boolean'||!Array.isArray(reminderSettings.schedules)||reminderSettings.schedules.some((item)=>!schedules.includes(item))||(reminderSettings.enabled&&!reminderSettings.schedules.length)){sendJson(res,400,{error:'Complete valid event details and reminder options.'});return;}
    db.prepare('UPDATE community_events SET title=?,description=?,category=?,event_date=?,event_time=?,location=?,time_zone=?,reminder_enabled=?,reminder_schedules=?,status=?,cancelled_at=?,updated_at=? WHERE id=?').run(next.title.trim(),next.description.trim(),next.category,next.date,normalizeEventTime(next.time),next.location.trim(),next.timeZone,Number(reminderSettings.enabled),JSON.stringify(reminderSettings.schedules),next.status,next.cancelledAt,new Date().toISOString(),existing.id);sendJson(res,200,{event:mapEvent(db.prepare('SELECT * FROM community_events WHERE id=?').get(existing.id))});return;
  }
  if(adminEventRoute&&req.method==='DELETE'){
    const session=getSession(req);if(!session||session.role!=='admin'){sendJson(res,403,{error:'Administrator access is required.'});return;}
    const result=db.prepare('DELETE FROM community_events WHERE id=?').run(Number(adminEventRoute[1]));if(!result.changes){sendJson(res,404,{error:'Event not found.'});return;}sendJson(res,200,{deleted:true});return;
  }
  if (req.method === 'GET' && url.pathname === '/emergency-contacts') {
    const rows = db.prepare("SELECT id,category,name,phone,description,address,hours,is_active,is_verified,verified_at,source,source_url,verified_by,created_at,updated_at FROM emergency_contacts WHERE is_active=1 AND is_verified=1 ORDER BY CASE category WHEN 'Barangay Office' THEN 1 WHEN 'Police' THEN 2 WHEN 'Fire' THEN 3 WHEN 'Health / Medical' THEN 4 ELSE 5 END,name,id").all();
    sendJson(res, 200, { contacts: rows.map(mapEmergencyContact) });
    return;
  }
  if (url.pathname === '/admin/emergency-contacts' && req.method === 'GET') {
    const session = getSession(req);
    if (!session || session.role !== 'admin') { sendJson(res, 403, { error: 'Administrator access is required.' }); return; }
    const rows = db.prepare('SELECT * FROM emergency_contacts ORDER BY is_active DESC,is_verified DESC,category,name,id').all();
    sendJson(res, 200, { contacts: rows.map(mapEmergencyContact) });
    return;
  }
  if (url.pathname === '/admin/emergency-contacts' && req.method === 'POST') {
    const session = getSession(req);
    if (!session || session.role !== 'admin') { sendJson(res, 403, { error: 'Administrator access is required.' }); return; }
    let body;
    try { body = await readBody(req); } catch { sendJson(res, 400, { error: 'Invalid emergency contact.' }); return; }
    if (!EMERGENCY_CONTACT_CATEGORIES.includes(body.category) || !validText(body.name, 120) || !validEmergencyPhone(body.phone) || typeof body.source !== 'string' || !validText(body.source, 500) || typeof (body.sourceUrl ?? '') !== 'string' || body.sourceUrl.length > 500 || (body.sourceUrl && !/^https?:\/\//i.test(body.sourceUrl)) || typeof (body.description ?? '') !== 'string' || body.description.length > 500 || typeof (body.address ?? '') !== 'string' || body.address.length > 250 || typeof (body.hours ?? '') !== 'string' || body.hours.length > 120) {
      sendJson(res, 400, { error: 'Enter a contact name, valid phone number, source, category, and descriptions within the allowed lengths.' }); return;
    }
    const now = new Date().toISOString();
    const result = db.prepare('INSERT INTO emergency_contacts (category,name,phone,description,address,hours,source,source_url,is_active,is_verified,created_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,1,0,?,?,?)').run(body.category, body.name.trim(), body.phone.trim(), (body.description || '').trim(), (body.address || '').trim(), (body.hours || '').trim(), body.source.trim(), (body.sourceUrl || '').trim(), session.id, now, now);
    const contact = db.prepare('SELECT * FROM emergency_contacts WHERE id=?').get(Number(result.lastInsertRowid));
    sendJson(res, 201, { contact: mapEmergencyContact(contact) });
    return;
  }
  const adminEmergencyContactVerifyRoute = /^\/admin\/emergency-contacts\/(\d+)\/verify$/.exec(url.pathname);
  if (adminEmergencyContactVerifyRoute && req.method === 'POST') {
    const session = getSession(req);
    if (!session || session.role !== 'admin') { sendJson(res, 403, { error: 'Administrator access is required.' }); return; }
    const contactId = Number(adminEmergencyContactVerifyRoute[1]);
    const now = new Date().toISOString();
    const contactToVerify = db.prepare('SELECT source FROM emergency_contacts WHERE id=? AND is_active=1').get(contactId);
    if (contactToVerify && !contactToVerify.source.trim()) { sendJson(res, 409, { error: 'Add the contact source before verifying this number.' }); return; }
    const result = db.prepare('UPDATE emergency_contacts SET is_verified=1,verified_by=?,verified_at=?,updated_at=? WHERE id=? AND is_active=1').run(session.id, now, now, contactId);
    if (!result.changes) {
      const exists = db.prepare('SELECT id FROM emergency_contacts WHERE id=?').get(contactId);
      sendJson(res, exists ? 409 : 404, { error: exists ? 'Activate this contact before verifying it.' : 'Emergency contact not found.' });
      return;
    }
    sendJson(res, 200, { contact: mapEmergencyContact(db.prepare('SELECT * FROM emergency_contacts WHERE id=?').get(contactId)) });
    return;
  }
  const adminEmergencyContactRoute = /^\/admin\/emergency-contacts\/(\d+)$/.exec(url.pathname);
  if (adminEmergencyContactRoute && req.method === 'PATCH') {
    const session = getSession(req);
    if (!session || session.role !== 'admin') { sendJson(res, 403, { error: 'Administrator access is required.' }); return; }
    let body;
    try { body = await readBody(req); } catch { sendJson(res, 400, { error: 'Invalid emergency contact update.' }); return; }
    const allowed = ['category', 'name', 'phone', 'description', 'address', 'hours', 'source', 'sourceUrl', 'active'];
    if (Object.keys(body).some((key) => !allowed.includes(key)) || (body.active !== undefined && typeof body.active !== 'boolean')) {
      sendJson(res, 400, { error: 'Provide valid emergency contact fields.' }); return;
    }
    const contactId = Number(adminEmergencyContactRoute[1]);
    const existing = db.prepare('SELECT * FROM emergency_contacts WHERE id=?').get(contactId);
    if (!existing) { sendJson(res, 404, { error: 'Emergency contact not found.' }); return; }
    const next = {
      category: body.category ?? existing.category,
      name: body.name ?? existing.name,
      phone: body.phone ?? existing.phone,
      description: body.description ?? existing.description,
      address: body.address ?? existing.address,
      hours: body.hours ?? existing.hours,
      source: body.source ?? existing.source,
      sourceUrl: body.sourceUrl ?? existing.source_url,
      active: body.active ?? Boolean(existing.is_active),
    };
    if (!EMERGENCY_CONTACT_CATEGORIES.includes(next.category) || !validText(next.name, 120) || !validEmergencyPhone(next.phone) || typeof next.description !== 'string' || next.description.length > 500 || typeof next.address !== 'string' || next.address.length > 250 || typeof next.hours !== 'string' || next.hours.length > 120 || typeof next.source !== 'string' || !validText(next.source, 500) || typeof next.sourceUrl !== 'string' || next.sourceUrl.length > 500 || (next.sourceUrl && !/^https?:\/\//i.test(next.sourceUrl))) {
      sendJson(res, 400, { error: 'Enter a contact name, valid phone number, source, category, and descriptions within the allowed lengths.' }); return;
    }
    const detailsChanged = ['category', 'name', 'phone', 'description', 'address', 'hours', 'source', 'sourceUrl'].some((key) => Object.hasOwn(body, key));
    const requiresVerification = detailsChanged || (!existing.is_active && next.active);
    const now = new Date().toISOString();
    db.prepare('UPDATE emergency_contacts SET category=?,name=?,phone=?,description=?,address=?,hours=?,source=?,source_url=?,is_active=?,is_verified=?,verified_by=?,verified_at=?,updated_at=? WHERE id=?').run(
      next.category, next.name.trim(), next.phone.trim(), next.description.trim(), next.address.trim(), next.hours.trim(), next.source.trim(), next.sourceUrl.trim(), Number(next.active), requiresVerification ? 0 : existing.is_verified, requiresVerification ? null : existing.verified_by, requiresVerification ? null : existing.verified_at, now, contactId,
    );
    sendJson(res, 200, { contact: mapEmergencyContact(db.prepare('SELECT * FROM emergency_contacts WHERE id=?').get(contactId)) });
    return;
  }
  if (req.method === 'POST' && url.pathname === '/document-requests') {
    console.info('[document-request] received', {
      method:req.method,
      contentType:String(req.headers['content-type'] || '').split(';',1)[0],
      contentLength:Number(req.headers['content-length']) || null,
    });
    const session = getSession(req);
    if (!session || session.role !== 'resident') {
      console.warn('[document-request] rejected', { stage:'authentication', status:403, reason:'resident-session-required' });
      sendJson(res,403,{error:'A signed-in resident account is required.',code:'RESIDENT_AUTH_REQUIRED'}); return;
    }
    if (session.verificationStatus !== 'Verified') {
      console.warn('[document-request] rejected', { stage:'authentication', status:403, reason:'verified-resident-required' });
      sendJson(res,403,{error:'Verified resident status is required to submit a document request.',code:'RESIDENT_VERIFICATION_REQUIRED'}); return;
    }
    let body;
    try {
      body = /^multipart\/form-data\s*;/i.test(String(req.headers['content-type'] || ''))
        ? await readDocumentRequestMultipart(req,16*1024*1024)
        : await readBody(req,16*1024*1024);
    } catch(error) {
      const tooLarge = error.message === 'Request body too large';
      console.warn('[document-request] rejected', {
        stage:'request-body-or-multipart', status:tooLarge?413:400,
        contentType:String(req.headers['content-type'] || '').split(';',1)[0],
        contentLength:Number(req.headers['content-length']) || null,
        reason:error.message || 'unknown-body-error',
      });
      sendJson(res,tooLarge?413:400,{
        error:tooLarge?'Document request attachments exceed the request limit.':(error.message || 'Invalid document request or attachment upload.'),
        code:tooLarge?'DOCUMENT_REQUEST_TOO_LARGE':'DOCUMENT_REQUEST_BODY_INVALID',
      });
      return;
    }
    console.info('[document-request] payload parsed', {
      documentType:typeof body.document === 'string' ? body.document : null,
      fields:{
        residentNamePresent:typeof body.residentName === 'string' && Boolean(body.residentName.trim()),
        mobilePresent:typeof body.mobile === 'string' && Boolean(body.mobile.trim()),
        addressPresent:typeof body.address === 'string' && Boolean(body.address.trim()),
        purposePresent:typeof body.purpose === 'string' && Boolean(body.purpose.trim()),
        digitalCopyType:typeof body.digitalCopy,
      },
      attachmentCount:Array.isArray(body.attachments) ? body.attachments.length : null,
      attachments:Array.isArray(body.attachments) ? body.attachments.map((attachment) => ({
        requirementId:Number.isSafeInteger(attachment.requirementId) ? attachment.requirementId : null,
        mimeType:attachment.mimeType || null,
        bytes:Buffer.isBuffer(attachment.fileData) ? attachment.fileData.length : null,
        filenamePresent:typeof attachment.name === 'string' && Boolean(attachment.name),
      })) : null,
    });
    const pricing = DOCUMENT_FEES_CENTS.get(body.document);
    const digitalCopy = body.digitalCopy === true;
    const physicalFeeCents = pricing?.physical ?? -1;
    const digitalFeeCents = digitalCopy && body.document === 'Solicitation' ? pricing.digital : 0;
    const feeCents = physicalFeeCents + digitalFeeCents;
    const profile = db.prepare('SELECT first_name,middle_name,last_name,suffix,house_number,street,purok,contact_number FROM resident_profiles WHERE user_id=?').get(session.id);
    if (!profile) {
      console.warn('[document-request] rejected', { stage:'resident-profile', status:403, reason:'verified-profile-missing' });
      sendJson(res,403,{error:'A verified resident profile is required to submit a document request.',code:'RESIDENT_PROFILE_REQUIRED'}); return;
    }
    const authenticatedName = [profile.first_name,profile.middle_name,profile.last_name,profile.suffix].filter(Boolean).join(' ').trim();
    const profileAddress = [profile.house_number,profile.street,profile.purok].filter(Boolean).join(', ');
    const suppliedName = validText(body.residentName,200) ? body.residentName.trim() : '';
    const matchesAuthenticatedName = suppliedName.toLocaleLowerCase() === authenticatedName.toLocaleLowerCase();
    const detailErrors = [];
    if (!pricing) detailErrors.push('document');
    if (!matchesAuthenticatedName) detailErrors.push('residentName');
    if (!validPhilippineMobile(body.mobile)) detailErrors.push('mobile');
    else if (body.mobile.replace(/[\s()-]/g,'') !== profile.contact_number.replace(/[\s()-]/g,'')) detailErrors.push('mobileMismatch');
    if (!validText(body.address,300)) detailErrors.push('address');
    else if (body.address.trim().toLocaleLowerCase() !== profileAddress.toLocaleLowerCase()) detailErrors.push('addressMismatch');
    if (!validText(body.purpose,100) || !['Employment','Educational','Medical Assistance','Financial Assistance','Personal Use','Business Requirement','Other'].includes(body.purpose)) detailErrors.push('purpose');
    if (body.digitalCopy !== undefined && typeof body.digitalCopy !== 'boolean') detailErrors.push('digitalCopy');
    if (digitalCopy && body.document !== 'Solicitation') detailErrors.push('digitalCopyDocument');
    if (detailErrors.length) {
      console.warn('[document-request] rejected', { stage:'request-fields', status:400, errors:detailErrors });
      sendJson(res,400,{error:'Complete the resident details and document request options.',code:'DOCUMENT_REQUEST_FIELDS_INVALID',validationErrors:detailErrors}); return;
    }
    let attachments;
    try { attachments=validateDocumentAttachments(body.document,body.attachments); }
    catch(error) {
      console.warn('[document-request] rejected', { stage:'attachments', status:400, reason:error.message || 'attachment-validation-failed' });
      sendJson(res,400,{error:error.message,code:'DOCUMENT_REQUEST_ATTACHMENTS_INVALID'}); return;
    }
    const requestedAt = new Date().toISOString();
    const savedFiles=[];
    try { for(const attachment of attachments){attachment.privateFilename=saveDocumentAttachment(attachment);savedFiles.push(attachment.privateFilename);} }
    catch(error){
      console.error('[document-request] attachment storage failed', { stage:'private-file-write', errorName:error?.name || null, errorCode:error?.code || null, errorMessage:error?.message || 'unknown storage error' });
      for(const filename of savedFiles){try{unlinkSync(resolve(PRIVATE_UPLOAD_DIR,filename));}catch{}}
      throw error;
    }
    let created;
    try { created = withTransaction(() => {
      const fulfillment = digitalCopy ? 'Physical + Digital' : 'Physical Only';
      const result = db.prepare(`INSERT INTO document_requests (resident_id,resident_name,mobile,address,document_name,purpose,fulfillment,fee_cents,physical_fee_cents,digital_copy,digital_fee_cents,requested_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(session.id,authenticatedName,profile.contact_number,profileAddress,body.document,body.purpose.trim(),fulfillment,feeCents,physicalFeeCents,Number(digitalCopy),digitalFeeCents,requestedAt);
      const requestId=Number(result.lastInsertRowid);
      db.prepare('INSERT INTO document_request_status_history (request_id,status,changed_by,changed_at) VALUES (?,\'Pending\',?,?)').run(requestId,session.id,requestedAt);
      db.prepare("INSERT OR IGNORE INTO document_request_notifications (recipient_role,recipient_user_id,request_id,event_key,created_at) VALUES ('admin',NULL,?,?,?)").run(requestId,`request:${requestId}:submitted`,requestedAt);
      const insertAttachment=db.prepare(`INSERT INTO document_request_attachments
        (request_id,requirement_id,private_filename,original_filename,mime_type,file_size_bytes,uploaded_at,requirement_name_snapshot,requirement_instructions_snapshot,requirement_required_snapshot,requirement_allowed_formats_snapshot,requirement_max_file_size_bytes_snapshot,requirement_display_order_snapshot)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`);
      for(const attachment of attachments){const r=attachment.requirement;insertAttachment.run(requestId,r.id,attachment.privateFilename,attachment.originalFilename,attachment.mimeType,attachment.data.length,requestedAt,r.name,r.instructions,r.is_required,r.allowed_formats,r.max_file_size_bytes,r.display_order);}
      recordActivity({actorId:session.id,entityType:'document_request',entityId:Number(result.lastInsertRowid),action:'submitted',title:'Document request submitted',status:'Pending',meta:authenticatedName,occurredAt:requestedAt,details:[{label:'Resident',value:authenticatedName},{label:'Document',value:body.document},{label:'Purpose',value:body.purpose.trim()},{label:'Total',value:`â‚±${(feeCents/100).toFixed(2)}`},{label:'Submitted',value:requestedAt}]});
      return requestId;
    }); } catch(error) {
      console.error('[document-request] database persistence failed', { stage:'transaction', errorName:error?.name || null, errorCode:error?.code || null, errorMessage:error?.message || 'unknown database error' });
      for(const filename of savedFiles){try{unlinkSync(resolve(PRIVATE_UPLOAD_DIR,filename));}catch{}}
      throw error;
    }
    console.info('[document-request] persisted', { requestId:created, attachmentCount:attachments.length, status:'Pending' });
    sendJson(res,201,{id:created,reference:`DR-${new Date(requestedAt).getUTCFullYear()}-${String(created).padStart(6,'0')}`,status:'Pending',requested:requestedAt,fee:`â‚±${(feeCents/100).toFixed(2)}`,physicalFee:physicalFeeCents/100,digitalCopy,digitalFee:digitalFeeCents/100});
    return;
  }
  if (req.method === 'GET' && url.pathname === '/document-requests') {
    const session = getSession(req);
    if (!session || session.role !== 'resident') { sendJson(res,403,{error:'A signed-in resident account is required.'}); return; }
    const rows = db.prepare(`SELECT d.*, p.id AS receipt_id,p.receipt_number,p.resident_name AS receipt_resident_name,p.document_name AS receipt_document_name,
      p.amount_cents,p.physical_fee_cents AS receipt_physical_fee_cents,p.digital_copy AS receipt_digital_copy,p.digital_fee_cents AS receipt_digital_fee_cents,p.paid_at,p.receipt_issued_at,p.payment_method AS receipt_payment_method,p.payment_status AS receipt_payment_status,
      dp.id AS payment_id,dp.method AS payment_method,dp.reference_number AS payment_reference_number,dp.proof_name AS payment_proof_name,dp.proof_mime_type AS payment_proof_mime_type,
      dp.proof_size_bytes AS payment_proof_size_bytes,dp.amount_cents AS payment_amount_cents,dp.status AS payment_status,dp.reason AS payment_reason,
      dp.submitted_at AS payment_submitted_at,dp.reviewed_at AS payment_reviewed_at,dp.paid_at AS payment_paid_at,dp.receipt_number AS payment_receipt_number,dp.receipt_issued_at AS payment_issued_at
      FROM document_requests d LEFT JOIN payment_receipts p ON p.request_id=d.id
      LEFT JOIN document_request_payments dp ON dp.id=(SELECT id FROM document_request_payments WHERE request_id=d.id ORDER BY id DESC LIMIT 1)
      WHERE d.resident_id=? ORDER BY d.requested_at DESC`).all(session.id);
    const historyQuery = db.prepare('SELECT status,reason,changed_at FROM document_request_status_history WHERE request_id=? ORDER BY id');
    const requests=rows.map((row)=>mapDocumentRequest({...row,attachments:getRequestAttachments(row.id)},historyQuery.all(row.id).map((entry)=>({status:entry.status,date:entry.changed_at,...(entry.reason?{reason:entry.reason}:{})}))));
    withTransaction(()=>db.prepare("UPDATE document_request_notifications SET seen_at=? WHERE recipient_role='resident' AND recipient_user_id=? AND seen_at IS NULL").run(new Date().toISOString(),session.id));
    sendJson(res,200,{requests});
    return;
  }

  const residentPaymentRoute = /^\/document-requests\/(\d+)\/payments$/.exec(url.pathname);
  if (residentPaymentRoute && req.method === 'POST') {
    const session = getSession(req);
    if (!session || session.role !== 'resident') { sendJson(res,403,{error:'A signed-in resident account is required.'}); return; }
    let body;
    try {
      body = /^multipart\/form-data\s*;/i.test(String(req.headers['content-type'] || ''))
        ? await readDocumentRequestMultipart(req,8*1024*1024)
        : await readBody(req,8*1024*1024);
    } catch(error) { sendJson(res,error.message==='Request body too large'?413:400,{error:'Invalid payment submission or proof upload.'}); return; }
    const requestId = Number(residentPaymentRoute[1]);
    const requestRow = db.prepare('SELECT * FROM document_requests WHERE id=? AND resident_id=?').get(requestId,session.id);
    if (!requestRow) { sendJson(res,404,{error:'Document request not found.'}); return; }
    if (requestRow.status !== 'Approved') { sendJson(res,409,{error:'Payment is available only after the Barangay Admin approves this request.'}); return; }
    if (requestRow.fee_cents <= 0) { sendJson(res,409,{error:'No payment is due for this document request.'}); return; }
    if (requestRow.processing_status !== 'Not Started') { sendJson(res,409,{error:'Payment can no longer be submitted for this request.'}); return; }
    if (!DOCUMENT_PAYMENT_METHODS.includes(body.method)) { sendJson(res,400,{error:'Choose a supported payment method.'}); return; }
    const methodRow = db.prepare('SELECT enabled FROM document_payment_methods WHERE method=?').get(body.method);
    if (!methodRow?.enabled) { sendJson(res,409,{error:'This payment method is currently unavailable.'}); return; }
    const previousPayment = db.prepare('SELECT status FROM document_request_payments WHERE request_id=? ORDER BY id DESC LIMIT 1').get(requestId);
    const oldReceipt = db.prepare('SELECT id FROM payment_receipts WHERE request_id=?').get(requestId);
    if (oldReceipt || previousPayment?.status === 'Verified') { sendJson(res,409,{error:'This request already has a verified payment.'}); return; }
    if (previousPayment?.status === 'Pending Verification') { sendJson(res,409,{error:'A payment is already awaiting verification.'}); return; }
    let proof = null;
    let proofName = '';
    let referenceNumber = '';
    if (body.method === 'Cash Payment') {
      if (body.referenceNumber || body.proofData || body.attachments?.length) { sendJson(res,400,{error:'Cash payments do not need a reference number or proof upload.'}); return; }
    } else {
      if (!validText(body.referenceNumber,100)) { sendJson(res,400,{error:'Enter the payment reference number.'}); return; }
      if (Array.isArray(body.attachments) && body.attachments.length !== 1) { sendJson(res,400,{error:'Upload one proof of payment image.'}); return; }
      const uploadedProof = Array.isArray(body.attachments) ? body.attachments[0] : null;
      if (uploadedProof && Buffer.isBuffer(uploadedProof.fileData)) {
        const mimeType=uploadedProof.mimeType.toLowerCase();
        const fileData=uploadedProof.fileData;
        const validImage=(mimeType==='image/jpeg'&&validateJpeg(fileData))||(mimeType==='image/png'&&validatePng(fileData));
        if(!validImage){sendJson(res,400,{error:'Payment proof must contain a valid JPG or PNG image.'});return;}
        proof={data:fileData,ext:mimeType==='image/jpeg'?'jpg':'png',mimeType};
        proofName=uploadedProof.name;
      } else {
        if (typeof body.proofData !== 'string') { sendJson(res,400,{error:'Upload proof of payment.'}); return; }
        try { proof = parseImage(body.proofData,'Proof of payment'); }
        catch(error) { sendJson(res,400,{error:error.message}); return; }
        proofName = validText(body.proofName,200) ? body.proofName.trim() : `payment-proof.${proof.ext}`;
      }
      if (!['jpg','png'].includes(proof.ext)) { sendJson(res,400,{error:'Payment proof must be a JPG or PNG image.'}); return; }
      if (proof.data.length > 5*1024*1024) { sendJson(res,400,{error:'Payment proof must be no larger than 5 MB.'}); return; }
      if (!validText(proofName,200)) { sendJson(res,400,{error:'Provide a valid payment proof filename.'}); return; }
      referenceNumber = body.referenceNumber.trim();
    }
    const submittedAt = new Date().toISOString();
    let proofFilename = null;
    if (proof) {
      proofFilename = `payment-proof-${randomBytes(24).toString('hex')}.${proof.ext}`;
      try { writeFileSync(resolve(PRIVATE_UPLOAD_DIR,proofFilename),proof.data,{flag:'wx',mode:0o600}); }
      catch { sendJson(res,500,{error:'The payment proof could not be saved securely.'}); return; }
    }
    try {
      const result = withTransaction(() => {
        const inserted = db.prepare(`INSERT INTO document_request_payments
        (request_id,resident_id,method,reference_number,proof_filename,proof_name,proof_mime_type,proof_size_bytes,amount_cents,status,submitted_at)
        VALUES (?,?,?,?,?,?,?,?,?,'Pending Verification',?)`)
        .run(requestId,session.id,body.method,referenceNumber,proofFilename,proofName,proof?.mimeType || '',proof?.data.length || 0,requestRow.fee_cents,submittedAt);
        const paymentId=Number(inserted.lastInsertRowid);
        db.prepare("INSERT OR IGNORE INTO document_request_notifications (recipient_role,recipient_user_id,request_id,event_key,created_at) VALUES ('admin',NULL,?,?,?)")
          .run(requestId,`request:${requestId}:payment-submitted:${paymentId}`,submittedAt);
        return paymentId;
      });
      sendJson(res,201,{payment:{id:result,requestId,residentId:session.id,method:body.method,referenceNumber,proofName,proofMimeType:proof?.mimeType || '',status:'Pending Verification',submittedAt,amount:requestRow.fee_cents/100}}); return;
    } catch(error) {
      if (proofFilename) { try { unlinkSync(resolve(PRIVATE_UPLOAD_DIR,proofFilename)); } catch {} }
      throw error;
    }
  }

  const adminPaymentReviewRoute = /^\/admin\/document-requests\/(\d+)\/payments\/(\d+)\/review$/.exec(url.pathname);
  if (adminPaymentReviewRoute && req.method === 'POST') {
    const session = getSession(req);
    if (!session || session.role !== 'admin') { sendJson(res,403,{error:'Administrator access is required.'}); return; }
    let body; try { body = await readBody(req); } catch { sendJson(res,400,{error:'Invalid payment review.'}); return; }
    if (!['Verified','Rejected'].includes(body.status) || (body.status === 'Rejected' && !validText(body.reason,1000))) {
      sendJson(res,400,{error:'Choose verify or reject and provide a reason when rejecting.'}); return;
    }
    const requestId = Number(adminPaymentReviewRoute[1]);
    const paymentId = Number(adminPaymentReviewRoute[2]);
    const reviewedAt = new Date().toISOString();
    const outcome = withTransaction(() => {
      const payment = db.prepare('SELECT * FROM document_request_payments WHERE id=? AND request_id=?').get(paymentId,requestId);
      const requestRow = db.prepare('SELECT * FROM document_requests WHERE id=?').get(requestId);
      if (!payment || !requestRow) return {error:'not-found'};
      if (payment.status !== 'Pending Verification') return {error:'This payment has already been reviewed.'};
      if (requestRow.status !== 'Approved' || requestRow.processing_status !== 'Not Started') return {error:'Only an approved request awaiting payment can be verified.'};
      if (body.status === 'Verified') {
        const receiptNumber = `EB-${reviewedAt.slice(0,4)}-P${String(payment.id).padStart(7,'0')}`;
        const requestReference = `DR-${new Date(requestRow.requested_at).getUTCFullYear()}-${String(requestId).padStart(6, '0')}`;
        const receiptPdfFilename = saveOfficialReceipt({
          receiptNumber, residentName: requestRow.resident_name, requestReference,
          document: requestRow.document_name, amountCents: payment.amount_cents,
          paymentMethod: payment.method, paidAt: reviewedAt,
          referenceNumber: payment.reference_number, transactionId: payment.id, reviewedAt, verificationStatus: payment.status, issuedAt: reviewedAt,
        });
        db.prepare("UPDATE document_request_payments SET status='Verified',reason='',reviewed_at=?,reviewed_by=?,paid_at=?,receipt_number=?,receipt_pdf_filename=?,receipt_issued_at=? WHERE id=?")
          .run(reviewedAt,session.id,reviewedAt,receiptNumber,receiptPdfFilename,reviewedAt,paymentId);
        if (payment.method === 'Cash Payment') {
          db.prepare(`INSERT INTO payment_receipts (request_id,receipt_number,resident_id,resident_name,document_name,amount_cents,physical_fee_cents,digital_copy,digital_fee_cents,paid_at,payment_method,payment_status,confirmed_by)
            VALUES (?,?,?,?,?,?,?,?,?,?,'Cash','Paid',?)`)
            .run(requestId,receiptNumber,requestRow.resident_id,requestRow.resident_name,requestRow.document_name,payment.amount_cents,requestRow.physical_fee_cents,requestRow.digital_copy,requestRow.digital_fee_cents,reviewedAt,session.id);
        }
        recordActivity({actorId:session.id,entityType:'document_request',entityId:requestId,action:'payment-verified',title:'Document payment verified',status:'Verified',meta:requestRow.resident_name,occurredAt:reviewedAt,details:[{label:'Payment method',value:payment.method},{label:'Amount',value:`â‚±${(payment.amount_cents/100).toFixed(2)}`},{label:'Receipt number',value:receiptNumber} ]});
        return {status:'Verified',receiptNumber,reviewedAt,paidAt:reviewedAt,processingStatus:'Not Started'};
      }
      db.prepare("UPDATE document_request_payments SET status='Rejected',reason=?,reviewed_at=?,reviewed_by=? WHERE id=?")
        .run(body.reason.trim(),reviewedAt,session.id,paymentId);
      recordActivity({actorId:session.id,entityType:'document_request',entityId:requestId,action:'payment-rejected',title:'Document payment rejected',status:'Rejected',meta:requestRow.resident_name,occurredAt:reviewedAt,details:[{label:'Payment method',value:payment.method},{label:'Reason',value:body.reason.trim()}]});
      return {status:'Rejected',reason:body.reason.trim(),reviewedAt};
    });
    if (outcome.error) { sendJson(res,outcome.error==='not-found'?404:409,{error:outcome.error}); return; }
    sendJson(res,200,{payment:outcome}); return;
  }

  const adminPaymentProofRoute = /^\/admin\/document-requests\/(\d+)\/payments\/(\d+)\/proof$/.exec(url.pathname);
  if (adminPaymentProofRoute && req.method === 'GET') {
    const session = getSession(req);
    if (!session || session.role !== 'admin') { sendJson(res,403,{error:'Administrator access is required.'}); return; }
    const proof = db.prepare(`SELECT p.proof_filename,p.proof_name,p.proof_mime_type FROM document_request_payments p
      JOIN document_requests d ON d.id=p.request_id WHERE p.id=? AND p.request_id=? AND p.proof_filename IS NOT NULL`)
      .get(Number(adminPaymentProofRoute[2]),Number(adminPaymentProofRoute[1]));
    if (!proof) { sendJson(res,404,{error:'Payment proof not found.'}); return; }
    const bytes = readPrivateUpload(proof.proof_filename);
    if (!bytes) { sendJson(res,404,{error:'Payment proof not found.'}); return; }
    const safeName=proof.proof_name.replace(/[\r\n"\\]/g,'_');
    res.writeHead(200,{'Content-Type':proof.proof_mime_type,'Content-Length':bytes.length,'Content-Disposition':`attachment; filename="${safeName}"`,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
    res.end(bytes); return;
  }
  const residentRequestAttachmentRoute=/^\/document-requests\/(\d+)\/attachments\/(\d+)$/.exec(url.pathname);
  const adminRequestAttachmentRoute=/^\/admin\/document-requests\/(\d+)\/attachments\/(\d+)$/.exec(url.pathname);
  if(req.method==='GET'&&(residentRequestAttachmentRoute||adminRequestAttachmentRoute)){
    const session=getSession(req);
    const isAdmin=Boolean(adminRequestAttachmentRoute);
    if(!session||(isAdmin?session.role!=='admin':session.role!=='resident')){sendJson(res,403,{error:isAdmin?'Administrator access is required.':'A signed-in resident account is required.'});return;}
    const requestId=Number((residentRequestAttachmentRoute||adminRequestAttachmentRoute)[1]);
    const attachmentId=Number((residentRequestAttachmentRoute||adminRequestAttachmentRoute)[2]);
    const row=db.prepare(`SELECT a.private_filename,a.original_filename,a.mime_type FROM document_request_attachments a
      JOIN document_requests d ON d.id=a.request_id WHERE a.id=? AND a.request_id=?${isAdmin?'':' AND d.resident_id=?'}`)
      .get(...(isAdmin?[attachmentId,requestId]:[attachmentId,requestId,session.id]));
    if(!row){sendJson(res,404,{error:'Attachment not found.'});return;}
    const bytes=readPrivateUpload(row.private_filename);
    if(!bytes){sendJson(res,404,{error:'Attachment not found.'});return;}
    const safeFilename=row.original_filename.replace(/[\r\n"\\]/g,'_');
    res.writeHead(200,{'Content-Type':row.mime_type,'Content-Length':bytes.length,'Content-Disposition':`attachment; filename="${safeFilename}"`,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
    res.end(bytes);return;
  }
  const receiptPdfRoute = /^(\/admin)?\/document-requests\/(\d+)\/receipt\.pdf$/.exec(url.pathname);
  if (receiptPdfRoute && req.method === 'GET') {
    const session = getSession(req);
    const isAdmin = Boolean(receiptPdfRoute[1]);
    if (!session || (isAdmin ? session.role !== 'admin' : session.role !== 'resident')) {
      sendJson(res,403,{error:isAdmin?'Administrator access is required.':'A signed-in resident account is required.'}); return;
    }
    const requestId = Number(receiptPdfRoute[2]);
    const payment = db.prepare(`SELECT p.*,d.resident_id AS owner_id,d.resident_name,d.document_name,d.requested_at
      FROM document_request_payments p JOIN document_requests d ON d.id=p.request_id
      WHERE p.request_id=? AND p.status='Verified' AND p.receipt_number IS NOT NULL AND length(trim(p.receipt_number))>0${isAdmin?'':' AND d.resident_id=?'} ORDER BY p.id DESC LIMIT 1`)
      .get(...(isAdmin?[requestId]:[requestId,session.id]));
    const legacy = payment ? null : db.prepare(`SELECT r.*,d.requested_at FROM payment_receipts r
      JOIN document_requests d ON d.id=r.request_id WHERE r.request_id=?${isAdmin?'':' AND d.resident_id=?'}`)
      .get(...(isAdmin?[requestId]:[requestId,session.id]));
    const receiptRow = payment || legacy;
    if (!receiptRow) { sendJson(res,404,{error:'A confirmed payment receipt was not found.'}); return; }
    const requestName = receiptRow.resident_name;
    const requestReference = `DR-${new Date(receiptRow.requested_at).getUTCFullYear()}-${String(requestId).padStart(6,'0')}`;
    let filename = receiptRow.receipt_pdf_filename;
    if (!filename || !existsSync(resolve(PRIVATE_UPLOAD_DIR,filename))) {
      const issuedAt = receiptRow.receipt_issued_at || receiptRow.paid_at;
      filename = saveOfficialReceipt({
        receiptNumber:receiptRow.receipt_number, residentName:requestName,
        requestReference, document:receiptRow.document_name,
        amountCents:receiptRow.amount_cents, paymentMethod:payment?.method || 'Cash Payment',
        paidAt:receiptRow.paid_at, referenceNumber:payment?.reference_number || '', issuedAt,
      });
      const table = payment ? 'document_request_payments' : 'payment_receipts';
      db.prepare(`UPDATE ${table} SET receipt_pdf_filename=?,receipt_issued_at=COALESCE(receipt_issued_at,?) WHERE id=?`)
        .run(filename,issuedAt,receiptRow.id);
    }
    const bytes = readPrivateUpload(filename);
    if (!bytes) { sendJson(res,404,{error:'The official receipt file is unavailable.'}); return; }
    res.writeHead(200,{'Content-Type':'application/pdf','Content-Length':bytes.length,'Content-Disposition':`attachment; filename="${receiptRow.receipt_number}.pdf"`,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
    res.end(bytes); return;
  }
  const receiptRoute = /^(\/admin)?\/document-requests\/(\d+)\/receipt$/.exec(url.pathname);
  if (receiptRoute && req.method === 'GET') {
    const session = getSession(req);
    const isAdmin = Boolean(receiptRoute[1]);
    if (!session || (isAdmin ? session.role !== 'admin' : session.role !== 'resident')) {
      sendJson(res,403,{error:isAdmin?'Administrator access is required.':'A signed-in resident account is required.'}); return;
    }
    const requestId=Number(receiptRoute[2]);
    const payment=db.prepare(`SELECT p.*,d.id AS request_id,d.resident_id AS owner_id,d.resident_name,d.document_name,d.physical_fee_cents,d.digital_copy,d.digital_fee_cents,d.requested_at
      FROM document_request_payments p JOIN document_requests d ON d.id=p.request_id
      WHERE p.request_id=? AND p.status='Verified' AND p.receipt_number IS NOT NULL AND length(trim(p.receipt_number))>0${isAdmin?'':' AND d.resident_id=?'} ORDER BY p.id DESC LIMIT 1`)
      .get(...(isAdmin?[requestId]:[requestId,session.id]));
    const legacy=db.prepare(`SELECT p.*,d.id AS request_id,d.requested_at FROM payment_receipts p JOIN document_requests d ON d.id=p.request_id
      WHERE p.request_id=? AND p.payment_status='Paid'${isAdmin?'':' AND d.resident_id=?'}`).get(...(isAdmin?[requestId]:[requestId,session.id]));
    const receipt=payment
      ? receiptResponse({...payment,request_reference:`DR-${new Date(payment.requested_at).getUTCFullYear()}-${String(requestId).padStart(6,'0')}`,payment_method:payment.method,payment_status:'Paid',verification_status:payment.status,reference_number:payment.reference_number,transaction_id:payment.id,reviewed_at:payment.reviewed_at,receipt_issued_at:payment.receipt_issued_at || payment.paid_at})
      : receiptResponse(legacy ? {...legacy,verification_status:legacy.confirmed_by ? 'Verified' : '',transaction_id:legacy.id} : null);
    if (!receipt) { sendJson(res,404,{error:'Payment receipt not found.'}); return; }
    sendJson(res,200,{receipt});
    return;
  }
  if (req.method === 'GET' && url.pathname === '/admin/document-requests') {
    const session = getSession(req);
    if (!session || session.role !== 'admin') { sendJson(res,403,{error:'Administrator access is required.'}); return; }
    const rows = db.prepare(`SELECT d.*, p.id AS receipt_id,p.receipt_number,p.resident_name AS receipt_resident_name,p.document_name AS receipt_document_name,
      p.amount_cents,p.physical_fee_cents AS receipt_physical_fee_cents,p.digital_copy AS receipt_digital_copy,p.digital_fee_cents AS receipt_digital_fee_cents,p.paid_at,p.receipt_issued_at,p.payment_method AS receipt_payment_method,p.payment_status AS receipt_payment_status,
      dp.id AS payment_id,dp.method AS payment_method,dp.reference_number AS payment_reference_number,dp.proof_name AS payment_proof_name,dp.proof_mime_type AS payment_proof_mime_type,
      dp.proof_size_bytes AS payment_proof_size_bytes,dp.amount_cents AS payment_amount_cents,dp.status AS payment_status,dp.reason AS payment_reason,
      dp.submitted_at AS payment_submitted_at,dp.reviewed_at AS payment_reviewed_at,dp.paid_at AS payment_paid_at,dp.receipt_number AS payment_receipt_number,dp.receipt_issued_at AS payment_issued_at
      FROM document_requests d LEFT JOIN payment_receipts p ON p.request_id=d.id
      LEFT JOIN document_request_payments dp ON dp.id=(SELECT id FROM document_request_payments WHERE request_id=d.id ORDER BY id DESC LIMIT 1)
      ORDER BY d.requested_at DESC`).all();
    const historyQuery = db.prepare('SELECT status,reason,changed_at FROM document_request_status_history WHERE request_id=? ORDER BY id');
    withTransaction(()=>db.prepare("UPDATE document_request_notifications SET seen_at=? WHERE recipient_role='admin' AND seen_at IS NULL").run(new Date().toISOString()));
    sendJson(res,200,{requests:rows.map((row)=>mapDocumentRequest({...row,attachments:getRequestAttachments(row.id),documentRequirements:getActiveDocumentRequirements(row.document_name)},historyQuery.all(row.id).map((entry)=>({status:entry.status,date:entry.changed_at,...(entry.reason?{reason:entry.reason}:{})}))))});
    return;
  }
  const adminRequestStatusRoute = /^\/admin\/document-requests\/(\d+)\/status$/.exec(url.pathname);
  if (adminRequestStatusRoute && req.method === 'POST') {
    const session = getSession(req);
    if (!session || session.role !== 'admin') { sendJson(res,403,{error:'Administrator access is required.'}); return; }
    let body; try { body = await readBody(req); } catch { sendJson(res,400,{error:'Invalid request status update.'}); return; }
    const allowedStatuses = ['Under Review','Approved','Rejected'];
    if (!allowedStatuses.includes(body.status) || (body.status === 'Rejected' && !validText(body.reason,1000)) || (body.reason !== undefined && (typeof body.reason !== 'string' || body.reason.length > 1000))) { sendJson(res,400,{error:'Choose a valid status and provide a rejection reason when rejecting.'}); return; }
    const requestId = Number(adminRequestStatusRoute[1]);
    const updatedAt = new Date().toISOString();
    const update = withTransaction(() => {
      const record = db.prepare('SELECT id,resident_id,status,processing_status,digital_copy,digital_file,resident_name,document_name,purpose,fulfillment,fee_cents,physical_fee_cents,digital_fee_cents,requested_at FROM document_requests WHERE id=?').get(requestId);
      if (!record) return { error: 'not-found' };
      const transitions = { Pending:['Under Review','Rejected'], 'Under Review':['Approved','Rejected'], Approved:['Rejected'], 'Ready for Pickup':[], Completed:[], Rejected:[] };
      if (!transitions[record.status]?.includes(body.status)) return { error: `Cannot change a ${record.status} request to ${body.status}.` };
      if (body.status === 'Rejected' && record.processing_status !== 'Not Started') return { error:'A document cannot be rejected after processing has started.' };
      if (body.status === 'Rejected' && (db.prepare("SELECT 1 AS found FROM document_request_payments WHERE request_id=? AND status IN ('Pending Verification','Verified') LIMIT 1").get(requestId) || db.prepare('SELECT 1 AS found FROM payment_receipts WHERE request_id=?').get(requestId))) return { error:'Resolve or verify the submitted payment before rejecting this request.' };
      const processingStatus = record.processing_status;
      db.prepare('UPDATE document_requests SET status=?, rejection_reason=?, processing_status=? WHERE id=?').run(body.status,body.status === 'Rejected' ? body.reason.trim() : '',processingStatus,requestId);
      db.prepare('INSERT INTO document_request_status_history (request_id,status,reason,changed_by,changed_at) VALUES (?,?,?,?,?)').run(requestId,body.status,body.status === 'Rejected' ? body.reason.trim() : '',session.id,updatedAt);
      if(body.status==='Approved'||body.status==='Rejected')db.prepare("INSERT OR IGNORE INTO document_request_notifications (recipient_role,recipient_user_id,request_id,event_key,created_at) VALUES ('resident',?,?,?,?)").run(record.resident_id,requestId,`request:${requestId}:${body.status.toLowerCase()}`,updatedAt);
      if(body.status==='Approved'||body.status==='Rejected')recordActivity({actorId:session.id,entityType:'document_request',entityId:requestId,action:body.status.toLowerCase(),title:body.status==='Approved'?'Document request approved':'Document request rejected',status:body.status,meta:record.resident_name,occurredAt:updatedAt,details:[{label:'Resident',value:record.resident_name},{label:'Document',value:record.document_name},{label:'Purpose',value:record.purpose},{label:'Fulfillment',value:record.fulfillment},{label:'Request total',value:`â‚±${(record.fee_cents/100).toFixed(2)}`},{label:'Physical fee',value:`â‚±${(record.physical_fee_cents/100).toFixed(2)}`},{label:'Digital add-on fee',value:`â‚±${(record.digital_fee_cents/100).toFixed(2)}`},{label:'Submitted',value:record.requested_at},{label:'Decision',value:body.status},{...(body.reason?{label:'Rejection reason',value:body.reason.trim()}:{})}]});
      return { status: body.status, processingStatus, feeCents:record.fee_cents };
    });
    if (update.error === 'not-found') { sendJson(res,404,{error:'Document request not found.'}); return; }
    if (update.error) { sendJson(res,409,{error:update.error}); return; }
    sendJson(res,200,{status:body.status,statusLabel:body.status==='Approved'&&update.feeCents>0?'Approved - Awaiting Payment':body.status==='Pending'?'Pending Review':body.status,processingStatus:update.processingStatus,changedAt:updatedAt});
    return;
  }

  const adminProcessingRoute = /^\/admin\/document-requests\/(\d+)\/processing$/.exec(url.pathname);
  if (adminProcessingRoute && req.method === 'POST') {
    const session = getSession(req);
    if (!session || session.role !== 'admin') { sendJson(res,403,{error:'Administrator access is required.'}); return; }
    let body; try { body = await readBody(req); } catch { sendJson(res,400,{error:'Invalid document processing status.'}); return; }
    if (!['Processing','Ready for Release','Released'].includes(body.status)) { sendJson(res,400,{error:'Choose a valid document processing status.'}); return; }
    const requestId=Number(adminProcessingRoute[1]);
    const changedAt=new Date().toISOString();
    const result=withTransaction(()=>{
      const record=db.prepare('SELECT * FROM document_requests WHERE id=?').get(requestId);
      if(!record)return {error:'not-found'};
      if(record.status!=='Approved')return {error:'Only approved requests can be processed.'};
      const paid=record.fee_cents===0 || Boolean(db.prepare("SELECT 1 AS found FROM document_request_payments WHERE request_id=? AND status='Verified' LIMIT 1").get(requestId)) || Boolean(db.prepare('SELECT 1 AS found FROM payment_receipts WHERE request_id=?').get(requestId));
      if(!paid)return {error:'Verify or record payment before processing this document.'};
      const allowed={ 'Not Started':['Processing'], Processing:['Ready for Release'], 'Ready for Release':['Released'], Released:[] };
      if(!allowed[record.processing_status]?.includes(body.status))return {error:`Cannot change ${record.processing_status} to ${body.status}.`};
      if(body.status==='Ready for Release'&&record.digital_copy&&!readValidDigitalUpload(record))return {error:'Upload a valid digital copy before marking this request ready for release.'};
      if(body.status==='Released'&&record.digital_copy&&!readValidDigitalUpload(record))return {error:'Upload a valid digital copy before releasing this request.'};
      db.prepare('UPDATE document_requests SET processing_status=?,digital_released_at=CASE WHEN ?=\'Released\' AND digital_copy=1 THEN ? WHEN ?<>\'Released\' THEN NULL ELSE digital_released_at END WHERE id=?').run(body.status,body.status,changedAt,body.status,requestId);
      db.prepare('INSERT INTO document_request_status_history(request_id,status,reason,changed_by,changed_at) VALUES(?,?,?,?,?)').run(requestId,body.status,'',session.id,changedAt);
      recordActivity({actorId:session.id,entityType:'document_request',entityId:requestId,action:`document-${body.status.toLowerCase().replace(/[^a-z]+/g,'-')}`,title:`Document ${body.status.toLowerCase()}`,status:body.status,meta:record.resident_name,occurredAt:changedAt,details:[{label:'Document',value:record.document_name},{label:'Status',value:body.status}]});
      return {status:body.status};
    });
    if(result.error){sendJson(res,result.error==='not-found'?404:409,{error:result.error});return;}
    sendJson(res,200,{status:'Approved',statusLabel:result.status,processingStatus:result.status,changedAt,digitalAvailableAt:result.status==='Released'?changedAt:null});return;
  }
  const cashReceiptRoute = /^\/admin\/document-requests\/(\d+)\/confirm-cash-payment$/.exec(url.pathname);
  if (cashReceiptRoute && req.method === 'POST') {
    const session = getSession(req);
    if (!session || session.role !== 'admin') { sendJson(res,403,{error:'Administrator access is required.'}); return; }
    const requestId = Number(cashReceiptRoute[1]);
    const issueReceipt = withTransaction(() => {
      const existing = db.prepare('SELECT * FROM payment_receipts WHERE request_id=?').get(requestId);
      const requestRow = db.prepare('SELECT * FROM document_requests WHERE id=?').get(requestId);
      if (!requestRow) return null;
      if (requestRow.status !== 'Approved') return { error: 'Cash can be recorded only after the request is approved.' };
      if (existing) return existing;
      if (requestRow.fee_cents <= 0) return { error: 'No cash payment is due for this document.' };
      if (!db.prepare("SELECT enabled FROM document_payment_methods WHERE method='Cash Payment'").get()?.enabled) return { error:'Cash payment is currently disabled.' };
      if (db.prepare("SELECT 1 AS found FROM document_request_payments WHERE request_id=? AND status='Verified' LIMIT 1").get(requestId)) return { error:'A payment has already been verified for this request.' };
      if (db.prepare("SELECT 1 AS found FROM document_request_payments WHERE request_id=? AND status='Pending Verification'").get(requestId)) return { error:'Review the submitted cash payment before recording it.' };
      const paidAt = new Date().toISOString();
      const inserted = db.prepare(`INSERT INTO payment_receipts (request_id,receipt_number,resident_id,resident_name,document_name,amount_cents,physical_fee_cents,digital_copy,digital_fee_cents,paid_at,payment_method,payment_status,confirmed_by)
        VALUES (?, '', ?, ?, ?, ?, ?, ?, ?, ?, 'Cash', 'Paid', ?)`)
        .run(requestId,requestRow.resident_id,requestRow.resident_name,requestRow.document_name,requestRow.fee_cents,requestRow.physical_fee_cents,requestRow.digital_copy,requestRow.digital_fee_cents,paidAt,session.id);
      const receiptId = Number(inserted.lastInsertRowid);
      const receiptNumber = `EB-${paidAt.slice(0,4)}-${String(receiptId).padStart(8,'0')}`;
      db.prepare('UPDATE payment_receipts SET receipt_number=? WHERE id=?').run(receiptNumber,receiptId);
      const requestReference = `DR-${new Date(requestRow.requested_at).getUTCFullYear()}-${String(requestId).padStart(6, '0')}`;
      const receiptPdfFilename = saveOfficialReceipt({
        receiptNumber, residentName: requestRow.resident_name, requestReference,
        document: requestRow.document_name, amountCents: requestRow.fee_cents,
        paymentMethod: 'Cash Payment', paidAt, referenceNumber: '', issuedAt: paidAt,
      });
      db.prepare('UPDATE payment_receipts SET receipt_pdf_filename=?,receipt_issued_at=? WHERE id=?').run(receiptPdfFilename,paidAt,receiptId);
      db.prepare("UPDATE document_requests SET processing_status='Not Started' WHERE id=?").run(requestId);
      recordActivity({actorId:session.id,entityType:'document_request',entityId:requestId,action:'payment-confirmed',title:'Cash payment confirmed',status:'Paid',meta:requestRow.resident_name,occurredAt:paidAt,details:[{label:'Receipt number',value:receiptNumber},{label:'Resident',value:requestRow.resident_name},{label:'Document',value:requestRow.document_name},{label:'Physical copy fee',value:`â‚±${(requestRow.physical_fee_cents/100).toFixed(2)}`},{label:'Digital copy',value:requestRow.digital_copy?'Yes':'No'},{label:'Digital add-on fee',value:`â‚±${(requestRow.digital_fee_cents/100).toFixed(2)}`},{label:'Total paid',value:`â‚±${(requestRow.fee_cents/100).toFixed(2)}`},{label:'Payment method',value:'Cash'},{label:'Payment status',value:'Paid'},{label:'Paid at',value:paidAt}]});
      return db.prepare('SELECT * FROM payment_receipts WHERE id=?').get(receiptId);
    });
    if (!issueReceipt) { sendJson(res,404,{error:'Document request not found.'}); return; }
    if (issueReceipt.error) { sendJson(res,409,{error:issueReceipt.error}); return; }
    sendJson(res,200,{receipt:receiptResponse(issueReceipt)});
    return;
  }
  const uploadDigitalDocumentRoute = /^\/admin\/document-requests\/(\d+)\/digital-copy$/.exec(url.pathname);
  if (uploadDigitalDocumentRoute && req.method === 'POST') {
    const session=getSession(req);
    if(!session||session.role!=='admin'){sendJson(res,403,{error:'Administrator access is required.'});return;}
    let body;try{body=await readJson(req,8*1024*1024);}catch(error){sendJson(res,error.message==='Request body too large'?413:400,{error:'Invalid digital document upload.'});return;}
    if(!validText(body.name,200)){sendJson(res,400,{error:'Provide a valid document filename.'});return;}
    const dataMatch=typeof body.data==='string'?/^data:(application\/pdf|image\/(?:jpeg|jpg|png));base64,([A-Za-z0-9+/=]+)$/.exec(body.data):null;
    const payload=dataMatch?.[2];
    const mime=dataMatch?.[1]==='image/jpg'?'image/jpeg':dataMatch?.[1]||'';
    const ext=mime==='application/pdf'?'pdf':mime==='image/jpeg'?'jpg':mime==='image/png'?'png':null;
    if(!payload||!ext){sendJson(res,400,{error:'Digital copies must be PDF, JPG, JPEG, or PNG files.'});return;}
    const fileBytes=Buffer.from(payload,'base64');
    if(!fileBytes.length||fileBytes.length>5*1024*1024){sendJson(res,400,{error:'Digital copy must be under 5 MB.'});return;}
    const signatureValid=mime==='application/pdf'
      ? fileBytes.subarray(0,5).toString('ascii')==='%PDF-'
      : mime==='image/jpeg'
        ? fileBytes[0]===0xff&&fileBytes[1]===0xd8&&fileBytes[2]===0xff
        : fileBytes[0]===0x89&&fileBytes[1]===0x50&&fileBytes[2]===0x4e&&fileBytes[3]===0x47;
    if(!signatureValid){sendJson(res,400,{error:'The selected file content does not match its PDF or image type.'});return;}
    const requestId=Number(uploadDigitalDocumentRoute[1]);
    const requestRow=db.prepare(`SELECT d.id,d.status,d.digital_copy,d.processing_status,p.payment_status AS payment_receipt,
      (SELECT status FROM document_request_payments WHERE request_id=d.id ORDER BY id DESC LIMIT 1) AS payment_submission_status
      FROM document_requests d LEFT JOIN payment_receipts p ON p.request_id=d.id WHERE d.id=?`).get(requestId);
    if(!requestRow){sendJson(res,404,{error:'Document request not found.'});return;}
    if(!requestRow.digital_copy||(!requestRow.payment_receipt&&requestRow.payment_submission_status!=='Verified')){sendJson(res,409,{error:'A verified payment for a digital Solicitation request is required before upload.'});return;}
    if(requestRow.status==='Rejected'||requestRow.processing_status==='Released'){sendJson(res,409,{error:'This request can no longer receive a digital copy.'});return;}
    const originalName=body.name;
    const originalExtension=originalName.trim().split('.').pop().toLowerCase();
    if(originalExtension!==ext && !(mime==='image/jpeg'&&originalExtension==='jpeg')){sendJson(res,400,{error:'The filename extension must match the selected file type.'});return;}
    const fileName=`document-${randomBytes(24).toString('hex')}.${ext}`;
    writeFileSync(resolve(PRIVATE_UPLOAD_DIR,fileName),fileBytes,{flag:'wx',mode:0o600});
    let uploadedAt;let previousFile;let storedFile;
    try {
      uploadedAt=new Date().toISOString();
      storedFile=withTransaction(()=>{
        previousFile=db.prepare('SELECT digital_file FROM document_requests WHERE id=?').get(requestId)?.digital_file;
        db.prepare('UPDATE document_requests SET digital_file=?,digital_file_name=?,digital_file_mime_type=?,digital_uploaded_at=?,digital_released_at=NULL WHERE id=?').run(fileName,originalName,mime,uploadedAt,requestId);
        const persisted=db.prepare('SELECT digital_file,digital_file_name,digital_file_mime_type,digital_uploaded_at FROM document_requests WHERE id=?').get(requestId);
        const storedBytes=readValidDigitalUpload(persisted);
        if(persisted?.digital_file!==fileName||persisted.digital_file_name!==originalName||persisted.digital_file_mime_type!==mime||persisted.digital_uploaded_at!==uploadedAt||!storedBytes||!storedBytes.equals(fileBytes)){
          throw new Error('Stored digital document metadata could not be verified.');
        }
        return persisted;
      });
    } catch(error) { try{unlinkSync(resolve(PRIVATE_UPLOAD_DIR,fileName));}catch{} throw error; }
    if(previousFile&&previousFile!==fileName){const oldPath=resolvePrivateUploadPath(previousFile);if(oldPath){try{unlinkSync(oldPath);}catch{}}}
    sendJson(res,201,{
      digitalDeliveryStatus:'Pending release',
      digitalUploadedAt:storedFile.digital_uploaded_at,
      digitalFileName:storedFile.digital_file_name,
      digitalFileMimeType:storedFile.digital_file_mime_type,
      digitalFileReference:storedFile.digital_file,
    });return;
  }
  const deleteDigitalCopyRoute=/^\/admin\/document-requests\/(\d+)\/digital-copy$/.exec(url.pathname);
  if(deleteDigitalCopyRoute&&req.method==='DELETE'){
    const session=getSession(req);
    if(!session||session.role!=='admin'){sendJson(res,403,{error:'Administrator access is required.'});return;}
    const requestId=Number(deleteDigitalCopyRoute[1]);
    const record=db.prepare('SELECT id,digital_file,processing_status FROM document_requests WHERE id=?').get(requestId);
    if(!record){sendJson(res,404,{error:'Document request not found.'});return;}
    if(record.processing_status==='Released'){sendJson(res,409,{error:'A released digital copy cannot be removed.'});return;}
    withTransaction(()=>db.prepare('UPDATE document_requests SET digital_file=NULL,digital_file_name=NULL,digital_file_mime_type=NULL,digital_uploaded_at=NULL,digital_released_at=NULL WHERE id=?').run(requestId));
    if(record.digital_file){const oldPath=resolvePrivateUploadPath(record.digital_file);if(oldPath){try{unlinkSync(oldPath);}catch{}}}
    sendJson(res,200,{digitalDeliveryStatus:'Unavailable',digitalAvailableAt:null});return;
  }
  const residentDigitalCopyRoute=/^\/document-requests\/(\d+)\/digital-copy$/.exec(url.pathname);
  const adminDigitalCopyRoute=/^\/admin\/document-requests\/(\d+)\/digital-copy$/.exec(url.pathname);
  if((residentDigitalCopyRoute||adminDigitalCopyRoute)&&req.method==='GET'){
    const session=getSession(req);
    if(!session){sendJson(res,403,{error:'A signed-in account is required.'});return;}
    if(residentDigitalCopyRoute&&session.role!=='resident'){sendJson(res,403,{error:'Resident access is required.'});return;}
    if(adminDigitalCopyRoute&&session.role!=='admin'){sendJson(res,403,{error:'Administrator access is required.'});return;}
    const requestId=Number((residentDigitalCopyRoute||adminDigitalCopyRoute)[1]);
    const row=residentDigitalCopyRoute
      ? db.prepare("SELECT d.digital_file,d.digital_file_name,d.digital_file_mime_type,d.digital_copy,d.processing_status,p.payment_status,(SELECT status FROM document_request_payments WHERE request_id=d.id ORDER BY id DESC LIMIT 1) AS payment_submission_status FROM document_requests d LEFT JOIN payment_receipts p ON p.request_id=d.id WHERE d.id=? AND d.resident_id=?").get(requestId,session.id)
      : db.prepare("SELECT d.digital_file,d.digital_file_name,d.digital_file_mime_type,d.digital_copy,d.processing_status,p.payment_status,(SELECT status FROM document_request_payments WHERE request_id=d.id ORDER BY id DESC LIMIT 1) AS payment_submission_status FROM document_requests d LEFT JOIN payment_receipts p ON p.request_id=d.id WHERE d.id=?").get(requestId);
    if(!row){sendJson(res,404,{error:'Digital document not found.'});return;}
    if(!row.digital_copy||(row.payment_status!=='Paid'&&row.payment_submission_status!=='Verified')){sendJson(res,409,{error:'A verified payment is required for this digital copy.'});return;}
    if(residentDigitalCopyRoute && row.processing_status!=='Released'){sendJson(res,409,{error:'This digital document has not been released yet.'});return;}
    if(!row.digital_file){sendJson(res,404,{error:'Digital document is not available yet.'});return;}
    const fileBytes=readValidDigitalUpload(row);
    if(!fileBytes){sendJson(res,404,{error:'Digital document not found.'});return;}
    const mime=getDigitalDocumentMime(row);
    res.writeHead(200,{'Content-Type':mime,'Content-Disposition':`attachment; filename="${String(row.digital_file_name||'digital-copy').replace(/["\\\r\n]/g,'_')}"`,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
    res.end(fileBytes);return;
  }
  const adminDigitalDownloadRoute=/^\/admin\/document-requests\/(\d+)\/digital-copy\/download$/.exec(url.pathname);
  if(adminDigitalDownloadRoute&&req.method==='GET'){
    const session=getSession(req);
    if(!session||session.role!=='admin'){sendJson(res,403,{error:'Administrator access is required.'});return;}
    const requestId=Number(adminDigitalDownloadRoute[1]);
    const row=db.prepare("SELECT d.digital_file,d.digital_file_name,d.digital_file_mime_type,d.digital_copy,d.processing_status,p.payment_status,(SELECT status FROM document_request_payments WHERE request_id=d.id ORDER BY id DESC LIMIT 1) AS payment_submission_status FROM document_requests d LEFT JOIN payment_receipts p ON p.request_id=d.id WHERE d.id=?").get(requestId);
    if(!row?.digital_copy||(row.payment_status!=='Paid'&&row.payment_submission_status!=='Verified')||!row.digital_file){sendJson(res,404,{error:'Digital document not found.'});return;}
    const fileBytes=readValidDigitalUpload(row);
    if(!fileBytes){sendJson(res,404,{error:'Digital document not found.'});return;}
    const mime=getDigitalDocumentMime(row);
    res.writeHead(200,{'Content-Type':mime,'Content-Disposition':`attachment; filename="${String(row.digital_file_name||'digital-copy').replace(/["\\\r\n]/g,'_')}"`,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(fileBytes);return;
  }
  if (req.method === 'POST' && url.pathname === '/incidents') {
    const session = getSession(req);
    if (!session || session.role !== 'resident') { sendJson(res,403,{error:'A signed-in resident account is required.'}); return; }
    if (session.verificationStatus !== 'Verified') { sendJson(res,403,{error:'Verified resident status is required to submit an incident report.'}); return; }
    let body; try { body=await readBody(req, 8 * 1024 * 1024); } catch (error) { sendJson(res,error.message === 'Request body too large' ? 413 : 400,{error:'Invalid incident report.'}); return; }
    const validCategories=['Fire','Accident','Theft','Medical Emergency','Flood','Other'];
    const occurrenceAccuracy=body.incidentTimeAccuracy??(body.incidentTime?'exact':'unknown');
    if(!['exact','approximate','unknown'].includes(occurrenceAccuracy)){sendJson(res,400,{error:'Choose exact, approximate, or unknown incident time accuracy.'});return;}
    if (!validCategories.includes(body.category) || !validText(body.title,100) || !validText(body.description,1000) || !validText(body.location,250) || (body.directions && (typeof body.directions!=='string'||body.directions.length>250))) { sendJson(res,400,{error:'Complete the incident category, title, description, and location.'}); return; }
    let incidentAt=null;
    if (body.incidentDate || body.incidentTime) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(body.incidentDate||'') || (body.incidentTime && !/^\d{1,2}:\d{2} (AM|PM)$/.test(body.incidentTime))) { sendJson(res,400,{error:'Provide a valid incident date and time.'}); return; }
      const [year,month,day]=body.incidentDate.split('-').map(Number); const localCheck=new Date(Date.UTC(year,month-1,day));
      if(localCheck.getUTCFullYear()!==year||localCheck.getUTCMonth()!==month-1||localCheck.getUTCDate()!==day) { sendJson(res,400,{error:'Invalid incident date and time.'}); return; }
      if (body.incidentTime) {
        const hm=/^(\d{1,2}):(\d{2}) (AM|PM)$/.exec(body.incidentTime); const rawHour=Number(hm[1]); let hour=rawHour%12;if(hm[3]==='PM')hour+=12;
        if(rawHour<1||rawHour>12||Number(hm[2])>59) { sendJson(res,400,{error:'Invalid incident date and time.'}); return; }
        const candidate=new Date(Date.UTC(year,month-1,day,hour-8,Number(hm[2])));
        incidentAt=candidate.toISOString();
      }
    }
    let photo = null;
    try {
      if (body.attachment !== undefined && body.attachment !== null) {
        if (typeof body.attachment !== 'object' || Array.isArray(body.attachment) || !validText(body.attachment.name,200)) throw new Error('Provide a valid incident photo filename.');
        photo = parseImage(body.attachment.data, 'Incident photo');
      }
    }
    catch (error) { sendJson(res,400,{error:error.message}); return; }
    let attachmentFile = null;
    const insert=db.prepare('INSERT INTO incident_reports (resident_id,category,title,description,incident_at,incident_time_accuracy,location,directions,submitted_at,attachment_file,attachment_name) VALUES (?,?,?,?,?,?,?,?,?,?,?)');
    let result;
    try {
      result=withTransaction(()=>{
        const officialSubmittedAt=new Date().toISOString();
        if (photo) attachmentFile = saveImage(photo);
        const inserted=insert.run(session.id,body.category,body.title.trim(),body.description.trim(),incidentAt,occurrenceAccuracy,body.location.trim(),(body.directions||'').trim(),officialSubmittedAt,attachmentFile,photo ? (validText(body.attachment?.name,200) ? body.attachment.name.trim() : 'Incident photo') : null);
        const id=Number(inserted.lastInsertRowid);const reporter=db.prepare('SELECT first_name,middle_name,last_name,suffix FROM resident_profiles WHERE user_id=?').get(session.id);const reporterName=[reporter?.first_name,reporter?.middle_name,reporter?.last_name,reporter?.suffix].filter(Boolean).join(' ');
        recordActivity({actorId:session.id,entityType:'incident',entityId:id,action:'submitted',title:'Incident report submitted',status:'New',meta:reporterName,occurredAt:officialSubmittedAt,details:[{label:'Resident',value:reporterName},{label:'Category',value:body.category},{label:'Title',value:body.title.trim()},{label:'Submitted at',value:officialSubmittedAt},{label:'Status',value:'New'},{label:'Photo attached',value:attachmentFile?'Yes':'No'}]});
        return {id,submittedAt:officialSubmittedAt,hasAttachment:Boolean(attachmentFile)};
      });
    } catch (error) {
      if (attachmentFile) { try { unlinkSync(resolve(PRIVATE_UPLOAD_DIR,attachmentFile)); } catch {} }
      throw error;
    }
    sendJson(res,201,result); return;
  }
  if (req.method === 'GET' && url.pathname === '/incidents') {
    const session=getSession(req);
    if(!session||session.role!=='resident'){sendJson(res,403,{error:'A signed-in resident account is required.'});return;}
    const reports=db.prepare('SELECT id,category,title,description,incident_at AS incidentAt,incident_time_accuracy AS incidentTimeAccuracy,location,directions,submitted_at AS submittedAt,status,attachment_file AS attachmentFile FROM incident_reports WHERE resident_id=? ORDER BY submitted_at DESC').all(session.id);
    sendJson(res,200,{reports:reports.map(({attachmentFile,...report})=>({...report,hasAttachment:Boolean(attachmentFile)}))});return;
  }
  if (req.method === 'GET' && url.pathname === '/admin/incidents') {
    const session=getSession(req);
    if(!session||session.role!=='admin'){sendJson(res,403,{error:'Administrator access is required.'});return;}
    const reports=db.prepare('SELECT r.id,r.category,r.title,r.description,r.incident_at AS incidentAt,r.incident_time_accuracy AS incidentTimeAccuracy,r.location,r.directions,r.submitted_at AS submittedAt,r.status,r.admin_notes AS adminNotes,r.attachment_file AS attachmentFile,u.email AS residentEmail FROM incident_reports r JOIN users u ON u.id=r.resident_id ORDER BY r.submitted_at DESC').all();
    sendJson(res,200,{reports:reports.map(({attachmentFile,...report})=>({...report,hasAttachment:Boolean(attachmentFile)}))});return;
  }
  const residentIncidentAttachmentRoute=/^\/incidents\/(\d+)\/attachment$/.exec(url.pathname);
  const adminIncidentAttachmentRoute=/^\/admin\/incidents\/(\d+)\/attachment$/.exec(url.pathname);
  if ((residentIncidentAttachmentRoute||adminIncidentAttachmentRoute)&&req.method==='GET') {
    const session=getSession(req);
    if(!session){sendJson(res,403,{error:'A signed-in account is required.'});return;}
    const reportId=Number((residentIncidentAttachmentRoute||adminIncidentAttachmentRoute)[1]);
    if(residentIncidentAttachmentRoute&&session.role!=='resident'){sendJson(res,403,{error:'Resident access is required.'});return;}
    if(adminIncidentAttachmentRoute&&session.role!=='admin'){sendJson(res,403,{error:'Administrator access is required.'});return;}
    const report=residentIncidentAttachmentRoute
      ? db.prepare('SELECT attachment_file,attachment_name FROM incident_reports WHERE id=? AND resident_id=?').get(reportId,session.id)
      : db.prepare('SELECT attachment_file,attachment_name FROM incident_reports WHERE id=?').get(reportId);
    if(!report?.attachment_file){sendJson(res,404,{error:'Incident photo not found.'});return;}
    const photoBytes=readPrivateUpload(report.attachment_file);
    if(!photoBytes){sendJson(res,404,{error:'Incident photo not found.'});return;}
    const ext=report.attachment_file.split('.').pop();
    const mime=ext==='jpg'?'image/jpeg':`image/${ext}`;
    res.writeHead(200,{'Content-Type':mime,'Content-Disposition':`inline; filename="${String(report.attachment_name||'incident-photo').replace(/["\\\r\n]/g,'_')}"`,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
    res.end(photoBytes);return;
  }
  const adminIncidentUpdateRoute=/^\/admin\/incidents\/(\d+)$/.exec(url.pathname);
  if(adminIncidentUpdateRoute&&req.method==='PATCH'){
    const session=getSession(req);
    if(!session||session.role!=='admin'){sendJson(res,403,{error:'Administrator access is required.'});return;}
    let body;try{body=await readBody(req);}catch{sendJson(res,400,{error:'Invalid incident update.'});return;}
    const allowedStatuses=['New','Under Review','In Progress','Resolved'];
    const hasStatus=Object.prototype.hasOwnProperty.call(body,'status');
    const hasNotes=Object.prototype.hasOwnProperty.call(body,'adminNotes');
    if((!hasStatus&&!hasNotes)||(hasStatus&&!allowedStatuses.includes(body.status))||(hasNotes&&(typeof body.adminNotes!=='string'||body.adminNotes.length>2000))){sendJson(res,400,{error:'Provide a valid incident status or administrative note.'});return;}
    const updated=withTransaction(()=>{
      const existing=db.prepare('SELECT id,resident_id,category,title,description,location,directions,submitted_at AS submittedAt,status,admin_notes AS adminNotes FROM incident_reports WHERE id=?').get(Number(adminIncidentUpdateRoute[1]));
      if(!existing)return null;
      const status=hasStatus?body.status:existing.status;
      const adminNotes=hasNotes?body.adminNotes.trim():existing.adminNotes;
      db.prepare('UPDATE incident_reports SET status=?,admin_notes=? WHERE id=?').run(status,adminNotes,existing.id);
      if(status!==existing.status||adminNotes!==existing.adminNotes){const person=db.prepare('SELECT first_name,middle_name,last_name,suffix FROM resident_profiles WHERE user_id=?').get(existing.resident_id);const residentName=[person?.first_name,person?.middle_name,person?.last_name,person?.suffix].filter(Boolean).join(' ');const statusChanged=status!==existing.status;recordActivity({actorId:session.id,entityType:'incident',entityId:existing.id,action:statusChanged?'status-changed':'note-updated',title:statusChanged?`Incident report marked ${status}`:'Incident report admin note updated',status,meta:`${existing.category} Â· ${existing.title}`,occurredAt:new Date().toISOString(),details:[{label:'Resident',value:residentName},{label:'Category',value:existing.category},{label:'Title',value:existing.title},{label:'Submitted at',value:existing.submittedAt},{label:'Previous status',value:existing.status},{label:'Current status',value:status}]});}
      return {id:existing.id,status,adminNotes};
    });
    if(!updated){sendJson(res,404,{error:'Incident report not found.'});return;}
    sendJson(res,200,updated);return;
  }
  if (req.method === 'POST' && url.pathname === '/auth/login') {
    const ip = clientIp(req);
    let body;
    try {
      body = await readJson(req);
    } catch (error) {
      sendJson(res, error.message === 'Request body too large' ? 413 : 400, { error: 'Invalid sign-in request.' });
      return;
    }
    const email = typeof body.email === 'string' && body.email.length <= 254 ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (loginLimit(ip, email)) {
      sendJson(res, 429, { error: 'Too many sign-in attempts. Try again later.' });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !password || password.length > 256) {
      recordLoginFailure(ip, email);
      sendJson(res, 401, { error: 'Email or password is incorrect.' });
      return;
    }
    const user = db.prepare('SELECT id, email, password_salt, password_hash, role, verification_status FROM users WHERE email = ?').get(email);
    const salt = user ? user.password_salt : Buffer.alloc(16);
    const expectedHash = user ? user.password_hash : Buffer.alloc(64);
    const suppliedHash = await scryptAsync(password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
    const validPassword = timingSafeEqual(expectedHash, suppliedHash);
    if (!user || !validPassword) {
      recordLoginFailure(ip, email);
      sendJson(res, 401, { error: 'Email or password is incorrect.' });
      return;
    }
    if (IS_PRODUCTION && DEMO_ACCOUNTS.some((account) => account.email.toLowerCase() === email)) {
      recordLoginFailure(ip, email);
      sendJson(res, 401, { error: 'Email or password is incorrect.' });
      return;
    }
    if (user.role === 'resident') {
      const profile = db.prepare('SELECT verification_status, rejection_reason FROM resident_profiles WHERE user_id = ?').get(user.id);
      if (user.verification_status === 'Pending Activation') {
        sendJson(res,403,{error:'Your application is approved. Complete account activation to set a password before signing in.',activationRequired:true});
        return;
      }
      if (user.verification_status !== 'Verified' || (profile && profile.verification_status !== 'Verified')) {
        const status = profile?.verification_status || user.verification_status;
        sendJson(res, 403, { error: status === 'Rejected' ? `Your registration was rejected. Please review the administrator's remarks and resubmit your application.${profile?.rejection_reason ? ` Reason: ${profile.rejection_reason}` : ''}` : 'Your account is currently waiting for barangay verification.', verificationStatus: status, rejectionReason: profile?.rejection_reason || '' });
        return;
      }
    }
    clearLoginFailures(ip, email);
    const token = randomBytes(32).toString('base64url');
    const expiresAt = Date.now() + SESSION_TTL_MS;
    db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(hashToken(token), user.id, expiresAt);
    const loggedIn = db.prepare('SELECT id,email,role,verification_status FROM users WHERE id=?').get(user.id);
    const profile = loggedIn.role === 'resident' ? db.prepare('SELECT first_name,middle_name,last_name,suffix,house_number,street,purok,contact_number FROM resident_profiles WHERE user_id=?').get(loggedIn.id) : null;
    sendJson(res, 200, { token, expiresAt, user: { id: loggedIn.id, email: loggedIn.email, role: loggedIn.role, verificationStatus: loggedIn.verification_status, ...(profile ? { fullName:[profile.first_name,profile.middle_name,profile.last_name,profile.suffix].filter(Boolean).join(' '),contactNumber:profile.contact_number,address:[profile.house_number,profile.street,profile.purok].filter(Boolean).join(', ') } : {}) } });
    return;
  }
  // New applications are stored separately; a resident login is created only after approval.
  if (req.method === 'POST' && url.pathname === '/auth/register') {
    const startedAt = Date.now();
    let requestBytesReceived = 0;
    let jsonParsed = null;
    let responseFinished = false;
    req.on('data', (chunk) => { requestBytesReceived += chunk.length; });
    registrationDiagnostic('request-start', {
      startedAt: new Date(startedAt).toISOString(),
      method: req.method,
      path: url.pathname,
      contentType: req.headers['content-type'] || null,
      contentLength: req.headers['content-length'] ? Number(req.headers['content-length']) : null,
    });
    res.once('finish', () => {
      responseFinished = true;
      registrationDiagnostic('response-finish', {
        startedAt: new Date(startedAt).toISOString(),
        durationMs: Date.now() - startedAt,
        requestBytesReceived,
        jsonParsed,
        responseTerminated: true,
        status: res.statusCode,
      });
    });
    res.once('close', () => {
      if (!responseFinished) {
        registrationDiagnostic('response-closed-early', {
          startedAt: new Date(startedAt).toISOString(),
          durationMs: Date.now() - startedAt,
          requestBytesReceived,
          jsonParsed,
          responseTerminated: false,
          status: res.statusCode,
        });
      }
    });
    const ip=clientIp(req);
    if(registrationLimit(ip)){sendJson(res,429,{error:'Too many registration attempts. Try again later.'});return;}
    let body;try{
      body=await readJson(req,MAX_REGISTRATION_BODY_BYTES);
      jsonParsed = true;
      registrationDiagnostic('json-parse', { startedAt: new Date(startedAt).toISOString(), success: true, requestBytesReceived });
    }catch(error){
      jsonParsed = false;
      registrationDiagnostic('json-parse', { startedAt: new Date(startedAt).toISOString(), success: false, requestBytesReceived, failure: error.message==='Request body too large'?'body-limit':'invalid-json-or-read-error' });
      sendJson(res,error.message==='Request body too large'?413:400,{error:error.message==='Request body too large'?'Registration request exceeds the 8 MiB upload limit. Reduce image sizes and try again.':'Invalid registration request.'});return;
    }
    if(!body||typeof body!=='object'||Array.isArray(body)){sendJson(res,400,{error:'Invalid registration request.'});return;}
    const fields=['firstName','lastName','birthdate','gender','houseNumber','street','purok','contactNumber','email','idType','idNumber'];
    const optionalFields=['middleName','suffix'];
    if(fields.some((key)=>!validText(body[key],key==='email'?254:200))||optionalFields.some((key)=>body[key]!==undefined&&(typeof body[key]!=='string'||body[key].length>200))||!/^\S+@\S+\.\S+$/.test(body.email)||!validBirthdate(body.birthdate)||!validPhilippineMobile(body.contactNumber)||!['Male','Female','Prefer not to say'].includes(body.gender)||!['Barangay ID',"Voter's ID",'National ID','Postal ID','Other Valid ID'].includes(body.idType)){
      sendJson(res,400,{error:'Check the required fields: enter a valid non-future birthdate, Philippine mobile number, email, gender, ID type, and address.'});return;
    }
    let idImage,residencyImage;try{idImage=parseImage(body.idImage,'Valid ID');residencyImage=parseImage(body.residencyImage,'Proof of residency',true);}catch(error){sendJson(res,400,{error:error.message});return;}
    if(idImage.data.length+(residencyImage?.data.length||0)>MAX_REGISTRATION_IMAGE_BYTES){sendJson(res,400,{error:'The ID image and proof of residency must total no more than 5 MiB.'});return;}
    const email=body.email.trim().toLowerCase();
    if(registrationAccountLimit(email)){sendJson(res,429,{error:'Too many registration attempts for this account. Try again later.'});return;}
    const existingUser=db.prepare("SELECT u.id,u.role,u.verification_status,p.verification_status AS profile_status FROM users u LEFT JOIN resident_profiles p ON p.user_id=u.id WHERE u.email=?").get(email);
    if(existingUser&&(existingUser.role!=='resident'||(existingUser.verification_status==='Verified'&&existingUser.profile_status==='Verified'))){sendJson(res,409,{error:'An account with this email already exists.'});return;}
    if(db.prepare("SELECT 1 AS found FROM registration_applications WHERE email=? COLLATE NOCASE AND status='Pending'").get(email)){sendJson(res,409,{error:'A pending application with this email already exists.'});return;}
    recordRegistrationAttempt(ip);recordRegistrationAccountAttempt(email);
    const statusToken=randomBytes(32).toString('base64url'),submittedAt=new Date().toISOString();let idFile,residencyFile,applicationId;
    try{withTransaction(()=>{
      idFile=saveImage(idImage);residencyFile=saveImage(residencyImage);
      const saved=db.prepare(`INSERT INTO registration_applications(first_name,middle_name,last_name,suffix,birthdate,gender,house_number,street,purok,contact_number,email,id_type,id_number,id_file,residency_file,submitted_at,status,status_token_hash,legacy_user_id)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, 'Pending',?,?)`).run(body.firstName.trim(),(body.middleName||'').trim(),body.lastName.trim(),(body.suffix||'').trim(),body.birthdate,body.gender,body.houseNumber.trim(),body.street.trim(),body.purok.trim(),body.contactNumber.trim(),email,body.idType,body.idNumber.trim(),idFile,residencyFile,submittedAt,hashToken(statusToken),existingUser?.id||null);
      applicationId=Number(saved.lastInsertRowid);
    });}catch(error){if(idFile)try{unlinkSync(resolve(PRIVATE_UPLOAD_DIR,idFile));}catch{}if(residencyFile)try{unlinkSync(resolve(PRIVATE_UPLOAD_DIR,residencyFile));}catch{}if(/SQLITE_CONSTRAINT_UNIQUE|UNIQUE constraint failed/i.test(error.message||'')){sendJson(res,409,{error:'An application or account with this email already exists.'});return;}throw error;}
    sendJson(res,201,{applicationId,status:'Pending',statusToken,submittedAt,message:'Your application was submitted and is awaiting administrator approval.'});return;
  }
  const applicantStatusRoute=/^\/auth\/applications\/(\d+)\/status$/.exec(url.pathname);
  if(req.method==='GET'&&applicantStatusRoute){
    const statusToken=req.headers['x-application-status-token'];if(typeof statusToken!=='string'||!/^[A-Za-z0-9_-]{40,60}$/.test(statusToken)){sendJson(res,404,{error:'Application not found.'});return;}
    const row=db.prepare(`SELECT a.id,a.status,a.submitted_at,a.rejection_reason,a.activated_at,u.verification_status AS account_status
      FROM registration_applications a LEFT JOIN users u ON u.id=a.created_user_id WHERE a.id=? AND a.status_token_hash=?`).get(Number(applicantStatusRoute[1]),hashToken(statusToken));
    if(!row){sendJson(res,404,{error:'Application not found.'});return;}
    sendJson(res,200,{applicationId:row.id,status:row.status,submittedAt:row.submitted_at,adminRemarks:row.rejection_reason||'',rejectionReason:row.status==='Rejected'?row.rejection_reason:'',activationRequired:row.status==='Approved'&&row.account_status==='Pending Activation',activatedAt:row.activated_at||null});return;
  }
  const applicantActivationIssueRoute=/^\/auth\/applications\/(\d+)\/activation-token$/.exec(url.pathname);
  if(req.method==='POST'&&applicantActivationIssueRoute){
    const applicationId=Number(applicantActivationIssueRoute[1]),ip=clientIp(req),issueKeys=[throttleKey('activation-ip',ip),throttleKey('activation-app',String(applicationId))];
    if(limited(issueKeys)){sendJson(res,429,{error:'Too many activation requests. Wait before trying again.'});return;}
    const statusToken=req.headers['x-application-status-token'];
    if(typeof statusToken!=='string'||!/^[A-Za-z0-9_-]{40,60}$/.test(statusToken)){sendJson(res,404,{error:'Application not found.'});return;}
    const application=db.prepare(`SELECT a.id,a.status,a.status_token_hash,u.id AS user_id,u.verification_status
      FROM registration_applications a LEFT JOIN users u ON u.id=a.created_user_id WHERE a.id=? AND a.status_token_hash=?`).get(applicationId,hashToken(statusToken));
    if(!application){sendJson(res,404,{error:'Application not found.'});return;}
    if(application.status!=='Approved'||!application.user_id){sendJson(res,409,{error:'Only approved applications can activate a resident account.'});return;}
    if(application.verification_status==='Verified'){sendJson(res,409,{error:'This resident account is already activated.'});return;}
    if(application.verification_status!=='Pending Activation'){sendJson(res,409,{error:'This account is not eligible for activation.'});return;}
    for(const key of issueKeys)incrementThrottle(key,{windowMs:15*60*1000,threshold:5,baseLockMs:15*60*1000});
    const activationToken=randomBytes(32).toString('base64url'),expiresAt=Date.now()+30*60*1000;
    const tokenIssued=withTransaction(()=>{
      const current=db.prepare(`SELECT a.status,u.verification_status FROM registration_applications a JOIN users u ON u.id=a.created_user_id
        WHERE a.id=? AND a.status='Approved' AND a.created_user_id=?`).get(applicationId,application.user_id);
      if(!current||current.verification_status!=='Pending Activation')return false;
      db.prepare('UPDATE users SET activation_token_hash=?,activation_expires_at=? WHERE id=? AND verification_status=\'Pending Activation\'').run(hashToken(activationToken),expiresAt,application.user_id);
      return true;
    });
    if(!tokenIssued){sendJson(res,409,{error:'This account has already been activated.'});return;}
    sendJson(res,201,{activationToken,expiresAt});return;
  }
  const applicantActivateRoute=/^\/auth\/applications\/(\d+)\/activate$/.exec(url.pathname);
  if(req.method==='POST'&&applicantActivateRoute){
    let body;try{body=await readJson(req);}catch{sendJson(res,400,{error:'Invalid activation request.'});return;}
    if(!body||typeof body!=='object'||Array.isArray(body)||typeof body.activationToken!=='string'||!/^[A-Za-z0-9_-]{40,60}$/.test(body.activationToken)||typeof body.password!=='string'||body.password.length<8||body.password.length>256){sendJson(res,400,{error:'Provide a valid activation token and a password with 8 to 256 characters.'});return;}
    const activationHash=hashToken(body.activationToken),id=Number(applicantActivateRoute[1]);
    const candidate=db.prepare(`SELECT u.id,u.email,u.activation_expires_at FROM registration_applications a JOIN users u ON u.id=a.created_user_id
      WHERE a.id=? AND a.status='Approved' AND u.role='resident' AND u.verification_status='Pending Activation' AND u.activation_token_hash=?`).get(id,activationHash);
    if(!candidate){sendJson(res,400,{error:'Activation token is invalid or has already been used.'});return;}
    if(candidate.activation_expires_at<=Date.now()){sendJson(res,410,{error:'Activation token expired. Check your application status and request a new token.'});return;}
    const salt=randomBytes(16),passwordHash=await scryptAsync(body.password,salt,64,{N:16384,r:8,p:1,maxmem:64*1024*1024}),activatedAt=new Date().toISOString();
    const activated=withTransaction(()=>{
      const current=db.prepare(`SELECT u.id,u.email,u.activation_expires_at FROM registration_applications a JOIN users u ON u.id=a.created_user_id
        WHERE a.id=? AND a.status='Approved' AND u.role='resident' AND u.verification_status='Pending Activation' AND u.activation_token_hash=?`).get(id,activationHash);
      if(!current||current.activation_expires_at<=Date.now())return false;
      db.prepare("UPDATE users SET password_salt=?,password_hash=?,verification_status='Verified',activation_token_hash=NULL,activation_expires_at=NULL WHERE id=? AND verification_status='Pending Activation'").run(salt,passwordHash,current.id);
      db.prepare('UPDATE registration_applications SET activated_at=? WHERE id=? AND status=\'Approved\' AND created_user_id=?').run(activatedAt,id,current.id);
      recordActivity({actorId:current.id,entityType:'resident_application',entityId:id,action:'account-activated',title:'Resident account activated',status:'Activated',meta:current.email,occurredAt:activatedAt,details:[{label:'Application ID',value:`EB-${String(id).padStart(6,'0')}`},{label:'Activated at',value:activatedAt}]});
      return true;
    });
    if(!activated){sendJson(res,409,{error:'This activation token expired or was already used.'});return;}
    sendJson(res,200,{activated:true,activatedAt});return;
  }
  if(url.pathname==='/admin/residents'&&req.method==='GET'){
    const session=getSession(req);if(!session||session.role!=='admin'){sendJson(res,403,{error:'Administrator access is required.'});return;}
    const filter=url.searchParams.get('status')||'all',query=(url.searchParams.get('q')||'').trim(),sort=url.searchParams.get('sort')||'submitted_desc';
    const pageText=url.searchParams.get('page')||'1',limitText=url.searchParams.get('limit')||'20';
    if(!['all','pending','reviewed'].includes(filter)){sendJson(res,400,{error:'Status must be pending, reviewed, or all.'});return;}
    if(query.length>100){sendJson(res,400,{error:'Search text must be 100 characters or fewer.'});return;}
    if(!['submitted_desc','submitted_asc','name_asc','name_desc','status'].includes(sort)){sendJson(res,400,{error:'Choose a supported application sort order.'});return;}
    if(!/^\d+$/.test(pageText)||Number(pageText)<1||Number(pageText)>100000||!/^\d+$/.test(limitText)||Number(limitText)<1||Number(limitText)>100){sendJson(res,400,{error:'Page must be positive and page size must be between 1 and 100.'});return;}
    const page=Number(pageText),limit=Number(limitText),clauses=[],params=[];
    if(filter==='pending')clauses.push("status='Pending'");else if(filter==='reviewed')clauses.push("status IN ('Approved','Rejected')");
    if(query){clauses.push("lower(first_name||' '||middle_name||' '||last_name||' '||email||' '||id_number) LIKE ? ESCAPE '\\'");params.push(`%${query.toLocaleLowerCase().replace(/[\\%_]/g,'\\$&')}%`);}
    const where=clauses.length?`WHERE ${clauses.join(' AND ')}`:'';
    const orders={submitted_desc:'submitted_at DESC,id DESC',submitted_asc:'submitted_at ASC,id ASC',name_asc:'lower(last_name),lower(first_name),id',name_desc:'lower(last_name) DESC,lower(first_name) DESC,id DESC',status:"CASE status WHEN 'Pending' THEN 0 WHEN 'Approved' THEN 1 ELSE 2 END,submitted_at DESC,id DESC"};
    const total=db.prepare(`SELECT COUNT(*) AS count FROM registration_applications ${where}`).get(...params).count;
    const rows=db.prepare(`SELECT id,email,first_name,middle_name,last_name,suffix,birthdate,gender,house_number,street,purok,contact_number,id_type,id_number,id_file,residency_file,submitted_at,status,reviewed_by,(SELECT email FROM users WHERE id=reviewed_by) AS reviewer_email,reviewed_at,rejection_reason,activated_at FROM registration_applications ${where} ORDER BY ${orders[sort]} LIMIT ? OFFSET ?`).all(...params,limit,(page-1)*limit);
    const pendingCount=db.prepare("SELECT COUNT(*) AS count FROM registration_applications WHERE status='Pending'").get().count;
    sendJson(res,200,{applications:rows.map(({id_file,residency_file,...application})=>({...application,hasId:Boolean(id_file),hasResidencyProof:Boolean(residency_file),verificationStatus:application.status})),page,pageSize:limit,total,pendingCount,sort,status:filter,query});return;
  }
  const applicationDetailRoute=/^\/admin\/residents\/(\d+)$/.exec(url.pathname);
  if(applicationDetailRoute&&req.method==='GET'){
    const session=getSession(req);if(!session||session.role!=='admin'){sendJson(res,403,{error:'Administrator access is required.'});return;}
    const application=db.prepare('SELECT id,email,first_name,middle_name,last_name,suffix,birthdate,gender,house_number,street,purok,contact_number,id_type,id_number,submitted_at,status,reviewed_by,(SELECT email FROM users WHERE id=reviewed_by) AS reviewer_email,reviewed_at,rejection_reason FROM registration_applications WHERE id=?').get(Number(applicationDetailRoute[1]));
    if(!application){sendJson(res,404,{error:'Application not found.'});return;}
    sendJson(res,200,{application:{...application,verificationStatus:application.status}});return;
  }
  const documentRoute=/^\/admin\/residents\/(\d+)\/(id|residency)$/.exec(url.pathname);
  if(documentRoute&&req.method==='GET'){
    const session=getSession(req);if(!session||session.role!=='admin'){sendJson(res,403,{error:'Administrator access is required.'});return;}
    const column=documentRoute[2]==='id'?'id_file':'residency_file';const row=db.prepare(`SELECT ${column} AS file FROM registration_applications WHERE id=?`).get(Number(documentRoute[1]));
    if(!row?.file){sendJson(res,404,{error:'Document not found.'});return;}const fileBytes=readPrivateUpload(row.file);if(!fileBytes){sendJson(res,404,{error:'Document not found.'});return;}
    const ext=row.file.split('.').pop();res.writeHead(200,{'Content-Type':ext==='jpg'?'image/jpeg':`image/${ext}`,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(fileBytes);return;
  }
  const reviewRoute=/^\/admin\/residents\/(\d+)\/(approve|reject)$/.exec(url.pathname);
  if(reviewRoute&&req.method==='POST'){
    const session=getSession(req);if(!session||session.role!=='admin'){sendJson(res,403,{error:'Administrator access is required.'});return;}
    let body;try{body=await readJson(req);}catch{sendJson(res,400,{error:'Invalid review request.'});return;}
    if(!body||typeof body!=='object'||Array.isArray(body)){sendJson(res,400,{error:'Invalid review request.'});return;}
    const rejecting=reviewRoute[2]==='reject';if(rejecting&&!validText(body.reason,1000)){sendJson(res,400,{error:'Provide a reason for rejection.'});return;}
    const id=Number(reviewRoute[1]),initial=db.prepare('SELECT * FROM registration_applications WHERE id=?').get(Number(reviewRoute[1]));
    if(!initial){sendJson(res,404,{error:'Application not found.'});return;}if(initial.status!=='Pending'){sendJson(res,409,{error:`This application has already been ${initial.status.toLowerCase()}.`});return;}
    const now=new Date().toISOString();let accountSalt=null,accountHash=null;
    if(!rejecting){accountSalt=randomBytes(16);accountHash=await scryptAsync(randomBytes(32).toString('base64url'),accountSalt,64,{N:16384,r:8,p:1,maxmem:64*1024*1024});}
    const result=withTransaction(()=>{
      const application=db.prepare('SELECT * FROM registration_applications WHERE id=?').get(id);if(!application||application.status!=='Pending')return {conflict:true};
      let residentId=null;
      if(rejecting){db.prepare("UPDATE registration_applications SET status='Rejected',reviewed_by=?,reviewed_at=?,rejection_reason=? WHERE id=? AND status='Pending'").run(session.id,now,body.reason.trim(),id);
        if(application.legacy_user_id){db.prepare("UPDATE users SET verification_status='Rejected' WHERE id=?").run(application.legacy_user_id);db.prepare("UPDATE resident_profiles SET verification_status='Rejected',rejection_reason=?,updated_at=? WHERE user_id=?").run(body.reason.trim(),Date.now(),application.legacy_user_id);db.prepare('UPDATE sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL').run(Date.now(),application.legacy_user_id);}
      }else{
        if(application.legacy_user_id){residentId=application.legacy_user_id;db.prepare("UPDATE users SET password_salt=?,password_hash=?,verification_status='Pending Activation',activation_token_hash=NULL,activation_expires_at=NULL WHERE id=? AND role='resident'").run(accountSalt,accountHash,residentId);
          db.prepare(`UPDATE resident_profiles SET first_name=?,middle_name=?,last_name=?,suffix=?,birthdate=?,gender=?,house_number=?,street=?,purok=?,contact_number=?,id_type=?,id_number=?,id_file=?,residency_file=?,verification_status='Verified',rejection_reason='',updated_at=? WHERE user_id=?`).run(application.first_name,application.middle_name,application.last_name,application.suffix,application.birthdate,application.gender,application.house_number,application.street,application.purok,application.contact_number,application.id_type,application.id_number,application.id_file,application.residency_file,Date.now(),residentId);
          db.prepare('UPDATE sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL').run(Date.now(),residentId);
        }else{const user=db.prepare("INSERT INTO users(email,password_salt,password_hash,role,created_at,verification_status) VALUES(?,?,?,'resident',?,'Pending Activation')").run(application.email,accountSalt,accountHash,Date.now());residentId=Number(user.lastInsertRowid);
          db.prepare(`INSERT INTO resident_profiles(user_id,first_name,middle_name,last_name,suffix,birthdate,gender,house_number,street,purok,contact_number,id_type,id_number,id_file,residency_file,verification_status,rejection_reason,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'Verified','',?)`).run(residentId,application.first_name,application.middle_name,application.last_name,application.suffix,application.birthdate,application.gender,application.house_number,application.street,application.purok,application.contact_number,application.id_type,application.id_number,application.id_file,application.residency_file,Date.now());}
        db.prepare("UPDATE registration_applications SET status='Approved',reviewed_by=?,reviewed_at=?,rejection_reason='',created_user_id=? WHERE id=? AND status='Pending'").run(session.id,now,residentId,id);
      }
      const name=[application.first_name,application.middle_name,application.last_name,application.suffix].filter(Boolean).join(' '),status=rejecting?'Rejected':'Approved';
      recordActivity({actorId:session.id,entityType:'resident_application',entityId:id,action:rejecting?'registration-rejected':'registration-approved',title:rejecting?'Resident application rejected':'Resident application approved',status,meta:name,occurredAt:now,details:[{label:'Resident',value:name},{label:'Email',value:application.email},{label:'Gender',value:application.gender},{label:'Address',value:[application.house_number,application.street,application.purok].filter(Boolean).join(', ')},{label:'ID type',value:application.id_type},{label:'Decision',value:status},...(rejecting?[{label:'Reason',value:body.reason.trim()}]:[])]});
      return {conflict:false,residentId};
    });
    if(result.conflict){sendJson(res,409,{error:'This application has already been reviewed.'});return;}
    sendJson(res,200,{status:rejecting?'Rejected':'Approved',reviewedBy:session.id,reviewedAt:now,...(!rejecting?{residentId:result.residentId,passwordResetRequired:true}:{})});return;
  }
  // Registration and resident review routes are implemented above using registration_applications.
  if (req.method === 'GET' && url.pathname === '/auth/session') {
    const session = getSession(req);
    if (!session) {
      sendJson(res, 401, { error: 'Your session has expired. Sign in again.' });
      return;
    }
    if (session.role === 'resident' && session.verificationStatus !== 'Verified') { sendJson(res,403,{error:'Your account is awaiting barangay verification.'}); return; }
    const profile = session.role === 'resident' ? db.prepare('SELECT first_name,middle_name,last_name,suffix,house_number,street,purok,contact_number FROM resident_profiles WHERE user_id=?').get(session.id) : null;
    sendJson(res, 200, { user: { id: session.id, email: session.email, role: session.role, verificationStatus: session.verificationStatus, ...(profile ? { fullName:[profile.first_name,profile.middle_name,profile.last_name,profile.suffix].filter(Boolean).join(' '),contactNumber:profile.contact_number,address:[profile.house_number,profile.street,profile.purok].filter(Boolean).join(', ') } : {}) }, expiresAt: session.expiresAt });
    return;
  }
  if (req.method === 'GET' && url.pathname === '/resident/profile') {
    const session=getSession(req);if(!session||session.role!=='resident'){sendJson(res,403,{error:'A signed-in resident account is required.'});return;}
    const row=db.prepare('SELECT u.email,p.first_name,p.middle_name,p.last_name,p.suffix,p.birthdate,p.gender,p.house_number,p.street,p.purok,p.contact_number FROM users u JOIN resident_profiles p ON p.user_id=u.id WHERE u.id=?').get(session.id);
    if(!row){sendJson(res,404,{error:'Resident profile not found.'});return;}
    const prefs=db.prepare('SELECT announcements_enabled,document_requests_enabled,event_reminders_enabled FROM resident_preferences WHERE user_id=?').get(session.id)||{announcements_enabled:1,document_requests_enabled:1,event_reminders_enabled:0};
    sendJson(res,200,{profile:{firstName:row.first_name,middleName:row.middle_name,lastName:row.last_name,suffix:row.suffix,fullName:[row.first_name,row.middle_name,row.last_name,row.suffix].filter(Boolean).join(' '),email:row.email,birthdate:row.birthdate,gender:row.gender,houseNumber:row.house_number,street:row.street,purok:row.purok,contactNumber:row.contact_number,address:[row.house_number,row.street,row.purok].filter(Boolean).join(', '),preferences:{announcements:Boolean(prefs.announcements_enabled),documentRequests:Boolean(prefs.document_requests_enabled),eventReminders:Boolean(prefs.event_reminders_enabled)}}});return;
  }
  if (req.method === 'PATCH' && url.pathname === '/resident/profile') {
    const session=getSession(req);if(!session||session.role!=='resident'){sendJson(res,403,{error:'A signed-in resident account is required.'});return;}
    let body;try{body=await readJson(req);}catch{sendJson(res,400,{error:'Invalid profile update.'});return;}
    const allowed=['firstName','middleName','lastName','suffix','gender','houseNumber','street','purok','contactNumber','preferences'];
    if(Object.keys(body).some((key)=>!allowed.includes(key))){sendJson(res,403,{error:'Email, birthdate, ID, verification, and account fields cannot be changed here.'});return;}
    const existing=db.prepare('SELECT * FROM resident_profiles WHERE user_id=?').get(session.id);if(!existing){sendJson(res,404,{error:'Resident profile not found.'});return;}
    const next={firstName:body.firstName??existing.first_name,middleName:body.middleName??existing.middle_name,lastName:body.lastName??existing.last_name,suffix:body.suffix??existing.suffix,gender:body.gender??existing.gender,houseNumber:body.houseNumber??existing.house_number,street:body.street??existing.street,purok:body.purok??existing.purok,contactNumber:body.contactNumber??existing.contact_number};
    if(!validText(next.firstName,100)||!validText(next.lastName,100)||!['Male','Female','Prefer not to say'].includes(next.gender)||!validText(next.houseNumber,100)||!validText(next.street,150)||!validText(next.purok,100)||!validPhilippineMobile(next.contactNumber)||typeof next.middleName!=='string'||next.middleName.length>100||typeof next.suffix!=='string'||next.suffix.length>30){sendJson(res,400,{error:'Check the editable profile fields and use a valid Philippine mobile number.'});return;}
    let prefs=null;if(body.preferences!==undefined){const p=body.preferences;if(!p||typeof p!=='object'||Array.isArray(p)||!Object.keys(p).length||Object.keys(p).some((key)=>!['announcements','documentRequests','eventReminders'].includes(key))||Object.values(p).some((value)=>typeof value!=='boolean')){sendJson(res,400,{error:'Provide valid notification preferences.'});return;}const saved=db.prepare('SELECT announcements_enabled,document_requests_enabled,event_reminders_enabled FROM resident_preferences WHERE user_id=?').get(session.id)||{announcements_enabled:1,document_requests_enabled:1,event_reminders_enabled:0};prefs={announcements:p.announcements??Boolean(saved.announcements_enabled),documentRequests:p.documentRequests??Boolean(saved.document_requests_enabled),eventReminders:p.eventReminders??Boolean(saved.event_reminders_enabled)};}
    const update=withTransaction(()=>{db.prepare('UPDATE resident_profiles SET first_name=?,middle_name=?,last_name=?,suffix=?,gender=?,house_number=?,street=?,purok=?,contact_number=?,updated_at=? WHERE user_id=?').run(next.firstName.trim(),next.middleName.trim(),next.lastName.trim(),next.suffix.trim(),next.gender,next.houseNumber.trim(),next.street.trim(),next.purok.trim(),next.contactNumber.trim(),Date.now(),session.id);if(prefs)db.prepare('INSERT INTO resident_preferences (user_id,announcements_enabled,document_requests_enabled,event_reminders_enabled,updated_at) VALUES (?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET announcements_enabled=excluded.announcements_enabled,document_requests_enabled=excluded.document_requests_enabled,event_reminders_enabled=excluded.event_reminders_enabled,updated_at=excluded.updated_at').run(session.id,Number(prefs.announcements),Number(prefs.documentRequests),Number(prefs.eventReminders),new Date().toISOString());});
    sendJson(res,200,{updated:true});return;
  }
  if (req.method === 'POST' && url.pathname === '/auth/forgot-password') {
    const ip = clientIp(req);
    let body;try{body=await readJson(req);}catch{sendJson(res,400,{error:'Invalid recovery request.'});return;}
    const email=typeof body.email==='string'?body.email.trim().toLowerCase():'';const birthdate=typeof body.birthdate==='string'?body.birthdate:'';const idNumber=typeof body.idNumber==='string'?body.idNumber.trim():'';const nextPassword=typeof body.newPassword==='string'?body.newPassword:'';
    if (recoveryLimit(ip, email)) { sendJson(res,429,{error:'Too many identity verification attempts. Try again later.'});return; }
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!validBirthdate(birthdate)||!validText(idNumber,100)||nextPassword.length<8||nextPassword.length>256){sendJson(res,400,{error:'Enter your registered email, a valid non-future birthdate, ID number, and a new password of at least 8 characters.'});return;}
    const user=db.prepare("SELECT u.id,p.birthdate,p.id_number FROM users u JOIN resident_profiles p ON p.user_id=u.id WHERE u.email=? AND u.role='resident' AND u.verification_status='Verified'").get(email);
    if(!user||user.birthdate!==birthdate||user.id_number.toLocaleLowerCase()!==idNumber.toLocaleLowerCase()){recordRecoveryFailure(ip,email);sendJson(res,400,{error:'The identity details did not match this account.'});return;}
    clearRecoveryFailures(ip,email);
    const salt=randomBytes(16);const hash=await scryptAsync(nextPassword,salt,64,{N:16384,r:8,p:1,maxmem:64*1024*1024});withTransaction(()=>{db.prepare('UPDATE users SET password_salt=?,password_hash=? WHERE id=?').run(salt,hash,user.id);db.prepare('UPDATE sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL').run(Date.now(),user.id);});
    sendJson(res,200,{message:'Password updated. Sign in with your new password.'});return;
  }
  if (req.method === 'POST' && url.pathname === '/auth/logout') {
    const session = getSession(req);
    if (session) db.prepare('UPDATE sessions SET revoked_at = ? WHERE token_hash = ?').run(Date.now(), session.tokenHash);
    res.writeHead(204);
    res.end();
    return;
  }
  sendJson(res, 404, { error: 'Not found.' });
}

async function start() {
  migrateAnnouncementCalendarFields();
  migrateLegacyResidentApplications();
  await seedDemoAccounts();
  await ensureProductionAdmin();
  seedPublicEmergencyContacts();
  backfillDashboardActivity();
  const server = createServer((req, res) => {
    handle(req, res).catch((error) => {
      const pathname = new URL(req.url, 'http://localhost').pathname;
      console.error(`[api] ${req.method} ${pathname} failed (${['SQLITE_BUSY','SQLITE_CONSTRAINT','SQLITE_FULL','EACCES','ENOSPC'].includes(error?.code) ? error.code : 'internal'}).`);
      if (pathname === '/document-requests') {
        console.error('[document-request] unhandled server failure', {
          stage:'route-handler',
          errorName:error?.name || null,
          errorCode:error?.code || null,
          errorMessage:error?.message || 'unknown server error',
        });
      }
      if (!res.headersSent) sendJson(res, 500, { error: endpointErrorMessage(pathname) });
      else res.destroy();
    });
  });
  server.listen(PORT, process.env.HOST || '0.0.0.0', () => {
    console.log(`e-Barangay auth API listening on port ${PORT} (build ${API_BUILD})`);
    if (DEMO_ACCOUNTS_ENABLED) console.log('Development demo accounts are enabled.');
  });
  let shuttingDown = false;
  const shutdown = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    server.close((error) => {
      try { db.close(); } catch {}
      try { dbInstanceLock.exec('ROLLBACK'); } catch {}
      try { dbInstanceLock.close(); } catch {}
      if (error) {
        console.error('Backend shutdown did not complete cleanly.');
        process.exitCode = 1;
      }
    });
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

start().catch((error) => {
  console.error(IS_PRODUCTION ? 'Unable to initialize production API storage or configuration.' : `Unable to initialize auth database (${error?.code || 'configuration'}).`);
  process.exitCode = 1;
});