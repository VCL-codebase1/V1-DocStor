# RBAC, Scope Enforcement & Delegation Architecture

## 1. Permission Catalogue (37 System Codes)

V1-DocStor stores authoritative system permissions in `app.permissions` (`packages/database/src/permissions-catalogue.ts`), seeded via migration `0007_tenant_administration_rbac.sql`.

Each permission carries governance metadata:

- `module` and `action_group`: used to group the dynamic Permission Matrix UI (`/administration/roles/[roleId]`).
- `is_privileged`: triggers mandatory `aal2` TOTP MFA and persistent privileged session tracking (`app.privileged_sessions`) for any actor holding it, regardless of whether tenant-wide `mfa_required` is enabled.
- `is_delegable`: distinguishes permissions delegable through Tenant Administration.
- `module_available`: honestly labels upcoming PROMPT-007 document management permissions in the UI.
- `supported_scopes`: allowed assignment scopes (`tenant`, `company`, `department`).

## 2. System Role Templates vs Custom Roles

Six system templates are provisioned atomically per tenant:

1. `tenant_admin` — holds all 37 permissions at `tenant` scope.
2. `company_admin` — scoped company & department administration.
3. `company_manager` — operational oversight and reporting.
4. `document_controller` — controlled document lifecycle (ready for PROMPT-007).
5. `standard_contributor` — baseline authoring and workspace access.
6. `read_only_auditor` — read-only inspection and audit review.

System templates carry `is_system_template = true` and cannot be edited or archived directly (`403 SYSTEM_ROLE_PROTECTED`). Tenants duplicate a template or create a custom role to tailor permissions.

## 3. Scope Hierarchy & Strict Evaluation

Roles are assigned at exactly one explicit scope (`app.role_assignments`):

- `tenant`: `company_id IS NULL AND department_id IS NULL`.
- `company`: `company_id IS NOT NULL AND department_id IS NULL`.
- `department`: `company_id IS NOT NULL AND department_id IS NOT NULL`.

`evaluateScopedPermissions` verifies tenant isolation (`app.current_tenant_id()`) and restricts company/department actors strictly to their assigned entities. `strictTenantScope` ensures tenant-wide operations reject company-only or department-only holders.

## 4. Delegation Ceiling & Anti-Escalation

`TenantScopeService` enforces:

1. **Delegation ceiling (`403 DELEGATION_CEILING_EXCEEDED`):** An actor cannot create, update, duplicate, or assign a role containing permissions they do not personally hold.
2. **Scope ceiling (`403 SCOPE_FORBIDDEN`):** An actor cannot grant a role at a broader scope than their own active assignment (e.g., a company admin cannot assign a tenant-scoped role).
3. **Self-elevation prevention (`403 SELF_ELEVATION_DENIED`):** An actor cannot modify permissions on a role they hold or assign new roles to their own membership to gain additional privileges.
4. **Indirect edit escalation prevention:** Editing a custom role checks both the added and removed permissions against the actor's ceiling.
5. **Issuer revalidation on invitation acceptance:** `app.accept_pending_invitation` re-checks that the issuing administrator and target company/department/role remain active when the invitee accepts the link.

## 5. Last Eligible Tenant Administrator Protection

`app.assert_tenant_has_remaining_admin(p_tenant_id, ...)` runs under a transaction-scoped advisory lock (`hashtextextended('tenant_admin_guard:' || p_tenant_id::text, 0)`), counts distinct **active eligible user profiles** holding effective privileged tenant administration permissions, and throws `LAST_TENANT_ADMIN_PROTECTED` (`409 Conflict`) if suspending, revoking, or modifying a membership/role assignment would leave zero active Tenant Administrators.
