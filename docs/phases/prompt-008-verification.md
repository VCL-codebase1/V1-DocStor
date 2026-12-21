# PROMPT-008 verification

## Dependencies and gaps

PR #7 landed on dev as d473a33. PR #8 landed on feat/tenant-administration as a910a94 and had no automated checks on its stacked target. Both were approved by micha-tech. Local reconciliation 9adb2a4 matches approved cf53cda exactly. The branch includes #8 changes absent from dev. Coordinate that dependency before submission.

- Reused the existing shell, tenant scope checks, document policy, organisation queries, storage accounting, event store and durable worker.
- Enhanced the existing dashboard, nine-step onboarding, Settings, metadata query, header search, navigation, audit filters and client cache keys.
- Added setup history, dismissals, personal document rows, indexed metadata search and operational report views.
- Fixed audit filtering after pagination, raw payload disclosure, unscoped storage presentation, false query flag coercion and a synthetic job race.
- Deferred CSV and all later workflow, retention, deployment and content-indexing features.

## Verification boundary

PASS refers only to the evidence column. BLOCKED requires further evidence. No signed-in browser scenario is certified by a redirect test. No owner walkthrough or authenticated screenshot was available during this run.

| #   | Criterion                                                       | Status   | Classification | Verification           | Evidence and remaining work                                                                          |
| --- | --------------------------------------------------------------- | -------- | -------------- | ---------------------- | ---------------------------------------------------------------------------------------------------- |
| 1   | Repository familiarisation completed                            | PASS     | REUSED         | Repository review      | Architecture, schema, contracts, clients, tests and governance inspected                             |
| 2   | Git dependency verified                                         | PASS     | REUSED         | Git and GitHub         | Both PRs approved by micha-tech and merged. See dependency notes                                     |
| 3   | Feature-gap assessment completed                                | PASS     | REUSED         | Source review          | Gaps classified before implementation                                                                |
| 4   | Existing Platform Administration preserved                      | PASS     | REUSED         | Automated              | Platform API suite passed. Platform payloads redacted                                                |
| 5   | Existing Tenant Administration preserved                        | PASS     | REUSED         | Automated              | Tenant API and live database suites passed                                                           |
| 6   | Existing authentication and RBAC preserved                      | PASS     | ENHANCED       | Automated              | Session, auth and scoped role suites passed. Check signed-in role transitions                        |
| 7   | Existing document management and storage preserved              | PASS     | REUSED         | Live and mocked        | Storage integration and file tests passed. Repeat signed-in upload through retrieval                 |
| 8   | No unnecessary duplicate modules introduced                     | PASS     | REUSED         | Source review          | Reused controllers, document library, settings, audit and report placeholder                         |
| 9   | Existing Master Tenant Dashboard enhanced without redevelopment | PASS     | ENHANCED       | Build                  | LiveDashboardView extended. Review visual continuity                                                 |
| 10  | Operational metrics authoritative                               | PASS     | ENHANCED       | Live SQL               | Document counts and quota regressions. Compare headline values in browser                            |
| 11  | Permission-aware widget visibility preserved                    | PASS     | ENHANCED       | Source review          | Server visibility flags control cards. Check employee profile                                        |
| 12  | Organisational scope restrictions preserved                     | PASS     | ENHANCED       | Live SQL               | Empty report scope and unrelated company excluded. Repeat with assigned department                   |
| 13  | Dashboard charts use actual authorised data                     | PASS     | ENHANCED       | Build and SQL          | Current counts drive breakdowns and lifecycle bars. Inspect labels                                   |
| 14  | Confidential aggregate leakage prevented                        | PASS     | FIXED          | Live SQL               | Low clearance omits confidential document from aggregate and personal counts                         |
| 15  | Existing incomplete checklist preserved                         | PASS     | REUSED         | Unit                   | Nine original milestones and pending card preserved                                                  |
| 16  | Genuine completion conditions enforced                          | PASS     | ENHANCED       | Unit                   | Each variable condition tested independently. Initial admin activation follows existing policy       |
| 17  | Completion persisted                                            | PASS     | NEW            | Live SQL               | Concurrent inserts converge under unique tenant key. Real completion walkthrough pending             |
| 18  | Completion card operational                                     | BLOCKED  | NEW            | Build                  | Completion component compiled. Verify real transition and screenshot                                 |
| 19  | Individual dismissal persisted                                  | PASS     | NEW            | Live SQL               | Membership dismissal hidden from other context. Repeat after login                                   |
| 20  | Workspace Setup history operational                             | BLOCKED  | ENHANCED       | Build                  | Settings renders historical checklist. Verify links after dismissal                                  |
| 21  | Completed onboarding does not reopen unnecessarily              | PASS     | NEW            | Source and SQL         | Saved snapshot takes precedence and runtime update rejected. Verify after archive                    |
| 22  | Existing global search interface operational                    | BLOCKED  | ENHANCED       | Build                  | Debounced suggestions and shortcuts compiled. Verify keyboard and mobile selection                   |
| 23  | Exact and prefix reference search operational                   | PASS     | ENHANCED       | Live SQL               | Exact and lowercase partial hyphenated references tested                                             |
| 24  | Metadata full-text search operational                           | PASS     | ENHANCED       | Live SQL               | Reordered terms and updated keywords matched                                                         |
| 25  | Advanced filters operational                                    | PASS     | ENHANCED       | Live SQL               | Combined owner, type and text tested. Exercise other combinations                                    |
| 26  | Authorised pagination and counts operational                    | PASS     | ENHANCED       | Live SQL               | Authorised window count and bounded parameters. Check multi-page navigation                          |
| 27  | Search index consistency verified                               | PASS     | NEW            | Live SQL               | Keyword change immediately visible. Category expression reviewed                                     |
| 28  | Cross-tenant and scoped search isolation verified               | PASS     | ENHANCED       | Live SQL               | Tenant RLS, unrelated company and report scope exercised. Test signed-in scope changes               |
| 29  | Confidential search leakage prevented                           | PASS     | FIXED          | Live SQL               | Hidden reference and title, wildcard and injection-like inputs returned zero                         |
| 30  | Favourites operational                                          | PASS     | NEW            | Live SQL               | Add, remove and visible-only queries passed                                                          |
| 31  | Favourites persist across sessions                              | BLOCKED  | NEW            | Live SQL               | Persistence uses membership rows. Repeat on a second device                                          |
| 32  | Duplicate favourites prevented                                  | PASS     | NEW            | Live SQL               | Repeated upserts yield one item per document                                                         |
| 33  | Recent documents operational                                    | PASS     | NEW            | Live SQL               | Access upsert and list passed. Confirm order across real opens                                       |
| 34  | Personal records isolated by membership                         | PASS     | NEW            | Live SQL               | Other actor and other tenant see no preferences                                                      |
| 35  | Revoked documents excluded from personal lists                  | PASS     | NEW            | Live SQL               | Changed visibility removes both personal lists and counts. Repeat live role revocation               |
| 36  | Existing audit architecture preserved                           | PASS     | REUSED         | Live SQL               | Immutable audit tests passed                                                                         |
| 37  | Enhanced audit filtering operational                            | PASS     | ENHANCED       | SQL and build          | Filtered query executes. Exercise populated event page                                               |
| 38  | Audit disclosure and sanitisation enforced                      | BLOCKED  | FIXED          | Source review          | Before-count document predicate and empty payloads. Check mixed live audit events                    |
| 39  | Operational activity feed authorised                            | BLOCKED  | ENHANCED       | Source and build       | Success allowlist and visibility gate. Verify actor-free presentation                                |
| 40  | Document Register Report operational                            | BLOCKED  | NEW            | Build and SQL          | Register uses paged authorised search. Verify report navigation                                      |
| 41  | Category and Company Distribution Reports operational           | PASS     | NEW            | Live SQL               | Scoped company and category aggregates. Up to 100 groups each                                        |
| 42  | Lifecycle Summary Report operational                            | PASS     | NEW            | Live SQL               | Lifecycle grouped by document. Compare browser report                                                |
| 43  | Storage Utilisation Report operational                          | BLOCKED  | ENHANCED       | Live SQL               | Quota tests passed. Verify displayed byte totals                                                     |
| 44  | Organisation Summary Report operational                         | BLOCKED  | ENHANCED       | SQL and build          | Existing counts and active status queries. Compare administrator and scoped views                    |
| 45  | Report authorisation verified                                   | BLOCKED  | ENHANCED       | Live SQL               | Scope intersection and unauthenticated route tested. Signed-in report denial pending                 |
| 46  | CSV export secured or explicitly deferred                       | DEFERRED | NEW            | Decision review        | CSV, PDF and scheduled exports deferred under OPEN-005                                               |
| 47  | Dashboard and report metrics consistent                         | PASS     | ENHANCED       | Live SQL               | Dashboard and report totals compared with identical scope                                            |
| 48  | Necessary migrations applied safely                             | PASS     | NEW            | Live SQL               | 0011 journal verified after rollback validation and application                                      |
| 49  | Permission catalogue reconciled                                 | PASS     | ENHANCED       | Catalogue and live SQL | 58 codes. Existing custom report assignment count unchanged                                          |
| 50  | Navigation integrated                                           | PASS     | ENHANCED       | Build and browser      | New destinations protected. Verify signed-in menu visibility                                         |
| 51  | Cache isolation verified                                        | BLOCKED  | ENHANCED       | Source review          | Actor, tenant, context, filter keys and sign-out clearing. Verify live session switches              |
| 52  | Responsive interfaces verified                                  | BLOCKED  | ENHANCED       | Owner required         | Capture authenticated views at 1440, 1280, 1024, 768 and 390 px                                      |
| 53  | Accessibility reviewed                                          | PASS     | ENHANCED       | Source review          | Labels, text counts, keyboard shortcut and native controls. Verify focus, contrast and screen reader |
| 54  | Representative performance measured                             | PASS     | NEW            | Live timing            | Three small-sample runs per query family. HTTP latency and scale remain unverified                   |
| 55  | Formatting, lint and typechecking passed                        | PASS     | REUSED         | Automated              | Prettier, ESLint and strict workspace checks                                                         |
| 56  | Unit and API tests passed                                       | PASS     | ENHANCED       | Automated              | Database unit tests and API unit and HTTP suites                                                     |
| 57  | Live database verification passed                               | PASS     | ENHANCED       | Live                   | Database integration including storage and worker                                                    |
| 58  | Existing document pipeline and scanner regression verified      | PASS     | REUSED         | Mixed                  | Live ClamAV, storage probes and mocked processing. Signed-in round trip pending                      |
| 59  | Production builds passed                                        | PASS     | REUSED         | Automated              | Next production and Nest builds                                                                      |
| 60  | Playwright tests passed                                         | PASS     | ENHANCED       | Browser                | Chromium login, redirects, callback and access protection only                                       |
| 61  | Existing development data preserved                             | PASS     | REUSED         | Inventory              | Existing counts stable, two synthetic tenant rows retained. No row-by-row comparison                 |
| 62  | Swagger and documentation updated                               | PASS     | ENHANCED       | File review            | Swagger regenerated. ADRs 025 to 027 and roadmap updated                                             |
| 63  | Local Git checkpoint created                                    | PASS     | NEW            | Git                    | Local branch only. Implementation commit recorded in delivery report                                 |
| 64  | PROMPT-009 readiness assessed                                   | PASS     | NEW            | Assessment             | Hold PROMPT-009 for owner acceptance and outstanding checks                                          |

## Reproduction and results

On Windows with the configured development database, the following commands used the repository defaults. The shell invoked pnpm through pnpm.cmd.

| Command                                            | Evidence                                                                                                                     |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `pnpm format:check`, `pnpm lint`, `pnpm typecheck` | Prettier, ESLint and strict workspace TypeScript checks                                                                      |
| `pnpm test`                                        | Database unit 8/8 across 2 suites. API 78/78 across 12 suites including Jest and Supertest with mocked external dependencies |
| `pnpm test:db`                                     | Live PostgreSQL and private storage, 55/55 across 5 suites. Includes synthetic worker and personal lists                     |
| `pnpm --filter @v1-docstor/api test:clamav`        | 8/8 in 1 suite. Native daemon responded to PING at 127.0.0.1 port 3310. Includes simulated failure and service tests         |
| `pnpm build`                                       | Production packages, Nest and Next, 42/42 static pages                                                                       |
| `pnpm --filter @v1-docstor/api openapi:export`     | Generated docs/api/openapi.v1.json, formatted with Prettier                                                                  |
| `pnpm test:e2e`                                    | 5/5 Chromium smoke and route protection tests across 3 spec files. Original timeout and assertions retained                  |

The live document suite can print timings with MEASURE_WORKSPACE=true. It ran inside a restricted, already-open database transaction against development Supabase. Four synthetic documents were in the measured tenant, three visible. Elapsed times in milliseconds for three successive calls were 183, 173, 178 for exact-reference search, 842, 919, 975 for dashboard document statistics and 865, 792, 739 for report statistics. A separate 10-test document rerun also passed and is excluded from totals. EXPLAIN ANALYZE on the tenant and text-vector lookup returned Result and Sequential Scan. The tiny dataset does not demonstrate index use at scale. The timings exclude session checks, HTTP, rendering and other dashboard calls. API p95 and end-to-end dashboard targets remain unverified.

The follow-up performance run used the same four-document fixture and three samples per query. Dashboard document statistics now use one statement and took 144, 192 and 194 ms. Report statistics took 208, 143 and 145 ms. Reference search took 169, 167 and 210 ms. The dashboard now includes up to five visible recently opened documents in its response, which removes the subsequent request for that list.

A separate read-only test measured the sequence of database calls for a single-workspace document list on a warm development connection. It used random identifiers and executed all stages even when no rows matched. The original sequence took 4,853, 5,008 and 4,972 ms across 28 round trips. The revised sequence took 2,353, 2,055 and 1,987 ms across 11 round trips. These samples measure the cost of sequential calls. They exclude privileged-session checks, populated account data, HTTP and browser rendering.

Initial runs identified an SQL alias error, a competing worker taking a test upload, formatting drift, a nullable KPI type error and a 30-second route-smoke timeout. The worker fixture now runs in one transaction with the same claim, stale-lock and exhaustion assertions. No production worker or immutable audit changes were made. The failed cleanup left two synthetic tenant rows, an actor profile and one audit event. The development inventory before migration was 4 tenants, 3 documents, 4 files and 4 memberships. After cleanup it was 6 tenants, including the two synthetic rows, 3 documents, 4 files and 4 memberships. No production migration, reset or seed was executed.

## Owner verification

Use authorised administrator and scoped employee sessions with synthetic records. Capture only non-sensitive screenshots.

### Dashboard and onboarding

1. Existing dashboard remains familiar and functional.
2. Operational metrics reflect actual authorised records.
3. Existing incomplete onboarding checklist remains unchanged.
4. Completing applicable milestones triggers the completion card.
5. Dismissing the card persists across sessions.
6. Workspace Setup history remains accessible.
7. Completed onboarding does not reopen unnecessarily.

### Search

8. Global header search works.
9. Exact document reference search works.
10. Title and keyword search works.
11. Advanced filters work together.
12. Pagination and sorting work.
13. Inaccessible documents remain undiscoverable.

### Personal workspace

14. Add a document to favourites.
15. Open the favourites list.
16. Remove a favourite.
17. Open recently accessed documents.
18. Verify personal preferences persist.
19. Verify revoked access removes visible document metadata.

### Audit and reports

20. Existing Audit and Compliance interface remains functional.
21. Enhanced audit filters work.
22. Authorised event details display correctly.
23. Operational reports use actual data.
24. Confirm CSV remains unavailable.
25. Storage metrics remain consistent.

### Scoped employee experience

26. Dashboard adapts to effective permissions.
27. Search results respect organisational scope and clearance.
28. Personal document lists respect current access.
29. Administrative reports and setup history remain protected.
30. Existing document management remains functional.
