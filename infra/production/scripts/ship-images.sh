#!/usr/bin/env bash
# For a server too small to build: builds the images on YOUR computer, for the architecture of the server, and sends them over
# SSH. No registry and no extra account. No secret leaves the server: only its NEXT_PUBLIC_ values (they go in the pages) and whether the demo is on are read.
# Usage, from your computer: infra/production/scripts/ship-images.sh plannu@server [folder on the server, default: plannu]
# Then, on the server and in the same commit: infra/production/scripts/deploy.sh --no-build
set -euo pipefail
cd "$(dirname "$0")/.."
[ $# -ge 1 ] || { echo "uso: ship-images.sh usuario@servidor [pasta]" >&2; exit 1; }
server="$1"; folder="${2:-plannu}"
if [ -z "${DEPLOY_TAG:-}" ]; then
  [ -z "$(git status --porcelain)" ] || { echo "ERRO: há mudanças sem commit; o que não está no git não vai para o servidor." >&2; exit 1; }
  DEPLOY_TAG="$(git rev-parse --short=12 HEAD)"
fi
export PLANNU_TAG="$DEPLOY_TAG"

arch="$(ssh "$server" "docker version --format '{{.Server.Arch}}'" | tr -d '\r')"
case "$arch" in amd64 | arm64) ;; *) echo "ERRO: arquitetura inesperada no servidor: $arch" >&2; exit 1 ;; esac
export DOCKER_DEFAULT_PLATFORM="linux/$arch"

# compose.yml asks for every required value even to build: placeholders here, never used by the images.
settings=.ship.env # a relative path also works in Git Bash on Windows
trap 'rm -f "$settings"' EXIT
sed -E 's/^(APP_DOMAIN|AUTH_DOMAIN|API_DOMAIN|ACME_EMAIL|SMTP_HOST|MAIL_FROM_ADDRESS|AUTH_SECRET|[A-Z_]*_PASSWORD|[A-Z_]*_SECRET)=$/\1=unused/' .env.example |
  grep -vE '^(NEXT_PUBLIC_|IMAGE_PREFIX|PLANNU_DEMO_ENABLED)' >"$settings"
ssh "$server" "grep -E '^(NEXT_PUBLIC_[A-Z_]+|IMAGE_PREFIX|PLANNU_DEMO_ENABLED)=' '$folder/infra/production/.env'" | tr -d '\r' >>"$settings"
prefix="$(sed -n 's/^IMAGE_PREFIX=//p' "$settings" | tail -1)"; prefix="${prefix:-plannu}"
images=("$prefix/web:$PLANNU_TAG" "$prefix/api:$PLANNU_TAG" "$prefix/keycloak:$PLANNU_TAG" "$prefix/backup:$PLANNU_TAG"); profile=()
if grep -q '^PLANNU_DEMO_ENABLED=true' "$settings"; then
  images+=("$prefix/web-demo:$PLANNU_TAG"); profile=(--profile demo)
fi

echo "==> Construindo a versão $PLANNU_TAG para linux/$arch"
docker compose --env-file "$settings" -f compose.yml "${profile[@]}" build
echo "==> Enviando as imagens (algumas centenas de MB)"
docker save "${images[@]}" | gzip | ssh "$server" 'gunzip | docker load'
echo "==> Agora, no servidor: cd $folder && git pull && infra/production/scripts/deploy.sh --no-build"
