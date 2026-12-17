# V1-DocStor

**Store. Control. Secure. Retrieve. Comply.**

V1-DocStor is a secure, multi-tenant enterprise document management, document control and records governance platform built initially for Vethan Concepts Group Limited (VCGL) and its subsidiaries, with future commercial SaaS deployment.

## Current Implementation Status

**Stage: Authentication, Identity Resolution & Bootstrap Foundation (PROMPT-004)**

- Monorepo initialised with `pnpm` workspaces, strict TypeScript (`~6.0.3`), ESLint 9 flat config, and Prettier.
- Frontend (`apps/web`): Next.js 16 App Router, React 19, Ant Design v6 with `@ant-design/nextjs-registry`, Tailwind CSS v4 cascade layers, official V1-DocStor brand theme, Supabase SSR session refresh & fail-closed route protection via `src/proxy.ts`, real authentication routes (`/login`, `/forgot-password`, `/reset-password`, `/auth/callback`, `/auth/activate`, `/auth/mfa/enrol`, `/auth/mfa/verify`, `/auth/select-workspace`, `/platform`), responsive application shell with sign-out & permission-aware nav, plus Master Tenant Dashboard & Document Library.
- Backend (`apps/api`): NestJS 12 modular monolith with `/api/v1` prefix, Zod environment validation, root `.env` / external `V1_DOCSTOR_ENV_FILE` loading, Pino structured logging, explicit CORS, global `RateLimitGuard` and default-deny `JwtAuthGuard`, cryptographic Supabase `ES256` JWKS verification (`jose`), identity resolution + intra-tenant RBAC guards (`/api/v1/me`, `/api/v1/me/workspaces`, `/api/v1/me/permissions`, `/api/v1/auth/*`, `/api/v1/platform/overview`), Swagger/OpenAPI at `/api/v1/docs`, and public `/api/v1/health` + `/api/v1/health/ready`.
- Database (`packages/database`): Drizzle ORM PostgreSQL schema across dedicated `app` (`20` tables including singleton `app.platform_bootstrap_state` in pending migration `0003`) and `audit` (`events`) schemas, tenant-aware composite FKs, advisory-locked hierarchy cycle triggers, immutable audit trigger, `FORCE ROW LEVEL SECURITY`, migration `0002` privilege hardening, restricted runtime role (`v1_docstor_app`, `NOBYPASSRLS`) via Supabase Transaction Pooler (`:6543`), Data API isolation (`anon`/`authenticated`/`authenticator` revoked), idempotent two-tenant dev seed, `31` live Supabase isolation tests, and one-time CLI bootstrap (`pnpm admin:bootstrap`).
- Shared packages (`packages/config`, `packages/contracts`): Shared TypeScript/ESLint/Prettier presets and browser-safe Zod schemas including auth, password policy, and `sanitizeRedirectPath`.

### Known Limitations & Pending Approvals (Current Stage)

- **Pending migration `0003` & credential rotation:** Additive migration `0003_auth_identity_bootstrap.sql` is generated and version-controlled, awaiting credential rotation confirmation and owner authorisation before executing `pnpm db:migrate` against Supabase.
- **No initial Platform Administrator created yet:** `pnpm admin:bootstrap --email=<operator>` is implemented and unit-tested, awaiting explicit owner execution approval.
- **Synthetic workspace fixtures pending PROMPT-005:** Tenant CRUD, document uploads, signed storage URLs, and workflow approvals arrive in PROMPT-005+; existing `/dashboard` and `/documents` screens still show labelled demonstration widgets.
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
| Swagger / OpenAPI               | `http://localhost:3001/api/v1/docs`         | Enabled only when `NODE_ENV !== 'production'` and `SWAGGER_ENABLED=true` |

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
