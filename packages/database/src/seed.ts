import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { createDatabasePool, createDrizzleClient, type DatabaseClient } from './client.js';
import { loadExternalEnvFile } from './env.js';
import { DEFAULT_ROLE_TEMPLATES, SYSTEM_PERMISSIONS } from './permissions-catalogue.js';
import {
  auditEvents,
  branches,
  companies,
  companyMemberships,
  companySettings,
  departmentMemberships,
  departments,
  invitationCompanyAssignments,
  invitationRoleAssignments,
  invitations,
  permissions,
  roleAssignments,
  rolePermissions,
  roles,
  tenantMemberships,
  tenants,
  tenantSettings,
  tenantStorageUsage,
  userProfiles,
} from './schema/index.js';

export const SEED_IDS = {
  tenantA: {
    id: '10000000-0000-4000-8000-000000000001',
    holdingCompanyId: '20000000-0000-4000-8000-000000000001',
    subsidiaryCompanyId: '20000000-0000-4000-8000-000000000002',
    rootDeptId: '30000000-0000-4000-8000-000000000001',
    childDeptId: '30000000-0000-4000-8000-000000000002',
    branchId: '40000000-0000-4000-8000-000000000001',
    membershipId: '60000000-0000-4000-8000-000000000001',
    companyMembershipId: '61000000-0000-4000-8000-000000000001',
    invitationId: '80000000-0000-4000-8000-000000000001',
  },
  tenantB: {
    id: '10000000-0000-4000-8000-000000000002',
    companyId: '20000000-0000-4000-8000-000000000003',
    deptId: '30000000-0000-4000-8000-000000000003',
    branchId: '40000000-0000-4000-8000-000000000002',
    membershipId: '60000000-0000-4000-8000-000000000002',
    companyMembershipId: '61000000-0000-4000-8000-000000000002',
  },
  users: {
    fixtureUserA: {
      profileId: '50000000-0000-4000-8000-000000000001',
      authUserId: '51000000-0000-4000-8000-000000000001',
    },
    fixtureUserB: {
      profileId: '50000000-0000-4000-8000-000000000002',
      authUserId: '51000000-0000-4000-8000-000000000002',
    },
  },
} as const;

function deterministicRoleUuid(tenantNumber: 1 | 2, roleIndex: number): string {
  return `70000000-000${tenantNumber}-4000-8000-${String(roleIndex + 1).padStart(12, '0')}`;
}

export async function seedDevelopmentDatabase(db: DatabaseClient): Promise<void> {
  const envName = (process.env.APP_ENV ?? process.env.NODE_ENV ?? 'development').toLowerCase();
  if (envName === 'production') {
    throw new Error('Development seed script refuses to execute in a production environment.');
  }

  await db.transaction(async (tx) => {
    // Seed system permission catalogue.
    await tx
      .insert(permissions)
      .values(
        SYSTEM_PERMISSIONS.map((perm) => ({
          code: perm.code,
          module: perm.module,
          description: perm.description,
          isPrivileged: perm.isPrivileged,
          status: 'active',
        })),
      )
      .onConflictDoNothing();

    // Seed two independent synthetic tenants (zero VCGL hard-coding).
    await tx
      .insert(tenants)
      .values([
        {
          id: SEED_IDS.tenantA.id,
          displayName: 'Meridian Holdings (Demo)',
          legalName: 'Meridian Holdings Group PLC',
          slug: 'meridian-holdings-demo',
          tenantType: 'subsidiary_group',
          status: 'active',
          countryCode: 'GB',
          timezone: 'Europe/London',
          locale: 'en-GB',
        },
        {
          id: SEED_IDS.tenantB.id,
          displayName: 'Helios Infrastructure Group (Demo)',
          legalName: 'Helios Infrastructure Partners Ltd',
          slug: 'helios-infrastructure-demo',
          tenantType: 'enterprise',
          status: 'active',
          countryCode: 'US',
          timezone: 'America/New_York',
          locale: 'en-US',
        },
      ])
      .onConflictDoNothing();

    await tx
      .insert(tenantSettings)
      .values([
        {
          tenantId: SEED_IDS.tenantA.id,
          brandingConfig: { primaryColour: '#764E01', accentColour: '#CE962F' },
          sessionTimeoutMinutes: 480,
          mfaRequired: true,
          allowCompanyBrandingOverride: false,
          allowCompanyReviewOverride: true,
          defaultReviewCycleDays: 365,
        },
        {
          tenantId: SEED_IDS.tenantB.id,
          brandingConfig: { primaryColour: '#764E01', accentColour: '#CE962F' },
          sessionTimeoutMinutes: 240,
          mfaRequired: true,
          allowCompanyBrandingOverride: false,
          allowCompanyReviewOverride: false,
          defaultReviewCycleDays: 180,
        },
      ])
      .onConflictDoNothing();

    await tx
      .insert(tenantStorageUsage)
      .values([
        {
          tenantId: SEED_IDS.tenantA.id,
          allocatedQuotaBytes: 268_435_456_000n, // 250 GiB
          usedBytes: 45_956_150_272n,
          reservedBytes: 0n,
        },
        {
          tenantId: SEED_IDS.tenantB.id,
          allocatedQuotaBytes: 107_374_182_400n, // 100 GiB
          usedBytes: 12_884_901_888n,
          reservedBytes: 0n,
        },
      ])
      .onConflictDoNothing();

    await tx.execute(sql`SELECT app.seed_tenant_document_defaults(${SEED_IDS.tenantA.id}::uuid)`);
    await tx.execute(sql`SELECT app.seed_tenant_document_defaults(${SEED_IDS.tenantB.id}::uuid)`);

    // Seed companies (with parent/subsidiary hierarchy in Tenant A).
    await tx
      .insert(companies)
      .values([
        {
          id: SEED_IDS.tenantA.holdingCompanyId,
          tenantId: SEED_IDS.tenantA.id,
          parentCompanyId: null,
          legalName: 'Meridian Holdings Group PLC',
          displayName: 'Meridian Holdings',
          companyCode: 'MHL',
          companyType: 'holding',
          status: 'active',
          countryCode: 'GB',
          timezone: 'Europe/London',
        },
        {
          id: SEED_IDS.tenantA.subsidiaryCompanyId,
          tenantId: SEED_IDS.tenantA.id,
          parentCompanyId: SEED_IDS.tenantA.holdingCompanyId,
          legalName: 'Apex Engineering Systems Ltd',
          displayName: 'Apex Engineering',
          companyCode: 'AEN',
          companyType: 'subsidiary',
          status: 'active',
          countryCode: 'GB',
          timezone: 'Europe/London',
        },
        {
          id: SEED_IDS.tenantB.companyId,
          tenantId: SEED_IDS.tenantB.id,
          parentCompanyId: null,
          legalName: 'Helios Grid Operations Inc',
          displayName: 'Helios Grid Operations',
          companyCode: 'HGO',
          companyType: 'operating_company',
          status: 'active',
          countryCode: 'US',
          timezone: 'America/New_York',
        },
      ])
      .onConflictDoNothing();

    await tx
      .insert(companySettings)
      .values([
        {
          tenantId: SEED_IDS.tenantA.id,
          companyId: SEED_IDS.tenantA.holdingCompanyId,
          reviewCycleDaysOverride: 365,
        },
        {
          tenantId: SEED_IDS.tenantA.id,
          companyId: SEED_IDS.tenantA.subsidiaryCompanyId,
          reviewCycleDaysOverride: 180,
        },
        {
          tenantId: SEED_IDS.tenantB.id,
          companyId: SEED_IDS.tenantB.companyId,
          reviewCycleDaysOverride: 180,
        },
      ])
      .onConflictDoNothing();

    await tx
      .insert(departments)
      .values([
        {
          id: SEED_IDS.tenantA.rootDeptId,
          tenantId: SEED_IDS.tenantA.id,
          companyId: SEED_IDS.tenantA.holdingCompanyId,
          parentDepartmentId: null,
          name: 'Legal & Governance',
          code: 'LGL',
          description: 'Group governance and legal compliance controls.',
        },
        {
          id: SEED_IDS.tenantA.childDeptId,
          tenantId: SEED_IDS.tenantA.id,
          companyId: SEED_IDS.tenantA.holdingCompanyId,
          parentDepartmentId: SEED_IDS.tenantA.rootDeptId,
          name: 'Information Security',
          code: 'SEC',
          description: 'Information security policies and access governance.',
        },
        {
          id: SEED_IDS.tenantB.deptId,
          tenantId: SEED_IDS.tenantB.id,
          companyId: SEED_IDS.tenantB.companyId,
          parentDepartmentId: null,
          name: 'Quality Assurance',
          code: 'QA',
          description: 'Operational quality management and SOP control.',
        },
      ])
      .onConflictDoNothing();

    await tx
      .insert(branches)
      .values([
        {
          id: SEED_IDS.tenantA.branchId,
          tenantId: SEED_IDS.tenantA.id,
          companyId: SEED_IDS.tenantA.holdingCompanyId,
          name: 'London Head Office',
          code: 'LON-HQ',
          branchType: 'head_office',
          addressMetadata: { city: 'London', country: 'GB' },
          timezone: 'Europe/London',
        },
        {
          id: SEED_IDS.tenantB.branchId,
          tenantId: SEED_IDS.tenantB.id,
          companyId: SEED_IDS.tenantB.companyId,
          name: 'New York Regional Office',
          code: 'NYC-RO',
          branchType: 'regional_office',
          addressMetadata: { city: 'New York', country: 'US' },
          timezone: 'America/New_York',
        },
      ])
      .onConflictDoNothing();

    // Synthetic user profile fixtures (no usable passwords or platform admin accounts).
    await tx
      .insert(userProfiles)
      .values([
        {
          id: SEED_IDS.users.fixtureUserA.profileId,
          authUserId: SEED_IDS.users.fixtureUserA.authUserId,
          displayName: 'Amina Mensah (Demo Fixture)',
          firstName: 'Amina',
          lastName: 'Mensah',
          locale: 'en-GB',
          timezone: 'Europe/London',
          status: 'pending_activation',
        },
        {
          id: SEED_IDS.users.fixtureUserB.profileId,
          authUserId: SEED_IDS.users.fixtureUserB.authUserId,
          displayName: 'Daniel Boateng (Demo Fixture)',
          firstName: 'Daniel',
          lastName: 'Boateng',
          locale: 'en-US',
          timezone: 'America/New_York',
          status: 'pending_activation',
        },
      ])
      .onConflictDoNothing();

    await tx
      .insert(tenantMemberships)
      .values([
        {
          id: SEED_IDS.tenantA.membershipId,
          tenantId: SEED_IDS.tenantA.id,
          userProfileId: SEED_IDS.users.fixtureUserA.profileId,
          membershipType: 'employee',
          status: 'active',
          employeeReference: 'MHL-0001',
          jobTitle: 'Document Control Specialist',
          joinedAt: new Date('2026-12-01T09:00:00.000Z'),
        },
        {
          id: SEED_IDS.tenantB.membershipId,
          tenantId: SEED_IDS.tenantB.id,
          userProfileId: SEED_IDS.users.fixtureUserB.profileId,
          membershipType: 'employee',
          status: 'active',
          employeeReference: 'HGO-0001',
          jobTitle: 'Quality Manager',
          joinedAt: new Date('2026-12-01T09:00:00.000Z'),
        },
      ])
      .onConflictDoNothing();

    await tx
      .insert(companyMemberships)
      .values([
        {
          id: SEED_IDS.tenantA.companyMembershipId,
          tenantId: SEED_IDS.tenantA.id,
          tenantMembershipId: SEED_IDS.tenantA.membershipId,
          companyId: SEED_IDS.tenantA.holdingCompanyId,
          isPrimary: true,
          status: 'active',
        },
        {
          id: SEED_IDS.tenantB.companyMembershipId,
          tenantId: SEED_IDS.tenantB.id,
          tenantMembershipId: SEED_IDS.tenantB.membershipId,
          companyId: SEED_IDS.tenantB.companyId,
          isPrimary: true,
          status: 'active',
        },
      ])
      .onConflictDoNothing();

    await tx
      .insert(departmentMemberships)
      .values([
        {
          id: '62000000-0000-4000-8000-000000000001',
          tenantId: SEED_IDS.tenantA.id,
          companyId: SEED_IDS.tenantA.holdingCompanyId,
          companyMembershipId: SEED_IDS.tenantA.companyMembershipId,
          departmentId: SEED_IDS.tenantA.rootDeptId,
          status: 'active',
        },
        {
          id: '62000000-0000-4000-8000-000000000002',
          tenantId: SEED_IDS.tenantB.id,
          companyId: SEED_IDS.tenantB.companyId,
          companyMembershipId: SEED_IDS.tenantB.companyMembershipId,
          departmentId: SEED_IDS.tenantB.deptId,
          status: 'active',
        },
      ])
      .onConflictDoNothing();

    // Provision default role templates for both tenants.
    const roleRows = [SEED_IDS.tenantA.id, SEED_IDS.tenantB.id].flatMap((tenantId, tIdx) =>
      DEFAULT_ROLE_TEMPLATES.map((tpl, rIdx) => ({
        id: deterministicRoleUuid((tIdx + 1) as 1 | 2, rIdx),
        tenantId,
        code: tpl.code,
        name: tpl.name,
        description: tpl.description,
        isSystemTemplate: true,
        status: 'active',
      })),
    );
    await tx.insert(roles).values(roleRows).onConflictDoNothing();

    // Resolve actual persisted role IDs by (tenantId, code) so seeding remains
    // idempotent even if template rows were added by migrations or reordered.
    const persistedRoles = await tx
      .select({ id: roles.id, tenantId: roles.tenantId, code: roles.code })
      .from(roles)
      .where(inArray(roles.tenantId, [SEED_IDS.tenantA.id, SEED_IDS.tenantB.id]));
    const roleIdMap = new Map(persistedRoles.map((r) => [`${r.tenantId}:${r.code}`, r.id]));
    const requireRoleId = (tenantId: string, code: string): string => {
      const id = roleIdMap.get(`${tenantId}:${code}`);
      if (!id) {
        throw new Error(`Expected seeded role ${code} for tenant ${tenantId}.`);
      }
      return id;
    };

    const rolePermRows = [SEED_IDS.tenantA.id, SEED_IDS.tenantB.id].flatMap((tenantId) =>
      DEFAULT_ROLE_TEMPLATES.flatMap((tpl) => {
        const roleId = requireRoleId(tenantId, tpl.code);
        return tpl.permissions.map((permissionCode) => ({
          tenantId,
          roleId,
          permissionCode,
        }));
      }),
    );
    await tx.insert(rolePermissions).values(rolePermRows).onConflictDoNothing();

    // Assign scoped roles (tenant-level & company-level examples).
    await tx
      .insert(roleAssignments)
      .values([
        {
          id: '71000000-0000-4000-8000-000000000001',
          tenantId: SEED_IDS.tenantA.id,
          tenantMembershipId: SEED_IDS.tenantA.membershipId,
          roleId: requireRoleId(SEED_IDS.tenantA.id, 'tenant_admin'),
          scopeType: 'tenant',
          status: 'active',
          grantedByUserId: SEED_IDS.users.fixtureUserA.profileId,
        },
        {
          id: '71000000-0000-4000-8000-000000000002',
          tenantId: SEED_IDS.tenantB.id,
          tenantMembershipId: SEED_IDS.tenantB.membershipId,
          roleId: requireRoleId(SEED_IDS.tenantB.id, 'company_manager'),
          scopeType: 'company',
          companyId: SEED_IDS.tenantB.companyId,
          status: 'active',
          grantedByUserId: SEED_IDS.users.fixtureUserB.profileId,
        },
      ])
      .onConflictDoNothing();

    // Invitation fixture (hashed placeholder only, never raw token).
    const placeholderTokenHash = createHash('sha256')
      .update('demo-synthetic-invitation-not-for-login')
      .digest('hex');

    const fixtureEmail = 'reviewer.demo@meridian-demo.invalid';
    const [existingInvite] = await tx
      .select({ id: invitations.id })
      .from(invitations)
      .where(
        and(
          eq(invitations.tenantId, SEED_IDS.tenantA.id),
          eq(invitations.emailNormalized, fixtureEmail),
          eq(invitations.tokenHash, placeholderTokenHash),
        ),
      )
      .limit(1);
    const fixtureInvitationId = existingInvite?.id ?? SEED_IDS.tenantA.invitationId;
    if (!existingInvite) {
      await tx
        .insert(invitations)
        .values({
          id: SEED_IDS.tenantA.invitationId,
          tenantId: SEED_IDS.tenantA.id,
          emailNormalized: fixtureEmail,
          invitedDisplayName: 'Sample Invitee (Demo)',
          membershipType: 'employee',
          tokenHash: placeholderTokenHash,
          status: 'pending',
          invitedByUserId: SEED_IDS.users.fixtureUserA.profileId,
          createdAt: new Date('2026-12-10T09:00:00.000Z'),
          expiresAt: new Date('2027-01-10T09:00:00.000Z'),
        })
        .onConflictDoNothing();
    }
    await tx
      .insert(invitationCompanyAssignments)
      .values({
        id: '81000000-0000-4000-8000-000000000001',
        tenantId: SEED_IDS.tenantA.id,
        invitationId: fixtureInvitationId,
        companyId: SEED_IDS.tenantA.holdingCompanyId,
        departmentId: SEED_IDS.tenantA.childDeptId,
        jobTitle: 'Security Policy Reviewer',
        isPrimary: true,
      })
      .onConflictDoNothing();

    await tx
      .insert(invitationRoleAssignments)
      .values({
        id: '82000000-0000-4000-8000-000000000001',
        tenantId: SEED_IDS.tenantA.id,
        invitationId: fixtureInvitationId,
        roleId: requireRoleId(SEED_IDS.tenantA.id, 'standard_contributor'),
        scopeType: 'department',
        companyId: SEED_IDS.tenantA.holdingCompanyId,
        departmentId: SEED_IDS.tenantA.childDeptId,
      })
      .onConflictDoNothing();

    // Immutable audit event fixtures for each tenant (insert-only; skip duplicates via id).
    await tx
      .insert(auditEvents)
      .values([
        {
          id: '90000000-0000-4000-8000-000000000001',
          tenantId: SEED_IDS.tenantA.id,
          actorUserId: SEED_IDS.users.fixtureUserA.profileId,
          actorType: 'system',
          eventType: 'tenant.seed_initialised',
          targetEntityType: 'tenant',
          targetEntityId: SEED_IDS.tenantA.id,
          outcome: 'success',
          metadata: { source: 'dev-seed', synthetic: true },
        },
        {
          id: '90000000-0000-4000-8000-000000000002',
          tenantId: SEED_IDS.tenantB.id,
          actorUserId: SEED_IDS.users.fixtureUserB.profileId,
          actorType: 'system',
          eventType: 'tenant.seed_initialised',
          targetEntityType: 'tenant',
          targetEntityId: SEED_IDS.tenantB.id,
          outcome: 'success',
          metadata: { source: 'dev-seed', synthetic: true },
        },
      ])
      .onConflictDoNothing();

    await tx.execute(sql`SELECT 1`);
  });
}

async function runCli(): Promise<void> {
  loadExternalEnvFile();
  const connectionUrl = process.env.DATABASE_MIGRATION_URL;
  if (!connectionUrl) {
    throw new Error('DATABASE_MIGRATION_URL must be set to seed the development database.');
  }

  const pool = createDatabasePool(connectionUrl, { max: 2 });
  try {
    const db = createDrizzleClient(pool);
    await seedDevelopmentDatabase(db);
    console.log('Development seed completed idempotently.');
  } finally {
    await pool.end();
  }
}

const isEntrypoint =
  process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1];

if (isEntrypoint) {
  runCli().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : 'Unknown seed error';
    console.error(`Seed failed: ${message}`);
    process.exit(1);
  });
}
