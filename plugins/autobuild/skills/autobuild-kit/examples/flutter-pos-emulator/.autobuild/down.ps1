# Stops the app, and the emulator if this kit started it. Leaves physical devices on.
. "$PSScriptRoot/lib.ps1"
. "$PSScriptRoot/config.ps1"

if (Test-Booted) { Test-Adb @('shell', 'am', 'force-stop', $Package) | Out-Null }
if (Test-Path (Join-Path $StateDir 'emulator.pid')) {
  Test-Adb @('emu', 'kill') | Out-Null
  Start-Sleep -Seconds 3
  Stop-Background 'emulator'
}
Exit-MachineLock "emulator-$EmuPort"
Write-Step 'down'
