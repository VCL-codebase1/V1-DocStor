import { createClient } from '@supabase/supabase-js';
import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { createDatabasePool, createDrizzleClient, type DatabaseClient } from './client.js';
import { withTransaction } from './context.js';
import { loadExternalEnvFile } from './env.js';
import {
  platformAdminAssignments,
  platformBootstrapState,
  userProfiles,
} from './schema/identity.js';
import { auditEvents } from './schema/audit.js';

const bootstrapInputSchema = z.object({
  email: z
    .string()
    .trim()
    .email('Provide a valid administrator email via --email=<address>')
    .transform((v) => v.toLowerCase()),
  displayName: z.string().trim().min(2).max(120).default('Platform Administrator'),
  redirectTo: z.string().url().optional(),
  reconcile: z.boolean().default(false),
});

export type BootstrapPlatformAdminInput = z.infer<typeof bootstrapInputSchema>;

export interface SupabaseAdminAdapter {
  findAuthUserByEmail(email: string): Promise<{ id: string } | null>;
  inviteUserByEmail(
    email: string,
    options: { displayName: string; redirectTo?: string },
  ): Promise<{ id: string }>;
}

export interface BootstrapStore {
  runInBootstrapLock<T>(fn: (tx: BootstrapStoreTx) => Promise<T>): Promise<T>;
  recordStandaloneOutcome(params: {
    email?: string;
    lastError?: string;
    actorUserId: string | null;
    outcome: 'success' | 'denied' | 'failure';
    eventType: string;
    targetEntityId: string;
    metadata: Record<string, unknown>;
  }): Promise<void>;
}

export interface BootstrapStoreTx {
  getSingletonState(): Promise<{
    status: string;
    platformSuperAdminEmail: string | null;
    userProfileId: string | null;
    authUserId: string | null;
  }>;
  hasActivePlatformSuperAdmin(): Promise<boolean>;
  markInProgress(email: string): Promise<void>;
  markFailed(message: string): Promise<void>;
  upsertAdminProfileAndAssignment(params: {
    authUserId: string;
    displayName: string;
    email: string;
  }): Promise<{ userProfileId: string; assignmentId: string }>;
  markCompleted(params: {
    email: string;
    userProfileId: string;
    authUserId: string;
  }): Promise<void>;
  recordBootstrapAudit(params: {
    actorUserId: string | null;
    outcome: 'success' | 'denied' | 'failure';
    eventType: string;
    targetEntityId: string;
    metadata: Record<string, unknown>;
  }): Promise<void>;
}

export interface BootstrapResult {
  status: 'completed';
  email: string;
  userProfileId: string;
  assignmentId: string;
  platformRole: 'platform_super_admin';
  reconciled: boolean;
  nextStep: string;
}

export async function executePlatformAdminBootstrap(
  rawInput: {
    email: string;
    displayName?: string;
    redirectTo?: string;
    reconcile?: boolean;
  },
  deps: {
    store: BootstrapStore;
    supabaseAdmin: SupabaseAdminAdapter;
  },
): Promise<BootstrapResult> {
  const input = bootstrapInputSchema.parse(rawInput);

  try {
    return await deps.store.runInBootstrapLock(async (tx) => {
      const state = await tx.getSingletonState();

      if (state.status === 'completed') {
        throw Object.assign(
          new Error(
            'Platform Administrator bootstrap has already been completed. Repeat execution is blocked.',
          ),
          {
            auditPayload: {
              actorUserId: null,
              outcome: 'denied' as const,
              eventType: 'platform.bootstrap.rejected_already_completed',
              targetEntityId: 'platform_bootstrap_state',
              metadata: { attempted_email_domain: input.email.split('@')[1] ?? 'unknown' },
            },
          },
        );
      }

      const alreadyAssigned = await tx.hasActivePlatformSuperAdmin();
      if (alreadyAssigned && !input.reconcile) {
        throw new Error(
          'An active platform_super_admin assignment already exists. Pass --reconcile only to finish an incomplete bootstrap.',
        );
      }

      if (state.status === 'in_progress' && !input.reconcile) {
        throw new Error(
          'A previous bootstrap attempt is in progress or failed midway. Re-run with --reconcile after verifying the target email.',
        );
      }

      if (
        state.status === 'in_progress' &&
        input.reconcile &&
        state.platformSuperAdminEmail &&
        state.platformSuperAdminEmail !== input.email
      ) {
        throw Object.assign(
          new Error('Reconciliation email does not match the previously started bootstrap email.'),
          {
            auditPayload: {
              actorUserId: null,
              outcome: 'denied' as const,
              eventType: 'platform.bootstrap.reconcile_email_mismatch',
              targetEntityId: 'platform_bootstrap_state',
              metadata: { attempted_email_domain: input.email.split('@')[1] ?? 'unknown' },
            },
          },
        );
      }

      await tx.markInProgress(input.email);

      let authUser = await deps.supabaseAdmin.findAuthUserByEmail(input.email);
      if (!authUser) {
        authUser = await deps.supabaseAdmin.inviteUserByEmail(input.email, {
          displayName: input.displayName,
          redirectTo: input.redirectTo,
        });
      }

      const { userProfileId, assignmentId } = await tx.upsertAdminProfileAndAssignment({
        authUserId: authUser.id,
        displayName: input.displayName,
        email: input.email,
      });

      await tx.markCompleted({
        email: input.email,
        userProfileId,
        authUserId: authUser.id,
      });

      await tx.recordBootstrapAudit({
        actorUserId: null,
        outcome: 'success',
        eventType: 'platform.bootstrap.completed',
        targetEntityId: assignmentId,
        metadata: {
          platform_role: 'platform_super_admin',
          target_user_profile_id: userProfileId,
          reconciled: input.reconcile,
          mfa_required_for_console: true,
        },
      });

      return {
        status: 'completed',
        email: input.email,
        userProfileId,
        assignmentId,
        platformRole: 'platform_super_admin',
        reconciled: input.reconcile,
        nextStep:
          'Administrator must accept the invitation email, activate their account, and complete MFA enrolment before accessing /platform.',
      };
    });
  } catch (error) {
    const customPayload = (
      error as {
        auditPayload?: {
          actorUserId: string | null;
          outcome: 'denied' | 'failure';
          eventType: string;
          targetEntityId: string;
          metadata: Record<string, unknown>;
        };
      }
    ).auditPayload;
    const safeMessage =
      error instanceof Error ? error.message.slice(0, 240) : 'Unknown bootstrap failure';

    await deps.store.recordStandaloneOutcome(
      customPayload ?? {
        email: input.email,
        lastError: safeMessage,
        actorUserId: null,
        outcome: 'failure',
        eventType: 'platform.bootstrap.failed',
        targetEntityId: 'platform_bootstrap_state',
        metadata: { reason: safeMessage },
      },
    );
    throw error;
  }
}

function createDrizzleBootstrapStore(
  db: DatabaseClient,
  pool: ReturnType<typeof createDatabasePool>,
): BootstrapStore {
  void db;
  return {
    async runInBootstrapLock<T>(fn: (tx: BootstrapStoreTx) => Promise<T>): Promise<T> {
      return withTransaction(pool, async (txDb) => {
        await txDb.execute(sql`SELECT pg_advisory_xact_lock(947261004)`);
        await txDb.execute(
          sql`INSERT INTO app.platform_bootstrap_state (singleton_key, status) VALUES (true, 'not_started') ON CONFLICT (singleton_key) DO NOTHING`,
        );

        const tx: BootstrapStoreTx = {
          async getSingletonState() {
            const [row] = await txDb
              .select({
                status: platformBootstrapState.status,
                platformSuperAdminEmail: platformBootstrapState.platformSuperAdminEmail,
                userProfileId: platformBootstrapState.userProfileId,
                authUserId: platformBootstrapState.authUserId,
              })
              .from(platformBootstrapState)
              .where(eq(platformBootstrapState.singletonKey, true))
              .limit(1);

            if (!row) {
              throw new Error('Platform bootstrap state row could not be initialised.');
            }
            return row;
          },

          async hasActivePlatformSuperAdmin() {
            const rows = await txDb
              .select({ id: platformAdminAssignments.id })
              .from(platformAdminAssignments)
              .where(
                sql`${platformAdminAssignments.platformRole} = 'platform_super_admin' AND ${platformAdminAssignments.status} = 'active'`,
              )
              .limit(1);
            return rows.length > 0;
          },

          async markInProgress(email: string) {
            await txDb
              .update(platformBootstrapState)
              .set({
                status: 'in_progress',
                platformSuperAdminEmail: email,
                attemptCount: sql`${platformBootstrapState.attemptCount} + 1`,
                startedAt: new Date(),
                lastError: null,
                updatedAt: new Date(),
              })
              .where(eq(platformBootstrapState.singletonKey, true));
          },

          async markFailed(message: string) {
            await txDb
              .update(platformBootstrapState)
              .set({
                lastError: message,
                updatedAt: new Date(),
              })
              .where(eq(platformBootstrapState.singletonKey, true));
          },

          async upsertAdminProfileAndAssignment({ authUserId, displayName }) {
            const existingProfiles = await txDb
              .select({ id: userProfiles.id, status: userProfiles.status })
              .from(userProfiles)
              .where(eq(userProfiles.authUserId, authUserId))
              .limit(1);

            let userProfileId: string;
            if (existingProfiles[0]) {
              if (
                existingProfiles[0].status === 'suspended' ||
                existingProfiles[0].status === 'deactivated'
              ) {
                throw new Error('Target profile is suspended or deactivated.');
              }
              userProfileId = existingProfiles[0].id;
            } else {
              const [created] = await txDb
                .insert(userProfiles)
                .values({
                  authUserId,
                  displayName,
                  status: 'pending_activation',
                })
                .returning({ id: userProfiles.id });
              if (!created) {
                throw new Error('Failed to insert platform administrator user_profile.');
              }
              userProfileId = created.id;
            }

            const existingAssignment = await txDb
              .select({ id: platformAdminAssignments.id })
              .from(platformAdminAssignments)
              .where(
                sql`${platformAdminAssignments.userProfileId} = ${userProfileId} AND ${platformAdminAssignments.platformRole} = 'platform_super_admin' AND ${platformAdminAssignments.status} = 'active'`,
              )
              .limit(1);

            if (existingAssignment[0]) {
              return { userProfileId, assignmentId: existingAssignment[0].id };
            }

            const [assignment] = await txDb
              .insert(platformAdminAssignments)
              .values({
                userProfileId,
                platformRole: 'platform_super_admin',
                status: 'active',
                grantedByUserId: null,
              })
              .returning({ id: platformAdminAssignments.id });

            if (!assignment) {
              throw new Error('Failed to insert platform_super_admin assignment.');
            }
            return { userProfileId, assignmentId: assignment.id };
          },

          async markCompleted({ email, userProfileId, authUserId }) {
            await txDb
              .update(platformBootstrapState)
              .set({
                status: 'completed',
                platformSuperAdminEmail: email,
                userProfileId,
                authUserId,
                completedAt: new Date(),
                lastError: null,
                updatedAt: new Date(),
              })
              .where(eq(platformBootstrapState.singletonKey, true));
          },

          async recordBootstrapAudit(params) {
            await txDb.insert(auditEvents).values({
              tenantId: null,
              actorUserId: params.actorUserId,
              actorType: 'system',
              eventType: params.eventType,
              targetEntityType: 'platform_admin_assignment',
              targetEntityId: params.targetEntityId,
              outcome: params.outcome,
              metadata: params.metadata,
            });
          },
        };

        return fn(tx);
      });
    },

    async recordStandaloneOutcome(params) {
      await withTransaction(pool, async (txDb) => {
        if (params.lastError && params.email) {
          await txDb
            .update(platformBootstrapState)
            .set({
              status: 'in_progress',
              platformSuperAdminEmail: params.email,
              lastError: params.lastError,
              attemptCount: sql`${platformBootstrapState.attemptCount} + 1`,
              updatedAt: new Date(),
            })
            .where(
              sql`${platformBootstrapState.singletonKey} = true AND ${platformBootstrapState.status} <> 'completed'`,
            );
        }

        await txDb.insert(auditEvents).values({
          tenantId: null,
          actorUserId: params.actorUserId,
          actorType: 'system',
          eventType: params.eventType,
          targetEntityType: 'platform_admin_assignment',
          targetEntityId: params.targetEntityId,
          outcome: params.outcome,
          metadata: params.metadata,
        });
      });
    },
  };
}

function parseCliArgs(argv: string[]): {
  email: string;
  displayName?: string;
  reconcile: boolean;
} {
  let email = '';
  let displayName: string | undefined;
  let reconcile = false;

  for (const arg of argv) {
    if (arg.startsWith('--email=')) {
      email = arg.slice('--email='.length);
    } else if (arg.startsWith('--display-name=')) {
      displayName = arg.slice('--display-name='.length);
    } else if (arg === '--reconcile') {
      reconcile = true;
    }
  }

  return { email, displayName, reconcile };
}

async function runCli(): Promise<void> {
  loadExternalEnvFile();
  const migrationUrl = process.env.DATABASE_MIGRATION_URL;
  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseSecretKey = process.env.SUPABASE_SECRET_KEY;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;

  if (!migrationUrl || !supabaseUrl || !supabaseSecretKey) {
    throw new Error(
      'Missing required environment variables: DATABASE_MIGRATION_URL, SUPABASE_URL, SUPABASE_SECRET_KEY.',
    );
  }

  const cliArgs = parseCliArgs(process.argv.slice(2));
  const resolvedAppUrl = (appUrl?.trim() || 'http://localhost:3000').replace(/\/$/, '');
  const redirectTo = `${resolvedAppUrl}/auth/activate`;

  const supabase = createClient(supabaseUrl, supabaseSecretKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const supabaseAdmin: SupabaseAdminAdapter = {
    async findAuthUserByEmail(email) {
      let page = 1;
      while (page <= 10) {
        const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
        if (error) {
          throw new Error(`Supabase user lookup failed: ${error.message}`);
        }
        const match = data.users.find((u) => u.email?.toLowerCase() === email);
        if (match) {
          return { id: match.id };
        }
        if (data.users.length < 200) {
          break;
        }
        page += 1;
      }
      return null;
    },

    async inviteUserByEmail(email, options) {
      const { data, error } = await supabase.auth.admin.inviteUserByEmail(email, {
        data: { display_name: options.displayName, bootstrap_role: 'platform_super_admin' },
        redirectTo: options.redirectTo,
      });
      if (error || !data.user) {
        throw new Error(`Supabase invitation failed: ${error?.message ?? 'Unknown error'}`);
      }
      return { id: data.user.id };
    },
  };

  const pool = createDatabasePool(migrationUrl, { max: 2 });
  const db = createDrizzleClient(pool);
  try {
    const result = await executePlatformAdminBootstrap(
      { ...cliArgs, redirectTo },
      { store: createDrizzleBootstrapStore(db, pool), supabaseAdmin },
    );
    // Deliberately print non-sensitive identifiers only; never output tokens or credentials.
    console.info(JSON.stringify(result, null, 2));
  } finally {
    await pool.end();
  }
}

const isEntrypoint =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1]?.includes('bootstrap-platform-admin');

if (isEntrypoint) {
  runCli().catch((err: unknown) => {
    console.error('[admin:bootstrap] Error:', err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
