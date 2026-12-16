# V1-DocStor Foundation Baseline

## 1. Approved Stack Summary

| Layer                     | Technology                                                          | Version Baseline                                       |
| ------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------ |
| Runtime & Package Manager | Node.js LTS, pnpm workspaces                                        | Node `>=22.12.0` (verified `v26.13.1`), `pnpm@12.29.0` |
| Language                  | TypeScript (pinned `<6.1` for Nest/ESLint/Jest compatibility)       | `~6.0.3`                                               |
| Frontend                  | Next.js App Router, React, Ant Design, Tailwind CSS, TanStack Query | Next `16.x`, React `19.x`, Antd `6.x`, Tailwind `4.x`  |
| Backend                   | NestJS modular monolith, Swagger/OpenAPI, Pino, Zod                 | NestJS `12.x` (native ESM), Pino `10.x`                |
| Testing                   | Jest, ts-jest, Supertest, Playwright                                | Jest `30.x`, Supertest `7.x`, Playwright `1.66.x`      |

## 2. Monorepo Structure

- `apps/web` (`@v1-docstor/web`): Next.js 16 App Router UI with `@ant-design/nextjs-registry`, `@ant-design/cssinjs` (`<StyleProvider layer>`), and Tailwind CSS v4 `@layer theme, base, antd, components, utilities;`.
- `apps/api` (`@v1-docstor/api`): NestJS 12 ESM API exposing `/api/v1/health` and `/api/v1/docs` (non-production).
- `packages/config` (`@v1-docstor/config`): Shared TSConfig, ESLint 9 flat config, and Prettier presets.
- `packages/contracts` (`@v1-docstor/contracts`): Browser-safe Zod schemas and TypeScript contracts shared by frontend and backend.

## 3. Brand Identity

- **Primary Brown:** `#764E01`
- **Secondary Sunset Yellow:** `#CE962F` (paired with `#2B1B00` foreground ink for accessible contrast)
- **Neutral Grey:** `#5F5F5F`
- Supporting surface/semantic tokens live solely in `apps/web/src/theme/brand-theme.ts` and `apps/web/src/app/globals.css`.

## 4. Security Principles

1. **Zero secrets in Git or `NEXT_PUBLIC_*`:** Strict `.gitignore` and Zod env validation.
2. **Default-deny tenant isolation (PROMPT-003+):** Multi-tenant `tenant_id` composite FKs, PostgreSQL RLS, non-`BYPASSRLS` runtime role, and transaction-local context.
3. **Private object storage (PROMPT-004+):** Short-lived signed URLs issued only after JWT + RBAC checks.
4. **Honest runtime reporting:** `GET /api/v1/health` reports `database: "not_configured"` until PostgreSQL connectivity is wired and verified.

## 5. Deferred Modules & Feasibility Checks

- **Deferred until PROMPT-003+:** `packages/database` (Drizzle + Supabase PostgreSQL), Supabase Auth SSR/JWT verification, multi-tenant company/department CRUD, document upload/retrieval, audit logging.
- **Deferred until worker phase:** `apps/worker` (`pg-boss`), `resend` transactional emails, `@sentry/nextjs` / `@sentry/nestjs`.
- **Open feasibility validations (to verify when provisioning):**
  1. `pg-boss` v12 compatibility with Supabase Supavisor Session Pooler vs Direct connection.
  2. Drizzle Kit `0.31.x` migration generation across `app` and `audit` schemas with composite FKs and supplemental custom SQL for RLS policies.
