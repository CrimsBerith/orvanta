# ORVANTA — Persistent Staging: Requirements and Options

Status: **decision open**. Nothing has been rented, opened or paid for. This page lists what a staging
environment needs and three ways to get it, so the owner can choose a provider, region and budget.
Check each provider's current prices on its own site at decision time; they are not recorded here.

## What staging must run

| Part | Requirement |
|---|---|
| API | `npm start` (or the Docker image) behind HTTPS, `NODE_ENV=production`, `RUN_WORKER_IN_API=false` |
| Worker | One `npm run worker` process; a second one is safe (advisory lock) but not needed |
| Database | PostgreSQL 16, daily backups kept at least 7 days, a separate disposable restore database for drills |
| Secrets | `DATABASE_URL`, `HEALTH_DETAILS_TOKEN` (detailed health output), `APP_ORIGIN`; `PAYMENT_MODE=disabled` |
| Size for the alpha gate | 50 concurrent players: 1–2 vCPU and 2 GB RAM for API + worker, a small managed Postgres |
| Access | Deploys only from `main`; one owner account; 2FA on the provider account |

## Options

| | A. One VPS with Docker Compose | B. App platform + managed Postgres | C. Big-cloud managed services |
|---|---|---|---|
| Shape | One Linux server runs API, worker and Postgres from `docker-compose.yml` | Platform runs the image as two services; provider runs Postgres | Container service + managed Postgres in one cloud account |
| Setup work | Most: OS updates, TLS, backups, monitoring are ours | Least: TLS, deploys and backups are built in | Medium: more settings, IAM and networking |
| Backups and restore drill | Our cron + off-site copy; drill script works as is | Provider snapshots; drill script works against a copy | Provider snapshots and point-in-time restore |
| Cost shape | Lowest fixed monthly cost | Per-service monthly cost, grows with plan tier | Usage-based, hardest to cap |
| Fits when | Budget is the main limit and someone owns server upkeep | Fastest path to a stable alpha with little ops time | Plan to scale far past alpha on the same cloud |

Recommendation for the closed alpha: **B**, because it gives HTTPS, deploys and database backups without
server upkeep. **A** is the fallback if the monthly budget must stay at its lowest.

## Decisions needed from the owner

1. Option and provider.
2. Region (closest to most alpha players, for example an EU region for players in Türkiye).
3. Monthly budget ceiling and who holds the provider account and billing.
4. Staging domain name.
5. Backup retention (at least 7 days suggested) and who may restore.

## After the decision (no spend before it)

1. Create the services and the database; set the secrets above.
2. `npm run db:migrate`, start API and worker, `npm run wait:ready` with `HEALTH_DETAILS_TOKEN`.
3. Run `npm run test:staging`, the mixed load (`SCENARIO=mixed VUS=50 DURATION_SECONDS=1800`) and the backup/restore drill with `scripts/restore-smoke.mjs`.
4. Record the run links in `STAGING_GO_NO_GO.md`.
