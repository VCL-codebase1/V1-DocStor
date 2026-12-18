import { z } from 'zod';

export const databaseConnectionStatusSchema = z.enum(['not_configured', 'connected', 'error']);
export type DatabaseConnectionStatus = z.infer<typeof databaseConnectionStatusSchema>;

/**
 * Health check response contract shared between the API and clients.
 * Intentionally excludes credentials, secrets, hostnames, and filesystem paths.
 */
export const healthResponseSchema = z.object({
  service: z.string(),
  status: z.literal('ok'),
  version: z.string(),
  timestamp: z.string().datetime(),
  database: databaseConnectionStatusSchema,
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;

export const readinessResponseSchema = z.object({
  service: z.string(),
  status: z.enum(['ready', 'not_ready']),
  version: z.string(),
  timestamp: z.string().datetime(),
  checks: z.object({
    database: z.object({
      configured: z.boolean(),
      reachable: z.boolean(),
      status: databaseConnectionStatusSchema,
    }),
  }),
});

export type ReadinessResponse = z.infer<typeof readinessResponseSchema>;
