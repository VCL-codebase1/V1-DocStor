import { type INestApplication, ValidationPipe } from '@nestjs/common';
import type { Request, Response, NextFunction } from 'express';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, type OpenAPIObject, SwaggerModule } from '@nestjs/swagger';
import { GlobalHttpExceptionFilter } from './common/filters/http-exception.filter.js';
import { documentOperations } from './openapi/document.js';
import type { ApiEnv } from './config/env.schema.js';

export function createSwaggerDocument(app: INestApplication, appVersion: string): OpenAPIObject {
  const swaggerConfig = new DocumentBuilder()
    .setTitle('V1-DocStor API')
    .setDescription(
      'Start with GET /api/v1/health. For protected calls, sign in to Docstor and enter your Supabase access token in Authorize without the Bearer prefix. Use GET /api/v1/me/workspaces to find X-Tenant-Id. Replace all demonstration IDs and email addresses before executing. Writes affect the connected environment.',
    )
    .setVersion(appVersion)
    .addTag('Health', 'Service liveness and restricted PostgreSQL runtime readiness probes')
    .addTag('Identity & Context', 'Verified Supabase identity resolution and scope permissions')
    .addTag(
      'Authentication Lifecycle',
      'Invitation activation, workspace selection, and sign-out audit',
    )
    .addTag('Platform Overview', 'Platform Operations Console telemetry (AAL2 required)')
    .addTag('Platform Tenants', 'Multi-tenant provisioning and lifecycle governance')
    .addTag(
      'Platform Administrators',
      'Platform Super Administrator lifecycle and safeguard controls',
    )
    .addTag('Platform Invitations', 'Branded onboarding invitations and delivery status tracking')
    .addTag('Platform Audit', 'Immutable administrative and security audit telemetry')
    .addTag('Platform Settings', 'Global tenant defaults and privileged session controls')
    .addBearerAuth({
      type: 'http',
      scheme: 'bearer',
      bearerFormat: 'JWT',
      description:
        'Supabase Auth access token (AAL2 required for Platform Administration endpoints).',
    })
    .build();

  return documentOperations(SwaggerModule.createDocument(app, swaggerConfig));
}

export function configureApp(app: INestApplication): Pick<ApiEnv, 'PORT' | 'NODE_ENV'> {
  app.use((_request: Request, response: Response, next: NextFunction) => {
    response.setHeader('Cache-Control', 'private, no-store');
    next();
  });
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
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Tenant-Id',
      'X-Workspace-Scope',
      'X-Correlation-Id',
    ],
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
    const document = createSwaggerDocument(app, appVersion);
    SwaggerModule.setup('api/docs', app, document, {
      jsonDocumentUrl: 'api/docs-json',
      swaggerOptions: {
        filter: true,
        displayRequestDuration: true,
        persistAuthorization: false,
        validatorUrl: null,
      },
    });
  }

  return {
    NODE_ENV: nodeEnv,
    PORT: port,
  };
}
