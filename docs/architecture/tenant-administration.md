# Tenant Administration Architecture

## 1. Multi-Tenant Hierarchy

V1-DocStor maintains strict separation across five organisational levels:

```text
Platform Administration (app.platform_admin_assignments)
  └── Tenant (app.tenants, app.tenant_settings, app.tenant_storage_usage)
        └── Companies (app.companies — optional parent_company_id hierarchy)
              ├── Departments (app.departments — optional parent_department_id hierarchy)
              └── Branches (app.branches)
        └── Memberships & Scoped Roles
              ├── app.tenant_memberships
              ├── app.company_memberships
              ├── app.department_memberships
              └── app.role_assignments
```

Platform Administrators do not hold implicit tenant memberships or document access. Every tenant API route runs inside a transaction-scoped PostgreSQL context (`app.current_tenant_id`, `app.current_user_id`) under the restricted `v1_docstor_app` runtime role (`NOBYPASSRLS`).

## 2. Frontend Routes (Next.js App Router)

All routes live under `apps/web/src/app/(workspace)/` and delegate UI & logic to modular components under `apps/web/src/components/tenant/`:

| Route                                        | Component                             | Purpose                                                        |
| -------------------------------------------- | ------------------------------------- | -------------------------------------------------------------- |
| `/dashboard`                                 | `DashboardView`                       | Live tenant dashboard with zero demo fallback for real tenants |
| `/organisation`, `/organisation/companies`   | `CompaniesView`                       | Company directory, creation, hierarchy, lifecycle              |
| `/organisation/companies/[companyId]`        | `CompanyDetailView`                   | Single company metadata, departments, branches                 |
| `/organisation/departments`                  | `DepartmentsView`                     | Hierarchical departments management                            |
| `/organisation/branches`                     | `BranchesView`                        | Operational branches and locations                             |
| `/administration`                            | `TenantAdminOverviewView`             | KPIs, 9-milestone onboarding checklist, quota, activity        |
| `/administration/users`                      | `UsersDirectoryView`                  | Member directory, filters, invitation trigger                  |
| `/administration/users/[membershipId]`       | `UserMembershipDetailView`            | Metadata, org placements, scoped roles, lifecycle              |
| `/administration/roles`                      | `RolesDirectoryView`                  | System templates & custom roles directory                      |
| `/administration/roles/[roleId]`             | `RoleEditorView` + `PermissionMatrix` | Dynamic permission matrix with delegation locks                |
| `/administration/invitations`                | `TenantInvitationsView`               | 5-step wizard, delivery status, resend, revoke                 |
| `/administration/audit`, `/governance/audit` | `TenantAuditView`                     | Immutable scope-filtered audit log viewer                      |
| `/settings`                                  | `TenantSettingsView`                  | Platform-controlled read-only vs tenant-controlled settings    |

## 3. Navigation & Configuration-Driven Principle

Sidebar navigation (`apps/web/src/components/layout/sidebar-panel.tsx`) filters links dynamically using `requiredAnyPermissions` from the authenticated user context and hides empty groups. Company switcher entries populate from live `authorisedCompanies` returned by `IdentityResolutionService`. No VCGL company names, departments, users, or demo metrics are hardcoded in production code paths.

## 4. Onboarding Checklist (9 Milestones)

`GET /api/v1/tenant/onboarding` uses the initial checklist below until the first verified completion:

1. `admin_activated` — initial tenant administrator activated.
2. `settings_reviewed` — `app.tenant_settings.settings_reviewed_at` populated.
3. `first_company_created` — at least one active company exists.
4. `first_department_created` — at least one active department exists.
5. `structure_configured` — active branches or nested departments exist.
6. `roles_reviewed` — custom role created or role assignments reviewed.
7. `first_employee_invited` — at least one tenant invitation issued.
8. `employee_activated` — at least one additional active member joined.
9. `document_library_setup` — honestly marked `upcoming` until PROMPT-007.

## 5. Email Delivery & Honest Status Separation

Tenant employee invitations dispatch branded HTML emails via Resend (`docstor-security@vethancon.com`) outside the database transaction. Existing Supabase Auth identities are safely reconciled without resetting passwords. Delivery status (`sent`, `failed`, `not_configured`, `reconciled_existing_user`) is persisted independently from invitation acceptance status (`pending`, `accepted`, `expired`, `revoked`).

## Operational workspace (PROMPT-008)

Migration 0011 follows 0010. The dashboard, administration overview and Settings use the same nine milestones. A tenant-level administrator with `tenant:configure` evaluates them from one database snapshot. On the first successful evaluation, the database records a version 1 snapshot and its actual observation time in `workspace_setup`. No earlier date is inferred. Concurrent inserts converge on one record. Subsequent administrative changes cannot reopen it. PATCH `/tenant/onboarding/dismiss` records only the acting membership. Settings > Workspace Setup retains the snapshot and links.

The existing 58 permission codes remain. The migration enables `report:read` and ensures the system tenant administrator template holds it. No custom assignments change. A pre-existing assignment can now open reports within existing resource authority. Report mode on the dashboard and document register intersects company or department report permissions with document visibility. Department-only report scopes receive no company-wide organisation or storage totals.

Organisation summaries count active entities, active tenant memberships and unexpired pending invitations. The dashboard company headline is non-archived with active shown separately. Tenant accounting requires tenant-level `tenant:read` or `tenant:configure`. Byte values are decimal strings. Available capacity is quota less used and reserved, floored at zero. Utilisation includes reservations. Warnings start at 80%, critical at 95%. There are no simulated storage histories.

The tenant audit list filters actor name, event prefix, exact action, resource, outcome, company UUID and timestamps before counting and paging. Events tied to documents require current document visibility. Unresolvable document events are omitted. Administrative previews omit document events. Operational activity uses a successful event allowlist, omits actor identities and includes folder/library activity for tenant-wide library readers. API projections withhold raw metadata and state snapshots. Immutable event storage is unchanged.
