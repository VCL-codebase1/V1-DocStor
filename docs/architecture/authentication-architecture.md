# V1-DocStor Authentication, Identity & Access Control Architecture

**Phase:** PROMPT-004 (`feat/authentication-foundation`)  
**Status:** Implemented; migration `0003_auth_identity_bootstrap.sql` and one-time `pnpm admin:bootstrap` execution await project owner authorisation.

## 1. Architecture Overview

```mermaid
flowchart LR
  Browser["Next.js App Router (apps/web)"]
  Proxy["src/proxy.ts (SSR Session Refresh + Fail-Closed Redirect)"]
  Callback["/auth/callback (PKCE + sanitizeRedirectPath)"]
  SupaAuth["Supabase Auth (ES256 JWKS, Signup Disabled)"]
  NestAPI["NestJS API (/api/v1)"]
  JWT["SupabaseJwtVerifierService (jose JWKS ES256)"]
  Identity["IdentityResolutionService + RBAC Scope Evaluator"]
  DB[("PostgreSQL 17.12 (app & audit via v1_docstor_app)")]

  Browser --> Proxy
  Browser --> SupaAuth
  Browser --> Callback
  Browser -->|"Bearer JWT + X-Tenant-Id"| NestAPI
  NestAPI --> JWT
  JWT -->|"/.well-known/jwks.json"| SupaAuth
  JWT --> Identity
  Identity -->|"SECURITY DEFINER + withTenantContext RLS"| DB
```

## 2. Authentication & Session Controls

1. **Public Self-Registration & Anonymous Sign-Ins Disabled:** Accounts are provisioned exclusively via administrator invitation (`app.invitations` / `supabase.auth.admin.inviteUserByEmail`) or the restricted CLI bootstrap command.
2. **Asymmetric JWT Verification (`ES256` JWKS):** `SupabaseJwtVerifierService` (`apps/api/src/modules/auth/supabase-jwt-verifier.service.ts`) verifies bearer tokens using `jose` (`createRemoteJWKSet` + `jwtVerify`) against `${SUPABASE_URL}/auth/v1/.well-known/jwks.json`. It rejects `alg: "none"`, symmetric downgrade attacks, untrusted issuers, mismatched audiences, and expired tokens—never trusting decoded unverified claims.
3. **Next.js 16 Server Protection (`apps/web/src/proxy.ts`):** Every protected workspace, administration, MFA, workspace-selection, and platform route requires a valid `supabase.auth.getUser()` verification. Unauthenticated requests fail closed to `/login?next=<sanitized>` with `Cache-Control: private, no-store, max-age=0`.
4. **Open-Redirect Hardening:** `sanitizeRedirectPath` in `packages/contracts/src/auth.ts` validates relative redirect targets across `/auth/callback`, `/login`, `/auth/activate`, `/auth/mfa/*`, and `proxy.ts`, rejecting external origins, protocol-relative URLs (`//`), backslash variants, scheme prefixes, and control characters.
5. **Password Strength Policy:** Password setup (`/auth/activate`) and password reset (`/reset-password`) enforce `passwordPolicySchema` (`12–128` characters, uppercase, lowercase, digit, special character) alongside live client checklist feedback and non-enumerating password recovery (`/forgot-password`).

## 3. Identity Resolution & Account Lifecycle

1. **Distinct Identities (ADR-002):** Supabase Auth `sub` (`auth.users.id`) maps via `app.user_profiles.auth_user_id` to an immutable application profile (`app.user_profiles.id`).
2. **Fail-Closed Provisioning:** A valid Supabase JWT alone grants **zero** workspace access. Unknown identities (`IDENTITY_UNLINKED`), `suspended`, `deactivated`, and `pending_activation` profiles are denied access unless explicitly completing `/auth/activate` or `/auth/accept-invitation`.
3. **PostgreSQL Column Privilege Preservation (`0002` + `0003`):** Runtime `v1_docstor_app` cannot directly `INSERT` into `user_profiles` or mutate `status` / `auth_user_id` / `platform_admin_assignments`. Migration `0003_auth_identity_bootstrap.sql` introduces narrow `SECURITY DEFINER` helpers (`app.lookup_user_identity`, `app.list_user_workspaces`, `app.activate_user_profile`, `app.accept_pending_invitation`, `app.record_user_login`, `audit.record_security_event`) executable exclusively by `v1_docstor_app`.

## 4. Platform Console vs Tenant Boundary & MFA (`aal2`)

1. **Strict Role Separation:**
   - **Active Role:** `platform_super_admin` ONLY.
   - **Inactive Reserved Roles:** `platform_support_admin` and `platform_security_auditor` remain inactive until their authority boundaries are approved and explicitly fail `RequirePlatformAdmin` checks.
2. **Zero Implicit Tenant Access:** Platform administration does not create tenant memberships or grant document read/approve privileges (`X-Workspace-Scope: platform` is rejected on tenant endpoints with `403 WORKSPACE_FORBIDDEN`).
3. **Mandatory MFA Assurance:** Access to `/api/v1/platform/overview` and `/platform` requires both active `platform_super_admin` assignment and verified `aal2` MFA assurance.
4. **Intra-Tenant Scoped RBAC:** `IdentityResolutionService.evaluatePermissions` enforces active tenant membership and active scoped role assignments (`tenant`, `company`, or `department`), denying cross-tenant or cross-company privilege escalation (`403 INSUFFICIENT_PERMISSION`) and writing append-only `audit.events` entries.

## 5. Secure One-Time Platform Administrator Bootstrap (`pnpm admin:bootstrap`)

- CLI script: [bootstrap-platform-admin.ts](../../packages/database/src/bootstrap-platform-admin.ts) (never exposed via HTTP).
- Safeguards:
  1. Acquires transactional PostgreSQL advisory lock (`pg_advisory_xact_lock`) and inspects singleton table `app.platform_bootstrap_state` (`singleton_key = true`).
  2. Fails immediately once `status = 'completed'`, recording any blocked repeat attempt in `audit.events`.
  3. Supports controlled recovery via `--reconcile` strictly matching the previously started email if a partial failure occurred prior to completion.
  4. Uses Supabase Admin API (`inviteUserByEmail`) so no default password or unverified credentials ever exist in source code or logs; requires account activation + TOTP MFA enrolment before Platform Console entry.

### Pre-Execution Checklist (Project Owner Sign-Off Required)

1. Confirm rotation of `DATABASE_MIGRATION_URL` and `SUPABASE_SECRET_KEY` (previously noted in PROMPT-003A).
2. Apply additive migration `0003_auth_identity_bootstrap.sql` against development Supabase:
   ```powershell
   pnpm db:migrate
   ```
3. Run the one-time CLI bootstrap with the designated operator email (requires rotated `SUPABASE_SECRET_KEY` & `DATABASE_MIGRATION_URL` configured in `.env` / `V1_DOCSTOR_ENV_FILE`):
   ```powershell
   pnpm admin:bootstrap --email="<operator-work-email>" --display-name="<Operator Name>"
   ```
