import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool, type PoolConfig } from 'pg';
import * as schema from './schema/index.js';
import { validatePostgresUrl } from './env.js';

export type DatabaseSchema = typeof schema;
export type DatabaseClient = NodePgDatabase<DatabaseSchema>;
export type DatabasePool = Pool;

export interface DatabasePoolOptions {
  max?: number;
  connectionTimeoutMillis?: number;
  idleTimeoutMillis?: number;
  onError?: (error: Error) => void;
}

export function createDatabasePool(
  connectionString: string,
  options: DatabasePoolOptions = {},
): Pool {
  const validatedUrl = validatePostgresUrl(connectionString);
  const config: PoolConfig = {
    connectionString: validatedUrl,
    max: options.max ?? 10,
    connectionTimeoutMillis: options.connectionTimeoutMillis ?? 10_000,
    idleTimeoutMillis: options.idleTimeoutMillis ?? 20_000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000,
    allowExitOnIdle: true,
  };
  const pool = new Pool(config);
  pool.on('error', (error) => {
    options.onError?.(error);
  });
  return pool;
}

export function createDrizzleClient(pool: Pool): DatabaseClient {
  return drizzle(pool, { schema });
}
