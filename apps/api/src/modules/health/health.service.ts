import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  type HealthResponse,
  type ReadinessResponse,
  healthResponseSchema,
  readinessResponseSchema,
} from '@v1-docstor/contracts';
import type { ApiEnv } from '../../config/env.schema.js';
import { DatabaseService } from '../database/database.service.js';

@Injectable()
export class HealthService {
  constructor(
    @Inject(ConfigService)
    private readonly configService: ConfigService<ApiEnv, true>,
    @Inject(DatabaseService)
    private readonly databaseService: DatabaseService,
  ) {}

  async getHealth(): Promise<HealthResponse> {
    const version = this.configService.get('APP_VERSION', { infer: true });
    const db = await this.databaseService.checkReadiness();

    return healthResponseSchema.parse({
      service: 'v1-docstor-api',
      status: 'ok',
      version,
      timestamp: new Date().toISOString(),
      database: db.status,
    });
  }

  async getReadiness(): Promise<ReadinessResponse> {
    const version = this.configService.get('APP_VERSION', { infer: true });
    const db = await this.databaseService.checkReadiness();

    return readinessResponseSchema.parse({
      service: 'v1-docstor-api',
      status: db.reachable ? 'ready' : 'not_ready',
      version,
      timestamp: new Date().toISOString(),
      checks: {
        database: db,
      },
    });
  }
}
