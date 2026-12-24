import { Inject, Injectable, Logger } from '@nestjs/common';
import { recordSecurityAuditEvent } from '@v1-docstor/database';
import { DatabaseService } from '../database/database.service.js';

export interface SecurityAuditInput {
  tenantId?: string | null;
  actorUserId?: string | null;
  actorType: 'user' | 'platform_admin' | 'system';
  eventType: string;
  targetEntityType: string;
  targetEntityId?: string | null;
  outcome: 'success' | 'denied' | 'failure';
  correlationId?: string | null;
  metadata?: Record<string, unknown>;
}

@Injectable()
export class AuthAuditService {
  private readonly logger = new Logger(AuthAuditService.name);

  constructor(
    @Inject(DatabaseService)
    private readonly databaseService: DatabaseService,
  ) {}

  async recordSecurityEvent(input: SecurityAuditInput): Promise<void> {
    if (!this.databaseService.isConfigured()) {
      return;
    }

    try {
      await this.databaseService.singleStatement(async (db) => {
        await recordSecurityAuditEvent(db, input);
      });
    } catch (error) {
      // Never block an auth denial response or expose sensitive values if audit persistence lags.
      this.logger.warn(
        `Unable to persist security audit event (${input.eventType}): ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
    }
  }
}
