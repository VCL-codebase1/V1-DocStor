# V1-DocStor Branded Transactional Email & Resend Setup Guide

## 1. Architecture & Token Ownership

V1-DocStor uses **Resend** (`resend` SDK in `apps/api/src/modules/email/`) on verified sending domain `docstor.vctl.ng`, while **Supabase Auth** retains sole ownership of authentication credentials, password recovery verification links, invitation verification links, and TOTP MFA factors.

- **Security / Authentication Sender:** `Docstor Security <security@docstor.vctl.ng>`
- **Business Notification Sender:** `Docstor Notifications <notifications@docstor.vctl.ng>`

### Avoiding Duplicate Emails

1. When `RESEND_API_KEY` is configured in `apps/api`, NestJS creates new Auth invitations via Supabase Admin `auth.admin.generateLink({ type: 'invite', email, options: { redirectTo } })` (which mints the single-use verification link **without** dispatching Supabase's built-in email) and immediately sends the branded Docstor HTML template via Resend `EmailService`.
2. If the recipient already holds an active/existing Supabase Auth user record (`findUserByEmail`), NestJS does **not** reset their credentials or call `generateInviteLink`; instead it dispatches a branded notice linking to `${APP_BASE_URL}/auth/activate?invitation=<id>&scope=<platform|tenant>` and records delivery status `reconciled_existing_user`.
3. If `RESEND_API_KEY` is omitted or delivery rejects, `PlatformService` never fabricates success: the invitation remains persisted with `delivery_status = 'not_configured'` or `'failed'` and an explicit **Resend** action stays available in the Platform Console.

---

## 2. Environment Variables Required (`apps/api`)

Configure these inside your gitignored local `.env` or secret vault (`%LOCALAPPDATA%\v1-docstor\supabase-dev.env`), never in `.env.example` or `NEXT_PUBLIC_*`:

```env
APP_BASE_URL=http://localhost:3000
RESEND_API_KEY=<resend-api-key-for-docstor.vctl.ng>
EMAIL_FROM_ADDRESS=security@docstor.vctl.ng
EMAIL_FROM_NAME=Docstor Security
EMAIL_REPLY_TO=security@docstor.vctl.ng
EMAIL_NOTIFICATIONS_FROM="Docstor Notifications <notifications@docstor.vctl.ng>"
```

Ensure DNS records in your domain registrar for `docstor.vctl.ng` stay verified in the Resend dashboard:

- SPF (`TXT`)
- DKIM (`TXT`)
- DMARC (`_dmarc.docstor.vctl.ng`)

---

## 3. Supabase Dashboard Custom Auth Templates & Optional Custom SMTP

For password recovery (`/forgot-password`) and any direct Supabase Auth emails, paste the branded HTML templates from this repository into **Supabase Dashboard -> Authentication -> Emails**:

1. **Invite user template:** [invite-user.html](./supabase-auth-templates/invite-user.html)
2. **Reset password template:** [reset-password.html](./supabase-auth-templates/reset-password.html)

Both templates preserve `{{ .ConfirmationURL }}` and apply V1-DocStor colours (`#764E01`, `#CE962F`, `#5F5F5F`, `#F8F7F4`).

### Connecting Supabase Custom SMTP to Resend (Owner Action)

Under **Supabase Dashboard -> Authentication -> SMTP Settings**:

- **Host:** `smtp.resend.com`
- **Port:** `465` (SSL) or `587` (STARTTLS)
- **Username:** `resend`
- **Password:** Your `RESEND_API_KEY`
- **Sender Email:** `security@docstor.vctl.ng`
- **Sender Name:** `Docstor Security`

---

## 4. Supported Branded Templates in `apps/api`

All 5 templates in [email-templates.ts](../../apps/api/src/modules/email/email-templates.ts) HTML-escape all interpolated user/organisation fields, restrict CTA URLs to `http(s)://`, and provide plain-text fallbacks:

1. `renderPlatformAdminInvitationEmail`
2. `renderTenantAdminInvitationEmail`
3. `renderWorkspaceInvitationEmail`
4. `renderPasswordRecoveryEmail`
5. `renderSecurityNotificationEmail`
