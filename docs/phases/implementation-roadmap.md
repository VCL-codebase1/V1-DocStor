# Implementation Roadmap

| Stage              | Scope                                                                                                                                             | Status          |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| **PROMPT-001**     | Read-only environment preflight, dependency compatibility verification, security & risk audit                                                     | Completed       |
| **PROMPT-002**     | Monorepo foundation, Next.js + Ant Design v6 brand shell, NestJS 12 API + health endpoint, shared packages, CI & smoke tests                      | **In Progress** |
| **PROMPT-003**     | Supabase provisioning, `packages/database` (Drizzle `app` & `audit` schemas, composite FKs, RLS), Supabase Auth & tenant RBAC foundation          | Planned         |
| **PROMPT-004**     | Company/department CRUD, controlled document metadata & numbering, private Storage upload/signed retrieval, audit trail, FTS & Recharts dashboard | Planned         |
| **Post-Prototype** | `apps/worker` (`pg-boss`), approval workflows, retention & legal holds, Resend emails, Sentry monitoring                                          | Deferred        |
