# V1-DocStor Database Architecture

## 1. Overview & Schemas

V1-DocStor uses a shared PostgreSQL database with strict logical multi-tenant isolation across two dedicated schemas:

- **`app`:** Core business, tenant, organisation, identity, membership, invitation, platform bootstrap state, and configurable RBAC tables (`20` tables).
- **`audit`:** Append-only immutable audit trail (`audit.events`).

Supabase-managed `auth` and `storage` schemas remain provider-managed. Sensitive `app` and `audit` tables are revoked from `PUBLIC` and never exposed via `public` schema or unrestricted Data API access.

## 2. Entity Relationship Diagram

```mermaid
erDiagram
  tenants ||--|| tenant_settings : configures
  tenants ||--|| tenant_storage_usage : tracks
  tenants ||--o{ companies : owns
  tenants ||--o{ roles : defines
  tenants ||--o{ invitations : issues
  tenants ||--o{ tenant_memberships : scopes
  tenants ||--o{ audit_events : logs

  companies ||--o| companies : parent_of
  companies ||--|| company_settings : configures
  companies ||--o{ departments : contains
  companies ||--o{ branches : locates
  companies ||--o{ company_memberships : assigns

  departments ||--o| departments : parent_of
  departments ||--o{ department_memberships : assigns

  user_profiles ||--o{ platform_admin_assignments : holds
  user_profiles ||--o{ tenant_memberships : participates
  user_profiles ||--o{ audit_events : acts_in

  tenant_memberships ||--o{ company_memberships : scopes
  tenant_memberships ||--o{ role_assignments : receives
  company_memberships ||--o{ department_memberships : scopes

  roles ||--o{ role_permissions : grants
  permissions ||--o{ role_permissions : catalogued_in
  roles ||--o{ role_assignments : assigned_via

  invitations ||--o{ invitation_company_assignments : targets
  invitations ||--o{ invitation_role_assignments : preassigns
```

## 3. Tables Summary

| Schema  | Table                            | Purpose                                              | Key Integrity Controls                                                        |
| ------- | -------------------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------- |
| `app`   | `tenants`                        | Customer organisations / corporate groups            | Slug regex, lifecycle status check, version >= 1                              |
| `app`   | `tenant_settings`                | Branding, session timeout, MFA & review defaults     | Unique per tenant, session timeout `15..1440` min                             |
| `app`   | `tenant_storage_usage`           | Quota & byte accounting (`bigint`)                   | Non-negative checks (`>= 0`), version >= 1                                    |
| `app`   | `companies`                      | Legal entities & nested subsidiaries                 | `UNIQUE (tenant_id, id)`, same-tenant parent FK, advisory-lock cycle trigger  |
| `app`   | `company_settings`               | Permitted company overrides (non-security)           | Composite FK `(tenant_id, company_id)`                                        |
| `app`   | `departments`                    | Organisational units within a company                | Composite FK `(tenant_id, company_id)`, same-company parent FK, cycle trigger |
| `app`   | `branches`                       | Physical/operating locations                         | Composite FK `(tenant_id, company_id)`, unique code per company               |
| `app`   | `user_profiles`                  | Permanent app user linked to Supabase `auth_user_id` | Unique `auth_user_id`, zero password columns                                  |
| `app`   | `platform_admin_assignments`     | Separate platform operator authority                 | Partial unique active role, never creates tenant membership                   |
| `app`   | `tenant_memberships`             | User membership within one tenant                    | `UNIQUE (tenant_id, user_profile_id)`, status lifecycle                       |
| `app`   | `company_memberships`            | Tenant member's company assignment(s)                | Same-tenant composite FKs, single active `is_primary`                         |
| `app`   | `department_memberships`         | Company member's department assignment(s)            | Composite FKs enforcing matching tenant + company                             |
| `app`   | `permissions`                    | System-controlled permission catalogue               | Code format `module:action`, read-only to runtime role                        |
| `app`   | `roles`                          | Tenant-configurable role templates/definitions       | `UNIQUE (tenant_id, code)`, `is_system_template`                              |
| `app`   | `role_permissions`               | Role-to-permission links                             | Composite FK `(tenant_id, role_id)`                                           |
| `app`   | `role_assignments`               | Tenant / company / department scoped assignments     | 3-way `scope_type` CHECK, same-tenant composite FKs                           |
| `app`   | `invitations`                    | Invitation-only onboarding records                   | SHA-256 `token_hash` only, normalised lowercase email                         |
| `app`   | `invitation_company_assignments` | Pre-assigned company & department targets            | Same-tenant composite FKs                                                     |
| `app`   | `invitation_role_assignments`    | Pre-assigned scoped roles                            | Same-tenant composite FKs + 3-way scope CHECK                                 |
| `app`   | `platform_bootstrap_state`       | Singleton Platform Admin bootstrap lock/state        | `singleton_key = true` constraint, RLS-locked from runtime & Data API roles   |
| `audit` | `events`                         | Immutable security & governance audit log            | `BEFORE UPDATE OR DELETE` trigger blocks mutation                             |

## 4. Database Roles & Privilege Separation

| Role                                                                 | Attributes                                                        | Table Ownership              | Privileges                                                                                                                                                                                                                                                                                                                                                                 |
| -------------------------------------------------------------------- | ----------------------------------------------------------------- | ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Migration owner (`postgres` in dev Supabase / `v1_docstor_migrator`) | Non-superuser owner (`rolbypassrls: true` in Supabase)            | Owns `app` & `audit` objects | Runs Drizzle migrations and dev seeds; never used as NestJS HTTP runtime `DATABASE_URL`                                                                                                                                                                                                                                                                                    |
| `v1_docstor_app`                                                     | `LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS` | None                         | `SELECT/UPDATE` on `tenants`; `SELECT` + column-scoped `UPDATE (display_name, first_name, last_name, avatar_reference, locale, timezone, updated_at)` on `user_profiles`; `SELECT` only on `permissions`, `platform_admin_assignments`; `SELECT/INSERT/UPDATE/DELETE` on tenant-owned tables; `SELECT/INSERT` ONLY on `audit.events` with actor anti-impersonation `CHECK` |

Provisioning template lives at [provision-roles.sql](../../packages/database/sql/provision-roles.sql).

## 5. Tenant Isolation & Trust Boundary

1. **Row-Level Security (`ENABLE` + `FORCE ROW LEVEL SECURITY`):** Enabled and forced across all `21` tables (`20` in `app`, `audit.events`).
2. **Transaction-Local Context (`set_config(..., true)`):** `withTenantContext(pool, { tenantId, userId }, callback)` in `packages/database/src/context.ts` validates UUIDs, starts a transaction (`BEGIN`), executes parameterised `SELECT set_config('app.current_tenant_id', $1, true)`, and commits or rolls back before releasing pooled connections—verified compatible with Supabase Supavisor Transaction Pooler (`:6543`).
3. **Fail-Closed PostgreSQL Helpers:** `app.current_tenant_id()` and `app.current_user_id()` return `NULL` when missing, empty, or malformed—causing all tenant policies (`tenant_id = app.current_tenant_id()`) to deny access by default.
4. **Trust Boundary (Database vs Application RBAC):** PostgreSQL RLS guarantees **cross-tenant isolation** and **anti-escalation protections** (immutability of `audit.events`, actor check on `audit.events` inserts, column-scoped `user_profiles` updates, read-only `platform_admin_assignments` and `permissions`). Custom session settings are not self-authenticating credentials, and tenant-level RLS does **not** enforce intra-tenant permissions or company/department role boundaries—NestJS JWT + RBAC guards (PROMPT-004+) must derive `tenantId` and `userId` from verified tokens/memberships and enforce resource/action permissions.
5. **Data API Isolation:** Migrations `0001` and `0002` explicitly `REVOKE ALL` on `app` and `audit` schemas, tables, sequences, and functions from `PUBLIC`, `anon`, `authenticated`, and `authenticator`. PostgREST rejects `/rest/v1/*` profile headers for `app` and `audit` (`HTTP 406 PGRST106`), while `has_schema_privilege(..., 'USAGE')` evaluates `false` for all Supabase Data API roles.
6. **Narrow Identity Bootstrap:** `app.lookup_user_profile_by_auth_id(uuid)` is a `SECURITY DEFINER` function with `SET search_path = pg_catalog, app`, `REVOKE ALL FROM PUBLIC`, and `GRANT EXECUTE ... TO v1_docstor_app` so login bootstrap can resolve a `user_profile` before tenant selection without granting blanket RLS bypass.

## 6. Secret Management & Development Environment

- Under approved development exception **ADR-008**, real local development credentials are kept in gitignored root `.env` and `%LOCALAPPDATA%\v1-docstor\supabase-dev.env` (`V1_DOCSTOR_ENV_FILE`), while `.env.example` contains placeholders only. This exception must be reviewed and replaced with managed secret vaults + key/password rotation before staging or production deployment.
- **Verified Supabase Development Target:** `aws-0-eu-north-1.pooler.supabase.com` (PostgreSQL `17.12`, TLS `on`, Supavisor Transaction Pooler `:6543` for restricted `v1_docstor_app`, Session Pooler `:5432` for `DATABASE_MIGRATION_URL`). Migrations `0000` through `0005` (`6` migrations total, `23` tables across `app` + `audit`) are applied and verified against live Supabase dev.
- **Applied Authentication Migrations (`0003` & `0004`):** Migration `0003_auth_identity_bootstrap.sql` (plus additive `0004_auth_function_qualification.sql` fixing PL/pgSQL `#variable_conflict use_column` output ambiguity) adds singleton `app.platform_bootstrap_state` (RLS-locked to migration owner only) and `7` `SECURITY DEFINER` helpers (`app.lookup_user_identity`, `app.list_user_workspaces`, `app.activate_user_profile`, `app.accept_pending_invitation`, `app.record_user_login`, `app.get_platform_bootstrap_status`, `audit.record_security_event`) owned by `postgres` with safe `search_path` and `EXECUTE` granted exclusively to `v1_docstor_app`.
- **Applied Platform Console Migration (`0005`):** `0005_platform_admin_console.sql` introduces `app.platform_invitations` and `app.platform_settings`, extends `app.invitations` with delivery status tracking (`delivery_status`, `delivery_provider_ref`, `delivery_error`, `delivery_attempts`, `last_delivery_attempt_at`), adds a partial unique index `invitations_pending_tenant_email_uq`, revokes Data API/runtime direct access, and adds `19` narrowly scoped `SECURITY DEFINER` platform functions (plus internal `_assert_platform_super_admin`) using fixed `search_path = pg_catalog, app, audit` and `pg_advisory_xact_lock(947261005)` to prevent concurrent removal of the last active `platform_super_admin`.
- **Applied Privileged Session Tracking Migration (`0006`):** `0006_privileged_session_tracking.sql` adds `app.privileged_sessions` to persist server-side idle (`30`m) and maximum lifetime (`12`h) tracking for privileged sessions across restarts.
- **Applied Tenant Administration & Dynamic RBAC Migration (`0007` & `0008`):** `0007_tenant_administration_rbac.sql` expands `app.permissions` from `19` to `37` system codes (adding `action_group`, `is_delegable`, `module_available`, `supported_scopes`), adds `allowed_scopes` to `app.roles`, `description` and `'suspended'` status to `app.companies`, `invitation_expiry_hours` and `settings_reviewed_at` to `app.tenant_settings`, and `expires_at` to `app.invitation_role_assignments`. Backfills `company_admin` system template, `dashboard:read`, and all `37` permissions on `tenant_admin`. Introduces `SECURITY DEFINER` `app.assert_tenant_has_remaining_admin` (advisory lock `tenant_admin_guard:<tenant_id>` counting distinct active eligible admins), `app._assert_privileged_session_actor` (extending `touch_privileged_session` / `revoke_privileged_session` to active privileged tenant admins), and upgraded `app.accept_pending_invitation` (revalidating issuer authority and target org/role status). Additive migration `0008_fix_accept_invitation_qualification.sql` adds `#variable_conflict use_column` to `app.accept_pending_invitation` to resolve `tenant_id` / `user_profile_id` PL/pgSQL output-parameter ambiguity.

```powershell
pnpm db:migrate
pnpm db:seed
pnpm test:db
```

- `db:generate` creates versioned SQL in `packages/database/drizzle/` via Drizzle Kit (`drizzle.config.ts`).
- `db:migrate` refuses to run automatically when `APP_ENV=production` without `ALLOW_PROD_MIGRATIONS=true`.
- `db:seed` refuses to run in `production`, idempotently seeds `19` permissions and two synthetic tenants (`Meridian Holdings (Demo)` and `Helios Infrastructure Group (Demo)`), creates zero usable login passwords, and creates zero Platform Administrator accounts.

## 7. Supabase Authentication & Configuration-Driven Standard

- **Supabase Auth Settings Verified:** Public self-registration disabled (`disable_signup: true`), anonymous sign-ins disabled (`anonymous_users: false`), and email authentication enabled (`email: true`) to support administrator-led invitations in PROMPT-004.
- All tenant names, companies, departments, branches, settings, storage quotas, role definitions, and assignments reside in database tables. Only system permission codes (`SYSTEM_PERMISSIONS`), generic onboarding templates (`DEFAULT_ROLE_TEMPLATES`), and database invariants exist in code.
- Open security & authorisation decisions are tracked in [decision-register.md](../architecture/decision-register.md) (`OPEN-001` through `OPEN-006`).
