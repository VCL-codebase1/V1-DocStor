import { z } from 'zod';

const optionalHttpUrl = z
  .string()
  .optional()
  .transform((value) => {
    const trimmed = value?.trim();
    return trimmed && trimmed.length > 0 ? trimmed : undefined;
  })
  .refine(
    (value) => {
      if (!value) return true;
      try {
        const parsed = new URL(value);
        return parsed.protocol === 'http:' || parsed.protocol === 'https:';
      } catch {
        return false;
      }
    },
    { message: 'Must be a valid http:// or https:// URL' },
  );

const optionalPublishableKey = z
  .string()
  .optional()
  .transform((value) => {
    const trimmed = value?.trim();
    return trimmed && trimmed.length > 0 ? trimmed : undefined;
  });

const webEnvSchema = z.object({
  NEXT_PUBLIC_APP_URL: z.string().url().default('http://localhost:3000'),
  NEXT_PUBLIC_API_URL: z.string().url().default('http://localhost:3001/api/v1'),
  NEXT_PUBLIC_SUPABASE_URL: optionalHttpUrl,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: optionalPublishableKey,
  NEXT_PUBLIC_MAX_UPLOAD_FILE_BYTES: z.coerce
    .number()
    .int()
    .min(1024)
    .max(104_857_600)
    .default(52_428_800),
});

export type WebEnv = z.infer<typeof webEnvSchema>;

function parseWebEnv(): WebEnv {
  const parsed = webEnvSchema.safeParse({
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL || undefined,
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL || undefined,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    NEXT_PUBLIC_MAX_UPLOAD_FILE_BYTES: process.env.NEXT_PUBLIC_MAX_UPLOAD_FILE_BYTES || undefined,
  });

  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid frontend environment configuration: ${issues}`);
  }

  return parsed.data;
}

export const webEnv = parseWebEnv();

export function isSupabaseBrowserConfigured(): boolean {
  return Boolean(webEnv.NEXT_PUBLIC_SUPABASE_URL && webEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
}
