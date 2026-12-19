import { BadRequestException } from '@nestjs/common';
import type { ZodType } from 'zod';

export function parsePlatformInput<T>(schema: ZodType<T>, raw: unknown, label: string): T {
  const parsed = schema.safeParse(raw ?? {});
  if (!parsed.success) {
    throw new BadRequestException({
      code: 'VALIDATION_FAILED',
      message: parsed.error.issues[0]?.message ?? `Invalid ${label}.`,
    });
  }
  return parsed.data;
}
