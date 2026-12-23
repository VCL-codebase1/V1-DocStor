# Document Management Architecture (PROMPT-007)

## Overview

V1-DocStor implements a multi-tenant, configuration-driven document management foundation inside the existing NestJS modular monolith (`apps/api/src/modules/documents/`), PostgreSQL `app` schema (`0009_document_management_foundation.sql`), and Next.js App Router (`apps/web/`).

## Core Domain Entities

- `app.document_libraries` — tenant-owned or company-owned containers (never an implicit access grant).
- `app.folders` — hierarchical subfolders strictly scoped to `(tenant_id, library_id)` with concurrency-safe `pg_advisory_xact_lock` cycle prevention.
- `app.document_categories` — 21 configurable initial templates (`POL`, `PRO`, `SOP`, `MAN`, `CON`, `AGR`, `EMP`, `LTR`, `MEM`, `RPT`, `FIN`, `QMS`, `HSE`, `CRT`, `LIC`, `REG`, `MIN`, `FRM`, `TRN`, `AUD`, `GEN`) provisioned per tenant; edits never renumber existing documents.
- `app.document_classifications` — 5 ordered levels (`public=1`, `internal=2`, `restricted=3`, `confidential=4`, `highly_restricted=5`). `public` means eligible internal tenant distribution only — never anonymous internet access.
- `app.document_numbering_configs` & `app.numbering_sequences` — atomic `INSERT ... ON CONFLICT DO UPDATE` sequence allocation (`app.allocate_document_number`).
- `app.documents` & `app.document_versions` — permanent document identity separated from immutable major/minor versions. Controlled documents start in `draft` (`v0.1`); general documents start in `draft` (`v1.0`).
- `app.document_files`, `app.upload_sessions`, `app.storage_reservations`, `app.document_processing_jobs` — immutable object key metadata, bounded uploads, atomic quota accounting, and durable job tracking.
- `app.membership_clearances` & `app.document_access_grants` — explicit confidentiality clearances and per-document individual membership grants.

## Ownership & Lifecycle Separation

- Ownership scopes (`tenant` | `company`) are enforced structurally via PostgreSQL `CHECK` and composite foreign keys (`documents_department_fk`, `documents_branch_fk` reference `(tenant_id, company_id, id)`).
- Moving a document between folders in the same library never mutates ownership, classification, or access grants.
- Document lifecycle (`draft`, `archived`, etc. — 14 approved catalogue values) is completely separated from file-processing status (`pending`, `uploaded`, `validating`, `scanning`, `available`, `quarantined`, `failed`).
- Approval workflows, publication, retention automation, legal holds, and permanent deletion remain deferred to later phases.

## Operational metadata search and reporting (PROMPT-008)

GET `/documents` powers the library, header, personal lists and register. The API bounds search at 160 characters and pages at 100 rows. The header waits 300 ms. Reference equality precedes prefix and weighted rank, then update time and UUID. Migration 0011 uses a PostgreSQL immutable text-vector function with explicit simple configuration and GIN expression indexes. References and titles receive weight A, keywords B and description C. Categories are searched on the joined current row so edits require no document rewrites. The reference prefix index uses lowercase pattern operators. Literal substring fallback preserves partial metadata searches but can require scanning. No uploaded content is indexed. Date-only filters include both endpoints in UTC.

`personal_documents` stores one favourite flag and latest authorised detail, stream or download authorisation time per tenant, membership and document. FORCE RLS checks transaction-local tenant and active actor membership. Upserts preserve the other field. Revocation hides retained preferences through the same SQL visibility test used for results, suggestions and metrics. Restoring access makes them visible again. Authorisation records do not prove successful transfer. No audit history is cleared.

Dashboard, report and personal totals count distinct document rows excluding archives by default. Lifecycle and registration month breakdowns include archives. Months are the most recent twelve populated UTC months. Available means at least one available file on a non-archived document. The processing filter describes the latest version's latest file. Processing notices count physical file rows across versions. Dashboard distributions show ten groups and report distributions up to 100 ordered by count. The register is server-paged.

Responses use private no-store caching. Standard tables and reports refresh on request, when their query changes, and after relevant mutations. Returning to a tab does not trigger a refresh. Dashboard overviews and audit logs update silently every 60 seconds while visible. Changes by other users may require a manual refresh on standard lists. Context keys include workspace, permissions, selected company and user. Sign-out clears the client cache. An open detail is rechecked when revisited. Existing open pages are not a real-time revocation channel. Every new request rechecks authority.
