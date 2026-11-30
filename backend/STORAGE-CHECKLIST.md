# Production storage verification checklist

Use this checklist for each production environment and after storage, proxy, or deployment changes. It is an operator-run verification record; backend startup checks alone do not prove durability, volume identity, public privacy, or recoverability. Do not mark an item passed without recording the test date and restricted evidence location.

Environment: ____________________  Release: ____________________  Operator: ____________________  Date: ____________________

Evidence directory (private): ______________________________________________  Overall result: ☐ Pass  ☐ Fail  ☐ Not verified

Never place credentials, resident details, document contents, or public URLs to private files in this checklist or its evidence location.

## Checks

### 1. Database volume is the intended mounted volume

- [ ] **Inspect:** Provider volume ID/name and attachment, `AUTH_DB_MOUNT_POINT`, `AUTH_DB_PATH`, process-visible `/proc/self/mountinfo`, and canonical path. Confirm the DB path is outside the app directory.
- **Test:** On the running host/container, compare the actual mount target/source with the provider attachment. Example: `findmnt -M "$AUTH_DB_MOUNT_POINT"` and `findmnt -T "$AUTH_DB_PATH" -o TARGET,SOURCE,FSTYPE,OPTIONS`; also check `realpath -e "$AUTH_DB_PATH"`. Confirm the canonical DB path is beneath the expected mount. Check the backend startup log for storage validation success, without logging environment secrets.
- **Expected:** The provider-attached durable volume is mounted at the configured target in the backend's mount namespace, and the existing database resolves inside it. The backend refuses startup if the expected mount is absent or the canonical path resolves elsewhere.
- **If it fails:** Do not start the backend or initialize a new database in the host directory. Correct the provider attachment/mount and paths, then re-check the source/volume identity in the control plane.
- **Result/evidence:** ☐ Pass ☐ Fail ☐ Not verified — ______________________________________________

### 2. Upload directory is on its intended mounted volume

- [ ] **Inspect:** Provider attachment, `AUTH_UPLOAD_MOUNT_POINT`, `AUTH_UPLOAD_DIR`, mount namespace, and canonical upload path.
- **Test:** Run `findmnt -M "$AUTH_UPLOAD_MOUNT_POINT"` and `findmnt -T "$AUTH_UPLOAD_DIR" -o TARGET,SOURCE,FSTYPE,OPTIONS`; check `realpath -e "$AUTH_UPLOAD_DIR"`. Confirm the directory is under the expected mount and is not a symlink redirecting elsewhere. Compare the mounted volume identity in the hosting control plane.
- **Expected:** The expected upload volume is mounted and the canonical private directory resolves within it. It is not the application/web root.
- **If it fails:** Keep the API stopped. Correct the mount or configured path; do not let startup create or use an unmounted host directory.
- **Result/evidence:** ☐ Pass ☐ Fail ☐ Not verified — ______________________________________________

### 3. Filesystem supports SQLite WAL and durable locking

- [ ] **Inspect:** Filesystem type and mount options for the DB volume; provider documentation for POSIX locks, shared-memory behavior, atomic operations, and durable `fsync` semantics. Confirm the deployment is Linux and exposes `/proc/self/mountinfo`.
- **Test:** In staging or a disposable directory on the same filesystem class, create a scratch database and verify `PRAGMA journal_mode=WAL`, a committed write, `PRAGMA integrity_check`, and writer-lock contention from two independent processes. Test the backend's duplicate-instance check against this disposable database. Never run destructive lock tests against the production database.
- **Expected:** WAL mode is reported; committed scratch data passes integrity checks; the filesystem correctly enforces SQLite's inter-process lock; the provider documents durable writes. Backend production startup can read `/proc/self/mountinfo`.
- **If it fails:** Do not deploy SQLite on that filesystem. Use a supported local/block volume or migrate to a server database. Do not infer compatibility just from a successful mount or a `true` storage flag.
- **Result/evidence:** ☐ Pass ☐ Fail ☐ Not verified — ______________________________________________

### 4. Storage directory ownership and permissions

- [ ] **Inspect:** Service UID (`id -u <service-account>`), owner and mode of the DB parent and upload directory, and path components (`namei -l "$AUTH_DB_PATH"`, `namei -l "$AUTH_UPLOAD_DIR"`).
- **Test:** As an authorized operator, run `stat -c '%u %a %F %n' "$(dirname "$AUTH_DB_PATH")" "$AUTH_UPLOAD_DIR"` and compare numeric owners with the backend service UID. Ensure path components do not redirect outside approved mounts.
- **Expected:** The backend runs as a non-root service account; the database parent and upload directory are owned by its UID and mode `0700`. Production startup independently enforces these checks and refuses symlinked configured directory entries.
- **If it fails:** Stop the backend. Correct only the intended mounted storage directories and their contents; do not recursively change unrelated system paths. Restart only after rechecking owner and mode.
- **Result/evidence:** ☐ Pass ☐ Fail ☐ Not verified — ______________________________________________

### 5. Database and SQLite sidecar file permissions

- [ ] **Inspect:** Database type, owner, mode, and any existing `-wal`, `-shm`, and instance-lock companion files (`<AUTH_DB_PATH>.instance-lock.sqlite`).
- **Test:** Run `stat -c '%u %a %F %n' "$AUTH_DB_PATH" "$AUTH_DB_PATH-wal" "$AUTH_DB_PATH-shm" "$AUTH_DB_PATH.instance-lock.sqlite"` for files that exist. Compare owners with the service UID. Do not dump file contents or secrets into logs.
- **Expected:** The database is an existing regular file owned by the service UID, mode `0600`; existing WAL/shared-memory files and the instance-lock file are regular, service-owned, and private (`0600`). The parent is `0700`. Missing WAL/SHM/lock files before first start are normal.
- **If it fails:** Keep the service stopped and verify the file is on the intended volume before correcting ownership/modes. Preserve the database and its WAL/SHM files during diagnosis; never replace them with a newly initialized file to clear an error.
- **Result/evidence:** ☐ Pass ☐ Fail ☐ Not verified — ______________________________________________

### 6. Uploaded files are private and not publicly exposed

- [ ] **Inspect:** Upload directory permissions, reverse-proxy/static-server/CDN configuration, object-store policy if applicable, and backend routes for ID images, incident attachments, and digital copies.
- **Test:** Confirm there is no public static alias, directory listing, public bucket policy, or unauthenticated download URL. In staging, request a test file without a session and as the wrong role/account; both must be denied. Confirm authorized owner/admin access succeeds according to the route policy. Do not use a resident document as a public test fixture.
- **Expected:** The volume is reachable only by the backend service account; the directory is not web-served. Files are retrieved only through authenticated routes with role/ownership checks and no-store responses. Anonymous and unauthorized requests disclose no file bytes.
- **If it fails:** Disable the public route/bucket/alias immediately, restrict network and storage policy, and investigate whether private files were exposed. Rotate credentials/tokens if logs or URLs may have leaked access.
- **Result/evidence:** ☐ Pass ☐ Fail ☐ Not verified — ______________________________________________

### 7. Database data persists across a backend restart

- [ ] **Inspect:** Provider setting that attaches the same durable volume to the restarted instance; configured canonical `AUTH_DB_PATH`; service logs and health status.
- **Test:** In staging, write a designated synthetic test record, gracefully stop/start or redeploy the backend without replacing the volume, then retrieve it through the application. For production, use read-only checks: record non-sensitive table counts and `PRAGMA integrity_check` before and after a planned restart; do not create dummy resident records.
- **Expected:** Same database and records remain available after restart, integrity check returns `ok`, and the API starts using the same mounted volume. Startup migrations may make additive schema changes; compare business records rather than assuming a byte-for-byte identical DB file.
- **If it fails:** Stop writes, verify the mounted volume and DB path, preserve the current database plus WAL/SHM sidecars, and restore only from a verified backup if needed. Do not initialize a replacement production DB.
- **Result/evidence:** ☐ Pass ☐ Fail ☐ Not verified — ______________________________________________

### 8. Uploaded documents persist across a backend restart

- [ ] **Inspect:** Provider persistence/attachment settings for the upload volume, canonical `AUTH_UPLOAD_DIR`, and the upload reference rows in the matching database snapshot.
- **Test:** In staging, upload a synthetic document through the authorized app workflow, restart/redeploy while retaining the volume, then retrieve the same file through the authenticated API and compare a locally computed checksum. In production, verify an existing authorized document read-only without publishing its name, content, or checksum in general logs.
- **Expected:** The file remains present and is retrievable by the authorized workflow after restart; database references and file contents still correspond.
- **If it fails:** Stop writes, preserve both volumes, check whether the DB and upload volume were attached from the same deployment, and recover them as a matched backup pair.
- **Result/evidence:** ☐ Pass ☐ Fail ☐ Not verified — ______________________________________________

### 9. Database and upload backup completed

- [ ] **Inspect:** Backup job result, timestamp, backup destination permissions, encryption, retention, and whether database and upload artifacts came from one quiesced maintenance window.
- **Test:** Confirm a database backup and upload archive exist, are non-empty, have expected timestamps, and are stored in a separate protected failure domain. The backend uses WAL: do not treat a live copy of only `auth.sqlite` as a complete backup. Use SQLite's `.backup`/online backup mechanism; quiesce uploads while capturing their volume.
- **Expected:** Both artifacts are readable, encrypted/protected, access restricted, and paired to the same point in time. Backup completion is recorded by the job, not inferred from configured flags.
- **If it fails:** Mark the backup unavailable, fix the job/destination/permissions, take a new consistent backup, and do not claim recoverability until integrity and restore checks pass.
- **Result/evidence:** ☐ Pass ☐ Fail ☐ Not verified — ______________________________________________

### 10. Backup integrity verified

- [ ] **Inspect:** Backup checksums/manifests and the exact database/archive artifacts selected for restore.
- **Test:** In an isolated disposable directory, run `sqlite3 <backup-db> 'PRAGMA integrity_check;'` and require `ok`; run `tar -tzf <upload-archive>` to list and validate archive structure; run `gzip -t <upload-archive>` and compare recorded cryptographic checksums. Do not extract an untrusted archive as root.
- **Expected:** Checksums match the backup manifest, SQLite reports `ok`, and the upload archive can be listed/read without errors and contains the intended upload tree.
- **If it fails:** Quarantine that backup set and use a different known-good set. Investigate storage, transfer, encryption, and backup-job errors; never overwrite live data with an unverified backup.
- **Result/evidence:** ☐ Pass ☐ Fail ☐ Not verified — ______________________________________________

### 11. Database restoration succeeded

- [ ] **Inspect:** Restore run record, isolated restore target, database integrity result, and application startup result.
- **Test:** Restore a selected backup to an isolated environment on supported storage. Run `PRAGMA integrity_check`, start one backend instance using the restored DB, authenticate with an authorized test account, and read representative records. Confirm migrations complete without altering the source backup.
- **Expected:** Integrity check is `ok`, backend starts, and expected test records can be read. The production source and resident records were not used or changed by the exercise.
- **If it fails:** Stop the restore instance, retain its logs and failed copy privately, select another backup, and fix the restore procedure before relying on the backup.
- **Result/evidence:** ☐ Pass ☐ Fail ☐ Not verified — ______________________________________________

### 12. Uploaded-file restoration succeeded

- [ ] **Inspect:** Upload archive from the same backup point as the restored DB, staging upload permissions, and file references in the restored DB.
- **Test:** Extract to an isolated private directory, set service ownership and `0700`/`0600` permissions, start the restored app against the matching database and upload copy, and retrieve a synthetic test file through the authorized API. Compare its checksum locally. Also confirm an unauthenticated request is denied.
- **Expected:** Referenced files can be read by the authorized workflow; no file is served publicly; unauthorized retrieval is denied. Database and files are from the same restore point.
- **If it fails:** Do not promote the restore. Recheck archive paths, database/archive pairing, file permissions, and file references; repeat from a verified matched backup.
- **Result/evidence:** ☐ Pass ☐ Fail ☐ Not verified — ______________________________________________

### 13. Single backend instance enforcement

- [ ] **Inspect:** Deployment replica/worker count, process supervisor configuration, canonical DB path, filesystem locking support, and `<AUTH_DB_PATH>.instance-lock.sqlite` location.
- **Test:** In staging with a disposable database on the same filesystem type, start one backend and confirm it becomes healthy. Attempt a second process with the same database path; it must fail with the “Another backend instance is already using this SQLite database” startup error. Stop the first process and start a new one; it must start. Force-terminate the staging process and verify a restart can acquire the OS-released lock. Never run the duplicate-start test against a live production database.
- **Expected:** Exactly one backend process can hold the SQLite lock. Clean shutdown, restart, and abnormal termination do not leave a permanent stale lock. Deployment config keeps replica count at one.
- **If it fails:** Stop duplicate instances and all writes. Verify the shared filesystem's SQLite lock semantics and that all instances use the same canonical DB path. Do not delete the companion lock file to bypass the check; migrate to a server database if multi-instance deployment is required.
- **Result/evidence:** ☐ Pass ☐ Fail ☐ Not verified — ______________________________________________

## Sign-off

- ☐ All required checks passed with evidence recorded.
- ☐ Failed or unverified items have an owner and remediation date: ______________________________
- ☐ Production readiness has **not** been declared solely from code startup checks.

Approver: ______________________________  Date: ______________________________
