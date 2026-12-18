import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { loadExternalEnvFile } from '@v1-docstor/database';
import { Logger } from 'nestjs-pino';
import { configureApp } from './app.factory.js';
import { AppModule } from './app.module.js';

async function bootstrap(): Promise<void> {
  loadExternalEnvFile();
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));

  const env = configureApp(app);
  await app.listen(env.PORT);

  const logger = app.get(Logger);
  logger.log(`V1-DocStor API listening on port ${env.PORT} (${env.NODE_ENV})`, 'Bootstrap');
}

void bootstrap();
