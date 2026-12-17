import { Controller, Get, HttpStatus, Inject, Res } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { HealthResponse, ReadinessResponse } from '@v1-docstor/contracts';
import type { Response } from 'express';
import { Public } from '../auth/auth.decorators.js';
import { HealthService } from './health.service.js';

@Public()
@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(
    @Inject(HealthService)
    private readonly healthService: HealthService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Check API service liveness and honest database status' })
  @ApiOkResponse({
    description: 'Service health payload without internal secrets or environment details.',
    schema: {
      type: 'object',
      properties: {
        service: { type: 'string', example: 'v1-docstor-api' },
        status: { type: 'string', example: 'ok' },
        version: { type: 'string', example: '0.1.0' },
        timestamp: { type: 'string', format: 'date-time' },
        database: {
          type: 'string',
          enum: ['not_configured', 'connected', 'error'],
          example: 'not_configured',
        },
      },
    },
  })
  getHealth(): Promise<HealthResponse> {
    return this.healthService.getHealth();
  }

  @Get('ready')
  @ApiOperation({ summary: 'Check API and database readiness' })
  @ApiOkResponse({
    description: 'API and PostgreSQL runtime pool are configured and reachable.',
  })
  @ApiServiceUnavailableResponse({
    description: 'Database is not configured or cannot be reached.',
  })
  async getReadiness(@Res({ passthrough: true }) response: Response): Promise<ReadinessResponse> {
    const readiness = await this.healthService.getReadiness();
    if (readiness.status !== 'ready') {
      response.status(HttpStatus.SERVICE_UNAVAILABLE);
    }
    return readiness;
  }
}
