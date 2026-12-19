# Private Storage, Upload Pipeline & Quarantine Architecture

## Private Buckets

Two private Supabase Storage buckets are provisioned (`public: false`):

1. `document-quarantine` — staging target for bounded signed upload URLs.
2. `document-files` — permanent target for validated, clean files promoted by the backend only.

**Live Development Environment Finding:** Supabase Free tier caps per-object storage limit at **50 MB (`52428800` bytes)** and rejected `104857600` (100 MB) with `413 EntityTooLarge`. Application validation supports the 100 MB architectural target; upgrading the Supabase project tier is required to raise the bucket limit to 100 MB.

## Immutable Object Keys

All objects use immutable UUID keys: `{tenantId}/{documentId}/{versionId}/{fileId}`. Original filenames are sanitised and stored exclusively as database metadata. Upserts/overwrites are disabled (`upsert: false`).

## Secure Upload Pipeline

1. `POST /api/v1/uploads` validates identity, scope, permission (`document:upload`), file extension/MIME allowlist (`pdf, docx, xlsx, pptx, csv, txt, jpg, jpeg, png`), and declared size.
2. Atomic quota reservation via `app.reserve_tenant_storage` locks `app.tenant_storage_usage` `FOR UPDATE`.
3. Bounded signed upload URL is issued strictly to `document-quarantine`.
4. Client uploads bytes directly into private quarantine.
5. `POST /api/v1/uploads/:uploadId/complete` records a durable job in `app.document_processing_jobs` and runs `DocumentProcessingService.processUploadSession`:
   - Magic-byte signature check + executable/HTML/SVG rejection + ZIP/OOXML zip-bomb guard + SHA-256 checksum.
   - `MalwareScannerService`: TCP ClamAV `zINSTREAM` when `CLAMD_HOST` is configured; **fail-closed default (`scanner_unavailable`)** keeping files in `quarantined` when unreachable.
   - Promotion to `document-files`, atomic reservation commit (`app.commit_storage_reservation`), quarantine object deletion, and immutable audit event.

## Known Malware-Scanner Blocker

Neither Docker nor ClamAV (`clamd`/`clamscan`) is installed on the current Windows development host. Real malware scanning is therefore **BLOCKED** until a ClamAV daemon is provisioned and `CLAMD_HOST`/`CLAMD_PORT` configured. Ordinary uploads remain fail-closed in `quarantined`.

## Signed URL Expiry & Revocation Limitation

- Ordinary downloads (`POST /api/v1/documents/:documentId/files/:fileId/download`) issue short-lived signed URLs (`SIGNED_URL_TTL_SECONDS`, default `60s`). Once issued, a signed URL remains valid until expiry even if access is revoked.
- `Highly Restricted` (rank 5) documents return `deliveryMode: 'stream_required'` and must be fetched through `GET /api/v1/documents/:documentId/files/:fileId/stream-download` so revocation applies immediately.
- Audit events record `document.download.authorised` (capability issuance), never claiming download completion or storing raw signed URLs.

## Quota Accounting & Reconciliation

`app.tenant_storage_usage` tracks `allocated_quota_bytes`, `used_bytes`, and `reserved_bytes`. Quarantined files and historical versions count toward `used_bytes` once committed. `app.reconcile_tenant_storage_usage` recomputes authoritative totals from `app.document_files` and active `app.storage_reservations`.
