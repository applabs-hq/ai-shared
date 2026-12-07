# Settings shared by this kit's scripts. Dot-source after lib.ps1.
# EXAMPLE values: check the package id and paths against the real app.
$Package    = 'nz.example.pos.next'
$AppDir     = Join-Path $RepoRoot 'apps/pos'
$Apk        = Join-Path $AppDir 'build/app/outputs/flutter-apk/app-debug.apk'
$Avd        = 'autobuild_pos_tablet'
$EmuPort    = 5560
$Serial     = if ($env:AUTOBUILD_ANDROID_SERIAL) { $env:AUTOBUILD_ANDROID_SERIAL } else { "emulator-$EmuPort" }
$ApiUrl     = if ($env:API_URL) { $env:API_URL } else { 'http://localhost:5080' }
# The emulator reaches the host's localhost as 10.0.2.2.
$ApiUrlForApp = $ApiUrl -replace '//(localhost|127\.0\.0\.1)', '//10.0.2.2'

function Invoke-Adb([string[]]$Arguments) {
  $out = adb -s $Serial @Arguments 2>&1
  if ($LASTEXITCODE -ne 0) { Fail "adb $($Arguments -join ' ') failed: $out" }
  return $out
}

function Invoke-Flutter([string[]]$Arguments) {
  Push-Location $AppDir
  try {
    if (Get-Command 'fvm' -ErrorAction SilentlyContinue) { fvm flutter @Arguments } else { flutter @Arguments }
    if ($LASTEXITCODE -ne 0) { Fail "flutter $($Arguments -join ' ') failed" }
  } finally { Pop-Location }
}

function Test-Booted {
  $state = "$(adb -s $Serial get-state 2>$null)".Trim()
  if ($state -ne 'device') { return $false }
  return ((adb -s $Serial shell getprop sys.boot_completed 2>$null) -match '1')
}

function Test-AppRunning { return [bool]((adb -s $Serial shell pidof $Package 2>$null) -match '\d') }

# UI automation through uiautomator. Flutter widgets show up through their
# Semantics labels (content-desc) and text, so give key widgets labels.
function Get-UiDump {
  Invoke-Adb @('shell', 'uiautomator', 'dump', '/sdcard/autobuild-ui.xml') | Out-Null
  [xml](Invoke-Adb @('exec-out', 'cat', '/sdcard/autobuild-ui.xml') | Out-String)
}

function Find-UiNode([string]$Label, [int]$TimeoutSec = 30) {
  $deadline = (Get-Date).AddSeconds($TimeoutSec)
  while ((Get-Date) -lt $deadline) {
    $node = (Get-UiDump).SelectNodes('//node') | Where-Object { $_.text -eq $Label -or $_.'content-desc' -eq $Label } | Select-Object -First 1
    if ($node) { return $node }
    Start-Sleep -Seconds 1
  }
  Fail "nothing labelled '$Label' on screen within $TimeoutSec seconds"
}

function Invoke-Tap($Node) {
  if ($Node.bounds -notmatch '\[(\d+),(\d+)\]\[(\d+),(\d+)\]') { Fail "node has no bounds" }
  $x = [int][math]::Floor(([int]$Matches[1] + [int]$Matches[3]) / 2)
  $y = [int][math]::Floor(([int]$Matches[2] + [int]$Matches[4]) / 2)
  Invoke-Adb @('shell', 'input', 'tap', "$x", "$y") | Out-Null
}

function Send-Text([string]$Text) {
  Invoke-Adb @('shell', 'input', 'text', ($Text -replace ' ', '%s')) | Out-Null
}

function Save-Screenshot([string]$Path) {
  # exec-out keeps the PNG bytes intact; Windows PowerShell's pipeline would not.
  cmd /c "adb -s $Serial exec-out screencap -p > `"$Path`""
  if ($LASTEXITCODE -ne 0 -or -not (Test-Path $Path)) { Fail "screenshot failed: $Path" }
}
