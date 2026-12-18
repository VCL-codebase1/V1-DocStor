import { apiEnvSchema, type ApiEnv } from './env.schema.js';

export function validateEnv(rawEnv: Record<string, unknown>): ApiEnv {
  const result = apiEnvSchema.safeParse(rawEnv);

  if (!result.success) {
    const formattedIssues = result.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid API environment configuration: ${formattedIssues}`);
  }

  return result.data;
}
