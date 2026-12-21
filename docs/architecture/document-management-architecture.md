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
