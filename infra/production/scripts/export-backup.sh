#!/usr/bin/env bash
# Writes one backup (default: the newest) as a tar to the output, to keep a copy OUTSIDE this server. From your computer:
#   ssh plannu@server 'cd plannu && infra/production/scripts/export-backup.sh' > plannu-backup.tar
source "$(dirname "$0")/lib.sh"
name="${1:-$(dc exec -T backup sh -c 'ls -1 /backups | grep "^20" | tail -1' | tr -d '\r')}"
[[ "$name" =~ ^20[0-9_-]+$ ]] || die "nenhum backup para exportar."
[ ! -t 1 ] || die "redirecione a saída para um arquivo: export-backup.sh > plannu-backup.tar"
dc exec -T backup tar -C /backups -cf - "$name"
