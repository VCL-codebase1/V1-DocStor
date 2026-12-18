import { z } from 'zod';

/** Browser-safe representation of positive/zero PostgreSQL bigint byte counters. */
export const storageQuotaBytesSchema = z
  .string()
  .regex(/^\d+$/, 'Storage byte counts must be non-negative base-10 integer strings');

export type StorageQuotaBytes = z.infer<typeof storageQuotaBytesSchema>;
