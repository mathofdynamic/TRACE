# TRACE Agent Instructions

## Before implementation

- Read `README.md`, `DOC/design.md` for anything visible, and `apps/relay/README.md` for the task engine.
- Read the newest entries in `IMPLEMENTATION-LOG.md`.
- `Implementation-Prompts/`, `DOC/project-overview.md` and `DOC/technical-overview.md` describe the first product (repository memory and the CLI). They are history for everything except the CLI and `.trace` format.
- Inspect the repository and existing configuration before editing.

## Implementation discipline

- Treat `.trace/` as runtime output unless an explicit fixture path is allowlisted.
- Preserve one artifact contract across local, cloud, CI, and hybrid execution.
- Collect deterministic facts before model inference and label inference clearly.
- Produce sparse, evidence-backed output. Do not optimize for AI comment volume.
- Never implement individual developer scoring, rankings, or surveillance metrics.
- Validate every generated path and reject path traversal, unsafe files, and secrets.
- Keep GitHub webhook handling signed, deduplicated, idempotent, and asynchronous.
- Keep server-only secrets and source content out of browser bundles, logs, and artifacts.
- Add tests and update `IMPLEMENTATION-LOG.md` in every phase.
- Never claim a command passed unless it was executed successfully.
- Do not commit, push, or open a pull request without explicit human authorization.

## Product quality

- Follow `DOC/design.md`. Every visible text exists in Persian and English, written side by side with `t('…', '…')`; every page works right to left, on a phone, in light and dark.
- Implement loading, empty, error, success, disabled, focus, reduced-motion, responsive, and accessible states.
- Keep fixtures visibly identified and never present planned behavior as complete functionality.
