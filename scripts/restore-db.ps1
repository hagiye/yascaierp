param(
  [Parameter(Mandatory=$true)][string]$BackupFile,
  [string]$ComposeFile = "docker-compose.pilot.yml"
)
$ErrorActionPreference = "Stop"
if (!(Test-Path $BackupFile)) { throw "Backup file not found: $BackupFile" }
docker compose -f $ComposeFile --env-file .env.pilot cp "$BackupFile" postgres:/tmp/yascai-restore.dump
docker compose -f $ComposeFile --env-file .env.pilot exec -T postgres sh -lc 'set -e; createdb -U "$POSTGRES_USER" yascai_restore; pg_restore -U "$POSTGRES_USER" -d yascai_restore --clean --if-exists --no-owner /tmp/yascai-restore.dump'
docker compose -f $ComposeFile --env-file .env.pilot exec -T postgres rm -f /tmp/yascai-restore.dump
Write-Output "Backup restored into isolated yascai_restore database"
