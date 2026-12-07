# Exit 0 only if the API answers, the emulator is booted and the app is running.
. "$PSScriptRoot/lib.ps1"
. "$PSScriptRoot/config.ps1"

if (-not (Test-Http "$ApiUrl/health")) { Fail "API at $ApiUrl is not answering" }
if (-not (Test-Booted))               { Fail "$Serial is not booted" }
if (-not (Test-AppRunning))           { Fail "$Package is not running on $Serial" }
Write-Step 'healthy'
