# Confidentiality Clearance & Document Access Control Policy

## Default-Deny Evaluation Order

Every document operation is evaluated by `DocumentAccessService` (application layer) on top of PostgreSQL `FORCE ROW LEVEL SECURITY` (tenant isolation layer):

1. Valid authenticated identity, active `user_profiles` row, active tenant, and active `tenant_memberships` row.
2. Required action permission (`document:read`, `document:preview`, `document:download`, `document:update`, `document:upload`, `document:version_create`, `document:access_grant`, `document:access_revoke`, `document:classification_manage`, `document:archive`, `document:audit_read`).
3. Matching organisational scope (`tenant`, `company`, or `department`) — **never flattening or mixing unrelated scopes**.
4. OR an explicit non-expired, non-revoked `app.document_access_grants` record granting the requested action (`read_metadata`, `preview`, `download`) — **only when the grantee also holds the underlying role permission**.
5. Confidentiality clearance check: highest active non-expired `app.membership_clearances` matching the document scope (conservative default: **`2 = Internal`**). Must satisfy `effectiveClearanceRank >= document.classificationRank`.
6. File availability check (`processing_status = 'available'` and `is_promoted = true`) for preview and download.
7. Lifecycle eligibility (archived documents reject updates/uploads/re-archival).
8. Mandatory `aal2` MFA for privileged operations and fresh step-up MFA (`@RequireStepUp()`) for classification downgrades, access grants/revocations, clearances, archival, and configuration changes.

## Enforcement Boundaries (Database vs Application)

- **PostgreSQL-enforced:** Cross-tenant isolation (`ENABLE` + `FORCE ROW LEVEL SECURITY` via `app.current_tenant_id()`), composite tenant/company/library FKs, folder hierarchy cycle prevention, atomic numbering sequences, atomic storage quota reservations, and append-only audit immutability.
- **Application-enforced (`DocumentAccessService`):** Intra-tenant company/department RBAC scope evaluation, explicit document access grant evaluation, confidentiality clearance comparison, file quarantine blocking, and fresh step-up MFA verification.

## Administrative Boundaries & Anti-Escalation

- Platform Administrators hold zero automatic access to tenant documents.
- Tenant Administrators, Company Administrators, and Document Owners do **not** bypass confidentiality clearance.
- Self-elevation is blocked on both `document_access_grants` and `membership_clearances` (`SELF_ELEVATION_DENIED`).
- **One-time immutable initial clearance bootstrap:** Provisioning a clearance above the actor's own rank is allowed at most **once per tenant**, restricted strictly to tenant-scoped grants issued by an actor holding BOTH `document:clearance_manage` and `rbac:delegate` before any elevated clearance (`security_rank > 2`) exists. The grant atomically claims `app.tenant_clearance_bootstrap` (`tenant_id` primary key, `ENABLE/FORCE RLS`, runtime role `SELECT, INSERT` only — no `UPDATE`/`DELETE`), emits `document.clearance.bootstrapped`, and cannot be repeated or reactivated via request parameters (`CLEARANCE_BOOTSTRAP_CONSUMED`).
- **Non-disclosure of unauthorised documents:**
  - Denial messages for `CLEARANCE_INSUFFICIENT` use a generic authorisation message and never reveal document classification labels.
  - Library counts, folder counts, category counts, dashboard totals, company/category breakdowns, file-processing counts, and document/tenant audit feeds all share the exact same `buildAuthorisedDocumentPredicate` visibility rule so unauthorised documents cannot leak through aggregate counts, search metadata, or audit trails.
