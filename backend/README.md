# e-Barangay authentication API

This repository includes a Node.js API for login, registration, resident verification, sessions, and logout. Local development uses SQLite at `backend/data/auth.sqlite` by default and private uploads under `backend/data/private-ids`. Production requires Node.js 24, durable protected storage mounted outside the application directory, HTTPS terminated by a trusted reverse proxy, explicit browser origins, and a separately supplied bootstrap administrator credential.

For the full production environment template and operations guidance, see the [Production Deployment Guide](DEPLOYMENT.md) and its [storage verification checklist](STORAGE-CHECKLIST.md).

The app calls this API for login and resident registration. Demo accounts are seeded only when `NODE_ENV` is not `production`; production rejects configured demo emails and requires explicit deployment configuration.

Start the API and Expo together from the project root:

```sh
npm start
# or: npm run android
```

The development launcher starts the API, waits for `/health`, then starts Expo. It reuses a healthy API already running on the configured port. To run the API separately, use `npm run backend:start` (or `node backend/server.cjs`). The Android emulator's `10.0.2.2` address reaches the host but does not start the server.

For the Android emulator, the app uses `http://10.0.2.2:3000` by default. iOS simulator and web use `http://localhost:3000`. Set `EXPO_PUBLIC_AUTH_API_URL` to the API's reachable URL for a physical device or hosted backend. The API binds to `0.0.0.0`; local development allows common Expo web origins. Deployment CORS only allows exact HTTPS origins in `AUTH_ALLOWED_ORIGINS` (comma separated; legacy `AUTH_ALLOWED_ORIGIN` is accepted).

Android 9 and later block cleartext HTTP by default. Local development builds can opt in to HTTP for this API by setting `EXPO_ALLOW_LOCAL_HTTP=true` before generating/rebuilding the Android development app. The config plugin adds `usesCleartextTraffic` only while that variable is set; leave it unset for production builds and use HTTPS. Expo Go is prebuilt, so this project cannot change Expo Go's Android manifest with this plugin. Do not use a physical device or shared network for this HTTP-only local setup.

Example in PowerShell:

```powershell
$env:EXPO_ALLOW_LOCAL_HTTP = 'true'
npx expo prebuild --platform android
npx expo run:android
Remove-Item Env:EXPO_ALLOW_LOCAL_HTTP
```

`/health` reports backend readiness. API errors include distinct HTTP status codes; network errors are surfaced separately by the client. The development launcher uses the same `PORT` for the API and Expo's client configuration.

The app lists the verified nationwide emergency number 911. It is listed in the [Philippine Government Emergency Hotlines directory](https://ehotlines.e.gov.ph/); local numbers are not embedded in the client.

### Emergency contact directory

Local contacts are stored in the `emergency_contacts` SQLite table and managed by an authenticated administrator from the **Contacts** tab. On startup, publicly listed Indang municipal, police, fire, and health contacts are added as active but unverified records with their source and no verification date. No barangay number is seeded. Administrators can review and update the source and contact details; direct confirmation with the responsible office is required before using **Verify**. Verification records the administrator and timestamp. Residents only receive active, verified records from `GET /emergency-contacts`. Editing details or reactivating a contact clears its verification and hides it from residents until it is verified again. Deactivation preserves the database record but removes it from the resident directory.

Local development seeds these demo accounts if their email addresses are not already in the database (`AUTH_DEMO_ACCOUNTS=false` disables this):

- Resident: `resident@gmail.com` / `resident123`
- Administrator: `admin@gmail.com` / `admin123`

Passwords are stored as salted scrypt hashes. Session tokens are random, expire after 12 hours, and only their SHA-256 hashes are stored in SQLite. The mobile client holds the token in memory and revokes it on logout; restarting the app requires a new sign-in. Login throttles by IP and account; registration throttles by IP and submitted email. Registration submissions create `Pending` rows in `registration_applications`; they do not create usable credentials or store a password. Each submission returns a unique reference and a random application-status capability token; only its SHA-256 hash is stored. Status lookup requires that token and returns no applicant details. After approval, a resident account exists in `Pending Activation`; the approved applicant requests a single-use activation token through the same status capability and establishes their own password. The activation token hash is stored, expires after 30 minutes, and is invalidated on use or replacement. Rejected applications retain the reason and history; a resubmission creates a new application reference.

Administrator application review supports status filters, search, sorting, and pagination; the pending total is independent of the current page. Review and activation actions are recorded in the admin activity log. Uploaded ID images must match supported JPEG, PNG, or WebP structure and content, are size-limited, stored under random private filenames, and streamed only through an authenticated administrator route. Application APIs do not return filesystem paths.

Application submission, approval/creation, rejection, and activation database changes use SQLite transactions. File creation errors roll back the application insert and remove any partially saved files. Review concurrency is serialized by an immediate SQLite transaction; repeated approvals return a conflict. The backend is single-instance only; see the production deployment guide.

Email and push delivery for registration submission, approval, and rejection are not configured. The current application does not claim these notices were delivered; applicants can check status securely in the app. No automated document-retention period is configured. Before production use, the barangay data protection officer/records officer must approve a documented retention and deletion schedule; until then, private uploaded documents remain stored and must be protected by the configured private storage controls. Set and verify the schedule before collecting live resident documents. Keep application/review audit metadata according to the separately approved records schedule.

Applications require a JPEG, PNG, or WebP ID image and may include optional proof of residency. The backend validates the declared type against file signatures and rejects empty/oversized files. The combined decoded size of both images must not exceed 5 MiB; base64 encoding and registration fields remain within the API's 8 MiB JSON request limit. The client checks the combined size before sending, and the server enforces it independently. Requests larger than 8 MiB receive HTTP 413 without terminating the connection. Applications are reviewed from the administrator's **Verify** tab; approval/rejection requires confirmation, and rejection requires a reason. ID images, incident photos, and issued digital copies are stored outside static app assets and streamed only through authenticated role and ownership checked routes. A startup migration copies existing resident profile verification records into the application history while preserving their existing user records.

Incident reports are stored in SQLite when submitted by a verified resident. The API creates an immutable UTC `submitted_at` timestamp inside the database insert and returns it to the app for display in the `Asia/Manila` timezone. Client supplied submission timestamps are ignored. The optional editable incident occurrence date and time are stored separately in `incident_at`.

`AUTH_UPLOAD_DIR` can point private uploads to a persistent protected volume in a deployment; use HTTPS and access-controlled durable storage before handling real resident data.

## Production environment

Set `NODE_ENV=production`, `AUTH_DB_PATH` and `AUTH_UPLOAD_DIR` to absolute paths outside the application directory. Also set `AUTH_DB_MOUNT_POINT` and `AUTH_UPLOAD_MOUNT_POINT` to the absolute mount targets that are expected to contain those paths. The backend reads Linux `/proc/self/mountinfo` at startup and fails closed if it is unavailable, either expected mount point is absent, or either configured storage path resolves to a different (including nested) mount. It canonicalizes the configured paths and verifies they remain within the expected mounts and outside the application directory; an existing host directory or a symlink resolving outside the approved mount is rejected. The configured database and upload directory entries themselves must be real directories/files rather than symlinks. Private file reads also reject path separators and symlinked file entries, then open with `O_NOFOLLOW` where supported. A host directory existing at the expected path is not enough. The database parent and upload directory must already exist on their mounts, be owned by the non-root backend account, and have mode `0700`; the database file must already exist as a regular file, and existing WAL, shared-memory, and upload files must be regular files owned by that account and mode `0600`. This prevents SQLite from silently creating a new database when the expected volume is missing. Production startup validates the process-visible mount points, owners, and modes; it does not repair permissions or create the production database. Provision/migrate the intended database deliberately on the mounted volume before deployment. The expected owner is the backend process UID. Set `AUTH_STORAGE_DURABLE=true` and `AUTH_STORAGE_PRIVATE=true` only after independently confirming the mounts meet those requirements; the flags themselves do not verify persistence or privacy.

Deployment configuration: mount the durable database volume at (for example) `/srv/ebarangay/db` and the private upload volume at `/srv/ebarangay/uploads`, then set `AUTH_DB_MOUNT_POINT=/srv/ebarangay/db`, `AUTH_DB_PATH=/srv/ebarangay/db/auth.sqlite`, `AUTH_UPLOAD_MOUNT_POINT=/srv/ebarangay/uploads`, and `AUTH_UPLOAD_DIR=/srv/ebarangay/uploads/private-ids`. Create the directories and database file on the attached volumes in a controlled initialization step; set ownership/modes before starting the API. Ensure the container/process can see the actual mounts in `/proc/self/mountinfo`. If the platform hides mount information, this backend intentionally will not start; external checks alone do not bypass the backend's mount-table validation. The current repository contains no deployment manifests or provider configuration, so it cannot verify provider volume IDs, persistence guarantees, or that the mounted source is the intended volume. Validate those details in the platform control plane/entrypoint as part of deployment. Do not run multiple API instances against the SQLite file.

Set `AUTH_ALLOWED_ORIGINS` to comma-separated exact `https://` web origins (no wildcard), `AUTH_TRUSTED_PROXY_IPS` to the exact reverse proxy peer IPs, and configure that proxy to overwrite `X-Forwarded-Proto` and `X-Forwarded-For`. Requests not received from those peers over forwarded HTTPS are rejected. Native apps do not send browser CORS origins. Set `AUTH_BOOTSTRAP_ADMIN_EMAIL` and a unique `AUTH_BOOTSTRAP_ADMIN_PASSWORD` (20-256 characters) through the deployment secret manager. This creates an admin only if no administrator exists and refuses to modify an account when the configured email is already taken. Do not set demo account environment variables in production.

SQLite is a single-instance backend and is not suitable for concurrent multi-replica deployment or managed database failover. The API holds an exclusive SQLite lock in the companion file `<AUTH_DB_PATH>.instance-lock.sqlite` while running; another backend process configured for the same canonical database path fails startup with a clear error. SQLite releases this OS-backed lock after normal shutdown or process termination, so the companion file may remain after a crash without blocking a restart. Do not remove or replace the companion file while the API is running. Deploy exactly one backend process against the database, on a durable local/block volume whose filesystem supports SQLite locking; do not share the SQLite volume among replicas or use a network filesystem without verified SQLite locking semantics. For rolling deployments, stop the old process before starting the new one. Scale out only after migrating to a server database designed for concurrent instances. Preserve and back up existing database and upload volumes; startup migrations are additive and do not reset resident records.
