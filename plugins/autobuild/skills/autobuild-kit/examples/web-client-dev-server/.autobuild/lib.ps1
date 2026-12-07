# Shared helpers for this kit's scripts. Dot-source it first: . "$PSScriptRoot/lib.ps1"
# Works in Windows PowerShell 5.1 and PowerShell 7. Keep this file the same in every
# repo's kit (it is copied from the autobuild plugin's template); put repo-specific
# code in config.ps1 and the scripts, not here.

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

# Runs a step and turns any error in it into one Fail line naming the step.
# Wrap flows that call Invoke-RestMethod, Invoke-WebRequest or .NET methods.
function Invoke-Checked([string]$Name, [scriptblock]$Script) {
  try { & $Script }
  catch { Fail "${Name}: $($_.Exception.Message)" }
}

# Runs a native program (docker, adb, git, dotnet...) and returns its exit code
# and output. Use this instead of calling the program with 2> or *> redirects:
# in Windows PowerShell 5.1 with $ErrorActionPreference = 'Stop', redirected
# stderr from a program becomes a terminating error and a stack trace.
function Invoke-Native([string]$Exe, [string[]]$Arguments = @()) {
  $old = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  $global:LASTEXITCODE = 0
  try { $out = @(& $Exe @Arguments 2>&1 | ForEach-Object { "$_" }) }
  finally { $ErrorActionPreference = $old }
  return [pscustomobject]@{ Code = $LASTEXITCODE; Output = ($out -join [Environment]::NewLine).Trim() }
}

# Like Invoke-Native, but fails the script with the program's last output line.
function Invoke-NativeOrFail([string]$Exe, [string[]]$Arguments = @()) {
  $r = Invoke-Native $Exe $Arguments
  if ($r.Code -ne 0) {
    $last = ($r.Output -split "`n" | Where-Object { $_.Trim() } | Select-Object -Last 1)
    Fail "$Exe $($Arguments -join ' ') failed (exit $($r.Code)): $last"
  }
  return $r.Output
}

# Ports move by AUTOBUILD_PORT_OFFSET so two copies of a stack can run side by side,
# if the README says the kit supports that.
function Get-PortOffset {
  if ($env:AUTOBUILD_PORT_OFFSET) { return [int]$env:AUTOBUILD_PORT_OFFSET }
  return 0
}
function Get-Port([int]$Base) { return $Base + (Get-PortOffset) }

# Where client kits find the API: AUTOBUILD_API_URL if set, else the API kit's
# documented default (moved by the port offset).
function Get-ApiUrl([int]$DefaultPort = 5080) {
  if ($env:AUTOBUILD_API_URL) { return $env:AUTOBUILD_API_URL.TrimEnd('/') }
  return "http://localhost:$(Get-Port $DefaultPort)"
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

# The entries in local-files.txt, without comments.
function Get-LocalFileEntries {
  $list = Join-Path $KitRoot 'local-files.txt'
  if (-not (Test-Path $list)) { return @() }
  return @(Get-Content $list | ForEach-Object { ($_ -replace '#.*$', '').Trim() } | Where-Object { $_ })
}

# Checks every entry in local-files.txt: a path relative to the repo root, or
# env:NAME for an environment variable. Fails with the full list of what is missing.
function Assert-LocalFiles {
  $missing = @()
  foreach ($t in Get-LocalFileEntries) {
    if ($t.StartsWith('env:')) {
      $name = $t.Substring(4)
      if (-not [Environment]::GetEnvironmentVariable($name)) { $missing += "environment variable $name" }
    } elseif (-not (Test-Path (Join-Path $RepoRoot $t))) {
      $missing += $t
    }
  }
  if ($missing.Count -gt 0) {
    Fail ("missing local files (see .autobuild/local-files.txt; in a new worktree run copy-local.ps1 first): " + ($missing -join ', '))
  }
}

# Copies the files local-files.txt lists, and .autobuild/local.env, from another
# checkout of this repo (normally the main one) into this one. For new worktrees,
# which git creates without them. Files already here are kept. Never prints contents.
function Copy-LocalFiles([string]$From) {
  if (-not $From -or -not (Test-Path $From)) { Fail "copy-local: source checkout not found: $From" }
  $src = (Resolve-Path $From).Path
  if ($src -eq (Resolve-Path $RepoRoot).Path) { Fail 'copy-local: the source is this checkout' }
  $paths = @(Get-LocalFileEntries | Where-Object { -not $_.StartsWith('env:') }) + '.autobuild/local.env'
  $copied = 0; $absent = @()
  foreach ($rel in ($paths | Select-Object -Unique)) {
    $from = Join-Path $src $rel
    $to = Join-Path $RepoRoot $rel
    if (Test-Path $to) { continue }
    if (-not (Test-Path $from)) { if ($rel -ne '.autobuild/local.env') { $absent += $rel }; continue }
    New-Item -ItemType Directory -Force -Path (Split-Path $to -Parent) | Out-Null
    Copy-Item -Path $from -Destination $to -Recurse -Force
    $copied++
  }
  if ($absent.Count -gt 0) { Fail ("copy-local: not in $src either: " + ($absent -join ', ')) }
  Write-Step "copy-local: copied $copied item(s) from $src"
}

function Assert-Command([string]$Name, [string]$Hint) {
  if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) { Fail "$Name is not installed or not on PATH. $Hint" }
}

# Docker must answer. If Docker Desktop is installed but not running (after a
# restart or an update), start it and wait, since nobody may be there to do it.
function Assert-Docker([int]$TimeoutSec = 240) {
  Assert-Command 'docker' 'Install Docker Desktop.'
  if ((Invoke-Native 'docker' @('info')).Code -eq 0) { return }
  $exe = Join-Path $env:ProgramFiles 'Docker\Docker\Docker Desktop.exe'
  if (-not (Test-Path $exe)) { Fail 'Docker is not running, and Docker Desktop was not found to start it.' }
  Write-Step 'Docker is not running; starting Docker Desktop'
  Start-Process -FilePath $exe | Out-Null
  $deadline = (Get-Date).AddSeconds($TimeoutSec)
  while ((Get-Date) -lt $deadline) {
    Start-Sleep -Seconds 5
    if ((Invoke-Native 'docker' @('info')).Code -eq 0) { Write-Step 'Docker is up'; return }
  }
  Fail "Docker Desktop did not start within $TimeoutSec seconds"
}

# True if a URL answers with anything below 500 (a 404 still means it is up). Never fails.
function Test-Http([string]$Url, [int]$TimeoutSec = 5) {
  try {
    $r = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec $TimeoutSec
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
  if (Get-Process -Id $procId -ErrorAction SilentlyContinue) { Invoke-Native 'taskkill' @('/PID', "$procId", '/T', '/F') | Out-Null }
  Remove-Item $pidFile -Force
  Write-Step "$Name stopped"
}

# For kits that can only run once per machine (one emulator, a fixed port): up
# takes this lock and down releases it, so a second worktree's up fails clearly
# instead of fighting over the same thing. The lock names the checkout holding it.
function Enter-MachineLock([string]$Name) {
  $file = Join-Path ([IO.Path]::GetTempPath()) "autobuild-$Name.lock"
  if (Test-Path $file) {
    $holder = (Get-Content $file -Raw).Trim()
    if ($holder -and $holder -ne $RepoRoot -and (Test-Path $holder)) {
      Fail "$Name is in use by the kit in $holder. Run its down.ps1 first, or use that checkout."
    }
  }
  Set-Content -Path $file -Value $RepoRoot
}
function Exit-MachineLock([string]$Name) {
  $file = Join-Path ([IO.Path]::GetTempPath()) "autobuild-$Name.lock"
  if ((Test-Path $file) -and ((Get-Content $file -Raw).Trim() -eq $RepoRoot)) { Remove-Item $file -Force }
}
