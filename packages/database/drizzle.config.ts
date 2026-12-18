import { defineConfig } from 'drizzle-kit';
import { loadExternalEnvFile } from './src/env.js';

loadExternalEnvFile();

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/schema/index.ts',
  out: './drizzle',
  schemaFilter: ['app', 'audit'],
  strict: true,
  verbose: true,
  dbCredentials: {
    url:
      process.env.DATABASE_MIGRATION_URL ??
      'postgresql://v1_docstor_migrator:placeholder@127.0.0.1:5433/v1_docstor_dev',
  },
});
