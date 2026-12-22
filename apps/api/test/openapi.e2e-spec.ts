import { readFileSync } from 'node:fs';
import type { INestApplication } from '@nestjs/common';
import type { OpenAPIObject } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.factory.js';
import { endpoints } from '../src/openapi/models.generated.js';
import { inputValidator } from '../src/openapi/inputs.js';

describe('Published API contracts', () => {
  let app: INestApplication;
  let doc: OpenAPIObject;
  const saved = { ...process.env };
  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.SWAGGER_ENABLED = 'true';
    process.env.CORS_ORIGIN = 'http://localhost:3000';
    delete process.env.DATABASE_URL;
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication();
    configureApp(app);
    await app.init();
    const response = await request(app.getHttpServer()).get('/api/docs-json').expect(200);
    doc = JSON.parse(response.text) as OpenAPIObject;
  });
  afterAll(async () => {
    await app?.close();
    process.env = saved;
  });
  it('matches the checked-in document and resolves every local schema and response reference', () => {
    const exported = JSON.parse(
      readFileSync(new URL('../../../docs/api/openapi.v1.json', import.meta.url), 'utf8'),
    ) as OpenAPIObject;
    expect(doc.paths).toEqual(exported.paths);
    expect(doc.components).toEqual(exported.components);
    const refs = new Set<string>();
    JSON.stringify(doc, (key, value: unknown) => {
      if (key === '$ref' && typeof value === 'string') refs.add(value);
      return value;
    });
    for (const ref of refs) {
      expect(ref).toMatch(/^#\/components\/(schemas|responses)\//);
      expect(doc).toHaveProperty(ref.slice(2).split('/'));
    }
  });
  it('publishes each route with a success schema, auth policy and validated request examples', () => {
    const seen: string[] = [];
    for (const [path, item] of Object.entries(doc.paths)) {
      for (const method of ['get', 'post', 'patch', 'put', 'delete'] as const) {
        const operation = item[method];
        if (!operation) continue;
        const id = operation.operationId!;
        seen.push(id);
        const contract = endpoints[id]!;
        const publicRoute = [
          '/api/v1/health',
          '/api/v1/health/ready',
          '/api/v1/auth/forgot-password',
        ].includes(path);
        expect(operation.security).toEqual(publicRoute ? [] : [{ bearer: [] }]);
        const status = contract.status ?? (method === 'post' ? 201 : 200);
        const media = contract.binary ? '*/*' : 'application/json';
        expect(operation.responses[status]).toHaveProperty(['content', media, 'schema']);
        const headers =
          operation.parameters?.flatMap((p) => ('in' in p && p.in === 'header' ? [p.name] : [])) ??
          [];
        const tenant = !/^\/api\/v1\/(health|me|auth|platform)(\/|$)/.test(path);
        expect(headers.includes('X-Tenant-Id')).toBe(tenant);
        if (contract.stepUp) expect(operation.description).toContain('Fresh MFA');
        if (contract.body) {
          const body = operation.requestBody;
          if (!body || !('content' in body)) throw new Error(id + ' has no JSON body');
          const json = body.content['application/json']!;
          expect(json.schema).toHaveProperty('$ref');
          expect(inputValidator(contract.body).safeParse(json.example).success).toBe(true);
        } else expect(operation.requestBody).toBeUndefined();
      }
    }
    expect(seen.sort()).toEqual(Object.keys(endpoints).sort());
  });
  it('documents company filters and creation, bodyless uploads and binary downloads', () => {
    const companies = doc.paths['/api/v1/companies']!;
    expect(companies.get?.parameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: 'pageSize',
          in: 'query',
          schema: expect.objectContaining({ maximum: 100 }),
        }),
        expect.objectContaining({
          name: 'status',
          in: 'query',
          schema: expect.objectContaining({ enum: expect.arrayContaining(['active']) }),
        }),
      ]),
    );
    expect(companies.post?.requestBody).toHaveProperty(
      ['content', 'application/json', 'example', 'companyCode'],
      'DEMO01',
    );
    expect(doc.components?.schemas?.CreateCompanyRequest).toHaveProperty(
      'required',
      expect.arrayContaining(['companyCode', 'legalName', 'countryCode', 'displayName']),
    );
    expect(doc.paths['/api/v1/uploads/{uploadId}/complete']?.post?.requestBody).toBeUndefined();
    expect(
      doc.paths['/api/v1/documents/{documentId}/files/{fileId}/preview']?.get?.responses[200],
    ).toHaveProperty(['content', '*/*', 'schema', 'format'], 'binary');
  });
});
