#!/bin/sh
# Runs once, when the Postgres volume is created: gives Keycloak its own role and database.
set -eu

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname plannu <<SQL
CREATE ROLE keycloak LOGIN PASSWORD '${KEYCLOAK_DB_PASSWORD}';
CREATE DATABASE keycloak OWNER keycloak;
SQL
