# Clears this app's data on the emulator: signed out, no local orders, first-run state.
# The API's data is the API kit's to reset.
. "$PSScriptRoot/lib.ps1"
. "$PSScriptRoot/config.ps1"

if (-not (Test-Booted)) { Write-Step "reset: $Serial is not running, nothing to clear"; exit 0 }
# adb shell output can end lines with a carriage return, so trim before comparing.
$installed = @((Test-Adb @('shell', 'pm', 'list', 'packages', $Package)).Output -split "`n" | ForEach-Object { $_.Trim() })
if ($installed -contains "package:$Package") {
  Invoke-Adb @('shell', 'pm', 'clear', $Package) | Out-Null
  Write-Step "reset: cleared $Package data"
} else {
  Write-Step "reset: $Package not installed yet"
}
