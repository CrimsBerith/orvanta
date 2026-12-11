# ORVANTA v1.0.0-rc.4 — Release Checklist

## Repository and build integrity
- [x] Complete source tree committed to GitHub `main` (`src/`, `migrations/`, `tests/`, `scripts/`, `public/`, docs).
- [x] `package-lock.json` committed with the source tree.
- [x] Node.js 22 target declared.
- [x] API and worker are separate processes.
- [x] Worker cycles use a PostgreSQL transaction advisory lock.
- [x] Migration runner uses a PostgreSQL session advisory lock.
- [x] Production configuration rejects insecure origins/cookies, embedded worker and simulated payments.
- [x] Production state-changing requests require an Origin header matching `APP_ORIGIN`.
- [x] Inline browser script is protected by a per-response CSP nonce.
- [x] Dockerfile runs as non-root `node` user.
- [x] Docker image build passed in CI run 48827778462.
- [ ] Dependency/container vulnerability scan and remediation reviewed.
- [ ] Immutable image digest pinned in a deployment record.

## Automated CI evidence

Successful independent PostgreSQL-backed CI run: [48827778462](https://github.com/CrimsBerith/orvanta/actions/runs/48827778462).

- [x] Static checks and full unit suite: 132 passed, 0 failed, 0 skipped.
- [x] PostgreSQL 16 migrations 001–011.
- [x] API liveness/readiness and separate worker heartbeat.
- [x] Two-account authenticated HTTP smoke journey.
- [x] Short authenticated read-load baseline: 5 VUs, 15 seconds, 11,640 requests, 0 errors, p95 21.5 ms.
- [x] Disposable PostgreSQL backup/restore with row-count parity across six core tables.
- [x] Docker application image build.
- [x] CI verification artifact uploaded.

## Operations and deeper QA still required

- [ ] Deploy to a persistent isolated staging environment with owned secrets and monitoring.
- [x] Chromium CDP core browser journey (registration, empire creation, key navigation, refresh/logout and 390px responsive check) wired into CI.
- [ ] Successful browser E2E run and screenshot/report artifact reviewed.
- [ ] Full gameplay browser E2E for economy, combat, alliance, trade and mission interactions.
- [ ] Run broader trade escrow, refund, PvP, alliance and worker-restart concurrency tests.
- [ ] Complete 50/200-user load profiles and a six-hour soak.
- [ ] Run an application smoke journey against a restored database.
- [ ] Configure shared edge rate limiting, abuse controls, alerting and incident response.
- [ ] Review backup encryption at rest, off-site replication, retention, key management and restore permissions.
- [ ] Complete container/dependency vulnerability scanning and remediate findings.

## Player safety, privacy and legal

- [ ] Implement and test player report/block/sanction/appeal tooling and staff audit.
- [ ] Approve privacy notice, data retention/deletion, terms, age policy and legal review.
- [ ] Assign player support and incident-response owners.
- [x] Keep real payments disabled; simulated payments must not run in production.

## Release decision

**CI status: PASS for the previously recorded RC4 pipeline. Browser onboarding smoke is newly wired and its first run must pass before evidence is marked complete. Release status: STAGING-ONLY / NO-GO.** Passing the configured workflow does not close browser E2E, longer load/soak, security, moderation, legal/privacy, or persistent-staging requirements. Do not invite external alpha testers or launch publicly until every open gate has an owner and reviewable evidence.
