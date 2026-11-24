#!/bin/bash
# Klaster birinchi marta yaratilganda superuser nomidan ishlaydi.
# Ilova rollari superuser EMAS va BYPASSRLS huquqiga ega EMAS (CLAUDE.md 4.1).
set -euo pipefail

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres <<SQL
CREATE ROLE app_owner  LOGIN PASSWORD '${APP_OWNER_PASSWORD}'  NOSUPERUSER NOBYPASSRLS NOCREATEROLE;
CREATE ROLE app_user   LOGIN PASSWORD '${APP_USER_PASSWORD}'   NOSUPERUSER NOBYPASSRLS NOCREATEROLE;
CREATE ROLE app_worker LOGIN PASSWORD '${APP_WORKER_PASSWORD}' NOSUPERUSER NOBYPASSRLS NOCREATEROLE IN ROLE app_user;

CREATE DATABASE platform      OWNER app_owner;
CREATE DATABASE platform_test OWNER app_owner;

REVOKE ALL ON DATABASE platform, platform_test FROM PUBLIC;
GRANT CONNECT ON DATABASE platform, platform_test TO app_user, app_worker;
SQL
