#!/bin/bash
# Oylik tiklash sinovi: eng oxirgi zaxirani vaqtinchalik bazaga tiklaydi va tekshiradi.
# Ishchi bazaga tegmaydi.
set -euo pipefail

: "${BACKUP_PASSPHRASE:?BACKUP_PASSPHRASE berilmagan}"
BACKUP_DIR="${BACKUP_DIR:-/backups}"
SCRATCH_DB="restore_test_$(date -u +%s)"

latest="$(ls -1t "$BACKUP_DIR"/*.dump.enc 2>/dev/null | head -n 1 || true)"
if [ -z "$latest" ]; then
  echo "XATO: $BACKUP_DIR ichida zaxira topilmadi" >&2
  exit 1
fi
echo "Tiklanayotgan zaxira: $latest"

cleanup() { dropdb --if-exists --maintenance-db=postgres "$SCRATCH_DB" >/dev/null 2>&1 || true; }
trap cleanup EXIT

createdb --maintenance-db=postgres "$SCRATCH_DB"
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BACKUP_PASSPHRASE -in "$latest" \
  | pg_restore --no-owner --exit-on-error --dbname "$SCRATCH_DB"

q() { psql --dbname "$SCRATCH_DB" --tuples-only --no-align --command "$1"; }

tables="$(q "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public'")"
version="$(q "SELECT version_num FROM alembic_version")"
unprotected="$(q "
  SELECT count(*) FROM pg_class c
  JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'tenant_id' AND NOT a.attisdropped
  WHERE c.relkind = 'r' AND c.relnamespace = 'public'::regnamespace
    AND NOT (c.relrowsecurity AND c.relforcerowsecurity)")"
tenants="$(q "SELECT count(*) FROM tenants")"

echo "Jadvallar: $tables | migratsiya: $version | tenantlar: $tenants | RLS'siz tenant jadvallari: $unprotected"

if [ "$tables" -lt 5 ] || [ -z "$version" ] || [ "$unprotected" -ne 0 ]; then
  echo "XATO: tiklangan baza tekshiruvdan o'tmadi" >&2
  exit 1
fi
echo "Tiklash sinovi muvaffaqiyatli."
