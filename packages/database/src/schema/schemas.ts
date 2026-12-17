import { pgSchema } from 'drizzle-orm/pg-core';

/** Dedicated schema for multi-tenant application business entities. */
export const appSchema = pgSchema('app');

/** Dedicated schema for immutable governance and security audit events. */
export const auditSchema = pgSchema('audit');
