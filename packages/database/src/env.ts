import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const postgresUrlSchema = z
  .string()
  .trim()
  .refine(
    (value) => {
      try {
        const parsed = new URL(value);
        return (
          (parsed.protocol === 'postgresql:' || parsed.protocol === 'postgres:') &&
          parsed.pathname.length > 1
        );
      } catch {
        return false;
      }
    },
    {
      message:
        'Must be a valid postgresql:// or postgres:// connection URL including database name',
    },
  );

export function validatePostgresUrl(url: string): string {
  return postgresUrlSchema.parse(url);
}

/**
 * Loads key=value pairs from an external env file or workspace root .env
 * into process.env without overwriting already-defined environment variables.
 */
export function loadExternalEnvFile(explicitPath?: string): boolean {
  const workspaceEnvPath = resolve(dirname(fileURLToPath(import.meta.url)), '../../../.env');
  const candidatePath = explicitPath ?? process.env.V1_DOCSTOR_ENV_FILE;
  const targetPath =
    candidatePath && existsSync(candidatePath)
      ? candidatePath
      : !explicitPath && !process.env.V1_DOCSTOR_ENV_FILE && existsSync(workspaceEnvPath)
        ? workspaceEnvPath
        : undefined;

  if (!targetPath || !existsSync(targetPath)) {
    return false;
  }

  const contents = readFileSync(targetPath, 'utf8');
  for (const rawLine of contents.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;

    const key = line.slice(0, eqIndex).trim();
    if (!/^[A-Z0-9_]+$/i.test(key)) continue;

    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }

  return true;
}

/** Safely serialises bigint byte counts for JSON transport without IEEE-754 precision loss. */
export function serializeBytes(value: bigint): string {
  if (value < 0n) {
    throw new RangeError('Byte count cannot be negative');
  }
  return value.toString(10);
}

export function parseBytes(value: string | number | bigint): bigint {
  const parsed = typeof value === 'bigint' ? value : BigInt(value);
  if (parsed < 0n) {
    throw new RangeError('Byte count cannot be negative');
  }
  return parsed;
}
