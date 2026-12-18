import { Inject, Injectable, Optional, ServiceUnavailableException } from '@nestjs/common';
import {
  revokePrivilegedSession as dbRevokePrivilegedSession,
  touchPrivilegedSession as dbTouchPrivilegedSession,
} from '@v1-docstor/database';
import { DatabaseService } from '../database/database.service.js';

export const PRIVILEGED_SESSION_STORE_PORT = Symbol('PRIVILEGED_SESSION_STORE_PORT');

export interface PrivilegedSessionTouchParams {
  actorUserId: string;
  sessionKey: string;
  authSessionId: string;
  idleMinutes: number;
  maxSessionHours: number;
  claimOriginAt?: Date | null;
}

export interface PrivilegedSessionDecision {
  allowed: boolean;
  denialReason: 'idle_expired' | 'max_age_expired' | 'revoked' | null;
  firstSeenAt: Date;
  lastSeenAt: Date;
}

export interface PrivilegedSessionRevokeParams {
  actorUserId: string;
  sessionKey: string;
  authSessionId: string;
}

export interface PrivilegedSessionStorePort {
  touchSession(params: PrivilegedSessionTouchParams): Promise<PrivilegedSessionDecision>;
  revokeSession(params: PrivilegedSessionRevokeParams): Promise<void>;
}

interface InMemorySessionEntry {
  ownerId: string;
  firstSeenMs: number;
  lastSeenMs: number;
  revoked: boolean;
}

@Injectable()
export class PrivilegedSessionService implements PrivilegedSessionStorePort {
  private readonly testFallbackSessions = new Map<string, InMemorySessionEntry>();

  constructor(
    @Inject(DatabaseService)
    private readonly databaseService: DatabaseService,
    @Optional()
    @Inject(PRIVILEGED_SESSION_STORE_PORT)
    private readonly customStore?: PrivilegedSessionStorePort,
  ) {}

  private isTestEnvironment(): boolean {
    return process.env.NODE_ENV === 'test';
  }

  private ensurePersistentStoreOrTest(): void {
    if (!this.customStore && !this.databaseService.isConfigured() && !this.isTestEnvironment()) {
      throw new ServiceUnavailableException({
        code: 'DATABASE_NOT_CONFIGURED',
        message: 'Privileged session persistence store is unavailable.',
      });
    }
  }

  async touchSession(params: PrivilegedSessionTouchParams): Promise<PrivilegedSessionDecision> {
    if (this.customStore) {
      return this.customStore.touchSession(params);
    }

    if (this.databaseService.isConfigured()) {
      const row = await this.databaseService.withTransaction((db) =>
        dbTouchPrivilegedSession(db, params),
      );
      return {
        allowed: Boolean(row.allowed),
        denialReason:
          row.denial_reason === 'idle_expired' ||
          row.denial_reason === 'max_age_expired' ||
          row.denial_reason === 'revoked'
            ? row.denial_reason
            : null,
        firstSeenAt: new Date(row.first_seen_at),
        lastSeenAt: new Date(row.last_seen_at),
      };
    }

    this.ensurePersistentStoreOrTest();

    // Test-only fallback mirroring app.touch_privileged_session semantics.
    const nowMs = Date.now();
    const claimOriginMs = params.claimOriginAt?.getTime() ?? null;
    const existing = this.testFallbackSessions.get(params.sessionKey);

    if (!existing) {
      if (claimOriginMs !== null && nowMs - claimOriginMs > params.maxSessionHours * 3_600_000) {
        return {
          allowed: false,
          denialReason: 'max_age_expired',
          firstSeenAt: new Date(claimOriginMs),
          lastSeenAt: new Date(nowMs),
        };
      }

      if (this.testFallbackSessions.size >= 5000) {
        const oldestKey = this.testFallbackSessions.keys().next().value;
        if (oldestKey) {
          this.testFallbackSessions.delete(oldestKey);
        }
      }

      this.testFallbackSessions.set(params.sessionKey, {
        ownerId: params.actorUserId,
        firstSeenMs: nowMs,
        lastSeenMs: nowMs,
        revoked: false,
      });

      return {
        allowed: true,
        denialReason: null,
        firstSeenAt: new Date(nowMs),
        lastSeenAt: new Date(nowMs),
      };
    }

    if (existing.ownerId !== params.actorUserId) {
      return {
        allowed: false,
        denialReason: 'revoked',
        firstSeenAt: new Date(existing.firstSeenMs),
        lastSeenAt: new Date(existing.lastSeenMs),
      };
    }

    if (existing.revoked) {
      return {
        allowed: false,
        denialReason: 'revoked',
        firstSeenAt: new Date(existing.firstSeenMs),
        lastSeenAt: new Date(existing.lastSeenMs),
      };
    }

    if (nowMs - existing.lastSeenMs > params.idleMinutes * 60_000) {
      existing.revoked = true;
      return {
        allowed: false,
        denialReason: 'idle_expired',
        firstSeenAt: new Date(existing.firstSeenMs),
        lastSeenAt: new Date(existing.lastSeenMs),
      };
    }

    const originMs =
      claimOriginMs !== null ? Math.min(existing.firstSeenMs, claimOriginMs) : existing.firstSeenMs;
    if (nowMs - originMs > params.maxSessionHours * 3_600_000) {
      existing.revoked = true;
      return {
        allowed: false,
        denialReason: 'max_age_expired',
        firstSeenAt: new Date(existing.firstSeenMs),
        lastSeenAt: new Date(existing.lastSeenMs),
      };
    }

    existing.lastSeenMs = nowMs;
    return {
      allowed: true,
      denialReason: null,
      firstSeenAt: new Date(existing.firstSeenMs),
      lastSeenAt: new Date(nowMs),
    };
  }

  async revokeSession(params: PrivilegedSessionRevokeParams): Promise<void> {
    if (this.customStore) {
      await this.customStore.revokeSession(params);
      return;
    }

    if (this.databaseService.isConfigured()) {
      await this.databaseService.withTransaction((db) => dbRevokePrivilegedSession(db, params));
      return;
    }

    this.ensurePersistentStoreOrTest();

    const nowMs = Date.now();
    const existing = this.testFallbackSessions.get(params.sessionKey);
    if (existing) {
      if (existing.ownerId === params.actorUserId) {
        existing.revoked = true;
      }
      return;
    }

    this.testFallbackSessions.set(params.sessionKey, {
      ownerId: params.actorUserId,
      firstSeenMs: nowMs,
      lastSeenMs: nowMs,
      revoked: true,
    });
  }
}
