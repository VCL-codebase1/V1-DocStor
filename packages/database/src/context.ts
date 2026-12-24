import { drizzle } from 'drizzle-orm/node-postgres';
import type { Pool, PoolClient } from 'pg';
import { z } from 'zod';
import type { DatabaseClient } from './client.js';
import * as schema from './schema/index.js';

const uuidSchema = z.string().uuid();

const DEFAULT_DB_RETRY_DELAYS_MS = [200, 500] as const;

const TRANSIENT_DB_ERROR_CODES = new Set([
  'ECONNRESET',
  'ECONNREFUSED',
  'ETIMEDOUT',
  'EAI_AGAIN',
  'ENOTFOUND',
  'EPIPE',
  '57P01',
  '57P02',
  '57P03',
  '08000',
  '08003',
  '08006',
]);

const TRANSIENT_DB_ERROR_MESSAGES = [
  'connection terminated unexpectedly',
  'timeout exceeded when trying to connect',
  'socket hang up',
  'client has encountered a connection error',
  'terminating connection due to administrator command',
] as const;

export interface TenantTransactionContext {
  tenantId: string;
  userId?: string;
}

function toError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function isTransientDatabaseConnectionError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const record = error as { code?: unknown; message?: unknown; cause?: unknown };
  const cause =
    record.cause && typeof record.cause === 'object'
      ? (record.cause as { code?: unknown; message?: unknown })
      : undefined;

  for (const code of [record.code, cause?.code]) {
    if (typeof code === 'string' && TRANSIENT_DB_ERROR_CODES.has(code)) {
      return true;
    }
  }

  const combined = `${typeof record.message === 'string' ? record.message : ''} ${
    typeof cause?.message === 'string' ? cause.message : ''
  }`.toLowerCase();
  return TRANSIENT_DB_ERROR_MESSAGES.some((fragment) => combined.includes(fragment));
}

async function connectWithRetry(
  pool: Pool,
  retryDelaysMs: readonly number[] = DEFAULT_DB_RETRY_DELAYS_MS,
): Promise<PoolClient> {
  for (let attempt = 0; attempt <= retryDelaysMs.length; attempt += 1) {
    try {
      return await pool.connect();
    } catch (error) {
      if (!isTransientDatabaseConnectionError(error) || attempt >= retryDelaysMs.length) {
        throw error;
      }
      const delayMs = retryDelaysMs[attempt] ?? 0;
      if (delayMs > 0) await sleep(delayMs);
    }
  }
  throw new Error('Unable to acquire database connection.');
}

async function connectAndBegin(
  pool: Pool,
  retryDelaysMs: readonly number[] = DEFAULT_DB_RETRY_DELAYS_MS,
): Promise<PoolClient> {
  for (let attempt = 0; attempt <= retryDelaysMs.length; attempt += 1) {
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      return client;
    } catch (error) {
      if (client) {
        client.release(toError(error));
      }
      if (!isTransientDatabaseConnectionError(error) || attempt >= retryDelaysMs.length) {
        throw error;
      }
      const delayMs = retryDelaysMs[attempt] ?? 0;
      if (delayMs > 0) await sleep(delayMs);
    }
  }
  throw new Error('Unable to start database transaction.');
}

async function runInClientTransaction<T>(
  pool: Pool,
  callback: (tx: DatabaseClient, client: PoolClient) => Promise<T>,
  retryDelaysMs: readonly number[] = DEFAULT_DB_RETRY_DELAYS_MS,
): Promise<T> {
  const client = await connectAndBegin(pool, retryDelaysMs);
  let releaseError: Error | undefined;
  try {
    const db = drizzle(client, { schema });
    const result = await callback(db, client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    if (isTransientDatabaseConnectionError(error)) {
      releaseError = toError(error);
    }
    try {
      await client.query('ROLLBACK');
    } catch (rollbackError) {
      // Discard broken socket when rollback cannot run.
      releaseError = releaseError ?? toError(rollbackError);
    }
    throw error;
  } finally {
    client.release(releaseError);
  }
}

/**
 * Checks out a single pooled client with transient connection retry and discards
 * broken sockets on connection errors. Suitable only for single-statement lookups
 * that do not rely on transaction-local tenant context.
 */
export async function withSingleClient<T>(
  pool: Pool,
  callback: (db: DatabaseClient) => Promise<T>,
  retryDelaysMs: readonly number[] = DEFAULT_DB_RETRY_DELAYS_MS,
): Promise<T> {
  const client = await connectWithRetry(pool, retryDelaysMs);
  let releaseError: Error | undefined;
  try {
    const db = drizzle(client, { schema });
    return await callback(db);
  } catch (error) {
    if (isTransientDatabaseConnectionError(error)) {
      releaseError = toError(error);
    }
    throw error;
  } finally {
    client.release(releaseError);
  }
}

/**
 * Executes database work inside a transaction without setting a tenant context
 * (for identity bootstrap lookups or explicit RLS fail-closed verification).
 */
export async function withTransaction<T>(
  pool: Pool,
  callback: (db: DatabaseClient) => Promise<T>,
  retryDelaysMs?: readonly number[],
): Promise<T> {
  return runInClientTransaction(pool, (db) => callback(db), retryDelaysMs);
}

/**
 * Establishes transaction-local tenant (and optional actor) context using
 * parameterised set_config(..., true) so pooled connections never leak context.
 */
export async function withTenantContext<T>(
  pool: Pool,
  context: TenantTransactionContext,
  callback: (db: DatabaseClient) => Promise<T>,
  retryDelaysMs?: readonly number[],
): Promise<T> {
  const tenantId = uuidSchema.parse(context.tenantId);
  const userId = context.userId ? uuidSchema.parse(context.userId) : null;

  return runInClientTransaction(
    pool,
    async (db, client) => {
      // Install both settings before issuing any RLS-protected SQL. Empty actor means no user.
      await client.query(
        "SELECT set_config('app.current_tenant_id', $1, true), set_config('app.current_user_id', $2, true)",
        [tenantId, userId ?? ''],
      );
      return callback(db);
    },
    retryDelaysMs,
  );
}
