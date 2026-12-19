import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { GlobalHttpExceptionFilter } from './common/filters/http-exception.filter.js';
import type { ApiEnv } from './config/env.schema.js';

export function configureApp(app: INestApplication): Pick<ApiEnv, 'PORT' | 'NODE_ENV'> {
  const configService = app.get<ConfigService<ApiEnv, true>>(ConfigService);

  const nodeEnv = configService.get('NODE_ENV', { infer: true });
  const port = configService.get('PORT', { infer: true });
  const corsOrigin = configService.get('CORS_ORIGIN', { infer: true });
  const appVersion = configService.get('APP_VERSION', { infer: true });
  const swaggerEnabled = configService.get('SWAGGER_ENABLED', { infer: true });

  app.setGlobalPrefix('api/v1');

  app.enableCors({
    origin: corsOrigin,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Tenant-Id', 'X-Workspace-Scope'],
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  app.useGlobalFilters(new GlobalHttpExceptionFilter());

  if (nodeEnv !== 'production' && swaggerEnabled) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('V1-DocStor API')
      .setDescription('Enterprise document management, control and records governance API')
      .setVersion(appVersion)
      .addBearerAuth()
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/v1/docs', app, document);
  }

  return {
    NODE_ENV: nodeEnv,
    PORT: port,
  };
}
