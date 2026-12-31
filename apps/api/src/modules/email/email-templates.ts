export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

const BRAND_BROWN = '#764E01';
const BRAND_SUNSET_YELLOW = '#CE962F';
const BRAND_GREY = '#5F5F5F';
const SURFACE_BG = '#F8F7F4';
const CARD_BORDER = '#E8E4DD';
const TEXT_PRIMARY = '#29251F';

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeActionUrl(url: string): string {
  const trimmed = url.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return 'https://docstor.vctl.ng';
}

function renderBrandedLayout(params: {
  preheader: string;
  eyebrow: string;
  heading: string;
  greeting: string;
  bodyParagraphs: string[];
  contextRows?: Array<{ label: string; value: string }>;
  ctaLabel?: string;
  ctaUrl?: string;
  securityNote: string;
}): string {
  const safePreheader = escapeHtml(params.preheader);
  const safeEyebrow = escapeHtml(params.eyebrow);
  const safeHeading = escapeHtml(params.heading);
  const safeGreeting = escapeHtml(params.greeting);
  const safeNote = escapeHtml(params.securityNote);

  const paragraphsHtml = params.bodyParagraphs
    .map(
      (p) =>
        `<p style="margin:0 0 14px 0;font-size:15px;line-height:1.6;color:${TEXT_PRIMARY};">${escapeHtml(p)}</p>`,
    )
    .join('');

  const contextHtml =
    params.contextRows && params.contextRows.length > 0
      ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:16px 0 20px 0;border:1px solid ${CARD_BORDER};border-radius:8px;background-color:${SURFACE_BG};">
          ${params.contextRows
            .map(
              (row) =>
                `<tr>
                  <td style="padding:10px 14px;font-size:13px;font-weight:600;color:${BRAND_GREY};border-bottom:1px solid ${CARD_BORDER};width:38%;">${escapeHtml(row.label)}</td>
                  <td style="padding:10px 14px;font-size:13.5px;font-weight:600;color:${TEXT_PRIMARY};border-bottom:1px solid ${CARD_BORDER};">${escapeHtml(row.value)}</td>
                </tr>`,
            )
            .join('')}
        </table>`
      : '';

  const safeCtaUrl = params.ctaUrl ? sanitizeActionUrl(params.ctaUrl) : null;
  const ctaHtml =
    params.ctaLabel && safeCtaUrl
      ? `<div style="margin:24px 0 18px 0;text-align:left;">
          <a href="${escapeHtml(safeCtaUrl)}" style="display:inline-block;background-color:${BRAND_BROWN};color:#FFFFFF;text-decoration:none;font-size:14.5px;font-weight:600;padding:12px 24px;border-radius:8px;border:1px solid ${BRAND_BROWN};">${escapeHtml(params.ctaLabel)}</a>
        </div>`
      : '';

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1.0" />
    <title>${safeHeading}</title>
  </head>
  <body style="margin:0;padding:0;background-color:${SURFACE_BG};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:${TEXT_PRIMARY};">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${safePreheader}</div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:${SURFACE_BG};padding:28px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background-color:#FFFFFF;border:1px solid ${CARD_BORDER};border-top:4px solid ${BRAND_SUNSET_YELLOW};border-radius:12px;overflow:hidden;">
            <tr>
              <td style="padding:24px 28px 16px 28px;border-bottom:1px solid ${CARD_BORDER};">
                <span style="display:inline-block;font-size:20px;font-weight:700;letter-spacing:-0.02em;color:${BRAND_BROWN};">Docstor</span>
                <span style="display:inline-block;margin-left:8px;font-size:12px;font-weight:600;color:${BRAND_GREY};">Enterprise Document Control</span>
              </td>
            </tr>
            <tr>
              <td style="padding:26px 28px 24px 28px;">
                <p style="margin:0 0 8px 0;font-size:11.5px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:${BRAND_BROWN};">${safeEyebrow}</p>
                <h1 style="margin:0 0 18px 0;font-size:22px;font-weight:700;line-height:1.3;color:${TEXT_PRIMARY};">${safeHeading}</h1>
                <p style="margin:0 0 14px 0;font-size:15px;font-weight:600;color:${TEXT_PRIMARY};">${safeGreeting}</p>
                ${paragraphsHtml}
                ${contextHtml}
                ${ctaHtml}
                <div style="margin:20px 0 0 0;padding:12px 14px;border-radius:8px;background-color:#FBF4E4;border:1px solid ${BRAND_SUNSET_YELLOW};font-size:12.5px;line-height:1.5;color:#2B1B00;">
                  <strong>Security notice:</strong> ${safeNote}
                </div>
              </td>
            </tr>
            <tr>
              <td style="padding:16px 28px;background-color:${SURFACE_BG};border-top:1px solid ${CARD_BORDER};font-size:12px;color:${BRAND_GREY};line-height:1.5;">
                <strong>V1-DocStor</strong> &middot; Store. Control. Secure. Retrieve. Comply.<br />
                This automated message was sent on behalf of your authorised Docstor administrator.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export function renderPlatformAdminInvitationEmail(params: {
  recipientName?: string | null;
  invitedByDisplayName: string;
  actionUrl: string;
  expiresHours: number;
  customMessage?: string | null;
}): RenderedEmail {
  const greeting = params.recipientName ? `Hello ${params.recipientName},` : 'Hello,';
  const body = [
    `${params.invitedByDisplayName} has invited you to serve as a Platform Super Administrator in V1-DocStor.`,
    ...(params.customMessage ? [`Message from your administrator: "${params.customMessage}"`] : []),
    `Accepting this invitation activates platform governance access only. You will be required to set a private password and enrol Two-Factor Authentication (TOTP MFA) before entering the Platform Console.`,
  ];

  const subject = 'Docstor Security: Platform Administrator Invitation';
  const html = renderBrandedLayout({
    preheader: 'You have been invited as a V1-DocStor Platform Super Administrator.',
    eyebrow: 'Platform Administration Invitation',
    heading: 'Activate your Platform Administrator access',
    greeting,
    bodyParagraphs: body,
    contextRows: [
      { label: 'Assigned Role', value: 'Platform Super Administrator' },
      { label: 'MFA Requirement', value: 'Mandatory TOTP (AAL2)' },
      { label: 'Link Validity', value: `${params.expiresHours} hours (single use)` },
    ],
    ctaLabel: 'Accept invitation & activate account',
    ctaUrl: params.actionUrl,
    securityNote:
      'Never forward this invitation link. Platform administration does not automatically grant access to any customer tenant documents.',
  });

  const text = `${greeting}\n\n${body.join('\n\n')}\n\nAccept invitation (${params.expiresHours}h expiry): ${sanitizeActionUrl(params.actionUrl)}\n\nV1-DocStor — Store. Control. Secure. Retrieve. Comply.`;
  return { subject, html, text };
}

export function renderTenantAdminInvitationEmail(params: {
  recipientName?: string | null;
  tenantName: string;
  invitedByDisplayName: string;
  actionUrl: string;
  expiresHours: number;
  customMessage?: string | null;
}): RenderedEmail {
  const greeting = params.recipientName ? `Hello ${params.recipientName},` : 'Hello,';
  const body = [
    `${params.invitedByDisplayName} has invited you to onboard as the Workspace Administrator for ${params.tenantName} on V1-DocStor.`,
    ...(params.customMessage ? [`Administrator note: "${params.customMessage}"`] : []),
    'Once activated, you will configure your organisation profile, companies, departments, roles, and document governance controls.',
  ];

  const subject = `Docstor Invitation: Manage ${params.tenantName}`;
  const html = renderBrandedLayout({
    preheader: `Activate your Workspace Administrator account for ${params.tenantName}.`,
    eyebrow: 'Workspace Onboarding',
    heading: `You have been invited to administer ${params.tenantName}`,
    greeting,
    bodyParagraphs: body,
    contextRows: [
      { label: 'Organisation', value: params.tenantName },
      { label: 'Assigned Role', value: 'Workspace Administrator (Tenant Admin)' },
      { label: 'Link Validity', value: `${params.expiresHours} hours (single use)` },
    ],
    ctaLabel: 'Accept invitation & open workspace',
    ctaUrl: params.actionUrl,
    securityNote:
      'This invitation is strictly bound to your email address. If you did not expect this workspace invitation, ignore this email.',
  });

  const text = `${greeting}\n\n${body.join('\n\n')}\n\nOrganisation: ${params.tenantName}\nAccept invitation (${params.expiresHours}h expiry): ${sanitizeActionUrl(params.actionUrl)}\n\nV1-DocStor — Store. Control. Secure. Retrieve. Comply.`;
  return { subject, html, text };
}

export function renderWorkspaceInvitationEmail(params: {
  recipientName?: string | null;
  tenantName: string;
  roleLabel: string;
  actionUrl: string;
  expiresHours: number;
}): RenderedEmail {
  const greeting = params.recipientName ? `Hello ${params.recipientName},` : 'Hello,';
  const body = [
    `You have been invited to join ${params.tenantName} on V1-DocStor.`,
    'Click below to verify your email address, set your password, and sign in to your workspace.',
  ];

  const subject = `Docstor Invitation: Join ${params.tenantName}`;
  const html = renderBrandedLayout({
    preheader: `Accept your invitation to ${params.tenantName} on Docstor.`,
    eyebrow: 'Account Invitation',
    heading: `Join ${params.tenantName} on Docstor`,
    greeting,
    bodyParagraphs: body,
    contextRows: [
      { label: 'Workspace', value: params.tenantName },
      { label: 'Role', value: params.roleLabel },
      { label: 'Link Validity', value: `${params.expiresHours} hours` },
    ],
    ctaLabel: 'Activate your account',
    ctaUrl: params.actionUrl,
    securityNote: 'Access is provisioned solely by your organisation administrator.',
  });

  const text = `${greeting}\n\n${body.join('\n\n')}\n\nActivate: ${sanitizeActionUrl(params.actionUrl)}\n\nV1-DocStor`;
  return { subject, html, text };
}

export function renderPasswordRecoveryEmail(params: {
  actionUrl: string;
  expiresMinutes: number;
}): RenderedEmail {
  const body = [
    'A password recovery request was submitted for your V1-DocStor account.',
    'Use the secure link below to choose a new password meeting enterprise complexity requirements.',
  ];
  const subject = 'Docstor Security: Reset Your Password';
  const html = renderBrandedLayout({
    preheader: 'Reset your V1-DocStor account password.',
    eyebrow: 'Account Security',
    heading: 'Reset your password',
    greeting: 'Hello,',
    bodyParagraphs: body,
    contextRows: [{ label: 'Recovery Window', value: `${params.expiresMinutes} minutes` }],
    ctaLabel: 'Set a new password',
    ctaUrl: params.actionUrl,
    securityNote:
      'If you did not request a password reset, you can safely ignore this email and contact your administrator if suspicious activity continues.',
  });

  const text = `Hello,\n\n${body.join('\n\n')}\n\nReset link (${params.expiresMinutes} min): ${sanitizeActionUrl(params.actionUrl)}`;
  return { subject, html, text };
}

export function renderSecurityNotificationEmail(params: {
  recipientName?: string | null;
  eventTitle: string;
  eventSummary: string;
  actionUrl?: string;
}): RenderedEmail {
  const greeting = params.recipientName ? `Hello ${params.recipientName},` : 'Hello,';
  const subject = `Docstor Security Notice: ${params.eventTitle}`;
  const html = renderBrandedLayout({
    preheader: params.eventTitle,
    eyebrow: 'Account Security Alert',
    heading: params.eventTitle,
    greeting,
    bodyParagraphs: [params.eventSummary],
    ctaLabel: params.actionUrl ? 'Review account security' : undefined,
    ctaUrl: params.actionUrl,
    securityNote:
      'If this change was not expected, contact your Platform or Organisation Administrator immediately.',
  });

  const text = `${greeting}\n\n${params.eventTitle}\n\n${params.eventSummary}`;
  return { subject, html, text };
}

export function renderWorkflowNotificationEmail(params: {
  recipientName?: string | null;
  tenantName: string;
  heading: string;
  summary: string;
  documentReference?: string | null;
  actionLabel: string;
  actionUrl: string;
  isSensitive: boolean;
}): RenderedEmail {
  const greeting = params.recipientName ? `Hello ${params.recipientName},` : 'Hello,';
  const safeSubject = params.isSensitive
    ? `Docstor Notification: Action required in ${params.tenantName}`
    : `Docstor: ${params.heading}`;
  const contextRows: Array<{ label: string; value: string }> = [
    { label: 'Workspace', value: params.tenantName },
  ];
  if (params.documentReference) {
    contextRows.push({ label: 'Reference', value: params.documentReference });
  }
  const bodyParagraphs = params.isSensitive
    ? [
        'A workflow update requires your attention in Docstor. Sensitive document details are withheld from email for confidentiality.',
        'Sign in to review the full record and take action securely.',
      ]
    : [params.summary];

  const html = renderBrandedLayout({
    preheader: params.isSensitive
      ? `You have a workflow update in ${params.tenantName}.`
      : params.heading,
    eyebrow: 'Workflow Notification',
    heading: params.isSensitive ? 'Document workflow update' : params.heading,
    greeting,
    bodyParagraphs,
    contextRows,
    ctaLabel: params.actionLabel,
    ctaUrl: params.actionUrl,
    securityNote:
      'Access is always re-verified after sign-in. Never forward workflow notification emails outside your organisation.',
  });

  const text = [
    greeting,
    '',
    params.isSensitive ? 'Document workflow update' : params.heading,
    ...bodyParagraphs,
    params.documentReference ? `Reference: ${params.documentReference}` : '',
    '',
    `${params.actionLabel}: ${sanitizeActionUrl(params.actionUrl)}`,
  ]
    .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
    .join('\n');

  return { subject: safeSubject, html, text };
}
