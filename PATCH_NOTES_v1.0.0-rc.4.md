# ORVANTA v1.0.0-rc.4 — CI Backup/Restore Verification

## Added
- GitHub Actions now installs PostgreSQL 16 client tools and provisions a separate disposable restore database.
- CI executes the guarded `pg_dump` → `pg_restore` → SQL invariant flow after staging smoke and read-load checks.
- The backup drill checks row-count parity for `schema_migrations`, `users`, `empires`, `planets`, `wallets` and `wallet_ledger`.
- CI evidence captures the restore report even when a drill assertion fails; the dump itself remains in the ephemeral runner temp directory.
- Release notes and GDD document the new operator and CI workflow.

## Verification boundaries
- Local static/unit verification and shell syntax are executed in the authoring environment.
- The authoring environment has no PostgreSQL client binaries or live database, so an actual dump/restore is not executed here.
- GitHub Actions configuration is not considered passed until a real run completes and its report artifact is reviewed.
- Source writes should be quiesced during a deterministic restore drill because row-count parity is evaluated against the source after restore.

## Release decision
Staging-only candidate. This release does not authorize invited alpha or public production. Browser E2E, 50-user load, six-hour soak, worker restart, container security scan, moderation tooling, privacy/legal approval and real CI evidence remain open.
