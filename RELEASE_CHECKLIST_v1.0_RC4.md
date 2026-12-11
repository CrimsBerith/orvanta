# ORVANTA v1.0.0-rc.2 — Release Checklist

## Build and code quality
- [x] Node.js 22+ target declared.
- [x] API and worker are separate processes.
- [x] Worker cycles use a PostgreSQL transaction advisory lock.
- [x] Migration runner uses a PostgreSQL session advisory lock.
- [x] Production configuration rejects HTTP origins, insecure cookies, embedded worker and simulated payments.
- [x] State-changing production requests require an Origin header matching `APP_ORIGIN`.
- [x] Inline browser script is protected by a per-response CSP nonce.
- [x] Password hash parameters are bounded before scrypt verification.
- [x] Malformed percent-encoding in cookies does not crash request parsing.
- [x] API liveness and readiness endpoints are separate.
- [x] Worker heartbeat is recorded after successful cycles.
- [x] Dockerfile runs as non-root `node` user.
- [x] Docker image build step is included in PostgreSQL-backed CI.
- [ ] Successful CI Docker image build evidence reviewed.
- [ ] Container vulnerability scan report and immutable image digest reviewed.
- [ ] Commit a generated npm package lockfile after dependency resolution is available.

## Automated checks
- [x] Existing v0.9 regression suite passes.
- [x] Runtime production configuration tests added.
- [x] Worker lock, migration lock and readiness checks added.
- [x] Syntax-check all backend and test modules.
- [x] Browser inline script syntax checked.
- [x] PostgreSQL 16 migration execution is wired into CI.
- [ ] Successful PostgreSQL 16 migration run and logs reviewed.
- [x] Two-account authenticated HTTP smoke suite is wired into CI.
- [ ] Successful two-account smoke JSON artifact reviewed.
- [ ] Playwright/Cypress end-to-end journeys.
- [x] Concurrent trade double-accept assertion is wired into the staging smoke suite.
- [ ] Live concurrent trade run and database invariants reviewed.
- [ ] Broader PvP/alliance concurrency tests completed.
- [x] Short authenticated read-load baseline is wired into CI.
- [ ] CI load baseline artifact reviewed.
- [ ] 50/200-user and six-hour soak profiles completed.

## Operations
- [x] Staging environment template provided.
- [x] Deployment and backup/restore runbook provided.
- [x] Payment mode defaults to disabled in production.
- [ ] Verify backup restoration in staging.
- [ ] Configure centralized logs, metrics and alerts.
- [ ] Configure shared edge rate limiting before multi-replica rollout.
- [ ] Complete privacy, moderation, support and legal review.
- [ ] Complete incident-response and player-support procedures.

## Decision

**Status: Release Candidate for staging only. CI automation is now defined, but its PostgreSQL-backed run evidence, backup/restore, browser E2E, security scan, moderation tooling and legal review must be reviewed before invited alpha. Not approved for public production launch.**
The public release gate remains closed until every unchecked integration, operations and policy item above has an owner and evidence of completion.

## RC4 additions

- [ ] Run `npm run test:backup-restore` against isolated staging and attach the generated report.
- [ ] Confirm backup encryption at rest, off-site replication, retention and restore permissions at the infrastructure layer.
- [ ] Confirm restore target is disposable and separate from source before every drill.
- [ ] RC4: review successful GitHub Actions backup/restore evidence and, separately, repeat the drill against isolated staging.


## RC4 CI restore drill

- [ ] Review successful GitHub Actions PostgreSQL 16 backup/restore evidence artifact.
- [ ] Confirm invariant SQL passes and row counts match for `schema_migrations`, `users`, `empires`, `planets`, `wallets` and `wallet_ledger`.
- [ ] Run an application smoke journey against the restored database.
- [ ] Confirm source writes were quiesced during the deterministic parity drill.
