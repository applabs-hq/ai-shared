# Checks the API, starts the emulator if needed, builds, installs and launches the app.
param([switch]$SkipBuild)
. "$PSScriptRoot/lib.ps1"
. "$PSScriptRoot/config.ps1"
Import-LocalEnv
Assert-LocalFiles
Assert-Command 'adb' 'Install the Android SDK platform-tools and put them on PATH.'

if (-not (Test-Http "$ApiUrl/health")) { Fail "the API at $ApiUrl is not answering. Start the API kit first (its .autobuild/up.ps1)." }

# One kit per emulator: a second checkout's up fails here instead of sharing it.
if (-not $env:AUTOBUILD_ANDROID_SERIAL) { Enter-MachineLock "emulator-$EmuPort" }

if (-not (Test-Booted)) {
  if ($env:AUTOBUILD_ANDROID_SERIAL) { Fail "device $Serial is not connected and booted. This kit does not start physical devices." }
  Assert-Command 'emulator' 'Put the Android SDK emulator folder on PATH.'
  Write-Step "starting emulator $Avd on port $EmuPort"
  Start-Background 'emulator' 'emulator' @('-avd', $Avd, '-port', "$EmuPort", '-no-snapshot-save', '-no-boot-anim', '-no-audio')
  $deadline = (Get-Date).AddMinutes(4)
  while (-not (Test-Booted)) {
    if ((Get-Date) -gt $deadline) { Fail "emulator $Serial did not finish booting within 4 minutes (log: .autobuild/.state/emulator.log)" }
    Start-Sleep -Seconds 3
  }
}

if (-not $SkipBuild) {
  Write-Step "building debug APK against $ApiUrlForApp"
  Invoke-Flutter @('build', 'apk', '--debug', "--dart-define=API_BASE_URL=$ApiUrlForApp")
}
if (-not (Test-Path $Apk)) { Fail "no APK at $Apk. Run without -SkipBuild." }

Write-Step 'installing and launching'
Invoke-Adb @('install', '-r', $Apk) | Out-Null
Invoke-Adb @('shell', 'monkey', '-p', $Package, '-c', 'android.intent.category.LAUNCHER', '1') | Out-Null

$deadline = (Get-Date).AddSeconds(30)
while (-not (Test-AppRunning)) {
  if ((Get-Date) -gt $deadline) { Fail "$Package did not start" }
  Start-Sleep -Seconds 1
}
Write-Step "up. App $Package on $Serial, talking to $ApiUrlForApp"
