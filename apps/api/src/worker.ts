import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module.js';

/**
 * Dedicated standalone background worker entrypoint for deployments that separate
 * HTTP serving replicas (DOCUMENT_WORKER_ENABLED=false) from background processing.
 */
async function bootstrapWorker(): Promise<void> {
  process.env.DOCUMENT_WORKER_ENABLED = 'true';
  const app = await NestFactory.createApplicationContext(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));
  app.enableShutdownHooks();
}

void bootstrapWorker();
