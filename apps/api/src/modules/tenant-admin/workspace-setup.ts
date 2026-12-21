import { BadRequestException } from '@nestjs/common';
import type { TenantOnboardingChecklist, TenantOnboardingMilestone } from '@v1-docstor/contracts';
import { sql, type DatabaseClient, type DbTenantCountsRow } from '@v1-docstor/database';
export function buildOnboardingChecklist(params: {
  settingsReviewedAt: Date | string | null;
  totalCompanies: number;
  totalDepartments: number;
  totalBranches: number;
  customRoles: number;
  totalInvitations: number;
  activeMembers: number;
  totalLibraries?: number;
}): TenantOnboardingChecklist {
  const milestones: TenantOnboardingMilestone[] = [
    {
      key: 'admin_activated',
      title: 'Tenant Administrator account activated',
      description: 'Initial administrator identity verified with mandatory MFA.',
      status: 'completed',
      href: '/auth/mfa/enrol',
    },
    {
      key: 'settings_reviewed',
      title: 'Tenant settings reviewed',
      description: 'Confirm workspace timezone, locale, MFA policy and invitation expiry.',
      status: params.settingsReviewedAt ? 'completed' : 'pending',
      href: '/settings',
    },
    {
      key: 'first_company_created',
      title: 'First company created',
      description: 'Create your primary operating entity or corporate subsidiary.',
      status: params.totalCompanies > 0 ? 'completed' : 'pending',
      href: '/organisation/companies',
    },
    {
      key: 'first_department_created',
      title: 'First department created',
      description: 'Configure at least one department inside a company.',
      status: params.totalDepartments > 0 ? 'completed' : 'pending',
      href: '/organisation/departments',
    },
    {
      key: 'structure_configured',
      title: 'Organisational structure configured',
      description: 'Add at least one operational branch or office location.',
      status: params.totalBranches > 0 ? 'completed' : 'pending',
      href: '/organisation/branches',
    },
    {
      key: 'roles_reviewed',
      title: 'Roles reviewed or configured',
      description: 'Create a custom role or tailor permissions for your organisation.',
      status: params.customRoles > 0 ? 'completed' : 'pending',
      href: '/administration/roles',
    },
    {
      key: 'first_employee_invited',
      title: 'First employee invited',
      description: 'Send a scoped invitation to a colleague via Docstor branded email.',
      status: params.totalInvitations > 0 ? 'completed' : 'pending',
      href: '/administration/invitations',
    },
    {
      key: 'employee_activated',
      title: 'Employee membership activated',
      description: 'At least two active members collaborating inside this tenant.',
      status: params.activeMembers > 1 ? 'completed' : 'pending',
      href: '/administration/users',
    },
    {
      key: 'document_library_setup',
      title: 'Document Library setup',
      description: 'Create your first tenant or company document library for controlled files.',
      status: (params.totalLibraries ?? 0) > 0 ? 'completed' : 'pending',
      href: '/documents/libraries',
    },
  ];

  const actionable = milestones.filter((m) => m.status !== 'upcoming');
  const completedCount = actionable.filter((m) => m.status === 'completed').length;
  return {
    completedCount,
    totalActionableCount: actionable.length,
    percentComplete:
      actionable.length > 0 ? Math.round((completedCount / actionable.length) * 100) : 0,
    milestones,
  };
}

export async function workspaceSetup(
  db: DatabaseClient,
  tenantId: string,
  counts: DbTenantCountsRow,
  dismiss = false,
): Promise<TenantOnboardingChecklist> {
  const current = buildOnboardingChecklist({
    settingsReviewedAt: counts.setup_reviewed,
    totalCompanies: Number(counts.total_companies),
    totalDepartments: Number(counts.total_departments),
    totalBranches: Number(counts.total_branches),
    customRoles: Number(counts.custom_roles),
    totalInvitations: Number(counts.total_invitations),
    activeMembers: Number(counts.active_members),
    totalLibraries: Number(counts.libraries),
  });
  if (current.completedCount === current.totalActionableCount) {
    await db.execute(sql`INSERT INTO app.workspace_setup(tenant_id,checklist_version,snapshot)
 VALUES (${tenantId}::uuid,1,${JSON.stringify(current)}::jsonb) ON CONFLICT DO NOTHING`);
  }
  if (dismiss) {
    await db.execute(sql`INSERT INTO app.workspace_setup_dismissals(tenant_id,membership_id)
 SELECT s.tenant_id,m.id FROM app.workspace_setup s JOIN app.tenant_memberships m ON m.tenant_id=s.tenant_id
 WHERE s.tenant_id=${tenantId}::uuid AND m.user_profile_id=app.current_user_id() AND m.status='active' ON CONFLICT DO NOTHING`);
  }
  const result =
    await db.execute(sql`SELECT snapshot,completed_at,checklist_version,EXISTS(SELECT 1 FROM app.workspace_setup_dismissals d WHERE d.tenant_id=s.tenant_id AND d.membership_id=m.id) dismissed
 FROM app.workspace_setup s JOIN app.tenant_memberships m ON m.tenant_id=s.tenant_id WHERE s.tenant_id=${tenantId}::uuid AND m.user_profile_id=app.current_user_id() AND m.status='active'`);
  const saved = result.rows[0] as
    | {
        snapshot: TenantOnboardingChecklist;
        completed_at: Date;
        checklist_version: number;
        dismissed: boolean;
      }
    | undefined;
  if (dismiss && !saved?.dismissed)
    throw new BadRequestException('Workspace setup has not completed.');
  return saved
    ? {
        ...saved.snapshot,
        completedAt: new Date(saved.completed_at).toISOString(),
        version: saved.checklist_version,
        dismissed: saved.dismissed,
      }
    : current;
}
