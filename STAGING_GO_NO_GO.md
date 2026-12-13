# ORVANTA — Staging Go / No-Go Checklist

A checked item must have a run URL, artifact, deployment record, log reference or approval record. Passing CI on an ephemeral runner is not the same as a persistent staging deployment.

## Completed evidence — 2026-12-11

| Gate | Evidence | Status |
|---|---|---|
| Complete source tree in GitHub | `main` includes `src/`, `migrations/`, `tests/`, `scripts/`, `public/`, docs and package lock | PASS |
| Static verifier and unit suite | Run 48827778462: 132 passed, 0 failed, 0 skipped | PASS |
| PostgreSQL 16 migrations 001–011 | Run 48827778462 | PASS |
| API and separate worker readiness | Run 48827778462 | PASS |
| Two-account authenticated smoke | Run 48827778462 | PASS |
| Short authenticated load baseline | 5 VUs / 15 sec; 11,640 requests; 0 errors; p95 21.5 ms | PASS |
| Isolated PostgreSQL backup/restore | Separate disposable database; six-table row-count parity | PASS |
| Docker image build | Run 48827778462 | PASS |
| Real payments disabled in RC | Runtime configuration and tests | READY |

Primary evidence: [GitHub Actions run 48827778462](https://github.com/CrimsBerith/orvanta/actions/runs/48827778462). Source import and expansion evidence: [run 48827416201](https://github.com/CrimsBerith/orvanta/actions/runs/48827416201).

## Remaining gates

| Gate | Owner role | Required evidence | Status |
|---|---|---|---|
| Persistent isolated staging deployment | DevOps | Environment URL, deploy record, secrets and rollback plan | OPEN — options in `STAGING_OPTIONS.md`, owner decision needed |
| Container/dependency security scan | Security/DevOps | Scanner report, remediation and immutable image digest | OPEN |
| Browser E2E across desktop/mobile | QA | Playwright/Cypress report and screenshots/videos | OPEN |
| Extended trade/PvP/escrow/alliance concurrency | QA/Backend | Multi-account race tests and database invariant report | IN REVIEW — Phase 1 PRs #6, #8, #10 |
| 50/200-user load and six-hour soak | QA/DevOps | Load/soak metrics, resource profile and error budget | IN REVIEW — mixed 50-user scenario added; 200-user and soak still open |
| Worker restart/recovery and queue durability | Backend/DevOps | Restart/failure injection logs and recovery evidence | IN REVIEW — `tests/db-worker-recovery.test.js` (PR #10) |
| Application smoke against restored database | QA/DBA | Restore target booted by app; core user journey passes | IN REVIEW — CI restore smoke (`scripts/restore-smoke.mjs`) |
| Backup encryption, off-site replication and retention | DBA/DevOps | Infrastructure configuration and restore access controls | OPEN |
| Shared edge rate limiting and abuse controls | Security/DevOps | Proxy/Redis configuration and abuse tests | IN REVIEW — PostgreSQL-shared limiter (PR #7); edge proxy still open |
| Player report/block/sanction/appeal tooling | Community Ops/Product | Working UI/staff process, audit logs and test record | OPEN |
| Privacy, terms, data retention and legal review | Legal/Product | Approved policies and sign-off | OPEN |
| Player support and incident-response ownership | Community Ops | Named owners, escalation path and response runbook | OPEN — template in `SUPPORT_AND_INCIDENT_OWNERS.md`, names needed |

## Decision rule

- Any unresolved P0/P1 bug: NO-GO.
- Any data/resource/ledger invariant failure: NO-GO.
- Missing persistent staging, browser E2E, concurrency or worker-recovery evidence: NO-GO for invited alpha.
- Missing security, moderation, privacy or legal approval: NO-GO for public launch.
- Public launch requires all applicable release checklist gates to be closed and independently approved.

## Restore-drill boundary

The successful CI drill created a permission-restricted PostgreSQL custom-format dump in the ephemeral runner, restored it to a separate disposable database, checked runtime invariants and compared row counts for `schema_migrations`, `users`, `empires`, `planets`, `wallets` and `wallet_ledger`. This does not verify off-site replication, encryption/key management, production retention, or a full application smoke journey against the restored DB.
