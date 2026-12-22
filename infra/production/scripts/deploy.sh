#!/usr/bin/env bash
# Puts the code of this folder in production: builds the images, makes a backup, starts, checks. Run it again to update.
# Usage: scripts/deploy.sh             (the version is the current git commit)
#        scripts/deploy.sh --no-build  (the images came from another computer: scripts/ship-images.sh)
source "$(dirname "$0")/lib.sh"

previous="$(current_release)"
if [ -z "${DEPLOY_TAG:-}" ]; then
  [ -z "$(git status --porcelain)" ] || die "há mudanças sem commit nesta pasta; o servidor só publica o que está no git."
  DEPLOY_TAG="$(git rev-parse --short=12 HEAD)"
fi
export PLANNU_TAG="$DEPLOY_TAG"

case "$(value PLANNU_DEMO_ENABLED)" in "" | true) ;; *) die "PLANNU_DEMO_ENABLED: use true, ou deixe vazio para desligar." ;; esac
case "$(value ASAAS_API_KEY)" in '$'*) grep -q "^ASAAS_API_KEY='" .env || die "ASAAS_API_KEY começa com \$: escreva entre aspas simples." ;; esac
dc config --quiet || die "o .env está incompleto (veja a linha acima)."

prefix="$(value IMAGE_PREFIX)"; prefix="${prefix:-plannu}"
if [ "${1:-}" = "--no-build" ]; then
  for image in web api keycloak backup; do
    docker image inspect "$prefix/$image:$PLANNU_TAG" >/dev/null 2>&1 || die "falta a imagem $prefix/$image:$PLANNU_TAG. Rode scripts/ship-images.sh no seu computador, no mesmo commit."
  done
else
  say "Construindo a versão $PLANNU_TAG (a primeira vez leva vários minutos)"
  dc build
  docker builder prune -f --filter until=72h >/dev/null # the build cache would fill the disk
fi

if [ -n "$previous" ] && running postgres; then
  say "Backup antes de mudar"
  dc exec -T backup backup.sh || die "o backup falhou; nada foi mudado."
fi

say "Subindo"
if ! start_and_wait; then
  echo "A versão $PLANNU_TAG não ficou de pé. Logs: docker compose -f infra/production/compose.yml logs --tail 100 <serviço>" >&2
  [ -z "$previous" ] || echo "Para voltar à $previous: infra/production/scripts/rollback.sh $previous" >&2
  exit 1
fi

if [ -z "$previous" ]; then
  say "Ajustando as permissões no Keycloak (só na primeira vez)"
  scripts/keycloak-setup.sh
fi

say "Conferindo"
smoke || die "a versão subiu, mas uma verificação falhou."
[ "$PLANNU_TAG" = "$previous" ] || echo "$PLANNU_TAG" >>"$RELEASES"

# Keeps the images of the last three versions to go back to.
tail -3 "$RELEASES" >"$RELEASES.keep"
head -n -3 "$RELEASES" | grep -vxFf "$RELEASES.keep" | sort -u | while read -r old; do
  for image in web api keycloak backup; do docker image rm "$prefix/$image:$old" >/dev/null 2>&1 || true; done
done || true
rm -f "$RELEASES.keep"

say "No ar: https://$(value APP_DOMAIN) (versão $PLANNU_TAG)"
