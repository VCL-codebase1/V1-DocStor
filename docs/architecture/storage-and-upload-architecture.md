# Private Storage, Upload Pipeline & Quarantine Architecture

## Private Buckets

Two private Supabase Storage buckets are provisioned (`public: false`):

1. `document-quarantine` — staging target for bounded signed upload URLs.
2. `document-files` — permanent target for validated, clean files promoted by the backend only.

**Live Development Environment Effective Limit:** Supabase Free tier caps per-object storage at **50 MB (`52428800` bytes)** and rejected `104857600` (100 MB) with `413 EntityTooLarge`. Effective validation is reconciled end-to-end via environment configuration:

- `MAX_UPLOAD_FILE_BYTES=52428800` (backend API, `FileValidationService`, and `MalwareScannerService` `INSTREAM` ceiling).
- `NEXT_PUBLIC_MAX_UPLOAD_FILE_BYTES=52428800` (frontend upload step and revision modal validation).
- The configurable **100 MB (`104857600` bytes)** product target is preserved in `packages/contracts` (`MAX_DOCUMENT_FILE_BYTES`) and database `CHECK` constraints for future infrastructure upgrades.

## Immutable Object Keys

All objects use immutable UUID keys: `{tenantId}/{documentId}/{versionId}/{fileId}`. Original filenames are sanitised and stored exclusively as database metadata. Upserts/overwrites are disabled (`upsert: false`).

## Secure Upload Pipeline

1. `POST /api/v1/uploads` validates identity, scope, permission (`document:upload`), file extension/MIME allowlist (`pdf, docx, xlsx, pptx, csv, txt, jpg, jpeg, png`), and declared size against `MAX_UPLOAD_FILE_BYTES`.
2. Atomic quota reservation via `app.reserve_tenant_storage` locks `app.tenant_storage_usage` `FOR UPDATE`.
3. Bounded signed upload URL is issued strictly to `document-quarantine`.
   - **Provider lifetime note:** Supabase Storage signed upload URLs have a provider-imposed lifetime (~2 hours). Docstor enforces a stricter server-side **15-minute** `upload_sessions.expires_at` window (`UPLOAD_SESSION_TTL_MINUTES=15`), rejects late `complete` calls, and automatically expires abandoned sessions and deletes staged quarantine objects.
4. Client uploads bytes directly into private quarantine.
5. `POST /api/v1/uploads/:uploadId/complete` records a durable job in `app.document_processing_jobs` and runs `DocumentProcessingService.processUploadSession`:
   - Magic-byte signature check + executable/HTML/SVG rejection + ZIP/OOXML zip-bomb guard + SHA-256 checksum.
   - `MalwareScannerService`: TCP ClamAV `zINSTREAM` when `CLAMD_HOST` is configured (with `StreamMaxLength` enforced locally before streaming); **fail-closed default (`scanner_unavailable`)** keeping files in `quarantined` when unreachable.
   - Confirmed `infected` files are terminally quarantined and never re-scanned or promoted.
   - Transient `scanner_unavailable` / timeout outcomes keep files quarantined, commit accounted storage, and reschedule the durable job with bounded exponential backoff until `max_attempts` is exhausted.
   - Clean promotion to `document-files`, atomic reservation commit (`app.commit_storage_reservation`), quarantine object deletion, and immutable audit event. Interrupted promotions are recovered idempotently by verifying the existing permanent object's SHA-256 checksum.

## Durable Background Worker Execution

`DocumentJobWorkerService` polls `app.document_processing_jobs` using `app.claim_next_document_processing_job` (`FOR UPDATE SKIP LOCKED`, bounded `attempts < max_attempts`, automatic stale-lock reclaim after `DOCUMENT_WORKER_STALE_LOCK_SECONDS`, default `300s`), and periodically sweeps expired upload sessions via `app.list_tenants_with_expired_uploads`.

- **Development startup:** Embedded inside `apps/api` automatically when `DOCUMENT_WORKER_ENABLED=true` (default in non-test environments; disabled in Jest via `NODE_ENV=test`).
- **Deployment options:**
  - Single-replica deployments: keep `DOCUMENT_WORKER_ENABLED=true` on the API service.
  - Multi-replica deployments: set `DOCUMENT_WORKER_ENABLED=false` on HTTP API replicas and run a dedicated worker process via `pnpm --filter @v1-docstor/api worker` (`node dist/worker.js`).

## Malware-Scanner Infrastructure (Live Verified)

Native Windows **ClamAV 1.5.5** (`Cisco.ClamAV`, official Cisco MSI) is installed at `C:\Program Files\ClamAV\` with configuration and signature databases stored outside OneDrive under `%LOCALAPPDATA%\v1-docstor\clamav-data\`.

- **Localhost-only daemon binding:** `TCPAddr 127.0.0.1`, `TCPSocket 3310`, `StreamMaxLength 55M`, `MaxFileSize 55M`, `MaxScanSize 150M`, `MaxThreads 4`.
- **Signature databases:** `daily.cvd` (v28217), `main.cvd` (v63), and `bytecode.cvd` (v339) downloaded and verified via FreshClam.
- **Observed footprint:** ~958 MB working set (`~980.5 MB` private commit), answering `zPING` with `PONG` within ~4 seconds of startup.
- **Development commands:**
  - Update signatures: `& "C:\Program Files\ClamAV\freshclam.exe" --config-file="$env:LOCALAPPDATA\v1-docstor\clamav-data\freshclam.conf"`
  - Start daemon: `& "C:\Program Files\ClamAV\clamd.exe" --config-file="$env:LOCALAPPDATA\v1-docstor\clamav-data\clamd.conf"`
  - Live scan suite: `pnpm --filter @v1-docstor/api test:clamav` (verifies `PING`, `VERSION 1.5.5`, clean PDF, clean PNG, in-memory EICAR detection & quarantine, unreachable daemon fail-closed + retry scheduling, timeout handling, recovery & promotion, and retrieval rejection).
- **Application configuration:** `CLAMD_HOST=127.0.0.1`, `CLAMD_PORT=3310`, `MAX_UPLOAD_FILE_BYTES=52428800`. Unreachable or unconfigured scanners fail closed in `quarantined` without bypass.

## Signed URL Expiry & Revocation Limitation

- Ordinary downloads (`POST /api/v1/documents/:documentId/files/:fileId/download`) issue short-lived signed URLs (`SIGNED_URL_TTL_SECONDS`, default `60s`). Once issued, a signed URL remains valid until expiry even if access is revoked.
- `Highly Restricted` (rank 5) documents return `deliveryMode: 'stream_required'` and must be fetched through `GET /api/v1/documents/:documentId/files/:fileId/stream-download`.
  - **Revocation semantics:** After revocation, **new** streaming requests are denied immediately by `DocumentAccessService`. An already **in-flight** byte transfer that passed authorization before revocation may finish streaming or abort on client disconnect.
- Missing permanent objects trigger `document.file.missing_object` audit logging and return explicit `FILE_OBJECT_MISSING`.
- Audit events record `document.download.authorised` (capability issuance), never claiming download completion or storing raw signed URLs.

## Quota Accounting & Reconciliation

`app.tenant_storage_usage` tracks `allocated_quota_bytes`, `used_bytes`, and `reserved_bytes`. Quarantined files and historical versions count toward `used_bytes` once committed so retained quarantine objects cannot consume unlimited unaccounted storage. `app.reconcile_tenant_storage_usage` recomputes authoritative totals from `app.document_files` and active `app.storage_reservations`.
