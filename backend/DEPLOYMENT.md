# e-Barangay backend production deployment

This guide describes the production requirements enforced by `backend/server.cjs`. It is deployment guidance, not evidence that a particular host, volume, proxy, or backup has been checked. This repository has no provider-specific deployment manifest; operators must verify the actual platform configuration and recovery process.

Use the [Production Storage Verification Checklist](STORAGE-CHECKLIST.md) to record mount, permission, privacy, persistence, backup, restore, and single-instance evidence for each deployment.

## Supported architecture

- Run Node.js 24 on Linux. The backend uses Node's `node:sqlite` module and production startup requires Linux `/proc/self/mountinfo` to be visible.
- Run exactly one backend process against a SQLite database. The API takes an exclusive SQLite lock using the companion file `<AUTH_DB_PATH>.instance-lock.sqlite`. A second process using the same canonical database path fails at startup. SQLite releases the OS lock after normal shutdown or process termination; the companion file may remain and should not be removed while the backend is running.
- Use a durable local or block volume whose filesystem provides SQLite locking and durable `fsync` behavior. Do not use multi-replica deployments or a shared/network filesystem unless its SQLite locking semantics have been independently verified. Migrate to a server database before scaling to concurrent API instances.
- Terminate public TLS at a trusted reverse proxy or load balancer. Keep the backend reachable only from that proxy and any explicitly required private health-check path. The Node server itself listens over HTTP; it does not load TLS certificates.

The backend checks that the configured mount points appear in its process-visible mount table and that the configured paths resolve inside those mounts. It cannot determine whether the provider attached the intended volume, whether the volume persists through redeploys, or whether snapshots/backups are enabled. Verify those properties in the hosting control plane.

## Environment variables

Production startup requires all variables in the first table. Values marked as placeholders below must be replaced by deployment configuration; do not commit a populated production environment file.

| Variable | Required | Purpose and constraints |
| --- | --- | --- |
| `NODE_ENV` | Yes | Must be `production`. |
| `AUTH_DB_PATH` | Yes | Absolute path to an already existing SQLite database file, outside the application directory and inside the expected database mount. Production startup will not create it. |
| `AUTH_DB_MOUNT_POINT` | Yes | Absolute mounted-volume target that contains `AUTH_DB_PATH`; must appear as a mount in `/proc/self/mountinfo`. |
| `AUTH_UPLOAD_DIR` | Yes | Absolute private upload directory, outside the application directory and inside the expected upload mount. The directory must already exist. |
| `AUTH_UPLOAD_MOUNT_POINT` | Yes | Absolute mounted-volume target that contains `AUTH_UPLOAD_DIR`; must appear as a mount in `/proc/self/mountinfo`. |
| `AUTH_STORAGE_DURABLE` | Yes | Must be the literal string `true` after the operator verifies volume persistence. The flag is an assertion, not a persistence check. |
| `AUTH_STORAGE_PRIVATE` | Yes | Must be the literal string `true` after the operator verifies private access controls. The flag does not configure permissions. |
| `AUTH_ALLOWED_ORIGINS` | Yes | Comma-separated exact HTTPS web origins. Do not use `*`, paths, or trailing slashes. |
| `AUTH_TRUSTED_PROXY_IPS` | Yes | Comma-separated exact peer IP addresses observed by Node for the trusted TLS proxy. |
| `AUTH_BOOTSTRAP_ADMIN_EMAIL` | Yes | Valid email for the bootstrap administrator. |
| `AUTH_BOOTSTRAP_ADMIN_PASSWORD` | Yes | Secret injected at every backend start; 20–256 characters. Store it in a secret manager, never in source control or deployment logs. |

Optional backend variables:

| Variable | Default | Notes |
| --- | --- | --- |
| `PORT` | `3000` | Private backend listening port. |
| `HOST` | `0.0.0.0` | Listening address. Restrict network access at the host/container firewall and proxy. |
| `AUTH_ALLOWED_ORIGIN` | None in production | Legacy singular alias for `AUTH_ALLOWED_ORIGINS`; use the plural variable for new deployments. |

Demo-account variables (`AUTH_DEMO_ACCOUNTS`, `DEMO_RESIDENT_EMAIL`, `DEMO_RESIDENT_PASSWORD`, `DEMO_ADMIN_EMAIL`, and `DEMO_ADMIN_PASSWORD`) are for local development only. Demo accounts are disabled whenever `NODE_ENV=production`, regardless of those values. Do not configure demo credentials in production.

Example production environment template (all values are placeholders, not working credentials):

```dotenv
NODE_ENV=production
HOST=0.0.0.0
PORT=3000

AUTH_DB_MOUNT_POINT=/srv/ebarangay/db
AUTH_DB_PATH=/srv/ebarangay/db/auth.sqlite
AUTH_UPLOAD_MOUNT_POINT=/srv/ebarangay/uploads
AUTH_UPLOAD_DIR=/srv/ebarangay/uploads/private-ids
AUTH_STORAGE_DURABLE=true
AUTH_STORAGE_PRIVATE=true

AUTH_ALLOWED_ORIGINS=https://barangay.example.invalid
AUTH_TRUSTED_PROXY_IPS=10.20.0.10

AUTH_BOOTSTRAP_ADMIN_EMAIL=admin@example.invalid
AUTH_BOOTSTRAP_ADMIN_PASSWORD=INJECT_FROM_SECRET_MANAGER
```

The bootstrap variables are required on each production start. If an administrator already exists, startup validates the configured values but does not change that account or reset its password. If no administrator exists, the backend creates one using those credentials. Rotating this environment secret alone does not rotate an existing administrator's password; use the authenticated password-change workflow.

For a deployed mobile/web client, configure `EXPO_PUBLIC_AUTH_API_URL` at app build time to the public HTTPS API URL. It is an Expo client setting, not a backend variable. Do not point production clients to the backend's private HTTP listener.

## Storage paths, ownership, and permissions

Mount the volumes before starting the API. A configured directory existing on the host is not proof that the volume is mounted. For example, mount a database volume at `/srv/ebarangay/db` and an uploads volume at `/srv/ebarangay/uploads`, then use the matching paths in the environment template above.

Create the database parent, upload directory, and initial database file on the mounted volumes in a controlled provisioning step. The database file must already exist; production startup refuses to let SQLite initialize a new file at a missing mount location. Do not point production at the bundled development database.

Run the service as a dedicated non-root Linux account. Production checks compare ownership with the backend process UID and require:

- Database parent directory: owned by the service UID, mode `0700`.
- Upload directory: owned by the service UID, mode `0700`.
- Existing database, SQLite WAL/shared-memory files, and uploaded files: regular files owned by the service UID, mode `0600`.
- The instance-lock companion file is created alongside the database under the process umask and checked as a private file.

Startup rejects unsafe owners, group/other access, symbolic-link entries for the configured database/upload directory, and upload entries that are not regular files. It canonicalizes paths and rejects storage resolving outside the configured mount or application boundary. It does not change production permissions, create directories, create the database, or repair an unsafe deployment. Correct the volume setup and restart instead of weakening these checks.

Keep the upload volume outside the web root and do not configure a static web-server alias for it. ID images, incident attachments, and digital copies are returned only from authenticated, role/ownership-checked API routes. Retain TLS, private-volume permissions, and `Cache-Control: no-store`; do not publish upload URLs or expose the volume through a CDN/public bucket. Protect backup archives to the same standard as the live data.

## HTTPS, reverse proxy, and CORS

The reverse proxy must:

1. Present a valid public TLS certificate and redirect or reject public HTTP requests.
2. Connect to the backend over a private network.
3. Overwrite `X-Forwarded-Proto` with exactly `https` and overwrite `X-Forwarded-For` with the actual client address. Do not append to a client-supplied forwarding header.
4. Have a peer address that exactly matches an entry in `AUTH_TRUSTED_PROXY_IPS` as seen by `req.socket.remoteAddress` in Node.

Production requests from any other peer, or with a forwarded protocol other than HTTPS, receive HTTP 426. The backend sets HSTS on responses. Verify that the API cannot be reached directly from the public network, because direct traffic is not trusted as proxy traffic.

Set `AUTH_ALLOWED_ORIGINS` to exact browser origins, for example `https://barangay.example.invalid,https://admin.example.invalid`. Each item is an origin only: scheme, host, and optional port, with no path or trailing slash. The backend rejects requests carrying an unlisted `Origin`. Native apps often omit `Origin`; they still require HTTPS to the public API. CORS is not an authentication or network-access control.

## Backups

The database runs in WAL mode. Do not make a live backup by copying only `auth.sqlite`: committed transactions can still be in `auth.sqlite-wal`. For a coordinated database and upload backup, stop the API first, then use SQLite's online backup command and archive the upload directory while writes are quiesced. Install the `sqlite3` CLI in the maintenance environment if it is not already available.

Example offline backup (replace service and backup paths; keep the destination private):

```sh
BACKUP_DIR=/secure-backups/ebarangay/2026-01-01T020000Z
mkdir -p "$BACKUP_DIR"
chmod 0700 "$BACKUP_DIR"
systemctl stop ebarangay-api

sqlite3 /srv/ebarangay/db/auth.sqlite ".backup '$BACKUP_DIR/auth.sqlite'"
tar -C /srv/ebarangay/uploads -czf "$BACKUP_DIR/private-uploads.tar.gz" private-ids
chmod 0600 "$BACKUP_DIR/auth.sqlite" "$BACKUP_DIR/private-uploads.tar.gz"

systemctl start ebarangay-api
```

Use a unique timestamped destination and confirm the service stopped before backing up. Keep the database backup and upload archive from the same maintenance window: database rows contain the filenames needed to retrieve private files. Encrypt backups at rest and in transit, restrict access, define retention, and store a copy in a separate failure domain. Never put resident data in a public bucket. The companion instance-lock database does not contain application records and does not need to be backed up; do not delete it while the backend is running. Test backups periodically by restoring them to an isolated disposable environment and running SQLite integrity checks and authenticated file retrieval checks.

For a backup taken with the service running, use SQLite's supported online backup mechanism rather than copying the database file. Quiesce file uploads and other writes while snapshotting the upload volume so the database and files correspond to the same point in time. A filesystem snapshot is suitable only if the provider documents its consistency behavior for SQLite/WAL and the upload volume.

## Restore

Restore the database and upload archive as a matched pair. Do not restore over a live backend or over the only copy of current data.

1. Put the service in maintenance mode, stop it, and confirm it has exited (the instance lock is released).
2. Make a separate protected pre-restore backup of the current database and upload directory.
3. Restore `auth.sqlite` and `private-uploads.tar.gz` into staging directories on the correct mounted volumes. Do not extract untrusted archives as root; validate the archive contents and ensure it contains only the intended upload tree.
4. Run `sqlite3 <staged-db> 'PRAGMA integrity_check;'` and require the result `ok`. Check that expected upload files are present without publishing their names or contents to logs.
5. Set the staged database and upload files to service ownership and the required `0600`/`0700` modes. Verify the configured mount points still match the volumes.
6. Move the current files/directories aside to a dated rollback location on protected storage, then place the staged restore at the configured paths. Preserve the rollback copy until application checks pass. Do not remove or replace the instance-lock companion while a backend is running; after shutdown it may be retained and reused.
7. Start one backend instance, inspect startup/health status, authenticate using an authorized operator account, and check representative database-backed records and private file retrieval. If checks fail, stop the backend and roll back using the preserved pre-restore copy.

Do not restore a database backup without its matching upload backup when requests reference uploaded files, or restore files without the corresponding database. A restore is not complete until application-level checks confirm those references work.

Example staging preparation (use unique paths on the same mounted volumes as the final targets):

```sh
RESTORE_DIR=/srv/ebarangay/db/restore-2026-01-01T020000Z
UPLOAD_RESTORE_DIR=/srv/ebarangay/uploads/restore-2026-01-01T020000Z
mkdir -m 0700 -p "$RESTORE_DIR" "$UPLOAD_RESTORE_DIR"
cp /secure-backups/ebarangay/2026-01-01T020000Z/auth.sqlite "$RESTORE_DIR/auth.sqlite"
tar -tzf /secure-backups/ebarangay/2026-01-01T020000Z/private-uploads.tar.gz
tar -xzf /secure-backups/ebarangay/2026-01-01T020000Z/private-uploads.tar.gz -C "$UPLOAD_RESTORE_DIR"
sqlite3 "$RESTORE_DIR/auth.sqlite" 'PRAGMA integrity_check;'
```

Review the archive listing before extraction. After validating and setting ownership/modes on the staged copies, stop the service and move the current database, any `-wal`/`-shm` sidecars, and upload directory to dated rollback names. Then move the staged database to `AUTH_DB_PATH` and the staged `private-ids` directory to `AUTH_UPLOAD_DIR`. Keep the rollback copies until post-restore checks pass. These paths are examples; confirm each resolved destination is on the intended volume before using move commands.

## Persistence across restart

Before production rollout, verify volume attachment and persistence in the provider's deployment controls; the backend cannot prove that a mount survives host replacement. In a staging deployment, write test data, restart/redeploy the instance while keeping the same mounted volumes, and confirm the data and uploaded test file remain available.

For a production restart check, record non-sensitive aggregate row counts and a database integrity result during the maintenance window, stop and start the service against the same mounts, then compare counts and integrity results. Verify an existing authorized workflow can read an existing private document without logging personal details or file contents. Do not create dummy resident accounts or modify resident records for this check. Monitor backend health and logs for startup mount, owner, permission, lock, and SQLite errors.

## Troubleshooting

| Startup or runtime symptom | Likely cause | Operator action |
| --- | --- | --- |
| `AUTH_DB_MOUNT_POINT` / `AUTH_UPLOAD_MOUNT_POINT` required | Missing deployment variables | Configure both absolute mount target paths. |
| Expected mount point is not mounted | Volume is missing, mounted elsewhere, or not visible in the process mount namespace | Check the provider attachment and container mount namespace; do not rely on directory existence. |
| `/proc/self/mountinfo` unavailable | Runtime is not Linux or the platform hides mount information | Use a supported Linux runtime exposing mount info. Current code fails closed; an external check alone does not bypass that code path. |
| Configured path outside expected mount / resolves to another mount | Path typo, traversal, symlink escape, or nested volume | Correct the configured path/mount layout and verify its canonical target. |
| Database file cannot be inspected / expected regular file | Database was not provisioned on the mounted volume or has unsafe type | Confirm the intended volume is mounted and restore/provision the database deliberately; startup never initializes a missing production DB. |
| Owner UID or mode check failed | Volume files were created by the wrong account or are too permissive | Stop the service, review the exact volume path, then apply service ownership and `0700` directory/`0600` file modes to the intended storage only. Do not chmod unrelated system paths. |
| Another backend instance is already using this SQLite database | Another process holds the companion SQLite lock | Locate and stop the duplicate process. Do not delete the companion file to bypass the lock. If the former process crashed, verify it exited and restart; OS locking is released automatically. |
| Requests receive HTTP 426 | Request bypassed the proxy, peer IP is not trusted, or proxy protocol header is not exactly HTTPS | Restrict network access to the proxy and correct `AUTH_TRUSTED_PROXY_IPS` and forwarded headers. |
| Browser request receives HTTP 403 for origin | Browser origin is absent from the exact allowlist | Add the exact HTTPS origin to `AUTH_ALLOWED_ORIGINS`; do not use a wildcard. |
| Bootstrap credential validation fails | Missing/invalid email or password outside the 20–256 character range | Inject valid values from the secret manager. Do not paste secrets into logs or tickets. |
| `SQLITE_BUSY`, `SQLITE_FULL`, or `SQLITE_IOERR` | Lock contention, full volume, filesystem/volume error, or unsupported storage semantics | Confirm only one API process, inspect volume capacity and provider health, and verify the filesystem supports SQLite locking and durable writes. Preserve the DB and WAL files during diagnosis. |
| Records disappear after redeploy/restart | Ephemeral storage or wrong mount/path configuration | Stop writes, verify the provider mount and configured canonical paths, restore from a verified backup if needed, and repeat persistence testing in staging. |

Do not claim production readiness until the actual environment's volume identity, persistence, permissions, proxy headers, CORS origins, backup creation, and restore procedure have been independently verified.
