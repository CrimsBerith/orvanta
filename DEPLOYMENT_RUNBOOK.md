# ORVANTA v1.0.0-rc.2 — Staging & Deployment Runbook

This is a release-candidate deployment guide, not a statement that the current build has passed live PostgreSQL or browser E2E validation.

## Services

- `api`: stateless HTTP/browser API; does not run the game worker in production.
- `worker`: one independently deployed game worker process. A PostgreSQL transaction-scoped advisory lock prevents overlapping global cycles if an accidental second worker starts.
- `postgres`: authoritative persistent state.
- Reverse proxy: HTTPS termination, request body limits, access logs, and edge rate limits.

## Required runtime configuration

Set `NODE_ENV=production`, an HTTPS `APP_ORIGIN` with no trailing slash, a PostgreSQL `DATABASE_URL`, `COOKIE_SECURE=true`, `RUN_WORKER_IN_API=false`, and `PAYMENT_MODE=disabled`. Simulated payments are forbidden in production. Real payments remain unavailable until a provider adapter, signed webhook verification, reconciliation and refund handling are implemented.

Use separate least-privilege database credentials for migrations and runtime where possible. Do not use the development password from `docker-compose.yml` outside local development. Keep secrets in a secret manager; never commit `.env` files.

## Local Docker validation

```bash
npm install  # generates package-lock.json, required by Dockerfile/npm ci
cp .env.example .env
docker compose up -d postgres
docker compose run --rm api npm run db:migrate
docker compose up -d api worker
curl -i http://localhost:3000/api/health/live
curl -i http://localhost:3000/api/health/ready
```

The readiness endpoint returns 200 only after migration `011_runtime_readiness` exists and a successful game-worker cycle has completed within the last 30 seconds. A 503 means the deployment must not receive player traffic yet.

Run tests in the source directory:

```bash
npm install
npm test
```

## Staging rollout

1. Provision a PostgreSQL 15+ database and take a verified backup.
2. Deploy the API and worker images with identical application version and database schema compatibility. Generate and commit a dependency lockfile in CI before producing the immutable release image.
3. Keep public traffic disabled while migrations run.
4. Run `npm run db:migrate` once from the migration job. The migrator holds a session advisory lock.
5. Start exactly one worker service. The worker uses a transaction advisory lock as an additional duplicate-cycle guard.
6. Wait for `/api/health/ready` to return 200 and confirm a fresh `game-worker` heartbeat.
7. Run `ORVANTA_STAGING_SMOKE_CONFIRM=YES BASE_URL=https://staging.example.com npm run test:staging` against an isolated staging database. This creates two disposable accounts and verifies registration, empires, the three scripted NPCs, friendship, messaging, alliance invite/acceptance, player trade idempotency and concurrent trade acceptance, sectors, seasons, rankings and PvP target reads. The script does not delete its test accounts.
8. Verify database backup restoration in a separate staging database.
9. Run `ORVANTA_STAGING_LOAD_CONFIRM=YES BASE_URL=https://staging.example.com VUS=50 DURATION_SECONDS=1800 npm run test:load` for an initial authenticated read-load profile, then run the separate six-hour soak and write/concurrency profiles in `LOAD_TEST_PLAN.md` before scaling beyond one API replica.

## Backup and restore

Example custom-format backup:

```bash
pg_dump --format=custom --no-owner --file="orvanta-$(date -u +%Y%m%dT%H%M%SZ).dump" "$DATABASE_URL"
```

Restore into a fresh, isolated database first:

```bash
createdb orvanta_restore_check
pg_restore --no-owner --dbname=orvanta_restore_check orvanta-backup.dump
```

Do not test restore by overwriting the active database. Record backup age, duration, size and restore verification result.

## Rollback

- Application rollback is allowed only to a build compatible with the already-applied schema.
- Migrations are forward-only; do not manually delete rows from `schema_migrations` or run ad-hoc reverse SQL.
- If a schema change is incompatible, stop writes, restore a verified pre-deploy backup into a separate database, validate it, then execute a reviewed cutover plan.
- Never restore a production backup into an unprotected local development environment.

## Monitoring and alerting

Minimum alerts:

- readiness is not 200 for more than 60 seconds;
- no successful worker heartbeat for 30 seconds;
- worker errors persist for 3 cycles;
- API 5xx rate exceeds 1% for 5 minutes;
- database connection pool is exhausted;
- p95 API latency exceeds 750 ms for 5 minutes;
- database disk usage exceeds 80%;
- oldest due mission/job exceeds 60 seconds;
- wallet ledger reconciliation fails;
- backup is older than the agreed recovery-point objective.

The current HTTP rate limiter is in-memory and per API process. Before public launch or multi-replica deployment, add shared rate limiting at the reverse proxy or a shared store. `X-Forwarded-For` must only be trusted when set by a known proxy.

## Release blockers

- Live PostgreSQL migrations and authenticated transactional tests have not been run in the authoring environment.
- Browser Playwright/Cypress journeys and real concurrency tests are still required.
- Real payment provider integration is disabled.
- Moderation, support, privacy/retention and legal review must be completed before public launch.
- CSP script execution uses a per-response nonce; inline styles remain allowed because the current 2D UI uses style attributes. Moving styles to classes is a future hardening task.

## Backup and restore drill (RC4)

Use a separate disposable restore database. The command uses `pg_dump` custom format and `pg_restore --clean`; the restore target will have its objects replaced. The script refuses to run unless the source is explicitly marked staging, a second confirmation is supplied, and source/restore database names differ.

```bash
ORVANTA_SOURCE_IS_STAGING=YES \
ORVANTA_BACKUP_RESTORE_CONFIRM=YES \
DATABASE_URL="$STAGING_DATABASE_URL" \
RESTORE_DATABASE_URL="$DISPOSABLE_RESTORE_DATABASE_URL" \
npm run test:backup-restore
```

The resulting dump and report are stored under `artifacts/backups` by default with restrictive permissions. The drill validates schema/runtime invariants and row-count parity for migrations, users, empires, planets, wallets and wallet ledger. Run during a controlled staging window with writes paused or otherwise quiesced; normal concurrent writes can cause parity checks to fail, which is safer than silently accepting a non-matching snapshot. Do not commit backup files. Confirm encryption at rest, off-site copy, retention and restore operator access separately; the script cannot establish those cloud controls.

The GitHub Actions CI job installs PostgreSQL 16 client tools, creates a separate disposable `orvanta_restore` database and runs this drill after smoke/load checks. Only its text report is copied to CI evidence; the dump remains under `/tmp` on the ephemeral runner. A configured workflow is not a passed run: review the actual CI run and attached report.
