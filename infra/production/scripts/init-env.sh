#!/usr/bin/env bash
# Creates infra/production/.env from .env.example with a random value in every secret of our own. Never overwrites one.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -e .env ] && { echo "infra/production/.env já existe: nada foi mudado." >&2; exit 1; }
umask 077
while IFS= read -r line; do
  case "$line" in
    POSTGRES_PASSWORD= | APP_DB_PASSWORD= | KEYCLOAK_DB_PASSWORD= | KEYCLOAK_ADMIN_PASSWORD= | AUTH_SECRET= | PLANNU_BFF_SECRET= | \
      PLANNU_WEB_CLIENT_SECRET= | PLANNU_DEMO_CLIENT_SECRET= | PLANNU_ACCOUNT_ADMIN_CLIENT_SECRET= | ASAAS_WEBHOOK_TOKEN=)
      echo "$line$(openssl rand -hex 32)" ;;
    *) echo "$line" ;;
  esac
done <.env.example >.env
echo "Criado infra/production/.env (só o seu usuário lê). Os segredos internos já estão preenchidos; complete o resto."
