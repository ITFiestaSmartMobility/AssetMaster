<#
.SYNOPSIS
  Installs or updates the AssetCoreITAM Windows Service using NSSM (Non-Sucking Service Manager).
  Run this script from an Administrator PowerShell prompt after running build-windows.ps1.

.PARAMETER ServiceName
  Name of the Windows Service (default: AssetCoreITAM).

.PARAMETER NssmPath
  Optional full path to nssm.exe if not already in system PATH.

.EXAMPLE
  .\deploy\iis\install-service.ps1
#>

[CmdletBinding()]
param(
  [string]$ServiceName = 'AssetCoreITAM',
  [string]$NssmPath = ''
)

$ErrorActionPreference = 'Stop'

# Ensure Administrator privileges
$currentPrincipal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $currentPrincipal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  throw "Please run this script in an elevated (Run as Administrator) PowerShell terminal."
}

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$AppRoot = (Resolve-Path (Join-Path $ScriptDir '..\..')).Path
$ServerEntry = Join-Path $AppRoot 'dist-server\server.mjs'

if (-not (Test-Path $ServerEntry)) {
  throw "Server bundle not found at $ServerEntry. Run .\deploy\iis\build-windows.ps1 first."
}

if (-not (Test-Path (Join-Path $AppRoot '.env'))) {
  throw ".env file not found in $AppRoot. Configure .env before installing the production service."
}

# Locate node.exe
$nodeCmd = Get-Command node.exe -ErrorAction SilentlyContinue
if (-not $nodeCmd) {
  throw "node.exe not found in PATH."
}
$NodeExe = $nodeCmd.Source

# Locate nssm.exe
if (-not $NssmPath) {
  $nssmCmd = Get-Command nssm.exe -ErrorAction SilentlyContinue
  if ($nssmCmd) {
    $NssmPath = $nssmCmd.Source
  } elseif (Test-Path 'C:\nssm\win64\nssm.exe') {
    $NssmPath = 'C:\nssm\win64\nssm.exe'
  } elseif (Test-Path 'C:\Tools\nssm\win64\nssm.exe') {
    $NssmPath = 'C:\Tools\nssm\win64\nssm.exe'
  } else {
    throw "nssm.exe not found. Download NSSM from https://nssm.cc/download, extract to C:\nssm, or pass -NssmPath."
  }
}

$LogsDir = Join-Path $AppRoot 'logs'
if (-not (Test-Path $LogsDir)) {
  New-Item -ItemType Directory -Path $LogsDir | Out-Null
}

$existing = Get-Service -Name $ServiceName -ErrorAction SilentlyContinue
if ($existing) {
  Write-Host "Updating existing service '$ServiceName'..." -ForegroundColor Yellow
  if ($existing.Status -eq 'Running') {
    Stop-Service -Name $ServiceName -Force
  }
  & $NssmPath set $ServiceName Application "$NodeExe"
  & $NssmPath set $ServiceName AppParameters "`"$ServerEntry`""
} else {
  Write-Host "Installing new service '$ServiceName'..." -ForegroundColor Cyan
  & $NssmPath install $ServiceName "$NodeExe" "`"$ServerEntry`""
}

& $NssmPath set $ServiceName DisplayName "AssetCore ITAM Backend Service"
& $NssmPath set $ServiceName Description "Multi-tenant IT Asset Management Express API & Frontend Server"
& $NssmPath set $ServiceName AppDirectory "$AppRoot"
& $NssmPath set $ServiceName AppEnvironmentExtra "NODE_ENV=production" "HOST=127.0.0.1" "PORT=3000"
& $NssmPath set $ServiceName Start SERVICE_AUTO_START
& $NssmPath set $ServiceName AppStdout (Join-Path $LogsDir 'service-stdout.log')
& $NssmPath set $ServiceName AppStderr (Join-Path $LogsDir 'service-stderr.log')
& $NssmPath set $ServiceName AppRotateFiles 1
& $NssmPath set $ServiceName AppRotateOnline 1
& $NssmPath set $ServiceName AppRotateBytes 10485760
& $NssmPath set $ServiceName AppRestartDelay 5000

Start-Service -Name $ServiceName
Start-Sleep -Seconds 3

$svc = Get-Service -Name $ServiceName
Write-Host "Service '$ServiceName' status: $($svc.Status)" -ForegroundColor Green

try {
  $health = Invoke-RestMethod -Uri 'http://127.0.0.1:3000/api/health' -TimeoutSec 5
  Write-Host "Health check response: $($health | ConvertTo-Json -Compress)" -ForegroundColor Green
} catch {
  Write-Warning "Service started, but health check on http://127.0.0.1:3000/api/health did not respond yet. Check $LogsDir\service-stderr.log"
}
