import { z } from 'zod';

/**
 * Health check response contract shared between the API and clients.
 * Intentionally excludes credentials, secrets, hostnames, and filesystem paths.
 */
export const healthResponseSchema = z.object({
  service: z.string(),
  status: z.literal('ok'),
  version: z.string(),
  timestamp: z.string().datetime(),
  database: z.enum(['not_configured', 'connected', 'error']),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;
