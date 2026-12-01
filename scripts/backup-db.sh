#!/usr/bin/sh
set -eu
COMPOSE_FILE="${1:-docker-compose.pilot.yml}"
OUT="${2:-backups}"
mkdir -p "$OUT"
STAMP="$(date -u +%Y%m%d-%H%M%S)"
FILE="$OUT/yascai-$STAMP.dump"
docker compose -f "$COMPOSE_FILE" --env-file .env.pilot exec -T postgres sh -lc 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc -f /tmp/yascai.dump'
docker compose -f "$COMPOSE_FILE" --env-file .env.pilot cp postgres:/tmp/yascai.dump "$FILE"
docker compose -f "$COMPOSE_FILE" --env-file .env.pilot exec -T postgres rm -f /tmp/yascai.dump
printf 'Backup written to %s\n' "$FILE"
