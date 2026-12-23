import type { ConfigService } from '@nestjs/config';
import type { ApiEnv } from '../../config/env.schema.js';
import {
  escapeHtml,
  renderPasswordRecoveryEmail,
  renderPlatformAdminInvitationEmail,
  renderSecurityNotificationEmail,
  renderTenantAdminInvitationEmail,
  renderWorkspaceInvitationEmail,
} from './email-templates.js';
import { EmailService, type EmailTransportClient } from './email.service.js';

function createConfig(overrides: Partial<ApiEnv> = {}): ConfigService<ApiEnv, true> {
  const values: Record<string, unknown> = {
    RESEND_API_KEY: undefined,
    EMAIL_FROM_ADDRESS: 'security@docstor.vctl.ng',
    EMAIL_FROM_NAME: 'Docstor Security',
    EMAIL_REPLY_TO: 'security@docstor.vctl.ng',
    EMAIL_NOTIFICATIONS_FROM: 'Docstor Notifications <notifications@docstor.vctl.ng>',
    ...overrides,
  };
  return { get: (k: string) => values[k] } as unknown as ConfigService<ApiEnv, true>;
}

describe('Branded Email Templates & EmailService', () => {
  it('escapes HTML injection payloads safely across templates', () => {
    expect(escapeHtml('<script>alert("xss")</script>')).toBe(
      '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;',
    );

    const rendered = renderTenantAdminInvitationEmail({
      recipientName: '<img src=x onerror=alert(1)>',
      tenantName: 'Acme & "Partners" <Corp>',
      invitedByDisplayName: 'Admin <admin@docstor.vctl.ng>',
      actionUrl: 'https://app.docstor.vctl.ng/auth/activate?token=secret123',
      expiresHours: 72,
      customMessage: '<script>evil()</script>',
    });

    expect(rendered.html).not.toContain('<script>');
    expect(rendered.html).not.toContain('<img src=x');
    expect(rendered.html).toContain('#764E01');
    expect(rendered.html).toContain('#CE962F');
    expect(rendered.text).toContain('Acme & "Partners" <Corp>');
  });

  it('renders all 5 required email templates with accessible text fallback', () => {
    const plat = renderPlatformAdminInvitationEmail({
      recipientName: 'Operator',
      invitedByDisplayName: 'Root Admin',
      actionUrl: 'http://localhost:3000/auth/activate',
      expiresHours: 72,
    });
    expect(plat.subject).toContain('Platform Administrator');
    expect(plat.text).toContain('Store. Control. Secure.');

    const ws = renderWorkspaceInvitationEmail({
      tenantName: 'Meridian Holdings',
      roleLabel: 'Document Controller',
      actionUrl: 'http://localhost:3000/auth/activate',
      expiresHours: 48,
    });
    expect(ws.html).toContain('Document Controller');

    const rec = renderPasswordRecoveryEmail({
      actionUrl: 'http://localhost:3000/auth/callback?next=%2Freset-password',
      expiresMinutes: 60,
    });
    expect(rec.subject).toContain('Reset Your Password');

    const alert = renderSecurityNotificationEmail({
      eventTitle: 'Platform Assignment Suspended',
      eventSummary: 'Your administrative privilege was suspended.',
    });
    expect(alert.html).toContain('Platform Assignment Suspended');
  });

  it('reports honest not_configured status when RESEND_API_KEY is absent', async () => {
    const service = new EmailService(createConfig());
    expect(service.isConfigured()).toBe(false);

    const res = await service.sendEmail({
      to: 'recipient@example.test',
      channel: 'security',
      template: renderSecurityNotificationEmail({
        eventTitle: 'Notice',
        eventSummary: 'Test',
      }),
    });

    expect(res.status).toBe('not_configured');
    expect(res.retryable).toBe(false);
  });

  it('classifies transient provider errors as retryable and passes idempotency keys', async () => {
    const capturedKeys: Array<string | undefined> = [];
    const mockTransport: EmailTransportClient = {
      async send(params) {
        capturedKeys.push(params.idempotencyKey);
        if (capturedKeys.length === 1) {
          return {
            error: { name: 'rate_limit_exceeded', message: 'Too many requests', statusCode: 429 },
          };
        }
        return { id: 're_msg_12345', error: null };
      },
    };

    const service = new EmailService(
      createConfig({ RESEND_API_KEY: 're_test_placeholder' }),
      mockTransport,
    );

    const first = await service.sendEmail({
      to: 'recipient@example.test',
      channel: 'security',
      idempotencyKey: 'invite-1-attempt-1',
      template: renderSecurityNotificationEmail({ eventTitle: 'T', eventSummary: 'S' }),
    });
    expect(first).toEqual({
      status: 'failed',
      error: 'Too many requests',
      retryable: true,
    });

    const second = await service.sendEmail({
      to: 'recipient@example.test',
      channel: 'security',
      idempotencyKey: 'invite-1-attempt-2',
      template: renderSecurityNotificationEmail({ eventTitle: 'T', eventSummary: 'S' }),
    });
    expect(second).toEqual({
      status: 'sent',
      providerRef: 're_msg_12345',
      retryable: false,
    });
    expect(capturedKeys).toEqual(['invite-1-attempt-1', 'invite-1-attempt-2']);
  });

  it('retries Resend transport failures with the same idempotency key and succeeds on retry', async () => {
    const capturedKeys: Array<string | undefined> = [];
    const mockTransport: EmailTransportClient = {
      async send(params) {
        capturedKeys.push(params.idempotencyKey);
        if (capturedKeys.length === 1) {
          return {
            error: {
              name: 'application_error',
              statusCode: null,
              message: 'Unable to fetch data. The request could not be resolved.',
            },
          };
        }
        return { id: 're_msg_retry_ok', error: null };
      },
    };

    const service = new EmailService(
      createConfig({ RESEND_API_KEY: 're_test_placeholder' }),
      mockTransport,
      [0, 0],
    );

    const res = await service.sendEmail({
      to: 'recipient@example.test',
      channel: 'security',
      idempotencyKey: 'invite-retry-key',
      template: renderSecurityNotificationEmail({ eventTitle: 'T', eventSummary: 'S' }),
    });

    expect(res).toEqual({
      status: 'sent',
      providerRef: 're_msg_retry_ok',
      retryable: false,
    });
    expect(capturedKeys).toEqual(['invite-retry-key', 'invite-retry-key']);
  });

  it('returns retryable failure after exhausting retries with the same auto-generated idempotency key', async () => {
    const capturedKeys: Array<string | undefined> = [];
    const mockTransport: EmailTransportClient = {
      async send(params) {
        capturedKeys.push(params.idempotencyKey);
        return {
          error: {
            name: 'application_error',
            statusCode: null,
            message: 'Unable to fetch data. The request could not be resolved.',
          },
        };
      },
    };

    const service = new EmailService(
      createConfig({ RESEND_API_KEY: 're_test_placeholder' }),
      mockTransport,
      [0, 0],
    );

    const res = await service.sendEmail({
      to: 'recipient@example.test',
      channel: 'security',
      template: renderSecurityNotificationEmail({ eventTitle: 'T', eventSummary: 'S' }),
    });

    expect(res).toEqual({
      status: 'failed',
      error: 'Unable to fetch data. The request could not be resolved.',
      retryable: true,
    });
    expect(capturedKeys).toHaveLength(3);
    expect(capturedKeys[0]).toMatch(/^email-/);
    expect(new Set(capturedKeys).size).toBe(1);
  });

  it('does not retry non-retryable 4xx provider errors', async () => {
    let attempts = 0;
    const mockTransport: EmailTransportClient = {
      async send() {
        attempts += 1;
        return {
          error: {
            name: 'validation_error',
            statusCode: 403,
            message: 'The domain is not verified.',
          },
        };
      },
    };

    const service = new EmailService(
      createConfig({ RESEND_API_KEY: 're_test_placeholder' }),
      mockTransport,
      [0, 0],
    );

    const res = await service.sendEmail({
      to: 'recipient@example.test',
      channel: 'security',
      template: renderSecurityNotificationEmail({ eventTitle: 'T', eventSummary: 'S' }),
    });

    expect(res).toEqual({
      status: 'failed',
      error: 'The domain is not verified.',
      retryable: false,
    });
    expect(attempts).toBe(1);
  });
});
