import { z } from 'zod';
export const memberLookupQuerySchema = z.object({
  companyId: z.string().uuid().optional(),
  search: z.string().trim().max(120).optional(),
});
export const favouriteSchema = z.object({ favourite: z.boolean() }).strict();
