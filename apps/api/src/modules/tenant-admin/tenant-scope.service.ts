import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  dbRecordTenantAuditEvent,
  readTenantAccess,
  groupPermissions,
  type DatabaseClient,
  type ScopedPermissionMap,
} from '@v1-docstor/database';
import type { AuthenticatedPrincipal } from '../auth/auth.types.js';
import { DatabaseService } from '../database/database.service.js';

export interface TenantScopedAuthority {
  membershipId: string;
  tenantId: string;
  actorUserId: string;
  correlationId: string;
  scoped: ScopedPermissionMap;
  departmentOwners?: ReadonlyMap<string, string | null>;
  hasTenantWideOrgRead: boolean;
  hasTenantWideMemberRead: boolean;
  authorisedCompanyIds: string[] | null; // null = unrestricted tenant-wide access
  authorisedDepartmentIds: string[] | null; // null = unrestricted tenant-wide access
}

/**
 * Translates PostgreSQL integrity, uniqueness, cycle-prevention, and safeguard errors
 * into clean, safe HTTP responses without leaking raw SQL internals.
 */
export function translateTenantDbError(error: unknown, fallbackMessage: string): never {
  const err = error as {
    code?: string;
    message?: string;
    cause?: { code?: string; message?: string };
  };
  const code = err?.code ?? err?.cause?.code;
  const combined = `${err?.message ?? ''} ${err?.cause?.message ?? ''}`;

  if (combined.includes('LAST_TENANT_ADMIN_PROTECTED')) {
    throw new ConflictException({
      code: 'LAST_TENANT_ADMIN_PROTECTED',
      message:
        'Cannot complete this operation because at least one eligible active Tenant Administrator must remain.',
    });
  }

  if (combined.includes('hierarchy cycle detected')) {
    throw new ConflictException({
      code: 'HIERARCHY_CYCLE_DETECTED',
      message: 'That parent assignment would create a circular organisational hierarchy.',
    });
  }

  if (code === '23505') {
    throw new ConflictException({
      code: 'DUPLICATE_RECORD',
      message: 'A record with that unique code or identifier already exists in this scope.',
    });
  }

  if (code === '23503') {
    throw new BadRequestException({
      code: 'INVALID_REFERENCE',
      message: 'Referenced company, department, role, or membership is invalid for this tenant.',
    });
  }

  if (code === 'P0002') {
    throw new NotFoundException({
      code: 'NOT_FOUND',
      message: fallbackMessage,
    });
  }

  if (code === '42501') {
    throw new ForbiddenException({
      code: 'INSUFFICIENT_PERMISSION',
      message: 'You are not authorised to perform this operation.',
    });
  }

  if (code === '22023' || code === '23514') {
    throw new BadRequestException({
      code: 'VALIDATION_FAILED',
      message: fallbackMessage,
    });
  }

  throw error;
}

@Injectable()
export class TenantScopeService {
  constructor(
    @Inject(DatabaseService)
    private readonly databaseService: DatabaseService,
  ) {}

  requireTenantContext(principal: AuthenticatedPrincipal): {
    tenantId: string;
    actorUserId: string;
    correlationId: string;
  } {
    if (!principal.activeTenantId || !principal.identity.userProfileId) {
      throw new ForbiddenException({
        code: 'WORKSPACE_FORBIDDEN',
        message: 'Select an authorised tenant workspace to perform this operation.',
      });
    }
    return {
      tenantId: principal.activeTenantId,
      actorUserId: principal.identity.userProfileId,
      correlationId: principal.correlationId,
    };
  }

  ensureDbConfigured(): void {
    if (!this.databaseService.isConfigured()) {
      throw new ServiceUnavailableException({
        code: 'DATABASE_NOT_CONFIGURED',
        message: 'Tenant administration database is not configured.',
      });
    }
  }

  async runInTenant<T>(
    principal: AuthenticatedPrincipal,
    fn: (db: DatabaseClient, auth: TenantScopedAuthority) => Promise<T>,
  ): Promise<T> {
    this.ensureDbConfigured();
    const { tenantId, actorUserId, correlationId } = this.requireTenantContext(principal);

    return this.databaseService.withTenantContext(
      tenantId,
      async (db) => {
        // Revalidate at the business transaction boundary, including subsequent
        // phases of uploads. Never cache authority between transactions.
        const access = await readTenantAccess(db, {
          tenantId,
          userProfileId: actorUserId,
        });

        if (!access)
          throw new ForbiddenException({
            code: 'WORKSPACE_FORBIDDEN',
            message: 'Active workspace membership required.',
          });
        const scoped = groupPermissions(access.grants);
        const hasTenantPerm = (...codes: string[]) =>
          codes.some((c) => scoped.tenantPermissions.includes(c));

        const hasTenantWideOrgRead = hasTenantPerm(
          'organisation:read',
          'organisation:manage',
          'company:create',
          'company:update',
          'company:manage_lifecycle',
          'tenant:configure',
        );
        const hasTenantWideMemberRead = hasTenantPerm(
          'membership:read',
          'membership:manage',
          'membership:suspend',
          'membership:invite',
        );

        const authorisedCompanyIds = hasTenantWideOrgRead
          ? null
          : Array.from(
              new Set([
                ...Object.keys(scoped.companyPermissions),
                ...Object.keys(scoped.departmentPermissions).map(() => ''),
              ]),
            ).filter(Boolean);

        const authorisedDepartmentIds = hasTenantWideOrgRead
          ? null
          : Object.keys(scoped.departmentPermissions);

        return fn(db, {
          membershipId: access.membershipId,
          tenantId,
          actorUserId,
          correlationId,
          scoped,
          // Only scope comparisons need the department-to-company relationship.
          get departmentOwners() {
            const owners = new Map<string, string | null>();
            for (const grant of access.grants) {
              if (grant.scopeType === 'department' && grant.departmentId)
                owners.set(grant.departmentId, grant.companyId);
            }
            return owners;
          },
          hasTenantWideOrgRead,
          hasTenantWideMemberRead,
          authorisedCompanyIds,
          authorisedDepartmentIds,
        });
      },
      actorUserId,
    );
  }

  /**
   * Strictly checks tenant-level permission ONLY — never flattens company or department
   * scoped grants into tenant-wide authority.
   */
  hasTenantPermission(auth: TenantScopedAuthority, ...requiredAny: string[]): boolean {
    return requiredAny.some((code) => auth.scoped.tenantPermissions.includes(code));
  }

  /**
   * Checks permission at tenant scope OR explicitly within the target companyId.
   * Never infers access from sibling or parent companies.
   */
  hasCompanyPermission(
    auth: TenantScopedAuthority,
    companyId: string,
    ...requiredAny: string[]
  ): boolean {
    if (this.hasTenantPermission(auth, ...requiredAny)) {
      return true;
    }
    const companyPerms = auth.scoped.companyPermissions[companyId] ?? [];
    return requiredAny.some((code) => companyPerms.includes(code));
  }

  /**
   * Checks permission at tenant scope, explicit companyId scope, or explicit departmentId scope.
   */
  hasDepartmentPermission(
    auth: TenantScopedAuthority,
    companyId: string | null,
    departmentId: string,
    ...requiredAny: string[]
  ): boolean {
    if (
      companyId
        ? this.hasCompanyPermission(auth, companyId, ...requiredAny)
        : this.hasTenantPermission(auth, ...requiredAny)
    ) {
      return true;
    }
    const deptPerms = auth.scoped.departmentPermissions[departmentId] ?? [];
    return requiredAny.some((code) => deptPerms.includes(code));
  }

  /**
   * Returns list of company IDs where the actor holds at least one of `requiredAny`,
   * or `null` if the actor holds it tenant-wide.
   */
  async reportScope(db: DatabaseClient, auth: TenantScopedAuthority) {
    const companies = this.getAuthorisedCompanyIdsFor(auth, 'report:read');
    if (companies === null) return undefined;
    const departments = Object.entries(auth.scoped.departmentPermissions)
      .filter(([, perms]) => perms.includes('report:read'))
      .map(([id]) => id);
    if (!companies.length && !departments.length)
      await this.assertTenantPermission(db, auth, 'report', null, 'report:read');
    return { companies, departments };
  }

  getAuthorisedCompanyIdsFor(
    auth: TenantScopedAuthority,
    ...requiredAny: string[]
  ): string[] | null {
    if (this.hasTenantPermission(auth, ...requiredAny)) {
      return null;
    }
    const allowed: string[] = [];
    for (const [companyId, perms] of Object.entries(auth.scoped.companyPermissions)) {
      if (requiredAny.some((code) => perms.includes(code))) {
        allowed.push(companyId);
      }
    }
    return allowed;
  }

  async assertTenantPermission(
    db: DatabaseClient,
    auth: TenantScopedAuthority,
    targetEntityType: string,
    targetEntityId: string | null,
    ...requiredAny: string[]
  ): Promise<void> {
    if (this.hasTenantPermission(auth, ...requiredAny)) {
      return;
    }
    await dbRecordTenantAuditEvent(db, {
      tenantId: auth.tenantId,
      actorUserId: auth.actorUserId,
      eventType: 'auth.tenant_permission.denied',
      targetEntityType,
      targetEntityId,
      outcome: 'denied',
      correlationId: auth.correlationId,
      metadata: { required_any: requiredAny, scope: 'tenant' },
    });
    throw new ForbiddenException({
      code: 'INSUFFICIENT_PERMISSION',
      message: 'You do not hold tenant-level authority for this operation.',
    });
  }

  async assertOwnerPermission(
    db: DatabaseClient,
    auth: TenantScopedAuthority,
    companyId: string | null | undefined,
    entity: string,
    id: string | null,
    ...permissions: string[]
  ) {
    if (companyId)
      return this.assertCompanyPermission(db, auth, companyId, entity, id, ...permissions);
    return this.assertTenantPermission(db, auth, entity, id, ...permissions);
  }

  async assertCompanyPermission(
    db: DatabaseClient,
    auth: TenantScopedAuthority,
    companyId: string,
    targetEntityType: string,
    targetEntityId: string | null,
    ...requiredAny: string[]
  ): Promise<void> {
    if (this.hasCompanyPermission(auth, companyId, ...requiredAny)) {
      return;
    }
    await dbRecordTenantAuditEvent(db, {
      tenantId: auth.tenantId,
      actorUserId: auth.actorUserId,
      eventType: 'auth.company_scope.denied',
      targetEntityType,
      targetEntityId,
      outcome: 'denied',
      correlationId: auth.correlationId,
      metadata: { required_any: requiredAny, company_id: companyId },
    });
    throw new ForbiddenException({
      code: 'SCOPE_FORBIDDEN',
      message: 'You are not authorised to access or modify this company.',
    });
  }

  /**
   * Computes the exact set of permissions the acting user is permitted to delegate
   * at a given target scope (tenant, company, or department).
   */
  getDelegablePermissionSet(
    auth: TenantScopedAuthority,
    scopeType: 'tenant' | 'company' | 'department',
    companyId?: string | null,
    departmentId?: string | null,
  ): Set<string> {
    const canDelegate =
      scopeType === 'tenant'
        ? this.hasTenantPermission(auth, 'rbac:delegate', 'rbac:manage')
        : scopeType === 'company' && companyId
          ? this.hasCompanyPermission(
              auth,
              companyId,
              'rbac:delegate',
              'rbac:manage',
              'rbac:role_assign',
            )
          : scopeType === 'department' && !companyId && departmentId
            ? this.hasTenantPermission(auth, 'rbac:manage', 'rbac:delegate', 'rbac:role_assign')
            : scopeType === 'department' && companyId && departmentId
              ? this.hasDepartmentPermission(
                  auth,
                  companyId,
                  departmentId,
                  'rbac:delegate',
                  'rbac:manage',
                  'rbac:role_assign',
                )
              : false;

    if (!canDelegate) {
      return new Set();
    }

    const held = new Set<string>(auth.scoped.tenantPermissions);
    if (scopeType === 'company' && companyId) {
      for (const p of auth.scoped.companyPermissions[companyId] ?? []) {
        held.add(p);
      }
    } else if (scopeType === 'department' && companyId && departmentId) {
      for (const p of auth.scoped.companyPermissions[companyId] ?? []) {
        held.add(p);
      }
      for (const p of auth.scoped.departmentPermissions[departmentId] ?? []) {
        held.add(p);
      }
    }
    return held;
  }

  async assertDelegationCeiling(
    db: DatabaseClient,
    auth: TenantScopedAuthority,
    params: {
      scopeType: 'tenant' | 'company' | 'department';
      companyId?: string | null;
      departmentId?: string | null;
      permissionCodes: string[];
      delegableCatalog: Map<string, { isDelegable: boolean }>;
      targetEntityType: string;
      targetEntityId: string | null;
    },
  ): Promise<void> {
    const uniquePerms = Array.from(new Set(params.permissionCodes));
    const heldAtOrAbove = this.getDelegablePermissionSet(
      auth,
      params.scopeType,
      params.companyId,
      params.departmentId,
    );

    const violations: string[] = [];
    for (const perm of uniquePerms) {
      if (perm.startsWith('platform:')) {
        violations.push(perm);
        continue;
      }
      const catalogEntry = params.delegableCatalog.get(perm);
      if (!catalogEntry || !catalogEntry.isDelegable || !heldAtOrAbove.has(perm)) {
        violations.push(perm);
      }
    }

    if (violations.length > 0) {
      await dbRecordTenantAuditEvent(db, {
        tenantId: auth.tenantId,
        actorUserId: auth.actorUserId,
        eventType: 'rbac.escalation.delegation_ceiling_denied',
        targetEntityType: params.targetEntityType,
        targetEntityId: params.targetEntityId,
        outcome: 'denied',
        correlationId: auth.correlationId,
        metadata: {
          scope_type: params.scopeType,
          company_id: params.companyId ?? null,
          department_id: params.departmentId ?? null,
          rejected_permissions: violations,
        },
      });
      throw new ForbiddenException({
        code: 'DELEGATION_CEILING_EXCEEDED',
        message:
          'You cannot grant or assign permissions that exceed your own delegation authority in this scope.',
      });
    }
  }
}
