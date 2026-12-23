# V1-DocStor API Documentation & OpenAPI Governance

## 1. Interactive Swagger UI & OpenAPI Specification

- **Global REST Prefix:** `/api/v1`
- **Swagger UI (non-production when `SWAGGER_ENABLED=true`):** `http://localhost:3001/api/docs`
- **Live OpenAPI JSON Endpoint:** `http://localhost:3001/api/docs-json`
- **Version-Controlled OpenAPI Snapshot:** [openapi.v1.json](./openapi.v1.json)

### Try a request

1. Run `pnpm dev` from the repository root. Open [Swagger UI](http://localhost:3001/api/docs), expand **Health**, select `GET /api/v1/health`, then click **Try it out** and **Execute**.
2. Sign in with your own development account and complete MFA if required. In the browser's Network tab, open the Docstor `/api/v1/me` request. Copy only the access token following `Bearer ` in the Authorization request header.
3. Click **Authorize** in your own local Swagger UI and paste the token without the prefix. Keep it private. Use **Logout** in the authorisation dialog when finished and keep tokens out of screenshots, issue reports and shared collections.
4. Run `GET /api/v1/me/workspaces`. Copy an authorised `tenantId` into **X-Tenant-Id** for tenant operations. You can omit it if you have exactly one tenant. A platform assignment alone grants no tenant access.
5. For `GET /api/v1/companies`, enter `1` for **page**, `10` for **pageSize** and `active` for **status**. Swagger builds the query string. Inspect the paginated JSON under **Server response**.
6. For `POST /api/v1/companies`, switch between **Example Value** and **Schema** to see editable JSON, required fields and constraints. This operation needs fresh MFA and either `company:create` or `organisation:manage`. Use a unique code. Execute only if you intend to create a company.

All request examples use synthetic values. Replace IDs with real identifiers from the selected development workspace. Writes can change records or send invitations. Use a test workspace and an authorised test mailbox. A 401 usually means the access token is missing or expired. For a 403, check the response code, selected tenant, permissions and MFA freshness.

### Moving documents

In **Documents & Versions**, use `GET /api/v1/documents` to find records with `canMove` enabled. Copy each record's `id` into `documentId` and include its current `libraryId` and `folderId`. Use `GET /api/v1/libraries` and `GET /api/v1/libraries/{libraryId}/folders` to find an active destination.

Use `POST /api/v1/documents/move` for 1 to 100 distinct documents. Set `targetLibraryId` and `targetFolderId`. A null folder means the library root. The caller needs read access and clearance for every document, scoped `document:update` and `library:read`. Keep the same workspace, ownership scope and company. Moving a document keeps its reference, files, versions, owner, classification and grants.

The request returns `movedCount` and skips items already at the destination. If any source location has changed, the API returns 409 and moves nothing. Refresh the list and confirm the new locations before retrying. Each changed document gets a `document.moved` audit event.

### Actions on selected documents

Use the `canMove`, `canShare`, `canDownload` and `canArchive` fields from `GET /api/v1/documents` to present the available actions. The server checks access again when you act.

- `POST /api/v1/documents/share` accepts `documentIds` and a `grant` for one active member. Access remains subject to their role and clearance. Choose the permitted actions and optionally supply an expiry and business reason.
- `POST /api/v1/documents/archive` accepts `documentIds` and a `reason` of 3 to 500 characters. Archived documents keep their files and versions.

Both operations require fresh MFA, 1 to 100 distinct IDs and the appropriate scoped permission for every document. The entire selection succeeds or fails together. Each successful change creates an audit record. The response includes `affectedCount`.

The web client requests each selected document's latest file through the existing download authorisation endpoint. It uses authenticated streaming when required and saves a single ZIP only after every file has been retrieved.

### Sharing and regeneration

Import [openapi.v1.json](./openapi.v1.json) into Postman or another OpenAPI client. Set the base URL to the API origin, for example `http://localhost:3001` when running locally. Paths already include `/api/v1`. Each developer needs their own account and token.

Run these commands from the repository root after changing controllers or contracts.

```powershell
pnpm --filter @v1-docstor/contracts --filter @v1-docstor/database build
pnpm --filter @v1-docstor/api openapi:export
pnpm --filter @v1-docstor/api openapi:check
```

The generator reads controller validators, security decorators and TypeScript return types. It writes `apps/api/src/openapi/models.generated.ts`. The API converts the same Zod inputs used by the handlers to OpenAPI schemas and validates the examples. Update `examples.ts` for new bodies and `access.ts` for tenant service permissions. Document non-JSON results, named filters and cross-field constraints explicitly. Commit the generated models and snapshot with the source changes.

---

## 2. Authentication & Security Headers

Health, readiness and `POST /api/v1/auth/forgot-password` are public. Other routes require a verified bearer token. Rate limits apply.

| Header                                  | Purpose                                                                                            |
| --------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `Authorization: Bearer <jwt>`           | Verified Supabase Auth access token (`ES256`/`RS256`/`EdDSA` via remote JWKS).                     |
| `X-Tenant-Id: <uuid>`                   | Explicit target tenant scope for multi-tenant routes (never overrides Platform-Tenant separation). |
| `X-Workspace-Scope: platform \| tenant` | Client telemetry guard preventing Platform tokens from inadvertently calling tenant endpoints.     |
| `X-Correlation-Id: <uuid>`              | End-to-end request traceability recorded into `audit.events`.                                      |

### Error Envelope

All error responses return a uniform JSON envelope from `GlobalHttpExceptionFilter`:

```json
{
  "statusCode": 403,
  "error": "ForbiddenException",
  "code": "STEP_UP_MFA_REQUIRED",
  "message": "Fresh multi-factor authentication is required within the verification window for this sensitive action.",
  "path": "/api/v1/platform/administrators/invite",
  "timestamp": "2026-12-18T09:00:00.000Z"
}
```

---

## 3. Platform Operations Console Endpoints (`/api/v1/platform/*`)

All endpoints require:

1. Active Docstor `user_profile` (`status = 'active'`).
2. Active `platform_super_admin` assignment in `app.platform_admin_assignments`.
3. Valid TOTP assurance `aal2` (`MFA_VERIFICATION_REQUIRED` if `aal1`).
4. Session within `PRIVILEGED_SESSION_MAX_HOURS` (`12`h default) and `PRIVILEGED_SESSION_IDLE_MINUTES` (`30`m default -> `SESSION_IDLE_EXPIRED`).
5. Explicit `@RequirePlatformPermissions(...)` match; reserved roles (`platform_support_admin`, `platform_security_auditor`) are denied with zero active permissions.
6. Endpoints marked **Step-Up** additionally require TOTP verification within `STEP_UP_MAX_AGE_MINUTES` (`15`m default -> `403 STEP_UP_MFA_REQUIRED`).

| Method  | Path                                                       | Permission                     | Step-Up | Summary                                                                                                                      |
| ------- | ---------------------------------------------------------- | ------------------------------ | ------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `GET`   | `/api/v1/platform/overview`                                | `platform:overview_read`       | No      | Live tenant counts, admin counts, storage allocation, service health, and recent audit activity.                             |
| `GET`   | `/api/v1/platform/tenants`                                 | `platform:tenant_read`         | No      | Paginated, searchable, filterable tenant list.                                                                               |
| `POST`  | `/api/v1/platform/tenants`                                 | `platform:tenant_create`       | No      | Atomic tenant provisioning + default system roles + optional initial Tenant Admin invitation.                                |
| `GET`   | `/api/v1/platform/tenants/:id`                             | `platform:tenant_read`         | No      | Single tenant governance metadata and quota usage.                                                                           |
| `PATCH` | `/api/v1/platform/tenants/:id`                             | `platform:tenant_update`       | No      | Update display/legal names, jurisdiction, quota, or timeout defaults.                                                        |
| `POST`  | `/api/v1/platform/tenants/:id/suspend`                     | `platform:tenant_suspend`      | **Yes** | Suspend active/provisioning tenant with audit reason.                                                                        |
| `POST`  | `/api/v1/platform/tenants/:id/reactivate`                  | `platform:tenant_reactivate`   | **Yes** | Reactivate suspended tenant with audit reason.                                                                               |
| `POST`  | `/api/v1/platform/tenants/:id/archive`                     | `platform:tenant_archive`      | **Yes** | Archive tenant governance record with audit reason.                                                                          |
| `POST`  | `/api/v1/platform/tenants/:id/invitations/tenant-admin`    | `platform:tenant_admin_invite` | No      | Invite an initial or additional Tenant Administrator via branded Resend email.                                               |
| `GET`   | `/api/v1/platform/administrators`                          | `platform:admin_read`          | No      | Paginated list of Platform Administrator assignments enriched with Supabase Auth email & TOTP posture.                       |
| `GET`   | `/api/v1/platform/administrators/:assignmentId`            | `platform:admin_read`          | No      | Inspect a single Platform Administrator assignment.                                                                          |
| `POST`  | `/api/v1/platform/administrators/invite`                   | `platform:admin_invite`        | **Yes** | Invite an additional `platform_super_admin` via branded Resend email.                                                        |
| `POST`  | `/api/v1/platform/administrators/:assignmentId/suspend`    | `platform:admin_suspend`       | **Yes** | Suspend an admin assignment (protected against removing the last active super admin -> `409 LAST_PLATFORM_ADMIN_PROTECTED`). |
| `POST`  | `/api/v1/platform/administrators/:assignmentId/reactivate` | `platform:admin_reactivate`    | **Yes** | Reactivate a suspended admin assignment.                                                                                     |
| `POST`  | `/api/v1/platform/administrators/:assignmentId/revoke`     | `platform:admin_revoke`        | **Yes** | Permanently revoke an admin assignment (`409 LAST_PLATFORM_ADMIN_PROTECTED` when sole active admin).                         |
| `GET`   | `/api/v1/platform/invitations`                             | `platform:invitation_read`     | No      | List platform & tenant-admin onboarding invitations with separated delivery vs acceptance states.                            |
| `POST`  | `/api/v1/platform/invitations/:id/resend`                  | `platform:invitation_resend`   | No      | Rotate invitation token hash, extend expiry, and dispatch email via Resend.                                                  |
| `POST`  | `/api/v1/platform/invitations/:id/revoke`                  | `platform:invitation_revoke`   | No      | Revoke pending invitation with audit reason.                                                                                 |
| `GET`   | `/api/v1/platform/audit-events`                            | `platform:audit_read`          | No      | Filterable immutable administrative & security audit trail (tenant document events remain isolated).                         |
| `GET`   | `/api/v1/platform/settings`                                | `platform:settings_read`       | No      | Read global quota/expiry/session defaults and non-secret email sender posture.                                               |
| `PATCH` | `/api/v1/platform/settings`                                | `platform:settings_update`     | **Yes** | Update global tenant defaults and privileged session policy parameters.                                                      |

---

## 4. Tenant Administration & Organisation Endpoints (`/api/v1/*`)

All tenant endpoints require:

1. Valid Supabase Auth JWT + active `user_profile` + active `tenant_membership` for `X-Tenant-Id`.
2. Mandatory `aal2` TOTP MFA and persistent privileged session checks (`30`m idle / `12`h max) for accounts holding any privileged tenant administration permission.
3. Explicit intra-tenant permission & scope verification (`tenant`, `company`, or `department`).
4. Endpoints marked **Step-Up** require fresh TOTP verification within `STEP_UP_MAX_AGE_MINUTES` (`403 STEP_UP_MFA_REQUIRED`).

| Method                    | Path                                                               | Purpose                                                   | Step-Up                |
| ------------------------- | ------------------------------------------------------------------ | --------------------------------------------------------- | ---------------------- |
| `GET`                     | `/api/v1/tenant/overview`                                          | Live tenant admin KPIs, quota, onboarding & activity      | No                     |
| `GET` / `PATCH`           | `/api/v1/tenant/settings`                                          | Read or update tenant settings (`settings_reviewed_at`)   | **Yes** (`PATCH`)      |
| `GET`                     | `/api/v1/tenant/onboarding`                                        | 9-milestone live onboarding checklist                     | No                     |
| `GET`                     | `/api/v1/dashboard/overview`                                       | Live tenant dashboard metrics (zero demo fallback)        | No                     |
| `GET`                     | `/api/v1/audit/events`                                             | Scope-filtered immutable tenant audit log                 | No                     |
| `GET` / `POST` / `PATCH`  | `/api/v1/companies`, `/api/v1/companies/:id`                       | Company CRUD & parent hierarchy validation                | **Yes** (mutations)    |
| `POST`                    | `/api/v1/companies/:id/{suspend\|reactivate\|archive}`             | Company lifecycle transitions                             | **Yes**                |
| `GET` / `POST` / `PATCH`  | `/api/v1/departments`, `/api/v1/departments/:id`                   | Hierarchical department CRUD                              | No                     |
| `POST`                    | `/api/v1/departments/:id/{suspend\|reactivate\|archive}`           | Department lifecycle transitions                          | **Yes**                |
| `GET` / `POST` / `PATCH`  | `/api/v1/branches`, `/api/v1/branches/:id`                         | Branch CRUD                                               | No                     |
| `POST`                    | `/api/v1/branches/:id/{suspend\|reactivate\|archive}`              | Branch lifecycle transitions                              | **Yes**                |
| `GET` / `PATCH`           | `/api/v1/memberships`, `/api/v1/memberships/:id`                   | Member directory, detail & metadata update                | **Yes** (mutations)    |
| `POST`                    | `/api/v1/memberships/:id/{suspend\|reactivate\|revoke}`            | Member lifecycle (protected by last-admin guard)          | **Yes**                |
| `POST` / `DELETE`         | `/api/v1/memberships/:id/companies` (`/:companyMembershipId`)      | Company placement assignments                             | **Yes** (mutations)    |
| `POST` / `DELETE`         | `/api/v1/memberships/:id/departments` (`/:departmentMembershipId`) | Department placement assignments                          | **Yes** (mutations)    |
| `GET`                     | `/api/v1/permissions`                                              | Dynamic permission catalogue annotated with `canDelegate` | No                     |
| `GET` / `POST` / `PATCH`  | `/api/v1/roles`, `/api/v1/roles/:id`                               | Roles listing, creation & permission matrix update        | **Yes** (mutations)    |
| `POST`                    | `/api/v1/roles/:id/duplicate`, `/api/v1/roles/:id/archive`         | Duplicate system/custom role or archive custom role       | **Yes**                |
| `GET` / `POST` / `DELETE` | `/api/v1/memberships/:id/role-assignments` (`/:assignmentId`)      | Scoped role assignments & revocation                      | **Yes** (mutations)    |
| `GET` / `POST`            | `/api/v1/invitations`                                              | List or create employee invitations via Resend            | Privileged invitations |
| `POST`                    | `/api/v1/invitations/:id/{resend\|revoke}`                         | Resend or revoke pending tenant invitation                | **Yes**                |

### Comparing permissions

`GET /api/v1/permissions` compares permissions across the workspace by default. To compare one of your own active role assignments, supply either `companyId` or `departmentId`. The server resolves a department's parent, including group departments. Supplying both parameters returns 400. An unassigned scope returns 403.

- `heldInScope` includes inherited permissions for the selected scope.
- `heldAtTenant` indicates workspace-wide authority for that permission.
- `canDelegate` indicates whether that permission falls within your delegation limit in the selected scope. Role updates still require workspace authority. Assignment checks, role restrictions and MFA still apply.

The role editor uses the checkboxes to show the role's permissions. **Above your ceiling** means the viewer lacks the permission in the displayed scope. **Cannot delegate** means the viewer holds it but cannot grant it there.
