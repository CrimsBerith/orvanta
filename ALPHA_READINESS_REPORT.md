# ORVANTA v1.0.0-rc.4 — Alpha Readiness Report

**Current decision: STAGING-ONLY / NO-GO for public launch.**

## Historical RC2 verification baseline

| Check | Result | Evidence |
|---|---|---|
| Backend, test and staging-script syntax | PASS | `node --check` across backend/test modules; static verifier checks `src`, `tests` and `scripts` |
| Embedded browser JavaScript syntax | PASS | `npm run verify:static` |
| Browser DOM ID audit | PASS | 155 unique IDs; 190 literal lookups; 0 unresolved |
| Automated unit/static suite | PASS | 123 passed, 0 failed, 0 skipped |
| RC2 source package integrity | PASS | Final `ORVANTA_v1_0_RC2_Alpha_Pack.zip` checked with `unzip -t` after packaging. |
| GitHub Actions workflow YAML parse | PASS | Parsed with PyYAML; this is syntax validation, not a GitHub Actions run |
| Staging harness scripts | PASS | `node --check` for readiness, two-account smoke and load scripts |

## PostgreSQL-backed checks configured in CI but not executed here

| Check | Status | Required evidence |
|---|---|---|
| PostgreSQL 16 service and migrations 001–011 | CONFIGURED, NOT RUN | `.github/workflows/ci.yml`; successful CI migration log required |
| API/worker readiness wait | CONFIGURED, NOT RUN | `scripts/wait-for-ready.mjs`; successful CI HTTP output required |
| Two-account HTTP smoke | CONFIGURED, NOT RUN | `scripts/staging-smoke.mjs`; CI JSON artifact required |
| NPC contract fleet launch and idempotent replay | CONFIGURED, NOT RUN | Included in two-account smoke script |
| Concurrent double-accept trade race | CONFIGURED, NOT RUN | Exactly one 201 and one 409 expected |
| Short authenticated read-load baseline | CONFIGURED, NOT RUN | `scripts/staging-load.mjs`; CI JSON artifact required |
| Docker image build | CONFIGURED, NOT RUN | CI `docker build`; generated lockfile required |
| Backup/restore and six-table row-count parity | CONFIGURED, NOT RUN | RC4 workflow step and `artifacts/backup-restore-drill.txt` |

## Other release blockers

| Check | Status | Required evidence |
|---|---|---|
| Worker restart/advisory lock handover | NOT RUN | Failure/restart logs from PostgreSQL staging |
| Browser Playwright/Cypress E2E | NOT RUN | Recorded end-to-end run |
| Backup and isolated restore | NOT RUN | Restore verification report |
| 50-user load and 6-hour soak | NOT RUN | Load and soak results |
| Container vulnerability scan | NOT RUN | Scanner report and immutable image digest |
| npm lockfile commit | OPEN | Generated CI lockfile committed to source control |
| Shared edge rate limiting | NOT CONFIGURED | Proxy/Redis configuration and abuse test |
| Moderation tooling implementation | DOCUMENTED, NOT IMPLEMENTED | Report UI, staff console, audit and appeal tests |
| Legal/privacy review | NOT DONE | Approved privacy, terms, retention and age policy |
| Real payment provider | DISABLED / NOT IMPLEMENTED | Verified signed webhooks, reconciliation, refund and ledger tests |

## Verified automated test command

```bash
npm run verify
```

The command runs the static verifier and then `node --test`. Historical RC2 baseline: 123/123 tests passed. The current RC4 verification result is recorded in the RC4 update below. The PostgreSQL-backed CI job has not yet produced a run artifact in this authoring session.

## RC2 lockfile note

`npm install --package-lock-only` was attempted but registry DNS returned `EAI_AGAIN` in this environment. No package-lock was fabricated. The GitHub Actions job runs `npm install`, generates a lockfile on the runner, uploads it as a CI artifact, and uses it for the Docker build. Release engineering must commit the generated lockfile before tagging a reproducible release.

## Release decision

**STAGING-ONLY / NO-GO for invited alpha or public launch.** The RC4 workflow is configured but has not run from this session. Do not invite external testers until PostgreSQL-backed CI evidence, backup/restore, browser E2E, real concurrency, 50-user load/soak, moderation tooling, privacy/legal review and player-support ownership are completed. Real payments remain disabled.

## RC3 verification update (2026-12-10)

| Check | Result | Evidence |
|---|---|---|
| Static verifier | PASS | 54 JavaScript files; 155 unique HTML IDs; 190 literal DOM lookups; 0 unresolved |
| Unit/static suite | PASS | 126 passed, 0 failed, 0 skipped (`npm run verify`) |
| Backup/restore script shell syntax | PASS | `bash -n scripts/backup-restore-drill.sh` |
| Backup/restore safety guard tests | PASS | `tests/backup-restore.test.js` |
| Actual PostgreSQL dump/restore | NOT RUN | Requires isolated source and disposable restore PostgreSQL databases plus pg client tools |

RC3 adds a guarded PostgreSQL backup/restore drill and post-restore invariants. The drill's existence and static safety tests do not close the live backup/restore gate. All RC2 staging, browser E2E, soak, security scan, moderation and legal gates remain open until evidence is attached.


## RC4 verification update (2026-12-10)

| Check | Result | Evidence |
|---|---|---|
| Static verifier | PASS | 54 JavaScript files; 155 unique HTML IDs; 190 literal DOM lookups; 0 unresolved |
| Full unit/static suite | PASS | 129 passed, 0 failed, 0 skipped (`npm run verify`) |
| Backup/restore shell syntax | PASS | `bash -n scripts/backup-restore-drill.sh` |
| Backup/restore safety suite | PASS | 6/6 focused tests, including refusal for unmarked staging and identical DB names |
| CI backup/restore workflow wiring | PASS (static validation) | PyYAML parse; unit test verifies PostgreSQL 16 client, disposable restore DB, report artifact step and sequencing |
| Real PostgreSQL dump/restore | NOT RUN HERE | This environment has no `pg_dump`, `pg_restore`, `psql` or `createdb`; execute and review a GitHub Actions run |
| Restore data parity | CONFIGURED, NOT RUN HERE | Six critical tables compared after restore; requires quiesced source writes for a deterministic drill |

RC4 extends RC3 by wiring the real PostgreSQL backup/restore workflow into GitHub Actions and checking core table row-count parity in addition to SQL invariants. This is automation coverage, not a claim that GitHub Actions or a live PostgreSQL restore has already passed. The release remains STAGING-ONLY / NO-GO until a successful workflow artifact is reviewed and the remaining browser, soak, security, moderation and legal gates are closed.
