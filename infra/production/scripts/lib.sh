# shellcheck shell=bash
# Shared by the scripts of this folder (sourced, not run).
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
RELEASES=.releases

die() { echo "ERRO: $*" >&2; exit 1; }
say() { echo "==> $*"; }

[ -f .env ] || die "falta o arquivo infra/production/.env. Rode scripts/init-env.sh."

# The value of one variable of .env, without the quotes around it.
value() { sed -n "s/^$1=//p" .env | tail -1 | tr -d '\r' | sed -E "s/^'(.*)'\$/\1/; s/^\"(.*)\"\$/\1/"; }

current_release() { [ -f "$RELEASES" ] && tail -1 "$RELEASES" || true; }

export PLANNU_TAG="${PLANNU_TAG:-$(current_release)}"
# compose.override.yml (not in git) is the place for what only your server needs.
files=(-f compose.yml)
[ ! -f compose.override.yml ] || files+=(-f compose.override.yml)
# The images of this folder. The live demo is a container of its own, only where it is on.
images=(web api keycloak backup)
if [ "$(value PLANNU_DEMO_ENABLED)" = true ]; then
  files+=(--profile demo)
  images+=(web-demo)
fi
dc() { docker compose --env-file .env "${files[@]}" "$@"; }

# Is a service running right now?
running() { [ -n "$(dc ps --status running -q "$1" 2>/dev/null)" ]; }

start_and_wait() {
  if ! dc up -d --no-build --remove-orphans --wait --wait-timeout 300; then
    dc ps >&2
    return 1
  fi
}

# The three addresses, asked from the server itself through caddy (DNS is not needed for this).
smoke() {
  local port app auth api code
  port="$(value HTTPS_PORT)"; port="${port:-443}"
  app="$(value APP_DOMAIN)"; auth="$(value AUTH_DOMAIN)"; api="$(value API_DOMAIN)"
  check() { # what, expected status, host, path, more of curl
    # -k: right after the first start the certificate may still be on its way; scripts/deploy.sh says how to check it.
    # A proxy that started before what is behind it answers 502 for some seconds: only a wrong answer that stays is a failure.
    for _ in 1 2 3 4 5 6; do
      code="$(curl -ks "${@:5}" -o /dev/null -m 15 -w '%{http_code}' --connect-to "$3:443:127.0.0.1:$port" "https://$3$4" || true)"
      [ "$code" != "$2" ] || break
      sleep 5
    done
    [ "$code" = "$2" ] || { echo "FALHOU: $1 (esperado $2, veio $code)" >&2; return 1; }
    echo "ok: $1"
  }
  # The first start asks Let's Encrypt for the certificates: give it up to two minutes.
  for _ in $(seq 1 24); do
    curl -ks -o /dev/null -m 5 --connect-to "$app:443:127.0.0.1:$port" "https://$app/robots.txt" && break
    sleep 5
  done
  # The webhook does not exist while billing is off.
  local webhook=404
  [ "$(value PLANNU_BILLING_ENABLED)" != true ] || webhook=401
  check "site" 200 "$app" / &&
    { [ "$(value PLANNU_DEMO_ENABLED)" != true ] || check "demonstração" 200 "$app" /demo; } &&
    check "login" 200 "$auth" /realms/plannu/.well-known/openid-configuration &&
    check "console do Keycloak fechado" 404 "$auth" /realms/master/.well-known/openid-configuration &&
    check "webhook do Asaas sem token recusado" "$webhook" "$api" /billing/webhook -H "content-type: application/json" -d "{}" &&
    check "resto da API fechado" 404 "$api" /me
}
