<#
.SYNOPSIS
    Starts the UAE PriceCompare local sandbox (FastAPI API + Next.js web) without Docker.
.DESCRIPTION
    Idempotent: skips any service already listening on its port. Logs go to logs/.
    Registered as the Windows Scheduled Task "UAE PriceCompare Local Stack" so the
    local API and web app come back automatically after login/reboot.
.PARAMETER Stop
    Stop the local API (port 8000) and web (port 3000) processes.
#>
param([switch]$Stop)

$ErrorActionPreference = 'Stop'

$root    = Split-Path -Parent $PSScriptRoot
$apiDir  = Join-Path $root 'apps\api'
$webDir  = Join-Path $root 'apps\web'
$logsDir = Join-Path $root 'logs'
New-Item -ItemType Directory -Force -Path $logsDir | Out-Null

function Test-Port([int]$Port) {
    return [bool](Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue)
}

function Stop-Port([int]$Port) {
    $conns = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
    foreach ($c in $conns) {
        Stop-Process -Id $c.OwningProcess -Force -ErrorAction SilentlyContinue
    }
}

if ($Stop) {
    Stop-Port 8000
    Stop-Port 3000
    Write-Host 'Stopped local API (8000) and web (3000).'
    return
}

function Write-Status($msg) {
    $line = "[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] $msg"
    Add-Content -Path (Join-Path $logsDir 'startup.log') -Value $line
    Write-Host $line
}

Write-Status '=== Launch check ==='

if (-not (Test-Port 8000)) {
    $python = Join-Path $apiDir '.venv\Scripts\python.exe'
    if (-not (Test-Path $python)) { throw "Python venv not found: $python" }

    $env:DATABASE_URL = 'sqlite:///./sandbox.db'
    $env:SECRET_KEY = 'sandbox-secret-key-1234567890abcd-LOCAL'
    $env:ADMIN_BOOTSTRAP_EMAIL = 'admin@localhost.test'
    $env:ADMIN_BOOTSTRAP_PASSWORD = 'Admin123!ChangeMe'
    $env:CORS_ORIGINS = 'http://localhost:3000,http://localhost'
    $env:PUBLIC_BASE_URL = 'http://localhost:3000'
    $env:APP_ENV = 'sandbox'

    $p = Start-Process -FilePath $python `
        -ArgumentList '-m','uvicorn','app.main:app','--host','127.0.0.1','--port','8000' `
        -WorkingDirectory $apiDir -WindowStyle Hidden `
        -RedirectStandardOutput (Join-Path $logsDir 'api.out.log') `
        -RedirectStandardError (Join-Path $logsDir 'api.err.log') `
        -PassThru
    Write-Status "Started API (PID $($p.Id)) on http://localhost:8000"
} else {
    Write-Status 'API already listening on port 8000; skipping.'
}

if (-not (Test-Port 3000)) {
    $node = 'C:\nvm4w\nodejs\node.exe'
    $nextBin = Join-Path $webDir 'node_modules\next\dist\bin\next'
    if (-not (Test-Path $node)) { $node = (Get-Command node -ErrorAction Stop).Source }
    if (-not (Test-Path $nextBin)) { throw "Next.js not installed: $nextBin (run npm install in apps\web)" }

    $env:NEXT_PUBLIC_API_BASE_URL = 'http://localhost:8000/api/v1'

    $p = Start-Process -FilePath $node `
        -ArgumentList "`"$nextBin`"",'start','-H','127.0.0.1','-p','3000' `
        -WorkingDirectory $webDir -WindowStyle Hidden `
        -RedirectStandardOutput (Join-Path $logsDir 'web.out.log') `
        -RedirectStandardError (Join-Path $logsDir 'web.err.log') `
        -PassThru
    Write-Status "Started Web (PID $($p.Id)) on http://localhost:3000"
} else {
    Write-Status 'Web already listening on port 3000; skipping.'
}
