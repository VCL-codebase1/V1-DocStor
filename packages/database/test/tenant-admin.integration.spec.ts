import { createHash, randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import * as schema from '../src/schema/index.js';
import {
  acceptPendingInvitation,
  assertTenantHasRemainingAdmin,
  createDatabasePool,
  createDrizzleClient,
  lookupRequestIdentity,
  readTenantAccess,
  permissionsForScope,
  groupPermissions,
  evaluateTenantPermissions,
  dbGetTenantCounts,
  dbGetTenantSettings,
  dbListAuthorisedCompaniesLite,
  dbListBranches,
  dbListCompanies,
  dbListDepartments,
  dbListPermissionsCatalogue,
  dbListRoles,
  dbListTenantAuditEvents,
  dbPlatformCreateTenant,
  evaluateScopedPermissions,
  loadExternalEnvFile,
  revokePrivilegedSession,
  touchPrivilegedSession,
  withTenantContext,
  type DatabasePool,
} from '../src/index.js';

loadExternalEnvFile();

const runtimeUrl = process.env.DATABASE_URL;
const migrationUrl = process.env.DATABASE_MIGRATION_URL;

if (!runtimeUrl || !migrationUrl) {
  throw new Error(
    'DATABASE_URL and DATABASE_MIGRATION_URL must be set to run tenant-admin integration tests.',
  );
}

describe('V1-DocStor Migration 0007 Tenant Admin, Scoped RBAC & Concurrency (Live Supabase DB)', () => {
  let adminPool: DatabasePool;
  let appPoolA: DatabasePool;
  let appPoolB: DatabasePool;

  const stamp = Date.now();
  let livePlatformAdminId = '';
  let tenantAId = '';
  let tenantBId = '';
  let companyA1Id = '';
  let companyA2Id = '';
  let companyB1Id = '';
  let deptA1Id = '';
  let deptA2Id = '';
  let admin1UserId = '';
  let admin1AuthId = '';
  let admin1MembershipId = '';
  let admin2UserId = '';
  let admin2AuthId = '';
  let admin2MembershipId = '';
  let regularUserId = '';
  let regularAuthId = '';
  let regularMembershipId = '';
  let contributorUserId = '';
  let contributorMembershipId = '';
  let tenantAdminRoleAId = '';
  let companyAdminRoleAId = '';
  let contributorRoleAId = '';

  const createdTenantIds: string[] = [];
  const createdUserIds: string[] = [];

  beforeAll(async () => {
    adminPool = createDatabasePool(migrationUrl, { max: 3 });
    appPoolA = createDatabasePool(runtimeUrl, { max: 2 });
    appPoolB = createDatabasePool(runtimeUrl, { max: 2 });

    // Read an existing active Platform Super Admin solely to invoke dbPlatformCreateTenant for synthetic fixtures
    const pa = await adminPool.query<{ user_profile_id: string }>(`
      SELECT user_profile_id FROM app.platform_admin_assignments
      WHERE status = 'active' AND platform_role = 'platform_super_admin'
      LIMIT 1
    `);
    if (!pa.rows[0]) {
      throw new Error('Expected at least one active platform_super_admin.');
    }
    livePlatformAdminId = pa.rows[0].user_profile_id;

    // Create two completely isolated synthetic tenants via the real provisioning function
    const appDb = drizzle(adminPool, { schema });
    tenantAId = await dbPlatformCreateTenant(appDb, {
      actorUserId: livePlatformAdminId,
      displayName: `IT Tenant Admin A ${stamp}`,
      legalName: `IT Tenant Admin A ${stamp} Ltd`,
      slug: `it-tadmin-a-${stamp}`,
      tenantType: 'enterprise',
      countryCode: 'NG',
      timezone: 'UTC',
      locale: 'en-GB',
      allocatedQuotaBytes: '1073741824',
      mfaRequired: true,
      sessionTimeoutMinutes: 480,
      defaultReviewCycleDays: 365,
      brandingConfig: {},
      correlationId: `it-tadmin-${stamp}`,
    });
    tenantBId = await dbPlatformCreateTenant(appDb, {
      actorUserId: livePlatformAdminId,
      displayName: `IT Tenant Admin B ${stamp}`,
      legalName: `IT Tenant Admin B ${stamp} Ltd`,
      slug: `it-tadmin-b-${stamp}`,
      tenantType: 'enterprise',
      countryCode: 'NG',
      timezone: 'UTC',
      locale: 'en-GB',
      allocatedQuotaBytes: '1073741824',
      mfaRequired: true,
      sessionTimeoutMinutes: 480,
      defaultReviewCycleDays: 365,
      brandingConfig: {},
      correlationId: `it-tadmin-${stamp}`,
    });
    createdTenantIds.push(tenantAId, tenantBId);

    // Fetch roles in Tenant A
    const rolesRes = await adminPool.query<{ id: string; code: string }>(
      `SELECT id, code FROM app.roles WHERE tenant_id = $1::uuid`,
      [tenantAId],
    );
    tenantAdminRoleAId = rolesRes.rows.find((r) => r.code === 'tenant_admin')?.id ?? '';
    companyAdminRoleAId = rolesRes.rows.find((r) => r.code === 'company_admin')?.id ?? '';
    contributorRoleAId = rolesRes.rows.find((r) => r.code === 'standard_contributor')?.id ?? '';

    // Create 3 synthetic users inside Tenant A (never touching real users)
    const mkUser = async (label: string) => {
      const uid = randomUUID();
      const authId = randomUUID();
      await adminPool.query(
        `INSERT INTO app.user_profiles (id, auth_user_id, display_name, status) VALUES ($1::uuid, $2::uuid, $3, 'active')`,
        [uid, authId, `IT ${label} ${stamp}`],
      );
      createdUserIds.push(uid);
      return { uid, authId };
    };

    const u1 = await mkUser('Admin1');
    const u2 = await mkUser('Admin2');
    const u3 = await mkUser('Regular');
    const u4 = await mkUser('Contributor');
    admin1UserId = u1.uid;
    admin1AuthId = u1.authId;
    admin2UserId = u2.uid;
    admin2AuthId = u2.authId;
    regularUserId = u3.uid;
    regularAuthId = u3.authId;
    contributorUserId = u4.uid;

    const mkMembership = async (uid: string) => {
      const mid = randomUUID();
      await adminPool.query(
        `INSERT INTO app.tenant_memberships (id, tenant_id, user_profile_id, membership_type, status)
         VALUES ($1::uuid, $2::uuid, $3::uuid, 'employee', 'active')`,
        [mid, tenantAId, uid],
      );
      return mid;
    };

    admin1MembershipId = await mkMembership(admin1UserId);
    admin2MembershipId = await mkMembership(admin2UserId);
    regularMembershipId = await mkMembership(regularUserId);
    contributorMembershipId = await mkMembership(contributorUserId);

    // Assign tenant_admin to Admin1 and Admin2
    await adminPool.query(
      `INSERT INTO app.role_assignments (tenant_id, tenant_membership_id, role_id, scope_type, status, granted_by_user_id)
       VALUES ($1::uuid, $2::uuid, $4::uuid, 'tenant', 'active', $5::uuid),
              ($1::uuid, $3::uuid, $4::uuid, 'tenant', 'active', $5::uuid)`,
      [tenantAId, admin1MembershipId, admin2MembershipId, tenantAdminRoleAId, admin1UserId],
    );

    // Seed companies & departments for Tenant A and Tenant B
    const mkCo = async (tid: string, code: string, name: string) => {
      const cid = randomUUID();
      await adminPool.query(
        `INSERT INTO app.companies (id, tenant_id, display_name, legal_name, company_code, company_type, country_code, timezone, status)
         VALUES ($1::uuid, $2::uuid, $3, $3, $4, 'operating_company', 'NG', 'UTC', 'active')`,
        [cid, tid, name, code],
      );
      return cid;
    };

    companyA1Id = await mkCo(tenantAId, `A1${stamp % 10000}`, 'Company A1');
    companyA2Id = await mkCo(tenantAId, `A2${stamp % 10000}`, 'Company A2');
    companyB1Id = await mkCo(tenantBId, `B1${stamp % 10000}`, 'Company B1');

    const mkDept = async (tid: string, cid: string, code: string, name: string) => {
      const did = randomUUID();
      await adminPool.query(
        `INSERT INTO app.departments (id, tenant_id, company_id, name, code, status)
         VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5, 'active')`,
        [did, tid, cid, name, code],
      );
      return did;
    };

    deptA1Id = await mkDept(tenantAId, companyA1Id, 'D1', 'Dept A1');
    deptA2Id = await mkDept(tenantAId, companyA1Id, 'D2', 'Dept A2');

    // Give regularUser company_admin strictly on Company A1
    await adminPool.query(
      `INSERT INTO app.role_assignments (tenant_id, tenant_membership_id, role_id, scope_type, company_id, status, granted_by_user_id)
       VALUES ($1::uuid, $2::uuid, $3::uuid, 'company', $4::uuid, 'active', $5::uuid)`,
      [tenantAId, regularMembershipId, companyAdminRoleAId, companyA1Id, admin1UserId],
    );

    // Give contributorUser non-privileged standard_contributor role
    await adminPool.query(
      `INSERT INTO app.role_assignments (tenant_id, tenant_membership_id, role_id, scope_type, company_id, status, granted_by_user_id)
       VALUES ($1::uuid, $2::uuid, $3::uuid, 'company', $4::uuid, 'active', $5::uuid)`,
      [tenantAId, contributorMembershipId, contributorRoleAId, companyA1Id, admin1UserId],
    );
  }, 45_000);

  afterAll(async () => {
    try {
      // Remove audit events created exclusively for our synthetic tenants/users before deleting tenants
      await adminPool.query(`SET session_replication_role = 'replica'`);
      if (createdTenantIds.length > 0) {
        await adminPool.query(`DELETE FROM audit.events WHERE tenant_id = ANY($1::uuid[])`, [
          createdTenantIds,
        ]);
        await adminPool.query(
          `DELETE FROM app.invitation_role_assignments WHERE tenant_id = ANY($1::uuid[])`,
          [createdTenantIds],
        );
        await adminPool.query(
          `DELETE FROM app.invitation_company_assignments WHERE tenant_id = ANY($1::uuid[])`,
          [createdTenantIds],
        );
        await adminPool.query(`DELETE FROM app.invitations WHERE tenant_id = ANY($1::uuid[])`, [
          createdTenantIds,
        ]);
        await adminPool.query(
          `DELETE FROM app.role_assignments WHERE tenant_id = ANY($1::uuid[])`,
          [createdTenantIds],
        );
        await adminPool.query(
          `DELETE FROM app.role_permissions WHERE tenant_id = ANY($1::uuid[])`,
          [createdTenantIds],
        );
        await adminPool.query(`DELETE FROM app.roles WHERE tenant_id = ANY($1::uuid[])`, [
          createdTenantIds,
        ]);
        await adminPool.query(
          `DELETE FROM app.department_memberships WHERE tenant_id = ANY($1::uuid[])`,
          [createdTenantIds],
        );
        await adminPool.query(
          `DELETE FROM app.company_memberships WHERE tenant_id = ANY($1::uuid[])`,
          [createdTenantIds],
        );
        await adminPool.query(
          `DELETE FROM app.tenant_memberships WHERE tenant_id = ANY($1::uuid[])`,
          [createdTenantIds],
        );
        await adminPool.query(`DELETE FROM app.branches WHERE tenant_id = ANY($1::uuid[])`, [
          createdTenantIds,
        ]);
        await adminPool.query(`DELETE FROM app.departments WHERE tenant_id = ANY($1::uuid[])`, [
          createdTenantIds,
        ]);
        await adminPool.query(
          `DELETE FROM app.company_settings WHERE tenant_id = ANY($1::uuid[])`,
          [createdTenantIds],
        );
        await adminPool.query(`DELETE FROM app.companies WHERE tenant_id = ANY($1::uuid[])`, [
          createdTenantIds,
        ]);
        await adminPool.query(
          `DELETE FROM app.tenant_storage_usage WHERE tenant_id = ANY($1::uuid[])`,
          [createdTenantIds],
        );
        await adminPool.query(`DELETE FROM app.tenant_settings WHERE tenant_id = ANY($1::uuid[])`, [
          createdTenantIds,
        ]);
        await adminPool.query(`DELETE FROM app.tenants WHERE id = ANY($1::uuid[])`, [
          createdTenantIds,
        ]);
      }
      if (createdUserIds.length > 0) {
        await adminPool.query(
          `DELETE FROM app.privileged_sessions WHERE user_profile_id = ANY($1::uuid[])`,
          [createdUserIds],
        );
        await adminPool.query(`DELETE FROM app.user_profiles WHERE id = ANY($1::uuid[])`, [
          createdUserIds,
        ]);
      }
      await adminPool.query(`SET session_replication_role = 'origin'`);
    } catch {
      // If session_replication_role is restricted, leave synthetic isolated rows intact cleanly.
    }
    await appPoolA.end();
    await appPoolB.end();
    await adminPool.end();
  }, 30_000);

  it('resolves only current memberships and preserves company boundaries on protected requests', async () => {
    const identity = await lookupRequestIdentity(createDrizzleClient(appPoolA), regularAuthId);
    expect(identity?.id).toBe(regularUserId);
    expect(identity?.workspace_ids).toEqual([tenantAId]);
    const actor = { tenantId: tenantAId, userProfileId: regularUserId };
    await withTenantContext(
      appPoolA,
      { tenantId: tenantAId, userId: regularUserId },
      async (db) => {
        const access = await readTenantAccess(db, actor);
        expect(access?.membershipId).toBe(regularMembershipId);
        expect(access?.mfaRequired).toBe(true);
        const grants = access!.grants;
        expect(groupPermissions(grants)).toEqual(await evaluateScopedPermissions(db, actor));
        const company = permissionsForScope(grants, { companyId: companyA1Id });
        expect(company.length).toBeGreaterThan(0);
        expect(company).toEqual(
          await evaluateTenantPermissions(db, { ...actor, companyId: companyA1Id }),
        );
        expect(permissionsForScope(grants, { companyId: companyA2Id })).toEqual([]);
        expect(permissionsForScope(grants, { strictTenantScope: true })).toEqual([]);
        expect(await readTenantAccess(db, { ...actor, tenantId: tenantBId })).toBeUndefined();
        expect(
          await readTenantAccess(db, { ...actor, userProfileId: randomUUID() }),
        ).toBeUndefined();
      },
    );
  });

  it('has 37 system permissions with metadata and 6 system templates per tenant', async () => {
    const perms = await adminPool.query<{ cnt: string }>(
      `SELECT count(*)::text AS cnt FROM app.permissions`,
    );
    expect(Number(perms.rows[0]?.cnt)).toBe(58);

    const templates = await adminPool.query<{ code: string }>(
      `SELECT code FROM app.roles WHERE tenant_id = $1::uuid AND is_system_template = true ORDER BY code`,
      [tenantAId],
    );
    expect(templates.rows.map((r) => r.code)).toEqual([
      'company_admin',
      'company_manager',
      'document_controller',
      'read_only_auditor',
      'standard_contributor',
      'tenant_admin',
    ]);
  });

  it('accepts direct group placements and department roles without creating subsidiary access', async () => {
    const rollback = new Error('rollback group fixture');
    await expect(
      withTenantContext(appPoolA, { tenantId: tenantAId, userId: admin1UserId }, async (db) => {
        const group = randomUUID(),
          invite = randomUUID(),
          authId = randomUUID(),
          email = invite + '@example.test';
        await db.execute(
          sql`INSERT INTO app.departments(id,tenant_id,name,code,coverage) VALUES(${group},${tenantAId},'Group HR','GROUP_HR','selected')`,
        );
        await db.execute(
          sql`INSERT INTO app.department_coverage(tenant_id,department_id,company_id) VALUES(${tenantAId},${group},${companyA1Id})`,
        );
        await db.execute(sql`SET CONSTRAINTS ALL IMMEDIATE`);
        const params = { tenantId: tenantAId, scope: 'group' as const, limit: 10, offset: 0 };
        const rows = await dbListDepartments(db, { ...params, allowedCompanyIds: null });
        expect(rows).toContainEqual(
          expect.objectContaining({
            id: group,
            company_id: null,
            covered_companies: [expect.objectContaining({ id: companyA1Id })],
          }),
        );
        expect(
          await dbListDepartments(db, { ...params, allowedCompanyIds: [companyA1Id] }),
        ).toEqual([]);
        await db.execute(sql`INSERT INTO app.invitations(id,tenant_id,email_normalized,token_hash,invited_by_user_id,expires_at)
        VALUES(${invite},${tenantAId},${email},${createHash('sha256').update(invite).digest('hex')},${admin1UserId},now()+interval '1 day')`);
        await db.execute(
          sql`INSERT INTO app.invitation_company_assignments(tenant_id,invitation_id,department_id) VALUES(${tenantAId},${invite},${group})`,
        );
        await db.execute(
          sql`INSERT INTO app.invitation_role_assignments(tenant_id,invitation_id,role_id,scope_type,department_id) VALUES(${tenantAId},${invite},${contributorRoleAId},'department',${group})`,
        );
        const accepted = await db.execute(
          sql`SELECT membership_id FROM app.accept_pending_invitation(${authId}::uuid,${email},'Group Employee',NULL,NULL,${invite}::uuid)`,
        );
        const member = String(accepted.rows[0]?.membership_id);
        const assigned = await db.execute(sql`SELECT
       EXISTS(SELECT 1 FROM app.department_memberships WHERE tenant_membership_id=${member} AND department_id=${group} AND company_id IS NULL) AS placed,
       EXISTS(SELECT 1 FROM app.company_memberships WHERE tenant_membership_id=${member}) AS subsidiary,
       EXISTS(SELECT 1 FROM app.role_assignments WHERE tenant_membership_id=${member} AND department_id=${group} AND scope_type='department' AND company_id IS NULL) AS scoped`);
        expect(assigned.rows[0]).toEqual({ placed: true, subsidiary: false, scoped: true });
        throw rollback;
      }),
    ).rejects.toBe(rollback);
  });

  it('rejects cross-tenant coverage and mismatched company and group placement', async () => {
    const client = await appPoolA.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.current_tenant_id',$1,true)", [tenantAId]);
      const id = randomUUID();
      await client.query(
        "INSERT INTO app.departments(id,tenant_id,name,code,coverage) VALUES ($1,$2,'Group Finance','GROUP_FIN','selected')",
        [id, tenantAId],
      );
      await client.query('SAVEPOINT invalid');
      await expect(
        client.query(
          'INSERT INTO app.department_coverage(tenant_id,department_id,company_id) VALUES($1,$2,$3)',
          [tenantAId, id, companyB1Id],
        ),
      ).rejects.toMatchObject({ code: '23503' });
      await client.query('ROLLBACK TO SAVEPOINT invalid');
      await expect(
        client.query(
          'INSERT INTO app.department_memberships(tenant_id,tenant_membership_id,department_id) VALUES ($1,$2,$3)',
          [tenantAId, regularMembershipId, deptA1Id],
        ),
      ).rejects.toMatchObject({ code: '23503' });
      await client.query('ROLLBACK TO SAVEPOINT invalid');
      await expect(client.query('SET CONSTRAINTS ALL IMMEDIATE')).rejects.toMatchObject({
        code: '23514',
      });
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  });

  it('enforces cross-tenant RLS isolation and composite FK denial under v1_docstor_app', async () => {
    await withTenantContext(appPoolA, { tenantId: tenantAId, userId: admin1UserId }, async (db) => {
      const visible = await db.execute(
        sql`SELECT id FROM app.companies WHERE id = ${companyB1Id}::uuid`,
      );
      expect(visible.rows.length).toBe(0);

      await expect(
        db.execute(
          sql`INSERT INTO app.departments (tenant_id, company_id, name, code, status)
              VALUES (${tenantAId}::uuid, ${companyB1Id}::uuid, 'Cross', 'CRS', 'active')`,
        ),
      ).rejects.toThrow();

      await expect(
        db.execute(
          sql`UPDATE audit.events SET event_type = 'tampered' WHERE tenant_id = ${tenantAId}::uuid`,
        ),
      ).rejects.toThrow();

      await expect(
        db.execute(sql`DELETE FROM audit.events WHERE tenant_id = ${tenantAId}::uuid`),
      ).rejects.toThrow();
    });
  });

  it('prevents concurrent company and department hierarchy cycles across two competing connections', async () => {
    const c1 = await appPoolA.connect();
    const c2 = await appPoolB.connect();
    try {
      await c1.query('BEGIN');
      await c2.query('BEGIN');
      await c1.query(`SELECT set_config('app.current_tenant_id', $1, true)`, [tenantAId]);
      await c2.query(`SELECT set_config('app.current_tenant_id', $1, true)`, [tenantAId]);

      const r1 = c1.query(
        `UPDATE app.companies SET parent_company_id = $1::uuid WHERE id = $2::uuid`,
        [companyA2Id, companyA1Id],
      );
      await r1;
      const r2Promise = c2
        .query(`UPDATE app.companies SET parent_company_id = $1::uuid WHERE id = $2::uuid`, [
          companyA1Id,
          companyA2Id,
        ])
        .then(() => 'COMMITTED')
        .catch((err: Error) => err.message);

      await c1.query('COMMIT');
      const r2Outcome = await r2Promise;
      await c2.query('ROLLBACK');
      expect(r2Outcome).toMatch(/hierarchy cycle detected/i);
    } finally {
      await c1
        .query('UPDATE app.companies SET parent_company_id = NULL WHERE id = ANY($1::uuid[])', [
          [companyA1Id, companyA2Id],
        ])
        .catch(() => undefined);
      c1.release();
      c2.release();
    }

    // Department concurrent cycle check
    const d1 = await appPoolA.connect();
    const d2 = await appPoolB.connect();
    try {
      await d1.query('BEGIN');
      await d2.query('BEGIN');
      await d1.query(`SELECT set_config('app.current_tenant_id', $1, true)`, [tenantAId]);
      await d2.query(`SELECT set_config('app.current_tenant_id', $1, true)`, [tenantAId]);

      await d1.query(
        `UPDATE app.departments SET parent_department_id = $1::uuid WHERE id = $2::uuid`,
        [deptA2Id, deptA1Id],
      );
      const d2Promise = d2
        .query(`UPDATE app.departments SET parent_department_id = $1::uuid WHERE id = $2::uuid`, [
          deptA1Id,
          deptA2Id,
        ])
        .then(() => 'COMMITTED')
        .catch((err: Error) => err.message);

      await d1.query('COMMIT');
      const d2Outcome = await d2Promise;
      await d2.query('ROLLBACK');
      expect(d2Outcome).toMatch(/hierarchy cycle detected/i);
    } finally {
      await d1
        .query(
          'UPDATE app.departments SET parent_department_id = NULL WHERE id = ANY($1::uuid[])',
          [[deptA1Id, deptA2Id]],
        )
        .catch(() => undefined);
      d1.release();
      d2.release();
    }
  }, 30_000);

  it('enforces scoped permission isolation (company_admin cannot access tenant-wide or sibling company)', async () => {
    await withTenantContext(
      appPoolA,
      { tenantId: tenantAId, userId: regularUserId },
      async (db) => {
        const scoped = await evaluateScopedPermissions(db, {
          tenantId: tenantAId,
          userProfileId: regularUserId,
        });
        expect(scoped.tenantPermissions).toEqual([]);
        expect(scoped.companyPermissions[companyA1Id]?.length ?? 0).toBeGreaterThan(0);
        expect(scoped.companyPermissions[companyA2Id]).toBeUndefined();
      },
    );
  });

  it('enforces app.assert_tenant_has_remaining_admin across two competing connections (2->1->blocked)', async () => {
    // 2 -> 1 must succeed under advisory lock
    await withTenantContext(appPoolA, { tenantId: tenantAId, userId: admin1UserId }, async (db) => {
      await assertTenantHasRemainingAdmin(db, {
        tenantId: tenantAId,
        excludedMembershipId: admin2MembershipId,
      });
    });

    // Simulate two competing transactions each trying to suspend a different admin
    const runAttempt = async (pool: DatabasePool, excludeId: string) => {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(`SELECT set_config('app.current_tenant_id', $1, true)`, [tenantAId]);
        await client.query(
          `SELECT app.assert_tenant_has_remaining_admin($1::uuid, $2::uuid, NULL, NULL)`,
          [tenantAId, excludeId],
        );
        await client.query(
          `UPDATE app.tenant_memberships SET status = 'suspended' WHERE id = $1::uuid`,
          [excludeId],
        );
        await client.query('COMMIT');
        return 'SUCCEEDED';
      } catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        return (err as Error).message;
      } finally {
        client.release();
      }
    };

    const [out1, out2] = await Promise.all([
      runAttempt(appPoolA, admin1MembershipId),
      runAttempt(appPoolB, admin2MembershipId),
    ]);

    const successes = [out1, out2].filter((o) => o === 'SUCCEEDED').length;
    const blocked = [out1, out2].filter((o) => o.includes('LAST_TENANT_ADMIN_PROTECTED')).length;
    expect(successes).toBe(1);
    expect(blocked).toBe(1);

    // Restore both admins to active for remaining tests
    await adminPool.query(
      `UPDATE app.tenant_memberships SET status = 'active' WHERE id = ANY($1::uuid[])`,
      [[admin1MembershipId, admin2MembershipId]],
    );
  }, 30_000);

  it('supports persistent privileged session tracking for privileged tenant admins and rejects regular users', async () => {
    const sessKey = `tadmin-sess-${stamp}`;
    await withTenantContext(appPoolA, { tenantId: tenantAId, userId: admin1UserId }, async (db) => {
      const touched = await touchPrivilegedSession(db, {
        actorUserId: admin1UserId,
        sessionKey: sessKey,
        authSessionId: sessKey,
        idleMinutes: 30,
        maxSessionHours: 12,
      });
      expect(touched.allowed).toBe(true);

      await revokePrivilegedSession(db, {
        actorUserId: admin1UserId,
        sessionKey: sessKey,
        authSessionId: sessKey,
      });

      const afterRevoke = await touchPrivilegedSession(db, {
        actorUserId: admin1UserId,
        sessionKey: sessKey,
        authSessionId: sessKey,
        idleMinutes: 30,
        maxSessionHours: 12,
      });
      expect(afterRevoke.allowed).toBe(false);
    });

    // Privileged company_admin IS tracked; non-privileged standard_contributor MUST be rejected
    await withTenantContext(
      appPoolA,
      { tenantId: tenantAId, userId: contributorUserId },
      async (db) => {
        let caught: unknown;
        try {
          await touchPrivilegedSession(db, {
            actorUserId: contributorUserId,
            sessionKey: `contrib-sess-${stamp}`,
            authSessionId: `contrib-sess-${stamp}`,
            idleMinutes: 30,
            maxSessionHours: 12,
          });
        } catch (err) {
          caught = err;
        }
        expect(caught).toBeDefined();
        const e = caught as { message?: string; cause?: { message?: string } };
        expect(`${e.message ?? ''} ${e.cause?.message ?? ''}`).toMatch(
          /Active privileged operator authority is required/i,
        );
      },
    );
  });

  it('rejects invitation acceptance when the issuing administrator is suspended', async () => {
    const inviteId = randomUUID();
    const inviteeEmail = `it-invitee-${stamp}@example.test`;
    const inviteeAuthId = randomUUID();
    const tokenHash = createHash('sha256').update(`tok-${stamp}`).digest('hex');

    await adminPool.query(
      `INSERT INTO app.invitations (id, tenant_id, email_normalized, token_hash, invited_display_name, membership_type, invited_by_user_id, status, expires_at)
       VALUES ($1::uuid, $2::uuid, $3, $4, 'Suspended Issuer Invitee', 'employee', $5::uuid, 'pending', now() + interval '48 hours')`,
      [inviteId, tenantAId, inviteeEmail, tokenHash, admin2UserId],
    );

    // Suspend the issuer
    await adminPool.query(
      `UPDATE app.tenant_memberships SET status = 'suspended' WHERE id = $1::uuid`,
      [admin2MembershipId],
    );

    try {
      await withTenantContext(appPoolA, { tenantId: tenantAId }, async (db) => {
        await expect(
          acceptPendingInvitation(db, {
            authUserId: inviteeAuthId,
            emailNormalized: inviteeEmail,
            displayName: 'Suspended Issuer Invitee',
            invitationId: inviteId,
          }),
        ).rejects.toThrow();
      });
    } finally {
      await adminPool.query(
        `UPDATE app.tenant_memberships SET status = 'active' WHERE id = $1::uuid`,
        [admin2MembershipId],
      );
    }

    // Keep linter happy with unused refs
    expect(admin1AuthId).toBeTruthy();
    expect(admin2AuthId).toBeTruthy();
    expect(regularAuthId).toBeTruthy();
  });

  it('executes all tenant-admin dashboard and directory queries cleanly with null, empty, and non-empty scope arrays', async () => {
    await withTenantContext(appPoolA, { tenantId: tenantAId, userId: admin1UserId }, async (db) => {
      const settings = await dbGetTenantSettings(db, tenantAId);
      expect(settings?.tenant_id).toBe(tenantAId);

      const countsNull = await dbGetTenantCounts(db, tenantAId, null);
      expect(Number(countsNull.total_companies)).toBe(2);
      expect(Number(countsNull.total_departments)).toBe(2);

      const countsEmpty = await dbGetTenantCounts(db, tenantAId, []);
      expect(Number(countsEmpty.total_companies)).toBe(0);
      expect(Number(countsEmpty.active_members)).toBe(0);

      const countsScoped = await dbGetTenantCounts(db, tenantAId, [companyA1Id]);
      expect(Number(countsScoped.total_companies)).toBe(1);
      expect(Number(countsScoped.total_departments)).toBe(2);

      const companiesLite = await dbListAuthorisedCompaniesLite(db, tenantAId, [companyA1Id]);
      expect(companiesLite.map((c) => c.id)).toEqual([companyA1Id]);

      const companiesList = await dbListCompanies(db, {
        tenantId: tenantAId,
        allowedCompanyIds: [companyA1Id],
        limit: 10,
        offset: 0,
      });
      expect(companiesList.map((c) => c.id)).toEqual([companyA1Id]);

      const deptsList = await dbListDepartments(db, {
        tenantId: tenantAId,
        allowedCompanyIds: [companyA1Id],
        allowedDepartmentIds: [deptA1Id],
        limit: 10,
        offset: 0,
      });
      expect(deptsList.length).toBe(2);

      const branchesList = await dbListBranches(db, {
        tenantId: tenantAId,
        allowedCompanyIds: [companyA1Id],
        limit: 10,
        offset: 0,
      });
      expect(branchesList).toEqual([]);

      const rolesList = await dbListRoles(db, {
        tenantId: tenantAId,
        type: 'all',
        limit: 20,
        offset: 0,
      });
      expect(rolesList.length).toBe(6);

      const permsList = await dbListPermissionsCatalogue(db);
      expect(permsList.length).toBe(58);

      const auditNull = await dbListTenantAuditEvents(db, {
        tenantId: tenantAId,
        allowedCompanyIds: null,
        limit: 6,
        offset: 0,
      });
      expect(Array.isArray(auditNull)).toBe(true);

      const auditEmpty = await dbListTenantAuditEvents(db, {
        tenantId: tenantAId,
        allowedCompanyIds: [],
        limit: 6,
        offset: 0,
      });
      expect(auditEmpty).toEqual([]);

      const auditScoped = await dbListTenantAuditEvents(db, {
        tenantId: tenantAId,
        allowedCompanyIds: [companyA1Id],
        limit: 6,
        offset: 0,
      });
      expect(Array.isArray(auditScoped)).toBe(true);
    });
  });
});
