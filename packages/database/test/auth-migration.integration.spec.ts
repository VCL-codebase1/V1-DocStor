import { randomUUID } from 'node:crypto';
import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';
import {
  createDatabasePool,
  createDrizzleClient,
  loadExternalEnvFile,
  withTransaction,
  type DatabasePool,
} from '../src/index.js';
import { SEED_IDS, seedDevelopmentDatabase } from '../src/seed.js';

loadExternalEnvFile();

const runtimeUrl = process.env.DATABASE_URL;
const migrationUrl = process.env.DATABASE_MIGRATION_URL;

if (!runtimeUrl || !migrationUrl) {
  throw new Error(
    'DATABASE_URL and DATABASE_MIGRATION_URL must be set to execute auth migration integration tests.',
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

describe('V1-DocStor Migration 0003 Auth, Privilege & SECURITY DEFINER Verification (Real Supabase DB)', () => {
  let adminPool: DatabasePool;
  let appPool: DatabasePool;

  const createdUserProfileIds: string[] = [];
  const createdInvitationIds: string[] = [];
  const createdTenantIds: string[] = [];

  beforeAll(async () => {
    adminPool = createDatabasePool(migrationUrl, { max: 2 });
    appPool = createDatabasePool(runtimeUrl, { max: 2 });
    await seedDevelopmentDatabase(createDrizzleClient(adminPool));
  }, 30_000);

  afterAll(async () => {
    // Clean up temporary non-audit test rows in reverse FK order.
    if (createdInvitationIds.length > 0) {
      await adminPool.query(
        'DELETE FROM app.invitation_role_assignments WHERE invitation_id = ANY($1::uuid[])',
        [createdInvitationIds],
      );
      await adminPool.query(
        'DELETE FROM app.invitation_company_assignments WHERE invitation_id = ANY($1::uuid[])',
        [createdInvitationIds],
      );
      await adminPool.query('DELETE FROM app.invitations WHERE id = ANY($1::uuid[])', [
        createdInvitationIds,
      ]);
    }
    if (createdUserProfileIds.length > 0) {
      await adminPool.query(
        'DELETE FROM app.role_assignments WHERE tenant_membership_id IN (SELECT id FROM app.tenant_memberships WHERE user_profile_id = ANY($1::uuid[]))',
        [createdUserProfileIds],
      );
      await adminPool.query(
        'DELETE FROM app.tenant_memberships WHERE user_profile_id = ANY($1::uuid[])',
        [createdUserProfileIds],
      );
      await adminPool.query('DELETE FROM app.user_profiles WHERE id = ANY($1::uuid[])', [
        createdUserProfileIds,
      ]);
    }
    if (createdTenantIds.length > 0) {
      await adminPool.query('DELETE FROM app.tenants WHERE id = ANY($1::uuid[])', [
        createdTenantIds,
      ]);
    }

    await appPool.end();
    await adminPool.end();
  }, 30_000);

  it('1. blocks ordinary runtime role from SELECT/INSERT/UPDATE/DELETE on app.platform_bootstrap_state', async () => {
    await expectRejectionMatching(
      withTransaction(appPool, (db) => db.execute(sql`SELECT * FROM app.platform_bootstrap_state`)),
      /permission denied/i,
    );

    await expectRejectionMatching(
      withTransaction(appPool, (db) =>
        db.execute(
          sql`INSERT INTO app.platform_bootstrap_state (singleton_key, status) VALUES (false, 'completed')`,
        ),
      ),
      /permission denied/i,
    );

    await expectRejectionMatching(
      withTransaction(appPool, (db) =>
        db.execute(sql`UPDATE app.platform_bootstrap_state SET status = 'completed'`),
      ),
      /permission denied/i,
    );

    await expectRejectionMatching(
      withTransaction(appPool, (db) => db.execute(sql`DELETE FROM app.platform_bootstrap_state`)),
      /permission denied/i,
    );
  });

  it('2. confirms Supabase Data API roles (PUBLIC, anon, authenticated, authenticator) lack EXECUTE on 0003 functions', async () => {
    const fnSignatures = [
      'app.get_platform_bootstrap_status()',
      'app.lookup_user_identity(uuid)',
      'app.list_user_workspaces(uuid)',
      'app.activate_user_profile(uuid, text, text, text)',
      'app.record_user_login(uuid)',
      'app.accept_pending_invitation(uuid, text, text, text, text, uuid)',
      'audit.record_security_event(uuid, uuid, text, text, text, text, text, text, jsonb)',
    ];

    for (const sig of fnSignatures) {
      const res = await adminPool.query<{
        pub_exec: boolean;
        anon_exec: boolean;
        auth_exec: boolean;
        authr_exec: boolean;
        app_exec: boolean;
        prosecdef: boolean;
      }>(
        `SELECT
          has_function_privilege('public', $1::regprocedure, 'EXECUTE') AS pub_exec,
          has_function_privilege('anon', $1::regprocedure, 'EXECUTE') AS anon_exec,
          has_function_privilege('authenticated', $1::regprocedure, 'EXECUTE') AS auth_exec,
          has_function_privilege('authenticator', $1::regprocedure, 'EXECUTE') AS authr_exec,
          has_function_privilege('v1_docstor_app', $1::regprocedure, 'EXECUTE') AS app_exec,
          (SELECT p.prosecdef FROM pg_proc p WHERE p.oid = $1::regprocedure) AS prosecdef`,
        [sig],
      );
      expect(res.rows[0]?.pub_exec).toBe(false);
      expect(res.rows[0]?.anon_exec).toBe(false);
      expect(res.rows[0]?.auth_exec).toBe(false);
      expect(res.rows[0]?.authr_exec).toBe(false);
      expect(res.rows[0]?.app_exec).toBe(true);
      expect(res.rows[0]?.prosecdef).toBe(true);
    }
  });

  it('3. exposes non-PII bootstrap status and reflects valid tenant count', async () => {
    const status = await withTransaction(appPool, async (db) => {
      const result = await db.execute(sql`SELECT * FROM app.get_platform_bootstrap_status()`);
      return result.rows[0] as { bootstrap_completed: boolean; tenant_count: string };
    });

    expect(typeof status.bootstrap_completed).toBe('boolean');
    expect(Number(status.tenant_count)).toBeGreaterThanOrEqual(2);
  });

  it('4. enforces profile activation boundaries (pending -> active, idempotent replay, rejects suspended/deactivated/unknown)', async () => {
    const pendingAuthId = randomUUID();
    const suspendedAuthId = randomUUID();
    const deactivatedAuthId = randomUUID();

    const inserted = await adminPool.query<{ id: string; status: string }>(
      `INSERT INTO app.user_profiles (auth_user_id, display_name, status)
       VALUES
         ($1::uuid, 'Pending Activate User', 'pending_activation'),
         ($2::uuid, 'Suspended Test User', 'suspended'),
         ($3::uuid, 'Deactivated Test User', 'deactivated')
       RETURNING id, status`,
      [pendingAuthId, suspendedAuthId, deactivatedAuthId],
    );
    inserted.rows.forEach((r) => createdUserProfileIds.push(r.id));

    // Pending account activates cleanly inside rolled-back app transaction
    const client = await appPool.connect();
    try {
      await client.query('BEGIN');

      const activated = await client.query<{ id: string; status: string; display_name: string }>(
        `SELECT * FROM app.activate_user_profile($1::uuid, 'Verified Name', 'Verified', 'Operator')`,
        [pendingAuthId],
      );
      expect(activated.rows[0]?.status).toBe('active');
      expect(activated.rows[0]?.display_name).toBe('Verified Name');

      // Replay must remain idempotent without overwriting display_name
      const replayed = await client.query<{ id: string; status: string; display_name: string }>(
        `SELECT * FROM app.activate_user_profile($1::uuid, 'Tampered Name', NULL, NULL)`,
        [pendingAuthId],
      );
      expect(replayed.rows[0]?.status).toBe('active');
      expect(replayed.rows[0]?.display_name).toBe('Verified Name');
    } finally {
      try {
        await client.query('ROLLBACK');
      } catch {
        // Ignore rollback failure on disconnected client.
      }
      client.release();
    }

    // Suspended user cannot self-reactivate
    await expectRejectionMatching(
      withTransaction(appPool, (db) =>
        db.execute(sql`SELECT * FROM app.activate_user_profile(${suspendedAuthId}::uuid)`),
      ),
      /suspended/i,
    );

    // Deactivated user cannot self-reactivate
    await expectRejectionMatching(
      withTransaction(appPool, (db) =>
        db.execute(sql`SELECT * FROM app.activate_user_profile(${deactivatedAuthId}::uuid)`),
      ),
      /deactivated/i,
    );

    // Unknown user cannot activate arbitrary profile
    await expectRejectionMatching(
      withTransaction(appPool, (db) =>
        db.execute(sql`SELECT * FROM app.activate_user_profile(${randomUUID()}::uuid)`),
      ),
      /not provisioned/i,
    );
  });

  it('5. lists only active tenant memberships in active/read_only tenants for the target user', async () => {
    const userAuthId = randomUUID();
    const suspendedTenantId = randomUUID();

    const profileRes = await adminPool.query<{ id: string }>(
      `INSERT INTO app.user_profiles (auth_user_id, display_name, status)
       VALUES ($1::uuid, 'Scoped Workspace Tester', 'active') RETURNING id`,
      [userAuthId],
    );
    const profileId = profileRes.rows[0]?.id ?? '';
    createdUserProfileIds.push(profileId);

    await adminPool.query(
      `INSERT INTO app.tenants (id, display_name, legal_name, slug, status, country_code)
       VALUES ($1::uuid, 'Suspended Org Test', 'Suspended Org Ltd', $2, 'suspended', 'GB')`,
      [suspendedTenantId, `suspended-test-${suspendedTenantId.slice(0, 8)}`],
    );
    createdTenantIds.push(suspendedTenantId);

    await adminPool.query(
      `INSERT INTO app.tenant_memberships (tenant_id, user_profile_id, status)
       VALUES
         ($1::uuid, $3::uuid, 'active'),
         ($2::uuid, $3::uuid, 'suspended'),
         ($4::uuid, $3::uuid, 'active')`,
      [SEED_IDS.tenantA.id, SEED_IDS.tenantB.id, profileId, suspendedTenantId],
    );

    const visibleWorkspaces = await withTransaction(appPool, async (db) => {
      const res = await db.execute(sql`SELECT * FROM app.list_user_workspaces(${profileId}::uuid)`);
      return res.rows as Array<{ tenant_id: string; tenant_lifecycle_status: string }>;
    });

    expect(visibleWorkspaces).toHaveLength(1);
    expect(visibleWorkspaces[0]?.tenant_id).toBe(SEED_IDS.tenantA.id);
    expect(visibleWorkspaces[0]?.tenant_lifecycle_status).toBe('active');
  });

  it('serializes competing platform and employee invitations and exposes only availability to the runtime role', async () => {
    const issuer = await adminPool.query<{ id: string }>(
      "INSERT INTO app.user_profiles (auth_user_id, display_name, status) VALUES ($1, 'Race Test Issuer', 'active') RETURNING id",
      [randomUUID()],
    );
    const inviter = issuer.rows[0]!.id;
    createdUserProfileIds.push(inviter);
    const email = randomUUID() + '@example.test';
    const available = async () =>
      (
        await appPool.query<{ available: boolean }>(
          'SELECT app.invitation_email_available($1) AS available',
          ['  ' + email.toUpperCase() + '  '],
        )
      ).rows[0]?.available;
    expect(await available()).toBe(true);
    const tenantId = randomUUID();
    const platformId = randomUUID();
    const hash = () => createHash('sha256').update(randomUUID()).digest('hex');
    const employeeSql = `INSERT INTO app.invitations (id,tenant_id,email_normalized,token_hash,invited_by_user_id,expires_at)
       VALUES ($1,$2,$3,$4,$5,now()+interval '1 day')`;
    try {
      const outcomes = await Promise.allSettled([
        adminPool.query(employeeSql, [tenantId, SEED_IDS.tenantA.id, email, hash(), inviter]),
        adminPool.query(
          `INSERT INTO app.platform_invitations (id,email_normalized,token_hash,invited_by_user_id,expires_at)
       VALUES ($1,$2,$3,$4,now()+interval '1 day')`,
          [platformId, email, hash(), inviter],
        ),
      ]);
      expect(outcomes.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
      expect(outcomes.find((x) => x.status === 'rejected')?.reason).toMatchObject({
        code: '23505',
        message: 'INVITATION_EMAIL_UNAVAILABLE',
      });
      expect(await available()).toBe(false);
      await expect(
        adminPool.query(employeeSql, [randomUUID(), SEED_IDS.tenantB.id, email, hash(), inviter]),
      ).rejects.toThrow('INVITATION_EMAIL_UNAVAILABLE');
    } finally {
      await adminPool.query(
        'DELETE FROM app.invitations WHERE email_normalized=$1 AND invited_by_user_id=$2',
        [email, inviter],
      );
      await adminPool.query('DELETE FROM app.platform_invitations WHERE id=$1', [platformId]);
    }
  });

  it('6. enforces invitation email matching, expiry, replay block, and zero platform privilege escalation', async () => {
    // Migration 0007 revalidates that the invitation issuer is an active member holding invite authority.
    const issuerRes = await adminPool.query<{ id: string }>(
      `INSERT INTO app.user_profiles (auth_user_id, display_name, status)
       VALUES ($1::uuid, 'Active Test Issuer', 'active')
       RETURNING id`,
      [randomUUID()],
    );
    const inviterProfileId = issuerRes.rows[0]?.id ?? '';
    createdUserProfileIds.push(inviterProfileId);

    const issuerMemRes = await adminPool.query<{ id: string }>(
      `INSERT INTO app.tenant_memberships (tenant_id, user_profile_id, membership_type, status)
       VALUES ($1::uuid, $2::uuid, 'employee', 'active')
       RETURNING id`,
      [SEED_IDS.tenantA.id, inviterProfileId],
    );
    const issuerMembershipId = issuerMemRes.rows[0]?.id ?? '';

    const adminRoleRow = await adminPool.query<{ id: string }>(
      `SELECT id FROM app.roles WHERE tenant_id = $1::uuid AND code = 'tenant_admin' LIMIT 1`,
      [SEED_IDS.tenantA.id],
    );
    await adminPool.query(
      `INSERT INTO app.role_assignments (tenant_id, tenant_membership_id, role_id, scope_type, status, granted_by_user_id)
       VALUES ($1::uuid, $2::uuid, $3::uuid, 'tenant', 'active', $4::uuid)`,
      [SEED_IDS.tenantA.id, issuerMembershipId, adminRoleRow.rows[0]?.id ?? '', inviterProfileId],
    );

    const validEmail = `invitee-${randomUUID().slice(0, 8)}@example.test`;
    const expiredEmail = `expired-${randomUUID().slice(0, 8)}@example.test`;
    const inviteeAuthId = randomUUID();

    const activeTokenHash = createHash('sha256').update(randomUUID()).digest('hex');
    const expiredTokenHash = createHash('sha256').update(randomUUID()).digest('hex');

    const roleRow = await adminPool.query<{ id: string }>(
      `SELECT id FROM app.roles WHERE tenant_id = $1::uuid AND code = 'standard_contributor' LIMIT 1`,
      [SEED_IDS.tenantA.id],
    );
    const contributorRoleId = roleRow.rows[0]?.id ?? '';

    const invRes = await adminPool.query<{ id: string }>(
      `INSERT INTO app.invitations (tenant_id, email_normalized, invited_display_name, token_hash, status, invited_by_user_id, created_at, expires_at)
       VALUES
         ($1::uuid, $2, 'Invited Tester', $3, 'pending', $4::uuid, now(), now() + interval '1 day'),
         ($1::uuid, $5, 'Expired Tester', $6, 'pending', $4::uuid, now() - interval '2 days', now() - interval '1 hour')
       RETURNING id`,
      [
        SEED_IDS.tenantA.id,
        validEmail,
        activeTokenHash,
        inviterProfileId,
        expiredEmail,
        expiredTokenHash,
      ],
    );
    const validInvId = invRes.rows[0]?.id ?? '';
    const expiredInvId = invRes.rows[1]?.id ?? '';
    createdInvitationIds.push(validInvId, expiredInvId);

    await adminPool.query(
      `INSERT INTO app.invitation_company_assignments (tenant_id, invitation_id, company_id, is_primary)
       VALUES ($1::uuid, $2::uuid, $3::uuid, true)`,
      [SEED_IDS.tenantA.id, validInvId, SEED_IDS.tenantA.holdingCompanyId],
    );
    await adminPool.query(
      `INSERT INTO app.invitation_role_assignments (tenant_id, invitation_id, role_id, scope_type, company_id)
       VALUES ($1::uuid, $2::uuid, $3::uuid, 'company', $4::uuid)`,
      [SEED_IDS.tenantA.id, validInvId, contributorRoleId, SEED_IDS.tenantA.holdingCompanyId],
    );

    const lookup = await appPool.query(
      'SELECT app.invitation_email_available($1) AS pending, app.invitation_email_available($2) AS expired',
      [validEmail, expiredEmail],
    );
    expect(lookup.rows[0]).toEqual({ pending: false, expired: true });
    // Expired invitation rejected
    await expectRejectionMatching(
      withTransaction(appPool, (db) =>
        db.execute(
          sql`SELECT * FROM app.accept_pending_invitation(${inviteeAuthId}::uuid, ${expiredEmail}, NULL, NULL, NULL, ${expiredInvId}::uuid)`,
        ),
      ),
      /No valid pending invitation/i,
    );

    // Wrong email mismatch rejected
    await expectRejectionMatching(
      withTransaction(appPool, (db) =>
        db.execute(
          sql`SELECT * FROM app.accept_pending_invitation(${inviteeAuthId}::uuid, 'attacker@example.test', NULL, NULL, NULL, ${validInvId}::uuid)`,
        ),
      ),
      /No valid pending invitation/i,
    );

    // Valid acceptance runs atomically inside rollback-safe transaction and blocks replay
    const client = await appPool.connect();
    try {
      await client.query('BEGIN');

      const accepted = await client.query<{
        user_profile_id: string;
        tenant_id: string;
        invitation_id: string;
      }>(
        `SELECT * FROM app.accept_pending_invitation($1::uuid, $2, 'Activated Invitee', NULL, NULL, $3::uuid)`,
        [inviteeAuthId, validEmail, validInvId],
      );

      expect(accepted.rows[0]?.tenant_id).toBe(SEED_IDS.tenantA.id);
      expect(accepted.rows[0]?.invitation_id).toBe(validInvId);

      // Must NOT create any platform admin assignment
      const identity = await client.query<{ platform_assignment_id: string | null }>(
        `SELECT platform_assignment_id FROM app.lookup_user_identity($1::uuid)`,
        [inviteeAuthId],
      );
      expect(identity.rows[0]?.platform_assignment_id).toBeNull();

      // Replay must be rejected
      await client.query('SAVEPOINT replay_check');
      await expectRejectionMatching(
        client.query(
          `SELECT * FROM app.accept_pending_invitation($1::uuid, $2, 'Replay', NULL, NULL, $3::uuid)`,
          [inviteeAuthId, validEmail, validInvId],
        ),
        /No valid pending invitation/i,
      );
      await client.query('ROLLBACK TO SAVEPOINT replay_check');
    } finally {
      try {
        await client.query('ROLLBACK');
      } catch {
        // Ignore rollback failure on disconnected client.
      }
      client.release();
    }
  });

  it('7. prevents forged platform_admin or mismatched system/user attribution in audit.record_security_event', async () => {
    const ordinaryProfileId = SEED_IDS.users.fixtureUserA.profileId;

    // Ordinary user cannot log event as platform_admin
    await expectRejectionMatching(
      withTransaction(appPool, (db) =>
        db.execute(
          sql`SELECT audit.record_security_event(NULL, ${ordinaryProfileId}::uuid, 'platform_admin', 'forged.platform.event', 'platform_console', 'test', 'success')`,
        ),
      ),
      /platform_super_admin/i,
    );

    // System event cannot specify an actor_user_id
    await expectRejectionMatching(
      withTransaction(appPool, (db) =>
        db.execute(
          sql`SELECT audit.record_security_event(NULL, ${ordinaryProfileId}::uuid, 'system', 'forged.system.event', 'auth', 'test', 'success')`,
        ),
      ),
      /must not specify actor_user_id/i,
    );

    // User event with non-existent user_profile UUID fails
    await expectRejectionMatching(
      withTransaction(appPool, (db) =>
        db.execute(
          sql`SELECT audit.record_security_event(NULL, ${randomUUID()}::uuid, 'user', 'forged.user.event', 'auth', 'test', 'denied')`,
        ),
      ),
      /does not resolve/i,
    );

    // Legitimate system security audit event works cleanly inside rolled-back verification transaction
    const client = await appPool.connect();
    try {
      await client.query('BEGIN');
      const res = await client.query<{ id: string }>(
        `SELECT audit.record_security_event(NULL, NULL, 'system', 'auth.verification.test', 'auth', 'probe', 'success', NULL, '{}'::jsonb) AS id`,
      );
      expect(res.rows[0]?.id).toBeTruthy();
    } finally {
      try {
        await client.query('ROLLBACK');
      } catch {
        // Ignore rollback failure on disconnected client.
      }
      client.release();
    }
  });
});
