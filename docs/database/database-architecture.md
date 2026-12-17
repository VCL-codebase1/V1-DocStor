# V1-DocStor Database Architecture

## 1. Overview & Schemas

V1-DocStor uses a shared PostgreSQL database with strict logical multi-tenant isolation across two dedicated schemas:

- **`app`:** Core business, tenant, organisation, identity, membership, invitation, and configurable RBAC tables (`19` tables).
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
| `audit` | `events`                         | Immutable security & governance audit log            | `BEFORE UPDATE OR DELETE` trigger blocks mutation                             |

## 4. Database Roles & Privilege Separation

| Role                  | Attributes                                                        | Table Ownership              | Privileges                                                                                                                                                                                           |
| --------------------- | ----------------------------------------------------------------- | ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `v1_docstor_migrator` | `LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT`             | Owns `app` & `audit` objects | Runs Drizzle migrations and dev seeding; never used by NestJS HTTP runtime                                                                                                                           |
| `v1_docstor_app`      | `LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS` | None                         | `SELECT/UPDATE` on `tenants`, `user_profiles`; `SELECT` on `permissions`, `platform_admin_assignments`; `SELECT/INSERT/UPDATE/DELETE` on tenant-owned tables; `SELECT/INSERT` ONLY on `audit.events` |

Provisioning template lives at [provision-roles.sql](../../packages/database/sql/provision-roles.sql).

## 5. Tenant Isolation & Trust Boundary

1. **Row-Level Security (`ENABLE` + `FORCE ROW LEVEL SECURITY`):** Enabled across every table in `app` and `audit.events`.
2. **Transaction-Local Context (`set_config(..., true)`):** `withTenantContext(pool, { tenantId, userId }, callback)` in `packages/database/src/context.ts` validates UUIDs, starts a transaction (`BEGIN`), executes parameterised `SELECT set_config('app.current_tenant_id', $1, true)`, and commits or rolls back before releasing pooled connections.
3. **Fail-Closed PostgreSQL Helpers:** `app.current_tenant_id()` and `app.current_user_id()` return `NULL` when missing, empty, or malformed—causing all tenant policies (`tenant_id = app.current_tenant_id()`) to deny access by default.
4. **Trust Boundary:** Custom PostgreSQL session settings are not independently authenticated credentials. NestJS guards (PROMPT-004+) must derive `tenantId` and `userId` solely from verified authentication tokens and active tenant memberships—never from raw client headers or request bodies—and must never pass raw SQL from untrusted input.
5. **Narrow Identity Bootstrap:** `app.lookup_user_profile_by_auth_id(uuid)` is a `SECURITY DEFINER` function with `SET search_path = pg_catalog, app`, `REVOKE ALL FROM PUBLIC`, and `GRANT EXECUTE ... TO v1_docstor_app` so login bootstrap can resolve a `user_profile` before tenant selection without granting blanket RLS bypass.

## 6. Secret Management & Local Development Workflow

Keep actual credentials strictly **outside OneDrive** (for example `%LOCALAPPDATA%\v1-docstor\dev.env` on Windows) and reference it via `V1_DOCSTOR_ENV_FILE`.

### Local PostgreSQL 18 Development Cluster Commands

```powershell
$env:V1_DOCSTOR_ENV_FILE = "$env:LOCALAPPDATA\v1-docstor\dev.env"
pnpm db:migrate
pnpm db:seed
pnpm test:db
```

- `db:generate` creates versioned SQL in `packages/database/drizzle/` via Drizzle Kit (`drizzle.config.ts`).
- Always inspect generated SQL before running `db:migrate`.
- `db:migrate` refuses to run automatically when `APP_ENV=production` without `ALLOW_PROD_MIGRATIONS=true`.
- `db:seed` refuses to run in `production`, seeds two independent synthetic tenants (`Meridian Holdings (Demo)` and `Helios Infrastructure Group (Demo)`), creates zero usable login passwords, and creates zero default Platform Administrator accounts.

## 7. Supabase `v1-docstor-dev` Provisioning Checklist

External cloud provisioning requires authenticated company organisation access:

1. Create Supabase development project `v1-docstor-dev` under the authorised company organisation (never a personal account).
2. Run role provisioning (`packages/database/sql/provision-roles.sql` adapted with vault-managed secrets) before running `pnpm db:migrate`.
3. Configure `DATABASE_URL` with the restricted `v1_docstor_app` Transaction Pooler (`:6543`) URI and `DATABASE_MIGRATION_URL` with the migration owner Direct (`:5432`) URI in external secret storage.
4. Keep `app` and `audit` schemas excluded from exposed Supabase Data API schemas in project API settings.

## 8. Configuration-Driven Standard & Deferred Security Decisions

- All tenant names, companies, departments, branches, settings, storage quotas, role definitions, and assignments reside in database tables. Only system permission codes (`SYSTEM_PERMISSIONS`) and generic onboarding templates (`DEFAULT_ROLE_TEMPLATES`) exist in code.
- **Open Decisions Deferred to PROMPT-004+:**
  - Explicit permission delegation workflows (`delegations` / temporary acting approvals).
  - Document confidentiality entitlement mapping (`public|internal|confidential|restricted` clearance vs role permissions).
  - Resource-level grants/denials overriding company/department scope for individual controlled documents.
