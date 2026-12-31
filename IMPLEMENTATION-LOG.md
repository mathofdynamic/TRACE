# TRACE Implementation Log

### Phase CF4.4 Durable webhook recovery

- Status: Local D1 owner-only recovery implemented; no remote migration,
  deployment, push, merge, resource, credential, or production change.
- Date: 2026-09-21
- Recovery contract: D1 webhook deliveries now retain the trusted normalized
  event, tenant/repository scope, bounded attempts, sanitized failure metadata,
  replay claim state, and operator identity. Queue/handler failures become
  `potentially_unresolved`; this does not claim remote retry exhaustion.
- Access: Owners can list at most 50 unresolved deliveries and request one
  replay by delivery ID. Server-side checks enforce workspace ownership,
  current installation/repository state, stored event validity, and an atomic
  single-winner `replaying` transition. Enqueue failures return to the
  recoverable state. Recovery actions are audited.
- Verification: `pnpm test:d1:cf44` covers normal completion, transient retry,
  post-write replay, four modeled failures, owner replay, existing-effect
  replay, concurrent claims, tenant/non-owner rejection, revoked access,
  enqueue failure/recovery, and exactly-one issue projection. These are local
  simulations; remote Queue exhaustion is not claimed.

### Phase CF4.3 Queue retry and business idempotency

- Status: Local D1 fault-injection proof complete; no staging or production
  deployment, resource, migration, credential, or legacy-infrastructure change.
- Date: 2026-09-21
- Verification: `pnpm test:d1:cf43` proves transient failure retry, replay after
  a business write before acknowledgement, one logical PR projection, tenant
  and repository preservation, and retry exhaustion without false success.
- Operational gap: staging uses `max_retries: 3` without a dead-letter queue.
  Exhausted messages are not acknowledged and leave the D1 delivery row
  `queued`; Cloudflare logs/Queue metrics are the only current operator signal.
  Production cutover requires a bounded DLQ or an owner-only durable replay
  path.

### Staging hardening and merge readiness

- Status: Hardening is implemented, deployed to staging, and regression-tested locally. Immutable Worker version `4817dae0-dd68-4e7b-9a7a-51ef00260882` is serving 100% of staging traffic; GitHub-backed freshness refresh and the completion-race fix are live.
- Date: 2026-08-14
- Freshness: `remote_head_sha` was null because the existing repository-selection and push-webhook paths did not yet populate the trusted default-branch head for the connected repository. The minimum fix now refreshes the selected repository through the authenticated GitHub App ref API and updates the existing webhook path for default-branch pushes. Unknown remains `Freshness unknown`; it is not mapped to current. Public `main` HEAD and the synchronized commit both read `4953addc8992f882a1c983bad061fb8035213276`.
- Sync recovery: A local pooled-PostgreSQL race test reproduced concurrent completion inserting duplicate promoted artifacts. `completeSync` now locks the operation row and performs validation, projection, promotion, and acknowledgement in one transaction. The regression test proves one completion and one idempotent retry; partial staged data cannot become current. The earlier staging transient `500` remains unproven because the live Wrangler tail stream did not provide an exception.
- Diagnostics: Sync route failures now emit only a bounded request ID, route, operation ID, and safe error category; the CLI surfaces the request ID without response bodies, credentials, token hashes, source, or Markdown.
- Audit verification: The staging application path previously showed device approval, repository connection, sync start/completion, rejection, divergence, and revocation records. A later direct Neon re-query timed out; it was not reproduced through application requests, no public audit endpoint was added, and the operator credential was removed before another direct query.
- Migration review: `0004` creates the bridge tables and constraints, `0005` moves artifact uniqueness to operation scope and adds audit metadata, and `0006` backfills `request_key_hash` from `device_code_hash` before enforcing `NOT NULL`. A temporary local fresh-database run and a populated `0003` upgrade run both applied all seven ledger entries and verified the bridge tables and `request_key_hash` constraint.
- Secret handling: `.env.local` was deleted after operator migration access was no longer required. It is not tracked and must not be recreated for this phase. Rotate the staging Neon password because it was pasted into chat.
- Deployment: Immutable version `4817dae0-dd68-4e7b-9a7a-51ef00260882` was promoted with the supported Wrangler version-deployment path to 100% of `trace-test-staging` traffic (deployment `986a6efd-0d6e-45a8-b84b-9970a62b37ba`). Health and unauthenticated route boundaries were reverified. The earlier Windows upload/promotion interruption and version `2a87b573-fb0b-4938-9419-de74dc273a7e` remain historical.
- Scope: No production migration or deployment, commit, push, or PR was performed. Publication branch `codex/local-dashboard-bridge` was created separately; changes remain uncommitted.

### Initial live staging CLI-to-dashboard acceptance

- Status: The initial real authenticated staging happy path completed through projection. The later hardening deployment and freshness refresh are recorded in the merge-readiness entry above. Production was not touched.
- Date: 2026-08-14
- Initial acceptance Worker: `trace-test-staging`, version `2a87b573-fb0b-4938-9419-de74dc273a7e`, 100% staging traffic.
- Targeting: `TRACE_ENVIRONMENT=staging`; the CLI reported `Environment: Staging` and the expected staging server. The credential was stored outside the repository with Windows DPAPI and was never printed.
- Authorization: Owner-approved device authorization completed. `trace whoami` reported the `mathofdynamic on GitHub` workspace, `mathofdynamic/TRACE` and `mathofdynamic/Radar` repository scope, and an active scoped connection. Database verification found one active connection with no exposed token/hash.
- Repository: `trace connect` matched exactly `mathofdynamic/TRACE`; `trace status` persisted the staging binding and a valid `.trace` record.
- Analysis: Local run on branch `main` at `4953addc8992f882a1c983bad061fb8035213276` produced 233 supported files, 752 file-level/unsupported files, 8,005 symbols, and four deterministic findings. The artifact validated; semantic inference was disabled and no source was sent to the cloud.
- Sync: Dry run listed three eligible internal artifacts totaling 32,592 bytes, zero excluded artifacts, `sourceCodeIncluded: false`, and `codeSnippetsIncluded: false`. The first real sync uploaded 4,786 bytes; a daily report increment uploaded one new artifact (2,269 bytes); the interrupted weekly-report upload resumed one missing artifact (25,537 bytes) and promoted operation `920ae2ed-117c-48d5-844a-c26f92ae37dd` atomically. Final snapshot: three artifacts, 32,592 bytes.
- Projection: Staging PostgreSQL contains the completed snapshot, local execution origin, branch/commit metadata, two reports, one completed analysis run, and four deterministic findings. The repository's latest synchronized timestamp and snapshot are current in the server/API projection. No fixture rows were used.
- Reliability/security: Repeated sync returned `idempotent: true` and uploaded zero bytes. Controlled staging checks returned traversal `400`, unauthorized repository `403`, checksum mismatch `422`, and stale-base divergence `409`; failed checksum data was not promoted. A controlled offline client test preserved `.trace` and returned the safe unavailable message; restoring staging recovered with an idempotent sync. Audit rows exist for connection approval, sync start/completion, artifact rejection, and divergence.
- Revocation recovery: Dashboard revocation rejected the old credential (`whoami` reported invalid/expired and `sync` required authentication). Re-authentication stored a new DPAPI credential and restored the exact workspace/repository binding. The first post-revocation idempotent sync exposed a CLI defect: it attempted `/api/sync/complete` for an already-completed operation owned by the revoked connection. The CLI now honors a completed negotiation without calling `complete`; a regression test covers credential rotation, and staging recovery returns `idempotent: true` with `uploaded: 0`.
- Acceptance limits at that time: The first immediate retry of the interrupted upload returned a transient generic `500`; the staged operation remained non-current, subsequent retry returned `200`, and recovery completed. Wrangler tail could not establish its live log stream from this environment, so no server exception is claimed. Dashboard visual inspection and browser-session revocation required an owner-authenticated browser; freshness was `null` because the staging repository had no `remote_head_sha` to compare. These limits were superseded by the deployed hardening and owner visual acceptance recorded above.
- Secret handling: `.env.local` was Git-ignored, never printed, copied into tracked files, uploaded, or written to `.trace`, and was deleted after operator access ended. Rotate the staging Neon password because it was pasted into chat.
- Validation: `pnpm check` passed (26/26 typechecks, 26/26 unit tasks, 15/15 builds); `pnpm test:e2e` passed 17/17 after starting the supported local PostgreSQL cluster; `pnpm cf:build` passed; CLI tests passed 9/9; schema tests passed 4/4; bridge integration passed 6/6; local migration rerun passed; `git diff --check` passed with only CRLF normalization warnings; tracked secret/runtime scan found no tracked `.trace`, credential-like file, or real token.

### Staging database migration and bridge retest

- Status: Staging database access unblocked; migrations applied and the previous CLI authorization 500 resolved. The real login approval remains owner-gated by GitHub authentication in the browser environment.
- Date: 2026-08-13
- Secret handling: `.env.local` exists and is gitignored. Its `DATABASE_URL` was loaded only into short-lived migration/query processes. It was not printed, copied into the repository, uploaded, or written to `.trace`.
- Database identity: The connection matched the configured `trace-staging-postgres` Hyperdrive origin and expected Neon database/user identity. The TRACE schema was present; no production marker was present.
- Migration state: Before migration, `drizzle.__drizzle_migrations` contained entries through `0003_fair_nomad` (four rows). After the operator migration, it contains all seven journal entries through `0006_perfect_falcon`. The repository-supported `scripts/postgres/migrate.ps1` path was made Windows-safe by routing pnpm through `cmd.exe` and preserving the exit code; an idempotent rerun exited successfully.
- Schema verification: `cli_device_authorizations`, `cli_connections`, `sync_operations`, `sync_uploads`, `synced_artifacts`, audit, repository, and analysis tables exist. `request_key_hash` is `text NOT NULL` with its request/created index. Sync uniqueness indexes and foreign keys are present. The organization foreign key exists semantically under the database's existing constraint name rather than the generated name expected by the local migration text.
- Root cause: The Worker was deployed against a database whose migration ledger stopped before the bridge migrations. `POST /api/cli/device/start` therefore queried bridge schema that did not exist, producing the generic 500. After applying `0004-0006`, the same endpoint returned HTTP 200 with the complete device authorization response.
- Live retest: A real staging CLI login process is polling the issued device authorization. The staging authorization page redirects to GitHub sign-in, but this execution environment has no authenticated GitHub browser session, so approval cannot be completed without owner interaction. No CLI credential has been issued.
- Validation after migration: `pnpm check` passed (26/26 typechecks, 26/26 unit tasks, 15/15 builds); `pnpm test:e2e` passed 17/17 after restoring local PostgreSQL; bridge integration passed 6/6; CLI passed 8/8; schema tests passed 4/4; `pnpm cf:build` passed; `git diff --check` passed. Security scan found no tracked runtime `.trace`, environment, private-key, or real-token files.
- Remaining owner action: Sign in to the staging TRACE dashboard with the authorized GitHub account and approve the active CLI device request. Then rerun/continue `trace login`, `trace connect`, analysis, sync, and the remaining live acceptance checks. Production was not touched.

## Current status

- Implementation frontier: Local-to-dashboard intelligence bridge and UX redesign. The bridge is merged, accepted against staging, and the hardening Worker is deployed to 100% of staging traffic.
- Current staging Worker: `4817dae0-dd68-4e7b-9a7a-51ef00260882` on `trace-test-staging`.
- Current phase: Staging-accepted bridge; local UX redesign implementation is in review.
- Last completed phase: Local-to-dashboard bridge and staging hardening.
- Branch: `main` (local redesign work remains intentionally unstaged).
- Production remains outside this phase and requires separate infrastructure, credentials, migration, and operational authorization.

## Architecture decisions

- TRACE is implemented as a TypeScript-centered monorepo with local-first, cloud, and hybrid execution modes.
- Durable project intelligence is stored in a versioned `.trace/` artifact contract.
- Deterministic repository evidence is collected before semantic model analysis.
- PostgreSQL remains the database architecture. Local Windows development uses native PostgreSQL; Docker is not a required prerequisite.
- The standard unprivileged local fallback uses a project-local PostgreSQL cluster on port `3002` under ignored `.trace-cache/postgres-data`.
- OpenAI is the first live model provider behind a provider-neutral adapter.
- GitHub OAuth authentication and GitHub App installation credentials remain separate concerns.
- TRACE does not implement individual developer productivity scoring.

## Phase history

### Phase 00 â€” Project Rules and Agent Workflow

- Status: Completed
- Date: 2026-08-08
- Scope completed: Repository instructions, contribution workflow, issue templates, decision records, security documentation shell, and housekeeping rules.
- Files changed: `AGENTS.md`, `IMPLEMENTATION-LOG.md`, `CONTRIBUTING.md`, `.github/`, `DOC/decisions/`, `SECURITY.md`, `.gitignore`
- Migrations: None
- Tests added: None; this phase contains no product runtime.
- Commands run: Repository inspection, Markdown link checks, YAML parsing, secret-pattern scan, runtime-file check.
- Results: Phase 00 validation completed successfully.
- Known limitations: Product code and dependency configuration did not exist at the end of this phase.
- Next prerequisites: Native PostgreSQL installation and Phase 01 monorepo initialization.

### Phase 01 â€” Foundation and Monorepo

- Status: Completed
- Date: 2026-08-08
- Scope completed: pnpm/Turborepo TypeScript monorepo, Next.js web shell, Node worker, shared package boundaries, strict tooling, environment validation, structured logging, Drizzle migrations, Better Auth server wiring, pg-boss health job, native PostgreSQL lifecycle scripts, and initial browser/unit test foundations.
- Files changed: `package.json`, `pnpm-workspace.yaml`, `turbo.json`, `tsconfig.base.json`, `eslint.config.mjs`, `prettier.config.mjs`, `vitest.workspace.ts`, `playwright.config.ts`, `.env.example`, `apps/`, `packages/`, `scripts/postgres/`, `DOC/decisions/0001-native-postgresql-local-runtime.md`, `Implementation-Prompts/01-foundation-and-monorepo.md`, `README.md`
- Migrations: `packages/db/drizzle/0000_foundation.sql`; applied to an empty local PostgreSQL database.
- Tests added: Environment validation, worker health-job registration, web home-page smoke test, and health-route response test.
- Commands run: `pnpm install --offline --no-frozen-lockfile --ignore-scripts`, `scripts/postgres/bootstrap-local.ps1`, `scripts/postgres/health.ps1`, `pnpm db:migrate`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test:unit`, `pnpm build`, `pnpm test:e2e`, and a worker healthcheck execution.
- Results: Typecheck, lint, format check, unit tests, production build, browser smoke tests, database migration, Better Auth handler initialization, and worker healthcheck completed successfully.
- Known limitations: GitHub OAuth values are local placeholders; no live GitHub OAuth/App integration exists yet. The Windows PostgreSQL service is installed but could not be started without administrator rights, so the project-local cluster is the supported local fallback. The web surface is explicitly a Phase 01 foundation and does not claim product functionality.
- Next prerequisites: Phase 02 design tokens and shared components.

### Phase 02 â€” TRACE Design System

- Status: Completed
- Date: 2026-08-08
- Scope completed: Dark-first TRACE token contract, shared React primitives, layered surface variables, restrained tactile controls, semantic evidence/status badges, accessible form field states, responsive foundation styles, and reduced-motion handling.
- Files changed: `packages/ui/src/tokens.ts`, `packages/ui/src/components.tsx`, `packages/ui/src/tokens.test.ts`, `packages/ui/src/index.ts`, `packages/ui/package.json`, `packages/ui/tsconfig.json`, `apps/web/app/globals.css`, `package.json`
- Design constraints enforced: System-font fallback only; existing font binaries remain reference material and are not loaded. Primary blue is reserved for interaction and information emphasis. No generic SaaS gradients, glassmorphism, ambient glow, or decorative product data were added.
- Tests added: Design-token contract test.
- Commands run: `pnpm install --offline --no-frozen-lockfile --ignore-scripts`, `pnpm format`, `pnpm check`, `pnpm test:e2e`, and a live `system.healthcheck` job against local PostgreSQL.
- Results: Shared UI typecheck/build and token test passed. Full format, lint, typecheck, unit test, production build, and browser smoke gate passed. Web E2E: 2 passed. Worker healthcheck completed successfully.
- Known limitations: The primitives are foundational and not yet the complete product shell. Marketing, authentication, GitHub, analysis, and dashboard behavior remain intentionally unimplemented.
- Next prerequisites: Phase 03 public marketing and application shell.

### Phase 03 â€” Marketing Website and Authentication Shell

- Status: Completed
- Date: 2026-08-08
- Scope completed: Public route map, TRACE wordmark and navigation, responsive marketing pages, original change-flow visualization, security/specification/pricing/docs content, metadata, Open Graph image, sitemap, robots rules, Better Auth route wiring, GitHub sign-in UI, safe unauthenticated states, auth error surface, protected route boundary, and PostgreSQL-backed onboarding persistence.
- Files changed: `apps/web/app/`, `apps/web/package.json`, `packages/auth/src/index.ts`, `packages/db/src/schema.ts`, `packages/db/drizzle/0001_onboarding.sql`, `playwright.config.ts`, `tests/e2e/home.spec.ts`
- Tests added: Public navigation, protected redirect, auth session null-state, onboarding unauthorized-state, and existing health/home smoke coverage.
- Results: Production build passed with public, auth, onboarding, metadata, and API routes. Browser suite: 5 passed. Unauthenticated `/app` redirects server-side; `/api/auth/get-session` returns `null`; `/api/onboarding` returns `401` without a session. Onboarding migration applied to local PostgreSQL.
- Known limitations: GitHub OAuth credentials are placeholders, so live provider sign-in has not been claimed or tested. Rate limiting, production callback configuration, and account recovery depend on later operational setup.
- Next prerequisites: Phase 04 authenticated dashboard shell.

### Phase 04 â€” Dashboard Application Shell

- Status: Completed
- Date: 2026-08-08
- Scope completed: Protected `/app` route group, persistent desktop sidebar, responsive mobile navigation, workspace context, command-search placeholder, application navigation, overview hierarchy, repository setup state, conflict/report/rules/activity/settings shells, repository route family, explicit fixture labels, empty states, source-data boundaries, and responsive layout adaptations.
- Files changed: `apps/web/app/(app)/app/`, `apps/web/app/globals.css`, `tests/e2e/home.spec.ts`
- Fixtures: No connected GitHub or analysis fixtures were added. All application shells identify themselves as `Demo data Â· not connected` or use explicit empty states.
- Results: Full typecheck, lint, production build, and browser suite passed. The authenticated route group is server-protected and ready for later typed data adapters.
- Known limitations: No GitHub payloads, analysis results, reports, findings, conflicts, or repository rows are represented as real data.
- Next prerequisites: Phase 05 signed GitHub App webhook and installation integration.

### Phase 05 - GitHub App Integration

- Status: Completed
- Date: 2026-08-08
- Scope completed: Tenant-scoped GitHub installation, repository, pull-request, issue, and webhook-delivery entities; signed webhook verification; delivery deduplication; normalized event contracts; queued processing boundary; installation setup state; and narrow Octokit adapters.
- GitHub permissions/events: Read-only metadata, contents, pull requests, and issues are the requested baseline. The implementation does not request content, review-comment, or issue-comment writes. Installation, repository, pull request, push, and issue events are normalized; Checks integration remains a later phase.
- Files changed: `packages/db/src/schema.ts`, `packages/db/drizzle/0002_github-integration.sql`, `packages/env/src/index.ts`, `packages/trace-github/`, `apps/web/app/api/github/`, `apps/worker/src/`, `.env.example`, `playwright.config.ts`
- Tests added: GitHub HMAC vector, pull-request normalization, signed webhook acceptance/deduplication, and invalid-signature rejection.
- Results: Migration applied to the empty local PostgreSQL database. Webhook verification uses HMAC-SHA256 with constant-time comparison, raw-body validation, a 1 MB limit, delivery-ID uniqueness, and asynchronous pg-boss acknowledgement. Browser suite: 7 passed.
- Known limitations: Live GitHub OAuth/App credentials, installation exchange, repository synchronization, and production callback configuration are not available in this workspace. No live GitHub integration is claimed.
- Next prerequisites: Phase 06 `.trace` artifact schema and safe writer.

### Phase 06 - `.trace` Artifact Contract

- Status: Completed
- Date: 2026-08-08
- Scope completed: Versioned schema 0.1 metadata, Markdown frontmatter parsing, stable IDs, checksums, provenance and evidence references, supersession and sensitivity fields, safe path handling, symlink rejection, atomic writes, no-overwrite defaults, validator CLI, schema JSON, RFC, examples, and versioning/security documentation.
- Files changed: `packages/trace-schema/`, `spec/`
- Tests added: Unsafe-path and unsafe-Markdown rejection plus atomic/no-overwrite writer behavior.
- Results: All example artifacts validate with `trace-schema validate spec/examples/v0.1`; inspection exposes structured metadata and Markdown size without executing content.
- Known limitations: Repository sync, indexes, projections, and artifact production from analysis are implemented in later phases. The schema is intentionally version 0.1 and subject to compatibility rules in `spec/VERSIONING.md`.
- Next prerequisites: Phase 07 local CLI and Agent Skill.

### Phase 07 - Local CLI and Agent Skill

- Status: Completed
- Date: 2026-08-08
- Scope completed: `trace` CLI contract for initialization, status, deterministic Git change collection, validation, inspection, report draft, PR draft, sync status, config inspection, and diagnostics; dry-run defaults; safe artifact writing boundary; and the initial Agent Skill orchestration workflows.
- Files changed: `packages/trace-cli/`, `packages/trace-core/src/index.ts`, `skills/trace/`
- Tests added: CLI contract test; package typecheck and build validation.
- Results: `trace --version`, `trace init --dry-run --json`, `trace status --json`, and `trace changes --json` execute locally. CLI unit test passed. The CLI does not make hidden model calls or present draft reports as completed analysis.
- Known limitations: The CLI currently provides the deterministic local foundation. Full repository analysis, reports, PR intelligence, rules, and synchronization behavior are intentionally delivered by later phases.
- Next prerequisites: Phase 08 staged deterministic and semantic analysis pipeline.

### Phase 08 - Change Analysis Engine

- Status: Completed
- Date: 2026-08-08
- Scope completed: Shared read-only repository workspace, containment and symlink checks, file-size and binary exclusions, secret-path exclusion, TypeScript/JavaScript AST parsing, exported symbol extraction, import graph construction, bounded context selection, content-addressed parser cache with tenant namespace, deterministic checks, structured semantic provider contract, evidence verification, cancellation, stage timing, CLI analysis integration, and fake-provider local execution.
- Pipeline: Normalize -> change set -> inspect -> parse -> graph -> enrich -> context -> checks -> semantic -> verify.
- Deterministic checks: Missing related tests, dependency change, schema/migration change, public export change, invalid `.trace` artifacts, and bounded-context warning.
- Model contract: Provider-neutral structured generation with Zod validation, timeout, bounded retries, explicit `--with-ai`, OpenAI-compatible HTTP adapter, fake provider for tests, and data-policy metadata. Source code is not sent by the fake provider and credentials are never logged or persisted.
- Tests added: TypeScript symbol/graph extraction, missing-test check, explicit semantic execution, fake-provider policy, cancellation/unsafe workspace paths through the shared boundaries.
- Results: Analysis package typecheck, build, and two tests passed. `trace analyze changes` executes locally and returns serializable coverage, graph, context, findings, timings, provenance, and warnings. Unsupported languages are reported as reduced/no analysis rather than symbol-level support.
- Known limitations: Full incremental relationship invalidation, CI evidence ingestion, active-PR overlap, and cloud persistence are completed in later phases. No analysis comments, commits, or repository writes are published.
- Next prerequisites: Phase 09 PR intelligence, GitHub Checks, and policy-controlled delivery.

### Phase 09 - Pull Request Intelligence

- Status: Completed
- Date: 2026-08-08
- Scope completed: Stable PR trigger/idempotency contract, evidence-backed brief model, review states, publication policy, managed Markdown section merge, local deterministic/optional-semantic `trace pr` dry-run, PR artifact metadata, and analysis-run/finding/disposition persistence schema.
- Results: Analysis and CLI tests pass. Uncertain/low-confidence findings are excluded from the default publication set. TRACE does not approve, merge, comment, or write GitHub content automatically.
- Known limitations: Live GitHub Checks/comments, dashboard PR data loaders, and installation credentials remain deployment/integration work.
- Next prerequisites: Phase 10 conflict lifecycle and detectors.

### Phase 10 - Concurrent-Change Conflict Detection

- Status: Completed
- Date: 2026-08-08
- Scope completed: Active-change candidate selection, file/symbol/API/schema/dependency overlap detectors, typed evidence, separate severity/classification/confidence, lifecycle transitions, stale-head detection, and conflict artifact rendering.
- Results: Compatible cross-repository pairs are excluded from candidate comparison; same-repository overlaps become confirmation-needed entities rather than automatic merge decisions. Two conflict tests pass.
- Known limitations: Semantic conflict calls and persistent conflict lifecycle tables are not yet connected to live GitHub reconciliation.
- Next prerequisites: Phase 11 daily and weekly reports.

### Phase 11 - Daily and Weekly Reports

- Status: Completed
- Date: 2026-08-08
- Scope completed: UTC report windows with display timezone, rolling and weekly windows, material item contract, evidence-linked report rendering, no-change-safe output, local daily/weekly CLI paths, and explicit no-productivity-scoring language.
- Results: Time-window and report-rendering tests pass. `trace report daily` and `trace report weekly` default to dry-run until `--yes`; `--with-ai` remains explicit.
- Known limitations: pg-boss scheduling, dashboard report projections, late-event revisions, and external delivery adapters remain later operational work.
- Next prerequisites: Phase 12 dashboard projections and hybrid synchronization.

### Phase 12 - Dashboard Data and Hybrid Synchronization

- Status: Completed
- Date: 2026-08-08
- Scope completed: Tenant-scoped analysis tables, selective sync manifest contract, sensitivity/path/type policy planning, deterministic redaction, divergence detection, authenticated dashboard summary route, authenticated manifest negotiation, and reconciliation queue boundaries.
- Results: Sync unit tests pass; manifests explicitly declare `sourceCodeIncluded: false`. No whole-repository upload, embeddings, cache, credential, or source persistence was added.
- Known limitations: Production artifact ingestion storage, CLI OS credential broker, full artifact projections/search, resumable upload, and live dashboard query coverage require operational integration.
- Next prerequisites: Phase 13 rules and governance.

### Phase 13 - Rules and Governance

- Status: Completed
- Date: 2026-08-08
- Scope completed: Typed rule definitions, deterministic/advisory distinction, explicit precedence, effective-rule merge, baseline evaluators, scoped expiring overrides, CLI rule inspection/test paths, and feature flags for mandatory/high-risk behavior.
- Results: Rule precedence, deterministic evaluation, and expiry tests pass. Semantic guidance is not treated as a hard failure without explicit deterministic policy.
- Known limitations: Organization-level rule editor, approval persistence, and role matrix UI are not connected to live tenant administration.
- Next prerequisites: Phase 14 security and privacy hardening.

### Phase 14 - Security and Privacy Hardening

- Status: Completed
- Date: 2026-08-08
- Scope completed: Threat model, data-flow, permission matrix, retention baseline, incident and key-rotation runbooks, CSP/security headers, server-side membership-scoped dashboard queries, prompt-injection boundary, artifact/path safety, and sync source-free contract.
- Results: Existing webhook, artifact, analysis, sync, and rule tests pass. Public claims remain limited; no certification, zero-retention, or compliance guarantee is made.
- Known limitations: Production isolation, rate limiting, OS credential storage, vulnerability scanning, and external secret-store controls remain deployment blockers.
- Next prerequisites: Phase 15 testing, evaluation, and release quality gates.

### Phase 15 - Testing, Evaluation, and Quality Gates

- Status: Completed
- Date: 2026-08-08
- Scope completed: CI workflow, quality thresholds, release checklist, cross-package unit coverage, schema/GitHub/CLI/analysis/conflict/report/rule/sync tests, production build, and browser smoke suite.
- Results: `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test:unit`, `pnpm build`, and `pnpm test:e2e` passed locally. Browser suite: 7 passed. No live provider or GitHub credentials were used.
- Quality gate: The threshold document is defined, but live-provider factuality/precision metrics are not claimed until curated evaluation fixtures and explicit credentials/budget are supplied. Semantic comments, semantic conflict publication, sync, and content writes default off.
- Next prerequisites: Phase 16 VPS staging/deployment only after owner supplies infrastructure and credentials.

### Phase 16 - VPS Deployment and Pilot Readiness

- Status: Blocked pending owner inputs
- Date: 2026-08-08
- Scope completed: Linux VPS deployment scaffold with Nginx, systemd web/worker units, staging/production environment inventories, PostgreSQL backup and isolated restore-check scripts, TLS/security configuration template, rollback runbook, production architecture, and pilot onboarding/exit procedures.
- Results: Deployment files are configuration-only and contain no secret values. Local quality gates and browser smoke tests pass.
- Blockers: No Linux VPS address/access, domain/DNS control, TLS issuance, production PostgreSQL credentials, GitHub App/OAuth credentials, model credentials/budget, secret-management decision, monitoring destination, or named operational owner were supplied. No staging or production deployment was attempted or claimed.
- Pilot restrictions: Local deterministic mode is the validated path. Semantic provider calls, GitHub comments/checks, cloud source analysis, repository writes, scheduled reports, and hybrid sync remain disabled by default until their quality, security, and operational gates pass.

### Cloudflare test deployment

- Status: Deployed to test Worker; runtime smoke test failing; follow-up deployment blocked by expired Wrangler authentication
- Date: 2026-08-08
- Scope completed: Cloudflare Workers/OpenNext configuration, staging Worker environment, safe feature flags, observability defaults, Windows-compatible build helper, and test deployment runbook.
- Results: Account `mathofdynamic2` was verified. Worker `trace-test-staging` deployed successfully at `https://trace-test-staging.mathofdynamic2.workers.dev` with version `e60b9106-935e-45d0-8fe1-c2bfee26316a`. `GET /` and `GET /api/health` both returned HTTP 500. Wrangler tail reported `Dynamic require of "/.next/server/middleware-manifest.json" is not supported`.
- Architecture decision: Use a Worker with a `workers.dev` test URL. Cloudflare Pages static export is not suitable for this full-stack Next.js app because it would omit server routes and authentication.
- Limitations: The current database package uses a Node PostgreSQL pool. Authenticated and database-backed Worker routes require a Cloudflare-compatible PostgreSQL boundary such as Hyperdrive or a separate API/database service. No custom domain, Pages project, GitHub callback, or production secret was configured.
- Follow-up prepared: Staging config now sets `NEXT_PRIVATE_MINIMAL_MODE=1` to avoid the failing runtime manifest require; this change has not been deployed or validated because the stored Wrangler OAuth token returned HTTP 401 and refresh/login requests could not complete.
- Blockers: Refresh Wrangler authentication, then redeploy and rerun the two smoke tests before treating the Cloudflare deployment as usable.

### Cloudflare Worker redeploy retry

- Status: Blocked by Windows OpenNext bundling
- Date: 2026-08-08
- Scope: Redeploy the prepared minimal-mode staging Worker through Wrangler using the working SOCKS proxy.
- Results: The Next.js production build completed. OpenNext failed before upload because esbuild could not read Windows pnpm symlinked `react`, `react-dom`, and `styled-jsx` directories under `.open-next/server-functions/default/node_modules`; no Cloudflare version changed.
- Current verification: `https://trace-test-staging.mathofdynamic2.workers.dev/` and `/api/health` still return HTTP 500. The Pages project remains un-deployed.

### Cloudflare Pages project setup via Wrangler

### Cloudflare Worker deployment recovery

- Status: Completed; staging Worker is usable for public-route testing
- Date: 2026-08-08
- Scope: Finish the Windows OpenNext build workaround, redeploy the prepared staging Worker, and run live smoke tests.
- Results: Wrangler deployed `trace-test-staging` version `a9b1f876-a8ef-4f93-8217-8ec6ec93ea34` at `https://trace-test-staging.mathofdynamic2.workers.dev`. The Windows build helper now materializes generated pnpm symlinks and normalizes generated asset imports before Wrangler bundling. The OpenNext-generated `@vercel/og` assets were repaired for the Windows bundle.
- Live verification: `/`, `/product`, `/sign-in`, `/opengraph-image`, and `/api/health` return HTTP 200. `/api/health` returns `{"service":"web","status":"ok"}`.
- Test limitations: The staging environment remains minimal and feature-gated. Semantic analysis, GitHub comments, and hybrid sync are disabled; database-backed authentication and GitHub integration still require their configured external services and secrets.

### Cloudflare font deployment update

- Status: Completed
- Date: 2026-08-08
- Scope: Deploy the selected Kunst Grotesk Regular and Medium fonts from the owner-provided `ufs.sh` URLs.
- Results: Direct Wrangler deployment bypassing the local SOCKS proxy succeeded. Worker version `be8be187-03e1-49ca-b999-02eb808ff05a` is live at `https://trace-test-staging.mathofdynamic2.workers.dev`. Live HTML and CSS reference the `famjljl5gg.ufs.sh` font URLs, and `/api/health` returns `{"service":"web","status":"ok"}`.

### Cloudflare button underline fix

- Status: Completed
- Date: 2026-08-08
- Scope: Remove browser-default anchor underlines from `.trace-button` links.
- Results: Added `text-decoration: none` to the shared button class. Worker version `72a07687-3bba-4fac-947c-f016ed429e94` is live. A cache-busted browser check reports `textDecorationLine: none` for the primary CTA and the live stylesheet contains the reset.

### Cloudflare button alignment fix

- Status: Completed
- Date: 2026-08-08
- Scope: Center button text vertically and horizontally across anchor and native button variants.
- Results: `.trace-button` now uses `inline-flex`, centered alignment, and a controlled line height. Worker version `d81679a5-8fe0-4f56-9253-1a360eb2a47b` is live. Live browser verification reports `display: flex`, `alignItems: center`, `justifyContent: center`, and `textDecorationLine: none`.

### Cloudflare Pages test proxy

- Status: Completed for public test delivery
- Date: 2026-08-08
- Scope: Publish the requested `trace-code.pages.dev` origin through a Pages Function proxy to the validated staging Worker.
- Results: Wrangler deployed Pages project `trace-code`, production deployment `2828841e-cf92-48b7-9474-edd2edfc11fa`, at `https://2828841e.trace-code.pages.dev`. The public hostname `https://trace-code.pages.dev` now forwards to `https://trace-test-staging.mathofdynamic2.workers.dev`.
- Live verification through the active SOCKS proxy: `/` returned HTTP 200 with the TRACE hero HTML; `/api/health` returned HTTP 200 and `{"service":"web","status":"ok"}`; the forwarded stylesheet contains the selected `ufs.sh` fonts, button underline reset, and centered flex alignment.
- Architecture limitation: This is intentionally a test bridge. The Pages project does not contain a standalone Pages-compatible full-stack build; the Worker remains the application runtime. Database-backed authentication and GitHub OAuth are still unavailable until Worker secrets and a Cloudflare-compatible PostgreSQL boundary are configured.
- Network note: Direct requests from this workstation timed out while the active SOCKS proxy path succeeded. This confirms a local network-path issue, not a failed Pages deployment.

- Status: Completed for project provisioning; application deployment not performed
- Date: 2026-08-08
- Scope: Retry Pages provisioning through Wrangler using the owner-selected Cloudflare account and local SOCKS proxy.
- Results: Direct and SOCKS-routed connectivity both reached Cloudflare, but Wrangler Pages API calls succeeded only when `HTTPS_PROXY`, `HTTP_PROXY`, and `ALL_PROXY` were set to `socks5://127.0.0.1:10808`. The requested `trace` name was unavailable as an exact Pages hostname; Cloudflare provisioned it as `trace-8rg.pages.dev`. That temporary project was deleted. The requested fallback project `trace-code` was created successfully at `https://trace-code.pages.dev`.
- Current state: `trace-code` exists with no deployment yet. The Pages deployment list is empty.
- Limitation: TRACE is a full-stack Next.js/OpenNext application. Uploading `.open-next/assets` alone would omit server routes, authentication, and database-backed behavior, so no misleading static deployment was published.

### Cloudflare Pages naming attempt (initial)

- Status: Blocked by account-level Pages API routing
- Date: 2026-08-08
- Scope: Check and create Pages project `trace`, with `trace-code` reserved as the fallback requested by the owner.
- Results: Wrangler authentication succeeded for `mathofdynamic2` (`c5d6cf110905c91fc3eed1abaf8236a`). Both `wrangler pages project list` and `wrangler pages project create trace --production-branch main` failed before project-name validation with Cloudflare API error `7003`: `Could not route to /client/v4/accounts/c5d6cf110905c91fc3eed1abaf8236a/pages/projects`.
- Decision: Do not create `trace-code` based on this response. The API did not report that `trace` was unavailable, and TRACEâ€™s full-stack Next.js app should not be represented as a static Pages deployment without a verified Pages-compatible build.

### Direct GitHub OAuth test boundary

- Status: Completed for the Cloudflare test deployment; not production authentication.
- Date: 2026-08-09
- Scope completed: Removed Better Auth from the web runtime and package dependencies. Added direct GitHub OAuth authorization-code exchange, signed state verification, a signed seven-day test session cookie, safe same-origin redirects, sign-out, and the `TRACE_AUTH_SECRET` Worker secret. GitHub OAuth credentials remain separate from GitHub App installation credentials.
- Security boundary: The GitHub provider access token is exchanged server-side and is not persisted in the cookie, `.trace`, browser storage, or logs. The test cookie is signed but not encrypted and is not durable tenant/session storage.
- Local results: `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test:unit`, `pnpm build`, `pnpm test:e2e` (7 passed), and the Windows-compatible `pnpm cf:build` passed. The generated Cloudflare bundle includes the OpenNext runtime modules and the Open Graph asset package.
- Cloudflare results: Wrangler uploaded version `367e110f-d8cf-4c2f-9885-2df41b269523` and promoted it to 100% of staging traffic. `https://trace-test-staging.mathofdynamic2.workers.dev/api/health` and `https://trace-code.pages.dev/api/health` return `{"service":"web","status":"ok"}`. The Pages home route returns HTTP 200. The GitHub start route returns HTTP 302 with the Pages callback URL and a state cookie.
- Known limitations: The callback must still be completed manually through GitHub. Database-backed onboarding, tenant persistence, and authenticated repository features remain unavailable until a Worker-compatible PostgreSQL boundary and user row persistence are configured. This test mode must not be described as durable production authentication.

### GitHub OAuth redirect-header fix

- Status: Completed and deployed to the Cloudflare test environment
- Date: 2026-08-10
- Root cause: `Response.redirect()` returns a response with immutable headers in the Worker runtime. The callback and sign-out routes attempted to append `Set-Cookie` headers directly to that response, producing `TypeError: immutable` after GitHub authorization.
- Fix: Construct mutable `new Response(null, { status: 302, headers: { location, "cache-control": "no-store" } })` responses before adding session and cleanup cookies in `apps/web/app/api/auth/github/callback/route.ts` and `apps/web/app/api/auth/sign-out/route.ts`.
- Verification: The callback regression test, formatting, lint, type-check, unit tests, standard build, and Cloudflare build passed. Wrangler version `9fc11b1d-bbb5-4258-8817-271e282c59d4` is serving 100% of staging traffic. `https://trace-code.pages.dev/api/health` returns HTTP 200, and the OAuth start route returns HTTP 302 with the Pages callback URL.
- Manual acceptance: Complete the GitHub sign-in flow at `https://trace-code.pages.dev/sign-in`. The browser must be redirected to `/app` or `/onboarding`, not `/auth/error`.

### Vercel Neon database through Cloudflare Hyperdrive

- Status: Completed for the Cloudflare staging test environment
- Date: 2026-08-10
- Scope: Provision a separate PostgreSQL database through Vercelâ€™s Neon integration, connect the Cloudflare staging Worker through Hyperdrive, and make authenticated onboarding persistence use the database.
- Results: Created the Vercel database resource `trace-staging-postgres`, created Hyperdrive config `2d1e4821c1484d6299d88e29f2884310`, and applied all repository migrations successfully. The Worker now resolves the request database URL from `env.HYPERDRIVE.connectionString`; no database credential is stored in `wrangler.jsonc`, the repository, or the browser bundle.
- Code changes: Onboarding, dashboard summary, and webhook database access use the request-scoped Hyperdrive connection. The GitHub OAuth callback upserts the authenticated user before issuing the signed test session, preventing onboarding foreign-key failures. The PostgreSQL pool limit is five for the Worker runtime.
- Verification: `pnpm check`, `pnpm cf:build`, and the web callback unit test passed. Wrangler uploaded and promoted version `1c69b70e-0f48-4874-85c0-70ec3f43273c` to 100% of `trace-test-staging`. The Worker `/api/health` and home route return HTTP 200. Wrangler confirms the deployed `HYPERDRIVE` binding.
- Manual acceptance: Open `https://trace-code.pages.dev`, complete GitHub sign-in, select onboarding options, and click `Save and continue`. A successful save should show the green saved state and no `api/onboarding` 500. The current workstation could not re-check the Pages hostname after deployment because its direct network path timed out; the Worker origin is verified.

### Cloudflare PostgreSQL workerd bundle fix

- Status: Completed, deployed, and browser-verified in the Cloudflare staging test environment
- Date: 2026-08-10
- Root cause: The Cloudflare callback completed GitHub authorization but failed while persisting the user through PostgreSQL. OpenNext bundled `pg-cloudflare` with its default empty export instead of the `workerd` conditional export, producing `TypeError: t is not a constructor` when `pg` constructed the Cloudflare socket.
- Fix: Added the direct `pg-cloudflare` dependency, selected the `workerd` server bundle condition, kept `cloudflare:sockets` runtime-native, and added a narrow package patch so OpenNext's final bundle step does not resolve that Worker-only module at build time.
- Verification: Frozen offline install, formatting, lint, type-check, unit tests, standard build, Cloudflare build, and the final Wrangler upload passed. Version `b94bb6b1-58f2-4000-8a77-4b32ad7f00bc` was promoted to 100% of `trace-test-staging`. Both the Worker origin and `https://trace-code.pages.dev/api/health` return HTTP 200 with `{"service":"web","status":"ok"}`.
- Manual acceptance: A real GitHub sign-in through `https://trace-code.pages.dev/sign-in` redirected to `/onboarding` and rendered the authenticated workspace setup screen. No callback error was emitted by the filtered Worker tail.

### Phase 05 GitHub App connection slice

- Status: Code complete and deployed to the Cloudflare staging test environment; live GitHub App installation is owner-gated.
- Date: 2026-08-10
- Scope: Added the Step 2 repository connection screen, signed GitHub App installation state, server-side App OAuth code exchange, installation ownership verification, App JWT and installation-token repository metadata retrieval, workspace/install/repository persistence, repository selection, and the unauthenticated API boundary.
- Configuration correction: When GitHub App user authorization during installation is enabled, the callback URL is the return path and the setup URL is left empty. `GITHUB_APP_CALLBACK_URL` is optional because the application derives the canonical callback from `TRACE_PUBLIC_URL` when it is not set.
- Database boundary: The slice uses the existing Phase 05 GitHub tables and repository-level permissions column. No new remote migration is required.
- Verification: `pnpm check`, `pnpm cf:build`, and the GitHub integration tests passed. Wrangler promoted version `f286775c-7eb5-4c8a-8670-5e12f386647e` to 100% of `trace-test-staging`. `https://trace-code.pages.dev/api/health` and the Worker origin both return HTTP 200 with `{"service":"web","status":"ok"}`.
- Browser verification: The signed-in Chrome session opened `https://trace-code.pages.dev/app/repositories`; the page rendered â€œStep 2 of 2 Â· GitHub connection,â€ â€œNot connected,â€ and the real **Install GitHub App** action.
- Known limitations: The GitHub App has not yet been registered/configured for this staging deployment, its private key and secrets are not present in the Worker, and no live installation or repository sync has been claimed.

### Dashboard route-state and interaction refinement

- Status: Completed and deployed to the Cloudflare staging test environment
- Date: 2026-08-11
- Root cause: The application shell hardcoded the Overview breadcrumb and selected Overview through the CSS selector `a[href='/app']`. It never derived navigation state from the current pathname. Dynamic server routes also had no route-level loading boundary, so successful navigation could appear frozen while data loaded.
- Scope: Added one typed navigation map, pathname-derived desktop/mobile active states, dynamic breadcrumbs, pending-link feedback, a route progress indicator, a route-level skeleton, restrained route entrances, a keyboard-accessible mobile drawer, route-aware repository tabs, compact dashboard hierarchy, actionable empty and error states, and accurate connected-data labels. The fake search control is now explicitly disabled and labeled `Soon`.
- Onboarding continuity: Completed users now skip Step 1 on future sign-ins. `Save and continue` persists the profile and automatically routes to GitHub repository connection instead of revealing a second continuation button.
- Tests: Added unit coverage for exact Overview matching, nested repository matching, and route-label derivation. Corrected the repository selection browser contract to exercise its POST interface. The documented isolated PostgreSQL runtime on port `3002` was started and migrated for integration tests.
- Verification: `pnpm check` passed, including formatting, lint, monorepo type checking, unit tests, and the production Next.js build. The Cloudflare OpenNext bundle passed. Playwright passed 8/8 browser contracts after the isolated PostgreSQL test database was restored.
- Deployment: Wrangler uploaded version `27524bec-7866-4c99-ac76-b05c98fe51e4` and promoted it to 100% of `trace-test-staging`. The first deploy request lost connectivity after version upload, so the exact uploaded version was promoted without re-uploading assets. Both `https://trace-test-staging.mathofdynamic2.workers.dev/api/health` and `https://trace-code.pages.dev/api/health` return HTTP 200 with `{"service":"web","status":"ok"}`.
- Manual acceptance: The in-app browser had no TRACE session and the Chrome browser connection was unavailable, so signed-in visual acceptance remains owner-tested. Verify desktop and mobile navigation at `https://trace-code.pages.dev/app`; each selected menu item and breadcrumb must follow the current route and no route should leave Overview selected.

### Product-led first-run and data-backed dashboard refinement

- Status: Code complete and locally verified; live staging acceptance is pending deployment and owner GitHub authorization.
- Date: 2026-08-11
- Problems addressed: GitHub-only authentication was split into Sign In and Sign Up concepts; onboarding required a redundant save-then-continue interaction; GitHub repository access exposed implementation details; repository selection ended without a success moment; the dashboard summary returned hardcoded empty analysis, conflict, report, and artifact arrays; repository routes did not load repository-specific state; and the navigation exposed empty product areas as if they were operational.
- Auth and setup: `/sign-in` is the canonical GitHub entry, `/sign-up` redirects while preserving only safe relative `next` paths, onboarding asks only for the workspace usage profile and advances automatically, and the setup surface shows the four-step progression `Your workspace`, `Connect GitHub`, `Choose repository`, and `Ready`. OAuth and GitHub App state validation, secure cookies, installation ownership checks, and repository authorization were not weakened.
- Repository connection: The UI now distinguishes disconnected, GitHub-connected-with-no-grants, repositories available, selected, and ready states. Successful selection acknowledges the selected repository and directs the user to the actual next capability. Because cloud analysis execution is not implemented in the staging Worker, the interface presents the validated local CLI path instead of a fake cloud analysis action.
- Real dashboard projection: Added a typed, membership-scoped dashboard projection over persisted onboarding profiles, organizations, installations, repositories, analysis runs, findings, pull request snapshots, and audit events. The overview derives its next action, repository state, analysis state, unresolved attention, recent meaningful change, and project record from persisted data. Setup, GitHub connection, and repository selection now emit meaningful audit events for the Activity view.
- Accurate capability boundaries: Reports, persisted conflict projections, and dashboard rule management remain unavailable because no executable cloud ingestion/persistence path currently connects those package-level capabilities to the dashboard. Their pages explain the dependency and local commands. Progressive navigation keeps these direct routes accessible while marking them `Later` until a real capability exists.
- Authenticated product surfaces: Reworked Overview, Repositories, repository detail, pull request snapshots, findings, Active changes, Reports, Conflicts, Rules, Activity, Settings, Documentation, auth error recovery, route loading, mobile navigation, empty states, and contextual terminology. Repository detail now authorizes and loads the requested repository instead of rendering a generic shell.
- Tests: Added unit coverage for dashboard setup/analysis derivation and safe authentication redirects. Expanded Playwright coverage for canonical sign-up behavior, unsafe `next` rejection, unauthenticated application redirects, completed-onboarding bypass, automatic onboarding advancement, GitHub disconnected/connected/no-grants/available states, persisted dashboard/repository data, progressive mobile navigation, valid empty-state actions, and responsive layouts.
- Verification: Final `pnpm check` passed, including formatting, lint, 26/26 monorepo type-check tasks, all unit suites, 15/15 package builds, and the optimized production Next.js build. `pnpm test:e2e` passed 15/15 browser contracts. `pnpm cf:build` produced the complete OpenNext Worker bundle. The authenticated overview was rendered without horizontal overflow and visually reviewed at 1440, 1024, 768, and 390 pixels.
- Manual acceptance remaining: A fresh live GitHub authorization and GitHub App installation journey must be exercised against the next staging deployment. Real report/conflict/rule dashboard states cannot be visually accepted until a supported ingestion/persistence path exists.

### Local-to-dashboard intelligence bridge

- Status: Code complete and locally verified at this implementation checkpoint; the subsequent staging acceptance is recorded below.
- Date: 2026-08-13
- Scope: Added device-style CLI authorization, separate revocable scoped credentials, exact GitHub remote-to-dashboard repository binding, local analysis artifacts, dry-run policy inspection, manifest negotiation, selective checksum-verified uploads, idempotent incremental sync, divergence rejection, staged transactional promotion, completed-snapshot dashboard projection, provenance/freshness UI, report/conflict rendering, device management, privacy copy, security documentation, and integration-focused tests.
- Security boundary: Repository source, code snippets, browser sessions, prompts, credentials, `local_only`, confidential, and restricted artifacts are rejected from sync. CLI tokens are returned once, stored outside `.trace`, encrypted with Windows DPAPI on this pilot platform, stored server-side only as SHA-256 hashes, expire after 30 days, and can be revoked independently. Uploads are bounded and invisible until the complete manifest is validated and promoted.
- Data boundary: Synced analysis projections create local-origin analysis runs and findings. Reports, conflicts, decisions, and risks remain immutable artifact projections from the latest completed repository snapshot. The repository artifact is durable; dashboard surfaces are read projections and do not silently edit `.trace`.
- Failure behavior: Rejected artifacts and stale-device divergence never replace the last verified snapshot. Failed sync is visible as deterministic dashboard attention and activity with a recovery path.
- Pilot evidence: The CLI analyzed this repository locally: 223 supported files, 721 file-level-only files, 7,974 symbols, four deterministic findings, and zero source sent to a model. The generated analysis artifact validated successfully. The dry run selected one 4,786-byte source-free artifact and excluded no eligible artifact.
- Workflow: `trace login` â†’ `trace connect` â†’ `trace analyze` â†’ `trace sync --dry-run` â†’ `trace sync` â†’ `trace sync status`. See `DOC/local-dashboard-workflow.md`.
- Verification: Fresh and existing PostgreSQL migrations passed. `pnpm check` passed all formatting, lint, type-check, unit, package-build, and optimized Next.js build gates. Web tests passed 17/17, including six PostgreSQL bridge integration tests. CLI tests passed 8/8, including Windows DPAPI storage and staging-target safety. Playwright passed 17/17 browser contracts. `pnpm cf:build` produced the complete OpenNext Worker bundle. `git diff --check` passed.
- Deployment at this implementation checkpoint: not authorized and not attempted; see the subsequent `Staging acceptance and deployment` entry.

### Staging acceptance and deployment

- Status: Staging Worker deployed and smoke-tested; real CLI-to-dashboard acceptance blocked by staging database migration access.
- Date: 2026-08-13
- Migration review: `0004`â€“`0006` were inspected. `0006` previously added `cli_device_authorizations.request_key_hash` as `NOT NULL` without a backfill, which was unsafe for an existing database. It now adds the column nullable, backfills existing rows from the already-hashed `device_code_hash`, then enforces `NOT NULL` before creating the index.
- Migration verification: Fresh and populated upgrade tests passed on temporary local PostgreSQL databases. The populated upgrade preserved one legacy authorization row, backfilled `request_key_hash`, and reported `is_nullable = NO`; both temporary databases were removed. Local `trace_dev` migrations are current.
- Local gates: `pnpm check` passed (format, lint, 26/26 typechecks, unit tests, 15/15 package builds); `pnpm test:e2e` passed 17/17; explicit bridge integration tests passed 6/6; `pnpm --filter @trace/web test:unit` passed 17/17 with the bridge database configured; `pnpm --filter @trace/cli test:unit` passed 8/8; `pnpm cf:build` passed; `git diff --check` passed.
- Post-fix rerun: the first E2E attempt found local PostgreSQL stopped (`ECONNREFUSED 127.0.0.1:3002`); `scripts/postgres/bootstrap-local.ps1` and `scripts/postgres/health.ps1` restored the documented native service, and the subsequent full run passed 17/17.
- Deployment: `pnpm cf:deploy:test` uploaded version `2a87b573-fb0b-4938-9419-de74dc273a7e`; the initial deploy request did not return after asset upload, so `wrangler versions list` and `wrangler deployments list` were used to verify the immutable version before promotion. The documented `wrangler versions deploy 2a87b573-fb0b-4938-9419-de74dc273a7e@100% --env staging --config apps/web/wrangler.jsonc --message "TRACE staging acceptance bridge" --yes` then promoted it to 100% of `trace-test-staging`.
- Staging smoke: `GET /api/health` returned `200 {"service":"web","status":"ok"}`; `/sign-in` returned `200`; unauthenticated `/app` returned `307` to `/sign-in?next=/app`.
- CLI targeting: added explicit `TRACE_ENVIRONMENT` labeling and fail-closed staging resolution. With `TRACE_CLOUD_URL` set to the staging Worker and `TRACE_ENVIRONMENT=staging`, `trace status --json` returned `environment: Staging` and the staging server URL; staging mode without a URL refused the production default. CLI tests passed 8/8.
- Live bridge result: `POST /api/cli/device/start` returned `500 {"error":"The request could not be completed."}`. No credential was issued. The repository has no staging PostgreSQL connection credential, and no safe migration endpoint exists, so `0004`â€“`0006` could not be applied or inspected remotely. The live `login â†’ connect â†’ sync` path, dashboard projection, revocation, idempotency, freshness, divergence, checksum, and recovery tests remain pending.
- Provider handoff: Vercel CLI identifies team `nebulas-projects-74786240` Neon resource `trace-staging-postgres` (`store_Gu6KtHgqull4KOWU`), surfaced through Hyperdrive `2d1e4821c1484d6299d88e29f2884310`; the resource has no connected Vercel project. The provider guide directs operators from Vercel Storage to **Open in Neon Console** and the SQL Editor. The repository-supported operator path is `scripts/postgres/migrate.ps1` with a temporary `DATABASE_URL`, which lets Drizzle inspect `drizzle.__drizzle_migrations` and apply only pending migrations. No credential was available here. Wrangler tail created a staging tail but returned no exception before the stream disconnected, so the exact 500 cause remains unverified.
- Local pilot evidence: `trace analyze` on `mathofdynamic/TRACE` at the current `main` HEAD produced a valid local artifact with 233 supported files, 742 unsupported/file-level files, 7,986 symbols, four deterministic findings, and `sourceCodeSentToProvider: false`. `trace validate` passed. `trace sync --dry-run --json` selected one 4,786-byte artifact, excluded none, and reported `sourceCodeIncluded: false` and `codeSnippetsIncluded: false`.
- Security scan: no tracked private-key or real token pattern was found. The only `trc_` match is the intentional credential-storage test fixture; the only PEM marker is parser code. `.trace` runtime output and the local private-key file remain ignored/untracked.
- Remaining owner action: Apply and verify migrations `0004`â€“`0006` on the designated staging PostgreSQL database, then rerun the real CLI authorization and sync acceptance. Production was not touched.

### Final redesign integration (local review)

- Source baseline: `mathofdynamic/trace-redesign` at `845fd9bb85909e47711a7c12d564d03ee3d34243`.
- Target baseline: `mathofdynamic/TRACE` at `5e41d8e99e74f2c19631b654de174d1b56e6cb57`.
- Scope: Ported the finalized presentation system, authenticated shell, real-data view models, public visual surfaces, entrance motion, overlays, responsive behavior, and redesign documentation into the real product.
- Boundary: Preserved real authentication, database access, GitHub integration, Local TRACE bridge, sync APIs, privacy rules, Cloudflare/OpenNext configuration, and production data semantics. Redesign mock providers, mock sessions, fixture universes, and runtime mock mode were not migrated. No migrations, deployment, or production changes were performed.
- Verification: Web typecheck, monorepo typecheck, lint, unit tests, production build, Cloudflare build, and Playwright passed; the final E2E suite passed 17/17. Repository-wide format checking retains pre-existing baseline failures; zero redesign-changed files intersect those failures.

### Phase CF1 Cloudflare-native runtime foundation

- Status: Additive foundation complete; no runtime cutover or deployment.
- Date: 2026-09-16
- Audit: Documented all 22 PostgreSQL tables, 16 raw PostgreSQL-shaped E2E statements, 10 `returning` sites, three transaction boundaries, 16 conflict/upsert references, and all 12 pg-boss queue names in `DOC/cloudflare-native-migration.md`. No current pg-boss consumer performs business work; seven registered handlers are log-only placeholders and five queues are unused scaffolding.
- D1 foundation: Added a complete transitional Drizzle SQLite schema, generated a zero-to-D1 migration, application-generated TEXT UUIDs, millisecond INTEGER timestamps, JSON text mapping, boolean INTEGER mapping, and precision-safe TEXT provider identifiers. The local Wrangler integration applied 66 migration commands, created all 22 tables, and verified JSON and timestamp round trips in an isolated temporary D1 store.
- Database boundary: Added a D1 Drizzle factory and a driver-neutral user-upsert store. The authenticated web runtime deliberately remains on Hyperdrive/PostgreSQL until auth, GitHub, dashboard, CLI authorization, tenant isolation, and Local TRACE sync transaction parity are proven.
- Queue foundation: Added a strict versioned reference-only message union for all 12 known job types, a validated producer boundary, and an isolated Cloudflare Queue consumer. Only the D1 healthcheck is implemented. Invalid, failed, and placeholder work is retried for DLQ handling rather than acknowledged as completed. The live GitHub webhook route remains on pg-boss to avoid a split persistence boundary.
- Local Cloudflare verification: The isolated background Worker started under Wrangler 4.120.1 with local D1 and Queue bindings. `/api/health` returned HTTP 200 and an unknown route returned 404. The CF1 configs use distinct local/staging names and placeholder resource IDs; no Cloudflare resource was created or changed.
- Quality gates: Frozen install, changed-file Prettier, lint, 26/26 monorepo typecheck tasks, 26/26 unit-test tasks, 15/15 package builds, the optimized Next.js build, and the OpenNext Cloudflare build passed. The web unit suite reported 32 passed and six PostgreSQL bridge tests skipped without the optional integration database. The D1, Queue contract, and Queue consumer tests passed. `git diff --check` passed during the implementation pass.
- Boundaries: PostgreSQL, Hyperdrive, pg-boss, the external Node worker, the existing GitHub App, current staging, and `trace-code.pages.dev` are unchanged. No remote D1 migration, staging cutover, production deployment, secret rotation, or resource deletion occurred.
- Next: Port auth, workspace, GitHub installation/repository, dashboard, CLI authorization, and sync persistence behind driver-neutral contracts; replace PostgreSQL E2E fixtures with D1-local factories; then prove tenant isolation, deduplication, and sync promotion semantics before isolated D1/Queue staging.

### Phase CF2 Cloudflare-native application parity

- Status: Local D1 parity foundation implemented; PostgreSQL remains the fallback/reference runtime. No remote resources, migrations, deployment, or production changes were performed.
- Date: 2026-09-16
- Runtime boundary: `createRequestDatabase()` now selects D1 from the Cloudflare `DB` binding or an explicit local `TRACE_DATABASE_DRIVER=d1` selector, fails closed when that binding is absent, and retains the existing Hyperdrive/PostgreSQL path for legacy mode.
- D1 application paths: Auth callback user/account/session persistence and expiry checks, sign-out invalidation, onboarding, workspace membership, GitHub installation/repository catalog and selection, dashboard projection, CLI device authorization/consume-once/scoped credential checks, and Local TRACE sync negotiation/staging/completion now have explicit D1 implementations. Provider identifiers remain precision-safe TEXT values and all reads retain organization/repository scope.
- Sync correctness: D1 sync avoids unsupported SQL `BEGIN`/`COMMIT` calls. Conditional operation claims, unique natural keys, and bounded `D1Database.batch()` writes preserve source-free manifest validation, checksum checks, divergence rejection, idempotent retries, and previous-snapshot safety.
- Webhooks and queues: The D1 webhook branch records delivery identity, updates known default-branch heads, and enqueues a bounded reference-only Queue message when a D1/Queue binding is explicitly active. The existing PostgreSQL/pg-boss producer and Node worker remain unchanged outside D1 mode; Queue business handlers remain placeholders.
- Verification: `scripts/test-d1-local.ts` applied the zero-to-D1 migration and verified all 22 tables plus JSON/timestamp round trips. `scripts/test-d1-parity.ts` passed auth/session expiry, CLI consume-once including concurrent attempts, tenant isolation, webhook deduplication, sync idempotency, freshness, and required-index assertions. Web, DB, and worker typechecks passed; the web unit suite passed 32 tests with six optional PostgreSQL bridge tests skipped.
- D1 browser status: `scripts/test-d1-e2e.ts` now creates an isolated local D1 store, applies the zero-to-D1 migration, seeds a signed persisted session, starts the OpenNext Worker through Wrangler's `local-d1` environment, and verifies `/api/health`, `/app`, and `/app/repositories` at a mobile viewport. The broad Playwright suite still uses its PostgreSQL fixture; full domain browser parity is not claimed.
- Verification rerun: D1 local schema, D1 parity, and D1 browser E2E passed. The root lint, monorepo typecheck (26/26 tasks), unit suite (26 tasks; web 32 passed and six optional PostgreSQL tests skipped), optimized build, and Cloudflare/OpenNext build passed. Targeted Prettier validation covered 54 changed files with zero failures. The repository-wide format check retains unrelated baseline failures and was not mass-formatted.
- Provider safety: GitHub normalization now rejects unsafe numeric provider identifiers instead of allowing precision-loss values to cross the application boundary; string identifiers remain the D1 representation.
- Next: Expand the isolated D1 browser seed/server lifecycle across reports, findings, conflicts, decisions, rules, activity, settings, and CLI flows; port any unexercised GitHub PR/issue persistence; then validate an isolated remote D1/Queue staging cutover in CF3 while retaining PostgreSQL rollback infrastructure.

### Phase CF2.5 D1 GitHub ingestion and Queue business parity

- Status: Partial parity implementation complete locally; no remote Cloudflare
  resources, migrations, deployment, push, or merge performed.
- Date: 2026-09-17
- GitHub ingestion: Added a bounded normalized event contract and shared
  transport-neutral dispatcher for pull-request, issue, branch, repository,
  and installation-repository webhook events. D1 handlers now create/update/
  close PR and issue projections, enforce installation/repository ownership,
  preserve provider IDs as text, update default-branch heads, and retain
  idempotent natural-key behavior. The legacy PostgreSQL adapter calls the same
  dispatcher for webhook jobs.
- Queue: The D1 webhook route now sends the validated normalized event in the
  reference-only `github.webhook.process` message. The Cloudflare consumer
  handles D1 healthchecks and real GitHub webhook ingestion; malformed,
  failed, and not-yet-implemented message types are retried. pg-boss,
  PostgreSQL, Hyperdrive, and the Node worker remain the fallback/reference
  path, and the seven existing log-only worker handlers were not presented as
  migrated business behavior.
- Verification: `pnpm test:d1:github` passed against an isolated local D1
  database, covering realistic PR and issue create/update/close flows,
  duplicate idempotency, installation mismatch, unknown repository rejection,
  repository removal selection state, Queue schema validation, and successful
  Queue consumer acknowledgement. Focused `@trace/core`, `@trace/github`,
  `@trace/db`, and worker tests passed during implementation.
- Limits: Full D1 application/browser parity is not claimed. Remaining queue
  jobs are placeholders or unused scaffolding, the broad Playwright suite still
  uses its PostgreSQL fixture, and remote D1/Queue provisioning is deferred to
  CF3. PostgreSQL, Hyperdrive, pg-boss, and the external Node worker remain
  intentionally intact.

### Phase CF2.6 production-reachable Queue closure and full D1 browser parity

- Status: Local parity proof complete for the production-reachable queue
  denominator; no remote Cloudflare resources, migrations, deployment, push,
  or merge performed.
- Date: 2026-09-17
- Queue reachability: the current source graph reaches two Cloudflare job types:
  `system.healthcheck` and `github.webhook.process`. The latter is the only
  product business job. The remaining historical pg-boss names are explicitly
  classified as unused, legacy-only, or log-only placeholders in
  `DOC/cloudflare-queue-parity.md`; `traceQueueJobRegistry` prevents dormant
  names from being emitted through the D1 producer.
- Queue safety: Cloudflare messages use the existing strict versioned schema.
  The consumer retries malformed, unsupported, and failed messages and only
  acknowledges completed handlers. A signed pull-request webhook was proven
  locally through D1 delivery dedupe, Queue publication, the shared GitHub
  ingestion handler, duplicate delivery/replay, tenant rejection, and a
  simulated D1 retry.
- Browser parity: `scripts/test-d1-e2e.ts` now provisions fresh local D1,
  seeds a persisted signed session and real projection records, then exercises
  authenticated navigation and interactions across repository access,
  Needs-refresh Local TRACE commands, repository/finding detail, Changes,
  Conflicts, Reports/Quick Inspect/daily/weekly detail, Decisions and Rules
  prompt builders, Activity, Settings, Documentation, overlays, focus/body
  scroll lifecycle, and responsive overflow at 390/768/1024/1440px. It runs
  with an explicit D1 driver and no usable legacy database URL, so the browser
  suite does not depend on PostgreSQL, Hyperdrive, or pg-boss.
- Query review: representative repository, pull-request, webhook-delivery,
  activity, and artifact lookups use the expected D1 indexes with no observed
  unbounded scan.
- Limits: the legacy PostgreSQL Playwright suite and reference Node/pg-boss
  worker remain intentionally separate. The current D1 sync path does not emit
  Queue work, so sync â†’ Queue is not applicable. Remote D1/Queue provisioning
  and cutover remain deferred to CF3.

### Phase CF3 remote D1 and Queue staging

- Status: Staging resources provisioned and accepted through the Cloudflare
  native D1/Queue path. Production cutover remains deferred.
- Date: 2026-09-18
- Resources: Created the isolated `trace-test-staging-db` D1 database and
  `trace-staging-jobs` Queue in the existing `mathofdynamic2` account. The
  existing `trace-test-staging` Worker, Pages proxy, Hyperdrive, GitHub App,
  and secrets were not deleted, changed, or rotated.
- Runtime wiring: `apps/web/wrangler.jsonc` now binds staging `DB` to the
  dedicated D1 database, binds `TRACE_QUEUE` to the dedicated Queue, selects
  `TRACE_DATABASE_DRIVER=d1`, and attaches a same-Worker Queue consumer with
  bounded batch/retry settings. `apps/web/custom-worker.ts` wraps the
  generated OpenNext fetch handler and exposes `queue()`; no second Worker was
  created.
- Local verification: Wrangler 4.120.1 dry-run resolved the intended staging
  D1, Queue, and preserved Hyperdrive bindings. The OpenNext Cloudflare build,
  web typecheck, local D1 integration, CF2.6 queue parity, GitHub ingestion,
  and D1 Playwright E2E passed. The dry-run reported only existing esbuild
  duplicate-case warnings in generated OpenNext output.
- Acceptance: after the account quota reset, migration `0000_cheerful_legion.sql`
  was applied remotely. The deployed Worker, D1 bindings, same-Worker Queue
  consumer, authentication, GitHub issue ingestion, duplicate delivery
  protection, and authenticated browser flows passed staging verification.
- Historical risk: D1 error 7500 remains a production-capacity concern and
  must be rechecked before production provisioning.

### Phase CF4.1 existing GitHub installation reconciliation

- Status: Staging-first reconciliation correction implemented locally; no
  deployment, push, merge, migration, resource, credential, or production
  change performed.
- Date: 2026-09-20
- Root cause: The GitHub App setup callback persisted installations, but the
  authenticated repository page only read persisted rows and never discovered
  an already-authorized installation. Reinstalling the App therefore appeared
  to fix the connection by invoking the callback again.
- Implementation: Added an authenticated Refresh GitHub access flow using a
  separate state cookie and the existing setup callback. The short-lived App
  user token is used to verify the signed-in GitHub identity, list installations
  accessible to that App user, select one candidate only, verify installation
  access and snapshot identity, and then discard the token. Multiple candidates
  fail closed. Installation/repository persistence is shared with the existing
  callback and preserves repository selection on conflict updates.
- Security: Installation ownership and workspace mapping are checked against
  existing D1/PostgreSQL rows before reassociation. No new App, permission,
  persistent OAuth token, or client-supplied workspace association was added.
- Verification: GitHub package tests, setup/reconciliation callback tests,
  installation-selection tests, D1 reconciliation integration tests, and web
  typecheck passed. The D1 integration test covers first discovery, repeated
  refresh idempotency, selected-repository preservation, suspended state, and
  cross-workspace reassociation rejection.
- E2E follow-up: `scripts/test-d1-e2e.ts` now accepts `TRACE_D1_E2E_PORT` and
  derives its Wrangler port, browser base URL, and `TRACE_PUBLIC_URL` from the
  same validated value. The full D1 Playwright suite passed on port `8789`;
  the unrelated RBD process on port `8787` was left untouched.

### Phase CF4.6 recovery API isolation and D1 restore readiness

- Status: Local verification and restore rehearsal preparation complete; no
  staging or production change performed.
- Date: 2026-09-21
- Verification: Added `scripts/test-d1-cf46.ts` and `test:d1:cf46`. The test
  creates two independent owner/member workspaces with installations,
  repositories, selected access, and unresolved deliveries. It proves owner
  scope, non-owner and cross-tenant denial, payload omission, mismatched
  installation/repository rejection, duplicate-installation rejection,
  concurrent replay single-winner behavior, Queue business processing, and
  stable organization assignment.
- Restore readiness: Added `DOC/d1-restore-rehearsal.md`. A local-only
  Wrangler D1 export/import rehearsal preserved schema, indexes, foreign keys,
  sessions, installation, selected repository, issue, delivery, and recovery
  metadata. Remote Time Travel restore was not run; it requires an owner-
  approved separate destination and fresh Free-plan quota headroom.

### Phase CF4.8 isolated Cloudflare D1 restore rehearsal

- Status: Remote Time Travel restoration proven on an isolated synthetic D1;
  live staging and production were not restored or rebound.
- Date: 2026-09-21
- Destination: Created exactly one unbound database,
  `trace-restore-rehearsal-20260921` (`5075dc29-954f-4f65-a38a-0d22e7c076ac`).
  The staging database ID was asserted before migration and restore; no Queue,
  Worker, Pages route, GitHub callback, or external application used the
  destination.
- Data: Applied migrations `0000_cheerful_legion.sql` and
  `0001_goofy_lester.sql`, then inserted only `cf48-*` synthetic records with a
  nonfunctional placeholder session token. No live sessions, OAuth values,
  webhook payloads, or provider identifiers were exported.
- Restore: Captured destination bookmark
  `00000000-0000001a-000050ed-90d1f46fc0c152afc1e24ba13ae0fe5d`, mutated one
  synthetic issue and added one synthetic delivery, then restored once in
  place. The original issue state and recovery metadata returned, and the
  post-bookmark delivery disappeared. Index checks passed and
  `PRAGMA foreign_key_check` returned no rows.
- Safety: Staging remained at Worker version
  `7cfc8de1-0291-47dc-a180-cb691bef2943` with the existing fixture data and
  health response. The rehearsal database remains allocated and unbound for
  owner-directed cleanup. This proves isolated remote recovery only; it is not
  a production recovery rehearsal.

### Phase CF4.9 production topology and Workers Free release gates

- Status: Local production-readiness guard and runbook updates prepared. No
  production resource, migration, deployment, route, OAuth/App setting, or
  secret changed.
- No-fallback guard: `request-database.ts` treats production or explicit D1
  selection as D1-required. Missing D1 configuration fails visibly, and the
  webhook route returns 503 rather than constructing PostgreSQL/pg-boss work.
  The guard is not deployed to staging or production yet.
- Capacity evidence: the account currently contains eight D1 databases. The
  read-only Wrangler output exposes rolling 24-hour database metrics but not
  exact account-wide current-UTC-day totals or aggregate Worker CPU; those
  release gates remain UNKNOWN. The existing staging dry run measured 13,749.19
  KiB uncompressed and 144 assets, below the Workers Free size/file limits.
- Proposed production resources remain uncreated: Worker `trace-production`,
  D1 `trace-production-db`, and Queue `trace-production-jobs`. The isolated
  `trace-restore-rehearsal-20260921` database remains unbound and retained.
- Documentation: production topology, staging local/deployed boundaries,
  Free-plan gates, recovery procedure, and release checklist were updated.

### Phase CF4.10 staging no-fallback regression and capacity evidence

- Status: Local no-fallback regression proof and read-only staging/capacity
  evidence completed. No push, staging deployment, production resource,
  migration, route, callback, or secret change was performed.
- Guard coverage: request-database tests now exercise valid production D1
  selection, missing D1 binding, and incorrect production driver rejection.
  Webhook route tests prove that production without D1 returns 503 before
  pg-boss/PostgreSQL construction, while the normal staging D1 path remains
  Queue-backed.
- Remote read-only evidence: staging D1
  `c4df63bc-8270-4500-9dab-c1c6439efa64` has 23 tables and no pending
  migrations; active Worker version remains
  `7cfc8de1-0291-47dc-a180-cb691bef2943` at 100%. The Pages project
  `trace-code.pages.dev` and workers.dev endpoint
  `trace-test-staging.mathofdynamic2.workers.dev` both serve health checks.
- Capacity limits: eight D1 databases are currently listed. Wrangler exposes
  rolling database metrics, but exact account-wide current-UTC-day row totals,
  aggregate Worker CPU distribution, and Queue backlog/retry metrics were not
  available. Those gates remain UNKNOWN; no load test or quota-consuming probe
  was run.

### Phase CF4.12 operational evidence and production integration decision

- Status: Staging evidence was refreshed read-only; no staging or production
  mutation was performed.
- Source/deployment: local and deployed source is
  `6daa74568846f0313010797a38b49d0e097f5fb6`; active staging Worker is
  `5930a184-d797-4b70-9aee-d7f0647ab1fa` with deployment
  `cfa6e971-7406-4c34-a629-f3f202ca6564`.
- D1 readback: fixture issues `#1` and `#2` remain open in the expected
  workspace/repository. Delivery
  `45efb6c0-b5c3-11f1-8385-adc2e6c87a39` is processed. The read was
  sanitized and did not include payloads, sessions, or tokens.
- Operational limits: the account has eight D1 databases and the staging D1
  exposes only rolling 24-hour metrics (784 read queries, 41 write queries,
  20,947 rows read, 185 rows written). Current-UTC-day account totals,
  aggregate Worker CPU/limit errors, and Queue backlog/retry metrics remain
  UNKNOWN through the available authorized surfaces.
- Integration decision: production should use a separate GitHub App and OAuth
  App with the exact production routes documented in
  `DOC/production-architecture.md` and `DOC/production-canary.md`; staging
  callbacks remain unchanged.
- Live owner recovery GET: UNVERIFIED because the browser path returned
  `ERR_BLOCKED_BY_CLIENT`; local owner and tenant-isolation evidence remains
  valid.

### Phase CF4.13 isolated production canary configuration

- Status: Production configuration and validation tooling implemented locally;
  no production resource, migration, deployment, secret, or GitHub setting
  changed.
- Configuration: Added `apps/web/production-canary.json` with the dedicated
  Worker/D1/Queue names, D1-only variables, closed-canary mode, migration
  allowlist, and secret names. No production IDs or secret values are tracked.
- Preflight: Added `scripts/production-canary-preflight.ts`. Validate-only mode
  checks the manifest and bundle. Deploy mode requires real provisioned IDs,
  rejects staging/rehearsal identity reuse, and materializes an ignored
  Wrangler config without Hyperdrive.
- Safety: Production webhook, install, reconciliation, and setup routes return
  a cache-disabled 503 while `TRACE_CANARY_MODE=closed`. Staging has no canary
  variable and its webhook path remains Queue-backed.
- Workflow: Added the manual-only
  `.github/workflows/validate-production-canary.yml`; validate-only is the
  default and deploy mode requires explicit confirmation plus provisioned
  resources. The workflow was not dispatched.
- Verification: Production canary helper, webhook, setup, reconciliation,
  request-database, and no-fallback tests passed. Production resources remain
  uncreated and customer cutover remains blocked on provisioning and
  operational evidence.

### Phase CF4.14 isolated production D1 and Queue provisioning

- Status: Partial and blocked after one authorized D1 creation. The account
  identity matched `mathofdynamic2` and the pre-provision inventory contained
  eight D1 databases; both target names were absent.
- D1: `trace-production-db` was created as the isolated ID
  `7a566f2e-da27-46e7-8c3f-271e5566f225`, distinct from staging and the
  retained restore-rehearsal database. It is unbound and contains no confirmed
  application schema or data.
- Migration: The corrected remote migration attempt reached Cloudflare but
  failed with API error `7003` while routing the new database `/query` endpoint.
  No migration state is claimed and no retry was made.
- Queue: `trace-production-jobs` was not created because the migration failure
  required stopping before further remote mutation. No producer, consumer,
  message, or deployment was attached.
- Safety: Staging, rehearsal, GitHub configuration, secrets, legacy runtime,
  and customer traffic were unchanged. The production Worker remains
  undeployed. A fresh production bookmark was not captured because schema
  application did not complete.

### Phase CF4.14B production D1 provisioning recovery

- Identity: Account `mathofdynamic2` was revalidated. The existing production
  D1 remained `trace-production-db`
  (`7a566f2e-da27-46e7-8c3f-271e5566f225`), with staging and rehearsal IDs
  excluded. Inventory contained nine D1 databases after the prior creation.
- Diagnosis: `wrangler d1 info` and a minimal `SELECT 1` succeeded on the
  production database, and the remote migration list showed both migrations
  pending. This rules out a persistent identity or authorization failure; the
  original `7003` is recorded as transient control-plane routing/propagation,
  although Cloudflare supplied no request identifier proving the precise cause.
- Migrations: `0000_cheerful_legion.sql` and `0001_goofy_lester.sql` were
  applied exactly once. Wrangler reported both successful.
- Validation stop: The subsequent read-only schema/index/foreign-key/count
  pass failed with transport error `fetch failed`. No further remote retry was
  made. The schema result, empty application counts, and bookmark are not yet
  independently verified.
- Queue: `trace-production-jobs` was not created. Bookmark capture and Queue
  creation remain gated on a successful read-only schema validation pass. No
  Worker, consumer, message, staging resource, secret, or customer traffic
  changed.

### Phase CF4.14C production D1 verification stop

- Identity: Production D1 `trace-production-db`
  (`7a566f2e-da27-46e7-8c3f-271e5566f225`) remained distinct from staging and
  rehearsal. The account inventory contained nine D1 databases.
- Migration history: A bounded remote read confirmed migration rows for
  `0000_cheerful_legion.sql` and `0001_goofy_lester.sql` at
  `2026-09-22 09:24:57` and `2026-09-22 09:25:02`.
- Verification stop: The following schema query used double-quoted string
  literals and returned Cloudflare API code `7500` with SQLite syntax error
  `near "table": syntax error`. The code is recorded exactly; it is not
  interpreted as a quota failure. Per the task boundary, no corrected query,
  bookmark capture, or further remote mutation was attempted.
- Queue: `trace-production-jobs` remains uncreated and isolated from staging.
  Production Worker deployment and customer intake remain disabled.

### Phase CF4.14D completed production D1 and Queue provisioning

- SQL correction: The prior `7500` validation was caused by double-quoted
  SQLite string literals. Corrected `sqlite_master` SQL uses
  `type IN ('table', 'index')`; local validation passed against a fresh D1
  with both migrations and standalone zero-row count statements.
- Remote D1 verification: Production ID
  `7a566f2e-da27-46e7-8c3f-271e5566f225` has exactly migrations `0000` and
  `0001`, all 22 application tables, recovery columns and indexes,
  zero `PRAGMA foreign_key_check` violations, and zero rows in the checked
  users, sessions, workspace, GitHub, issue, and delivery tables.
- Recovery: Time Travel bookmark
  `00000003-00000000-000050ee-ba60b7e52d232df30b5f7d22fafb7c14` captured at
  `2026-09-22T10:10:03.5758536Z`; no restore performed. Workers Free retention
  is seven days.
- Queue: Created exactly one isolated Queue
  `trace-production-jobs` with ID `9ef092975a554ba296a63b162b16522f` and
  one-day retention. It has zero producers and zero consumers; no messages or
  DLQ were created.
- Handoff: Production validate-only preflight passed with the real resource
  identities and closed-canary/D1-only settings. Staging remained at Worker
  version `5930a184-d797-4b70-9aee-d7f0647ab1fa`, health 200, and its existing
  D1/Queue bindings. Production Worker, secrets, GitHub App/OAuth, and public
  intake remain disabled.

### Phase CF4.16 production D1 and Queue canary acceptance

- Production runtime identity: Worker `trace-production` remained at version
  `ead868f1-0f5d-4e45-939c-3e6349ed8f86` and 100% traffic. Its D1 and Queue
  bindings resolve to the dedicated production resources. Queue inventory
  lists this Worker as the only producer and consumer; staging remains
  isolated on `trace-staging-jobs`.
- D1 read-only validation: Production database
  `7a566f2e-da27-46e7-8c3f-271e5566f225` returned `SELECT 1`; migrations 0000
  and 0001 are recorded; all 22 application tables, expected indexes, and
  recovery columns exist; `PRAGMA foreign_key_check` returned zero violations.
  All 22 application tables were empty before and after route checks; remote
  query metadata showed zero writes. No migration or restore was performed.
- Closed canary: Health returned 200; webhook, setup, installation, and
  reconciliation routes returned cache-disabled 503; anonymous recovery
  returned 401. No business records were created.
- Queue healthcheck: The strict `system.healthcheck` contract and side-effect-
  free handler were verified in source. No message was sent: Wrangler has no
  send command, the Dashboard presented a security-verification interstitial,
  and no authorized local API token was available. No CI credential was
  retrieved. Queue invocation, completion, acknowledgment, errors, backlog,
  and retries remain unverified.
- Other telemetry: Worker runtime tail emitted no entries but did not confirm
  a live stream, so runtime error status is unknown. Current UTC-day
  account-wide D1 usage and CPU distribution were not measured. One staging
  health request failed and one timed out; staging version and binding
  identities were read-only verified unchanged, but public health is
  unverified for this pass.
- Result: Partial acceptance. D1 integrity/emptiness and closed route guards
  passed; one authorized healthcheck delivery with independent consumer
  completion evidence remains outstanding. No code, deployment, binding,
  migration, or remote data was changed.

### Phase CF4.16B one-shot production Queue healthcheck

- Workflow registration: Added the manual-only workflow through workflow-only
  PR #6; it is registered on the default branch and restricted to the existing
  `production-canary` environment and feature branch.
- Run: GitHub Actions run
  [35965671051](https://github.com/mathofdynamic/TRACE/actions/runs/35965671051)
  checked out workflow source
  `3744a11dfe1699b3e9372c91355cb9d109542ca1` and pinned runtime source
  `221606dcd57f8191ff2263a68b74d79eb6a45688`. Contract and local migration-
  backed D1 SQL validation passed.
- First failing gate: Read-only staging Worker metadata contained its expected
  legacy Hyperdrive binding `2d1e4821c1484d6299d88e29f2884310`. The preflight
  incorrectly applied production's no-Hyperdrive invariant to staging and
  stopped before checking the Queue, D1, routes, logs, or issuing a Queue push.
  No probe ID was generated and no message was submitted.
- Correction prepared locally: The healthcheck verifier now rejects all
  Hyperdrive bindings for production and requires the exact known legacy
  `HYPERDRIVE` ID for staging. Local contract validation covers production
  rejection, valid staging preservation, wrong staging ID, and duplicate
  staging bindings. This does not change either deployed Worker.
- Runtime evidence: A single production health request returned HTTP 200. One
  bounded staging health request timed out from this workstation; staging
  outage is not established. The single authorized operational workflow run
  was consumed, so Queue publication and consumer/acknowledgment evidence are
  not available in this phase. No Worker deployment, migration, Queue change,
  or application-data write occurred. Customer traffic and GitHub intake
  remain disabled.
- Result: Partial; no Queue message was sent. A future separately authorized
  one-shot run must use the corrected verifier. Do not retry this run.

### Phase CF4.16D Queue API response contract correction

- Baseline: `47a74f3232307b3cf177493a1edd79b2db6ba29f` on the existing
  feature-branch lineage.
- Root cause: The one-shot acceptance script validated Wrangler-style
  `max_batch_size` and `max_batch_timeout` fields, while Cloudflare's Get Queue
  API returns `batch_size` and `max_wait_time_ms`. It also treated optional
  redundant producer/consumer counts and `consumer.queue_name` as mandatory.
- Correction: The control-plane response model now uses the documented
  settings fields and validates worker identity, queue identity, multiplicity,
  optional metadata when present, and each setting with field-specific errors.
  Expected wait time is compared in milliseconds (`5000`). No Worker runtime,
  Queue configuration, or D1 behavior changed.
- Local verification: Queue response fixtures cover the complete documented
  shape, omitted total counts, omitted consumer queue name, invalid producer
  and consumer scripts, incorrect batch/retry/wait settings, duplicate
  producers/consumers, and incorrect optional metadata. The strict message
  parser and migration-backed read-only D1 count query remain part of the
  contract command. Prettier, ESLint, standalone TypeScript checking, contract
  validation, and `git diff --check` passed.
- Remote acceptance: The corrected source must be pushed before the one
  authorized production Queue healthcheck workflow run. No Queue message was
  sent during local validation; no Worker deployment, migration, or remote
  write occurred in this implementation step.

### Phase CF4.16E Queue consumer identity evidence

- Baseline: `843706144e435099d4e98ff4357c6832198121a3`. The read-only
  Wrangler JSON listing returned one array entry with `type: "worker"` and
  `script: "trace-production"`; `queue_name` was absent. Cloudflare's Queue
  API marks `script_name` optional, so it cannot be the only consumer identity
  signal.
- Correction: The Queue API check still requires the exact Queue ID/name,
  exactly one consumer, and expected settings, and validates optional identity
  fields when present. A second read-only Wrangler JSON check now requires
  exactly one Worker consumer for `trace-production`; the active Worker
  `TRACE_QUEUE` binding remains the producer identity gate. CLI diagnostics
  are suppressed to prevent credential disclosure.
- Local verification: Contract fixtures cover omitted and present API
  identity, Wrangler agreement and mismatch, multiple consumers, wrong Queue
  identity, optional producer metadata, and incorrect settings. The focused
  TypeScript, ESLint, Prettier, contract, and diff checks are run for this
  acceptance harness. No Worker runtime source or deployment configuration is
  changed by this correction.

### Phase CF4.16H authenticated E2E fixture baseline

- Baseline: `5c19ee72de60a06d7175c956b9c7abcfa1c303ce`. PR #8 added only
  the read-only Queue drain workflow. The six authenticated E2E failures
  reproduced against the same application/test sources at that baseline, so
  the workflow did not cause them.
- Root cause: E2E fixtures created a signed `trace_session` cookie and user
  rows but did not persist the corresponding session row. Production auth
  correctly rejects a signed cookie without a live D1/PostgreSQL session.
  A differing build/server secret was tested and was not the cause.
- Correction: The fixture now uses the configured E2E auth secret consistently,
  signs sessions through `@trace/auth`, and persists the session row. A focused
  regression checks acceptance with the configured secret, rejection with a
  different secret, and authenticated navigation to `/app`. No production auth
  behavior changed.
- Verification: The six previously failing authenticated tests and the full
  E2E suite passed locally with retries disabled against an isolated local
  PostgreSQL database. Final format, lint, typecheck, unit, build, and E2E gates
  are recorded after the focused branch validation.

### Phase CF4.16H read-only Queue drain workflow coverage

- Added source-level regression coverage for the manually dispatched drain
  workflow: feature-ref/environment restrictions, secret-only environment
  consumption, fixed production resource identities, GET-only requests,
  bounded 3-observation polling with 30/60-second waits, zero-backlog success,
  and final nonzero-backlog failure. The test rejects message, pull, ack,
  retry, purge, consumer-mutation, and deployment paths.
- No Queue message, Cloudflare mutation, or Worker deployment is part of this
  workflow. PR #8 remains responsible only for exposing and testing this
  read-only workflow on the feature ref. The one authorized drain invocation
  and its measured result will be recorded after merge; no observation is
  claimed before that run.

### Phase CF4.17 production GitHub registrations

- Created `TRACE Production Integration` as a separate GitHub App under
  `@mathofdynamic`; created `TRACE Production` as a separate OAuth App. The
  existing staging registrations `TRACE GitHub Integration` and `TRACE` were
  not modified.
- Rechecked canonical source routes: App setup/callback
  `/api/github/setup`, webhook `/api/github/webhooks`, OAuth start
  `/api/auth/github`, OAuth callback `/api/auth/github/callback`, and
  reconciliation `/api/github/reconcile`.
- App permissions are read-only Metadata, Contents, Issues, and Pull requests.
  The four manual event families selected are `issues`, `pull_request`,
  `push`, and `repository`. Webhook Active remains off; no installation or
  OAuth authorization was performed.
- Production-canary environment variable/secret names were added and verified
  using metadata only. `GITHUB_*` variable names were rejected by GitHub, so
  nonsecret values use `TRACE_GITHUB_*` names and require a later explicit
  runtime mapping. Secret values are not recorded.
- Credential correction: the App private key generated during CF4.17 was
  never downloaded or stored and cannot be recovered from GitHub. After
  GitHub sudo re-authentication, one replacement row was generated, but Chrome
  blocked its one-time PEM download at `ERR_BLOCKED_BY_CLIENT`; the downloaded
  file was not present in the standard Downloads directory. The original key
  fingerprint is
  `SHA256:4H6Tw/S7lgAlkT2HjCL5m6tlXfdfVZHrkM5AosB2hqg=` and creation time
  Sep 26, 2026 at 9:42 AM GMT+3:30. The failed replacement fingerprint is
  `SHA256:5mjJInXDVzQWjLOpkoXdNsCMwwgpM5bE8IVkO3o4vfQ=` and creation time
  Sep 26, 2026 at 1:39 PM GMT+3:30. Neither private key is stored and neither
  row has been revoked. No additional key was generated. Human action required:
  generate/download one usable replacement PEM in GitHub App settings and
  save it to a local path accessible to Codex; do not paste it into chat.
  After securely storing and verifying `TRACE_GITHUB_APP_PRIVATE_KEY`, revoke
  both unusable rows by fingerprint, verify their removal, and delete the
  temporary PEM.
- Webhook correction: GitHub requires webhook activation before its URL and
  secret can be configured. Production remains inactive; URL/secret setup is
  deferred until a server-side fixture-only gate is deployed and verified.
  Treat activation as potentially traffic-generating. Do not activate to
  persist configuration before that gate.
- CF4.18A implements and tests the Worker-side allowlist for owner
  `mathofdynamic` and repository ID `1378441300` (`trace-staging-fixture`). The
  implementation is local and pending the focused PR; it is not deployed.
  Before webhook activation, App installation, or any switch from closed
  mode, require review, merge, deployment, and live verification of the gate.
  App repository selection or operator procedure alone is insufficient.
- Verification: production health `200`; setup/install/reconcile GET routes
  `503` with `no-store`; anonymous recovery `401`. One staging health request
  timed out within five seconds; no staging configuration or runtime was
  changed. No Worker deployment, migration, Queue operation, installation,
  webhook delivery, or OAuth login occurred.
- Status: CF4.17 is partial. Keep `TRACE_CANARY_MODE=closed` and customer
  traffic disabled. CF4.18 cannot open intake until a usable replacement key
  is securely stored, both unusable keys are revoked, the server-side
  fixture-only gate is merged/deployed and verified, webhook configuration is
  activated under that gate, and runtime-name mapping is reviewed.

### Phase CF4.18A fixture-only production canary gate

- Added explicit production modes. Only `closed` and `fixture` are recognized;
  missing, unknown, malformed, or non-canonical fixture configuration fails
  closed. Non-production behavior is unchanged. The production manifest still
  selects `closed` and contains no fixture values.
- Centralized the exact fixture allowlist: owner `mathofdynamic`, repository
  `trace-staging-fixture`, ID `1378441300`. Fixture mode requires all three
  bounded, strictly parsed values. Runtime variables are emitted only when
  those values match the exact allowlist. Production preflight continues to
  require closed mode.
- Added centralized user, installation-snapshot, and raw webhook eligibility
  gates. OAuth callback checks GitHub login before user upsert, session
  persistence, or cookie issuance. Install and reconcile require the signed-in
  owner before redirect/state-cookie generation. Setup and existing-install
  reconciliation validate an exact single-repository snapshot before D1
  creation or persistence. Signed repository, pull-request, push, issue,
  installation, and installation-repo events are checked before normalization,
  delivery insertion, or Queue send.
- Fixture denials return generic `403` with `no-store`; closed/invalid
  production modes return `503` with `no-store`. The live Worker remains
  unchanged; this implementation has not been deployed.
- Tests cover mode/configuration, users, snapshot identity/cardinality,
  supported webhook payloads, OAuth no-persist behavior, blocked
  install/reconcile redirects, and signed non-fixture webhook rejection before
  D1/Queue work. The manifest remains closed; no fixture values are present.
- Production remained closed. No webhook activation, App installation, OAuth,
  Queue probe, production D1 mutation, or staging change occurred.
  `TRACE_GITHUB_APP_PRIVATE_KEY` remains absent; the two unusable public-key
  rows were not touched.
- Verification: eight focused canary/route test files passed (76 tests), the
  full `pnpm check` passed, `pnpm cf:build` passed, isolated D1 GitHub-ingestion
  and reconciliation tests passed, and production validate-only preflight
  passed with the dedicated production resource IDs. The local D1 Playwright
  suite was attempted on port 8789 and timed out waiting for the existing
  `Authorized Computers` settings heading (`scripts/test-d1-e2e.ts:599`), an
  untouched UI path. The PostgreSQL-backed `pnpm test:e2e` was not run because
  no local PostgreSQL listener was present on port 3002; PR CI runs that suite.
- Status: local implementation pending normal focused PR review/checks against
  `feat/cloudflare-native-runtime`. Fixture mode is not deployed and cannot be
  opened until credentials, webhook setup, deployment, and separate
  authorization prerequisites are satisfied.

### Phase CF4.18A.1 production GitHub mutation-route closure

- Addressed the P1 review on PR #11 by applying the centralized production
  canary mode and user gates to `POST /api/github/repositories` and
  `POST /api/github/webhooks/recovery`. Closed, missing, unknown, or malformed
  production mode is rejected with `503` and `no-store` before the route opens
  its database or reaches GitHub/Queue mutation paths. Fixture user denial is
  cache-disabled and occurs before repository selection work.
- Repository selection now requires the complete workspace repository
  projection to be exactly the authorized fixture: provider ID `1378441300`,
  owner `mathofdynamic`, repository `trace-staging-fixture`, matching full name,
  and installation account. Any additional or mismatched row is rejected
  before repository updates, audit writes, or GitHub head refresh.
- Recovery POST retains origin validation and delegates final owner-only replay
  authorization to the existing D1 recovery function. In fixture mode it first
  joins the delivery's internal repository and installation references and
  verifies provider ID/name, organization linkage, installation linkage, and
  account login. Missing or ambiguous links fail closed before replay state
  mutation or Queue send. Existing `repository_id` and installation identity
  fields provide sufficient trusted evidence; no migration or schema change
  was needed.
- Recovery GET is unchanged: signed-in owner-scoped listing remains
  read-only and available in closed mode. This phase closes repository
  selection and replay/requeue mutations only.
- Tests cover closed/invalid mode short-circuiting, non-allowlisted users,
  exact fixture selection, extra/mismatched repositories, no database writes,
  no GitHub refresh, recovery identity rejection, no replay/Queue send, the
  preserved owner-only denial, and non-production behavior. Nine focused
  GitHub/canary test files passed (98 tests). `pnpm check`, `pnpm cf:build`,
  production validate-only preflight with the dedicated D1/Queue/Worker IDs,
  Prettier, and `git diff --check` passed. No Worker deployment, database
  migration/write, Queue send, webhook activation, App installation, OAuth
  execution, or staging change occurred.
- The fix updates existing PR #11. It changes no production configuration;
  `TRACE_CANARY_MODE` remains `closed`, the App private-key blocker remains,
  and no production code has been deployed.

### Phase CF4.18B credential recovery closeout

- Date: 2026-09-26
- The replacement private key for production GitHub App
  `TRACE Production Integration` (App ID `5082884`) was validated with a
  short-lived local JWT and read-only `GET /app`. GitHub identified the
  intended App. Active key fingerprint:
  `SHA256:V5aDpLGus8aqiio09O3D1Ostwqr7pE7MnK8+7altAII=`.
- The two unusable key fingerprints
  `SHA256:4H6Tw/S7lgAlkT2HjCL5m6tlXfdfVZHrkM5AosB2hqg=` and
  `SHA256:5mjJInXDVzQWjLOpkoXdNsCMwwgpM5bE8IVkO3o4vfQ=` are no longer
  active. Only the validated key remains active. The PEM is stored as the
  `production-canary / TRACE_GITHUB_APP_PRIVATE_KEY` environment secret;
  the temporary local PEM path is absent.
- Metadata confirms all required production environment secret names are
  present: `CLOUDFLARE_API_TOKEN`, `TRACE_AUTH_SECRET`,
  `TRACE_GITHUB_APP_CLIENT_SECRET`, `TRACE_GITHUB_APP_PRIVATE_KEY`,
  `TRACE_GITHUB_OAUTH_CLIENT_SECRET`, and `TRACE_GITHUB_WEBHOOK_SECRET`.
  None of those names exists as an environment variable. Secret values were
  not read.
- Production remained in closed canary mode. The webhook remained inactive,
  the App remained uninstalled, and production OAuth was not attempted.
  No Worker deployment, Queue operation, D1 mutation, or staging change
  occurred. Fixture-gate deployment is the next phase; opening intake is not
  authorized.

### Phase CF4.18C — deploy hardened fixture gate, retain closed mode

- Date: 2026-09-26. Dispatched exactly one production-canary workflow run from
  the environment-allowed feature ref: run `36256013325`, source
  `a2068a15a8434b0b828651846ef03572f4bdc952`. The run passed exact-SHA input
  validation, build, Cloudflare bundle/type checks, artifact validation,
  production preflight/identity, generated-config dry run, and deployment.
- Cloudflare reports deployment `2f7613dc-8a90-46e1-ac8d-9cab2fc7eb91`,
  version `066397d4-60c8-4826-b13f-175935cf04a7`, 100% traffic, and a
  `workers/message` annotation containing the exact SHA. Rollback target:
  deployment `8d7306ce-a385-49cd-b095-0ebb2c3dc30d`, version
  `ead868f1-0f5d-4e45-939c-3e6349ed8f86`.
- Live version metadata confirms production/d1/closed, D1 ID
  `7a566f2e-da27-46e7-8c3f-271e5566f225`, Queue
  `trace-production-jobs`, no Hyperdrive, and no fixture allowlist variables.
  Queue identity is `9ef092975a554ba296a63b162b16522f`; its sole producer and
  consumer are `trace-production`, with batch 10, max wait 5000 ms, max
  retries 3, and retry delay 60 seconds.
- Health returned 200. OAuth start, install, setup, reconcile, repository
  mutation POST, recovery replay POST, and unsigned webhook POST returned 503
  with `no-store`; anonymous recovery GET returned 401. A fresh error-filtered
  tail showed no error entries during the closed-route probe window.
- Read-only production D1 verification confirmed migrations
  `0000_cheerful_legion.sql` and `0001_goofy_lester.sql`, no foreign-key
  violations, and zero rows in all 22 application tables after the route
  matrix. Read queries reported zero rows written. No D1 mutation or restore
  occurred.
- Read-only Queue drain run `36256628318` verified the dedicated Queue and
  observed `backlog_count=0`, `backlog_bytes=0`, and
  `oldest_message_timestamp_ms=0`. No Queue message was sent; individual
  acknowledgment remains unobservable through this path.
- Staging remains on version `5930a184-d797-4b70-9aee-d7f0647ab1fa` at 100%
  with its original D1, Queue, and legacy Hyperdrive bindings. The bounded
  staging health request timed out; this does not establish an outage.
- No webhook activation, production App installation, OAuth authorization,
  or GitHub integration setting change occurred. Production remains closed;
  fixture mode and customer traffic are not enabled. The production webhook
  and installation state were not changed by the deployment workflow.

### Phase CF4.18D production GitHub credential binding, closed mode retained

- Date: 2026-09-27. PR #14 merged into `feat/cloudflare-native-runtime` as
  `12c0ea321d235e621bccddde4cf575bab62aba06`. Production-canary workflow run
  `36300492010` deployed that exact SHA successfully. Cloudflare reports
  deployment `868cc8d4-ce0f-42d3-b1e2-a9f9c30dc05f`, Worker version
  `b64aec75-81c4-4146-964d-8ff456bbe726`, at 100% traffic. Immediate rollback
  target: deployment `2f7613dc-8a90-46e1-ac8d-9cab2fc7eb91`, version
  `066397d4-60c8-4826-b13f-175935cf04a7`.
- The reviewed mapper converts six `TRACE_GITHUB_*`/OAuth source variable
  names to the six runtime `GITHUB_*` names required by TRACE. Deployment
  supplied exactly five Worker secret names: `GITHUB_APP_CLIENT_SECRET`,
  `GITHUB_APP_PRIVATE_KEY`, `GITHUB_WEBHOOK_SECRET`,
  `GITHUB_OAUTH_CLIENT_SECRET`, and `TRACE_AUTH_SECRET`. The Cloudflare
  deployment token was not included as a Worker secret. Workflow logs confirm
  the temporary secrets file cleanup check passed. No secret values are
  recorded.
- Before upload, read-only GitHub `GET /app` identity verification matched App
  ID `5082884`, name `TRACE Production Integration`, and the configured client
  ID. Live Worker metadata confirms production/D1/closed mode, all six
  nonsecret GitHub runtime binding names, all five secret names, the dedicated
  production D1 and Queue, no Hyperdrive, and no fixture allowlist variables.
- Live health returned `200`. OAuth start, install, setup, reconcile,
  repository mutation POST, recovery replay POST, and unsigned webhook POST
  returned `503` with `no-store`; anonymous recovery GET returned `401`. A
  bounded error-filtered tail around a health request contained no error
  entries.
- Read-only D1 checks before and after deployment confirmed migrations
  `0000_cheerful_legion.sql` and `0001_goofy_lester.sql`, 25 schema table
  entries, 67 indexes, no foreign-key violations, and zero rows in all 22
  application tables. Query metadata reported zero rows written. The GET-only
  Queue drain workflow `36300904973` verified identity and observed backlog,
  bytes, and oldest-message timestamp all zero. No Queue message was sent.
- Staging remained on deployment `cfa6e971-7406-4c34-a629-f3f202ca6564`,
  version `5930a184-d797-4b70-9aee-d7f0647ab1fa` at 100%, with its original D1,
  Queue, and expected legacy Hyperdrive binding; staging health returned
  `200`.
- No GitHub webhook activation, App installation, OAuth authorization,
  production D1 mutation/restore, Queue message, staging change, or customer
  traffic occurred. The authenticated installation-list API was unavailable,
  so GitHub installation and webhook-active state were not independently
  refreshed; settings were not changed. Production remains closed.
- Validation: PR CI run `36299698102` passed the full quality/E2E job before
  merge. Production workflow build, Cloudflare bundle, generated types,
  typecheck, artifact validation, closed production preflight, App identity
  check, secret-name checks, Wrangler dry run, deployment, and post-deploy
  secret-name check all passed. Live route, binding, D1, Queue, and staging
  read-only checks passed.
- Status: credential binding is deployed in closed mode. Fixture mode,
  webhook activation, App installation, OAuth, and customer cutover remain
  disabled and require a separate approved phase.

### Phase CF4.18E.0 - protected read-only GitHub App state check

- Date: 2026-09-27. Added a bounded state checker for the production GitHub
  App. It reuses the existing short-lived JWT signer and permits only GET
  requests to `/app`, `/app/installations` (validated pagination), and
  `/app/hook/config`. It validates App ID/name/client ID, installation count
  parity, and the unconfigured webhook requirement.
- The structured report contains only nonsecret identity/count/configuration
  metadata. Installation records, JWTs, private keys, authorization headers,
  webhook secrets, response bodies, and credential-bearing error details are
  not returned or printed. Pagination is bounded to 100 pages; redirects are
  rejected.
- Added a manual-only, exact-SHA GitHub Actions workflow restricted to the
  `feat/cloudflare-native-runtime` ref and `production-canary` environment.
  It receives only the App ID/client ID variables and App private-key secret,
  runs focused contract tests, then executes the GET-only check. It has no
  Cloudflare credential, deployment step, artifact upload, or GitHub mutation
  path.
- Local `pnpm check` passed, including the focused 14-test state-check suite.
  Feature implementation PR #16 merged as
  `d4856eb9012c4128460dbacdd012639eb5833d8f`; CI run `36305753465` passed.
  Workflow-only registration PR #17 merged to `main` as
  `6d089cbbf7f3b86a5ba1a1b298e75d57aee4cfc4`; CI run `36315758164` passed.
  GitHub recognizes the workflow, and its workflow-file blob is identical on
  `main` and `feat/cloudflare-native-runtime`.
- The one manual run, `36316016589`, checked out feature SHA
  `d4856eb9012c4128460dbacdd012639eb5833d8f`; exact-SHA validation and focused
  contract tests passed. App identity checks completed, but
  `GET /app/hook/config` returned HTTP 404. The run failed closed before
  emitting its summary, so installation-count/list acceptance and webhook URL
  state remain unverified. No retry was dispatched and no GitHub mutation,
  installation, webhook, OAuth, Cloudflare resource, production Worker, D1,
  Queue, or staging state was changed.

### Phase CF4.18E.0A - scoped absent webhook-config handling

- Date: 2026-09-27. Updated the protected checker to accept HTTP `404` only
  from `GET /app/hook/config`, and only after strict App identity validation
  and a complete installation read proving `installations_count` equals the
  list size and both are zero. A `200` empty URL is reported as
  `PRESENT_EMPTY`; a nonempty URL is reported as `CONFIGURED` and fails the
  safety assertion. Other statuses, including 401/403/5xx, and 404 responses
  from `/app` or `/app/installations` still fail.
- The safe report distinguishes `ABSENT_NOT_FOUND`, `PRESENT_EMPTY`, and
  `CONFIGURED`; includes installation count/list independently; omits URL
  details when configured; and labels the GitHub UI Active state
  `NOT_INDEPENDENTLY_VERIFIED`. No mutation method or endpoint was added.
- Focused tests: 22 passed. The new exact-404 case reproduced the prior
  `GET /app/hook/config failed (HTTP 404)` behavior with the exception enabled,
  then passed with scoped handling. `pnpm check` passed (format, lint,
  typecheck, unit tests, and build); `git diff --check` passed. PR #19 merged
  to `feat/cloudflare-native-runtime` at
  `e1c3f4cecb7b62d9f4a754c439361987bd192238`; its quality check passed in run
  `36320782395`.
- The one protected read-only state run `36321027640` passed on that merged
  SHA. App ID/name/client ID matched; `/app` reported zero installations and
  `/app/installations` returned an empty list. `/app/hook/config` returned
  HTTP `404`, reported as `ABSENT_NOT_FOUND`, with no configured URL. This does
  not verify the GitHub UI Active toggle. The workflow used GET requests only
  and made no integration or infrastructure mutation. CF4.18E precheck passes;
  fixture-mode deployment, GitHub activation, and customer traffic remain
  outside this phase.

### Phase CF4.18E - explicit fixture runtime deployment path (not deployed)

- Date: 2026-09-27. Added a separate `runtime_mode` workflow choice with a
  closed default and distinct deploy confirmations. The checked-in production
  manifest remains closed. Fixture materialization is pinned to
  `AUTHORIZED_FIXTURE_REPOSITORY`; caller-supplied identities are ignored.
- Fixture deployment now requires a fresh read-only App identity/installations/
  webhook-config check, the captured closed Worker deployment, exact D1 and
  Queue bindings, absent Hyperdrive/fixture bindings, 22 empty application
  tables, and zero Queue backlog before Wrangler deployment. Post-deploy route
  checks use manual redirects, an unsigned webhook only, read-only D1/Queue
  verification, and a bounded error-filtered Worker tail. Failure recovery
  inspects Cloudflare's active source annotation and rolls back only the exact
  attempted fixture SHA to the captured closed Worker version; an unrecognized
  concurrent deployment is not mutated.
- Focused canary/preflight/transition/route/workflow tests: 115 passed. A standalone
  strict TypeScript check for the new scripts and tests passed; Prettier,
  ESLint, and workspace typecheck passed. Local `pnpm check` stopped in the
  unit-test startup because a workspace Vitest process could not resolve
  `vite-node/client`. Separate local workspace/Cloudflare builds reached Next
  prerendering but failed in the incomplete local Next package tree
  (`useContext` null on `/404`; missing
  `next/dist/compiled/@vercel/og/index.node.js` on `/opengraph-image`). These
  are unresolved local validation failures; clean Linux PR CI must pass before
  merge. No production or staging resource was queried or changed by this
  implementation, and fixture mode has not been deployed.
- Review follow-up: full hexadecimal source SHAs are canonicalized to
  lowercase for post-deployment evidence and rollback classification;
  regression coverage includes uppercase SHA inputs.

### Phase CF4.18E - fixture deploy attempt rolled back

- Date: 2026-09-27. Implementation SHA `f344f4b141363442a8627fabbdbc3ac97851b77a`
  merged through PR #21; workflow registration PR #22 merged as
  `b15a0e336e214fc83fbab038c101d5eb5b0232f6`. Predeploy App-state run
  `36327140893` passed with zero installations and no retrievable webhook
  config. Queue drain run `36327204043` verified backlog zero.
- Deploy run `36327248428` uploaded version
  `fc4be1e1-699b-4a3b-bd18-8c1757aab277` in fixture mode. The route/error-tail
  step failed at `Bounded production error tail did not start.` before route
  probes. The underlying tail stderr and transient deployment ID were not
  retained. The failure handler completed rollback to version
  `b64aec75-81c4-4146-964d-8ff456bbe726` via deployment
  `473864fd-83b8-42ac-800d-2ea173c9649e`.
- Rollback verification passed closed mode, production D1/Queue identity,
  empty application tables, and zero Queue backlog. Postrollback health was
  HTTP 200; OAuth-start route was HTTP 503 with `no-store`. The fixture route
  matrix and postdeploy App-state check did not run. No Queue message, D1
  write, external GitHub mutation, or staging operation occurred. The
  fixture transition acceptance is FAIL; no retry or second deployment was
  dispatched.

### Phase CF4.18E.1 - initial tail diagnostic implementation

- Date: 2026-09-28. The failed fixture run's bounded tail subprocess exited
  before its five-second liveness check. The workflow's exit trap removed its
  captured stderr before reporting it, so the tail failure class is unknown;
  no cause is inferred from the generic step error. The route matrix did not
  run, and the recorded automatic rollback restored the closed Worker.
- Added a manual-only, feature-ref-restricted diagnostic workflow and a
  bounded tail harness. It first verifies the recorded rollback deployment,
  closed runtime bindings, production D1/Queue identities, empty application
  tables, zero Queue backlog, health, and closed OAuth start. The first tail
  uses an explicit Worker/version without generated config or `--env`; only
  after readiness does it request `/api/health`. It then builds the exact
  closed generated Wrangler config and tests the former config/`--env`
  invocation against the same version.
- The harness stores stdout/stderr only in a private runner-temp directory,
  reports a bounded sanitized diagnostic before cleanup on failure, and
  removes temporary files. The live result and follow-up corrections are
  recorded in the next CF4.18E.1 entry below.

### Phase CF4.18E.1 - live closed-tail proof and fixture harness repair (no deployment)

- Date: 2026-09-28. PR #24 merged the feature-ref-restricted, read-only tail
  diagnostic; PR #25 registered the same workflow-only file on `main`.
  Feature SHA tested: `6e8fdd73b1258fbafd362b6305dca0c2b6a9092c`. Smoke run
  `36396694888` verified rollback deployment
  `473864fd-83b8-42ac-800d-2ea173c9649e`, version
  `b64aec75-81c4-4146-964d-8ff456bbe726` at 100%, closed mode, dedicated D1
  and Queue, absent Hyperdrive/fixture vars, 22/22 empty tables, backlog zero,
  health `200`, and OAuth-start `503 no-store`.
- Wrangler `4.120.1` established the simple explicit Worker/version error
  tail. Health returned `200` during the bounded session; no error events were
  observed. The config/`--env` comparison was not reached because the smoke
  script unnecessarily ran `pnpm cf:build` without first building workspace
  packages; OpenNext reported unresolved `@trace/db` and `@trace/auth` modules.
  This does not establish why the prior config/`--env` tail exited, nor any
  Cloudflare authorization defect. The simple pinned-version form is proven;
  the previous invocation form remains unverified.
- The fixture acceptance step now uses the proven simple tail,
  starts route probes only from its readiness callback, preserves and reports
  bounded sanitized stderr after pipe closure, and captures exact Worker
  version/deployment/source/traffic plus fixture bindings before probes. The
  smoke comparison no longer runs the unrelated Cloudflare build. The
  transition preflight recognizes only the current rollback-created closed
  deployment/version as its retry baseline. Wrangler version, tail stdout,
  stderr, and exit code are saved in the private runner-temp directory and
  diagnostics are printed before cleanup. Automatic rollback safeguards remain
  in place.
- No fixture route matrix, Worker deployment, rollback, Queue send, D1 write,
  GitHub mutation, or staging operation occurred in this phase. Follow-up PR
  changes implement only the retry harness; CF4.18E remains failed pending a
  separate controlled retry, and this phase does not authorize it.

### Phase CF4.18E.2 - single authorized fixture-mode retry failed and rolled back

- Date: 2026-09-28. The only authorized retry deployed exact feature SHA
  `391657c5f9c929ace8712dfe8cfa381166d822ba` in run `36404357739`, job
  `108869418439`. Predeploy App-state run `36403430839` verified App ID
  `5082884`, `TRACE Production Integration`, zero installations, and
  `ABSENT_NOT_FOUND` / no configured webhook URL. GET-only Queue run
  `36403438289` observed backlog zero at `2026-09-28T09:25:59.753Z`.
- The protected deploy preflight passed against the expected closed Worker
  version `b64aec75-81c4-4146-964d-8ff456bbe726` and deployment
  `473864fd-83b8-42ac-800d-2ea173c9649e`, at 100% traffic. It verified closed
  mode, exact production D1/Queue, no Hyperdrive or fixture variables, 22/22
  empty application tables, zero Queue backlog, and the five Worker secret
  names. The exact source was uploaded as version
  `94b005f1-4e4f-47b7-a1b9-350a504a1267`, deployment
  `029825a6-cd17-4f7f-8f65-c93f35ae6194`, at 100%; captured source SHA and
  fixture identity matched the requested release and authorized repository.
- Acceptance stopped before tail startup and before all route probes. The
  `Record Wrangler version for bounded tail diagnostics` step expected
  `wrangler <version>`, but the locked Wrangler `4.120.1` emits `4.120.1`.
  The step exited with `Wrangler version output had an unexpected format.`
  Thus tail readiness, route results, and error-event count are unobserved; no
  inference is made about tail connectivity. No route request ran.
- Automatic rollback completed as deployment
  `599ec20b-b90b-4499-af73-21024e8b5e19`, restoring version
  `b64aec75-81c4-4146-964d-8ff456bbe726` at 100% in closed mode. Postrollback
  health was HTTP 200; OAuth start was HTTP 503 with `no-store`. Read-only
  production D1 queries confirmed all 22 application tables remained empty,
  zero foreign-key violations, and zero rows written. GET-only Queue run
  `36405048138` verified backlog zero at `2026-09-28T09:41:07.038Z`.
- No Queue message, D1 mutation/migration/restore, GitHub mutation, staging
  operation, route probe, or completed OAuth occurred. The predeploy App-state
  result remains the latest read-only state evidence; the postdeploy state
  workflow did not run. CF4.18E result: FAIL. The single authorized retry is
  consumed; this phase authorizes no further retry.

### Phase CF4.18E.3 - Wrangler version capture repair (no deployment)

- Run `36404357739` was inspected through the failed step and skipped-step
  list. Deployment identity capture and Worker secret-name verification had
  passed. The bare output `4.120.1` failed only because the matcher required
  the `wrangler ` prefix. Tail startup, route probes, and post-probe checks
  were skipped; automatic rollback completed as documented above.
- Added bounded `normalizeWranglerVersionOutput` handling for CRLF, safe
  printable text, control characters, and output length. It accepts bare or
  prefixed version text without semver/prefix policy. The workflow records
  only this sanitized value; the exact Worker/version tail command does not
  consume or branch on it. The tail's diagnostic fallback also prevents an
  unsafe diagnostic environment value from being logged.
- Added regression coverage for bare/prefixed/future-compatible output,
  CRLF, empty/control/oversized input, diagnostic-only behavior, deployment
  and tail ordering, readiness before routes, diagnostic preservation, and
  the unchanged rollback guard. The production workflow keeps the simple
  exact-version form without `--config` or `--env production`.
- Focused observability, fixture-tail, and transition suites passed (49 tests).
  The exact installed-CLI capture pipeline returned and accepted `4.120.1`.
  `pnpm cf:build` and `git diff --check` passed. `pnpm check` passed formatting,
  lint, and workspace typecheck; its unit stage reported a Windows timeout in
  the CLI credential-storage test and a missing login fixture in a CLI sync
  test. Linux CI/E2E remains the merge gate.
- No production deployment, Worker/version change, GitHub mutation, Queue
  message, D1 mutation, or staging change occurred. CF4.18E remains failed;
  this remediation does not authorize or dispatch another retry.

### Phase CF4.18E.5 - closed-baseline identity invariant repair (no deployment)

- Date: 2026-09-29. Before editing source, independently verified the active
  production deployment `599ec20b-b90b-4499-af73-21024e8b5e19` assigns 100%
  traffic to the expected closed Worker version
  `b64aec75-81c4-4146-964d-8ff456bbe726`. Runtime remained production/D1/closed;
  fixture vars were absent; the DB and Queue producer bindings matched the
  dedicated production resources; Hyperdrive was absent; GitHub runtime vars
  and approved Worker secret names were present; health was 200 and OAuth
  start was 503/no-store.
- Removed the historical deployment ID from the transition baseline. The
  `before` and rollback phases now require one active version at 100% and the
  exact immutable baseline version, then verify its current bindings and
  closed configuration. They capture/log the active deployment ID as
  metadata. The baseline source annotation is not required after rollback;
  new fixture deployment annotation matching remains strict.
- Rollback classification now uses the single-version/100%-traffic baseline
  version regardless of deployment ID. A baseline-active state is fully
  reverified before rollback is considered unnecessary. Automatic rollback
  still targets the immutable baseline Worker version and verifies closed
  bindings, D1 emptiness, Queue identity, and backlog afterward.
- Added regression tests for the previous deployment `473864fd-83b8-42ac-800d-2ea173c9649e`,
  current rollback deployment `599ec20b-b90b-4499-af73-21024e8b5e19`, wrong
  versions/traffic, multiple active versions, fixture vars/mode, wrong D1 or
  Queue, Hyperdrive, nonempty D1, nonzero backlog, and two repeated
  fixture-to-rollback cycles with new deployment IDs.
- Read-only D1 queries confirmed all 22 application tables empty and
  `PRAGMA foreign_key_check` returned zero rows. The count query reported no
  rows written and `changed_db=false`. GET-only Queue drain run `36526877932`
  observed backlog zero at `2026-09-29T05:35:33.412Z`; Wrangler reported one
  production Worker producer and consumer. No Queue message or D1 write was
  issued.
- Focused canary/transition/tail suites passed (123 tests); `pnpm check`
  passed (format, lint, typecheck, unit suite, and build); `pnpm cf:build`
  passed; changed-file Prettier and `git diff --check` passed. Linux PR #30
  quality/E2E run `36530882405` passed; PR #30 merged to the feature branch as
  `e6ac65b5708e4bc9973e7e806978d79f1840c547`. The production deploy workflow
  remained unchanged. Added a separate manual-only, feature-ref-restricted
  workflow that invokes only the verifier's `before` phase with the sealed
  environment credential; the input SHA must match the dispatch ref, and the
  workflow has no deploy, Queue-write, or D1-write command. Workflow-only PR
  #31 passed CI run `36531319063` and merged to `main` as
  `ed7577c5df503c9d2439b43991921341d9f2b463`; registered workflow blobs match.
- Post-merge baseline-check run `36531720683` passed against feature SHA
  `e6ac65b5708e4bc9973e7e806978d79f1840c547`. It accepted active deployment
  `599ec20b-b90b-4499-af73-21024e8b5e19` because it assigns 100% to immutable
  baseline version `b64aec75-81c4-4146-964d-8ff456bbe726`, with
  `TRACE_CANARY_MODE=closed`. It independently verified fixture vars absent,
  production D1/Queue, Hyperdrive absent, production GitHub runtime vars and
  approved secret names, exact Queue producer/consumer checks, 22/22 D1 tables
  empty, and backlog 0. The deployment annotation was not asserted for the
  restored baseline. No production deployment, Queue message, D1 write,
  GitHub mutation, OAuth, App installation, webhook activation, or staging
  change occurred. CF4.18E.5 passes; CF4.18E remains failed pending a separate
  explicit deployment decision, and CF4.18F is not ready.
- CF4.18E.6: fresh baseline run `36534787327` accepted the immutable closed
  version `b64aec75-81c4-4146-964d-8ff456bbe726` at 100%, recording current
  deployment `599ec20b-b90b-4499-af73-21024e8b5e19` as metadata. It verified
  production/D1/closed mode, fixture-variable absence, exact D1/Queue identity,
  no Hyperdrive, 22/22 empty application tables, and zero Queue backlog. The
  requested runtime SHA `e6ac65b5708e4bc9973e7e806978d79f1840c547` is on the
  feature ref; only docs differ at dispatch head `23cf2d586dfbfe244c2434b7c5bc95983a58e8d8`.
  The registered deployment workflows on `main` and feature were identical.
- Predeploy App-state run `36534899062` passed for App `5082884`:
  `TRACE Production Integration`, zero installations/list entries, and no
  retrievable webhook configuration (`ABSENT_NOT_FOUND`, no configured URL).
  The UI Active state was not independently verified.
- Exactly one fixture deployment run `36535066901` deployed source
  `e6ac65b5708e4bc9973e7e806978d79f1840c547` as version
  `c37568b9-247e-498a-b066-7cb6e97c26bb`, deployment
  `226a32c7-174e-4a75-939f-7a316e34e632`, at 100%. Runtime was
  production/D1/fixture with the exact allowlist `mathofdynamic/trace-staging-fixture/1378441300`,
  correct D1 and Queue, no Hyperdrive, exact GitHub runtime variable names,
  and exactly the approved five Worker secret names. Wrangler diagnostic was
  `4.120.1`; exact-version tail readiness passed and zero error events were
  observed.
- Fixture route matrix passed: health 200; OAuth authorization redirect and
  three install/setup/reconcile sign-in redirects were not followed;
  unauthenticated repository POST, recovery GET/POST returned 401; unsigned
  webhook returned 401 Invalid webhook signature. No valid webhook or Queue
  message was sent. Post-probe D1 remained 22/22 tables empty and Queue backlog
  remained zero. Postdeploy App-state run `36535388787` again reported zero
  installations and no retrievable/configured webhook URL. No GitHub mutation,
  OAuth completion, D1 mutation, Queue message, staging change, or rollback
  occurred. CF4.18E.6 acceptance passed; webhook activation, App installation,
  and customer cutover remain unauthorized.

### Phase CF4.18F.0 — signed ping transport acknowledgement

- Date: 2026-09-29. Implementation PR #34 merged as
  `eba409078774d427b7b7b52933b9f05b25761b60`; workflow registration PR #35
  merged as `b5e46ae0387f217bcc73a49797be65e20b7b2916`. The `main` and feature
  production workflow definitions match.
- A production fixture-mode `ping` is acknowledged with HTTP 200 and
  `Cache-Control: no-store` only after the canary gate, content/body-size
  checks, configured webhook secret, raw-body HMAC verification, required
  GitHub delivery/event headers, and JSON parsing pass. It returns before
  fixture payload eligibility, normalization, D1 scope/delivery persistence,
  Queue send, audit, or business ingestion. Closed mode remains closed before
  webhook processing; ping is not a TRACE domain event or Queue job. No valid
  signed ping was sent to production.
- Focused route/canary/transition/deployment tests passed (122 tests).
  `pnpm check`, `pnpm cf:build`, `git diff --check`, and Linux CI including E2E
  passed.
- Fresh baseline run `36560457735` verified the existing fixture version
  `c37568b9-247e-498a-b066-7cb6e97c26bb` at 100%, exact fixture bindings,
  22/22 empty application tables, and Queue backlog 0. Fresh App-state run
  `36560456790` verified App `5082884`, zero installations, and hook config
  `ABSENT_NOT_FOUND` / no URL.
- Exactly one fixture deployment run `36560585268` deployed source
  `eba409078774d427b7b7b52933b9f05b25761b60` as Worker version
  `16055223-3a33-43a3-8d09-fafddb8abe72`, deployment
  `d963ea4c-5bf5-412e-a7a7-4704bc7ecb4d`, at 100%. Runtime is production/D1/
  fixture with exact allowlist `mathofdynamic/trace-staging-fixture/1378441300`,
  correct D1 and Queue, no Hyperdrive, six expected GitHub runtime variable
  names, and exactly the approved five Worker secret names. Wrangler was
  `4.120.1`; exact-version tail was ready and observed zero error events.
- The fixture route matrix passed: health 200; OAuth/install/setup/reconcile
  redirects were not followed; unauthenticated repository POST and recovery
  GET/POST returned 401; unsigned webhook returned 401 Invalid webhook
  signature. Post-probe D1 remained 22/22 tables empty and Queue backlog
  remained zero. Postdeployment App-state run `36560947857` again reported
  zero installations and `ABSENT_NOT_FOUND` / no configured webhook URL. The
  GitHub UI Active state was not independently verified. No rollback, webhook
  configuration/activation, App installation, OAuth completion, valid
  webhook, Queue message, D1 mutation, or staging change occurred. CF4.18F.0
  acceptance passed; controlled external activation remains a separate
  authorized phase.

### CF4.18F.1 controlled OAuth and fixture-installation preparation

- Date: 2026-09-29.
- Added a protected post-install verifier for the production GitHub App. It
  requires exactly one unsuspended, selected-only installation for
  `mathofdynamic`, mints an installation token only to enumerate repositories,
  requires the sole repository to be `mathofdynamic/trace-staging-fixture`
  (`1378441300`), and rejects any retrievable webhook URL. The original
  zero-installation preactivation verifier is unchanged.
- Added a separate protected D1 state verifier for the pre-OAuth, post-OAuth,
  and post-install checkpoints. It uses fixed read-only count/identity SQL,
  checks all 22 application tables, cross-links the expected user/workspace/
  installation/repository/audit rows, checks foreign keys, health, and Queue
  backlog, and emits no email or credential material.
- Focused contracts passed (29 tests), as did `pnpm check`, `pnpm cf:build`,
  direct strict TypeScript checking for the verifier scripts, and
  `git diff --check`. Local build verification required repairing an
  incomplete dependency link inside this isolated worktree; the original
  checkout was not modified. Protected Linux CI/E2E and workflow registration
  are pending.
- No production OAuth or App installation has been attempted. No Worker
  deployment, webhook configuration/activation, Queue operation, D1 mutation,
  or staging change occurred. The user-facing authorization sequence remains
  pending fresh protected prechecks and the same-session browser handoff.

### CF4.18F.1 preflight baseline repair

- Date: 2026-09-29. The first post-merge read-only baseline check rejected the
  active production fixture Worker because the verifier still recognized only
  an older fixture version. No OAuth or installation flow had started.
- Updated the verifier to pin the currently deployed immutable fixture Worker
  version `16055223-3a33-43a3-8d09-fafddb8abe72` and source SHA
  `eba409078774d427b7b7b52933b9f05b25761b60`. Fixture baseline validation
  now checks that source annotation, while deployment IDs remain observed
  metadata. The previous historical fixture version is no longer accepted as
  the active baseline. The immutable closed rollback baseline remains intact.
- Added regression coverage for the current fixture baseline, stale historical
  version rejection, and incorrect fixture source annotation. No production
  deployment, GitHub mutation, OAuth, App installation, Queue operation, D1
  mutation, or staging change occurred; protected baseline verification and
  the user-facing authorization sequence remain pending.

### CF4.18F.1B read-only OAuth persistence diagnostic

- Date: 2026-09-29. Added a dedicated protected manual diagnostic that prints
  all 22 production application-table counts before identity analysis, then
  reports aggregate GitHub-account counts, expected `mathofdynamic` account
  links, safe account/user/session timestamps, foreign-key violations, Queue
  backlog, and production health.
- SQL is fixed and read-only (`SELECT` plus `PRAGMA foreign_key_check`). The
  diagnostic never selects email, session tokens, OAuth credentials, account
  tokens, internal IDs, or unexpected account identities. Queue observability
  is GET-only; health is GET-only. Workflow registration and one protected
  read-only run are pending. No OAuth retry, installation, webhook change,
  Worker deployment, D1 mutation, Queue message, or staging change occurred.

### CF4.18F.1C read-only OAuth and onboarding state classification

- Date: 2026-09-29. Added an `after-onboarding` state to the protected
  production D1 verifier without changing the existing `before-oauth`,
  `after-oauth`, or `after-installation` expected-count contracts.
- The new stage requires exactly one expected GitHub OAuth user/account/session,
  an active linked session, one completed profile with valid usage/execution
  values, and the single `workspace.profile.completed` audit event linked to
  that user with `organization_id` NULL. Installation and unrelated business
  tables remain required to be empty.
- The read-only report includes safe UTC timestamps and ordering/window
  indicators. It does not select or emit email, session tokens, OAuth
  credentials, or internal row identifiers. Queue observation remains GET-only;
  D1 SQL remains limited to `SELECT` and `PRAGMA foreign_key_check`.
- Focused tests cover exact stage counts, cross-links, invalid profile/audit
  states, secret-safe output, and read-only query validation. `pnpm check`,
  `pnpm cf:build`, and `git diff --check` passed locally; Linux CI/E2E passed
  on PR #42. Workflow-only registration PR #43 merged to `main`, and its
  workflow definition is byte-identical to the feature-ref workflow.
- The single protected after-onboarding run `36599973760` passed against
  implementation SHA `fa2cca8b637656490b991544fb06cdbd2bd56c73`. It verified
  1 user, GitHub account, active session, completed onboarding profile, and
  exactly one `workspace.profile.completed` audit event linked to the same
  expected GitHub user, with `organization_id` NULL. The profile and audit
  timestamps were `2026-09-29T14:24:01Z`; user, account, and session timestamps
  were `2026-09-29T14:23:52Z`. The profile/audit occurred after OAuth rows and
  inside the observed 14:12–14:33 UTC window; timestamps alone do not prove
  causality.
- All installation/workspace tables and other unrelated application tables
  were zero, foreign-key violations were zero, Queue backlog was zero, and
  production health was 200. No OAuth retry, App installation, webhook change,
  production D1 mutation, Queue message, Worker deployment, or staging change
  occurred.

### CF4.18F.2 — consolidated production fixture activation preparation

- Date: 2026-09-30. Operations-only preparation for the already-deployed
  production/D1/fixture runtime. No Worker application code or migrations change.
- Corrected `after-installation` to preserve the accepted OAuth/session and
  completed onboarding state, with exactly two independent onboarding and
  `github.connected` audit identities. Added `after-selection` with the third
  `repositories.selection.updated` audit, active fixture repository, and selected
  installation mapping. Added `after-live-issue` with exactly one fixture-linked
  issue and processed delivery, positive attempts, no last error, and a processed
  timestamp. Remote head lookup is intentionally not required.
- Added a protected, feature-ref-only, exact-SHA webhook workflow for configure,
  bounded inspection, and one redelivery of a discovered eligible attempt. It
  reuses the exact App/sole selected fixture installation verifier before control,
  permits only the fixed production webhook URL, keeps TLS verification, and
  emits only safe delivery metadata. The default installation verifier still
  requires an unconfigured webhook; only control accepts the exact production URL.
- Added an exact-version protected tail wrapper that reuses the existing bounded
  fixture-tail harness without deployment or synthetic Queue/webhook probes.
- Focused SQL and webhook-control contracts passed (99 tests), including actual
  SQLite execution against the repository's D1 migrations and negative identity,
  selection, extra-row, endpoint, redelivery, and secret-output cases.
- `pnpm check`, `pnpm cf:build`, direct strict script type checks with the
  repository-compatible ESNext/Bundler module settings, `git diff --check`, and
  the additional tail-wrapper workflow test passed locally. Linux CI/E2E,
  workflow registration, fresh protected prechecks, and the existing-session
  installation handoff are pending. No
  production OAuth retry, installation, webhook change, issue, D1 mutation,
  Queue message, Worker deployment, staging change, or customer cutover occurred.

### Production fixture continuation — safe installation rejection evidence

- Date: 2026-10-01. The existing fixture installation verifier rejected the
  repository-selection requirement before retrieving repositories. Its previous
  failure output did not distinguish GitHub's `all` value from unavailable
  metadata, so no new installation or reconciliation was attempted.
- Added opt-in CLI evidence before restrictive installation validation: expected
  App identity, reported/list counts, safe installation IDs, account match flags,
  bounded repository-selection enums, and suspension flags. Unrelated usernames,
  arbitrary metadata, credentials, and timestamps are omitted. Unsafe or unknown
  scope still stops before an installation token is minted or repositories read.
- Regression tests cover safe output and all-repository rejection before token
  issuance. Focused/local validation and Linux CI results are recorded in the PR;
  protected evidence will be rerun only after the reviewed fix merges. No runtime,
  workflow, migration, production data, staging, or external App change is included.

### Production fixture scope-policy correction — 2026-10-01

- Accepted the owner's external all-repositories installation policy for the
  pinned unsuspended installation `166179374` and account `mathofdynamic`.
- Added trusted-snapshot filtering before both setup and reconciliation persistence;
  TRACE receives only fixture repository `1378441300` even when GitHub returns many.
- Preserved rejection before D1 delivery persistence and Queue send for nonfixture
  repository events; pinned installation identity and supported GitHub's ID-only
  repository-event installation metadata.
- Added real SQLite/Drizzle D1 persistence regression coverage, snapshot eligibility
  and filtering tests, external verifier regressions and explicit connected versus
  reconciled audit acceptance. Updated protected deployment checks to preserve the
  already accepted OAuth/onboarding state and support the reviewed existing App.
- Validation: focused suites and strict operational-script typechecks passed;
  full check, Cloudflare build and CI verification follow before merge/deployment.
- No customer cutover. Activation remains pending production deployment and owner
  browser reconciliation; no production D1 mutation has been made by this fix.

### Protected webhook delivery metadata diagnostics — 2026-10-03

- Protected configuration verified the production webhook URL, JSON/TLS settings
  and existing protected secret. Pre-issue D1 acceptance passed with the active
  fixture, preserved reconciliation/onboarding audits, no delivery rows, valid
  foreign keys, empty Queue and healthy runtime.
- Delivery inspection rejected metadata before reporting the ping. Added bounded
  validity/type/status diagnostics to the existing fail-closed verifier so the
  unexpected field can be identified without exposing raw strings, payloads or
  credentials. Regression coverage exercises transport status zero and redaction.
- No controlled fixture issue has been created; live processing proof is pending.
  Validation and CI outcomes are recorded in the focused PR before merge.

### Exact protected webhook delivery identifiers — 2026-10-03

- Protected diagnostics isolated rejection to delivery ID validation; GUID,
  timestamp, redelivery flag and HTTP status metadata were valid.
- Preserve opaque decimal IDs, including JSON int64 values, before parsing can
  round them. Discovery, detail verification and redelivery use the same exact
  string; unsafe numeric identifiers remain rejected. Workflow input accepts
  bounded 20-digit IDs without numeric conversion.
- Exclude verified HTTP 403 deliveries outside the fixture from the inspection
  and redelivery set for the approved external all-repositories installation.
  Accepted nonfixture deliveries and wrong installation identities still fail.
- Regression tests cover exact large-ID discovery/redelivery, arbitrary-string
  preservation, endpoint mismatch rejection and nonfixture exclusion. No Worker
  deployment or business-processing gate change is included.

### Bounded rejected webhook event identity — 2026-10-03

- Exact-ID inspection exposed a further event outside the authorized fixture
  issue/ping set. Added bounded event/action and validated numeric scope metadata
  to the fail-closed diagnostic; payloads and arbitrary strings remain excluded.
- No processing or redelivery eligibility changed. No issue has been created.
- Focused tests cover diagnostic scope and arbitrary metadata redaction.

### Rejected App administration delivery metadata — 2026-10-03

- Protected run `37097558979` identified `installation_repositories.added`
  with null installation/repository metadata and HTTP 403. GitHub App-level
  administration notifications do not necessarily expose those summary IDs.
- Exclude only rejected installation/installation-repositories notifications with
  null repository and either null or pinned installation metadata from the
  protected fixture inspection set. They remain ineligible for redelivery.
- Accepted administration events, wrong installation IDs, and null-scope business
  events still stop activation. The runtime gate and persistence are unchanged.

### Historical pre-secret nonfixture delivery rejection — 2026-10-03

- Protected run `37097972981` identified a historical nonfixture push for the
  pinned installation rejected with HTTP 401 before secret configuration.
- Inspection excludes HTTP 401 as well as 403 only under the same narrow
  nonfixture/administrative scope rules. Accepted nonfixture events still stop
  activation; excluded events cannot be selected for redelivery.
- Regression tests exercise both rejection statuses and wrong-installation
  rejection. No production runtime or persistence behavior changes.

### Production fixture live acceptance — 2026-10-03

- Owner browser reconciliation and active fixture selection were verified in D1.
  Installation `166179374` remains unsuspended/all-selection for mathofdynamic;
  external access spans 89 repositories, while TRACE persists only fixture
  repository `1378441300`, its installation and selected mapping.
- Protected configuration run `37096013712` verified production URL, JSON, TLS
  and existing secret. Lossless delivery-ID and narrow rejected-event inspection
  fixes were merged after full local checks and CI; final verifier has 47 tests.
- Recovered only the pre-secret 401 ping once. Verification `37098388520`
  confirmed HTTP 200; `37098391361` confirmed zero delivery rows/Queue backlog.
- Created exactly one controlled fixture issue #3 (`5686722719`). Signed issue
  delivery returned 202. D1 run `37098478158` proved one processed delivery and
  one fixture issue, valid links, no error, empty Queue and health 200.
- Requested exactly one issue redelivery (`37098549152`); `37098658864`
  confirmed the same GUID and HTTP 202. D1 `37098658849` retained exactly one
  issue/delivery, foreign-key violations 0, Queue backlog 0 and health 200.
- Recorded source/version, protected run links, lossless delivery IDs, scope
  boundaries and idempotency evidence in `DOC/production-canary.md`.
- Customer cutover remains NO; no runtime secret entered Codex Cloud, no direct
  D1 mutation or synthetic Queue probe, and no customer/staging repository change.
- Final exact-version bounded tail `37098658908` passed with zero errors.
  TRACE FIXTURE OPERATIONAL=YES; CUSTOMER CUTOVER=NO.

### Explicit owner production implementation — 2026-10-03

- Added an explicit owner mode for mathofdynamic and installation `166179374`,
  preserving closed and exact-fixture modes. Owner discovery uses trusted GitHub
  metadata; new repositories remain available/unselected, and stale access can
  revoke selection without automatic activation.
- Owner selection validates installation/account and workspace linkage. Signed
  unselected repository events are successful no-ops before delivery persistence
  or Queue send. Queue consumption rechecks current selection. Administrative
  notifications can revoke access/suspend processing but never activate or queue.
- Preserved authenticated persisted-session/browser-origin boundaries, added
  owner CLI credential checks, and required active selected recovery scope.
- Protected deployment supports owner confirmation, preserves accepted fixture
  data and pins the verified fixture rollback baseline. Added read-only trusted
  owner catalog/D1/Queue acceptance. Live owner acceptance follows CI/deployment
  and the existing authenticated browser session; customer cutover remains NO.

- Validation: focused owner/route/persistence/transition tests, full `pnpm check`,
  Cloudflare build and diff checks passed locally. Linux CI/E2E runs before merge
  and protected owner deployment. CLI now defaults to the production Worker URL.

### Owner production acceptance and main integration — 2026-10-03

- Owner implementation PR #57 passed CI/E2E `37101982334` and merged at feature
  `29a306543a54feccace5edc59b27dc37942f01e0`. Protected workflow registration
  PR #58 was merged before dispatch.
- Guarded deployment `37102353601` deployed exact reviewed source
  `72f71ff4f597c0a18abaa2eaec837ff4892266d0`, Worker
  `a118f111-0bcb-4662-b864-c8587ca29567`, deployment
  `4deb6a70-45ec-43ac-afbb-1cf3ff87464d`, at 100% owner/D1/Queue traffic.
  Preserved fixture evidence and production identities; no Hyperdrive/runtime
  secret copying, source upload, synthetic Queue probe or acceptance-only TRACE issue.
- Owner browser reconciliation/selection/open-project completed. Protected active
  acceptance `37105832530` verified approved all-selection installation `166179374`,
  91 trusted repositories, 89 available/unselected and active TRACE (`1322932802`)
  plus fixture. FK=0, Queue backlog=0, health=200. Exact-version bounded tail
  `37105850619` found zero error events.
- Normal owner CLI device authorization succeeded. Production `whoami` resolved
  the owner workspace and two active repositories; `connect` bound TRACE normally.
  Stored the scoped credential outside the checkout with owner-only permissions.
- Reviewed the feature/main delta and conflict-free merge tree. PR #59 passed full
  CI/E2E `37105971400` and merged at main
  `94daaaa33f2b94e4b569bf74f90b74f09cfd4e40`. Entire tracked tree matches the
  deployed reviewed source (`git diff --exit-code` empty), so no redeployment.
- Final main protected read-only owner acceptance `37111292984` passed after the
  owner added main alongside the existing feature branch to the production-canary
  deployment allowlist. Reverified 91 trusted repositories, 89 available, active
  TRACE/fixture, FK=0, Queue backlog=0 and health=200. Recorded current
  architecture, owner CLI path, source/merge relationship, selection/webhook policy,
  preserved canary and rollback in one final documentation update.
- FIXTURE CANARY=PASS; OWNER PRODUCTION OPERATIONAL=YES;
  PUBLIC CUSTOMER CUTOVER=NO. No remaining human action or external blocker.

### Canonical owner-production origin implementation — 2026-10-03

- Separate fixed Pages browser, production Worker backend and staging origins.
  Repoint the Pages proxy to production while retaining path/query/body/headers;
  construct its upstream URL without protocol-relative path resolution.
- Canonicalize direct Worker browser routes before OAuth/App state generation;
  retain direct health/webhook/CLI APIs and authenticated origin/session gates.
- Production manifest and callback runtime contract use Pages; direct webhook
  and CLI contracts retain the Worker URL. Staging acceptance/configuration uses
  the staging Worker independently.
- Add protected exact-main Pages inspect/deploy tooling, pin the verified owner
  rollback version, and support owner catalog/identity/session checks instead of
  obsolete fixture-only row counts. Live cutover/owner browser acceptance follows
  successful checks and implementation CI; public customer cutover remains NO.

- Validation: full local pnpm check, pnpm cf:build, 52 focused proxy/origin/transition
  tests, strict operational script typechecks and diff checks passed. Linux CI/E2E
  and live protected cutover acceptance follow the implementation PR.

### Canonical owner-production live acceptance — 2026-10-03

- PR #61 merged; serving Pages/Worker source is `22b98cf2224a31403c9ea403e34137562f7076d8`
  after clean diagnostic/bootstrap corrections. Implementation and serving-source
  CI/E2E passed. Protected Pages read preflight passed after the owner's credential
  permission update. Deployment succeeded; immediate route assertion hit propagation,
  then live production proxy health/sign-in/app checks passed before callback changes.
- Protected deployment `37123846606` passed after the owner corrected existing callback
  metadata. Worker `550a5214-4e46-4023-a330-7d042be4ea7c`, deployment
  `8672dcf2-d996-40f0-b4d5-99ae383fa98e`, serves 100% owner traffic. Pages and
  direct Worker health 200; human Worker routes redirect to Pages before OAuth state.
- Owner confirmed fresh Pages login and TRACE project loading. Protected acceptance
  `37124195211` verified owner/onboarding/workspace, fresh session, installation,
  active TRACE/fixture, 91 catalog/89 available, direct webhook configuration,
  preserved fixture proof, FK=0 and Queue=0. Exact-version bounded tail
  `37124196804` passed with error events=0; existing CLI whoami/connect passed
  against the direct Worker. Staging Worker health=200; staging was not redeployed.
- One final documentation update records current origin ownership, callback/webhook/
  CLI separation, exact release/rollback identities and honest propagation/preflight
  history. No synthetic Queue probe, extra fixture issue, copied runtime secrets,
  source upload, customer cutover or rollback. CANONICAL ORIGIN MIGRATION=PASS;
  OWNER PRODUCTION OPERATIONAL=YES; PUBLIC CUSTOMER CUTOVER=NO.

### Same-origin TRACE branding and local repository scaffold — 2026-10-03

- Store the owner's canonical transparent 256px logo unchanged under public/brand.
  Shared TraceMark now uses the same-origin asset, fixing the external image blocked
  by the existing CSP across public navigation/footer, auth screens and app shell.
  Onboarding reuses Wordmark instead of an empty legacy mark.
- Register Next.js file metadata icons: transparent 256px PNG, 180px Apple icon,
  and a 16/32/48px ICO derived from the canonical image. Document asset provenance.
- Run the real repository CLI `pnpm trace init --yes` in TRACE itself, preserving
  existing state. Scaffold README, schema-version, config and all expected folders;
  `pnpm trace validate` returns no violations. `.trace/` remains ignored local
  runtime output; no login/connect, credentials, deployment or unrelated assets changed.
- Verification: `pnpm check` passed formatting, lint, typecheck, workspace unit tests
  (including CLI tests) and optimized build. Local built-server smoke verified
  landing/sign-in logo markup, generated favicon/PNG/Apple metadata links and all
  four image routes returning 200 with correct MIME types. Asset byte identity,
  derived dimensions, scaffold structure, ignore rules and repo reference audit passed.

### Durable init fixture and branding publication — 2026-10-03

- Publish the previously verified branding commit on fix/trace-branding. Generate
  tests/fixtures/trace-project/.trace with the real CLI in an isolated trace-project
  directory; track only README, schema-version and safe deterministic config.
  Keep root runtime .trace ignored and preserve its local state. Narrow fixture
  exceptions never allow dashboard bindings, credentials or sync acknowledgements.
- Add regression tests comparing a fresh real initialization byte-for-byte to the
  committed fixture, validating schema/config, expected directories, repeatability,
  and absence of runtime/credential content. Connect now rejects missing initialization
  before credential/network access with an explicit trace init --yes instruction.
- Correct the first-use documentation sequence to include init before login/connect.
  Pin the existing verified canonical Worker version/source as a guarded owner rollback
  baseline before publishing branding through the existing protected deployment.
- Local validation passed: 13 CLI tests (3 fixture/init regressions), 31 guarded
  transition tests, pnpm check, pnpm cf:build and git diff --check. Root/runtime
  ignore checks passed. CI/E2E and protected publication follow the consolidated PR.

### Reconciled public TRACE Agent Skill — 2026-10-03

- Independently review all 13 files in the supplied candidate patch against main
  74450fd and the existing Skill history (foundation commit 6a60b7d). Evolve
  skills/trace as the single canonical public package; integrate the candidate's
  SKILL and seven progressive references here rather than importing a competing
  working-with-trace package. Preserve and correct existing workflow files.
- Retain CLI-only execution, initialization guard, explicit sync dry-run/privacy
  gate, state-based operation, two data planes, real remote-HEAD freshness and
  human/browser boundaries. Correct stale daily write flags and unsupported PR URL/
  provider-fetch claims; qualify CLI visibility of cloud facts and installation
  instructions (private 0.1.0 workspace CLI, no verified public installer).
- Confirm product gaps through source and isolated temporary Git repository tests:
  analyze without init writes a partial .trace; even analyze --dry-run creates an
  empty root; PR briefs omit a dashboard projection and are excluded from sync.
  Record these as separate product follow-ups, without changing runtime contracts
  or synthesizing projections/scaffolding. Reports/init preview without --yes;
  analyze writes by default. Rules explain/diff remain advertised but unimplemented;
  no watcher/daemon/auto/monitor/hook installer or first-class CI sync is available.
- Rework candidate drift protection around public usage, executable offline CLI
  behavior and exported schema contracts. Restrict source checks to flag literals
  (no public flag registry) and stable external error/exclusion text; no dispatch
  formatting matching. Mutation-check fake commands/subcommands/flags, versions,
  artifact types, projection fields, privacy literals and limits; enforce schema
  count/byte/payload boundaries. No production contact or credential reads.
- Public-content review strips unnecessary deployment/installation details; CLI
  is the executor, Skill is an operational guide. Existing root runtime state is
  preserved. Changes remain uncommitted; no push/PR/publication is authorized.
- Validation passed: focused CLI suite 25 tests (including 12 drift tests with
  deliberate documentation mutations and offline temporary Git lifecycle),
  pnpm check, pnpm cf:build, changed-file formatting, CLI typecheck and diff checks.
  Include README and preserved workflows in the final drift/public-content audit.
  GitHub Actions/E2E were not run; no commit, push, PR, production contact or deployment.

### Public Skill repository submission — 2026-10-03

- Owner explicitly authorized one commit, branch push and focused main PR after
  reviewing the reconciled implementation; merge remains unauthorized.
- Confirm only canonical Skill/docs/drift-test changes. Re-run focused CLI tests:
  25 passed, including 12 Skill drift checks and offline temporary Git lifecycle.
  Re-run pnpm check and pnpm cf:build: passed; git diff --check: passed.
- Preserve documented product gaps for separate bug reports; no runtime contract,
  production infrastructure, credentials or root .trace state changes. PR CI/E2E
  results will be recorded in the PR after execution; no deployment is requested.

### PR #64 review corrections — 2026-10-03

- P1: dirty-tree analysis is local exploratory output only. Every publication path
  requires empty git status --porcelain, fresh clean committed re-analysis,
  validation and privacy dry-run, with cleanliness/HEAD rechecked before sync.
  Matching HEAD after reverting edits cannot rehabilitate dirty same-HEAD output.
- P2: verify CLI does not pass modelProvider; --with-ai uses the fake/no-provider
  fixture path. Correct AI capability claims and preserve deterministic/provenance
  distinctions; no provider integration or runtime enforcement added.
- Extend public Skill policy drift checks with dirty/untracked/clean-but-stale/clean-
  regenerated cases, policy mutations, offline same-HEAD dirty/reverted behavior,
  and actual --with-ai provenance. Runtime follow-ups remain separate product issues.
- Local validation: 26 CLI tests passed (13 drift checks, including new policy
  mutations and provenance/dirty-revert behavior); pnpm check, pnpm cf:build and
  git diff --check passed. Product follow-ups #69/#70 opened without runtime fixes.
  Correction is submitted to the same PR branch; review resolution follows verified CI.
- Tighten P1 for multi-artifact sync: every eligible analysis must be known clean;
  a fresh current-HEAD artifact does not make older dirty/unverified records safe.
  Reject the whole batch and report it without artifact/policy manipulation.
  New batch case and policy mutations pass; re-run 26 focused tests, pnpm check,
  pnpm cf:build and diff checks successfully before pushing this addition.

## Standalone CLI distribution

- Bundle the real CLI and runtime dependencies into a checksummed npm-compatible GitHub release archive. Keep private workspace packages private.
- Preserve direct imports while making the installed Unix symlink and Windows shim execute the CLI.
- Add Windows/Linux fresh-prefix installation acceptance using a separate clean TRACE checkout, real initialization, analysis and schema validation. No dashboard login or runtime infrastructure changes.
- Document Node/Git prerequisites, Windows execution-policy guidance, local analysis and optional safe dashboard synchronization.
- Local validation: `pnpm check` PASS; focused CLI/Skill tests 26 PASS; `pnpm cf:build` PASS (build only); `git diff --check` PASS; installed archive initializes/analyzes/validates a fresh TRACE checkout with clean provenance and no credentials. Windows results are supplied by distribution CI, not inferred from Linux.
- Fresh Windows acceptance caught a case-sensitive executable-path comparison that suppressed npm shim execution; compare Windows paths case-insensitively while retaining POSIX semantics. Windows focused CLI/Skill tests (including DPAPI) passed before this correction.
- Review correction: published-release acceptance derives the archive and expected version from its validated checksum entry instead of hardcoding the first release filename.

## CLI release publication transport

- Cloud-side GitHub asset uploads returned HTTP 400 `Bad Content-Length` with both gh and a direct upload. Use the existing distribution workflow to publish from GitHub's runner after the exact archive passes both Windows and Linux acceptance.
- Publication is manual, main-only, and has contents-write permission only on its dedicated job. Ordinary PR/main checks and existing-release verification retain read permission. Refuse to overwrite published releases; allow resuming the empty draft left by the failed upload.
- This publishes GitHub CLI assets only; no production/staging runtime workflow or credential configuration changes.
- Publication review: serialize all CLI publishers without canceling a running upload; verify existing tags resolve to the tested source commit and create missing tags explicitly. Never silently retarget a release.

## Issue #69 — analysis commit attribution

- Record clean/dirty analysis inputs as a typed check evidence entry in the existing artifact schema, with Git branch/HEAD checks before and after analysis. Persist dirty/unstable input status and mark its artifact local-only so reverting changes cannot rehabilitate it (and older clients also refuse its policy).
- Filter analyses by current branch, commit and recorded clean inputs for both dry-run and real sync. Retain historical files, exclude legacy/unverified input, and reject dirty/stale Git context before manifest creation. Expose manifest Git attribution in connected dry-run.
- Preserve source/snippet privacy gates and schema/protocol compatibility. Update Skill/runtime guidance and regressions using real Git repositories and real CLI initialization/analysis; no production contact, deployment or direct database changes.
- Local validation: 38 focused CLI/Skill tests PASS (12 attribution regressions), `pnpm check` PASS, `pnpm cf:build` PASS (build only), `git diff --check` PASS. Regression cases cover real Git histories, same-commit branch changes, tracked/staged/untracked dirty input and reverts, HEAD advancement, legacy provenance, privacy exclusions, mixed real-sync payloads, and unborn repositories.
- CI correction: preserve detached checkout local-only dry-run compatibility while explicitly refusing connected authoritative sync without a named branch. Windows Git-heavy CLI tests use a bounded 15-second timeout instead of 5 seconds; no assertions or checks skipped.
- Review correction: explicitly include all untracked input and dirty submodules in Git status, rather than trusting user/repository status configuration. Add a regression for `status.showUntrackedFiles=no`.
- Final focused validation: 40 tests PASS, including 14 attribution regressions; `pnpm check` PASS after the review and CI compatibility corrections.

## CLI 0.1.1 release

- Release the issue #69 analysis attribution fix as CLI 0.1.1. Update the package, executable version, sync manifest client version and current installation/Skill guidance together; artifact schema and sync protocol remain 0.1.
- Use the existing checksummed distribution workflow and fresh Windows/Linux acceptance before publishing. No Worker, Pages, database, queue or credential configuration changes.
- Local validation: 40 focused CLI/Skill tests PASS; `pnpm check` PASS; `pnpm cf:build` PASS (build only); `git diff --check` PASS. Release publication and fresh Windows/Linux acceptance are verified by the existing distribution workflow.

## Period engineering reports

- Replace daily/weekly working-tree summaries with committed calendar-period aggregation, verified optional GitHub PR/release/default-HEAD metadata, local package version transitions and privacy-filtered TRACE records. Missing/partial sources never imply zero or complete lifecycle coverage.
- Add a strict portable engineering document in existing evidence metadata, preserving schema/protocol and database compatibility. Guard dirty/unstable input and stale branch/HEAD publication; preserve canonical creation timestamps on explicit regeneration.
- Render the report document with linked human evidence, source coverage and readable period labels. Move raw artifact/front matter/commit hashes to Verification & Provenance; keep legacy reports readable and remove raw library expansion. No production contact, deployment, infrastructure or credential changes.
- Add real Git/CLI regressions, schema/reader tests and browser navigation/provenance checks.
- Validation: 50 CLI/Skill tests PASS; 4 report contract/reader tests PASS; `pnpm check` PASS (web: 476 passed, 6 existing bridge tests skipped); `pnpm cf:build` PASS (build only); `git diff --check` PASS. Standard local web build and all 19 Chromium E2E tests PASS, including real CLI report generation, readable/provenance navigation and mobile overflow checks. Desktop/mobile screenshots inspected.
- Browser environment correction: the container's default font configuration rendered even plain text with zero-height bounds. A workspace-only DejaVu font configuration restored Chromium rendering; no repository font/runtime change was needed. Root `.trace/` remains ignored and untracked. GitHub metadata was previewed read-only; no TRACE production API was contacted.
- Shipping review: tie changed-file evidence to the commits that actually changed each path, deduplicate merge-parent manifest paths, and keep version totals unavailable when Git history cannot be verified. Clear incomplete GitHub inventories. Refresh guidance explicitly regenerates the selected report before dry-run/sync, preserving its period and timezone. Focused CLI coverage is now 52 tests.
- Final pre-submission rerun: 52 CLI/Skill tests, 4 report contract/rendering tests, `pnpm check`, `pnpm cf:build`, standard web build, all 19 E2E tests, and `git diff --check` PASS after the review corrections. No production runtime changes during implementation validation.
- PR #75 review: bound the area summary before schema validation without changing verified totals; enforce the runtime's local repository identity even without a recognized GitHub origin; search validated engineering sections in the reports library. Add wide-monorepo/foreign-local-record regressions and exercise structured-content search in the real CLI browser test. Validation: 54 CLI/Skill tests, 4 reader/contract tests, `pnpm check`, `pnpm cf:build`, standard web build, 19 E2E tests and `git diff --check` PASS.

## CLI 0.2.0 release

- Release the merged period engineering reports as CLI 0.2.0. Align package, executable, sync client and generator versions with installation/Skill guidance and release notes. Artifact schema and sync protocol remain 0.1; no migration or infrastructure configuration change.
- Extend the existing checksummed fresh installation acceptance to generate and validate real daily/weekly reports, verify clean provenance and confirm safe local sync eligibility on Windows/Linux. Preserve verification support for older published archives using version-aware report acceptance. No credentials or production contact in distribution testing.
- Local validation: `pnpm check` PASS (54 CLI/Skill tests, 4 report contract/reader tests), `pnpm cf:build` PASS (build only), `pnpm cli:pack` PASS, checksum-verified fresh Linux installation/analysis/daily/weekly/schema/safe-sync-plan acceptance PASS, `git diff --check` PASS. Publication remains gated by the existing workflow's Windows/Linux exact-source acceptance.

## Protected rollback baseline inspection

- Enable the existing protected read-only baseline workflow on main. Independently inspect an exact reviewed owner deployment using the existing after-transition verifier, pinned predecessor, production bindings, App identity, secret-name contract, Queue and owner D1 checks. Require the candidate source to belong to reviewed main history; reject split traffic, unexpected resources and mismatched identity/source.
- Inspection does not register a candidate or relax the before/rollback allowlist. The next registration is conditional on fresh successful protected verification and original deployment evidence. No deployment, credentials, D1 writes or Queue sends in this change.
- Regression coverage verifies exact candidate inspection, no registry promotion, read-only requests and rejection of wrong source/version/mode/traffic/resources. Local validation: 50 focused baseline/owner tests PASS; `pnpm check` PASS (54 CLI tests, 485 web tests with six existing skips); `pnpm cf:build` PASS; `git diff --check` PASS.

- PR #77 review correction: require ASSETS, the complete required binding set, OpenNext minimal mode and all four disabled safety flags; allowed names alone do not establish a safe rollback contract. Add missing/enabled flag and missing assets regressions. Final local validation: 61 focused tests, `pnpm check` (496 web tests passed, six existing skips), `pnpm cf:build`, and `git diff --check` PASS.

## Read-only owner catalog drift diagnostics

- Protected baseline inspection failed again after owner access refresh (run 37418780998). Preserve the strict count/identity guard while adding counts-only diagnostics to distinguish missing current repositories from retained inactive/disconnected historical rows and unsafe identities. No names, credentials or session data are emitted.
- Include the existing disconnected marker in the read-only SELECT; no schema or persistence changes. Add regressions proving count drift remains rejected and diagnostics do not expose repository names. No baseline is registered, no deploy/D1 write/Queue send is introduced.
- Local validation: 62 focused production checks, `pnpm check`, and `git diff --check` PASS. Operational diagnostics only; the Worker application/bundle, strict guard predicates and runtime state are unchanged.
- PR #78 review correction: current-identity diagnostics compare the exact trusted GitHub name and selection/state boundary, not just the owner prefix. Add same-owner name mismatch and unrelated-current activation regressions; strict rejection predicates remain unchanged.
- Corrected validation: 63 focused tests, `pnpm check` (498 web tests passed; six existing skips), and `git diff --check` PASS.

## Private reconciliation completeness diagnosis

- A successful GitHub reconciliation callback still leaves one current repository absent (trusted catalog 92, stored 91). Add read-only missing-ID fingerprints and synchronization timestamps so protected verification can identify the exact missing record internally without exposing private names or raw IDs.
- Preserve strict count rejection and all rollback guards. No runtime persistence, deployment, credentials or production state changes. Add a 92-repository diagnostic regression. Local validation: 62 focused baseline/owner tests, `pnpm check`, and `git diff --check` PASS; application bundle unchanged.

## Encrypted reconciliation diagnostic correction

- PR #79 review correctly identified that public hashes of low-entropy numeric repository IDs can be guessed. No protected production run used those diagnostics. Replace them with hybrid RSA-OAEP-SHA256/AES-256-GCM encryption to an optional caller-owned public key; the private key remains outside Actions and TRACE. No IDs are emitted when no public key is supplied.
- The existing protected read-only inspection accepts only a public encryption key as a dispatch input. Production credentials and runtime configuration remain unchanged. Regression coverage decrypts the synthetic missing ID internally while asserting logs omit names and raw IDs. Count and baseline guards remain strict.
- Validation: `pnpm check` PASS; 66 focused production guard/workflow tests PASS; `git diff --check` PASS. No production diagnostic was executed before the encryption correction.

## GitHub reconciliation completeness

- Traced refresh authorization, trusted installation enumeration, snapshot scoping, repository/access upserts and the success redirect. The original enumeration ignored `total_count`, silently discarded malformed records and terminated based on filtered length; D1 wrote repository/access rows independently and performed no final completeness check. These gaps could accept a partial catalog. The original incident's payload was not retained, so its exact enumeration/persistence failure is not yet asserted.
- Independent protected inspections 37423649864 and 37423807019 now pass without production writes or guard relaxation, confirming the expected immutable owner Worker and 92 trusted/stored repositories (90 available, TRACE and fixture active). Preserve that evidence; do not claim the code correction caused this recovery.
- Fetch trusted GitHub metadata without caching; validate stable reported totals, raw pages, each repository identity and duplicates before persistence. Commit D1 repository/access updates in one atomic batch, retain explicit selection and verify every expected row/access/tenant/name before recording reconciliation success. PostgreSQL catalog writes and verification use its existing transaction API. Bound removed-ID updates without exceeding D1 parameter limits.
- Add 92/102-repository, archived/private/fork, malformed/missing/duplicate/unstable enumeration, final-upsert rollback, postcondition and failure-redirect regressions. Optional protected diagnostic output encrypts current row IDs and creation/synchronization timestamps to the caller's public key so the formerly missing row can be identified internally without private names in logs.
- Focused validation: 18 GitHub tests and 79 web callback/persistence/production guard tests PASS. `pnpm check`, `pnpm cf:build`, real Miniflare D1 reconciliation checks, and `git diff --check` PASS.
- PR #81 review correction: include the installation upsert/state change in the same D1 transaction as the full catalog. Preselect the existing immutable installation ID (or a fresh UUID); reject an installation-creation race rather than declaring success for an incorrect planned identity. Extend final-upsert rollback coverage with a previously suspended installation and selected repository, proving failed reconciliation cannot resume webhook authorization.
- Corrected review validation: suspended-installation rollback and inactive webhook authorization regression PASS; real Miniflare D1 reconciliation checks, `pnpm check`, `pnpm cf:build`, and `git diff --check` PASS.

## Verified production rollback baseline registration

- Independently verified immutable Worker `a30ba0d6-c4e6-42a7-b9fd-cf6a8eb8d08e`, source `74450fd7684b6974e6deb8bb407f1fd670e5cecf`, owner mode, single 100% traffic, canonical Pages origin, production D1/Queue, App/runtime identity, complete binding inventory and exact secret-name contract. Original reviewed deployment: PR #63/canary 37126079125; fresh full verification: protected inspection 37426388514 after reconciliation PR #81. Register only this exact verified version/source/mode; unknown versions remain rejected.
- Encrypted read-only evidence uniquely identifies the formerly missing repository internally. Its row was inserted by normal refresh at 06:06:53 UTC after the failed read at 05:47:33 UTC. The latest callback completed; the earlier reported count was stale pre-refresh evidence. No private names or raw IDs are disclosed. Current trusted/stored catalog is 92/92, with 90 available and only TRACE/fixture active. The merged defensive completeness/atomicity corrections address independently verified contract gaps.
- Use the immutable reviewed workflow-ref verifier for before/after/rollback while building and deploying the exact requested application source. Require verifier SHA equality, source ancestry, and unchanged application HEAD. This prevents deploying an older reviewed release with its stale rollback registry; safeguards are retained and complete resource checks also apply to guarded transitions.
- Regression coverage accepts the exact newly verified baseline and rejects unknown version, wrong source, mode, D1, Queue, assets or feature flags. Validation: 74 focused production guard/workflow tests, `pnpm check`, `pnpm cf:build`, and `git diff --check` PASS.

## Verified CLI 0.2.0 deployment and reconciliation cutover baseline

- Protected canary 37428305647 successfully deployed the explicitly requested release commit `886fe6976cdbb67192f74a4f32aa621b08be4f65` to Worker version `b7c49d29-d0c7-49a6-9228-f5e7425e2873`, deployment `7dc501aa-9dfe-4422-81ef-a36cef137223`, at 100% owner traffic. Before/after identity, D1/Queue, secret names, routes and bounded tail passed; zero error events and no unexpected application side effects.
- Independently reverified that exact active immutable release version/source with protected inspection 37429036662 before registering it as rollback target for the reviewed reconciliation runtime fix (PR #81). Preserve all strict source/mode/resource/count guards; no deployment or runtime mutation in this registration.
- Install the checksum-verified published CLI 0.2.0 package via npm into a workspace prefix and verify all installed package files against the release archive; retain existing owner CLI configuration. Fresh report generation/sync follows the final protected reconciliation deployment.
- Regression validation: 75 focused production transition/workflow/owner tests, `pnpm check`, `pnpm cf:build`, and `git diff --check` PASS. Unknown versions and mismatched source annotations remain rejected.

## Production refresh resource-limit incident diagnostics

- Investigate Ray `a46324dd8dcdb51e` at 2026-10-06 08:02:28 UTC using retained Workers observability, not a new owner callback. Add a protected main-only read-only query bounded to the exact Worker and two-minute incident window. Emit only sanitized invocation outcome, CPU/wall time, Ray/request identity, immutable Worker version and classified resource errors; never emit callback parameters, headers, credentials or private repository names.
- Keep production limits, rollback/catalog guards and runtime untouched while obtaining evidence. Tests verify query bounds, redaction and explicit permission-denial reporting.
- Validation: three focused diagnostic tests, web type checking, `pnpm check` and `git diff --check` PASS. Protected historical evidence remains pending workflow registration; no cause inferred from the generic 1102 page.
- Review correction: classify recorded `exceededCpu`/`exceededMemory` directly even without optional error text; reserve subrequest classification for explicit subrequest errors. Six focused regressions pass. Continue to a bounded Worker-window query if exact-Ray logs lack CPU metrics.

## Verified refresh CPU incident evidence and rollback identity

- Protected retained-log query 37456678882 identified exact Ray `a46324dd8dcdb51e`, request ID `61ea581dd5bbea3c863d9a4c85de210f`, at 08:02:28.089 UTC: platform outcome `exceededCpu`, CPU 16 ms, wall time 21 ms, version `c13269d2-4850-47f8-9773-d36f68019c79`. Do not attribute the failure to reconciliation SQL without locating its exact route. Expand only fixed TRACE GitHub route names in sanitized diagnostics; query values remain omitted.
- Protected independent post-incident inspection 37456065189 fully verified the current version/source `4cdd4161e17f1862594356b357e9319fb4847199`, 100% owner traffic, complete owner catalog, bindings, secret names and Queue0. Original guarded deployment 37431325494 and prior independent inspection 37432094907 passed. Pin this exact verified rollback target before an eventual reviewed runtime fix; unknown version/source/mode/resource guards remain intact.
- Validation: 83 focused diagnostic/transition/owner/workflow tests, `pnpm check` and `git diff --check` PASS. No production deployment or limit change in this operational registration.

## Private invocation pathname evidence

- The exact-Ray record remains outside the fixed route allowlist; do not claim the reconciliation batch caused this request. Extend the read-only diagnostic with optional RSA-OAEP/AES-GCM encrypted pathname evidence using the existing reviewed encryption implementation. Only the caller-owned public key reaches Actions; the private key stays local. Strip query and fragment values before encryption and retain the existing redacted public summary. No runtime or production changes.
- Prefer the actual Worker request URL over derived metadata when identifying the invocation path. Nine focused tests, web type checking, `pnpm check` and `git diff --check` PASS.

## Bounded dashboard and GitHub refresh CPU work

- Exact protected invocation evidence (37458953986, Ray `a46324dd8dcdb51e`, 08:02:28.089 UTC) confirms `exceededCpu`, CPU 16 ms / wall 21 ms on a repository-detail route, not the GitHub reconciliation callback. Exact dynamic pathname remains encrypted/private. No D1 or memory error was recorded; memory allocation metrics are not supplied. Do not attribute this Ray to the installation batch.
- The authenticated layout and page separately loaded full dashboard state and parsed every synced artifact as YAML, including the real 136 KB weekly report. Local profiling of the real generated reports measured approximately 10–44 ms per YAML read; schema-validated persisted JSON metadata reads take approximately 0.7–2.9 ms in the same local harness. These are local measurements, not Cloudflare invocation metrics. Read the same report contract from metadata already validated/persisted by sync; preserve all strict schema/period/type/link checks and original canonical content for provenance. Deduplicate the authenticated summary within the React server request, never across users.
- Independently address the requested reconciliation scaling: a native D1 transaction uses three fixed installation/repository/access statements (five including owner removal reconciliation), with JSON as bound data. No per-repository Drizzle query compilation, unbounded parameter list or intermediate commits. Preserve installation ownership/identity postconditions, full catalog completeness, explicit selection, stale-access removal, audit-after-verification and rollback on final-row failure. PostgreSQL remains transactional; no limit/resource/credential changes.
- Synthetic regression and real Miniflare D1 load coverage: 92, 102 and 500 repositories, five atomic statements, bounded prepare/parameter budgets, full rollback of installation and catalog, current selection preserved, removed access disabled without deleting historical records. Metadata reader parity, invalid/duplicate/mismatched/unsafe document rejection and bounded 100-item report coverage remain strict.
- Validation: 37 focused callback/session/report/catalog tests; real Miniflare D1 92/102/500 load checks; `pnpm check`; all 19 browser E2E tests; `pnpm cf:build`; and `git diff --check` PASS. The first E2E attempt found the stopped disposable PostgreSQL service; restarting it restored all tests. No production deployment or limits changed during local validation. Root `.trace/` remains ignored.

## Issues #65 / #66 — initialization and filesystem-free previews

- Reproduced both reported bugs before changing implementation: uninitialized normal/dry-run analysis succeeded; the shared artifact writer eagerly created its root even for previews and invalid content. New focused tests failed in four cases on the previous implementation.
- Analysis, period reports and explicit PR artifact writes now check the two initialization markers before analysis/persistence. PR previews remain usable without initialization. The shared writer checks paths, symlinks and schema/Markdown before creating directories only immediately before an authorized atomic write; missing roots are valid during previews. Root and nested symlink writes remain rejected.
- Audited init, reports, PR generation, sync previews, validation/status/doctor, artifact helpers and optional analysis caching. Init writes only with explicit confirmation; credentials/binding/acknowledgement writers remain restricted to their existing authorized paths; CLI analysis does not enable the optional filesystem cache. No auth, schema/protocol, sync privacy, dirty/stale attribution, production infrastructure or #67 changes.
- Regression coverage: missing/partial initialization, repeated artifact/CLI previews, failed validation, rejected unsafe content, symlink safety, existing initialized previews and normal artifact writes. Updated canonical Skill guidance and drift coverage to describe the corrected behavior.
- Validation: 70 focused CLI/schema tests PASS, including attribution, period reports and Skill drift; `pnpm check` PASS (format, lint, types, workspace tests and production build); `git diff --check` PASS. All acceptance fixtures are temporary/offline repositories; root runtime `.trace/` remains ignored. No production contact or deployment.
- PR review identified an ancestor-symlink regression in the new lexical path walk. Reproduced it with two failing preview/write tests, then restored rejection by checking every existing path component from the filesystem root before any directory creation. Missing roots remain filesystem-free during previews; outside targets remain untouched.
- Review-fix validation: 72 focused CLI/schema tests, full `pnpm check` and `git diff --check` PASS. Preview and real-write attempts through a symlinked ancestor are rejected without creating an outside root.
- Follow-up review: artifact writes now receive an explicit existing `repositoryRoot` trust boundary. Canonicalize aliases above that boundary; reject escapes and all symlinks inside it before writing canonical targets. Updated every CLI/schema caller and added aliased-repository preview/write acceptance plus escape rejection. Initialization checks require a real `.trace` directory and two regular marker files; directory/junction markers and linked TRACE roots fail before artifact generation. Artifact schemas and sync protocol remain unchanged.
- Final boundary/marker validation: all 76 focused CLI/schema tests, full `pnpm check` and `git diff --check` PASS, including aliased workspace compatibility, inside-boundary link/escape rejection and malformed marker/root rejection.

## Issue #67 — source-free PR brief synchronization

- Reproduced the reported exclusion in a fresh initialized, clean temporary Git repository: `trace pr 7 --write --yes` produced no dashboard projection. The original implementation failed the new eligibility test.
- Add an optional strict `dashboard.pull_request` contract without changing schema/protocol version 0.1. The CLI records the caller-supplied PR number, repository identity, observed working-tree change/finding counts, branch/HEAD and clean-input stability proof. It does not fetch GitHub PR metadata: title, state, PR-wide change totals and decisions are explicitly unavailable, rather than fabricated. Projected Markdown is canonical and source-free; arbitrary bodies, source/file evidence, unknown fields and unsafe metadata are rejected.
- Snapshot before and after generation; dirty/unstable briefs remain local-only even after reverting edits. Current clean branch/HEAD and repository identity are enforced by CLI selection and the PostgreSQL/D1 upload policy. Legacy briefs without a projection remain excluded until regenerated. Source code/snippet flags remain literal false; existing analysis/report attribution gates are unchanged.
- Render validated synchronized briefs in the existing Changes surface as distinct local drafts, with no invented GitHub URL, author or remote PR status. Both dashboard backends consume the same strict projection. Update canonical Skill references and drift tests to describe the new contract.
- Focused coverage includes fresh-repository reproduction, source/credential sentinels, canonical body rejection, malformed projections, historical branch/commit, dirty/reverted/unstable input, repository mismatch, mixed analysis/report/PR batches, and captured sync manifest/upload privacy. Real Miniflare D1 staging rejects stale briefs without upload persistence and completes/renders a current brief. Compiled CLI distribution acceptance and the browser report journey also exercise real PR artifact generation.
- Validation: 86 focused CLI/schema/dashboard tests, full `pnpm check` (format, lint, types, workspace tests and build), real Miniflare D1 parity, all 19 browser E2E tests, `pnpm cf:build`, installed packaged CLI acceptance in a fresh clean clone, and `git diff --check` PASS. The browser fixture initially omitted required persistence fields; corrected the synthetic setup before the passing run. Root runtime `.trace/` remains ignored; no production contact, deployment, #68 or #70 work.
- Candidate Linux/Windows distribution acceptance requires a projected eligible PR brief. Explicit historical-release verification retains compatibility with archives published before this fix; publication/deployment permissions and workflows are otherwise unchanged.
- Initial PR quality CI passed; both installed-CLI jobs exposed the same detached Actions checkout assumption. Keep the runtime attribution guard: give only the disposable acceptance checkout a named branch at its unchanged commit, and add a regression proving detached PR briefs remain local-only. All 87 focused tests, full `pnpm check`, and installed CLI acceptance starting from detached HEAD PASS locally after this test-harness correction.
- Resolved three substantive review findings: explicit `--write --yes` now safely regenerates the generated per-PR snapshot (matching analysis/report overwrite semantics), dry-runs preserve existing bytes, branch validation follows Git ref constraints while retaining privacy checks, and local brief drawers show unavailable base information instead of defaulting to `main`. Regression coverage includes legacy and dirty regeneration, repeated previews, valid punctuation/Unicode branches, invalid refs, and the actual drawer's unavailable base.
- Review-fix validation: 94 focused tests, full `pnpm check`, real D1 parity, all 19 browser E2E tests, rebuilt `pnpm cf:build` and packaged candidate PASS. Production remains untouched.
- Completed follow-up review corrections: positional PR parsing excludes numeric Git option values; projected commit references must match the exact input HEAD; lifecycle guidance and drift tests describe eligible clean briefs; safe local repository names support spaces, punctuation and Unicode while GitHub identity rules stay strict. Repository display text is escaped in the canonical document, and the producer marker is restricted to a CLI version rather than arbitrary metadata text. Finding totals are labeled observed findings without inventing classification.
- Windows CI timed out in one integration case repeating Git planning three times and then hit a cleanup lock. Split binding validation into its own focused case and remove redundant planning; keep every privacy/identity assertion and existing timeout/runtime limits.
- Final local validation: all 102 focused CLI/schema/dashboard tests, full `pnpm check`, real Miniflare D1 parity, all 19 browser E2E tests, `pnpm cf:build`, packaged candidate build and `git diff --check` PASS. No production contact/deployment or unrelated issue work.

- Latest review corrections: persisted PR briefs explicitly require a positive number across canonical Skill guidance; numberless previews remain read-only. Both dashboard backends combine, sort and cap remote PR/local-brief Changes to the newest 12. Valid long Git refs retain their exact value through projection and manifest while existing transport-size/privacy limits remain enforced. Drawer commands now use the documented `trace pr <number>` invocation. Regression tests cover numberless writes/previews, mixed-source ordering and a real 301-character Git branch.
- Latest review-fix validation: 105 focused tests, full `pnpm check`, all 19 browser E2E tests, real Miniflare D1 parity, `pnpm cf:build`, candidate CLI packaging and `git diff --check` PASS. No production contact or deployment; normal root `.trace/` remains ignored.
- Final review reproduced another valid Git branch edge (`@`), now accepted while `@{` remains rejected. Canonical troubleshooting now documents explicit safe per-PR snapshot regeneration and distinguishes period-report revisions from generic overwrite refusal. Added the real Git branch to generation/manifest regression coverage.
- Final edge-case validation: 106 focused tests, full `pnpm check`, `pnpm cf:build` and `git diff --check` PASS. Both Linux and Windows acceptance plus quality/browser CI passed on the preceding review revision; fresh exact-head CI remains required before merge.
- Review closed a server reuse bypass: each new operation now requires PR briefs to pass upload validation against its immutable manifest, including resumed negotiation; completion cannot fall back to prior PR rows. Other artifact reuse and completed-operation idempotency remain unchanged. D1 regressions cover changed commit/branch, missing upload, resumed negotiation and rejected contradictory upload. Privacy scanning retains credential/markup/path rejection for repository names while avoiding code-keyword false positives in typed identity fields; real local `class action` and `import map` checkouts generate valid briefs.
- Reuse/privacy review-fix validation: 108 focused tests, real Miniflare D1 parity (including reused-brief attribution regressions), full `pnpm check`, `pnpm cf:build` and `git diff --check` PASS. No production contact or deployment.
- Reproduced a collected-input attribution race with three failing dirty/branch/commit cases while outer snapshots remain unchanged. PR stability now also requires the collected change set working-tree state, branch and HEAD to match the initial snapshot, following existing analysis attribution checks. Transient mismatched input stays local-only and is excluded from sync.
- Collected-input review-fix validation: 111 focused tests, full `pnpm check`, `pnpm cf:build` and `git diff --check` PASS. Dirty/stale/privacy/schema safeguards remain unchanged; no production contact or deployment.
- Contract review corrections: local/non-GitHub identities generate valid local-only briefs and remain excluded even if manually marked authoritative; regeneration with a matching GitHub identity restores eligibility. Generic legacy schema-0.1 dashboard briefs remain parseable/valid, but require regeneration before PR synchronization. New regressions cover both contracts; offline/disposable acceptance fixtures now declare the intended GitHub identity without fetching or authenticating.
- Identity/legacy review-fix validation: 113 focused tests, real Miniflare D1 parity, full `pnpm check`, `pnpm cf:build` and `git diff --check` PASS. Normal root `.trace/` remains ignored; no production contact or deployment.
- Final Git-ref review: typed branch identities no longer run content/snippet token detection (e.g. valid `feature/a=>b`); Git ref syntax, controls and credential checks remain enforced. Regression validates code-like refs through full artifact serialization/parsing, rejects credential-bearing refs, and creates/generates from the real branch where the filesystem supports its ref filename. Content fields retain strict source/markup detection.
- Typed-ref review-fix validation: 114 focused tests, full `pnpm check`, `pnpm cf:build` and `git diff --check` PASS. Credential-bearing branch identities remain rejected; no production contact or deployment.
- Aligned typed-ref eligibility with unchanged server content guards: literal script/fence markers in otherwise valid branch identities produce local-only briefs and remain excluded even if manually marked authoritative. Ordinary code-like Git refs remain supported. Regression covers full artifact round-trip, shared attribution rejection, real branch generation/dry-run and manual-policy exclusion without weakening upload filtering.
- Ref/upload policy alignment validation: 115 focused tests, full `pnpm check`, `pnpm cf:build` and `git diff --check` PASS. Existing server content filtering is unchanged; no production contact or deployment.
- Final local-identity review correction: repository identity fields no longer classify arrow/diff tokens as source text. Credentials, controls, path separators and unsafe opening markup remain rejected; canonical repository display escapes closing angle brackets. Regression covers typed identities on every platform and real local-only generation for supported filesystem basenames. Content fields retain source-token detection.
- Final local-name review validation: 118 focused tests, full `pnpm check`, `pnpm cf:build` and `git diff --check` PASS. Repository names containing arrow/diff tokens remain local-only, while credential/markup/path protections and source-free content checks remain enforced. No production contact or deployment.

## Issue #68 — truthful rules CLI contract

- Reproduced drift with five focused failures: rules help/unsupported usage advertised absent subcommands, while all four implemented commands already passed. One canonical usage string now lists list/effective/validate/test; explicit top-level/rules help succeeds without repository access or persistence, and unsupported rules commands retain exit 2 with truthful usage. Existing command behavior remains unchanged.
- Audited CLI, canonical Skill/references, README, planning examples, drift tests, installed CLI acceptance and dashboard command guidance. Removed unsupported advertising, including the displayed/copied dashboard command; no dashboard data/evaluation behavior changed. Documented that current rules commands use only the built-in baseline. No schema, sync, privacy, filesystem/attribution, production infrastructure or #70 changes.
- Regression tests cover public help, unsupported commands, all implemented commands, default list, filesystem-free operation, canonical documentation consistency and installed candidate acceptance. Explicit historical-release verification retains compatibility with older help while still testing the four implemented commands.
- Validation: 112 focused CLI tests (including rules and Skill drift), full `pnpm check` (format, lint, types, workspace tests and build), candidate CLI packaging and `git diff --check` PASS. Historical negative references remain only in regression tests and implementation history; public command advertising is removed. Normal root `.trace/` remains ignored.

## Issue #70 — explicitly configured real AI metadata review

- Reproduced unconfigured `analyze --with-ai` returning success with fake provenance and writing an artifact. Removed implicit fake selection from the shared engine. Explicit fake providers remain injected unit-test fixtures only.
- Reused the existing provider-neutral/OpenAI-compatible architecture without a vendor choice or new dependency. CLI requires explicit HTTPS endpoint, model, environment-only credential and metadata-only consent. Only aggregate counts, working-tree state and opaque evidence IDs/kinds go directly to the provider; no source/diffs/paths/symbols/commit messages/repository identity. PR/report/other commands reject the AI flag instead of ignoring it or returning fixtures.
- Hardened bounded request/response handling, timeout abort, redirect refusal, static secret-safe error mapping and structured source-free response validation. No automatic CLI retries or fake fallback. Validate citations against supplied IDs before persistence. Preserve existing artifacts on failure and existing clean/current/transient input attribution.
- Provenance records enabled/disabled, adapter/requested model, endpoint fingerprint, metadata scope, engine/parser versions and start/completion timestamps. Separate provider source flag and Cloud source/snippet flags remain false. Only validated plain-text semantic summary may enter the existing artifact/projection; prompts/raw envelopes/credentials never do. Artifact/schema/protocol version unchanged.
- Updated help, canonical Skill/safety/troubleshooting/provenance docs and CLI README. Installed candidate acceptance sanitizes AI configuration, verifies missing-provider error before writes and deterministic default. Normal CI uses mocked provider contracts only; no live paid-provider acceptance or production contact is claimed.
- Local validation: 148 focused analysis/model/CLI tests (including privacy/provenance, encoded credential echoes, timeout/body abort, finite retry limits, malformed/unsafe output and dirty/changing-HEAD attribution), full `pnpm check`, `pnpm cf:build` (build only), candidate CLI packaging and `git diff --check` PASS. No live API calls, provider credentials or production resources were used.
- PR review found a gap in the plain-text validator: provider headings, links and controls could reach artifact Markdown. Tightened semantic text to a restricted single-line prose contract, rejecting markup/URLs/paths/controls and common source snippets in every semantic text field. Added malformed-output-before-write and multilingual prose regressions.
- Review-fix validation: 163 focused tests, full `pnpm check`, `pnpm cf:build`, candidate packaging and `git diff --check` PASS. Headings/emphasis, URLs/paths, controls, lists and common source snippets are rejected before artifact writes; bounded multilingual prose remains accepted. No live provider or production contact.

## CLI 0.3.0 release preparation

- Bump the CLI package, executable, artifact producer and sync-client version to 0.3.0 while preserving schema/protocol 0.1 and historical 0.2.0 notes. Update installation and canonical Skill guidance.
- Add versioned release notes for #65–#70 and retain the existing checksum-verified Windows/Linux GitHub release workflow; publish the focused notes instead of the whole README. No npm or infrastructure deployment.
- Published 0.3+ installation acceptance now requires the current rules, PR-brief and AI contracts; historical archive verification keeps compatibility with 0.1/0.2.
- Validation: 132 focused CLI tests, 24 model/provider tests, 7 analysis tests, full `pnpm check` (format/lint/types/workspace tests/build), exact candidate packaging, fresh Linux installation with real init/validate/analyze/daily/weekly/PR planning and privacy false/false, and `git diff --check` PASS. Package contains only its JS bundle, manifest, README and third-party notices; no install scripts, native addons, credentials or runtime state. Windows and required PR CI remain pending actual GitHub results.

- Comparing the local and CI candidate revealed identical file bytes but differing tar modes (local restrictive umask: 0600; CI: 0644). Normalize staged documentation/manifest modes to 0644 while retaining executable 0755, so exact source builds produce matching release checksums.

## Telegram agent bridge — step 1 (2026-12-30)

- New product direction from the owner: a team sends work from Telegram topics to agent threads on its own server and gets results back in the same topic. This supersedes the phase order for this work. The old interface will be replaced in a later step; nothing was removed yet.
- Added `packages/trace-bridge` (contract), `apps/relay` (Cloudflare Worker and Durable Object) and `apps/runner` (outgoing connection to T3). Existing apps and packages are unchanged.
- Owner decisions: everyone in a paired group may send work, every message is a task, one topic is one thread with a first-in-first-out queue, normal work ships by itself, risky work needs a confirmation in the topic, Persian and English.
- The agent stops before shipping. The runner decides from the real changed files plus the agent's own rating; unreadable changes or a missing result block never ship by themselves. T3 threads have full access, so this is an instruction and not a technical lock.
- Validation: 47 new unit tests, lint, format, types, all workspace unit tests and all 18 builds PASS. Three CLI tests exceeded their 5 s limit while the machine was overloaded and PASS when run alone (132/132).
- Local acceptance with the real Workers runtime, a fake Telegram API and real T3 threads in a throwaway repository: Persian request with an image, queued follow-up in the same thread, parallel topics, risky change confirmed and declined, runner killed while shipping (shipped once), server offline, and T3 unreachable with a timed retry. The live run exposed a branch-name collision that would have blocked retries; fixed with a unique branch per try.
- Deployed the new Worker `trace-relay` (version `bb642985-1099-49ce-9fe4-b62f961c8763`), connected the bot webhook and installed the runner as a user service on the owner's server. Unauthenticated calls return 401. `trace-production` and `trace-test-staging` were not touched.
- Pinned `wrangler` and `@opennextjs/cloudflare` instead of `latest`, which upgraded the production toolchain whenever the lockfile was regenerated.
- Not done in step 1: a real Telegram group, voice messages, stopping a running task, and a panel for pairing.

## New site, panel and reports (2026-12-30)

- Removed the previous interface completely: all pages and components, the 20,729-line stylesheet, `packages/ui`, `Design-system/`, two redesign documents and the browser tests for those pages. API routes, sign-in, the database, CLI and sync are unchanged. Views for synchronized `.trace` records (changes, conflicts, decisions, rules, activity) no longer exist; their data and API do.
- New site (home, how it works, security, guide, sign-in) and panel (today, tasks, task story, reports, groups, projects, settings), in Persian and English, light and dark. Design rules in `DOC/design.md`.
- Relay: report builder and evening report per group, panel API with its own key, voice messages through Workers AI, better topic names, overlap notices, panel actions. The database of the first release is upgraded in place.
- Runner: change facts, comparison of unfinished conversations, project discovery and switching on from the panel. KarChin logging stays with the agent, which follows the owner's instructions and returns the task id; the panel shows whether it was logged.
- Access: the panel only opens for GitHub logins in `TRACE_PANEL_USERS`. The acting name always comes from the session. Attachments are shown only when their bytes are a raster image.
- Live run with real T3 threads: two topics changed one file; both were warned once, both changes shipped, and the second agent merged with the first. Persian speech needed a language hint, otherwise the model answered in Latin letters; only tested with a synthetic voice.
- Not possible: stopping a running task. T3 has no command for it.
- `TRACE_RELAY_URL`, `TRACE_PANEL_TOKEN` and `TRACE_PANEL_USERS` are part of the protected release: they come from the `production-canary` environment and are deployed with the other Worker secrets. The verifier accepts earlier versions that have none of the three, but never only some.
- Registered the serving version `77140a78-c98c-4e04-be7e-df02624f198b` (source `cb20e953ed211a66a38db3bfcb82a6e8f1197ad2`) as rollback baseline from its release run 37461843091 and the independent protected inspection 37462368095.
- Moved to Next.js 16.5.3, React 19.1.10, `@opennextjs/cloudflare` 1.21.2 and `wrangler` 4.160.1, because the 15.x release line is out of support. The adapter version matters: 1.20.2 builds with Next.js 16.5 but every page fails at run time. Webpack stays selected because the build relies on the `workerd` condition.
- Accepted in a real Telegram group by the owner on 2026-12-30.

## Website on the owner's server, and fixes from first real use (2026-12-30)

- The website and panel run on the owner's own server behind nginx, with PostgreSQL and a certificate for the bare address, because there is no domain yet. Cloudflare only carries messages between Telegram and the runner. The protected Cloudflare release was started once and stopped at its first read (expired release key); nothing was deployed there.
- Added sign-in with one long access key (`TRACE_ACCESS_KEY`, off when missing or shorter than 32 characters). A private link carries it after `#`, so it never reaches a server log.
- The language addresses `/fa` and `/en` are now mapped in `next.config.ts`. The rewrite in the middleware became a request to the server itself behind an HTTPS proxy and failed there.
- From the first real group: a conversation deleted in T3 left its task waiting forever and blocked the topic; the task now ends with an explanation and the next message starts a new conversation. The runner could note the project's own folder instead of the conversation's separate one, because T3 reports it a moment after the start, so change counts and the risk check looked at the wrong files; an unknown folder now counts as risky and is never replaced by the project's. GIFs without words are no longer tasks.
- Validation: 43 relay and 31 runner tests, web unit tests, 15 browser tests; the live site opened in a browser on every page without errors; key guessing is limited; the other sites on the server still answered.

### Persian font: IRANSansX D4

- Status: Live on the own server.
- Date: 2026-12-30
- Persian text on the site and in the panel uses IRANSansX D4; Latin text keeps its fonts. Vazirmatn
  stays as the fallback.
- The font is paid and may not be redistributed, so git ignores its files
  (`apps/web/public/fonts/licensed/README.md`). They must be in that folder before a build is uploaded.
- Verification: 520 web unit tests and 15 browser tests passed, with lint and types. The rendered font
  was read from the browser on every public and panel page at 1440 and 390 pixels: no Persian text fell
  back to another font and no page scrolled sideways.

### One group, many projects

- Status: Live on the relay, the runner and the own server.
- Date: 2026-12-30
- A group can give every topic its own project, chosen under Groups in the panel. A project can continue
  an existing conversation instead of opening a new one per topic; that link lives only in the runner's
  settings.
- For existing conversations the runner compares with a snapshot taken before the task, so edits that
  were already in the folder are not counted, and asks for a confirmation when it sees no changes at all.
- Topics that share a conversation take turns, and a waiting confirmation holds all of them.
- Accepted live with 16 topics: each existing conversation introduced its project in its own topic.
- Verification: 50 relay, 38 runner and 5 contract tests, 15 browser tests, lint and types.

### An assistant in General, stickers, videos and quoted messages

- Status: Live on the relay, the runner and the own server.
- Date: 2026-12-30
- General can have an assistant that answers every message, knows the state of all topics and passes
  work on to them. That work follows the topic's own queue and confirmations.
- Everyone in the group can talk to it, so its limits are enforced and not only written down: a guard
  is asked before every tool call and allows reading the configured projects and the public web.
- Stickers and GIFs without words are chat; before, they were ignored. Videos and GIFs reach the agent as
  still pictures, without sound. An answer to an older message carries that message along.
- Tried with real agents and a real Telegram sticker outside the group: a status question, work for a
  topic, an unclear request, a request for access details and attempts to get around the limits.
- Verification: 57 relay, 49 runner and 5 contract tests, 520 web unit tests, 15 browser tests, lint and types.

### Pictures of the result, stopping a task, and the end of the hosted dashboard

- Status: Live on the relay, the runner and the own server. The CLI change is not released as a new version.
- Date: 2026-12-30
- Agents add pictures of their result; they appear in the topic before the answer and in the panel.
- `/stop` and a button in the panel end the running task, but never a release.
- The first real change asked for a confirmation because its conversation sits in an almost empty folder
  while the work happens in another repository. Projects can now name those repositories (`folders`), and
  the check looks there.
- The CLI has no default server any more. The hosted dashboard is switched off, and the page that approved
  a sign-in and the views of synchronized records went with the old interface. Local commands, previews
  included, work as before; `login`, `connect` and `sync` explain it instead of calling a dead address.
- Accepted live: a person's voice message became a task, was confirmed in Telegram and logged in KarChin
  by the agent; four pictures arrived in a real topic; a running command in T3 ended five seconds after
  the request to stop.
- Verification: 65 relay, 62 runner, 5 contract, 132 CLI and 520 web unit tests, 16 browser tests, lint
  and types.

### Project memory, goals and the manager's overview

- Status: Live on the relay, the runner and the own server.
- Date: 2026-12-31
- Owner's direction: managers must see how projects stand without asking anybody. The source is the agents'
  conversations, not Telegram: of 546 rounds of work in the connected conversations 24 came from there.
- The runner reads quiet conversations, keeps a private memory per project and sends a copy to the relay.
  Every decision, risk and open entry carries the words it rests on, and the program checks them.
- The panel starts with an overview of all projects. Each has a page with its goal, unfinished work, work
  done, decisions and risks. Goals are suggested by the AI; only a person accepts one or confirms a result.
- Agents get the memory with every request, through General, and through a private rules file per project.
- The first rules marked 14 of 16 projects as at risk and left 28 entries waiting for a person in one of
  them; stricter ones then called every project on track. Both say nothing, so the states are now tied to
  concrete signs, and the overview counts how long the oldest entry has been waiting.
- This memory has its own format in `packages/trace-bridge/src/memory.ts`. It is not yet written as
  repository `.trace` artifacts.
- All eleven connected conversations were asked to check their memory. Their corrections went back in the
  normal way, and brought up problems nobody had noticed. After that 305 of 305 quotes were found.
- Going live showed that one deleted conversation stopped the reading of all others; it is now skipped.
- Tried with real agents: General answered which projects have problems and why something was decided, and
  a new conversation refused to overturn a decision without asking.
- Not seen yet: the weekly report in a real group (its first Friday is 2027-01-01).
- Verification: 70 relay, 80 runner, 5 contract, 132 CLI (three needed a run alone because of their time
  limit) and 520 web unit tests, 17 browser tests, lint, types.

### A new design for the whole panel

- Status: Live on the relay, the runner and the own server.
- Date: 2026-12-31
- Owner's review: the panel was "terrible"; the website stays as it is. Every page got one idea of its own
  around the trace: `DOC/design.md` lists them, with the lessons as cause and rule.
- New data for it: the relay gives the history of all projects (`/panel/history`), and the runner reads each
  product's own logo from its folder. Search (Ctrl/⌘ K) finds projects, decisions and work, and can ask the
  assistant in General. Open points can be answered or handed to an agent where they are read.
- Going live showed pages that took 13 to 17 seconds: about one answer in ten from the relay hangs on its way
  to the server. The website now sends a second request after 1.5 seconds and takes whichever is complete first;
  measured afterwards, pages took 0.5 to 1.5 seconds, with single ones up to 4.8.
- `motion` was added to the web app for shared and leaving movements; everything rests with reduced motion.
- A critic who had not built it scored 7.5, then 8.3 after its 18 findings were worked on. The 11 findings of
  the second look were worked on as well and have not been scored again.

### Videos in Telegram

- Status: Live on the relay, the runner and the own server.
- Date: 2026-12-31
- Agents can send finished films into their topic. The first real one, 12 MB, arrived unchanged.
- A topic for ordering films has its own project and conversation. Paid voices and music are off there, and
  films for other clients are not to be mentioned.
- Verification of both: 72 relay, 84 runner, 5 contract and 520 web unit tests, 17 browser tests, lint, types.

### Private projects

- Status: Live on the relay and the runner.
- Date: 2026-12-31
- A project can be marked `private`: its conversation is never read into the memory, General is refused its
  files, and its agent is told to stay inside its own conversation and project. The last part is a rule the
  agent follows, not a lock.
- A group that is paired from inside a topic knows that topic at once.
- Verification: 73 relay and 86 runner tests, lint and types.
