import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { healthResponseSchema } from '@v1-docstor/contracts';
import request from 'supertest';
import { configureApp } from '../src/app.factory.js';
import { AppModule } from '../src/app.module.js';

describe('Health & API Foundation (e2e)', () => {
  let app: INestApplication;
  const originalNodeEnv = process.env.NODE_ENV;
  const originalCorsOrigin = process.env.CORS_ORIGIN;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.CORS_ORIGIN = 'http://localhost:3000';

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    process.env.NODE_ENV = originalNodeEnv;
    process.env.CORS_ORIGIN = originalCorsOrigin;
  });

  it('GET /api/v1/health returns 200 with validated contract and no secrets', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health').expect(200);

    const parsed = healthResponseSchema.parse(res.body);
    expect(parsed.service).toBe('v1-docstor-api');
    expect(parsed.status).toBe('ok');
    expect(parsed.database).toBe('not_configured');
    expect(res.body).not.toHaveProperty('env');
    expect(res.body).not.toHaveProperty('cwd');
  });

  it('applies explicit CORS headers for allowed origin and omits them for disallowed origins', async () => {
    const allowedRes = await request(app.getHttpServer())
      .get('/api/v1/health')
      .set('Origin', 'http://localhost:3000')
      .expect(200);

    expect(allowedRes.headers['access-control-allow-origin']).toBe('http://localhost:3000');

    const disallowedRes = await request(app.getHttpServer())
      .get('/api/v1/health')
      .set('Origin', 'https://evil.example.com')
      .expect(200);

    expect(disallowedRes.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('returns consistent 404 JSON structure on unknown routes without internal details', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/non-existent-route').expect(404);

    expect(res.body).toMatchObject({
      statusCode: 404,
      path: '/api/v1/non-existent-route',
    });
    expect(typeof res.body.timestamp).toBe('string');
    expect(JSON.stringify(res.body)).not.toMatch(/OneDrive|C:\\|stack/i);
  });
});
