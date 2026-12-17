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
    DB_CONNECT_TIMEOUT_MS: z.coerce.number().int().min(500).max(30000).default(5000),
    SUPABASE_URL: optionalHttpUrlSchema,
    SUPABASE_JWKS_URL: optionalHttpUrlSchema,
    SUPABASE_JWT_AUDIENCE: z.string().trim().min(1).default('authenticated'),
    SUPABASE_PUBLISHABLE_KEY: optionalTrimmedString,
    SUPABASE_SECRET_KEY: optionalTrimmedString,
    AUTH_RATE_LIMIT_TTL_MS: z.coerce.number().int().min(1000).max(300000).default(60000),
    AUTH_RATE_LIMIT_MAX: z.coerce.number().int().min(5).max(500).default(40),
  })
  .transform((env) => ({
    ...env,
    APP_ENV: env.APP_ENV ?? env.NODE_ENV,
    SWAGGER_ENABLED: env.SWAGGER_ENABLED ?? env.NODE_ENV !== 'production',
  }));

export type ApiEnv = z.infer<typeof apiEnvSchema>;
