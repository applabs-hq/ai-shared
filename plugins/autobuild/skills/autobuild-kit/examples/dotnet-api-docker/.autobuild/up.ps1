# Starts SQL Server and WireMock in Docker, then the API on the host.
. "$PSScriptRoot/lib.ps1"
. "$PSScriptRoot/config.ps1"
Import-LocalEnv
Assert-LocalFiles
Assert-Command 'dotnet' 'Install the .NET 8 SDK.'
Assert-Docker

Write-Step 'starting SQL Server and WireMock'
Invoke-Compose @('up', '-d')
Wait-SqlHealthy
Wait-Http "$WireMockUrl/__admin/health"

# First run on this machine: no database yet, so build it.
$exists = docker compose -f $ComposeFile -p $ComposeProject exec -T sql `
  /opt/mssql-tools18/bin/sqlcmd -C -S localhost -U sa -P $SqlPassword -h -1 -W -Q "SET NOCOUNT ON; SELECT COUNT(*) FROM sys.databases WHERE name = '$Database'"
if (($exists | Out-String).Trim() -ne '1') {
  Write-Step 'no database yet: running reset'
  Invoke-Kit 'reset'
}

if (Test-Path (Join-Path $StateDir 'api.pid')) {
  if (Test-Http "$ApiUrl/health") { Write-Step "already up. API: $ApiUrl"; exit 0 }
  Stop-Background 'api'   # a pid file but no answer: a crashed or stuck API
}

Write-Step 'building and starting the API'
Set-ApiEnvironment
Start-Background 'api' 'dotnet' @('run', '--project', $ApiProject, '--urls', $ApiUrl)
Wait-Http "$ApiUrl/health" 180

Write-Step "up. API: $ApiUrl  SQL: localhost,$SqlPort ($Database)  WireMock: $WireMockUrl"
