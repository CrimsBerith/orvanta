#!/usr/bin/env bash
set -Eeuo pipefail

# Destructive only against the explicitly named RESTORE_DATABASE_URL.
: "${DATABASE_URL:?Set DATABASE_URL to the source STAGING database}"
: "${RESTORE_DATABASE_URL:?Set RESTORE_DATABASE_URL to a separate disposable restore database}"
: "${ORVANTA_SOURCE_IS_STAGING:?Set ORVANTA_SOURCE_IS_STAGING=YES only for a staging source}"
: "${ORVANTA_BACKUP_RESTORE_CONFIRM:?Set ORVANTA_BACKUP_RESTORE_CONFIRM=YES after reviewing both database URLs}"

[[ "$ORVANTA_SOURCE_IS_STAGING" == "YES" ]] || { echo "Refusing: source is not explicitly marked staging." >&2; exit 2; }
[[ "$ORVANTA_BACKUP_RESTORE_CONFIRM" == "YES" ]] || { echo "Refusing: explicit confirmation missing." >&2; exit 2; }

source_db="$(node -e 'const u=new URL(process.argv[1]); process.stdout.write(decodeURIComponent(u.pathname.slice(1)))' "$DATABASE_URL")"
restore_db="$(node -e 'const u=new URL(process.argv[1]); process.stdout.write(decodeURIComponent(u.pathname.slice(1)))' "$RESTORE_DATABASE_URL")"
[[ -n "$source_db" && -n "$restore_db" ]] || { echo "Both URLs must include database names." >&2; exit 2; }
[[ "$source_db" != "$restore_db" ]] || { echo "Refusing: source and restore database names must differ." >&2; exit 2; }

backup_dir="${BACKUP_DIR:-./artifacts/backups}"
mkdir -p "$backup_dir"
chmod 700 "$backup_dir"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
backup_file="$backup_dir/orvanta-staging-$stamp.dump"
report_file="$backup_dir/orvanta-restore-drill-$stamp.txt"
umask 077

command -v pg_dump >/dev/null || { echo "pg_dump is required." >&2; exit 2; }
command -v pg_restore >/dev/null || { echo "pg_restore is required." >&2; exit 2; }
command -v psql >/dev/null || { echo "psql is required." >&2; exit 2; }

echo "Creating encrypted-at-rest storage is an infrastructure responsibility; this script creates a permission-restricted custom-format dump."
echo "Source database: $source_db"
echo "Restore database: $restore_db"
pg_dump --format=custom --no-owner --no-acl --file "$backup_file" "$DATABASE_URL"
chmod 600 "$backup_file"
pg_restore --clean --if-exists --no-owner --no-acl --exit-on-error --single-transaction --dbname "$RESTORE_DATABASE_URL" "$backup_file"
psql "$RESTORE_DATABASE_URL" -X -v ON_ERROR_STOP=1 -f scripts/restore-invariants.sql > "$report_file"

# Row-count parity is a cheap but useful guard against incomplete logical restores.
# These core tables exist after the full migration set and exercise player/game/economy data.
for table in schema_migrations users empires planets wallets wallet_ledger; do
  source_count="$(psql "$DATABASE_URL" -X -A -t -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM public.${table}")"
  restored_count="$(psql "$RESTORE_DATABASE_URL" -X -A -t -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM public.${table}")"
  source_count="$(printf '%s' "$source_count" | tr -d '[:space:]')"
  restored_count="$(printf '%s' "$restored_count" | tr -d '[:space:]')"
  if [[ "$source_count" != "$restored_count" ]]; then
    echo "Restore row-count mismatch for ${table}: source=${source_count}, restored=${restored_count}" >&2
    exit 1
  fi
  printf 'row_count_%s=%s\n' "$table" "$restored_count" | tee -a "$report_file"
done

{
  printf 'PASS\n'
  printf 'source_database=%s\n' "$source_db"
  printf 'restore_database=%s\n' "$restore_db"
  printf 'backup_file=%s\n' "$backup_file"
  printf 'backup_bytes=%s\n' "$(wc -c < "$backup_file" | tr -d ' ')"
  printf 'completed_at_utc=%s\n' "$stamp"
} | tee -a "$report_file"
echo "Backup/restore drill passed. Keep the dump and report under the staging retention policy."
