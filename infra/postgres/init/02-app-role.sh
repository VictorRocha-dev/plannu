#!/bin/sh
# Runs once, when the Postgres volume is created: the role the API connects with at runtime.
# It does not own any table and cannot bypass Row Level Security; Flyway (the owner) creates the schema and grants it access.
set -eu

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname plannu <<SQL
CREATE ROLE plannu_app LOGIN PASSWORD '${APP_DB_PASSWORD}' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
SQL
