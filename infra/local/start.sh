#!/usr/bin/env bash
# Installs, updates or starts Plannu on this computer. Needs only Docker. Safe to run again: it keeps the data and the passwords.
# On Windows run it in Git Bash: bash infra/local/start.sh
set -euo pipefail
cd "$(dirname "$0")"

docker info >/dev/null 2>&1 || { echo "ERRO: o Docker não respondeu. Abra o Docker Desktop (ou ligue o serviço) e rode de novo." >&2; exit 1; }
docker compose version >/dev/null 2>&1 || { echo "ERRO: falta o Docker Compose v2 (docker compose)." >&2; exit 1; }

if [ ! -f .env ]; then
  secret() { od -An -N32 -tx1 /dev/urandom | tr -d ' \n'; }
  umask 077
  # All at once at the end: a run cut short never leaves half of a file.
  content="$(
    echo "# Created by start.sh. Without these passwords the saved data does not open: keep this file."
    for name in POSTGRES_PASSWORD APP_DB_PASSWORD KEYCLOAK_DB_PASSWORD KEYCLOAK_ADMIN_PASSWORD AUTH_SECRET PLANNU_BFF_SECRET PLANNU_WEB_CLIENT_SECRET PLANNU_ACCOUNT_ADMIN_CLIENT_SECRET; do
      echo "$name=$(secret)"
    done
    # Ports are recorded by the login on the first start: choose others before it, as in WEB_PORT=5185 ./start.sh
    echo "WEB_PORT=${WEB_PORT:-5175}"
    echo "LOGIN_PORT=${LOGIN_PORT:-8180}"
    echo "API_PORT=${API_PORT:-8080}"
    echo "MAIL_PORT=${MAIL_PORT:-8025}"
  )"
  printf '%s\n' "$content" >.env
  echo "==> Senhas sorteadas em infra/local/.env"
fi

echo "==> Construindo e subindo (a primeira vez leva vários minutos)"
docker compose up -d --build --wait --wait-timeout 600

port() { sed -n "s/^$1=//p" .env; }
echo "==> Plannu no ar: http://localhost:$(port WEB_PORT)"
echo "    O e-mail com o link de acesso chega em http://localhost:$(port MAIL_PORT)"
