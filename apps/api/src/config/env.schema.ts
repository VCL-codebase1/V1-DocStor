import { z } from 'zod';

const booleanStringSchema = z
  .union([z.boolean(), z.enum(['true', 'false', '1', '0', ''])])
  .optional()
  .transform((value) => {
    if (typeof value === 'boolean') return value;
    if (value === 'true' || value === '1') return true;
    if (value === 'false' || value === '0') return false;
    return undefined;
  });

const optionalTrimmedString = z
  .string()
  .optional()
  .transform((value) => {
    const trimmed = value?.trim();
    return trimmed && trimmed.length > 0 ? trimmed : undefined;
  });

const optionalPostgresUrlSchema = optionalTrimmedString.refine(
  (value) => {
    if (!value) return true;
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
    message: 'Must be a valid postgresql:// or postgres:// URL including database name',
  },
);

const optionalHttpUrlSchema = optionalTrimmedString.refine(
  (value) => {
    if (!value) return true;
    try {
      const parsed = new URL(value);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  },
  {
    message: 'Must be a valid http:// or https:// URL',
  },
);

const originListSchema = z
  .string()
  .default('http://localhost:3000')
  .transform((raw) =>
    raw
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean),
  )
  .refine((origins) => origins.length > 0, {
    message: 'CORS_ORIGIN must include at least one valid origin URL',
  })
  .refine(
    (origins) =>
      origins.every((origin) => {
        try {
          const parsed = new URL(origin);
          return parsed.protocol === 'http:' || parsed.protocol === 'https:';
        } catch {
          return false;
        }
      }),
    {
      message: 'Every entry in CORS_ORIGIN must be a valid http:// or https:// URL',
    },
  );

export const apiEnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    APP_ENV: z.enum(['development', 'staging', 'production', 'test']).optional(),
    PORT: z.coerce.number().int().min(1).max(65535).default(3001),
    CORS_ORIGIN: originListSchema,
    APP_VERSION: z.string().trim().min(1).default('0.1.0'),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    SWAGGER_ENABLED: booleanStringSchema,
    DATABASE_URL: optionalPostgresUrlSchema,
    DATABASE_MIGRATION_URL: optionalPostgresUrlSchema,
    DB_POOL_MAX: z.coerce.number().int().min(1).max(50).default(10),
    DB_CONNECT_TIMEOUT_MS: z.coerce.number().int().min(500).max(30000).default(10000),
    SUPABASE_URL: optionalHttpUrlSchema,
    SUPABASE_JWKS_URL: optionalHttpUrlSchema,
    SUPABASE_JWT_AUDIENCE: z.string().trim().min(1).default('authenticated'),
    SUPABASE_PUBLISHABLE_KEY: optionalTrimmedString,
    SUPABASE_SECRET_KEY: optionalTrimmedString,
    AUTH_RATE_LIMIT_TTL_MS: z.coerce.number().int().min(1000).max(300000).default(60000),
    AUTH_RATE_LIMIT_MAX: z.coerce.number().int().min(5).max(500).default(40),
    APP_BASE_URL: optionalHttpUrlSchema,
    RESEND_API_KEY: optionalTrimmedString,
    EMAIL_FROM_ADDRESS: z.string().trim().email().default('security@docstor.vctl.ng'),
    EMAIL_FROM_NAME: z.string().trim().min(1).max(120).default('Docstor Security'),
    EMAIL_REPLY_TO: z.string().trim().email().optional(),
    EMAIL_NOTIFICATIONS_FROM: z
      .string()
      .trim()
      .min(3)
      .default('Docstor Notifications <notifications@docstor.vctl.ng>'),
    WEB_PUSH_VAPID_PUBLIC_KEY: optionalTrimmedString,
    WEB_PUSH_VAPID_PRIVATE_KEY: optionalTrimmedString,
    WEB_PUSH_SUBJECT: z.string().trim().min(3).default('mailto:security@docstor.vctl.ng'),
    PRIVILEGED_SESSION_IDLE_MINUTES: z.coerce.number().int().min(5).max(1440).default(30),
    PRIVILEGED_SESSION_MAX_HOURS: z.coerce.number().int().min(1).max(72).default(12),
    STEP_UP_MAX_AGE_MINUTES: z.coerce.number().int().min(1).max(60).default(15),
    SUPABASE_STORAGE_QUARANTINE_BUCKET: z.string().trim().min(1).default('document-quarantine'),
    SUPABASE_STORAGE_FILES_BUCKET: z.string().trim().min(1).default('document-files'),
    MAX_UPLOAD_FILE_BYTES: z.coerce.number().int().min(1024).max(104_857_600).default(52_428_800),
    UPLOAD_SESSION_TTL_MINUTES: z.coerce.number().int().min(5).max(120).default(15),
    SIGNED_URL_TTL_SECONDS: z.coerce.number().int().min(15).max(300).default(60),
    HIGHLY_RESTRICTED_SIGNED_URL_TTL_SECONDS: z.coerce.number().int().min(10).max(120).default(30),
    CLAMD_HOST: optionalTrimmedString,
    CLAMD_PORT: z.coerce.number().int().min(1).max(65535).default(3310),
    CLAMD_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(15000),
    DOCUMENT_WORKER_ENABLED: booleanStringSchema,
    DOCUMENT_WORKER_POLL_MS: z.coerce.number().int().min(1000).max(60000).default(5000),
    DOCUMENT_WORKER_STALE_LOCK_SECONDS: z.coerce.number().int().min(30).max(3600).default(300),
    ALLOW_SYNTHETIC_FIXTURE_VERIFICATION: booleanStringSchema,
    GEMINI_API_KEY: optionalTrimmedString,
    GEMINI_MODEL: z.string().trim().min(1).default('gemini-helium'),
    GEMINI_API_BASE_URL: z
      .string()
      .trim()
      .url()
      .default('https://generativelanguage.googleapis.com/v1'),
    GEMINI_TIMEOUT_MS: z.coerce.number().int().min(5000).max(180000).default(120000),
  })
  .transform((env) => ({
    ...env,
    APP_ENV: env.APP_ENV ?? env.NODE_ENV,
    APP_BASE_URL: env.APP_BASE_URL ?? env.CORS_ORIGIN[0] ?? 'http://localhost:3000',
    SWAGGER_ENABLED: env.SWAGGER_ENABLED ?? env.NODE_ENV !== 'production',
    DOCUMENT_WORKER_ENABLED: env.DOCUMENT_WORKER_ENABLED ?? env.NODE_ENV !== 'test',
    ALLOW_SYNTHETIC_FIXTURE_VERIFICATION:
      (env.APP_ENV ?? env.NODE_ENV) === 'production'
        ? false
        : (env.ALLOW_SYNTHETIC_FIXTURE_VERIFICATION ?? false),
  }));

export type ApiEnv = z.infer<typeof apiEnvSchema>;
