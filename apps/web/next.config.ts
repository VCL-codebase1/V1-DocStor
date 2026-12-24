import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

const ALLOWED_PUBLIC_KEYS = [
  'NEXT_PUBLIC_APP_URL',
  'NEXT_PUBLIC_API_URL',
  'NEXT_PUBLIC_SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
  'NEXT_PUBLIC_MAX_UPLOAD_FILE_BYTES',
] as const;

function loadPublicEnvDefaults(): Record<string, string> {
  const result: Record<string, string> = {};
  const rootEnvPath = resolve(dirname(fileURLToPath(import.meta.url)), '../../.env');
  const fileValues: Record<string, string> = {};

  if (existsSync(rootEnvPath)) {
    const content = readFileSync(rootEnvPath, 'utf8');
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eqIdx = line.indexOf('=');
      if (eqIdx <= 0) continue;
      const key = line.slice(0, eqIdx).trim();
      if (!(ALLOWED_PUBLIC_KEYS as readonly string[]).includes(key)) continue;
      let val = line.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (val.length > 0) {
        fileValues[key] = val;
      }
    }
  }

  for (const key of ALLOWED_PUBLIC_KEYS) {
    const resolved = process.env[key]?.trim() || fileValues[key];
    if (resolved) {
      result[key] = resolved;
    }
  }

  return result;
}

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@v1-docstor/contracts'],
  env: loadPublicEnvDefaults(),
};

export default nextConfig;
