import {
  executePlatformAdminBootstrap,
  type BootstrapStore,
  type BootstrapStoreTx,
  type SupabaseAdminAdapter,
} from './bootstrap-platform-admin.js';

function createInMemoryBootstrapEnv(initial?: {
  status?: 'not_started' | 'in_progress' | 'completed';
  email?: string | null;
  hasActiveAdmin?: boolean;
  existingAuthUserId?: string | null;
  failOnUpsert?: boolean;
}) {
  const state = {
    status: initial?.status ?? 'not_started',
    platformSuperAdminEmail: initial?.email ?? null,
    userProfileId: null as string | null,
    authUserId: null as string | null,
  };
  let hasActiveAdmin = initial?.hasActiveAdmin ?? false;
  let inviteCalls = 0;
  const auditLog: Array<{ eventType: string; outcome: string }> = [];

  const tx: BootstrapStoreTx = {
    async getSingletonState() {
      return { ...state };
    },
    async hasActivePlatformSuperAdmin() {
      return hasActiveAdmin;
    },
    async markInProgress(email) {
      state.status = 'in_progress';
      state.platformSuperAdminEmail = email;
    },
    async markFailed() {
      // Keeps status as in_progress for explicit --reconcile
    },
    async upsertAdminProfileAndAssignment({ authUserId }) {
      if (initial?.failOnUpsert) {
        throw new Error('Simulated DB upsert interruption');
      }
      hasActiveAdmin = true;
      state.authUserId = authUserId;
      state.userProfileId = '11111111-1111-4111-8111-111111111111';
      return {
        userProfileId: state.userProfileId,
        assignmentId: '22222222-2222-4222-8222-222222222222',
      };
    },
    async markCompleted({ email, userProfileId, authUserId }) {
      state.status = 'completed';
      state.platformSuperAdminEmail = email;
      state.userProfileId = userProfileId;
      state.authUserId = authUserId;
    },
    async recordBootstrapAudit(params) {
      auditLog.push({ eventType: params.eventType, outcome: params.outcome });
    },
  };

  const store: BootstrapStore = {
    async runInBootstrapLock(fn) {
      return fn(tx);
    },
    async recordStandaloneOutcome(params) {
      if (params.lastError && params.email) {
        state.status = 'in_progress';
        state.platformSuperAdminEmail = params.email;
      }
      auditLog.push({ eventType: params.eventType, outcome: params.outcome });
    },
  };

  const supabaseAdmin: SupabaseAdminAdapter = {
    async findAuthUserByEmail() {
      return initial?.existingAuthUserId ? { id: initial.existingAuthUserId } : null;
    },
    async inviteUserByEmail() {
      inviteCalls += 1;
      return { id: '33333333-3333-4333-8333-333333333333' };
    },
  };

  return { state, store, supabaseAdmin, auditLog, getInviteCalls: () => inviteCalls };
}

describe('Platform Administrator one-time bootstrap mechanism', () => {
  it('validates email input and rejects invalid addresses before touching state', async () => {
    const env = createInMemoryBootstrapEnv();
    await expect(
      executePlatformAdminBootstrap(
        { email: 'not-an-email' },
        { store: env.store, supabaseAdmin: env.supabaseAdmin },
      ),
    ).rejects.toThrow();
    expect(env.getInviteCalls()).toBe(0);
    expect(env.state.status).toBe('not_started');
  });

  it('provisions initial platform_super_admin cleanly via invite flow and records audit event', async () => {
    const env = createInMemoryBootstrapEnv();
    const result = await executePlatformAdminBootstrap(
      { email: 'First.Admin@example.test', displayName: 'Initial Operator' },
      { store: env.store, supabaseAdmin: env.supabaseAdmin },
    );

    expect(result.status).toBe('completed');
    expect(result.email).toBe('first.admin@example.test');
    expect(result.platformRole).toBe('platform_super_admin');
    expect(env.getInviteCalls()).toBe(1);
    expect(env.auditLog).toEqual([
      { eventType: 'platform.bootstrap.completed', outcome: 'success' },
    ]);
  });

  it('blocks repeated execution once bootstrap is completed and audits the rejection', async () => {
    const env = createInMemoryBootstrapEnv({
      status: 'completed',
      email: 'first.admin@example.test',
      hasActiveAdmin: true,
    });

    await expect(
      executePlatformAdminBootstrap(
        { email: 'second.admin@example.test', reconcile: true },
        { store: env.store, supabaseAdmin: env.supabaseAdmin },
      ),
    ).rejects.toThrow(/already been completed/i);

    expect(env.getInviteCalls()).toBe(0);
    expect(env.auditLog).toEqual([
      { eventType: 'platform.bootstrap.rejected_already_completed', outcome: 'denied' },
    ]);
  });

  it('handles partial failures safely and supports reconciliation with existing auth user', async () => {
    const failedEnv = createInMemoryBootstrapEnv({ failOnUpsert: true });
    await expect(
      executePlatformAdminBootstrap(
        { email: 'ops@example.test' },
        { store: failedEnv.store, supabaseAdmin: failedEnv.supabaseAdmin },
      ),
    ).rejects.toThrow(/Simulated DB upsert interruption/);

    expect(failedEnv.state.status).toBe('in_progress');
    expect(failedEnv.auditLog).toEqual([
      { eventType: 'platform.bootstrap.failed', outcome: 'failure' },
    ]);

    const reconcileEnv = createInMemoryBootstrapEnv({
      status: 'in_progress',
      email: 'ops@example.test',
      existingAuthUserId: '44444444-4444-4444-8444-444444444444',
    });

    await expect(
      executePlatformAdminBootstrap(
        { email: 'different@example.test', reconcile: true },
        { store: reconcileEnv.store, supabaseAdmin: reconcileEnv.supabaseAdmin },
      ),
    ).rejects.toThrow(/does not match/);

    const reconciled = await executePlatformAdminBootstrap(
      { email: 'ops@example.test', reconcile: true },
      { store: reconcileEnv.store, supabaseAdmin: reconcileEnv.supabaseAdmin },
    );
    expect(reconciled.reconciled).toBe(true);
    expect(reconcileEnv.getInviteCalls()).toBe(0);
  });
});
