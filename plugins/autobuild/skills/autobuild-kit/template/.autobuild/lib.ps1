# Shared helpers for this kit's scripts. Dot-source it first: . "$PSScriptRoot/lib.ps1"
# Works in Windows PowerShell 5.1 and PowerShell 7. Keep this file the same in every
# repo's kit (it is copied from the autobuild plugin's template); put repo-specific
# code in the scripts, not here.

$ErrorActionPreference = 'Stop'
$KitRoot  = $PSScriptRoot
$RepoRoot = Split-Path $PSScriptRoot -Parent
$StateDir = Join-Path $KitRoot '.state'          # git-ignored: pids, logs, selftest evidence
New-Item -ItemType Directory -Force -Path $StateDir | Out-Null

function Write-Step([string]$Message) { Write-Host "autobuild> $Message" }

# One line on stderr, then a non-zero exit. Every script fails this way, so the
# caller (an agent) gets a reason, not a stack trace.
function Fail([string]$Message) {
  [Console]::Error.WriteLine("autobuild: $Message")
  exit 1
}

# Ports move by AUTOBUILD_PORT_OFFSET so two copies of a stack can run side by side,
# if the README says the kit supports that.
function Get-Port([int]$Base) {
  $offset = 0
  if ($env:AUTOBUILD_PORT_OFFSET) { $offset = [int]$env:AUTOBUILD_PORT_OFFSET }
  return $Base + $offset
}

# Loads KEY=VALUE lines from .autobuild/local.env (git-ignored) into this process.
# Values are never printed.
function Import-LocalEnv {
  $file = Join-Path $KitRoot 'local.env'
  if (-not (Test-Path $file)) { return }
  foreach ($line in Get-Content $file) {
    $t = $line.Trim()
    if (-not $t -or $t.StartsWith('#') -or -not $t.Contains('=')) { continue }
    $i = $t.IndexOf('=')
    [Environment]::SetEnvironmentVariable($t.Substring(0, $i).Trim(), $t.Substring($i + 1).Trim(), 'Process')
  }
}

# Checks every entry in local-files.txt: a path relative to the repo root, or
# env:NAME for an environment variable. Fails with the full list of what is missing.
function Assert-LocalFiles {
  $list = Join-Path $KitRoot 'local-files.txt'
  if (-not (Test-Path $list)) { return }
  $missing = @()
  foreach ($line in Get-Content $list) {
    $t = ($line -replace '#.*$', '').Trim()
    if (-not $t) { continue }
    if ($t.StartsWith('env:')) {
      $name = $t.Substring(4)
      if (-not [Environment]::GetEnvironmentVariable($name)) { $missing += "environment variable $name" }
    } elseif (-not (Test-Path (Join-Path $RepoRoot $t))) {
      $missing += $t
    }
  }
  if ($missing.Count -gt 0) {
    Fail ("missing local files (see .autobuild/local-files.txt): " + ($missing -join ', '))
  }
}

function Assert-Command([string]$Name, [string]$Hint) {
  if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) { Fail "$Name is not installed or not on PATH. $Hint" }
}

function Assert-Docker {
  Assert-Command 'docker' 'Install Docker Desktop.'
  docker info *> $null
  if ($LASTEXITCODE -ne 0) { Fail 'Docker Desktop is not running. Start it and try again.' }
}

# True if a URL answers with anything below 500 (a 404 still means it is up). Never fails.
function Test-Http([string]$Url) {
  try {
    $r = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 5
    return ($r.StatusCode -lt 500)
  } catch {
    $resp = $_.Exception.Response
    return [bool]($resp -and [int]$resp.StatusCode -lt 500)
  }
}

# Waits until Test-Http passes, or fails the script.
function Wait-Http([string]$Url, [int]$TimeoutSec = 120) {
  $deadline = (Get-Date).AddSeconds($TimeoutSec)
  while ((Get-Date) -lt $deadline) {
    if (Test-Http $Url) { return }
    Start-Sleep -Seconds 2
  }
  Fail "$Url did not answer within $TimeoutSec seconds"
}

# Runs another of this kit's scripts and stops if it fails.
function Invoke-Kit([string]$Name, [string[]]$Arguments = @()) {
  $global:LASTEXITCODE = 0
  & (Join-Path $KitRoot "$Name.ps1") @Arguments
  if ($LASTEXITCODE -ne 0) { Fail "$Name.ps1 failed (exit $LASTEXITCODE)" }
}

# Where selftest and reviewers put proof. A reviewer sets AUTOBUILD_EVIDENCE_DIR
# to the job's evidence/<item-id>/ folder; selftest defaults to .state/selftest-evidence.
function Get-EvidenceDir {
  $dir = $env:AUTOBUILD_EVIDENCE_DIR
  if (-not $dir) { $dir = Join-Path $StateDir 'selftest-evidence' }
  New-Item -ItemType Directory -Force -Path $dir | Out-Null
  return $dir
}

# Starts a long-running process in the background, logging to .state/<name>.log,
# and records its pid so down.ps1 can stop exactly that process.
function Start-Background([string]$Name, [string]$FilePath, [string[]]$Arguments, [string]$WorkingDirectory = $RepoRoot) {
  $log = Join-Path $StateDir "$Name.log"
  $p = Start-Process -FilePath $FilePath -ArgumentList $Arguments -WorkingDirectory $WorkingDirectory `
        -RedirectStandardOutput $log -RedirectStandardError "$log.err" -PassThru -WindowStyle Hidden
  Set-Content -Path (Join-Path $StateDir "$Name.pid") -Value $p.Id
  Write-Step "$Name started (pid $($p.Id), log .autobuild/.state/$Name.log)"
}

function Stop-Background([string]$Name) {
  $pidFile = Join-Path $StateDir "$Name.pid"
  if (-not (Test-Path $pidFile)) { return }
  $procId = [int](Get-Content $pidFile)
  # /T stops the child processes too (dotnet run, flutter run and npm start each spawn one).
  if (Get-Process -Id $procId -ErrorAction SilentlyContinue) { taskkill /PID $procId /T /F *> $null }
  Remove-Item $pidFile -Force
  Write-Step "$Name stopped"
}
