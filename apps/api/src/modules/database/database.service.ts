import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { DatabaseConnectionStatus } from '@v1-docstor/contracts';
import {
  createDatabasePool,
  withSingleClient,
  withTenantContext as runWithTenantContext,
  withTransaction as runWithTransaction,
  type DatabaseClient,
  type DatabasePool,
} from '@v1-docstor/database';
import type { ApiEnv } from '../../config/env.schema.js';

export interface DatabaseReadinessState {
  configured: boolean;
  reachable: boolean;
  status: DatabaseConnectionStatus;
}

@Injectable()
export class DatabaseService implements OnModuleDestroy {
  private readonly logger = new Logger(DatabaseService.name);
  private readonly pool: DatabasePool | null;

  constructor(
    @Inject(ConfigService)
    configService: ConfigService<ApiEnv, true>,
  ) {
    const databaseUrl = configService.get('DATABASE_URL', { infer: true });
    if (!databaseUrl) {
      this.pool = null;
      return;
    }

    const max = configService.get('DB_POOL_MAX', { infer: true });
    const connectionTimeoutMillis = configService.get('DB_CONNECT_TIMEOUT_MS', { infer: true });
    this.pool = createDatabasePool(databaseUrl, {
      max,
      connectionTimeoutMillis,
      onError: (err) => {
        this.logger.warn(`Idle PostgreSQL pool client error: ${err.message}`);
      },
    });
  }

  isConfigured(): boolean {
    return this.pool !== null;
  }

  async checkReadiness(): Promise<DatabaseReadinessState> {
    if (!this.pool) {
      return {
        configured: false,
        reachable: false,
        status: 'not_configured',
      };
    }

    let client;
    try {
      client = await this.pool.connect();
      await client.query('SELECT 1');
      return {
        configured: true,
        reachable: true,
        status: 'connected',
      };
    } catch {
      return {
        configured: true,
        reachable: false,
        status: 'error',
      };
    } finally {
      client?.release();
    }
  }

  /** One atomic database function call, only for operations without tenant context. */
  async singleStatement<T>(statement: (db: DatabaseClient) => Promise<T>): Promise<T> {
    if (!this.pool) throw new Error('Database runtime pool is not configured.');
    return withSingleClient(this.pool, statement);
  }

  async withTransaction<T>(callback: (db: DatabaseClient) => Promise<T>): Promise<T> {
    if (!this.pool) {
      throw new Error('Database runtime pool is not configured.');
    }

    return runWithTransaction(this.pool, callback);
  }

  async withTenantContext<T>(
    tenantId: string,
    callback: (db: DatabaseClient) => Promise<T>,
    userId?: string,
  ): Promise<T> {
    if (!this.pool) {
      throw new Error('Database runtime pool is not configured.');
    }

    return runWithTenantContext(this.pool, { tenantId, userId }, callback);
  }

  async onModuleDestroy(): Promise<void> {
    if (this.pool) {
      await this.pool.end();
    }
  }
}
