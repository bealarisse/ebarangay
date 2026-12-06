# e-Barangay System Technical Documentation

**Repository reviewed:** `C:\Users\Bea\e-barangay`  
**Review date:** 2026-12-06  
**Scope:** Description of the existing implementation. This file does not change application source, database data, or behavior.

> This document describes the code currently in the repository. It is not a claim that every deployment is configured identically. The service reads its database, storage, host, and port settings from environment variables; deployment settings should be checked on the target environment.

## 1. Executive summary

e-Barangay is a mobile-first Expo application for residents and Barangay administrators. The JavaScript/React Native client contains the screens and navigation, while `src/services/authApi.js` connects them to a custom Node.js HTTP API in `backend/server.cjs`. The server uses SQLite for relational application data and a private filesystem directory for uploaded files and generated receipts.

The main workflows are resident registration and verification, incident reporting, document requests, payment review and receipts, digital document release, announcements, community events, emergency contacts, and local event reminders. Admin and Resident access is role-checked on the backend. Resident-owned records and downloadable files are scoped to the authenticated resident.

### Concise presentation reviewer

- **Client:** Expo SDK 58, React Native 0.88, React 19; custom screen switching in `App.js` (not Expo Router).
- **API:** Node.js 24 CommonJS HTTP server, with explicit route matching and validation; no Express framework.
- **Persistence:** SQLite tables with foreign keys, transactions, indexes, and startup migrations.
- **Files:** private server storage with random storage names; database rows retain original names and MIME types.
- **Access:** bearer sessions, hashed session tokens, role checks, resident ownership checks, and application verification gates.
- **Notifications:** request notifications are persisted in SQLite; event reminders are scheduled locally on the device with Expo Notifications. No remote push or email delivery is configured by the reviewed implementation.
- **Important architecture point:** announcements and community events are stored separately. Published announcements marked for the calendar are merged into calendar API responses; the server does not create a second event row for each announcement.

## 2. Technology stack

| Area | Implementation observed |
|---|---|
| Mobile application | Expo SDK `~58.1.1`, React `19.3.0`, React Native `0.88.1` |
| Web support | React DOM `19.3.0`, React Native Web `^0.21.4` |
| App entry | `index.js` registers `App.js` with Expo's root registration helper |
| Navigation | Custom screen/state navigation in `App.js`; the repository has no `src/app` Expo Router route tree |
| Frontend language | JavaScript and JSX |
| Backend runtime | Node.js 24 or newer, CommonJS, built-in `node:http` server |
| Backend database | Built-in `node:sqlite` `DatabaseSync`; SQLite foreign keys enabled |
| File storage | Private local filesystem directory, configured independently of public static assets |
| Client API | `src/services/authApi.js`; JSON, multipart uploads, and authenticated binary downloads |
| Device storage and viewers | Expo document picker, file system, image picker, print, sharing, and native file preview capabilities are declared in `package.json` |
| Local notifications | `expo-notifications`; event reminders are scheduled on each device |
| Configuration | `app.json`, `app.config.js`, environment variables; Android application ID `com.bealarisse.ebarangay` |

Versions above reflect the repository manifest and installed package state observed during this review. Caret/tilde manifest ranges allow compatible patch updates.

## 3. Architecture

```mermaid
flowchart LR
  subgraph Client[Expo client]
    App[App.js: auth, screen selection, refresh]
    Screens[Resident and Admin screens]
    API[src/services/authApi.js]
    Reminders[src/services/eventReminders.js]
    OS[Device filesystem, document viewer, local notifications]
    App --> Screens
    Screens --> API
    Screens --> Reminders
    Reminders --> OS
    API --> OS
  end
  API -->|HTTP / JSON / multipart / binary| Server[backend/server.cjs: Node HTTP API]
  Server --> Auth[Session, role, ownership checks]
  Server --> Validate[Input and file validation]
  Auth --> DB[(SQLite database)]
  Validate --> DB
  Validate --> Files[(Private file storage)]
  Server --> Files
```

### Main source areas

| Path | Responsibility |
|---|---|
| `App.js` | App-level authentication/session state, screen selection, data refresh/polling, and notification coordination |
| `src/screens/` | Resident and Admin workflows, forms, detail views, and interaction state |
| `src/services/authApi.js` | API URL selection, bearer-token request helpers, multipart upload handling, binary retrieval and device file handling |
| `src/services/eventReminders.js` | Permission/channel setup and local scheduled reminders for community events |
| `src/utils/` | Validation, status mapping, and document preview helpers |
| `backend/server.cjs` | HTTP routes, authorization, validation, SQL access, private file operations, receipt generation |
| `backend/README.md` and `backend/DEPLOYMENT.md` | Local startup and production deployment guidance |
| `scripts/start-dev.mjs` | Development startup orchestration for API and Metro |

### API base URL

The client supports `EXPO_PUBLIC_AUTH_API_URL` as an explicit base URL. Otherwise, it constructs a local URL using `EXPO_PUBLIC_AUTH_API_PORT` (default `3000`) and platform-specific host defaults: Android emulator uses `10.0.2.2`, while iOS and web use localhost. This is development behavior; production clients should use the deployed HTTPS URL.

## 4. Authentication, authorization, and request conventions

### Authentication lifecycle

1. `POST /auth/login` checks credentials, account activation/verification state, and rate limits.
2. Passwords are derived/checked with Node's `scrypt` (N=16384, r=8, p=1; 64-byte key), and comparisons use `timingSafeEqual`.
3. Successful login issues a random 32-byte URL-safe bearer token. The server stores its SHA-256 hash in `sessions`, not the raw token.
4. The client passes the token in `Authorization: Bearer ...`. Session lifetime is 12 hours; logout revokes it.
5. Backend routes explicitly require `admin` or `resident` roles. Resident document and incident endpoints also constrain SQL reads to the session user's ownership.
6. Resident registration and approval/activation are separate from normal sign-in. An approved resident uses a short-lived, one-time activation token to set a password.

The current app keeps its signed-in token in app memory. The reviewed app persists selected preferences/event cache data, not a reusable raw bearer session token.

### Request and response conventions

- Most API operations use JSON. File uploads use multipart form data or JSON data URIs as appropriate to the existing client path.
- File downloads return bytes with `Content-Type`, `Content-Disposition`, `Cache-Control: no-store`, and `X-Content-Type-Options: nosniff` where implemented.
- `authApi.js` parses ordinary successful JSON responses and maps server error JSON to JavaScript errors. Binary helper functions check status, MIME type, filename headers, and file validity before handing data to a viewer/download flow.
- Error responses generally use `{ "error": "..." }`; validation and conflict failures use suitable 4xx statuses. Exact status and message depend on each route's guard.
- `OPTIONS` is supported for CORS preflight. The server exposes `GET /health` for health checks.

## 5. Database design

The server creates/migrates its schema at startup, enables SQLite foreign keys, uses WAL, `synchronous=FULL`, a 5-second busy timeout, and transaction helpers using `BEGIN IMMEDIATE`. The normal DB path is `backend/data/auth.sqlite`, overrideable with `AUTH_DB_PATH`. A companion lock prevents multiple server instances from opening the same database concurrently.

### Tables and important columns

| Table | Purpose and principal columns/relationships |
|---|---|
| `users` | Account identity and authentication: email (case-insensitive unique), salt/password hash, role (`resident`/`admin`), verification state, activation-token hash/expiry, creation time. |
| `sessions` | Hashed token primary key, user FK, expiry, revocation time; cascades on user deletion. |
| `resident_profiles` | One profile per user; demographic/contact/address fields, ID metadata, private ID/residency file references, verification status/reason. |
| `resident_preferences` | One row per user for announcement, document-request, and event-reminder preferences. |
| `registration_applications` | Applicant details and private ID/residency file refs; Pending/Approved/Rejected state, reviewer, activation lifecycle, hashed application-status capability token, links to any created/legacy user. |
| `incident_reports` | Resident-owned incident details/status/admin notes and optional private attachment reference/name. |
| `document_requests` | Resident-owned request with identity/address snapshot, document, purpose, fee components, digital-copy choice, request/status/processing states, digital file reference/name/MIME/upload/release timestamps. |
| `document_request_status_history` | Request FK, status/reason, changing user FK, timestamp; preserves state changes. |
| `document_request_notifications` | Role and optional recipient user, request FK, event key, created/seen timestamps; unique event indexes prevent repeated notification rows. |
| `document_types` | Available document catalog names and active state. |
| `document_requirements` | Requirement rows FK to a document type, instructions, required flag, allowed formats (JSON text), size limit, order, active state. |
| `document_request_attachments` | Request and requirement FKs, private stored filename, original filename, MIME, byte size, timestamp, plus requirement snapshots at submission. |
| `document_request_payments` | Request/resident FKs, method/reference, proof private file reference and metadata, amount, verification state/reason, reviewer and dates, receipt number/PDF metadata. |
| `payment_receipts` | One receipt per request for cash confirmation path; request/resident FKs, receipt number, resident/document snapshots, amount and fee components, paid/issued info, method/status, confirming admin. |
| `document_payment_methods` | Method enablement and update metadata. |
| `document_payment_method_details` | GCash/Maya account and instruction details/QR data; updater metadata. |
| `announcements` | Announcement content, category, display date, image URI, emergency flag, Draft/Published/Archived status, creator/timestamps; calendar inclusion and event detail fields are stored on the announcement record. |
| `community_events` | Independently authored calendar events: title/description/category, date/time/timezone/location, reminders/schedules, Active/Archived/Cancelled state, cancellation and creator/timestamps. |
| `emergency_contacts` | Contact category/name/phone/address/hours, active/verified state, source/source URL, creator/verifier, timestamps. |
| `admin_activity` | Admin/user actor FK, entity type/id, action/title/status, metadata/details JSON and occurrence time. |
| `auth_rate_limits` | Hashed rate-limit key, failures/window and blocked time. |
| `schema_migrations` | Migration name and applied timestamp. |

### Entity relationship diagram

```mermaid
erDiagram
  USERS ||--o{ SESSIONS : has
  USERS ||--|| RESIDENT_PROFILES : owns
  USERS ||--o| RESIDENT_PREFERENCES : configures
  USERS ||--o{ DOCUMENT_REQUESTS : submits
  USERS ||--o{ INCIDENT_REPORTS : reports
  USERS ||--o{ REGISTRATION_APPLICATIONS : may_create
  USERS ||--o{ ADMIN_ACTIVITY : performs
  USERS ||--o{ DOCUMENT_REQUEST_PAYMENTS : submits
  USERS ||--o{ DOCUMENT_REQUEST_STATUS_HISTORY : changes
  DOCUMENT_REQUESTS ||--o{ DOCUMENT_REQUEST_STATUS_HISTORY : tracks
  DOCUMENT_REQUESTS ||--o{ DOCUMENT_REQUEST_ATTACHMENTS : includes
  DOCUMENT_REQUESTS ||--o{ DOCUMENT_REQUEST_NOTIFICATIONS : notifies
  DOCUMENT_REQUESTS ||--o{ DOCUMENT_REQUEST_PAYMENTS : paid_by
  DOCUMENT_REQUESTS ||--o| PAYMENT_RECEIPTS : has_receipt
  DOCUMENT_TYPES ||--o{ DOCUMENT_REQUIREMENTS : defines
  DOCUMENT_REQUIREMENTS ||--o{ DOCUMENT_REQUEST_ATTACHMENTS : requested_as
```

The diagram omits some nullable reviewer/creator foreign keys and tables with no direct relational FK (such as payment method details and rate limits) for readability. Digital-copy storage is represented directly by columns on `document_requests`; the uploaded bytes reside in the private file store rather than a separate digital-document table.

### Database and files

The private file directory defaults to a `private-ids` directory adjacent to the database and can be overridden with `AUTH_UPLOAD_DIR`. The DB stores opaque/random private filenames and the associated original name/MIME/size metadata. Reads resolve and validate paths within the configured private directory; files are not intentionally exposed as static public assets. The server's deployment guidance requires durable private storage and HTTPS in production.

## 6. API endpoint inventory

All routes below are implemented by `backend/server.cjs`. “Client wrapper” identifies the matching helper in `src/services/authApi.js`; screen callers are in `src/screens/` or `App.js`. IDs in paths are numeric unless explicitly described as application IDs. Most success bodies are JSON unless marked **binary**. Query filters are abbreviated where they are optional.

### Health, announcements, and events

| Method and route | Access | Request → success response | Client wrapper / caller |
|---|---|---|---|
| `OPTIONS *` | CORS preflight | No body → 204 | Platform/network preflight |
| `GET /health` | Public | None → health/build status JSON | Dev/deployment health check |
| `GET /announcements` | Public | None → `{announcements:[...]}` (published records) | `listAnnouncements`; Resident announcements |
| `GET /admin/announcements` | Admin | None → `{announcements:[...]}` | `listAdminAnnouncements`; Admin announcements |
| `POST /admin/announcements` | Admin | Announcement content and optional calendar fields → `{announcement}` | `createAdminAnnouncement` |
| `PATCH /admin/announcements/:id` | Admin | Announcement fields → `{announcement}` | `updateAdminAnnouncement` |
| `POST /admin/announcements/:id/status` | Admin | `{status}` → `{announcement}` | `setAdminAnnouncementStatus` |
| `DELETE /admin/announcements/:id` | Admin | None → deletion result | `deleteAdminAnnouncement` |
| `GET /events` | Public/resident use | None → `{events:[...]}`; active community events plus eligible published calendar announcements | `listCommunityEvents`; Resident calendar |
| `GET /admin/events` | Admin | None → `{events:[...]}`; community events in all management states plus eligible published calendar announcements | `listAdminCommunityEvents`; Admin calendar |
| `POST /admin/events` | Admin | Event details/reminders → `{event}` | `createAdminCommunityEvent` |
| `PATCH /admin/events/:id` | Admin | Event changes → `{event}` | `updateAdminCommunityEvent` |
| `DELETE /admin/events/:id` | Admin | None → deletion result | `deleteAdminCommunityEvent` |

Calendar announcements remain announcement rows. The event query maps them into calendar-shaped results (including a namespaced ID) and combines them with `community_events`; there is no second announcement event insert. Residents only receive active community events and published announcement calendar items. Admin receives management states for community-event rows; announcement lifecycle remains managed through announcement routes.

### Dashboard, activity, payment configuration, and document catalog

| Method and route | Access | Request → success response | Client wrapper / caller |
|---|---|---|---|
| `GET /admin/dashboard/summary` | Admin | None → aggregate counts/status summary | `getAdminDashboardSummary`; Admin dashboard |
| `GET /admin/activity` | Admin | Optional `limit` → `{activities:[...]}` | `listAdminActivity` |
| `GET /admin/activity/:id` | Admin | None → activity detail | `getAdminActivity` |
| `GET /document-payment-methods` | Authenticated user | None → enabled payment method/config list | `getDocumentPaymentMethods`; resident payment and Admin configuration |
| `PATCH /admin/document-payment-methods` | Admin | `{methods:[...]}` → updated configuration | `updateAdminDocumentPaymentMethods` |
| `GET /document-catalog` | Authenticated resident | None → document types/requirements | `getDocumentCatalog`; request form |
| `GET /admin/document-requirements` | Admin | None → requirement configuration | Backend route exists; no `authApi.js` wrapper was found in the reviewed client |
| `POST /admin/document-requirements` | Admin | Requirement definition → created requirement | Backend route exists; no `authApi.js` wrapper was found in the reviewed client |
| `PATCH /admin/document-requirements/:id` | Admin | Requirement changes → updated requirement | Backend route exists; no `authApi.js` wrapper was found in the reviewed client |

### Document request, payment, file, and receipt routes

| Method and route | Access | Request → success response | Client wrapper / caller |
|---|---|---|---|
| `POST /document-requests` | Verified resident | Request details and optional multipart attachments → 201 `{id,reference,status,requested,fee,physicalFee,digitalCopy,digitalFee}` | `submitDocumentRequest`; Resident request form |
| `GET /document-requests` | Resident, own records only | None → `{requests:[...]}` with history, attachment metadata and payment/receipt status | `listDocumentRequests`; Resident tracking |
| `GET /admin/document-requests` | Admin | None → `{requests:[...]}` | `listAdminDocumentRequests`; Admin requests |
| `POST /document-requests/:id/payments` | Resident, request owner | Payment method/reference and proof (cash has no proof; others one image) → 201 `{payment}` | `submitDocumentPayment` |
| `POST /admin/document-requests/:id/payments/:paymentId/review` | Admin | `{status:'Verified'|'Rejected',reason?}` → `{payment}` | `reviewDocumentPayment` |
| `GET /admin/document-requests/:id/payments/:paymentId/proof` | Admin | None → **binary** payment proof with original filename/MIME headers | `getAdminDocumentPaymentProof` |
| `GET /document-requests/:id/attachments/:attachmentId` | Resident, request owner | None → **binary** request attachment | Backend route exists; no matching Resident `authApi.js` wrapper was found in the reviewed client |
| `GET /admin/document-requests/:id/attachments/:attachmentId` | Admin | None → **binary** request attachment | `getAdminDocumentRequestAttachment` |
| `POST /admin/document-requests/:id/status` | Admin | `{status,reason?}` → updated request/status result | `updateAdminDocumentRequestStatus` |
| `POST /admin/document-requests/:id/processing` | Admin | Processing/release state → updated request; release validation checks payment and digital file rules | `updateAdminDocumentProcessingStatus` |
| `POST /admin/document-requests/:id/confirm-cash-payment` | Admin | Confirmation body → verified cash payment/receipt state | `confirmDocumentCashPayment` |
| `GET /document-requests/:id/receipt` | Resident, request owner | None → `{receipt:{...}}` metadata | `getDocumentRequestReceipt` |
| `GET /admin/document-requests/:id/receipt` | Admin | None → `{receipt:{...}}` metadata | `getDocumentRequestReceipt` |
| `GET /document-requests/:id/receipt.pdf` | Resident, request owner | None → **binary PDF** official receipt | `downloadDocumentRequestReceipt` |
| `GET /admin/document-requests/:id/receipt.pdf` | Admin | None → **binary PDF** official receipt | `downloadDocumentRequestReceipt` |
| `POST /admin/document-requests/:id/digital-copy` | Admin | `{name,data}` with data URI → stored-file metadata including request-specific reference/name/MIME/upload time/status | `uploadDigitalDocument` |
| `DELETE /admin/document-requests/:id/digital-copy` | Admin | None → removal result | `deleteAdminDigitalDocument` |
| `GET /document-requests/:id/digital-copy` | Resident, owner + released/paid/available checks | None → **binary** released digital file | `downloadDigitalDocument(token,id,false)` |
| `GET /admin/document-requests/:id/digital-copy` | Admin | None → **binary** request digital file | Backend route exists for admin access; `getAdminDigitalCopy` wrapper uses the download route below |
| `GET /admin/document-requests/:id/digital-copy/download` | Admin | None → **binary** request digital file | `downloadDigitalDocument(token,id,true)` / `getAdminDigitalCopy` |

Document request creation uses server-side profile information for the resident identity snapshot, derives the charge from server configuration, validates active requirements and file content, writes files to private storage, and uses a transaction for the related request/history/notification/attachment rows. Payment verification issues a receipt number and stores receipt PDF metadata; generated receipt content is based on the request and verified payment record. This inventory does not imply that every method is available in every client screen.

### Incident reporting

| Method and route | Access | Request → success response | Client wrapper / caller |
|---|---|---|---|
| `POST /incidents` | Verified resident | Incident fields and optional validated attachment → created report | `submitIncidentReport`; Resident incident report |
| `GET /incidents` | Resident, own records | None → resident report list | `listResidentIncidentReports` |
| `GET /admin/incidents` | Admin | None → report queue | `listIncidentReports`; Admin incidents |
| `PATCH /admin/incidents/:id` | Admin | Allowed status/admin-note changes → updated report | `updateAdminIncidentReport` |
| `GET /incidents/:id/attachment` | Resident, owner | None → **binary** attachment | `getIncidentAttachment(token,id,false)` |
| `GET /admin/incidents/:id/attachment` | Admin | None → **binary** attachment | `getIncidentAttachment(token,id,true)` |

### Emergency contacts

| Method and route | Access | Request → success response | Client wrapper / caller |
|---|---|---|---|
| `GET /emergency-contacts` | Public | None → active and verified contacts | `listEmergencyContacts`; Resident contacts |
| `GET /admin/emergency-contacts` | Admin | None → management list including unverified/inactive records | `listAdminEmergencyContacts` |
| `POST /admin/emergency-contacts` | Admin | Contact/source details → created unverified contact | `createAdminEmergencyContact` |
| `PATCH /admin/emergency-contacts/:id` | Admin | Contact changes → updated contact (verification may reset on relevant edits) | `updateAdminEmergencyContact` |
| `POST /admin/emergency-contacts/:id/verify` | Admin | Empty JSON body → verified contact | `verifyAdminEmergencyContact` |

### Authentication, registration, resident profile, and resident administration

| Method and route | Access | Request → success response | Client wrapper / caller |
|---|---|---|---|
| `POST /auth/login` | Public, rate-limited | `{email,password}` → session/user summary and bearer token | `signIn` |
| `POST /auth/register` | Public | Applicant details plus ID/residency image data → pending application and status capability | `registerResident` |
| `GET /auth/applications/:id/status` | Application status token | None → application status and activation state | `getRegistrationApplicationStatus` |
| `POST /auth/applications/:id/activation-token` | Application status token | Empty JSON → short-lived activation token when eligible | `issueResidentActivationToken` |
| `POST /auth/applications/:id/activate` | One-time activation token | `{activationToken,password}` → activated account result | `activateResidentAccount` |
| `GET /admin/residents` | Admin | Search/filter/sort/page query → applications/resident list and counts | `listResidentApplications` |
| `GET /admin/residents/:id` | Admin | None → application/resident detail | `getResidentApplication` |
| `GET /admin/residents/:id/id` | Admin | None → **binary** private ID image | `getResidentDocument(token,id,'id')` |
| `GET /admin/residents/:id/residency` | Admin | None → **binary** residency evidence | `getResidentDocument(token,id,'residency')` |
| `POST /admin/residents/:id/approve` | Admin | Empty/review body → approved/activation result | `reviewResidentApplication(token,id,'approve')` |
| `POST /admin/residents/:id/reject` | Admin | `{reason}` → rejected application | `reviewResidentApplication(token,id,'reject',reason)` |
| `GET /auth/session` | Bearer session | None → current session/user summary | `App.js` session verification |
| `GET /resident/profile` | Resident | None → profile/preferences | `getResidentProfile` |
| `PATCH /resident/profile` | Resident | Allowed profile/preference fields → updated profile | `updateResidentProfile` |
| `POST /auth/forgot-password` | Public | Recovery fields → non-enumerating recovery response | `recoverPassword` |
| `POST /auth/logout` | Bearer session | Empty JSON → revocation result | `signOut` |

### Request wrapper details

`authApi.js` has helpers for the endpoint groups above. The backend-only document-requirement mutation routes are the exception identified in the table: a matching frontend service wrapper was not found in the source scan. Binary services return a cached/staged device file or bytes with the response's filename and MIME metadata, depending on platform and flow; Android Downloads uses the system folder picker where the helper is used.

## 7. Core workflows

### 7.1 Registration and account activation

1. Resident submits profile details and ID/residency images to `POST /auth/register`.
2. The server caps the JSON and combined image size, validates image type/signature, and writes private files under opaque names.
3. A `registration_applications` row starts Pending. This is not yet a usable resident account.
4. Admin reviews the application and its protected files. Approval creates/links the resident account and marks the application approved; rejection records a reason.
5. The applicant checks status with its capability token, requests an activation token, and sets a password. Activation token is short-lived and one-time.

### 7.2 Resident document request

1. Resident fetches `/document-catalog`, selects a document and provides purpose/required attachments.
2. Client submits JSON or multipart form data to `POST /document-requests`.
3. Server verifies an authenticated, verified resident; confirms the request matches the server-side profile; validates the chosen type, active requirements, file formats/signatures and limits; calculates fees server-side.
4. Server stores any attachment bytes privately and inserts request, status-history, notification, and attachment records in a transaction.
5. Resident reads only their own request rows through `GET /document-requests`; Admin uses `/admin/document-requests`.

### 7.3 Payment and receipt

1. Payment submission is allowed for an approved request before processing begins. The server validates enabled payment method and amount/state.
2. Cash Payment does not accept a proof or reference; other configured methods require a reference and one valid JPG/PNG proof image (5 MB limit).
3. Payment is inserted as Pending Verification, with an admin notification.
4. Admin retrieves proof through the authenticated proof endpoint and verifies or rejects it. Verification is restricted to eligible request/payment states.
5. Verification generates a request-associated receipt number and private PDF. Receipt metadata is returned through `/receipt`; PDF bytes are served by `/receipt.pdf`. The cash confirmation route also persists its cash receipt record.

### 7.4 Digital copy upload, release, and resident retrieval

1. Admin uploads a digital copy to `POST /admin/document-requests/:id/digital-copy`; UI picker currently accepts PDF/JPG/JPEG/PNG. Server validation recognizes PDF, JPEG, PNG, and WebP signatures, applies a size limit, and stores bytes privately.
2. The `document_requests` row retains the private file reference, original filename, MIME type, and upload time. Replacement updates the request's file association and removes the superseded stored file after successful persistence; removal clears the association.
3. Admin preview retrieves the file through an authenticated request-specific endpoint. Release is a processing-state transition and is subject to request/payment and actual-file validation when a digital copy was requested.
4. Resident request listing computes digital availability from the requested digital-copy flag, file reference/file validity, and Released processing state; Released status alone is not sufficient.
5. Resident downloads from `/document-requests/:id/digital-copy`, which checks session role, ownership, payment/release eligibility, and actual file presence before streaming bytes. The client validates MIME/content and follows the Android Downloads folder-picker, verification, and native-viewer flow.

### 7.5 Announcements and community calendar

Announcements are persisted in `announcements`; separately-created events are stored in `community_events`. An announcement is included in calendar results when it is Published, has its calendar visibility flag enabled, and contains valid event date/time/location/category values. `/events` combines active community events with qualifying published announcements for resident use. `/admin/events` combines management-state community events with qualifying announcement-derived events. This read-time mapping prevents duplicate calendar records and ties announcement status to announcement management.

### 7.6 Incident reports

Resident reports are stored with the authenticated resident ID and validated fields. Optional files are private, signature/type checked image uploads. Residents can list their reports and retrieve their own attachment; Admin can list/update reports and retrieve report attachments. Admin changes are recorded in the activity log where the route records an action.

### 7.7 Notifications and reminders

- Document-request notifications are database rows keyed by role/user/request/event. The app polls notification counts; Admin can list and mark its notifications read. Resident request refresh marks the resident's request notifications read.
- Expo Notifications are used for **local event reminders**. `eventReminders.js` requests notification permission, configures an Android channel, schedules future eligible event reminders, and cancels/reschedules as event data/preferences change.
- The reviewed implementation does not configure server push delivery, SMS, or email. Emergency contacts are directory data, not notification recipients.

## 8. Validation, privacy, and operational security

### Input and file validation

- Server validation is authoritative; client-side validation is for usability and does not replace route checks.
- Request attachments use requirement-specific allowed MIME types and byte limits, plus aggregate limits. Digital copy and receipt endpoints validate stored-file presence before sending bytes.
- Payment proof is a single JPEG/PNG image, no larger than 5 MB, with signature checks.
- Incident and registration image uploads are size-limited and checked against recognized file signatures.
- Private storage names are generated separately from user-provided original filenames. Download headers sanitize filename characters and prevent MIME sniffing.
- Request, payment, workflow status, and resident ownership are validated before mutation or file access.

### Authorization matrix (high-level)

| Resource/action | Resident | Admin | Public |
|---|---|---|---|
| Published announcements, active/eligible community events, verified emergency contacts | Read | Read plus management endpoints | Read |
| Own document requests, payments, attachments, receipts, released digital copy | Yes, ownership and state constrained | Admin management/access endpoints | No |
| Other resident's request files | No | Yes through explicit Admin routes | No |
| Own incident reports | Yes | Queue, update, attachment access | No |
| Registration status/activation | Capability-token gated | Admin review endpoints | Submission/status token issuance only |
| Admin dashboard/activity/configuration | No | Yes | No |

### Deployment notes from the repository

- Production guidance requires Node 24, HTTPS behind a correctly configured reverse proxy, exact allowed HTTPS origins, trusted proxy configuration, persistent protected database and upload paths, and private/durable storage flags.
- Bootstrap administrator secrets are environment-supplied and must not be committed or included in operational logs/documentation.
- SQLite is configured for a single server process per DB through its lock file. The DB and private files need backups and durable mounted storage in deployment.
- The API default bind host is `0.0.0.0`; default port is `3000`. Production values must be selected explicitly for the environment.
- Demo accounts/data are seeded only in non-production mode; credentials are intentionally omitted here.

## 9. Example API exchanges

Examples are schematic and omit credentials and personal data. Exact fields depend on the selected document and current catalog.

### Create a request

```http
POST /document-requests
Authorization: Bearer <session-token>
Content-Type: application/json

{
  "document": "Solicitation",
  "purpose": "Sample purpose",
  "digitalCopy": true,
  "attachments": []
}
```

Typical success response:

```json
{
  "id": 123,
  "reference": "DR-2026-000123",
  "status": "Pending",
  "requested": "<ISO timestamp>",
  "fee": "<server-calculated amount>",
  "physicalFee": 0,
  "digitalCopy": true,
  "digitalFee": 0
}
```

The server derives identity and fee details from trusted profile/configuration data. The example amounts are placeholders and are not actual pricing.

### Upload and retrieve a digital copy

```http
POST /admin/document-requests/123/digital-copy
Authorization: Bearer <admin-session-token>
Content-Type: application/json

{
  "name": "sample.pdf",
  "data": "data:application/pdf;base64,<file-bytes>"
}
```

Successful upload returns a JSON result containing the actual stored request association and file metadata (digital delivery status, upload time, original filename, MIME type, and storage reference). Admin and eligible request owner retrieval use authenticated request-ID-specific routes and return bytes, with the filename and MIME in response headers. No private filesystem path should be exposed to clients.

## 10. Limits and implementation observations

- The Node server is a custom explicit router, not a framework-driven controller stack; each route contains its own checks and response construction.
- Some APIs return aggregate/mapped models instead of raw table rows. Field names on the wire are camelCase even where SQLite columns use snake_case.
- Document requirements mutation routes exist on the backend but the source scan did not find corresponding `authApi.js` wrappers; verify whether another client, branch, or future work uses them before assuming they are reachable from this app UI.
- The server route `/admin/document-requests/:id/digital-copy` is both the upload/delete resource path by method and has a GET read path; the frontend's `getAdminDigitalCopy` helper uses the separate `/download` path. The Admin download route is the explicit path to use from that helper.
- Resident visibility is filtered on the backend as well as conditionally rendered by the client. This is important for private files; frontend visibility is not an authorization boundary.
- No application tests were run as part of this documentation-only task. This document was derived by reading source/configuration and is not a deployment audit or live API verification.

## 11. Reviewer Q&A for a project panel

1. **What is e-Barangay?** A mobile-first app for resident services and Barangay administration, with a React Native client and a Node/SQLite API.
2. **What problem does the system address?** It brings common community workflows—requests, announcements, incident reporting, contacts, and event information—into one authenticated application.
3. **What technologies are used?** Expo SDK 58, React Native 0.88, React 19, Node.js 24, and SQLite.
4. **How is the application organized?** Screens render user workflows, `authApi.js` centralizes HTTP operations, and `server.cjs` owns validation, permissions, SQL, and file access.
5. **Does it use Expo Router?** No. The reviewed repository uses `App.js` state/screen navigation and has no `src/app` route tree.
6. **How does a user sign in?** The API verifies a salted scrypt password hash and issues a random bearer token; only its hash is stored in the sessions table.
7. **How long does a login session last?** The server session expiry is 12 hours, and logout revokes it.
8. **How are Admin and Resident permissions kept separate?** Routes check the session role. Resident record/file endpoints also require the record to belong to the signed-in resident.
9. **How does resident registration work?** The applicant submits an application and identity evidence; Admin reviews it; an approved applicant activates the account with a short-lived token.
10. **Where are application records stored?** Structured fields are in SQLite and uploaded evidence is in private server storage, with only its protected reference and metadata in the database.
11. **How are document requests processed?** Server validates the resident, selected document and requirements, calculates the fee, stores attachments, and records request history/notifications transactionally.
12. **Why calculate document fees on the server?** To prevent a client from changing prices or request totals and to keep the authoritative calculation in one place.
13. **How does payment proof work?** Residents submit supported method information and, for non-cash payment, one validated JPG/PNG proof; Admin reviews it before verification.
14. **How is an official receipt created?** On verified payment, the backend assigns a unique receipt number and generates/stores a private PDF associated with that request/payment.
15. **How are digital copies protected?** File bytes are stored outside public static paths under private generated names and served only through authenticated endpoints with role, ownership, payment, and release checks.
16. **When can a Resident access a digital copy?** When the request has an actual valid stored file, is eligible/paid, belongs to the Resident, and has reached Released state.
17. **What happens if an Admin releases a request without a file?** A released status alone does not make the file available; validation and resident visibility check actual file association/presence.
18. **How does an announcement enter the calendar?** A Published announcement with calendar visibility and valid event fields is mapped into the event response; it is not copied into the community-events table.
19. **How does the app avoid duplicate announcement events?** The API merges/mapping occurs when it reads event data; it does not create a second persisted event row for the announcement.
20. **What is the difference between announcements and events?** Announcements are content records with lifecycle and optional calendar fields; community events are separate event records with their own reminder and calendar status fields.
21. **How do event reminders reach residents?** The client schedules local OS notifications for eligible future events. The reviewed implementation does not use remote push delivery.
22. **Does the app send email or SMS notifications?** No server-side email or SMS delivery was found in the reviewed implementation; in-app request notifications are stored in SQLite, while event reminders are local.
23. **How does the backend handle uploaded files?** It validates allowed types/content/size, writes bytes into a private directory, and stores original filename/MIME/reference metadata in SQLite.
24. **How are database writes kept consistent?** Related mutations use transactions; SQLite foreign keys, WAL, full synchronous mode, and a busy timeout are enabled.
25. **Can multiple API server instances share this SQLite database?** The implementation locks a database to one server process. A deployment must respect that constraint or adopt a different database architecture.
26. **How does Android reach a development API running on the host?** The default emulator host is `10.0.2.2`; the API port defaults to 3000 and can be overridden by environment configuration.
27. **How are errors presented to the client?** The API returns JSON error messages and appropriate HTTP status codes; `authApi.js` converts failures to errors for screen-level handling.
28. **What should be done before production deployment?** Follow `backend/DEPLOYMENT.md`: Node 24, HTTPS, strict origins/proxy setup, persistent private storage, secure environment secrets, and backups.
29. **What is the main privacy boundary for resident files?** The backend's authorization and ownership check before file streaming; obscuring a button in the frontend alone would not protect a file.
30. **What does this technical document not prove?** It documents source-level architecture and routes; it does not prove a particular server deployment, live database contents, or device behavior without deployment/runtime tests.

## 12. Source files reviewed

- `package.json`, `app.json`, `app.config.js`, `index.js`, `App.js`
- `src/services/authApi.js`, `src/services/eventReminders.js`
- Resident and Admin screen modules under `src/screens/`
- Helpers under `src/utils/`
- `backend/server.cjs`, `backend/README.md`, `backend/DEPLOYMENT.md`
- `scripts/start-dev.mjs`

