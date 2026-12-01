#!/usr/bin/sh
set -eu
BACKUP_FILE="${1:?Usage: scripts/restore-db.sh <backup.dump> [docker-compose-pilot.yml]}"
COMPOSE_FILE="${2:-docker-compose.pilot.yml}"
test -f "$BACKUP_FILE"
docker compose -f "$COMPOSE_FILE" --env-file .env.pilot cp "$BACKUP_FILE" postgres:/tmp/yascai-restore.dump
docker compose -f "$COMPOSE_FILE" --env-file .env.pilot exec -T postgres sh -lc 'set -e; createdb -U "$POSTGRES_USER" yascai_restore; pg_restore -U "$POSTGRES_USER" -d yascai_restore --clean --if-exists --no-owner /tmp/yascai-restore.dump'
docker compose -f "$COMPOSE_FILE" --env-file .env.pilot exec -T postgres rm -f /tmp/yascai-restore.dump
printf 'Backup restored into isolated yascai_restore database\n'
