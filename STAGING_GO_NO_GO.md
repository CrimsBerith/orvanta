# ORVANTA — Staging Go / No-Go Checklist

A release owner must assign an individual and attach evidence to each item. A checked box without an evidence URL, CI run ID, log reference or approval record does not count as complete.

| Gate | Owner role | Evidence | Status |
|---|---|---|---|
| Lockfile generated and committed | Release engineer | CI artifact exists; Git commit still required | OPEN |
| Dependencies and container image scanned | Security/DevOps | Scan report + image digest | OPEN |
| PostgreSQL 15+ provisioned separately from production | DevOps | Environment record | OPEN |
| Migrations 001–011 applied cleanly | Backend/DB | PostgreSQL 16 migration workflow configured; successful CI run log still required | OPEN |
| API liveness and readiness return expected values | DevOps | Automated readiness waiter configured; successful CI HTTP output still required | OPEN |
| Worker heartbeat stays fresh through restart | Backend/DevOps | Worker log + DB heartbeat | OPEN |
| Two-account core E2E journeys pass | QA | Two-account smoke script configured; successful CI report still required | OPEN |
| Trade escrow, refunds and PvP concurrency pass | QA/Backend | Concurrent trade double-accept assertion configured; PvP/escrow race evidence remains required | OPEN |
| Backup restored into isolated database | DBA/DevOps | CI/staging restore report plus post-restore app smoke | OPEN |
| 50-user load and six-hour soak pass | QA/DevOps | Short CI read-load baseline configured; 50-user and six-hour soak evidence still required | OPEN |
| Shared edge rate limit configured | Security/DevOps | Config + abuse test | OPEN |
| Player report/block/appeal/support procedure tested | Community Ops | Moderation test record | OPEN |
| Privacy, terms, retention and legal review approved | Legal/Product | Approval record | OPEN |
| Real payments remain disabled in RC | Product/Backend | Runtime config + test | READY |

## RC2 automation update

A GitHub Actions workflow now provisions a disposable PostgreSQL 16 service and wires migration, readiness, two-account HTTP smoke, concurrent player-trade acceptance, short read-load baseline and Docker build checks. The workflow has not run in this authoring environment; the configured tests are not treated as passing until a successful CI run and its artifact are reviewed.

## Decision rule

- Any unresolved P0/P1 bug: NO-GO.
- Any data/resource/ledger invariant failure: NO-GO.
- Any missing database, backup, concurrency or worker evidence: NO-GO for invited alpha.
- Any missing moderation/privacy/legal review: NO-GO for public launch.
- Public launch requires all release checklist gates to be closed and separately approved.

## RC4 backup/restore evidence

A guarded operator drill is available as `npm run test:backup-restore`. GitHub Actions now creates a second disposable PostgreSQL database and invokes the real `pg_dump`/`pg_restore` flow after staging smoke/load checks. The drill checks schema/runtime invariants and row-count parity across migrations, users, empires, planets, wallets and wallet ledger. The workflow configuration and local test do not constitute a successful live run. Keep the gate OPEN until a successful CI/staging restore report is reviewed and an application smoke test against the restored database is recorded.
