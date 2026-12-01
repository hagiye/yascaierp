param(
  [string]$ComposeFile = "docker-compose.pilot.yml",
  [string]$OutputDirectory = "backups"
)
$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force -Path $OutputDirectory | Out-Null
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$file = Join-Path $OutputDirectory ("yascai-$stamp.dump")
docker compose -f $ComposeFile --env-file .env.pilot exec -T postgres sh -lc 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc -f /tmp/yascai.dump'
docker compose -f $ComposeFile --env-file .env.pilot cp postgres:/tmp/yascai.dump "$file"
docker compose -f $ComposeFile --env-file .env.pilot exec -T postgres rm -f /tmp/yascai.dump
Write-Output "Backup written to $file"
