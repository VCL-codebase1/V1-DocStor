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
  const originalDbUrl = process.env.DATABASE_URL;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.CORS_ORIGIN = 'http://localhost:3000';
    delete process.env.DATABASE_URL;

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
    if (originalDbUrl === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = originalDbUrl;
    }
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

  it('GET /api/v1/health/ready returns 503 when database is not configured', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health/ready').expect(503);

    expect(res.body.status).toBe('not_ready');
    expect(res.body.checks.database).toEqual({
      configured: false,
      reachable: false,
      status: 'not_configured',
    });
  });

  it('reports error / 503 safely when DATABASE_URL points to an unreachable server', async () => {
    const previousUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL =
      'postgresql://v1_docstor_app:secret123@127.0.0.1:5999/v1_docstor_dev';
    process.env.DB_CONNECT_TIMEOUT_MS = '600';

    const unreachableModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    const unreachableApp = unreachableModule.createNestApplication();
    configureApp(unreachableApp);
    await unreachableApp.init();

    try {
      const healthRes = await request(unreachableApp.getHttpServer())
        .get('/api/v1/health')
        .expect(200);
      expect(healthRes.body.database).toBe('error');

      const readyRes = await request(unreachableApp.getHttpServer())
        .get('/api/v1/health/ready')
        .expect(503);
      expect(readyRes.body.status).toBe('not_ready');
      expect(readyRes.body.checks.database).toEqual({
        configured: true,
        reachable: false,
        status: 'error',
      });
      expect(JSON.stringify(readyRes.body)).not.toContain('secret123');
      expect(JSON.stringify(readyRes.body)).not.toContain('5999');
    } finally {
      await unreachableApp.close();
      if (previousUrl === undefined) {
        delete process.env.DATABASE_URL;
      } else {
        process.env.DATABASE_URL = previousUrl;
      }
      delete process.env.DB_CONNECT_TIMEOUT_MS;
    }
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
