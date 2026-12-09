<#
.SYNOPSIS
  Builds AssetCore ITAM for production on Windows 11 (React client bundle + standalone Node server bundle).

.EXAMPLE
  .\deploy\iis\build-windows.ps1
#>

[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$AppRoot = (Resolve-Path (Join-Path $ScriptDir '..\..')).Path
Set-Location $AppRoot

Write-Host "=== AssetCore ITAM — Windows Production Build ===" -ForegroundColor Cyan
Write-Host "Application Root: $AppRoot"

# 1. Verify Node.js & npm
$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
$npmCmd = Get-Command npm.cmd -ErrorAction SilentlyContinue
if (-not $nodeCmd -or -not $npmCmd) {
  throw "Node.js and npm must be installed and available in PATH. Install Node.js 22 LTS from https://nodejs.org/"
}

$nodeVersion = & node -v
Write-Host "Detected Node.js: $nodeVersion"

# 2. Install dependencies
if (Test-Path (Join-Path $AppRoot 'package-lock.json')) {
  Write-Host "Installing dependencies via npm ci..." -ForegroundColor Yellow
  & npm.cmd ci
} else {
  Write-Host "Installing dependencies via npm install..." -ForegroundColor Yellow
  & npm.cmd install
}
if ($LASTEXITCODE -ne 0) { throw "npm install failed." }

# 3. Clean previous build artifacts
foreach ($dir in @('dist', 'dist-server')) {
  $target = Join-Path $AppRoot $dir
  if (Test-Path $target) {
    Remove-Item -Recurse -Force $target
  }
}

# 4. Build Vite frontend + esbuild production Node server bundle
Write-Host "Compiling frontend (dist/) and server (dist-server/server.mjs)..." -ForegroundColor Yellow
& npm.cmd run build:prod
if ($LASTEXITCODE -ne 0) { throw "Production build failed." }

# 5. Verify build outputs
$distIndex = Join-Path $AppRoot 'dist\index.html'
$serverBundle = Join-Path $AppRoot 'dist-server\server.mjs'
if (-not (Test-Path $distIndex)) { throw "Missing frontend build artifact: $distIndex" }
if (-not (Test-Path $serverBundle)) { throw "Missing server build artifact: $serverBundle" }

# 6. Ensure logs directory exists
$logsDir = Join-Path $AppRoot 'logs'
if (-not (Test-Path $logsDir)) {
  New-Item -ItemType Directory -Path $logsDir | Out-Null
}

# 7. Bootstrap .env template if missing
$envFile = Join-Path $AppRoot '.env'
$envExample = Join-Path $AppRoot '.env.example'
if (-not (Test-Path $envFile) -and (Test-Path $envExample)) {
  Copy-Item $envExample $envFile
  Write-Host ""
  Write-Host "[ACTION REQUIRED] Created .env from .env.example." -ForegroundColor Magenta
  Write-Host "Edit $envFile before starting the Windows service:" -ForegroundColor Magenta
  Write-Host "  - Set HOST=127.0.0.1 and PORT=3000"
  Write-Host "  - Set DB_SERVER, DB_PORT=1433, DB_USER, DB_PASSWORD, DB_NAME, DB_TRUST_CERT=true (for local SQL Express)"
  Write-Host "  - Set a strong random JWT_SECRET"
}

Write-Host ""
Write-Host "Build completed successfully." -ForegroundColor Green
Write-Host "  Frontend bundle : $AppRoot\dist"
Write-Host "  Server entrypoint: $serverBundle"
