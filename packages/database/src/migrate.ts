import { resolve } from 'node:path';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { createDatabasePool, createDrizzleClient } from './client.js';
import { loadExternalEnvFile } from './env.js';

async function main(): Promise<void> {
  loadExternalEnvFile();

  const appEnv = process.env.APP_ENV ?? process.env.NODE_ENV ?? 'development';
  if (appEnv === 'production' && process.env.ALLOW_PROD_MIGRATIONS !== 'true') {
    throw new Error(
      'Refusing to execute migrations automatically against production without ALLOW_PROD_MIGRATIONS=true.',
    );
  }

  const migrationUrl = process.env.DATABASE_MIGRATION_URL;
  if (!migrationUrl) {
    throw new Error('DATABASE_MIGRATION_URL must be set before running database migrations.');
  }

  const migrationsFolder = resolve(import.meta.dirname, '../drizzle');
  const pool = createDatabasePool(migrationUrl, { max: 1 });
  try {
    const db = createDrizzleClient(pool);
    await migrate(db, { migrationsFolder });
    console.log('Database migrations applied cleanly.');
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'Unknown migration error';
  console.error(`Migration failed: ${message}`);
  process.exit(1);
});
