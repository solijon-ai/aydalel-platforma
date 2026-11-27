# Makefile'ning Windows uchun nusxasi. Ishlatish: ./make.ps1 test
# Platforma admini: ./make.ps1 platform-admin ism@kompaniya.uz
param([Parameter(Position = 0)][string]$Target = "help", [Parameter(Position = 1)][string]$Arg = "")

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

function Invoke-Compose { docker compose --env-file .env -f infra/compose.yaml @args; if ($LASTEXITCODE) { exit $LASTEXITCODE } }
function Invoke-Uv { uv run @args; if ($LASTEXITCODE) { exit $LASTEXITCODE } }
function Start-Infra { Invoke-Compose up -d --wait postgres redis }

switch ($Target) {
    "dev"         { Invoke-Compose --profile app up -d --build --wait }
    "infra"       { Start-Infra }
    "down"        { Invoke-Compose --profile app --profile tools down }
    "test"        { Start-Infra; Invoke-Uv pytest }
    "lint"        { Invoke-Uv ruff check .; Invoke-Uv ruff format --check .; Invoke-Uv mypy }
    "fmt"         { Invoke-Uv ruff check --fix .; Invoke-Uv ruff format . }
    "migrate"     { Start-Infra; Invoke-Uv alembic upgrade head }
    "seed-demo"   { Start-Infra; Invoke-Uv alembic upgrade head; Invoke-Uv python -m platform_core.cli seed-demo }
    "platform-admin" {
        if (-not $Arg) { "Email kerak: ./make.ps1 platform-admin ism@kompaniya.uz"; exit 1 }
        Start-Infra; Invoke-Uv alembic upgrade head; Invoke-Uv python -m platform_core.cli platform-admin --email $Arg
    }
    "backup"      { Invoke-Compose --profile tools run --rm --build backup backup.sh }
    "backup-test" { Invoke-Compose --profile tools run --rm --build backup restore_test.sh }
    default       { "Buyruqlar: dev, infra, down, test, lint, fmt, migrate, seed-demo, platform-admin <email>, backup, backup-test" }
}
