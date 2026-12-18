# V1-DocStor

**Store. Control. Secure. Retrieve. Comply.**

V1-DocStor is a secure, multi-tenant enterprise document management, document control and records governance platform built initially for Vethan Concepts Group Limited (VCGL) and its subsidiaries, with future commercial SaaS deployment.

## Current Implementation Status

**Stage: Platform Operations Console, Tenant Provisioning & Branded Email Infrastructure (PROMPT-005)**

- Monorepo initialised with `pnpm` workspaces, strict TypeScript (`~6.0.3`), ESLint 9 flat config, and Prettier.
- Frontend (`apps/web`): Next.js 16 App Router, React 19, Ant Design v6 with `@ant-design/nextjs-registry`, Tailwind CSS v4 cascade layers, official V1-DocStor brand theme, Supabase SSR session refresh & fail-closed route protection via `src/proxy.ts`, full authentication flow (`/login`, `/forgot-password`, `/reset-password`, `/auth/callback`, `/auth/activate`, `/auth/mfa/enrol`, `/auth/mfa/verify`, `/auth/select-workspace`), complete Platform Operations Console (`/platform`, `/platform/tenants`, `/platform/tenants/[tenantId]`, `/platform/administrators`, `/platform/invitations`, `/platform/audit`, `/platform/security`, `/platform/settings`) with multi-step onboarding wizards (`WizardModal`), Recharts telemetry, inline step-up MFA dialog, and empty-state onboarding checklist for newly provisioned real tenants.
- Backend (`apps/api`): NestJS 12 modular monolith with `/api/v1` prefix, Zod environment validation, Pino structured logging, explicit CORS, global `RateLimitGuard` and default-deny `JwtAuthGuard` enforcing granular 19-code platform permissions, privileged idle/max session limits, and `@RequireStepUp()` fresh MFA checks; REST API modules for `/api/v1/health/*`, `/api/v1/me/*`, `/api/v1/auth/*`, and `/api/v1/platform/*`; Resend transactional email module (`security@docstor.vctl.ng` / `notifications@docstor.vctl.ng`); Swagger UI at `/api/docs` & OpenAPI JSON at `/api/docs-json` (plus exported `docs/api/openapi.v1.json`).
- Database (`packages/database`): Drizzle ORM PostgreSQL schema across dedicated `app` (`22` tables) and `audit` (`events`) schemas (`23` tables total), tenant-aware composite FKs, advisory-locked hierarchy cycle triggers and last-admin protection (`pg_advisory_xact_lock`), immutable audit trigger, `FORCE ROW LEVEL SECURITY`, `6` applied migrations (`0000`–`0005`), restricted runtime role (`v1_docstor_app`, `NOBYPASSRLS`) via Supabase Transaction Pooler (`:6543`), Data API isolation (`anon`/`authenticated`/`authenticator` revoked), idempotent two-tenant dev seed, and live Supabase integration suites.
- Shared packages (`packages/config`, `packages/contracts`): Shared TypeScript/ESLint/Prettier presets and browser-safe Zod schemas including auth, platform administration contracts, 19 platform permissions, password policy, and `sanitizeRedirectPath`.

### Known Limitations & Pending Approvals (Current Stage)

- **Workspace Document & Org CRUD pending PROMPT-006:** Tenant-scoped Company/Department/User management, controlled document uploads, signed Supabase private storage URLs, and approval workflows follow in PROMPT-006+; demonstration metrics appear strictly on `-demo` workspaces while real newly provisioned tenants show zero-count onboarding checklists.
- **External Resend API Key & Custom SMTP Setup:** Resend domain verification is ready for `docstor.vctl.ng`; `RESEND_API_KEY` must be configured in the untracked runtime `.env` / secret vault before live email dispatch activates (`not_configured` status is reported honestly when unset).
- **Dev secret-storage exception (ADR-008):** Root gitignored `.env` + external `supabase-dev.env` are approved for local development only and must be replaced by managed secret vaults before staging/production.

## Technology Stack

- **Frontend:** Next.js 16 (App Router), React 19, TypeScript (strict), Ant Design 6, Ant Design Icons, Tailwind CSS 4, TanStack Query 5, Zod 4
- **Backend:** NestJS 12 (modular monolith), TypeScript (strict), Pino (`nestjs-pino`), Swagger/OpenAPI, Zod 4
- **Database:** PostgreSQL 18 / Supabase PostgreSQL, Drizzle ORM `0.45.x`, Drizzle Kit `0.31.x`, `pg`
- **Tooling & Testing:** pnpm 12 workspaces, ESLint 9, Prettier 3, Jest 30, Supertest, Playwright

## Prerequisites

- **Node.js:** `>=22.12.0` (verified on `v26.13.1` Active LTS)
- **pnpm:** `12.29.0` (`packageManager` pinned in `package.json`)
- **PostgreSQL:** `17+` / `18` local server or authorised `v1-docstor-dev` Supabase project (for database migrations, seeding, and integration tests)
- **Git:** `>=2.40` (with `core.longpaths true` recommended on Windows)

## Getting Started

### 1. Install dependencies

```powershell
pnpm install
```

### 2. Configure local environment

Copy placeholder keys from [.env.example](./.env.example) into a gitignored `.env` file (or external path referenced via `V1_DOCSTOR_ENV_FILE`). Never commit `.env` files or place server credentials in `NEXT_PUBLIC_*` variables.

### 3. Migrate, seed, and test database (requires local PG or dev Supabase)

```powershell
pnpm db:migrate
pnpm db:seed
pnpm test:db
```

### 4. Run local development servers

```powershell
# Run both frontend (http://localhost:3000) and backend (http://localhost:3001)
pnpm dev

# Or run individually
pnpm dev:web
pnpm dev:api
```

### 5. Build, lint, typecheck, and test

```powershell
pnpm typecheck
pnpm lint
pnpm build
pnpm test
pnpm test:e2e
pnpm format:check
```

## Application URLs (Development Defaults)

| Service                         | Default URL                                 | Notes                                                                    |
| ------------------------------- | ------------------------------------------- | ------------------------------------------------------------------------ |
| Frontend (`@v1-docstor/web`)    | `http://localhost:3000`                     | Fail-closed SSR protection redirects unauthenticated routes to `/login`  |
| Backend API (`@v1-docstor/api`) | `http://localhost:3001/api/v1`              | Global prefix `/api/v1`                                                  |
| API Liveness Health Check       | `http://localhost:3001/api/v1/health`       | Honest `not_configured` / `connected` / `error` status                   |
| API Readiness Check             | `http://localhost:3001/api/v1/health/ready` | `200 ready` or `503 not_ready` based on real `SELECT 1` probe            |
| Swagger / OpenAPI UI            | `http://localhost:3001/api/docs`            | Enabled only when `NODE_ENV !== 'production'` and `SWAGGER_ENABLED=true` |
| OpenAPI JSON Spec               | `http://localhost:3001/api/docs-json`       | Deterministic spec also exported to `docs/api/openapi.v1.json`           |

## Repository Structure

```text
v1-docstor/
├── apps/
│   ├── web/                  # Next.js 16 App Router frontend (@v1-docstor/web)
│   └── api/                  # NestJS 12 modular monolith API (@v1-docstor/api)
├── packages/
│   ├── config/               # Shared TSConfig, ESLint and Prettier configs (@v1-docstor/config)
│   ├── contracts/            # Browser-safe Zod schemas and types (@v1-docstor/contracts)
│   └── database/             # Drizzle schemas, migrations, RLS policies & seed (@v1-docstor/database)
├── docs/
│   ├── architecture/         # Foundation baseline & decision register
│   ├── database/             # Database architecture, ERD, RLS & workflow docs
│   ├── product/              # Prototype scope notes
│   └── phases/               # Implementation roadmap
├── .github/
│   ├── workflows/            # GitHub Actions CI
│   ├── CODEOWNERS            # Repository ownership (@micha-tech)
│   └── pull_request_template.md
├── .env.example
├── .gitignore
├── .gitattributes
├── AGENTS.md
├── CONTRIBUTING.md
├── package.json
├── pnpm-workspace.yaml
└── tsconfig.base.json
```

## Contribution Workflow

All contributors must follow [CONTRIBUTING.md](./CONTRIBUTING.md):

- `main` is the stable branch; `dev` is the integration branch.
- **Do not push directly to `main` or `dev`.**
- Create a short-lived feature branch from `dev` (`feat/<short-name>`), open a Pull Request targeting `dev`, and wait for review and approval from `@micha-tech` (enforced via `.github/CODEOWNERS`).
