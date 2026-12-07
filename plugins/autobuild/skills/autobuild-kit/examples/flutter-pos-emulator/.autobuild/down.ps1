# Stops the app, and the emulator if this kit started it. Leaves physical devices on.
. "$PSScriptRoot/lib.ps1"
. "$PSScriptRoot/config.ps1"

if (Test-Booted) { adb -s $Serial shell am force-stop $Package 2>$null | Out-Null }
if (Test-Path (Join-Path $StateDir 'emulator.pid')) {
  adb -s $Serial emu kill 2>$null | Out-Null
  Start-Sleep -Seconds 3
  Stop-Background 'emulator'
}
Write-Step 'down'
