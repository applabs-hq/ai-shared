# Exit 0 only if the dev server serves the app and the API answers. Checks once.
. "$PSScriptRoot/lib.ps1"
. "$PSScriptRoot/config.ps1"

if (-not (Test-Http $AppUrl))          { Fail "the portal is not answering at $AppUrl" }
if (-not (Test-Http "$ApiUrl/health")) { Fail "the API is not answering at $ApiUrl" }
Write-Step 'healthy'
