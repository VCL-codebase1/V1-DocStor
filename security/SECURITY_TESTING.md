# Security & Quality Testing (V1-DocStor)

This repo is a **highly secured, multitenant document storage and intelligence enterprise platform**. Security controls are enforced in CI and by branch protection (PR + CODEOWNER approval by @micha-tech).

## CI gates (required checks on PRs to `dev` / `main`)
- **CI / Lint / Syntax** (`lint_syntax`) — syntax/style gate.
- **CI / Unit tests (Jest)** (`unit_tests`).
- **CI / Integration / API tests (Supertest)** (`integration_tests`).
- **CI / Build** (`build`).
- **CodeQL Analyze** (`analyze`) — SAST (security-extended).
- **Security / Secret scan (Gitleaks)** (`gitleaks`).
- **Security / Trivy (filesystem / vuln / misconfig / secret)** (`trivy_fs`).
- **Security / Trivy (IaC/config)** (`trivy_config`).
- **Security / Semgrep (SAST / OWASP)** (`semgrep`).
- **Security / Dependency Review** (`dependency_review`, PRs) — blocks high+ vulnerable deps.
- **Security / OpenSSF Scorecard** (`scorecards`) — supply-chain posture.
- **Performance / k6 performance smoke** (`k6_smoke`).

> DAST (OWASP ZAP) runs as an on-demand workflow (`DAST (OWASP ZAP)`) against a provided `target_url` (staging/preview) because this repo has no deployed target yet. Once a stable staging URL exists, schedule/trigger it regularly and make it required.

## What each covers
- **Syntax/lint/typecheck**: catches unsafe/invalid code early (`npm run lint`, `npm run typecheck`).
- **Jest (unit)**: business logic, authz decisions, crypto/helpers. Place in `tests/unit`.
- **Supertest (integration/API)**: real HTTP assertions for auth, tenancy, input validation. Place in `tests/integration`.
- **Security tests (Jest project `security`)**: authn, authz, tenant isolation, API/frontend controls. Place in `tests/security` (scaffolds included).
- **CodeQL**: deep semantic SAST (injection, auth flaws, etc.).
- **Semgrep**: OWASP Top 10 / Node / React / TS / secrets rules.
- **Gitleaks**: hardcoded secrets.
- **Trivy fs/config**: dependency & OS-package vulns, secrets, IaC misconfig.
- **OWASP ZAP** (DAST): runtime web/API vulns (headers, cookies, injection surfaces) against a live target. Config: `security/zap/rules.tsv`.
- **k6**: performance smoke/budgets (`security/k6/smoke.js`, p95 & error-rate thresholds).
- **Dependency Review / Scorecard**: supply-chain and vulnerable dependency gates.

## Multitenant security requirements (must be tested)
- Strict tenant isolation on every read/write/list/export (no cross-tenant IDOR/BOLA).
- Deny-by-default RBAC/ABAC; object-level authorization on every resource.
- Authn: strong password hashing, MFA/step-up, token rotation/revocation/expiry, brute-force limits.
- API: schema validation, rate limiting, pagination limits, safe errors, SSRF defenses, upload scanning.
- Data: encryption in transit/at rest, per-tenant keys where applicable, audited access.
- Frontend: CSP, XSS-safe rendering, CSRF protection, no secrets in client storage.

## Running locally
```bash
npm ci
npm run lint
npm run typecheck
npm run test:unit
npm run test:integration
npm run test:security
```
