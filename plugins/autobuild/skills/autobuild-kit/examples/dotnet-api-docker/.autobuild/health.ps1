# Exit 0 only if the API, the database and WireMock all answer.
. "$PSScriptRoot/lib.ps1"
. "$PSScriptRoot/config.ps1"

Wait-Http "$ApiUrl/health" 10
Invoke-Sql 'SELECT 1' $Database | Out-Null
Wait-Http "$WireMockUrl/__admin/health" 10
Write-Step 'healthy'
