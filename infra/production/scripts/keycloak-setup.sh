#!/usr/bin/env bash
# Lets the API delete a person's login when they delete their account: fine-grained permission "manage users" for the client
# plannu-account-admin, and nothing else. Same result as infra/keycloak/account-admin-permissions.sh, without opening the admin
# API: it runs inside the Keycloak container. Safe to run again. deploy.sh runs it on the first deploy.
source "$(dirname "$0")/lib.sh"

dc exec -T keycloak bash -s <<'INSIDE'
set -euo pipefail
export KC_OPTS="-Xms32m -Xmx96m"
kc() { /opt/keycloak/bin/kcadm.sh "$@" --config /tmp/kcadm.config; }
trap 'rm -f /tmp/kcadm.config' EXIT
id_of() { kc get "$1" -r plannu -q "$2" --fields id --format csv --noquotes; }
export KC_CLI_PASSWORD="$KC_BOOTSTRAP_ADMIN_PASSWORD"
kc config credentials --server http://localhost:8080 --realm master --user "$KC_BOOTSTRAP_ADMIN_USERNAME" >/dev/null

client="$(id_of clients clientId=plannu-account-admin)"
rs="clients/$(id_of clients clientId=admin-permissions)/authz/resource-server"
if [ -z "$(id_of "$rs/policy" name=account-admin-client)" ]; then
  kc create "$rs/policy/client" -r plannu -b "{\"name\":\"account-admin-client\",\"logic\":\"POSITIVE\",\"decisionStrategy\":\"UNANIMOUS\",\"clients\":[\"$client\"]}" >/dev/null
fi
policy="$(id_of "$rs/policy" name=account-admin-client)"
if [ -z "$(id_of "$rs/policy" name=account-admin-manage-users)" ]; then
  kc create "$rs/permission/scope" -r plannu -b "{\"name\":\"account-admin-manage-users\",\"logic\":\"POSITIVE\",\"decisionStrategy\":\"UNANIMOUS\",\"resourceType\":\"Users\",\"scopes\":[\"manage\"],\"policies\":[\"$policy\"]}" >/dev/null
fi
echo "ok: plannu-account-admin só gerencia usuários do realm plannu"
INSIDE
