# V1-DocStor

**Store. Control. Secure. Retrieve. Comply.**

V1-DocStor is a secure, multi-tenant enterprise document management, document control and records governance platform built initially for Vethan Concepts Group Limited (VCGL) and its subsidiaries, with future commercial SaaS deployment.

## Current Implementation Status

**Stage: Foundation Scaffold (PROMPT-002)**

- Monorepo initialised with `pnpm` workspaces, strict TypeScript (`~6.0.3`), ESLint 9 flat config, and Prettier.
- Frontend (`apps/web`): Next.js 16 App Router, React 19, Ant Design v6 with `@ant-design/nextjs-registry`, Tailwind CSS v4 cascade layers, official V1-DocStor brand theme, responsive application shell, synthetic demonstration Dashboard, and synthetic Document Library.
- Backend (`apps/api`): NestJS 12 modular monolith with `/api/v1` prefix, Zod environment validation, Pino structured logging, explicit CORS, global exception handling, Swagger/OpenAPI at `/api/v1/docs`, and `GET /api/v1/health`.
- Shared packages (`packages/config`, `packages/contracts`): shared TypeScript/ESLint/Prettier presets and browser-safe Zod schemas.

### Known Limitations (Current Stage)

- **No authentication yet:** Supabase Auth is not provisioned; the UI operates in explicitly labelled Demonstration Preview Mode without mock login or auth bypass.
- **No database or file storage yet:** `GET /api/v1/health` reports `database: "not_configured"`. `packages/database`, PostgreSQL RLS, and Supabase Storage signed URLs will be introduced in PROMPT-003+.
- **Synthetic fixtures only:** Dashboard metrics and Document Library records are static demonstration data. Unimplemented sidebar modules display honest "Soon" placeholders.

## Technology Stack

- **Frontend:** Next.js 16 (App Router), React 19, TypeScript (strict), Ant Design 6, Ant Design Icons, Tailwind CSS 4, TanStack Query 5, Zod 4
- **Backend:** NestJS 12 (modular monolith), TypeScript (strict), Pino (`nestjs-pino`), Swagger/OpenAPI, Zod 4
- **Tooling & Testing:** pnpm 12 workspaces, ESLint 9, Prettier 3, Jest 30, Supertest, Playwright

## Prerequisites

- **Node.js:** `>=22.12.0` (verified on `v26.13.1` Active LTS)
- **pnpm:** `12.29.0` (`packageManager` pinned in `package.json`)
- **Git:** `>=2.40` (with `core.longpaths true` recommended on Windows)

## Getting Started

### 1. Install dependencies

```powershell
pnpm install
```

### 2. Configure local environment (optional for defaults)

Copy `.env.example` into local `.env` files if overriding default ports or origins. Never commit `.env` files.

### 3. Run local development servers

```powershell
# Run both frontend (http://localhost:3000) and backend (http://localhost:3001)
pnpm dev

# Or run individually
pnpm dev:web
pnpm dev:api
```

### 4. Build, lint, typecheck, and test

```powershell
pnpm typecheck
pnpm lint
pnpm build
pnpm test
pnpm test:e2e
pnpm format:check
```

## Application URLs (Development Defaults)

| Service                         | Default URL                           | Notes                                                                    |
| ------------------------------- | ------------------------------------- | ------------------------------------------------------------------------ |
| Frontend (`@v1-docstor/web`)    | `http://localhost:3000`               | Redirects `/` to `/dashboard`                                            |
| Backend API (`@v1-docstor/api`) | `http://localhost:3001/api/v1`        | Global prefix `/api/v1`                                                  |
| API Health Check                | `http://localhost:3001/api/v1/health` | Safe service status payload                                              |
| Swagger / OpenAPI               | `http://localhost:3001/api/v1/docs`   | Enabled only when `NODE_ENV !== 'production'` and `SWAGGER_ENABLED=true` |

## Repository Structure

```text
v1-docstor/
├── apps/
│   ├── web/                  # Next.js 16 App Router frontend (@v1-docstor/web)
│   └── api/                  # NestJS 12 modular monolith API (@v1-docstor/api)
├── packages/
│   ├── config/               # Shared TSConfig, ESLint and Prettier configs (@v1-docstor/config)
│   └── contracts/            # Browser-safe Zod schemas and types (@v1-docstor/contracts)
├── docs/
│   ├── architecture/         # Architecture & foundation baseline docs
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
