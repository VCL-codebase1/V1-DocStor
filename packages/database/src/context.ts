import { drizzle } from 'drizzle-orm/node-postgres';
import type { Pool, PoolClient } from 'pg';
import { z } from 'zod';
import type { DatabaseClient } from './client.js';
import * as schema from './schema/index.js';

const uuidSchema = z.string().uuid();

export interface TenantTransactionContext {
  tenantId: string;
  userId?: string;
}

async function runInClientTransaction<T>(
  pool: Pool,
  callback: (tx: DatabaseClient, client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const db = drizzle(client, { schema });
    const result = await callback(db, client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Preserve the original failure when rollback cannot run on a broken connection.
    }
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Executes database work inside a transaction without setting a tenant context
 * (for identity bootstrap lookups or explicit RLS fail-closed verification).
 */
export async function withTransaction<T>(
  pool: Pool,
  callback: (db: DatabaseClient) => Promise<T>,
): Promise<T> {
  return runInClientTransaction(pool, (db) => callback(db));
}

/**
 * Establishes transaction-local tenant (and optional actor) context using
 * parameterised set_config(..., true) so pooled connections never leak context.
 */
export async function withTenantContext<T>(
  pool: Pool,
  context: TenantTransactionContext,
  callback: (db: DatabaseClient) => Promise<T>,
): Promise<T> {
  const tenantId = uuidSchema.parse(context.tenantId);
  const userId = context.userId ? uuidSchema.parse(context.userId) : null;

  return runInClientTransaction(pool, async (db, client) => {
    // Install both settings before issuing any RLS-protected SQL. Empty actor means no user.
    await client.query(
      "SELECT set_config('app.current_tenant_id', $1, true), set_config('app.current_user_id', $2, true)",
      [tenantId, userId ?? ''],
    );
    return callback(db);
  });
}
