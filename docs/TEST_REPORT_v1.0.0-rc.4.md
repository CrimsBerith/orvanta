# ORVANTA v1.0.0-rc.4 — Test & Verification Report

**Decision: STAGING-ONLY / NO-GO for invited alpha and public production.** The PostgreSQL-backed CI pipeline passed on 2026-12-11; this confirms the checks listed below on an ephemeral GitHub Actions runner, not a persistent deployment.

## Successful GitHub Actions evidence

Independent workflow: [ORVANTA CI and staging verification — run 48827778462](https://github.com/CrimsBerith/orvanta/actions/runs/48827778462).

| Check | Result | Evidence |
|---|---|---|
| Static JavaScript verifier | PASS | 54 JavaScript files checked |
| Browser DOM integrity | PASS | 155 unique IDs; 190 literal DOM lookups; 0 unresolved |
| Full automated suite | PASS | `npm run verify`: 132 passed, 0 failed, 0 skipped |
| PostgreSQL 16 migrations | PASS | Migrations 001–011 applied |
| API and worker readiness | PASS | API started; separate worker heartbeat/readiness confirmed |
| Two-account staging HTTP smoke | PASS | Script completed successfully |
| Short authenticated read-load baseline | PASS | 5 VUs / 15 sec; 11,640 requests; 776 req/s; 0 errors; p95 21.5 ms; p99 32.4 ms |
| PostgreSQL backup/restore | PASS | PostgreSQL 16 dump restored into a separate disposable DB |
| Restore row-count parity | PASS | migrations 11; users 3; empires 15; planets 15; wallets 3; wallet_ledger 3 |
| Docker image build | PASS | Immutable image build completed successfully |
| CI evidence artifact | AVAILABLE | `orvanta-ci-evidence-1` attached to run 48827778462 |

Source-import and expanded-source verification also passed: [run 48827416201](https://github.com/CrimsBerith/orvanta/actions/runs/48827416201).

## Executed locally

| Check | Result | Evidence |
|---|---|---|
| Static verifier | PASS | 54 JS files; 155 unique IDs; 190 literal DOM lookups; 0 unresolved |
| Automated suite | PASS | 132/132 |
| Backup/restore focused guards | PASS | Included in the 132-test suite |
| Backup script shell syntax | PASS | `bash -n scripts/backup-restore-drill.sh` |
| Package/version consistency | PASS | `package.json` and `VERSION` identify `1.0.0-rc.4` |

## Still open — not covered by the successful CI run

| Check | Status | Required evidence |
|---|---|---|
| Persistent staging deployment | OPEN | Environment URL, deployment record, secrets and operations owner |
| Browser Playwright/Cypress end-to-end journeys | OPEN | Recorded browser runs across desktop/mobile flows |
| Extended concurrency / PvP / escrow race profiles | OPEN | Multi-account race tests and DB invariant review beyond the current smoke journey |
| 50/200-user load profiles | OPEN | Load reports, resource saturation and error budget |
| Six-hour soak and worker restart/recovery | OPEN | Soak report, restart logs and queue/heartbeat evidence |
| Container/dependency vulnerability scan | OPEN | Scanner report, remediation and immutable image digest |
| Moderation tooling and appeals implementation | OPEN | Report UI, staff workflow, sanctions, audit and appeals tests |
| Privacy, retention, terms and legal review | OPEN | Approved policy and legal sign-off |
| Shared edge rate limiting and abuse controls | OPEN | Proxy/Redis configuration and abuse tests |
| Application smoke against the restored DB | OPEN | Restore, start app against restored DB, execute core smoke and record output |

## RC4 technical fixes validated by CI

The live PostgreSQL run exposed and enabled remediation of NPC seed conflict handling, API NPC-contract import wiring, player-market seller empire persistence, PostgreSQL client/server version alignment, and backup/restore report output. The passing CI run validates the final imported source snapshot against the pipeline above.

## Release decision

CI evidence is green, but RC4 remains **STAGING-ONLY / NO-GO** for external invited alpha or public production until the open gates above are closed, documented, and approved.
