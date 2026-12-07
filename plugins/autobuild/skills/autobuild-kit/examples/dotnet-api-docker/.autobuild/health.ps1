# Exit 0 only if the API, the database and WireMock all answer now. Checks once.
. "$PSScriptRoot/lib.ps1"
. "$PSScriptRoot/config.ps1"

if (-not (Test-Http "$ApiUrl/health")) { Fail "the API is not answering at $ApiUrl/health" }
if (-not (Test-SqlHealthy)) { Fail "SQL Server (Docker project $ComposeProject) is not running or not healthy" }
if ((Invoke-Native 'docker' ($ComposeBase + $SqlCmd + @('-d', $Database, '-b', '-Q', 'SELECT 1'))).Code -ne 0) { Fail "database $Database does not exist or does not answer; run reset.ps1" }
if (-not (Test-Http "$WireMockUrl/__admin/health")) { Fail "WireMock is not answering at $WireMockUrl" }
Write-Step 'healthy'
