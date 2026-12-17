import {
  type CanActivate,
  type ExecutionContext,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import type { ApiEnv } from '../../config/env.schema.js';

@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly hits = new Map<string, number[]>();
  private readonly windowMs: number;
  private readonly maxRequests: number;

  constructor(
    @Inject(ConfigService)
    configService: ConfigService<ApiEnv, true>,
  ) {
    this.windowMs = configService.get('AUTH_RATE_LIMIT_TTL_MS', { infer: true });
    this.maxRequests = configService.get('AUTH_RATE_LIMIT_MAX', { infer: true });
  }

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const clientIp =
      request.ip ||
      (typeof request.headers['x-forwarded-for'] === 'string'
        ? request.headers['x-forwarded-for'].split(',')[0]?.trim()
        : undefined) ||
      'unknown';
    const key = `${clientIp}:${request.path}`;
    const now = Date.now();
    const cutoff = now - this.windowMs;

    const recent = (this.hits.get(key) ?? []).filter((ts) => ts > cutoff);
    if (recent.length >= this.maxRequests) {
      throw new HttpException(
        {
          code: 'RATE_LIMITED',
          message: 'Too many requests. Please wait a moment before trying again.',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    recent.push(now);
    this.hits.set(key, recent);

    if (this.hits.size > 5000) {
      for (const [entryKey, timestamps] of this.hits) {
        const active = timestamps.filter((ts) => ts > cutoff);
        if (active.length === 0) {
          this.hits.delete(entryKey);
        } else {
          this.hits.set(entryKey, active);
        }
      }
    }

    return true;
  }
}
