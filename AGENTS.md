# AGENTS.md — V1-DocStor Engineering & Security Directives

These instructions apply to all AI coding agents and contributors working in the V1-DocStor repository.

## 1. Approved Technology Architecture

- **Frontend (`apps/web`):** Next.js App Router, React, strict TypeScript, Ant Design (`antd` v6) + `@ant-design/icons` + `@ant-design/nextjs-registry`, Tailwind CSS v4 (cascade-layered via `@ant-design/cssinjs` `<StyleProvider layer>`), TanStack Query, Antd Form, Antd Table, Zod, and Recharts (for visualisations when introduced).
- **Backend (`apps/api`):** NestJS modular monolith, strict TypeScript, `/api/v1` REST API, Swagger/OpenAPI, Zod environment validation, and Pino (`nestjs-pino`) structured logging.
- **Database & Storage (PROMPT-003+):** Supabase PostgreSQL, Drizzle ORM & Drizzle Kit, Supabase Auth, Supabase private object storage, PostgreSQL RLS, dedicated `app` and `audit` schemas, UUIDv4 primary keys, and tenant-aware composite foreign keys.
- **Disallowed dependencies:** Do not introduce `shadcn/ui`, `react-hook-form`, `@tanstack/react-table`, `lucide-react`, Redis, Kafka, Kubernetes, GraphQL, microservices, or unnecessary monorepo orchestrators (Turborepo/Nx) without explicit architectural approval.

## 2. Official Brand Identity & Ant Design-First UI

- **Official Colours:**
  - Primary Brown: `#764E01`
  - Secondary Sunset Yellow: `#CE962F` (use dark accessible ink `#2B1B00` on Sunset Yellow surfaces; never assume white text passes contrast)
  - Neutral Grey: `#5F5F5F`
- Configure colours centrally in `apps/web/src/theme/brand-theme.ts` via Ant Design Design Tokens and CSS variables. Avoid hard-coding colours across components.
- Keep semantic status colours (`success`, `warning`, `error`, `info`) distinct from decorative brand accents.
- Prefer native Ant Design components (`Layout`, `Menu`, `Table`, `Form`, `Card`, `Tag`, `Alert`, `Result`, `Skeleton`, `Empty`) with Tailwind used only for supplementary layout/spacing.
- Use the official **Docstor** logo asset (and the symbol-only mark when the sidebar is collapsed).
- **Modal & destructive/session UX:** Set `maskClosable={false}` and `keyboard={false}` on form and confirmation `<Modal>` dialogs (close only via Cancel/Close buttons). Require an explicit confirmation prompt before signing out. Keep `<WizardModal>` strictly to interactive input/review steps so **Review** is the final step that submits to the API; render post-submit outcomes in a separate `<Modal>`.

## 3. Code Quality, Modularity & Strict TypeScript

- Keep `strict: true` and `noUncheckedIndexedAccess: true` enabled across all packages. Never disable strict checks or add `@ts-ignore` / `any` shortcuts to silence errors.
- Keep browser-safe packages (`packages/contracts`) completely free of Node.js APIs, database drivers, or server credentials.
- **Frontend modularity & separation of concerns:** Keep App Router `page.tsx` files as thin wrappers. Organise UI by domain/feature folders (`apps/web/src/components/<domain>/<feature>/`), separate TanStack Query/state/mutation logic into custom hooks (`apps/web/src/hooks/<domain>/`), and reuse shared primitives (tables, badges, `LifecycleReasonModal`). Target ~60–180 lines per file and avoid `>200`-line UI monoliths from the start.
- **Verified RBAC, Drizzle & PostgreSQL invariants:**
  - Always match frontend `hasPermission` / `requiredAnyPermissions` checks strictly against exact permission codes in `packages/database/src/permissions-catalogue.ts`.
  - Never pass raw JavaScript arrays directly into Drizzle `sql` `ANY(${arr}::uuid[])` / `ANY(${arr}::text[])` expressions — always use `sqlUuidArray` / `sqlTextArray` from `@v1-docstor/database`.
  - Include `#variable_conflict use_column` in PL/pgSQL `RETURNS TABLE (...)` functions whose output column names match table columns, and never edit already-applied migrations (use additive migrations instead).
  - In seeds and migrations, resolve persisted roles/entities by natural unique keys (e.g., `(tenant_id, code)`), never by array index order.

## 4. Security, Multi-Tenancy & Data Integrity

- **Multi-tenant isolation:** Every tenant-owned record must be scoped by `tenant_id` (and company/department where applicable) using tenant-aware composite foreign keys and PostgreSQL Row-Level Security (RLS).
- **Default-deny authorisation:** Enforce NestJS guards and scoped RBAC on every protected route; deny access by default unless explicitly permitted. Never ship fake login or authentication bypasses.
- **Restricted DB runtime role:** Runtime queries must execute under a restricted non-`BYPASSRLS` database role with transaction-local tenant context (`SET LOCAL` / `set_config(..., true)`), never bypassing RLS with superuser credentials on pooled connections.
- **Private document storage:** All document buckets must be private (`public: false`). Serve uploads and downloads solely via short-lived signed URLs issued after JWT + tenant + RBAC verification.
- **Secure environment handling:** Never commit `.env` files, keys, tokens, or connection strings. Never place server secrets in `NEXT_PUBLIC_*` variables. Validate environment configuration at startup.
- **No destructive migrations without approval:** Never run destructive schema changes or reset production/shared databases without explicit developer approval.
- **Never weaken security to meet delivery deadlines.**

## 5. Synthetic Development Data & Honesty

- Clearly mark any synthetic demonstration fixtures in the UI as demonstration data.
- Never fabricate simulated uploads, downloads, approvals, database health, test results, or command outputs.
- Mark unimplemented features honestly as unavailable or coming soon.

## 6. Testing & Verification

- Every meaningful change must pass `pnpm typecheck`, `pnpm lint`, `pnpm build`, and automated unit/integration/browser tests (`pnpm test`, `pnpm test:e2e`) without skipped or relaxed assertions.

## 7. GitHub Governance

- Comply strictly with `CONTRIBUTING.md`, `.github/CODEOWNERS`, and `.github/pull_request_template.md`.
- Always work on short-lived `feat/*` branches created from `dev`.
- Never push directly to `dev` or `main`, never force-push, and never bypass `@micha-tech` review approval.
