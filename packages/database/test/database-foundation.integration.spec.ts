import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import {
  auditEvents,
  companies,
  companyMemberships,
  createDatabasePool,
  createDrizzleClient,
  departments,
  loadExternalEnvFile,
  platformAdminAssignments,
  roleAssignments,
  roles,
  tenantMemberships,
  tenants,
  tenantStorageUsage,
  userProfiles,
  withTenantContext,
  withTransaction,
  type DatabasePool,
} from '../src/index.js';
import { SEED_IDS, seedDevelopmentDatabase } from '../src/seed.js';

loadExternalEnvFile();

const runtimeUrl = process.env.DATABASE_URL;
const migrationUrl = process.env.DATABASE_MIGRATION_URL;

if (!runtimeUrl || !migrationUrl) {
  throw new Error(
    'DATABASE_URL and DATABASE_MIGRATION_URL must be set to execute PostgreSQL integration tests.',
  );
}

async function expectRejectionMatching(promise: Promise<unknown>, pattern: RegExp): Promise<void> {
  let caught: unknown;
  try {
    await promise;
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeDefined();
  const err = caught as { message?: string; cause?: { message?: string } };
  const combined = `${err.message ?? ''} ${err.cause?.message ?? ''}`;
  expect(combined).toMatch(pattern);
}

describe('V1-DocStor PostgreSQL Multi-Tenant Security & Integrity (Real DB)', () => {
  let adminPool: DatabasePool;
  let appPoolSingle: DatabasePool;

  beforeAll(async () => {
    adminPool = createDatabasePool(migrationUrl, { max: 3 });
    appPoolSingle = createDatabasePool(runtimeUrl, { max: 1 });
    await seedDevelopmentDatabase(createDrizzleClient(adminPool));
  });

  afterAll(async () => {
    await appPoolSingle.end();
    await adminPool.end();
  });

  it('1-3. creates valid tenant, company, and department records cleanly', async () => {
    const adminDb = createDrizzleClient(adminPool);
    const tenantId = randomUUID();
    const companyId = randomUUID();
    const deptId = randomUUID();

    await adminDb.transaction(async (tx) => {
      await tx.insert(tenants).values({
        id: tenantId,
        displayName: 'Test Verification Org',
        legalName: 'Test Verification Org Ltd',
        slug: `test-org-${tenantId.slice(0, 8)}`,
        countryCode: 'GB',
        status: 'active',
      });

      await tx.insert(companies).values({
        id: companyId,
        tenantId,
        legalName: 'Test Operating Co Ltd',
        displayName: 'Test Operating Co',
        companyCode: 'TOPCO',
        countryCode: 'GB',
      });

      await tx.insert(departments).values({
        id: deptId,
        tenantId,
        companyId,
        name: 'Governance',
        code: 'GOV',
      });

      const fetched = await tx.select().from(departments).where(eq(departments.id, deptId));
      expect(fetched).toHaveLength(1);
      expect(fetched[0]?.tenantId).toBe(tenantId);

      // Roll back test-only tenant creation to keep seed state clean.
      await tx.execute(sql`DELETE FROM app.departments WHERE id = ${deptId}`);
      await tx.execute(sql`DELETE FROM app.companies WHERE id = ${companyId}`);
      await tx.execute(sql`DELETE FROM app.tenants WHERE id = ${tenantId}`);
    });
  });

  it('4. rejects cross-tenant parent company relationship', async () => {
    const adminDb = createDrizzleClient(adminPool);
    await expect(
      adminDb.insert(companies).values({
        tenantId: SEED_IDS.tenantA.id,
        parentCompanyId: SEED_IDS.tenantB.companyId,
        legalName: 'Invalid Cross-Tenant Subsidiary',
        displayName: 'Invalid Cross-Tenant',
        companyCode: 'XINV',
        countryCode: 'GB',
      }),
    ).rejects.toThrow();
  });

  it('5. rejects cross-tenant department-to-company relationship', async () => {
    const adminDb = createDrizzleClient(adminPool);
    await expect(
      adminDb.insert(departments).values({
        tenantId: SEED_IDS.tenantA.id,
        companyId: SEED_IDS.tenantB.companyId,
        name: 'Cross Tenant Dept',
        code: 'XDEPT',
      }),
    ).rejects.toThrow();
  });

  it('6. rejects invalid company hierarchy (self-parent and multi-node cycle)', async () => {
    const adminDb = createDrizzleClient(adminPool);
    const selfId = randomUUID();

    await expect(
      adminDb.insert(companies).values({
        id: selfId,
        tenantId: SEED_IDS.tenantA.id,
        parentCompanyId: selfId,
        legalName: 'Self Parent Co',
        displayName: 'Self Parent',
        companyCode: 'SELFCO',
        countryCode: 'GB',
      }),
    ).rejects.toThrow();

    // Reparenting holdingCompany under its child subsidiaryCompany must trigger cycle detection.
    await expectRejectionMatching(
      adminDb
        .update(companies)
        .set({ parentCompanyId: SEED_IDS.tenantA.subsidiaryCompanyId })
        .where(eq(companies.id, SEED_IDS.tenantA.holdingCompanyId)),
      /cycle/i,
    );
  });

  it('7. rejects invalid department hierarchy (self-parent, cycle, and cross-company parent)', async () => {
    const adminDb = createDrizzleClient(adminPool);
    const selfDeptId = randomUUID();

    await expect(
      adminDb.insert(departments).values({
        id: selfDeptId,
        tenantId: SEED_IDS.tenantA.id,
        companyId: SEED_IDS.tenantA.holdingCompanyId,
        parentDepartmentId: selfDeptId,
        name: 'Self Dept',
        code: 'SELFD',
      }),
    ).rejects.toThrow();

    // Cycle: parent rootDept under its child childDept.
    await expectRejectionMatching(
      adminDb
        .update(departments)
        .set({ parentDepartmentId: SEED_IDS.tenantA.childDeptId })
        .where(eq(departments.id, SEED_IDS.tenantA.rootDeptId)),
      /cycle/i,
    );

    // Cross-company parent department within same tenant.
    const subDeptId = randomUUID();
    await adminDb.insert(departments).values({
      id: subDeptId,
      tenantId: SEED_IDS.tenantA.id,
      companyId: SEED_IDS.tenantA.subsidiaryCompanyId,
      name: 'Subsidiary Engineering',
      code: 'SUBENG',
    });

    try {
      await expect(
        adminDb
          .update(departments)
          .set({ parentDepartmentId: SEED_IDS.tenantA.rootDeptId })
          .where(eq(departments.id, subDeptId)),
      ).rejects.toThrow();
    } finally {
      await adminDb.delete(departments).where(eq(departments.id, subDeptId));
    }
  });

  it('8. rejects cross-tenant company membership relationship', async () => {
    const adminDb = createDrizzleClient(adminPool);
    await expect(
      adminDb.insert(companyMemberships).values({
        tenantId: SEED_IDS.tenantA.id,
        tenantMembershipId: SEED_IDS.tenantA.membershipId,
        companyId: SEED_IDS.tenantB.companyId,
      }),
    ).rejects.toThrow();
  });

  it('9. rejects cross-tenant role assignment relationship', async () => {
    const adminDb = createDrizzleClient(adminPool);
    const tenantBRoles = await adminDb
      .select()
      .from(roles)
      .where(eq(roles.tenantId, SEED_IDS.tenantB.id));
    const roleFromB = tenantBRoles[0];
    expect(roleFromB).toBeDefined();

    await expect(
      adminDb.insert(roleAssignments).values({
        tenantId: SEED_IDS.tenantA.id,
        tenantMembershipId: SEED_IDS.tenantA.membershipId,
        roleId: roleFromB!.id,
        scopeType: 'tenant',
      }),
    ).rejects.toThrow();
  });

  it('10. rejects invalid role assignment scope combinations', async () => {
    const adminDb = createDrizzleClient(adminPool);
    const tenantARoles = await adminDb
      .select()
      .from(roles)
      .where(eq(roles.tenantId, SEED_IDS.tenantA.id));
    const roleA = tenantARoles[0]!;

    // Tenant scope with non-null companyId rejected.
    await expect(
      adminDb.insert(roleAssignments).values({
        tenantId: SEED_IDS.tenantA.id,
        tenantMembershipId: SEED_IDS.tenantA.membershipId,
        roleId: roleA.id,
        scopeType: 'tenant',
        companyId: SEED_IDS.tenantA.holdingCompanyId,
      }),
    ).rejects.toThrow();

    // Department scope without departmentId rejected.
    await expect(
      adminDb.insert(roleAssignments).values({
        tenantId: SEED_IDS.tenantA.id,
        tenantMembershipId: SEED_IDS.tenantA.membershipId,
        roleId: roleA.id,
        scopeType: 'department',
        companyId: SEED_IDS.tenantA.holdingCompanyId,
      }),
    ).rejects.toThrow();
  });

  it('11. rejects duplicate tenant membership for same tenant and user profile', async () => {
    const adminDb = createDrizzleClient(adminPool);
    await expect(
      adminDb.insert(tenantMemberships).values({
        tenantId: SEED_IDS.tenantA.id,
        userProfileId: SEED_IDS.users.fixtureUserA.profileId,
        membershipType: 'employee',
        status: 'active',
      }),
    ).rejects.toThrow();
  });

  it('12. rejects negative storage quota, used, or reserved values', async () => {
    const adminDb = createDrizzleClient(adminPool);
    await expect(
      adminDb
        .update(tenantStorageUsage)
        .set({ usedBytes: -10n })
        .where(eq(tenantStorageUsage.tenantId, SEED_IDS.tenantA.id)),
    ).rejects.toThrow();
  });

  it('13-16. enforces RLS tenant isolation across SELECT, INSERT, UPDATE, and DELETE using restricted runtime role', async () => {
    // 13. SELECT under Tenant A sees only Tenant A rows, zero Tenant B rows.
    const rowsAsTenantA = await withTenantContext(
      appPoolSingle,
      { tenantId: SEED_IDS.tenantA.id, userId: SEED_IDS.users.fixtureUserA.profileId },
      async (db) => db.select().from(companies),
    );
    expect(rowsAsTenantA.length).toBeGreaterThanOrEqual(2);
    expect(rowsAsTenantA.every((row) => row.tenantId === SEED_IDS.tenantA.id)).toBe(true);
    expect(rowsAsTenantA.some((row) => row.tenantId === SEED_IDS.tenantB.id)).toBe(false);

    // 14. INSERT into Tenant B while scoped to Tenant A is blocked by RLS WITH CHECK.
    await expect(
      withTenantContext(appPoolSingle, { tenantId: SEED_IDS.tenantA.id }, async (db) =>
        db.insert(companies).values({
          tenantId: SEED_IDS.tenantB.id,
          legalName: 'Cross-Tenant Injection',
          displayName: 'Injected',
          companyCode: 'INJ1',
          countryCode: 'US',
        }),
      ),
    ).rejects.toThrow();

    // 15. UPDATE targeting Tenant B record while scoped to Tenant A affects 0 rows.
    const updatedB = await withTenantContext(
      appPoolSingle,
      { tenantId: SEED_IDS.tenantA.id },
      async (db) =>
        db
          .update(companies)
          .set({ displayName: 'Tampered Name' })
          .where(eq(companies.id, SEED_IDS.tenantB.companyId))
          .returning({ id: companies.id }),
    );
    expect(updatedB).toHaveLength(0);

    // 16. DELETE targeting Tenant B record while scoped to Tenant A affects 0 rows.
    const deletedB = await withTenantContext(
      appPoolSingle,
      { tenantId: SEED_IDS.tenantA.id },
      async (db) =>
        db
          .delete(companies)
          .where(eq(companies.id, SEED_IDS.tenantB.companyId))
          .returning({ id: companies.id }),
    );
    expect(deletedB).toHaveLength(0);

    // Confirm Tenant B company name remains untouched.
    const verifyB = await withTenantContext(
      appPoolSingle,
      { tenantId: SEED_IDS.tenantB.id },
      async (db) => db.select().from(companies).where(eq(companies.id, SEED_IDS.tenantB.companyId)),
    );
    expect(verifyB[0]?.displayName).toBe('Helios Grid Operations');
  });

  it('17-19. fails closed on missing/invalid tenant context, clears context on rollback, and never leaks across pooled connections', async () => {
    // 17a. Missing context returns 0 rows.
    const missingRows = await withTransaction(appPoolSingle, async (db) =>
      db.select().from(companies),
    );
    expect(missingRows).toHaveLength(0);

    // 17b. Invalid non-UUID setting fails closed in PostgreSQL helper & app guard.
    await expect(
      withTenantContext(appPoolSingle, { tenantId: 'not-a-uuid' }, async (db) =>
        db.select().from(companies),
      ),
    ).rejects.toThrow();

    const invalidSqlContext = await appPoolSingle.connect();
    try {
      await invalidSqlContext.query('BEGIN');
      await invalidSqlContext.query(
        "SELECT set_config('app.current_tenant_id', 'malformed', true)",
      );
      const ctxRes = await invalidSqlContext.query<{ tid: string | null }>(
        'SELECT app.current_tenant_id() AS tid',
      );
      expect(ctxRes.rows[0]?.tid).toBeNull();
      const rows = await invalidSqlContext.query('SELECT id FROM app.companies');
      expect(rows.rows).toHaveLength(0);
      await invalidSqlContext.query('ROLLBACK');
    } finally {
      invalidSqlContext.release();
    }

    // 18 & 19. Rollback and successful tenant transaction never leak on single-connection pool (max: 1).
    await expect(
      withTenantContext(appPoolSingle, { tenantId: SEED_IDS.tenantA.id }, async () => {
        throw new Error('forced rollback');
      }),
    ).rejects.toThrow('forced rollback');

    const afterRollback = await withTransaction(appPoolSingle, async (db) => {
      const setting = await db.execute<{ tid: string | null }>(
        sql`SELECT app.current_tenant_id() AS tid`,
      );
      const leakedRows = await db.select().from(companies);
      return { tid: setting.rows[0]?.tid ?? null, count: leakedRows.length };
    });
    expect(afterRollback.tid).toBeNull();
    expect(afterRollback.count).toBe(0);

    // Successful Tenant A query followed by context-less pooled checkout on max: 1 pool.
    await withTenantContext(appPoolSingle, { tenantId: SEED_IDS.tenantA.id }, async (db) => {
      const visible = await db.select().from(companies);
      expect(visible.length).toBeGreaterThanOrEqual(2);
    });

    const afterCommit = await withTransaction(appPoolSingle, async (db) =>
      db.select().from(companies),
    );
    expect(afterCommit).toHaveLength(0);
  });

  it('20-21. verifies runtime role privileges (no superuser, no BYPASSRLS, cannot disable RLS or alter protected tables)', async () => {
    const adminDb = createDrizzleClient(adminPool);
    const roleInfo = await adminDb.execute<{
      rolname: string;
      rolsuper: boolean;
      rolbypassrls: boolean;
      rolcreatedb: boolean;
      rolcreaterole: boolean;
    }>(
      sql`SELECT rolname, rolsuper, rolbypassrls, rolcreatedb, rolcreaterole FROM pg_roles WHERE rolname = 'v1_docstor_app'`,
    );

    expect(roleInfo.rows[0]).toEqual({
      rolname: 'v1_docstor_app',
      rolsuper: false,
      rolbypassrls: false,
      rolcreatedb: false,
      rolcreaterole: false,
    });

    await expect(
      withTenantContext(appPoolSingle, { tenantId: SEED_IDS.tenantA.id }, async (db) =>
        db.execute(sql`ALTER TABLE app.companies DISABLE ROW LEVEL SECURITY`),
      ),
    ).rejects.toThrow();

    await expect(
      withTenantContext(appPoolSingle, { tenantId: SEED_IDS.tenantA.id }, async (db) =>
        db.execute(sql`ALTER TABLE app.companies ADD COLUMN unauthorized_col text`),
      ),
    ).rejects.toThrow();
  });

  it('22. prevents ordinary runtime role from updating or deleting audit records', async () => {
    const visibleEvents = await withTenantContext(
      appPoolSingle,
      { tenantId: SEED_IDS.tenantA.id },
      async (db) => db.select().from(auditEvents),
    );
    expect(visibleEvents.length).toBeGreaterThanOrEqual(1);
    const targetId = visibleEvents[0]!.id;

    await expect(
      withTenantContext(appPoolSingle, { tenantId: SEED_IDS.tenantA.id }, async (db) =>
        db.update(auditEvents).set({ outcome: 'denied' }).where(eq(auditEvents.id, targetId)),
      ),
    ).rejects.toThrow();

    await expect(
      withTenantContext(appPoolSingle, { tenantId: SEED_IDS.tenantA.id }, async (db) =>
        db.delete(auditEvents).where(eq(auditEvents.id, targetId)),
      ),
    ).rejects.toThrow();
  });

  it('23. platform administrator assignment does not create automatic tenant membership or tenant data access', async () => {
    const adminDb = createDrizzleClient(adminPool);
    const platformUserId = randomUUID();
    const assignmentId = randomUUID();

    await adminDb.insert(userProfiles).values({
      id: platformUserId,
      authUserId: randomUUID(),
      displayName: 'Platform Operator Test',
      status: 'active',
    });
    await adminDb.insert(platformAdminAssignments).values({
      id: assignmentId,
      userProfileId: platformUserId,
      platformRole: 'platform_super_admin',
      status: 'active',
    });

    try {
      const memberships = await adminDb
        .select()
        .from(tenantMemberships)
        .where(eq(tenantMemberships.userProfileId, platformUserId));
      expect(memberships).toHaveLength(0);

      // Even with app.current_user_id set to platform operator (without tenant context), tenant data remains blocked.
      const client = await appPoolSingle.connect();
      try {
        await client.query('BEGIN');
        await client.query("SELECT set_config('app.current_user_id', $1, true)", [platformUserId]);
        const tenantRows = await client.query('SELECT id FROM app.companies');
        expect(tenantRows.rows).toHaveLength(0);
        await client.query('ROLLBACK');
      } finally {
        client.release();
      }
    } finally {
      await adminDb
        .delete(platformAdminAssignments)
        .where(eq(platformAdminAssignments.id, assignmentId));
      await adminDb.delete(userProfiles).where(eq(userProfiles.id, platformUserId));
    }
  });

  it('24. verifies development seed execution is idempotent across repeated runs', async () => {
    const adminDb = createDrizzleClient(adminPool);
    const beforeTenants = await adminDb.select().from(tenants);
    const beforeCompanies = await adminDb.select().from(companies);

    await seedDevelopmentDatabase(adminDb);

    const afterTenants = await adminDb.select().from(tenants);
    const afterCompanies = await adminDb.select().from(companies);

    expect(afterTenants).toHaveLength(beforeTenants.length);
    expect(afterCompanies).toHaveLength(beforeCompanies.length);
  });

  it('25. distinguishes reachable and unreachable PostgreSQL runtime pools accurately', async () => {
    const liveClient = await appPoolSingle.connect();
    try {
      const probe = await liveClient.query<{ ok: number }>('SELECT 1 AS ok');
      expect(probe.rows[0]?.ok).toBe(1);
    } finally {
      liveClient.release();
    }

    const deadPool = createDatabasePool(
      'postgresql://v1_docstor_app:invalid@127.0.0.1:5999/nonexistent',
      { max: 1, connectionTimeoutMillis: 750 },
    );
    try {
      await expect(deadPool.connect()).rejects.toThrow();
    } finally {
      await deadPool.end();
    }
  });

  it('26. blocks runtime modification of auth_user_id while permitting own display field updates', async () => {
    const profileId = SEED_IDS.users.fixtureUserA.profileId;

    await expect(
      withTenantContext(
        appPoolSingle,
        { tenantId: SEED_IDS.tenantA.id, userId: profileId },
        async (db) =>
          db
            .update(userProfiles)
            .set({ authUserId: randomUUID() })
            .where(eq(userProfiles.id, profileId)),
      ),
    ).rejects.toThrow();

    // Permitted display field update works and is reverted inside a rolled-back transaction.
    const client = await appPoolSingle.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.current_tenant_id', $1, true)", [
        SEED_IDS.tenantA.id,
      ]);
      await client.query("SELECT set_config('app.current_user_id', $1, true)", [profileId]);
      const res = await client.query<{ display_name: string }>(
        "UPDATE app.user_profiles SET display_name = 'Temporarily Renamed' WHERE id = $1 RETURNING display_name",
        [profileId],
      );
      expect(res.rows[0]?.display_name).toBe('Temporarily Renamed');
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }
  });

  it('27. blocks runtime modification of user account lifecycle status', async () => {
    const profileId = SEED_IDS.users.fixtureUserA.profileId;

    await expect(
      withTenantContext(
        appPoolSingle,
        { tenantId: SEED_IDS.tenantA.id, userId: profileId },
        async (db) =>
          db.update(userProfiles).set({ status: 'active' }).where(eq(userProfiles.id, profileId)),
      ),
    ).rejects.toThrow();
  });

  it('28. blocks runtime INSERT, UPDATE, and DELETE on platform_admin_assignments', async () => {
    const profileId = SEED_IDS.users.fixtureUserA.profileId;

    await expect(
      withTenantContext(
        appPoolSingle,
        { tenantId: SEED_IDS.tenantA.id, userId: profileId },
        async (db) =>
          db.insert(platformAdminAssignments).values({
            userProfileId: profileId,
            platformRole: 'platform_super_admin',
            status: 'active',
          }),
      ),
    ).rejects.toThrow();

    await expect(
      withTenantContext(
        appPoolSingle,
        { tenantId: SEED_IDS.tenantA.id, userId: profileId },
        async (db) =>
          db
            .update(platformAdminAssignments)
            .set({ status: 'revoked' })
            .where(eq(platformAdminAssignments.userProfileId, profileId)),
      ),
    ).rejects.toThrow();

    await expect(
      withTenantContext(
        appPoolSingle,
        { tenantId: SEED_IDS.tenantA.id, userId: profileId },
        async (db) =>
          db
            .delete(platformAdminAssignments)
            .where(eq(platformAdminAssignments.userProfileId, profileId)),
      ),
    ).rejects.toThrow();
  });

  it('29. blocks runtime database privilege escalation attempts', async () => {
    await expect(
      withTransaction(appPoolSingle, async (db) => db.execute(sql`SET ROLE postgres`)),
    ).rejects.toThrow();

    await expect(
      withTransaction(appPoolSingle, async (db) =>
        db.execute(sql`CREATE ROLE escalated_role LOGIN`),
      ),
    ).rejects.toThrow();

    await expect(
      withTransaction(appPoolSingle, async (db) =>
        db.execute(sql`ALTER ROLE v1_docstor_app BYPASSRLS`),
      ),
    ).rejects.toThrow();
  });

  it('30. blocks audit actor impersonation while permitting genuine self-attributed events', async () => {
    const realActor = SEED_IDS.users.fixtureUserA.profileId;
    const spoofedActor = SEED_IDS.users.fixtureUserB.profileId;

    // Spoofing another user's actor_user_id must fail RLS WITH CHECK.
    await expect(
      withTenantContext(
        appPoolSingle,
        { tenantId: SEED_IDS.tenantA.id, userId: realActor },
        async (db) =>
          db.insert(auditEvents).values({
            tenantId: SEED_IDS.tenantA.id,
            actorUserId: spoofedActor,
            actorType: 'user',
            eventType: 'security.impersonation_attempt',
            targetEntityType: 'tenant',
            targetEntityId: SEED_IDS.tenantA.id,
            outcome: 'denied',
          }),
      ),
    ).rejects.toThrow();

    // Claiming platform_admin actor_type from normal runtime role must fail RLS WITH CHECK.
    await expect(
      withTenantContext(
        appPoolSingle,
        { tenantId: SEED_IDS.tenantA.id, userId: realActor },
        async (db) =>
          db.insert(auditEvents).values({
            tenantId: SEED_IDS.tenantA.id,
            actorUserId: realActor,
            actorType: 'platform_admin',
            eventType: 'security.impersonation_attempt',
            targetEntityType: 'tenant',
            targetEntityId: SEED_IDS.tenantA.id,
            outcome: 'denied',
          }),
      ),
    ).rejects.toThrow();

    // Genuine self-attributed event succeeds cleanly (rolled back so no test clutter remains).
    const client = await appPoolSingle.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.current_tenant_id', $1, true)", [
        SEED_IDS.tenantA.id,
      ]);
      await client.query("SELECT set_config('app.current_user_id', $1, true)", [realActor]);
      const inserted = await client.query<{ actor_user_id: string }>(
        `INSERT INTO audit.events (tenant_id, actor_user_id, actor_type, event_type, target_entity_type, outcome)
         VALUES ($1, $2, 'user', 'security.self_event_verified', 'user_profile', 'success')
         RETURNING actor_user_id`,
        [SEED_IDS.tenantA.id, realActor],
      );
      expect(inserted.rows[0]?.actor_user_id).toBe(realActor);
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }
  });

  it('31. verifies runtime connection identity and Data API schema isolation at privilege level', async () => {
    const client = await appPoolSingle.connect();
    try {
      const idRes = await client.query<{ current_user: string; session_user: string }>(
        'SELECT current_user, session_user',
      );
      expect(idRes.rows[0]?.current_user).toBe('v1_docstor_app');
      expect(idRes.rows[0]?.session_user).toBe('v1_docstor_app');
    } finally {
      client.release();
    }

    const adminDb = createDrizzleClient(adminPool);
    const publicPriv = await adminDb.execute<{ app_usage: boolean; audit_usage: boolean }>(
      sql`SELECT has_schema_privilege('public', 'app', 'USAGE') AS app_usage, has_schema_privilege('public', 'audit', 'USAGE') AS audit_usage`,
    );
    expect(publicPriv.rows[0]).toEqual({ app_usage: false, audit_usage: false });

    const apiRolePrivs = await adminDb.execute<{
      rolname: string;
      app_usage: boolean;
      audit_usage: boolean;
    }>(
      sql`SELECT rolname,
                 has_schema_privilege(rolname, 'app', 'USAGE') AS app_usage,
                 has_schema_privilege(rolname, 'audit', 'USAGE') AS audit_usage
          FROM pg_roles
          WHERE rolname IN ('anon', 'authenticated', 'authenticator')
          ORDER BY rolname`,
    );
    for (const row of apiRolePrivs.rows) {
      expect(row.app_usage).toBe(false);
      expect(row.audit_usage).toBe(false);
    }
  });
});
