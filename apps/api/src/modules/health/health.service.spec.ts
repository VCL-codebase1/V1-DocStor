import type { ConfigService } from '@nestjs/config';
import { healthResponseSchema, readinessResponseSchema } from '@v1-docstor/contracts';
import type { ApiEnv } from '../../config/env.schema.js';
import type { DatabaseService } from '../database/database.service.js';
import { HealthService } from './health.service.js';

describe('HealthService', () => {
  const mockConfigService = {
    get: (key: keyof ApiEnv) => (key === 'APP_VERSION' ? '0.1.0' : undefined),
  } as unknown as ConfigService<ApiEnv, true>;

  it('reports database as not_configured and readiness as not_ready when unconfigured', async () => {
    const mockDb = {
      checkReadiness: async () => ({
        configured: false,
        reachable: false,
        status: 'not_configured' as const,
      }),
    } as unknown as DatabaseService;

    const service = new HealthService(mockConfigService, mockDb);
    const health = await service.getHealth();
    const readiness = await service.getReadiness();

    expect(healthResponseSchema.parse(health)).toEqual(health);
    expect(health.database).toBe('not_configured');
    expect(readinessResponseSchema.parse(readiness)).toEqual(readiness);
    expect(readiness.status).toBe('not_ready');
    expect(readiness.checks.database.reachable).toBe(false);
  });

  it('reports connected and ready when database probe succeeds', async () => {
    const mockDb = {
      checkReadiness: async () => ({
        configured: true,
        reachable: true,
        status: 'connected' as const,
      }),
    } as unknown as DatabaseService;

    const service = new HealthService(mockConfigService, mockDb);
    const health = await service.getHealth();
    const readiness = await service.getReadiness();

    expect(health.database).toBe('connected');
    expect(readiness.status).toBe('ready');
    expect(readiness.checks.database).toEqual({
      configured: true,
      reachable: true,
      status: 'connected',
    });
  });

  it('reports error and not_ready when database probe fails', async () => {
    const mockDb = {
      checkReadiness: async () => ({
        configured: true,
        reachable: false,
        status: 'error' as const,
      }),
    } as unknown as DatabaseService;

    const service = new HealthService(mockConfigService, mockDb);
    const health = await service.getHealth();
    const readiness = await service.getReadiness();

    expect(health.database).toBe('error');
    expect(readiness.status).toBe('not_ready');
    expect(readiness.checks.database.configured).toBe(true);
    expect(readiness.checks.database.reachable).toBe(false);
  });
});
