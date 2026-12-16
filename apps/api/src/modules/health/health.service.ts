import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { type HealthResponse, healthResponseSchema } from '@v1-docstor/contracts';
import type { ApiEnv } from '../../config/env.schema.js';

@Injectable()
export class HealthService {
  constructor(
    @Inject(ConfigService)
    private readonly configService: ConfigService<ApiEnv, true>,
  ) {}

  getHealth(): HealthResponse {
    const version = this.configService.get('APP_VERSION', { infer: true });

    return healthResponseSchema.parse({
      service: 'v1-docstor-api',
      status: 'ok',
      version,
      timestamp: new Date().toISOString(),
      database: 'not_configured',
    });
  }
}
