# ORVANTA v1.0.0-rc.4 — Test & Verification Report

**Decision: STAGING-ONLY.** This report distinguishes checks executed in the authoring environment from live database and remote CI checks that remain unexecuted.

## Executed locally

| Check | Result | Evidence |
|---|---|---|
| Static JavaScript verifier | PASS | 54 JavaScript files checked |
| Browser DOM integrity | PASS | 155 unique IDs; 190 literal DOM lookups; 0 unresolved |
| Full automated suite | PASS | `npm run verify`: 129 passed, 0 failed, 0 skipped |
| Backup/restore focused tests | PASS | `node --test tests/backup-restore.test.js`: 6/6 tests |
| Backup script syntax | PASS | `bash -n scripts/backup-restore-drill.sh` |
| GitHub Actions YAML | PASS | Parsed with PyYAML; one job found |
| Destructive-operation guard | PASS | Unmarked source and identical source/restore DB names both exit with status 2 before PostgreSQL tools are invoked |
| Package/version consistency | PASS | `package.json` and `VERSION` both identify `1.0.0-rc.4` |

## Configured but not executed

| Check | Status | Reason / next evidence |
|---|---|---|
| PostgreSQL migrations 001–011 | NOT RUN | No local PostgreSQL server/client; successful GitHub Actions run required |
| Real `pg_dump` / `pg_restore` | NOT RUN | `pg_dump`, `pg_restore`, `psql` and `createdb` are unavailable in this environment |
| Restore row-count parity | NOT RUN | CI compares `schema_migrations`, `users`, `empires`, `planets`, `wallets` and `wallet_ledger`; inspect run artifact |
| API/worker readiness and two-account smoke | NOT RUN | Requires GitHub Actions or a provisioned staging DB |
| Short CI read-load and Docker image build | NOT RUN | Requires GitHub Actions runner |
| Browser E2E, 50-user load, six-hour soak | OPEN | Dedicated QA/staging execution required |
| Container vulnerability scan | OPEN | Scanner result and immutable image digest required |
| Moderation tooling and legal/privacy review | OPEN | Not implemented/approved yet |

## RC4 changes

- Added a PostgreSQL backup/restore drill to `.github/workflows/ci.yml`.
- CI creates a separate disposable restore database and runs the drill after the two-account smoke and load baseline.
- Added post-restore row-count parity for six core tables, in addition to the existing SQL invariants.
- CI collects the text report even when a drill assertion fails; the dump is kept in the ephemeral runner temp directory and is not uploaded as an artifact.
- Added regression coverage for the CI workflow wiring and explicit safety refusal paths.

## Release decision

RC4 is a staging candidate, not a production release. Do not invite external players or enable real payments until a successful PostgreSQL-backed CI run and backup/restore artifact are reviewed, restore application smoke is recorded, and the outstanding browser, concurrency/soak, security, moderation and legal gates are closed.
