import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  dbClaimNextDocumentProcessingJob,
  dbListTenantsWithExpiredUploads,
  sql,
} from '@v1-docstor/database';
import { publish } from './approvals/publication.js';
import { hostname } from 'node:os';
import { randomUUID } from 'node:crypto';
import type { ApiEnv } from '../../config/env.schema.js';
import { DatabaseService } from '../database/database.service.js';
import { DocumentProcessingService } from './document-processing.service.js';

@Injectable()
export class DocumentJobWorkerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DocumentJobWorkerService.name);
  private readonly enabled: boolean;
  private readonly pollIntervalMs: number;
  private readonly staleLockSeconds: number;
  private readonly workerId: string;
  private readonly customHandlers = new Map<
    string,
    (job: { tenant_id: string; payload: Record<string, unknown> | null }) => Promise<void>
  >();
  private readonly periodicSweeps = new Map<string, () => Promise<unknown>>();
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private stopped = false;
  private tickCount = 0;

  registerJobHandler(
    jobType: string,
    handler: (job: { tenant_id: string; payload: Record<string, unknown> | null }) => Promise<void>,
  ): void {
    this.customHandlers.set(jobType, handler);
  }

  registerPeriodicSweep(name: string, handler: () => Promise<unknown>): void {
    this.periodicSweeps.set(name, handler);
  }

  constructor(
    @Inject(DatabaseService)
    private readonly databaseService: DatabaseService,
    @Inject(DocumentProcessingService)
    private readonly processing: DocumentProcessingService,
    @Inject(ConfigService)
    configService: ConfigService<ApiEnv, true>,
  ) {
    this.enabled = Boolean(configService.get('DOCUMENT_WORKER_ENABLED', { infer: true }));
    this.pollIntervalMs = configService.get('DOCUMENT_WORKER_POLL_MS', { infer: true });
    this.staleLockSeconds = configService.get('DOCUMENT_WORKER_STALE_LOCK_SECONDS', {
      infer: true,
    });
    this.workerId = `docstor-${hostname()}-${process.pid}`.slice(0, 120);
  }

  onModuleInit(): void {
    if (!this.enabled || !this.databaseService.isConfigured()) {
      this.logger.log(
        `Document job worker idle (enabled=${this.enabled}, dbConfigured=${this.databaseService.isConfigured()}).`,
      );
      return;
    }
    this.stopped = false;
    this.logger.log(
      `Document job worker started (id=${this.workerId}, pollMs=${this.pollIntervalMs}, staleLockSec=${this.staleLockSeconds}).`,
    );
    this.scheduleNextTick(1500);
  }

  onModuleDestroy(): void {
    this.stopped = true;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private scheduleNextTick(delayMs: number): void {
    if (this.stopped) return;
    this.timer = setTimeout(() => {
      void this.runPollCycle();
    }, delayMs);
    this.timer.unref?.();
  }

  private async runPollCycle(): Promise<void> {
    if (this.running || this.stopped) return;
    this.running = true;
    try {
      const processed = await this.runSingleJobTick();
      this.tickCount += 1;
      // Run expired-session cleanup & registered periodic sweeps roughly every 60s.
      if (this.tickCount % Math.max(1, Math.round(60_000 / this.pollIntervalMs)) === 0) {
        await this.runExpiredSessionSweep();
        for (const [name, sweep] of this.periodicSweeps) {
          try {
            await sweep();
          } catch (error) {
            this.logger.warn(`Periodic sweep "${name}" failed: ${(error as Error).message}`);
          }
        }
      }
      this.scheduleNextTick(processed ? 250 : this.pollIntervalMs);
    } catch (error) {
      this.logger.warn(`Document worker poll error: ${(error as Error).message}`);
      this.scheduleNextTick(this.pollIntervalMs);
    } finally {
      this.running = false;
    }
  }

  async runSingleJobTick(): Promise<boolean> {
    if (!this.databaseService.isConfigured()) return false;

    const job = await this.databaseService.withTransaction((db) =>
      dbClaimNextDocumentProcessingJob(db, this.workerId, this.staleLockSeconds),
    );
    if (!job) return false;

    if (job.job_type === 'publish_revision') {
      try {
        const requestId = job.payload?.requestId;
        const documentId = job.payload?.documentId;
        if (typeof requestId !== 'string' || typeof documentId !== 'string')
          throw new Error('Invalid publication payload');
        await this.databaseService.withTenantContext(job.tenant_id, async (db) => {
          await publish(db, job.tenant_id, documentId, requestId);
          await db.execute(
            sql`UPDATE app.document_processing_jobs SET status='completed',completed_at=now(),locked_at=NULL,locked_by=NULL WHERE tenant_id=${job.tenant_id} AND id=${job.id}`,
          );
        });
      } catch (error) {
        await this.rescheduleOrFailJob(
          job.tenant_id,
          job.id,
          Number(job.attempts),
          Number(job.max_attempts),
          (error as Error).message,
        );
      }
      return true;
    }
    const customHandler = this.customHandlers.get(job.job_type);
    if (customHandler) {
      try {
        await customHandler(job);
        await this.databaseService.withTenantContext(job.tenant_id, async (db) => {
          await db.execute(
            sql`UPDATE app.document_processing_jobs SET status='completed',completed_at=now(),locked_at=NULL,locked_by=NULL,updated_at=now() WHERE tenant_id=${job.tenant_id}::uuid AND id=${job.id}::uuid`,
          );
        });
      } catch (error) {
        await this.rescheduleOrFailJob(
          job.tenant_id,
          job.id,
          Number(job.attempts),
          Number(job.max_attempts),
          (error as Error).message,
        );
      }
      return true;
    }
    if (job.job_type !== 'process_upload') {
      await this.markJobFailed(
        job.tenant_id,
        job.id,
        `Unsupported document job type: ${job.job_type}`,
      );
      return true;
    }

    const uploadSessionId =
      typeof job.payload?.uploadSessionId === 'string' ? job.payload.uploadSessionId : null;
    if (!uploadSessionId) {
      await this.markJobFailed(job.tenant_id, job.id, 'Missing uploadSessionId in job payload.');
      return true;
    }

    let actorUserId =
      typeof job.payload?.actorUserId === 'string' ? job.payload.actorUserId : undefined;
    if (!actorUserId) {
      actorUserId = await this.databaseService.withTenantContext(job.tenant_id, async (db) => {
        const res = await db.execute(sql`
          SELECT initiated_by_user_id FROM app.upload_sessions
          WHERE tenant_id = ${job.tenant_id}::uuid AND id = ${uploadSessionId}::uuid
          LIMIT 1
        `);
        return (res.rows[0] as { initiated_by_user_id: string } | undefined)?.initiated_by_user_id;
      });
    }

    if (!actorUserId) {
      await this.markJobFailed(
        job.tenant_id,
        job.id,
        'Unable to resolve initiator for upload processing job.',
      );
      return true;
    }

    try {
      await this.processing.processUploadSession({
        tenantId: job.tenant_id,
        actorUserId,
        uploadSessionId,
        correlationId: `worker-${randomUUID()}`,
        claimedJob: {
          id: job.id,
          attempts: Number(job.attempts),
          maxAttempts: Number(job.max_attempts),
        },
      });
    } catch (error) {
      const message = (error as Error).message || 'Unexpected worker processing error.';
      await this.rescheduleOrFailJob(
        job.tenant_id,
        job.id,
        Number(job.attempts),
        Number(job.max_attempts),
        message,
      );
    }

    return true;
  }

  async runExpiredSessionSweep(limit = 20): Promise<number> {
    if (!this.databaseService.isConfigured()) return 0;
    const tenantIds = await this.databaseService.withTransaction((db) =>
      dbListTenantsWithExpiredUploads(db, limit),
    );
    let totalExpired = 0;
    for (const tenantId of tenantIds) {
      try {
        totalExpired += await this.processing.expireAbandonedSessionsForTenant(tenantId);
      } catch (error) {
        this.logger.warn(
          `Expired upload sweep failed for tenant ${tenantId}: ${(error as Error).message}`,
        );
      }
    }
    return totalExpired;
  }

  private async rescheduleOrFailJob(
    tenantId: string,
    jobId: string,
    attempts: number,
    maxAttempts: number,
    errorMessage: string,
  ): Promise<void> {
    const canRetry = attempts < maxAttempts;
    const backoffSeconds = Math.min(30 * attempts, 300);
    await this.databaseService.withTenantContext(tenantId, async (db) => {
      if (canRetry) {
        await db.execute(sql`
          UPDATE app.document_processing_jobs
          SET status = 'pending',
              locked_at = NULL,
              locked_by = NULL,
              run_after = now() + make_interval(secs => ${backoffSeconds}::integer),
              last_error = ${errorMessage.slice(0, 500)}::text,
              updated_at = now()
          WHERE tenant_id = ${tenantId}::uuid AND id = ${jobId}::uuid
        `);
      } else {
        await db.execute(sql`
          UPDATE app.document_processing_jobs
          SET status = 'failed',
              locked_at = NULL,
              locked_by = NULL,
              last_error = ${errorMessage.slice(0, 500)}::text,
              updated_at = now()
          WHERE tenant_id = ${tenantId}::uuid AND id = ${jobId}::uuid
        `);
      }
    });
  }

  private async markJobFailed(tenantId: string, jobId: string, reason: string): Promise<void> {
    await this.databaseService.withTenantContext(tenantId, async (db) => {
      await db.execute(sql`
        UPDATE app.document_processing_jobs
        SET status = 'failed',
            locked_at = NULL,
            locked_by = NULL,
            last_error = ${reason.slice(0, 500)}::text,
            updated_at = now()
        WHERE tenant_id = ${tenantId}::uuid AND id = ${jobId}::uuid
      `);
    });
  }
}
