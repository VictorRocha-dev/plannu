#!/usr/bin/env bash
# Gives the service account of plannu-account-admin only what deleting an account needs, with fine-grained admin permissions v2
# (Keycloak 26.8): the "manage" scope on users instead of the realm-management role manage-users. Safe to run again.
# What it gains: the account can no longer assign roles (so no plannu-admin), nor impersonate, nor touch clients, groups or
# the realm. What it does NOT stop (Keycloak has no "delete only" scope): "manage" still lets it edit a user, so a stolen
# secret could change someone's e-mail and then ask for a login link to it. See docs/account-deletion.md.
#
# Usage: KC_URL=http://localhost:8180 KC_ADMIN=admin KC_ADMIN_PASSWORD=... infra/keycloak/account-admin-permissions.sh [realm]
set -euo pipefail
REALM="${1:-plannu}"
KC_URL="${KC_URL:?set KC_URL}"
CLIENT="plannu-account-admin"
json() { python -c "import sys,json;d=json.load(sys.stdin);$1"; }

TOKEN=$(curl -fsS -X POST "$KC_URL/realms/master/protocol/openid-connect/token" -d grant_type=password -d client_id=admin-cli \
  -d "username=${KC_ADMIN:?set KC_ADMIN}" --data-urlencode "password=${KC_ADMIN_PASSWORD:?set KC_ADMIN_PASSWORD}" | json "print(d['access_token'])")
H=(-H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json")
api() { curl -fsS "${H[@]}" "$@"; }

# 1. Turn the permissions on for the realm (creates the admin-permissions client).
api "$KC_URL/admin/realms/$REALM" | json "d['adminPermissionsEnabled']=True;print(json.dumps(d))" \
  | api -X PUT --data-binary @- "$KC_URL/admin/realms/$REALM" >/dev/null

CID=$(api "$KC_URL/admin/realms/$REALM/clients?clientId=$CLIENT" | json "print(d[0]['id'])")
AP=$(api "$KC_URL/admin/realms/$REALM/clients?clientId=admin-permissions" | json "print(d[0]['id'])")
RS="$KC_URL/admin/realms/$REALM/clients/$AP/authz/resource-server"

# 2. A policy that names the client, and a permission that gives it "manage" on all users.
if [ "$(api "$RS/policy?name=account-admin-client" | json "print(len(d))")" = "0" ]; then
  api -X POST -d "{\"name\":\"account-admin-client\",\"type\":\"client\",\"logic\":\"POSITIVE\",\"decisionStrategy\":\"UNANIMOUS\",\"clients\":[\"$CID\"]}" "$RS/policy/client" >/dev/null
fi
PID=$(api "$RS/policy?name=account-admin-client" | json "print(d[0]['id'])")
if [ "$(api "$RS/policy?name=account-admin-manage-users" | json "print(len(d))")" = "0" ]; then
  api -X POST -d "{\"name\":\"account-admin-manage-users\",\"type\":\"scope\",\"logic\":\"POSITIVE\",\"decisionStrategy\":\"UNANIMOUS\",\"resourceType\":\"Users\",\"scopes\":[\"manage\"],\"policies\":[\"$PID\"]}" "$RS/permission/scope" >/dev/null
fi

# 3. Take the broad role away.
SA=$(api "$KC_URL/admin/realms/$REALM/clients/$CID/service-account-user" | json "print(d['id'])")
RM=$(api "$KC_URL/admin/realms/$REALM/clients?clientId=realm-management" | json "print(d[0]['id'])")
ROLE=$(api "$KC_URL/admin/realms/$REALM/clients/$RM/roles/manage-users")
if api "$KC_URL/admin/realms/$REALM/users/$SA/role-mappings/clients/$RM" | grep -q '"manage-users"'; then
  api -X DELETE -d "[$ROLE]" "$KC_URL/admin/realms/$REALM/users/$SA/role-mappings/clients/$RM" >/dev/null
fi

# 4. Admin events: every call this account makes is recorded (who, what, which user id), so a misuse can be seen.
api "$KC_URL/admin/realms/$REALM" | json "d['adminEventsEnabled']=True;d['adminEventsDetailsEnabled']=False;d.setdefault('attributes',{})['adminEventsExpiration']='2592000';print(json.dumps(d))" \
  | api -X PUT --data-binary @- "$KC_URL/admin/realms/$REALM" >/dev/null
echo "ok: $CLIENT can only manage users in realm $REALM; admin events are on (30 days)"
