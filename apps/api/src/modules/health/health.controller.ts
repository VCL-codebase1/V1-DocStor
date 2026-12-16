import { Controller, Get, Inject } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { HealthResponse } from '@v1-docstor/contracts';
import { HealthService } from './health.service.js';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(
    @Inject(HealthService)
    private readonly healthService: HealthService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Check API service health' })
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
  getHealth(): HealthResponse {
    return this.healthService.getHealth();
  }
}
