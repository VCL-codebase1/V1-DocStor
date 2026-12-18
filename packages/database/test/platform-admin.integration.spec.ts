import { createHash, randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { PoolClient } from 'pg';
import * as schema from '../src/schema/index.js';
import {
  createDatabasePool,
  createDrizzleClient,
  dbAcceptPlatformInvitation,
  dbPlatformCreateAdminInvitation,
  dbPlatformCreateTenant,
  dbPlatformCreateTenantAdminInvitation,
  dbPlatformGetOverview,
  dbPlatformGetSettings,
  dbPlatformRevokeInvitation,
  dbPlatformTransitionAdminAssignment,
  dbPlatformTransitionTenantStatus,
  DEFAULT_ROLE_TEMPLATES,
  loadExternalEnvFile,
  withTransaction,
  type DatabaseClient,
  type DatabasePool,
} from '../src/index.js';
import { seedDevelopmentDatabase } from '../src/seed.js';

loadExternalEnvFile();

const runtimeUrl = process.env.DATABASE_URL;
const migrationUrl = process.env.DATABASE_MIGRATION_URL;

if (!runtimeUrl || !migrationUrl) {
  throw new Error(
    'DATABASE_URL and DATABASE_MIGRATION_URL must be set to run platform-admin integration tests.',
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

class RollbackSentinel extends Error {
  constructor() {
    super('INTENTIONAL_TEST_ROLLBACK');
  }
}

async function withRolledBackAppTransaction(
  pool: DatabasePool,
  fn: (db: DatabaseClient, rawClient: PoolClient) => Promise<void>,
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const db = drizzle(client, { schema });
    try {
      await fn(db, client);
      throw new RollbackSentinel();
    } catch (err) {
      if (!(err instanceof RollbackSentinel)) {
        throw err;
      }
    }
  } finally {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Ignore rollback errors on closed client.
    }
    client.release();
  }
}

describe('V1-DocStor Migration 0005 Platform Console & Concurrency Safeguards (Live Supabase DB)', () => {
  let adminPool: DatabasePool;
  let appPoolA: DatabasePool;
  let appPoolB: DatabasePool;

  let existingLiveAdminProfileId = '';
  let existingLiveAdminAssignmentId = '';

  beforeAll(async () => {
    adminPool = createDatabasePool(migrationUrl, { max: 2 });
    appPoolA = createDatabasePool(runtimeUrl, { max: 2 });
    appPoolB = createDatabasePool(runtimeUrl, { max: 2 });

    await seedDevelopmentDatabase(createDrizzleClient(adminPool));

    const res = await adminPool.query<{
      user_profile_id: string;
      assignment_id: string;
    }>(`
      SELECT paa.user_profile_id, paa.id AS assignment_id
      FROM app.platform_admin_assignments paa
      WHERE paa.status = 'active' AND paa.platform_role = 'platform_super_admin'
      LIMIT 1
    `);

    if (!res.rows[0]) {
      throw new Error('Expected at least 1 active platform_super_admin in live database.');
    }
    existingLiveAdminProfileId = res.rows[0].user_profile_id;
    existingLiveAdminAssignmentId = res.rows[0].assignment_id;
  }, 30_000);

  afterAll(async () => {
    await appPoolA.end();
    await appPoolB.end();
    await adminPool.end();
  }, 30_000);

  it('1. blocks ordinary runtime role from direct SELECT on platform_invitations and platform_settings', async () => {
    await expectRejectionMatching(
      withTransaction(appPoolA, (db) => db.execute(sql`SELECT * FROM app.platform_invitations`)),
      /permission denied/i,
    );
    await expectRejectionMatching(
      withTransaction(appPoolA, (db) => db.execute(sql`SELECT * FROM app.platform_settings`)),
      /permission denied/i,
    );
  });

  it('2. blocks non-admin caller from platform_get_overview and platform_get_settings', async () => {
    const nonAdminId = randomUUID();
    await expectRejectionMatching(
      withTransaction(appPoolA, (db) => dbPlatformGetOverview(db, nonAdminId)),
      /platform_super_admin authority is required/i,
    );
    await expectRejectionMatching(
      withTransaction(appPoolA, (db) => dbPlatformGetSettings(db, nonAdminId)),
      /platform_super_admin authority is required/i,
    );
  });

  it('3. serialises admin privilege mutations with pg_advisory_xact_lock and protects last active admin', async () => {
    // Part A: Concurrent two-connection attempt to revoke/suspend sole admin both fail cleanly.
    const results = await Promise.allSettled([
      withTransaction(appPoolA, (db) =>
        dbPlatformTransitionAdminAssignment(db, {
          actorUserId: existingLiveAdminProfileId,
          assignmentId: existingLiveAdminAssignmentId,
          action: 'revoke',
          reason: 'Concurrent safeguard probe A',
        }),
      ),
      withTransaction(appPoolB, (db) =>
        dbPlatformTransitionAdminAssignment(db, {
          actorUserId: existingLiveAdminProfileId,
          assignmentId: existingLiveAdminAssignmentId,
          action: 'suspend',
          reason: 'Concurrent safeguard probe B',
        }),
      ),
    ]);

    expect(results[0].status).toBe('rejected');
    expect(results[1].status).toBe('rejected');

    // Part B: Verify advisory lock 947261005 genuinely blocks concurrent mutation across pools.
    const holder = await appPoolA.connect();
    let blockedWaitMs = 0;
    try {
      await holder.query('BEGIN');
      await holder.query('SELECT pg_advisory_xact_lock(947261005)');

      const start = Date.now();
      const contenderPromise = withTransaction(appPoolB, (db) =>
        dbPlatformTransitionAdminAssignment(db, {
          actorUserId: existingLiveAdminProfileId,
          assignmentId: existingLiveAdminAssignmentId,
          action: 'suspend',
          reason: 'Advisory lock timing check',
        }),
      ).catch(() => {
        blockedWaitMs = Date.now() - start;
      });

      await new Promise((r) => setTimeout(r, 250));
      await holder.query('ROLLBACK');
      await contenderPromise;

      expect(blockedWaitMs).toBeGreaterThanOrEqual(180);
    } finally {
      holder.release();
    }

    const check = await adminPool.query<{ status: string }>(
      'SELECT status FROM app.platform_admin_assignments WHERE id = $1::uuid',
      [existingLiveAdminAssignmentId],
    );
    expect(check.rows[0]?.status).toBe('active');
  });

  it('4. atomically creates isolated tenant with settings, quota, default roles, lifecycle transitions, and tenant invite inside rolled-back app transaction', async () => {
    await withRolledBackAppTransaction(appPoolA, async (db, client) => {
      const slug = `it-tenant-${Date.now()}`;
      const tenantId = await dbPlatformCreateTenant(db, {
        actorUserId: existingLiveAdminProfileId,
        displayName: 'Integration Synthetic Tenant',
        legalName: 'Integration Synthetic Tenant Ltd',
        slug,
        tenantType: 'enterprise',
        countryCode: 'NG',
        timezone: 'Africa/Lagos',
        locale: 'en-GB',
        allocatedQuotaBytes: '53687091200',
        mfaRequired: true,
        sessionTimeoutMinutes: 480,
        defaultReviewCycleDays: 365,
        brandingConfig: { primaryBrandColor: '#764E01' },
      });

      // Under NOBYPASSRLS runtime role, tenant-scoped app.roles requires transaction tenant context.
      await client.query(`SELECT set_config('app.current_tenant_id', $1, true)`, [tenantId]);
      const roleCountRes = await client.query<{ cnt: string }>(
        'SELECT count(*)::text AS cnt FROM app.roles WHERE tenant_id = $1::uuid',
        [tenantId],
      );
      expect(Number(roleCountRes.rows[0]?.cnt ?? 0)).toBe(DEFAULT_ROLE_TEMPLATES.length);
      await client.query(`SELECT set_config('app.current_tenant_id', '', true)`);

      const suspendedStatus = await dbPlatformTransitionTenantStatus(db, {
        actorUserId: existingLiveAdminProfileId,
        tenantId,
        targetStatus: 'suspended',
        reason: 'Integration lifecycle test suspend',
      });
      expect(suspendedStatus).toBe('suspended');

      const activeStatus = await dbPlatformTransitionTenantStatus(db, {
        actorUserId: existingLiveAdminProfileId,
        tenantId,
        targetStatus: 'active',
        reason: 'Integration lifecycle test reactivate',
      });
      expect(activeStatus).toBe('active');

      const inviteId = await dbPlatformCreateTenantAdminInvitation(db, {
        actorUserId: existingLiveAdminProfileId,
        tenantId,
        emailNormalized: `tenant-it-${Date.now()}@example.test`,
        displayName: 'IT Tenant Admin',
        tokenHash: createHash('sha256').update(randomUUID()).digest('hex'),
        expiresAt: new Date(Date.now() + 86_400_000),
      });

      const scope = await dbPlatformRevokeInvitation(db, {
        actorUserId: existingLiveAdminProfileId,
        invitationId: inviteId,
        reason: 'Revoked during integration verification',
      });
      expect(scope).toBe('tenant');
    });
  });

  it('5. executes platform admin invitation -> duplicate check -> acceptance -> replay rejection -> safe revocation inside rolled-back app transaction', async () => {
    await withRolledBackAppTransaction(appPoolA, async (db, client) => {
      const inviteEmail = `plat-it-${Date.now()}@example.test`;
      const inviteAuthId = randomUUID();

      const inviteId = await dbPlatformCreateAdminInvitation(db, {
        actorUserId: existingLiveAdminProfileId,
        emailNormalized: inviteEmail,
        displayName: 'Disposable Admin',
        firstName: 'Disposable',
        lastName: 'Admin',
        tokenHash: createHash('sha256').update(randomUUID()).digest('hex'),
        expiresAt: new Date(Date.now() + 86_400_000),
      });

      // Duplicate pending platform invite must fail inside savepoint
      await client.query('SAVEPOINT dup_invite_check');
      await expectRejectionMatching(
        dbPlatformCreateAdminInvitation(db, {
          actorUserId: existingLiveAdminProfileId,
          emailNormalized: inviteEmail,
          displayName: 'Duplicate Admin',
          tokenHash: createHash('sha256').update(randomUUID()).digest('hex'),
          expiresAt: new Date(Date.now() + 86_400_000),
        }),
        /pending platform invitation already exists/i,
      );
      await client.query('ROLLBACK TO SAVEPOINT dup_invite_check');

      const accepted = await dbAcceptPlatformInvitation(db, {
        authUserId: inviteAuthId,
        emailNormalized: inviteEmail,
        invitationId: inviteId,
      });
      expect(accepted).not.toBeNull();
      expect(accepted?.assignment_id).toBeTruthy();

      // Replay acceptance must be rejected
      await client.query('SAVEPOINT replay_accept_check');
      await expectRejectionMatching(
        dbAcceptPlatformInvitation(db, {
          authUserId: inviteAuthId,
          emailNormalized: inviteEmail,
          invitationId: inviteId,
        }),
        /already been accepted|no valid pending platform invitation/i,
      );
      await client.query('ROLLBACK TO SAVEPOINT replay_accept_check');

      // Suspend & revoke temporary second admin succeeds while primary admin remains active
      const suspended = await dbPlatformTransitionAdminAssignment(db, {
        actorUserId: existingLiveAdminProfileId,
        assignmentId: accepted!.assignment_id,
        action: 'suspend',
        reason: 'Integration suspend test',
      });
      expect(suspended).toBe('suspended');

      const revoked = await dbPlatformTransitionAdminAssignment(db, {
        actorUserId: existingLiveAdminProfileId,
        assignmentId: accepted!.assignment_id,
        action: 'revoke',
        reason: 'Integration revoke test',
      });
      expect(revoked).toBe('revoked');
    });
  });
});
