# ORVANTA v1.0.0-rc.4 — Alpha Readiness Report

**Current decision: STAGING-ONLY / NO-GO for invited alpha or public launch.** The PostgreSQL-backed GitHub Actions verification passed on 2026-12-11. Persistent staging, browser E2E, longer load/soak, security, moderation and legal gates remain open.

## Verified CI baseline

Independent workflow: [ORVANTA CI and staging verification — run 48827778462](https://github.com/CrimsBerith/orvanta/actions/runs/48827778462).

| Check | Result | Evidence |
|---|---|---|
| Static verifier | PASS | 54 JS files; 155 unique HTML IDs; 190 literal DOM lookups; 0 unresolved |
| Full automated suite | PASS | 132 passed, 0 failed, 0 skipped |
| PostgreSQL 16 migrations | PASS | Migrations 001–011 |
| API/worker readiness | PASS | Separate API and worker; readiness waiter passed |
| Two-account HTTP smoke | PASS | Staging smoke script completed |
| Short authenticated read-load | PASS | 5 VUs / 15 sec; 11,640 requests; 776 req/s; 0 errors; p95 21.5 ms |
| Backup/restore | PASS | PostgreSQL 16 custom-format dump restored to separate disposable DB |
| Restore row-count parity | PASS | migrations 11; users 3; empires 15; planets 15; wallets 3; wallet_ledger 3 |
| Docker image build | PASS | Image build completed |
| CI evidence artifact | AVAILABLE | `orvanta-ci-evidence-1` on run 48827778462 |

Source import and full-source expansion validation: [run 48827416201](https://github.com/CrimsBerith/orvanta/actions/runs/48827416201). Current repository: [CrimsBerith/orvanta](https://github.com/CrimsBerith/orvanta).

## Outstanding alpha blockers

| Check | Status | Required evidence |
|---|---|---|
| Persistent staging environment | OPEN | Deployed URL, environment/secrets record, monitoring and rollback owner |
| Browser Playwright/Cypress E2E | OPEN | Desktop/mobile viewport journeys and recorded artifacts |
| Broader PvP, escrow, refunds and alliance concurrency | OPEN | Multi-account race tests and invariant review beyond current smoke |
| Worker restart/advisory-lock recovery | OPEN | Failure injection, restart and queue recovery logs |
| 50/200-user load and six-hour soak | OPEN | Load/soak reports, resource profile and thresholds |
| Application smoke against restored DB | OPEN | Start app against restored DB and pass core user journey |
| Container/dependency vulnerability scan | OPEN | Scanner report, remediation and immutable image digest |
| Shared edge rate limiting | OPEN | Proxy/Redis config and abuse test |
| Moderation and appeals implementation | DOCUMENTED, NOT IMPLEMENTED | Player report/block, staff queue, sanctions, audit and appeals tests |
| Privacy/terms/retention and legal review | NOT APPROVED | Approved policies and legal sign-off |
| Player support / incident response | OPEN | Named owners, escalation path and operational runbook |
| Real payment provider | DISABLED / NOT IMPLEMENTED | Keep disabled until provider, signed webhooks and reconciliation are separately implemented and tested |

## Operational notes

The successful restore drill used a separate disposable PostgreSQL database and verified row-count parity for six core tables. It was performed on an ephemeral GitHub-hosted runner. It does not demonstrate persistent off-site backups, encrypted-at-rest storage, key management, retention policy, or restore permissions in a deployed environment.

The short load result is a 5-user, 15-second baseline only. It is not representative of peak concurrency or a sustained six-hour session.

## Release decision

**STAGING-ONLY / NO-GO for invited alpha and public launch.** Do not invite external testers until persistent staging, browser E2E, deeper concurrency, worker recovery, 50/200-user load, six-hour soak, security scan, moderation implementation, privacy/legal approval and player-support ownership are completed and reviewed. Real payments remain disabled.
