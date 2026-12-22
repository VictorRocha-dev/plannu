#!/usr/bin/env bash
# Puts a backup back: both databases and the attachments. Everything written after it is LOST, and the site is off meanwhile.
# Usage: scripts/restore.sh              lists the backups
#        scripts/restore.sh <name>       asks you to type the name again
#        scripts/restore.sh <file.tar>   first brings in a backup made by export-backup.sh (a new server)
source "$(dirname "$0")/lib.sh"

[ -n "$PLANNU_TAG" ] || die "nenhuma versão no ar ainda: rode scripts/deploy.sh até ele dizer No ar, e só depois restaure."
dc up -d --no-build --wait postgres backup >/dev/null
if [ $# -eq 0 ]; then
  dc exec -T backup sh -c 'ls -1 /backups | grep "^20" || echo "nenhum backup"'
  exit 0
fi

name="$1"
if [ -f "$OLDPWD/$name" ] || [ -f "$name" ]; then
  file="$name"; [ -f "$file" ] || file="$OLDPWD/$name"
  name="$(tar -tf "$file" | head -1 | cut -d/ -f1)"
  [[ "$name" =~ ^20[0-9_-]+$ ]] || die "$1 não é um arquivo do export-backup.sh."
  dc exec -T backup tar -C /backups -xf - <"$file"
fi
[[ "$name" =~ ^20[0-9_-]+$ ]] || die "nome de backup inválido: $name"
dc exec -T backup sh -c "cd /backups/$name && sha256sum -c SHA256SUMS" || die "o backup $name não existe ou está corrompido; nada foi mudado."

if [ "${RESTORE_CONFIRM:-}" != "$name" ]; then
  echo "Isto apaga os dados de agora e volta para $name."
  read -r -p "Digite $name para continuar: " typed
  [ "$typed" = "$name" ] || die "cancelado; nada foi mudado."
fi

say "Guardando o estado de agora, para o caso de arrependimento"
dc exec -T backup backup.sh || say "Não deu para guardar (banco novo ou quebrado); seguindo"

say "Parando o site, a API e o login"
dc stop web api login-proxy keycloak

for pair in plannu:plannu keycloak:keycloak; do
  db="${pair%:*}"; owner="${pair#*:}"
  say "Restaurando o banco $db"
  dc exec -T backup sh -euc "dropdb --if-exists --force $db; createdb --owner=$owner $db; pg_restore --exit-on-error --single-transaction --dbname=$db /backups/$name/$db.dump"
done

say "Restaurando os anexos"
dc exec -T backup cat "/backups/$name/files.tar.gz" |
  dc run --rm -T --no-deps --entrypoint sh api -euc 'find /data/files -mindepth 1 -delete; tar -xzf - -C /data/files'

say "Subindo"
start_and_wait || die "os dados voltaram, mas um serviço não ficou de pé."
smoke || die "os dados voltaram, mas uma verificação falhou."
say "Restaurado: $name. Refaça as exclusões de conta pedidas depois dessa data (docs/deploy.md, Backup)."
