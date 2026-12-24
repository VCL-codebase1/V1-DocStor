import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Resend } from 'resend';
import type { ApiEnv } from '../../config/env.schema.js';
import type { RenderedEmail } from './email-templates.js';

export const EMAIL_TRANSPORT_CLIENT = Symbol('EMAIL_TRANSPORT_CLIENT');
export const EMAIL_RETRY_DELAYS_MS = Symbol('EMAIL_RETRY_DELAYS_MS');

const DEFAULT_RETRY_DELAYS_MS = [350, 800] as const;

const TRANSIENT_TRANSPORT_MARKERS = [
  'unable to fetch data',
  'could not be resolved',
  'fetch failed',
  'eai_again',
  'enotfound',
  'etimedout',
  'econnreset',
  'econnrefused',
  'socket',
  'timeout',
  'network',
] as const;

export interface EmailTransportClient {
  send(params: {
    from: string;
    to: string[];
    replyTo?: string;
    subject: string;
    html: string;
    text: string;
    idempotencyKey?: string;
  }): Promise<{
    id?: string;
    error?: { name?: string; message?: string; statusCode?: number | null } | null;
  }>;
}

export interface EmailSendRequest {
  to: string;
  template: RenderedEmail;
  channel: 'security' | 'notifications';
  idempotencyKey?: string;
}

export type EmailSendResult =
  | {
      status: 'sent';
      providerRef: string | null;
      retryable: false;
    }
  | {
      status: 'not_configured';
      error: string;
      retryable: false;
    }
  | {
      status: 'failed';
      error: string;
      retryable: boolean;
    };

export function isTransientEmailTransportError(params: {
  statusCode?: number | null;
  errorName?: string;
  message?: string;
}): boolean {
  if (params.statusCode !== undefined && params.statusCode !== null) {
    return false;
  }
  const msg = `${params.errorName ?? ''} ${params.message ?? ''}`.toLowerCase();
  return TRANSIENT_TRANSPORT_MARKERS.some((marker) => msg.includes(marker));
}

export function classifyEmailFailureRetryable(params: {
  statusCode?: number | null;
  errorName?: string;
  message?: string;
}): boolean {
  const status = params.statusCode ?? null;
  if (status === 429 || (status !== null && status >= 500)) {
    return true;
  }
  if (isTransientEmailTransportError(params)) {
    return true;
  }
  const msg = `${params.errorName ?? ''} ${params.message ?? ''}`.toLowerCase();
  if (msg.includes('rate_limit') || msg.includes('temporar')) {
    return true;
  }
  return false;
}

function getCauseCode(error: unknown): string | null {
  if (!(error instanceof Error) || !('cause' in error)) return null;
  const cause = (error as { cause?: unknown }).cause;
  if (cause && typeof cause === 'object' && 'code' in cause) {
    const code = (cause as { code?: unknown }).code;
    return typeof code === 'string' ? code : null;
  }
  return null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private readonly transport: EmailTransportClient | null;
  private readonly securityFrom: string;
  private readonly notificationsFrom: string;
  private readonly replyTo: string | undefined;
  private readonly retryDelaysMs: readonly number[];

  constructor(
    @Inject(ConfigService)
    configService: ConfigService<ApiEnv, true>,
    @Optional()
    @Inject(EMAIL_TRANSPORT_CLIENT)
    injectedTransport?: EmailTransportClient,
    @Optional()
    @Inject(EMAIL_RETRY_DELAYS_MS)
    retryDelaysMs?: readonly number[],
  ) {
    this.retryDelaysMs = retryDelaysMs ?? DEFAULT_RETRY_DELAYS_MS;
    const apiKey = configService.get('RESEND_API_KEY', { infer: true });
    const fromEmail = configService.get('EMAIL_FROM_ADDRESS', { infer: true });
    const fromName = configService.get('EMAIL_FROM_NAME', { infer: true });
    this.securityFrom = `${fromName} <${fromEmail}>`;
    this.notificationsFrom = configService.get('EMAIL_NOTIFICATIONS_FROM', { infer: true });
    this.replyTo = configService.get('EMAIL_REPLY_TO', { infer: true });

    if (injectedTransport) {
      this.transport = injectedTransport;
    } else if (apiKey) {
      const resend = new Resend(apiKey);
      this.transport = {
        async send(payload) {
          const response = await resend.emails.send(
            {
              from: payload.from,
              to: payload.to,
              replyTo: payload.replyTo,
              subject: payload.subject,
              html: payload.html,
              text: payload.text,
            },
            payload.idempotencyKey ? { idempotencyKey: payload.idempotencyKey } : undefined,
          );
          return {
            id: response.data?.id,
            error: response.error
              ? {
                  name: response.error.name,
                  message: response.error.message,
                  statusCode: response.error.statusCode,
                }
              : null,
          };
        },
      };
    } else {
      this.transport = null;
    }
  }

  isConfigured(): boolean {
    return this.transport !== null;
  }

  getSenderSummary(): {
    configured: boolean;
    securityFromAddress: string;
    securityFromName: string;
    notificationsFrom: string;
  } {
    const addressMatch = this.securityFrom.match(/<([^>]+)>/);
    const nameMatch = this.securityFrom.match(/^([^<]+)</);
    return {
      configured: this.isConfigured(),
      securityFromAddress: addressMatch?.[1] ?? this.securityFrom,
      securityFromName: nameMatch?.[1]?.trim() ?? 'Docstor Security',
      notificationsFrom: this.notificationsFrom,
    };
  }

  async sendEmail(request: EmailSendRequest): Promise<EmailSendResult> {
    if (!this.transport) {
      return {
        status: 'not_configured',
        error: 'RESEND_API_KEY is not configured in this environment.',
        retryable: false,
      };
    }

    const from = request.channel === 'security' ? this.securityFrom : this.notificationsFrom;
    const idempotencyKey = request.idempotencyKey ?? `email-${randomUUID()}`;
    const maxRetries = this.retryDelaysMs.length;

    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      try {
        const result = await this.transport.send({
          from,
          to: [request.to],
          replyTo: this.replyTo,
          subject: request.template.subject,
          html: request.template.html,
          text: request.template.text,
          idempotencyKey,
        });

        if (result.error) {
          const message = result.error.message ?? 'Email provider rejected message.';
          const isTransientTransport = isTransientEmailTransportError({
            statusCode: result.error.statusCode,
            errorName: result.error.name,
            message,
          });
          if (isTransientTransport && attempt < maxRetries) {
            const delayMs = this.retryDelaysMs[attempt] ?? 0;
            this.logger.warn(
              `Transient email transport error (attempt ${attempt + 1}/${maxRetries + 1}, retrying in ${delayMs}ms, subject="${request.template.subject}"): ${message}`,
            );
            if (delayMs > 0) await sleep(delayMs);
            continue;
          }
          const retryable = classifyEmailFailureRetryable({
            statusCode: result.error.statusCode,
            errorName: result.error.name,
            message,
          });
          this.logger.warn(
            `Email dispatch failed (retryable=${retryable}, subject="${request.template.subject}"): ${message}`,
          );
          return { status: 'failed', error: message.slice(0, 240), retryable };
        }

        this.logger.log(
          `Email dispatched successfully (channel=${request.channel}, subject="${request.template.subject}")`,
        );
        return {
          status: 'sent',
          providerRef: result.id ?? null,
          retryable: false,
        };
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Unexpected email transport failure.';
        const causeCode = getCauseCode(error);
        const logDetail = causeCode ? `${message} (cause=${causeCode})` : message;
        const isTransientTransport = isTransientEmailTransportError({
          statusCode: null,
          message: logDetail,
        });
        if (isTransientTransport && attempt < maxRetries) {
          const delayMs = this.retryDelaysMs[attempt] ?? 0;
          this.logger.warn(
            `Email dispatch threw transient error (attempt ${attempt + 1}/${maxRetries + 1}, retrying in ${delayMs}ms): ${logDetail}`,
          );
          if (delayMs > 0) await sleep(delayMs);
          continue;
        }
        const retryable = classifyEmailFailureRetryable({
          statusCode: null,
          message: logDetail,
        });
        this.logger.warn(`Email dispatch threw exception (retryable=${retryable}): ${logDetail}`);
        return {
          status: 'failed',
          error: message.slice(0, 240),
          retryable,
        };
      }
    }

    return {
      status: 'failed',
      error: 'Unexpected email transport failure.',
      retryable: true,
    };
  }
}
