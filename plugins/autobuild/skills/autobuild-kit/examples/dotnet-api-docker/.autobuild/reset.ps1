# Fresh database with schema and seed, cleared WireMock log. Restarts the API if it was running.
. "$PSScriptRoot/lib.ps1"
. "$PSScriptRoot/config.ps1"
Assert-Docker

$apiWasRunning = Test-Path (Join-Path $StateDir 'api.pid')
if ($apiWasRunning) { Stop-Background 'api' }   # it holds connections that block DROP DATABASE

Invoke-Compose @('up', '-d', 'sql', 'wiremock')
Wait-SqlHealthy

Write-Step "recreating database $Database"
Invoke-Sql "IF DB_ID('$Database') IS NOT NULL BEGIN ALTER DATABASE [$Database] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [$Database]; END; CREATE DATABASE [$Database];"

# EXAMPLE: schema from a baseline script. If the API applies EF Core migrations,
# run `dotnet ef database update` here instead, with Set-ApiEnvironment first.
Invoke-SqlFile '/seed/schema.sql' $Database
Invoke-SqlFile '/seed/seed.sql'   $Database

Wait-Http "$WireMockUrl/__admin/health"
Invoke-Checked 'clearing the WireMock request log' { Invoke-RestMethod -Method Delete -Uri "$WireMockUrl/__admin/requests" | Out-Null }

if ($apiWasRunning) { Invoke-Kit 'up' }
Write-Step 'reset'
