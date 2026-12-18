import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { LoggerModule } from 'nestjs-pino';
import type { ApiEnv } from './config/env.schema.js';
import { validateEnv } from './config/env.validation.js';
import { DatabaseModule } from './modules/database/database.module.js';
import { HealthModule } from './modules/health/health.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      ignoreEnvFile: process.env.NODE_ENV === 'test',
      envFilePath: ['.env', '../../.env'],
      validate: validateEnv,
    }),
    DatabaseModule,
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService<ApiEnv, true>) => {
        const nodeEnv = configService.get('NODE_ENV', { infer: true });
        const logLevel = configService.get('LOG_LEVEL', { infer: true });

        return {
          pinoHttp: {
            level: nodeEnv === 'test' ? 'silent' : logLevel,
            redact: {
              paths: ['req.headers.authorization', 'req.headers.cookie'],
              censor: '[REDACTED]',
            },
            transport:
              nodeEnv === 'development'
                ? {
                    target: 'pino-pretty',
                    options: {
                      singleLine: true,
                      colorize: true,
                    },
                  }
                : undefined,
          },
        };
      },
    }),
    HealthModule,
  ],
})
export class AppModule {}
