import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { checkInvitationConflict, emailUnavailable } from '../auth/invitation-email.js';
import { ConfigService } from '@nestjs/config';
import {
  hasPrivilegedTenantAdminPermission,
  type CreateTenantInvitationInput,
  type EmailDeliveryStatus,
  type PaginatedResponse,
  type RoleScopeType,
  type TenantInvitationItem,
  type TenantInvitationListQuery,
  type TenantMembershipType,
} from '@v1-docstor/contracts';
import {
  and,
  companies,
  dbGetTenantSettings,
  dbInvitationEmailAvailable,
  dbListPermissionsCatalogue,
  dbRecordTenantAuditEvent,
  departments,
  eq,
  inArray,
  invitationCompanyAssignments,
  invitationRoleAssignments,
  invitations,
  rolePermissions,
  roles,
  sql,
  sqlUuidArray,
} from '@v1-docstor/database';
import { createHash, randomBytes } from 'node:crypto';
import type { ApiEnv } from '../../config/env.schema.js';
import type { AuthenticatedPrincipal } from '../auth/auth.types.js';
import { EmailService } from '../email/email.service.js';
import { renderWorkspaceInvitationEmail } from '../email/email-templates.js';
import { SupabaseAdminService } from '../platform/supabase-admin.service.js';
import { TenantScopeService, translateTenantDbError } from './tenant-scope.service.js';

@Injectable()
export class TenantInvitationsService {
  constructor(
    @Inject(ConfigService)
    private readonly configService: ConfigService<ApiEnv, true>,
    @Inject(TenantScopeService)
    private readonly scope: TenantScopeService,
    @Inject(SupabaseAdminService)
    private readonly supabaseAdmin: SupabaseAdminService,
    @Inject(EmailService)
    private readonly emailService: EmailService,
  ) {}

  private buildTokenHash(): string {
    return createHash('sha256').update(randomBytes(32).toString('hex')).digest('hex');
  }

  private async dispatchBrandedInvitation(params: {
    resend?: boolean;
    invitationId: string;
    tenantId: string;
    tenantName: string;
    email: string;
    displayName: string;
    roleLabel: string;
    expiresHours: number;
  }): Promise<{
    deliveryStatus: EmailDeliveryStatus;
    deliveryError: string | null;
    providerRef: string | null;
  }> {
    if (!this.emailService.isConfigured() || !this.supabaseAdmin.isConfigured()) {
      return {
        deliveryStatus: 'not_configured',
        deliveryError: 'Email provider or Supabase admin credentials are not configured.',
        providerRef: null,
      };
    }

    const appBaseUrl = this.configService.get('APP_BASE_URL', { infer: true }).replace(/\/$/, '');
    const nextPath = `/auth/activate?invitation=${encodeURIComponent(params.invitationId)}&scope=tenant`;
    const redirectTo = `${appBaseUrl}/auth/callback?next=${encodeURIComponent(nextPath)}`;

    const existingUser = params.resend
      ? await this.supabaseAdmin.findUserByEmail(params.email)
      : null;
    if (existingUser?.isConfirmed) {
      return {
        deliveryStatus: 'failed',
        deliveryError: 'This email is already associated with an account.',
        providerRef: null,
      };
    }
    let actionUrl: string | null = null;
    const linkResult = await this.supabaseAdmin.generateInviteLink({
      email: params.email,
      redirectTo,
      existingUnconfirmed: Boolean(existingUser),
      metadata: {
        display_name: params.displayName,
        tenant_id: params.tenantId,
        invitation_id: params.invitationId,
      },
    });
    if (linkResult.hashedToken) {
      const otpType = linkResult.verificationType ?? (existingUser ? 'magiclink' : 'invite');
      actionUrl = `${appBaseUrl}/auth/activate?token_hash=${encodeURIComponent(linkResult.hashedToken)}&type=${otpType}&invitation=${encodeURIComponent(params.invitationId)}&scope=tenant`;
    } else {
      actionUrl = linkResult.actionLink;
    }
    if (!actionUrl) {
      return {
        deliveryStatus: 'failed',
        deliveryError: linkResult.error ?? 'Failed to generate Supabase verification link.',
        providerRef: null,
      };
    }

    const template = renderWorkspaceInvitationEmail({
      recipientName: params.displayName,
      tenantName: params.tenantName,
      roleLabel: params.roleLabel,
      actionUrl,
      expiresHours: params.expiresHours,
    });

    const sendResult = await this.emailService.sendEmail({
      to: params.email,
      channel: 'security',
      template,
    });

    if (sendResult.status !== 'sent') {
      return {
        deliveryStatus: sendResult.status,
        deliveryError: sendResult.error,
        providerRef: null,
      };
    }

    return {
      deliveryStatus: 'sent',
      deliveryError: null,
      providerRef: sendResult.providerRef,
    };
  }

  async listInvitations(
    principal: AuthenticatedPrincipal,
    query: TenantInvitationListQuery,
  ): Promise<PaginatedResponse<TenantInvitationItem>> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const allowedCompanyIds = this.scope.getAuthorisedCompanyIdsFor(
        auth,
        'invitation:read',
        'invitation:manage',
        'membership:invite',
      );
      if (allowedCompanyIds !== null && allowedCompanyIds.length === 0) {
        await this.scope.assertTenantPermission(
          db,
          auth,
          'invitation',
          null,
          'invitation:read',
          'membership:invite',
        );
      }

      const pattern = query.search ? `%${query.search}%` : null;
      const offset = (query.page - 1) * query.pageSize;

      const res = await db.execute(sql`
        SELECT
          inv.id,
          inv.email_normalized,
          inv.invited_display_name,
          inv.membership_type,
          inv.status,
          inv.delivery_status,
          inv.delivery_error,
          inv.delivery_attempts,
          up.display_name AS invited_by_display_name,
          inv.expires_at,
          inv.accepted_at,
          inv.revoked_at,
          inv.created_at,
          count(*) OVER()::text AS total_count
        FROM app.invitations inv
        INNER JOIN app.user_profiles up ON up.id = inv.invited_by_user_id
        WHERE inv.tenant_id = ${auth.tenantId}::uuid
          AND (${query.status ?? null}::text IS NULL OR inv.status = ${query.status ?? null}::text)
          AND (${pattern}::text IS NULL OR inv.email_normalized ILIKE ${pattern} OR COALESCE(inv.invited_display_name, '') ILIKE ${pattern})
        ORDER BY inv.created_at DESC
        LIMIT ${query.pageSize}::integer
        OFFSET ${offset}::integer
      `);

      const rows = res.rows as Array<{
        id: string;
        email_normalized: string;
        invited_display_name: string | null;
        membership_type: string;
        status: string;
        delivery_status: string;
        delivery_error: string | null;
        delivery_attempts: number;
        invited_by_display_name: string;
        expires_at: Date | string;
        accepted_at: Date | string | null;
        revoked_at: Date | string | null;
        created_at: Date | string;
        total_count: string;
      }>;

      const invIds = rows.map((r) => r.id);
      const groupMap = new Map<string, TenantInvitationItem['groupDepartments']>();
      const compMap = new Map<string, TenantInvitationItem['companyAssignments']>();
      const roleMap = new Map<string, TenantInvitationItem['roleAssignments']>();

      if (invIds.length > 0) {
        const compRes = await db.execute(sql`
          SELECT ica.invitation_id, ica.company_id, c.display_name AS company_name, ica.department_id, d.name AS department_name, ica.job_title, ica.is_primary
          FROM app.invitation_company_assignments ica
          LEFT JOIN app.companies c ON c.tenant_id = ica.tenant_id AND c.id = ica.company_id
          LEFT JOIN app.departments d ON d.tenant_id = ica.tenant_id AND d.company_id IS NOT DISTINCT FROM ica.company_id AND d.id = ica.department_id
          WHERE ica.tenant_id = ${auth.tenantId}::uuid
            AND ica.invitation_id = ANY(${sqlUuidArray(invIds)})
        `);
        for (const r of compRes.rows as Array<{
          invitation_id: string;
          company_id: string | null;
          company_name: string | null;
          department_id: string | null;
          department_name: string | null;
          job_title: string | null;
          is_primary: boolean;
        }>) {
          if (!r.company_id || !r.company_name) {
            if (allowedCompanyIds === null && r.department_id && r.department_name) {
              const groups = groupMap.get(r.invitation_id) ?? [];
              groups.push({ id: r.department_id, name: r.department_name });
              groupMap.set(r.invitation_id, groups);
            }
            continue;
          }
          const list = compMap.get(r.invitation_id) ?? [];
          list.push({
            companyId: r.company_id,
            companyName: r.company_name,
            departmentId: r.department_id,
            departmentName: r.department_name,
            jobTitle: r.job_title,
            isPrimary: r.is_primary,
          });
          compMap.set(r.invitation_id, list);
        }

        const roleRes = await db.execute(sql`
          SELECT ira.invitation_id, ira.role_id, r.name AS role_name, r.code AS role_code, ira.scope_type, ira.company_id, c.display_name AS company_name, ira.department_id, d.name AS department_name, ira.expires_at
          FROM app.invitation_role_assignments ira
          INNER JOIN app.roles r ON r.tenant_id = ira.tenant_id AND r.id = ira.role_id
          LEFT JOIN app.companies c ON c.tenant_id = ira.tenant_id AND c.id = ira.company_id
          LEFT JOIN app.departments d ON d.tenant_id = ira.tenant_id AND d.company_id IS NOT DISTINCT FROM ira.company_id AND d.id = ira.department_id
          WHERE ira.tenant_id = ${auth.tenantId}::uuid
            AND ira.invitation_id = ANY(${sqlUuidArray(invIds)})
        `);
        for (const r of roleRes.rows as Array<{
          invitation_id: string;
          role_id: string;
          role_name: string;
          role_code: string;
          scope_type: string;
          company_id: string | null;
          company_name: string | null;
          department_id: string | null;
          department_name: string | null;
          expires_at: Date | string | null;
        }>) {
          const list = roleMap.get(r.invitation_id) ?? [];
          list.push({
            roleId: r.role_id,
            roleName: r.role_name,
            roleCode: r.role_code,
            scopeType: r.scope_type as RoleScopeType,
            companyId: r.company_id,
            companyName: r.company_name,
            departmentId: r.department_id,
            departmentName: r.department_name,
            expiresAt: r.expires_at ? new Date(r.expires_at).toISOString() : null,
          });
          roleMap.set(r.invitation_id, list);
        }
      }

      return {
        items: rows.map((r) => ({
          id: r.id,
          email: r.email_normalized,
          invitedDisplayName: r.invited_display_name,
          membershipType: r.membership_type as TenantMembershipType,
          status: r.status as TenantInvitationItem['status'],
          deliveryStatus: r.delivery_status as EmailDeliveryStatus,
          deliveryError: r.delivery_error,
          deliveryAttempts: r.delivery_attempts,
          invitedByDisplayName: r.invited_by_display_name,
          expiresAt: new Date(r.expires_at).toISOString(),
          acceptedAt: r.accepted_at ? new Date(r.accepted_at).toISOString() : null,
          revokedAt: r.revoked_at ? new Date(r.revoked_at).toISOString() : null,
          groupDepartments: groupMap.get(r.id) ?? [],
          companyAssignments: compMap.get(r.id) ?? [],
          roleAssignments: roleMap.get(r.id) ?? [],
          createdAt: new Date(r.created_at).toISOString(),
        })),
        total: Number(rows[0]?.total_count ?? 0),
        page: query.page,
        pageSize: query.pageSize,
      };
    });
  }

  async checkTenantInvitationEmail(principal: AuthenticatedPrincipal, email: string) {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const allowed = this.scope.getAuthorisedCompanyIdsFor(
        auth,
        'membership:invite',
        'membership:manage',
      );
      if (allowed !== null && !allowed.length)
        throw new ForbiddenException({
          code: 'INSUFFICIENT_PERMISSION',
          message: 'Invitation permission required.',
        });
      return { available: await dbInvitationEmailAvailable(db, email) };
    });
  }
  async createInvitation(
    principal: AuthenticatedPrincipal,
    input: CreateTenantInvitationInput,
  ): Promise<{
    invitationId: string;
    deliveryStatus: EmailDeliveryStatus;
    deliveryError: string | null;
    expiresAt: string;
  }> {
    const stepUpMaxAgeMinutes =
      this.configService.get('STEP_UP_MAX_AGE_MINUTES', { infer: true }) ?? 15;

    const prepared = await this.scope.runInTenant(principal, async (db, auth) => {
      const hasTenantInvite = this.scope.hasTenantPermission(
        auth,
        'membership:invite',
        'membership:manage',
      );
      const groupIds = input.groupDepartmentIds ?? [];
      const groupRoles = input.roleAssignments.filter(
        (ra) => ra.scopeType === 'department' && !ra.companyId,
      );
      if (groupIds.length || groupRoles.length) {
        await this.scope.assertTenantPermission(
          db,
          auth,
          'invitation',
          null,
          'membership:invite',
          'membership:manage',
        );
      }
      const targets = [...new Set([...groupIds, ...groupRoles.map((ra) => ra.departmentId!)])];
      if (targets.length) {
        const valid = await db.execute(
          sql`SELECT id FROM app.departments WHERE tenant_id=${auth.tenantId}::uuid AND company_id IS NULL AND status='active' AND id=ANY(${sqlUuidArray(targets)})`,
        );
        if (valid.rows.length !== targets.length)
          throw new BadRequestException('Choose active group departments in this workspace.');
      }
      if (!hasTenantInvite) {
        for (const ca of input.companyAssignments) {
          await this.scope.assertCompanyPermission(
            db,
            auth,
            ca.companyId,
            'invitation',
            null,
            'membership:invite',
            'membership:manage',
          );
        }
        for (const ra of input.roleAssignments) {
          if (ra.scopeType === 'tenant') {
            await this.scope.assertTenantPermission(
              db,
              auth,
              'invitation',
              null,
              'membership:invite',
            );
          } else if (ra.companyId) {
            await this.scope.assertCompanyPermission(
              db,
              auth,
              ra.companyId,
              'invitation',
              null,
              'membership:invite',
            );
          }
        }
      }

      const settings = await dbGetTenantSettings(db, auth.tenantId);
      const expiresHours = settings?.invitation_expiry_hours ?? 72;
      const expiresAt = new Date(Date.now() + expiresHours * 3_600_000);

      // Validate every company and department assignment server-side.
      for (const ca of input.companyAssignments) {
        const [comp] = await db
          .select()
          .from(companies)
          .where(and(eq(companies.tenantId, auth.tenantId), eq(companies.id, ca.companyId)))
          .limit(1);
        if (!comp || comp.status !== 'active') {
          throw new BadRequestException({
            code: 'INVALID_REFERENCE',
            message: 'One or more selected companies are invalid or inactive.',
          });
        }
        if (ca.departmentId) {
          const [dept] = await db
            .select()
            .from(departments)
            .where(
              and(
                eq(departments.tenantId, auth.tenantId),
                eq(departments.companyId, ca.companyId),
                eq(departments.id, ca.departmentId),
              ),
            )
            .limit(1);
          if (!dept || dept.status !== 'active') {
            throw new BadRequestException({
              code: 'INVALID_REFERENCE',
              message: 'Selected department must be active inside the selected company.',
            });
          }
        }
      }

      // Validate roles, scopes, delegation ceiling, and fresh step-up MFA for privileged roles.
      const roleIds = Array.from(new Set(input.roleAssignments.map((r) => r.roleId)));
      const roleRows = await db
        .select()
        .from(roles)
        .where(and(eq(roles.tenantId, auth.tenantId), inArray(roles.id, roleIds)));
      const roleMap = new Map(roleRows.map((r) => [r.id, r]));

      const permRows = await db
        .select({ roleId: rolePermissions.roleId, code: rolePermissions.permissionCode })
        .from(rolePermissions)
        .where(
          and(
            eq(rolePermissions.tenantId, auth.tenantId),
            inArray(rolePermissions.roleId, roleIds),
          ),
        );
      const rolePermMap = new Map<string, string[]>();
      for (const pr of permRows) {
        const list = rolePermMap.get(pr.roleId) ?? [];
        list.push(pr.code);
        rolePermMap.set(pr.roleId, list);
      }

      const catalogRows = await dbListPermissionsCatalogue(db);
      const catalogMap = new Map(catalogRows.map((r) => [r.code, { isDelegable: r.is_delegable }]));

      let invitesPrivilegedRole = false;
      const roleNames: string[] = [];

      for (const ra of input.roleAssignments) {
        const role = roleMap.get(ra.roleId);
        if (!role || role.status !== 'active') {
          throw new BadRequestException({
            code: 'INVALID_REFERENCE',
            message: 'One or more assigned roles do not exist or are inactive.',
          });
        }
        if (!role.allowedScopes.includes(ra.scopeType)) {
          throw new BadRequestException({
            code: 'SCOPE_FORBIDDEN',
            message: `Role "${role.name}" cannot be assigned at ${ra.scopeType} scope.`,
          });
        }
        const perms = rolePermMap.get(role.id) ?? [];
        if (hasPrivilegedTenantAdminPermission(perms)) {
          invitesPrivilegedRole = true;
        }
        await this.scope.assertDelegationCeiling(db, auth, {
          scopeType: ra.scopeType,
          companyId: ra.companyId,
          departmentId: ra.departmentId,
          permissionCodes: perms,
          delegableCatalog: catalogMap,
          targetEntityType: 'invitation',
          targetEntityId: null,
        });
        roleNames.push(role.name);
      }

      if (invitesPrivilegedRole) {
        const nowSec = Math.floor(Date.now() / 1000);
        const mfaVerifiedAt = principal.claims.mfaVerifiedAt;
        if (
          principal.claims.aal !== 'aal2' ||
          mfaVerifiedAt === null ||
          nowSec - mfaVerifiedAt > stepUpMaxAgeMinutes * 60
        ) {
          throw new ForbiddenException({
            code: 'STEP_UP_MFA_REQUIRED',
            message:
              'Fresh multi-factor authentication is required when inviting a privileged user.',
          });
        }
      }

      if (!(await dbInvitationEmailAvailable(db, input.email))) emailUnavailable();
      try {
        await db.execute(sql`UPDATE app.invitations SET status='expired',updated_at=now()
          WHERE tenant_id=${auth.tenantId}::uuid AND email_normalized=${input.email}::text
          AND status='pending' AND expires_at<=now()`);
        const [created] = await db
          .insert(invitations)
          .values({
            tenantId: auth.tenantId,
            emailNormalized: input.email,
            invitedDisplayName: input.displayName,
            membershipType: input.membershipType,
            tokenHash: this.buildTokenHash(),
            status: 'pending',
            deliveryStatus: 'pending',
            invitationMessage: input.message ?? null,
            invitedByUserId: auth.actorUserId,
            expiresAt,
          })
          .returning();

        if (groupIds.length) {
          await db.insert(invitationCompanyAssignments).values(
            groupIds.map((departmentId) => ({
              tenantId: auth.tenantId,
              invitationId: created!.id,
              departmentId,
              companyId: null,
              isPrimary: false,
            })),
          );
        }
        if (input.companyAssignments.length > 0) {
          await db.insert(invitationCompanyAssignments).values(
            input.companyAssignments.map((ca) => ({
              tenantId: auth.tenantId,
              invitationId: created!.id,
              companyId: ca.companyId,
              departmentId: ca.departmentId ?? null,
              jobTitle: ca.jobTitle ?? null,
              isPrimary: ca.isPrimary,
            })),
          );
        }

        await db.insert(invitationRoleAssignments).values(
          input.roleAssignments.map((ra) => ({
            tenantId: auth.tenantId,
            invitationId: created!.id,
            roleId: ra.roleId,
            scopeType: ra.scopeType,
            companyId: ra.companyId ?? null,
            departmentId: ra.departmentId ?? null,
            expiresAt: ra.expiresAt ? new Date(ra.expiresAt) : null,
          })),
        );

        await dbRecordTenantAuditEvent(db, {
          tenantId: auth.tenantId,
          actorUserId: auth.actorUserId,
          eventType: 'invitation.created',
          targetEntityType: 'invitation',
          targetEntityId: created!.id,
          outcome: 'success',
          correlationId: auth.correlationId,
          metadata: {
            membership_type: input.membershipType,
            role_count: input.roleAssignments.length,
            company_count: input.companyAssignments.length,
          },
        });

        return {
          invitationId: created!.id,
          tenantId: auth.tenantId,
          tenantName: settings?.display_name ?? 'Docstor Workspace',
          roleLabel: Array.from(new Set(roleNames)).join(', '),
          expiresHours,
          expiresAt: expiresAt.toISOString(),
        };
      } catch (err) {
        checkInvitationConflict(err);
        translateTenantDbError(err, 'A pending invitation already exists for this email address.');
      }
    });

    // External email dispatch runs strictly outside the database transaction.
    const delivery = await this.dispatchBrandedInvitation({
      invitationId: prepared.invitationId,
      tenantId: prepared.tenantId,
      tenantName: prepared.tenantName,
      email: input.email,
      displayName: input.displayName,
      roleLabel: prepared.roleLabel,
      expiresHours: prepared.expiresHours,
    });

    await this.scope.runInTenant(principal, async (db) => {
      await db
        .update(invitations)
        .set({
          deliveryStatus: delivery.deliveryStatus,
          deliveryError: delivery.deliveryError,
          providerInvitationRef: delivery.providerRef,
          deliveryAttempts: sql`${invitations.deliveryAttempts} + 1`,
          lastDeliveryAttemptAt: new Date(),
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(invitations.tenantId, prepared.tenantId),
            eq(invitations.id, prepared.invitationId),
          ),
        );
    });

    return {
      invitationId: prepared.invitationId,
      deliveryStatus: delivery.deliveryStatus,
      deliveryError: delivery.deliveryError,
      expiresAt: prepared.expiresAt,
    };
  }

  async resendInvitation(principal: AuthenticatedPrincipal, invitationId: string) {
    const prepared = await this.scope.runInTenant(principal, async (db, auth) => {
      await this.scope.assertTenantPermission(
        db,
        auth,
        'invitation',
        invitationId,
        'invitation:manage',
        'membership:invite',
      );

      const [existing] = await db
        .select()
        .from(invitations)
        .where(and(eq(invitations.tenantId, auth.tenantId), eq(invitations.id, invitationId)))
        .limit(1);
      if (!existing) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Invitation not found.' });
      }
      if (existing.status === 'accepted' || existing.status === 'revoked') {
        throw new ConflictException({
          code: 'INVALID_LIFECYCLE',
          message: `Cannot resend an invitation with status "${existing.status}".`,
        });
      }

      const settings = await dbGetTenantSettings(db, auth.tenantId);
      const expiresHours = settings?.invitation_expiry_hours ?? 72;
      const newExpiresAt = new Date(Date.now() + expiresHours * 3_600_000);

      // Rotate token_hash so previous invitation link tokens are invalidated.
      await db
        .update(invitations)
        .set({
          status: 'pending',
          tokenHash: this.buildTokenHash(),
          expiresAt: newExpiresAt,
          updatedAt: new Date(),
        })
        .where(and(eq(invitations.tenantId, auth.tenantId), eq(invitations.id, invitationId)))
        .catch((error: unknown) => {
          checkInvitationConflict(error);
          throw error;
        });

      await dbRecordTenantAuditEvent(db, {
        tenantId: auth.tenantId,
        actorUserId: auth.actorUserId,
        eventType: 'invitation.resent',
        targetEntityType: 'invitation',
        targetEntityId: invitationId,
        outcome: 'success',
        correlationId: auth.correlationId,
      });

      const roleRows = await db.execute(sql`
        SELECT r.name
        FROM app.invitation_role_assignments ira
        INNER JOIN app.roles r ON r.tenant_id = ira.tenant_id AND r.id = ira.role_id
        WHERE ira.tenant_id = ${auth.tenantId}::uuid AND ira.invitation_id = ${invitationId}::uuid
      `);

      return {
        invitationId,
        tenantId: auth.tenantId,
        tenantName: settings?.display_name ?? 'Docstor Workspace',
        email: existing.emailNormalized,
        displayName:
          existing.invitedDisplayName ?? existing.emailNormalized.split('@')[0] ?? 'User',
        roleLabel:
          (roleRows.rows as Array<{ name: string }>).map((r) => r.name).join(', ') ||
          'Workspace Member',
        expiresHours,
      };
    });

    const delivery = await this.dispatchBrandedInvitation({ ...prepared, resend: true });
    await this.scope.runInTenant(principal, async (db) => {
      await db
        .update(invitations)
        .set({
          deliveryStatus: delivery.deliveryStatus,
          deliveryError: delivery.deliveryError,
          providerInvitationRef: delivery.providerRef,
          deliveryAttempts: sql`${invitations.deliveryAttempts} + 1`,
          lastDeliveryAttemptAt: new Date(),
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(invitations.tenantId, prepared.tenantId),
            eq(invitations.id, prepared.invitationId),
          ),
        );
    });

    return {
      invitationId,
      deliveryStatus: delivery.deliveryStatus,
      deliveryError: delivery.deliveryError,
    };
  }

  async revokeInvitation(principal: AuthenticatedPrincipal, invitationId: string, reason: string) {
    return this.scope.runInTenant(principal, async (db, auth) => {
      await this.scope.assertTenantPermission(
        db,
        auth,
        'invitation',
        invitationId,
        'invitation:manage',
        'membership:invite',
      );

      const [existing] = await db
        .select()
        .from(invitations)
        .where(and(eq(invitations.tenantId, auth.tenantId), eq(invitations.id, invitationId)))
        .limit(1);
      if (!existing) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Invitation not found.' });
      }
      if (existing.status === 'accepted') {
        throw new ConflictException({
          code: 'INVALID_LIFECYCLE',
          message: 'Accepted invitations cannot be revoked.',
        });
      }

      await db
        .update(invitations)
        .set({
          status: 'revoked',
          revokedAt: new Date(),
          revokedByUserId: auth.actorUserId,
          revocationReason: reason,
          updatedAt: new Date(),
        })
        .where(and(eq(invitations.tenantId, auth.tenantId), eq(invitations.id, invitationId)));

      await dbRecordTenantAuditEvent(db, {
        tenantId: auth.tenantId,
        actorUserId: auth.actorUserId,
        eventType: 'invitation.revoked',
        targetEntityType: 'invitation',
        targetEntityId: invitationId,
        outcome: 'success',
        correlationId: auth.correlationId,
        metadata: { reason },
      });

      return { id: invitationId, status: 'revoked' as const };
    });
  }
}
