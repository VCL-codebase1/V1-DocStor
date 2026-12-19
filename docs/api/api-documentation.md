# V1-DocStor API Documentation & OpenAPI Governance

## 1. Interactive Swagger UI & OpenAPI Specification

- **Global REST Prefix:** `/api/v1`
- **Swagger UI (non-production when `SWAGGER_ENABLED=true`):** `http://localhost:3001/api/docs`
- **Live OpenAPI JSON Endpoint:** `http://localhost:3001/api/docs-json`
- **Version-Controlled OpenAPI Snapshot:** [openapi.v1.json](./openapi.v1.json)

Regenerate the exported OpenAPI file after API contract or controller changes:

```powershell
pnpm --filter @v1-docstor/api build
pnpm --filter @v1-docstor/api openapi:export
```

---

## 2. Authentication & Security Headers

All routes except `/api/v1/health` and `/api/v1/health/ready` enforce global default-deny `JwtAuthGuard` and `RateLimitGuard`:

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
