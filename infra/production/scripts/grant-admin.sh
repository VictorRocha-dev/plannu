#!/usr/bin/env bash
# Opens the admin panel (/admin) to a person who already signed in once.
# Usage: scripts/grant-admin.sh person@example.com
source "$(dirname "$0")/lib.sh"
[ $# -eq 1 ] || die "uso: scripts/grant-admin.sh pessoa@exemplo.com"

dc exec -T -e "PERSON=$1" keycloak bash -s <<'INSIDE'
set -euo pipefail
export KC_OPTS="-Xms32m -Xmx96m"
trap 'rm -f /tmp/kcadm.config' EXIT
kc() { /opt/keycloak/bin/kcadm.sh "$@" --config /tmp/kcadm.config; }
export KC_CLI_PASSWORD="$KC_BOOTSTRAP_ADMIN_PASSWORD"
kc config credentials --server http://localhost:8080 --realm master --user "$KC_BOOTSTRAP_ADMIN_USERNAME" >/dev/null
kc add-roles -r plannu --uusername "$PERSON" --rolename plannu-admin
echo "ok: a pessoa precisa sair e entrar de novo"
INSIDE
