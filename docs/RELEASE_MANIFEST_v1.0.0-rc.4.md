# ORVANTA v1.0.0-rc.4 — Release Manifest

- Version: `1.0.0-rc.4`
- Package type: staging candidate / alpha preparation
- Game runtime: browser-based 2D strategy game; server-authoritative API and background worker
- Current game design: `ORVANTA_Master_Game_Design_Document_TR_v24.md`
- Test report: `TEST_REPORT_v1.0.0-rc.4.md`
- Patch notes: `PATCH_NOTES_v1.0.0-rc.4.md`
- Current readiness decision: **STAGING-ONLY / NO-GO** for invited alpha and public production

## Source and repository

The complete RC4 source tree is present in the public GitHub repository: [CrimsBerith/orvanta](https://github.com/CrimsBerith/orvanta). The repository includes `src/`, `migrations/`, `tests/`, `scripts/`, `public/`, release documentation, Docker files and the CI workflows. The current repository head containing this manifest is the documentation update commit; the initial source import was validated by GitHub Actions run 48827416201.

## Verified CI evidence — 2026-12-11

Independent PostgreSQL-backed workflow: [run 48827778462](https://github.com/CrimsBerith/orvanta/actions/runs/48827778462) — **success**.

- Automated suite: **132 passed, 0 failed, 0 skipped**.
- Static verifier: 54 JavaScript files; 155 unique HTML IDs; 190 literal DOM lookups; zero unresolved references.
- PostgreSQL 16 migrations 001–011: passed.
- API and separate worker startup/readiness: passed.
- Two-account staging HTTP smoke: passed.
- Short read-load baseline: 5 virtual users for 15 seconds; 11,640 requests; 776 requests/second; 0 errors; p95 21.5 ms; p99 32.4 ms.
- PostgreSQL backup/restore: passed using PostgreSQL 16 client tools and a separate disposable restore database. Row-count parity passed for `schema_migrations` (11), `users` (3), `empires` (15), `planets` (15), `wallets` (3), and `wallet_ledger` (3). Dump size: 243,295 bytes.
- Docker application image build: passed.
- Evidence artifact: `orvanta-ci-evidence-1`, attached to run 48827778462.

The one-time source-import workflow completed successfully in [run 48827416201](https://github.com/CrimsBerith/orvanta/actions/runs/48827416201) and has since been retired; the regular verification workflow remains active.

## RC4 scope

CI now runs actual PostgreSQL-backed migrations, readiness checks, two-account HTTP smoke, a short authenticated read-load baseline, and a guarded backup/restore drill with post-restore SQL invariants and row-count parity. No gameplay mechanics changed in RC4.

## Evidence boundary and outstanding gates

The CI run used disposable services on GitHub-hosted runners. It is not evidence of a persistent deployed staging environment, browser-based end-to-end coverage, a 50/200-user load profile, a six-hour soak, a container vulnerability scan, implemented moderation tooling, or legal/privacy approval. A smoke journey against the restored database has not been separately recorded.

## Release decision

RC4 has passed the configured PostgreSQL-backed CI pipeline. It remains **STAGING-ONLY / NO-GO** for invited alpha and public production until the remaining browser, scale/soak, security, moderation, privacy/legal and operational gates are closed and reviewed by a release owner.
