import type { ConfigService } from '@nestjs/config';
import { healthResponseSchema } from '@v1-docstor/contracts';
import type { ApiEnv } from '../../config/env.schema.js';
import { HealthService } from './health.service.js';

describe('HealthService', () => {
  it('returns a valid health payload with database marked not_configured', () => {
    const configService = {
      get: (key: keyof ApiEnv) => (key === 'APP_VERSION' ? '0.1.0' : undefined),
    } as unknown as ConfigService<ApiEnv, true>;

    const service = new HealthService(configService);
    const result = service.getHealth();

    expect(healthResponseSchema.parse(result)).toEqual(result);
    expect(result.service).toBe('v1-docstor-api');
    expect(result.status).toBe('ok');
    expect(result.version).toBe('0.1.0');
    expect(result.database).toBe('not_configured');
  });
});
