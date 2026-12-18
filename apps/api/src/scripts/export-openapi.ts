import 'reflect-metadata';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NestFactory } from '@nestjs/core';
import { configureApp, createSwaggerDocument } from '../app.factory.js';
import { AppModule } from '../app.module.js';

async function main(): Promise<void> {
  process.env.NODE_ENV = 'test';
  process.env.CORS_ORIGIN = process.env.CORS_ORIGIN ?? 'http://localhost:3000';
  delete process.env.DATABASE_URL;

  const app = await NestFactory.create(AppModule, { logger: false });
  configureApp(app);

  const document = createSwaggerDocument(app, process.env.APP_VERSION ?? '0.1.0');
  const scriptDir = dirname(fileURLToPath(import.meta.url));
  const outPath = resolve(scriptDir, '../../../../docs/api/openapi.v1.json');

  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, `${JSON.stringify(document, null, 2)}\n`, 'utf8');

  await app.close();
  process.stdout.write(`Exported OpenAPI specification to ${outPath}\n`);
}

void main();
