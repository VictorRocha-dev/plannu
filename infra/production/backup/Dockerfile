# Daily backup: pg_dump of both databases and the attachments. Same major version of Postgres as the server.
FROM postgres:18.7-alpine
RUN apk add --no-cache tzdata \
  && adduser -D -H -u 10001 plannu \
  && install -d -o plannu -g plannu -m 700 /backups
COPY --chmod=755 backup.sh schedule.sh /usr/local/bin/
USER plannu
# Healthy while the last good backup is less than 26 hours old.
HEALTHCHECK --interval=60s --timeout=5s --start-period=120s CMD find /backups/last-success -mmin -1560 | grep -q .
ENTRYPOINT ["schedule.sh"]
