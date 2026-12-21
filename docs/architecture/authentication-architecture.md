# V1-DocStor Authentication, Identity & Access Control Architecture

**Phase:** PROMPT-004 & PROMPT-004A (`feat/authentication-foundation`)  
**Status:** Migrations `0003` & `0004` applied and verified on Supabase dev (`v1-docstor-dev`); actual one-time `pnpm admin:bootstrap` execution awaits explicit project owner authorisation.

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
3. **PostgreSQL Column Privilege Preservation (`0002` + `0003` + `0004`):** Runtime `v1_docstor_app` cannot directly `INSERT` into `user_profiles`, read/write `platform_bootstrap_state`, or mutate `status` / `auth_user_id` / `platform_admin_assignments`. Migrations `0003_auth_identity_bootstrap.sql` and `0004_auth_function_qualification.sql` introduce narrow `SECURITY DEFINER` helpers (`app.lookup_user_identity`, `app.list_user_workspaces`, `app.activate_user_profile`, `app.accept_pending_invitation`, `app.record_user_login`, `app.get_platform_bootstrap_status`, `audit.record_security_event`) executable exclusively by `v1_docstor_app`.
4. **Database vs Application Trust Boundary:** `SECURITY DEFINER` functions enforce invariant guards (`suspended`/`deactivated` blocks, invitation email/expiry/replay checks, `audit.record_security_event` actor validation), **not** independent end-user authentication. The NestJS API (`SupabaseJwtVerifierService` + `JwtAuthGuard`) remains the trusted runtime boundary deriving `sub` and `email` strictly from cryptographically verified `ES256` JWTs before calling database functions as `v1_docstor_app`.

## 3A. Session Lifecycle, Logout & Token Lifetime Behaviour

- **SSR Cookie Refresh & Fail-Closed Protection:** `apps/web/src/proxy.ts` calls `supabase.auth.getUser()` on every protected route request, refreshing cookies securely and applying `Cache-Control: private, no-store, max-age=0`.
- **Sign-Out Semantics:** Signing out records `auth.logout.completed` via `POST /api/v1/auth/logout-audit` and calls `supabase.auth.signOut()`, which clears local SSR cookies and revokes the user's Supabase refresh session.
- **Residual Access-Token Window:** Previously minted Supabase access JWTs remain cryptographically valid until `exp` (Supabase Auth default access token TTL; no distributed token blocklist yet in MVP). Immediate lockouts for `suspended` or `deactivated` accounts are still enforced per-request because `JwtAuthGuard` resolves `app.user_profiles.status` on every API call.
- **Idle & Maximum Session Lifetimes:** Tenant `app.tenant_settings` defines `session_timeout_minutes` (`15..1440`, default `480`). Enforcing provider-side idle/maximum session caps requires Supabase Auth Enterprise/Pro timebox configuration before production GA.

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

### Supabase Dashboard & Dev Mailer Configuration

Before running `pnpm admin:bootstrap`, confirm in the Supabase Dashboard (`Authentication -> URL Configuration` and `MFA`):

1. **Site URL:** `http://localhost:3000`
2. **Additional Redirect URLs:**
   - `http://localhost:3000/auth/callback`
   - `http://localhost:3000/auth/activate`
   - `http://localhost:3000/reset-password`
3. **MFA:** Ensure TOTP App Authenticator MFA is enabled under `Authentication -> Multi-Factor Authentication`.
4. **Dev Mailer Note:** Supabase's built-in development email service is rate-limited (`~2 emails/hour`) until custom SMTP (`Resend`) is connected in a later phase.

### Bootstrap Execution Checklist (Project Owner Authorisation Required)

1. Confirm rotation of `DATABASE_MIGRATION_URL` and `SUPABASE_SECRET_KEY` (from PROMPT-003A).
2. Confirm migrations `0000`–`0004` are already applied on `v1-docstor-dev` (verified in PROMPT-004A).
3. Run the one-time CLI bootstrap with the designated operator email (never committed or logged):
   ```powershell
   pnpm admin:bootstrap --email="<operator-work-email>" --display-name="<Operator Name>"
   ```

## 6. Privileged Platform Console Sessions & Branded Invitation Flows (PROMPT-005)

- **Granular Platform Permissions:** Active `platform_super_admin` operators hold 19 explicit `platform:*` codes checked via `@RequirePlatformPermissions(...)` inside `JwtAuthGuard`. Reserved roles (`platform_support_admin`, `platform_security_auditor`) resolve to zero permissions.
- **Session Lifetime & Idle Timeout:** Platform Console requests enforce `PRIVILEGED_SESSION_MAX_HOURS` (default `12`h from token `iat`) and server-side activity idle tracking via `PRIVILEGED_SESSION_IDLE_MINUTES` (default `30`m -> `401 SESSION_IDLE_EXPIRED`).
- **Step-Up Verification:** Sensitive mutations (admin invitations, admin/tenant lifecycle changes, global platform settings updates) require `@RequireStepUp()` checking that `amr` TOTP timestamp (`mfaVerifiedAt`) falls within `STEP_UP_MAX_AGE_MINUTES` (default `15`m -> `403 STEP_UP_MFA_REQUIRED`). The frontend catches `STEP_UP_MFA_REQUIRED` and presents an inline TOTP verification modal (`StepUpMfaModal`) without discarding wizard state.
- **Console Invitation Onboarding:** Platform Super Administrators and Tenant Administrators onboard via `/auth/callback?next=/auth/activate&invitation=<uuid>&scope=<platform|tenant>` and `POST /api/v1/auth/accept-invitation` (`scope: 'platform' | 'tenant' | 'auto'`), setting their own private password and completing mandatory TOTP MFA enrolment.

## 7. Privileged Tenant Admin Sessions & Step-Up Enforcement (PROMPT-006)

- **Mandatory Privileged Tenant MFA:** Any tenant member holding a permission in `PRIVILEGED_TENANT_ADMIN_PERMISSIONS` must authenticate at `aal2` regardless of whether tenant-wide `mfa_required` is toggled off.
- **Persistent Privileged Tenant Sessions:** `app._assert_privileged_session_actor` (migration `0007`) extends `app.privileged_sessions` tracking (`30`m idle / `12`h max lifetime) to active privileged Tenant Administrators as well as Platform Super Administrators. Logout revokes tracked privileged sessions on `POST /api/v1/auth/logout-audit`.
- **Tenant `@RequireStepUp()` Mutations:** Sensitive tenant settings, lifecycle transitions, role mutations, role assignments, and employee invitations enforce fresh TOTP confirmation within `STEP_UP_MAX_AGE_MINUTES` (`403 STEP_UP_MFA_REQUIRED`).
