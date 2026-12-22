#!/usr/bin/env bash
# Goes back to a version that was already deployed, with its images. The database is NOT taken back: migrations only add, and
# the older version runs on the newer schema. If a migration broke data, use restore.sh with the backup deploy.sh made.
# Usage: scripts/rollback.sh [version]      (default: the one before the current)
source "$(dirname "$0")/lib.sh"

from="$(current_release)"
to="${1:-$(grep -vxF "$from" "$RELEASES" 2>/dev/null | tail -1 || true)}"
[ -n "$to" ] || die "não há versão anterior registrada."
prefix="$(value IMAGE_PREFIX)"; prefix="${prefix:-plannu}"
for image in web api keycloak backup; do
  docker image inspect "$prefix/$image:$to" >/dev/null 2>&1 || die "a imagem $prefix/$image:$to não está mais neste servidor."
done

say "Voltando de $from para $to"
export PLANNU_TAG="$to"
start_and_wait || die "a versão $to não ficou de pé."
smoke || die "a versão $to subiu, mas uma verificação falhou."
echo "$to" >>"$RELEASES"
say "No ar: versão $to"
