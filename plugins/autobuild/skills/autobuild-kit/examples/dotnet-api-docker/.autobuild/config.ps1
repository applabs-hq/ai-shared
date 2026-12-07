# Settings shared by this kit's scripts. Dot-source after lib.ps1.
$ApiPort      = Get-Port 5080
$SqlPort      = Get-Port 14330
$WireMockPort = Get-Port 8089
$ApiUrl       = "http://localhost:$ApiPort"
$WireMockUrl  = "http://localhost:$WireMockPort"
$Database     = 'autobuild'
$SqlPassword  = 'Autobuild_Local_1'   # same throwaway value as docker-compose.yml

$offset = 0
if ($env:AUTOBUILD_PORT_OFFSET) { $offset = [int]$env:AUTOBUILD_PORT_OFFSET }
$ComposeProject = if ($offset) { "autobuild-api-$offset" } else { 'autobuild-api' }
$ComposeFile    = Join-Path $KitRoot 'docker-compose.yml'

# The compose file reads these for its port mappings.
$env:SQL_PORT      = "$SqlPort"
$env:WIREMOCK_PORT = "$WireMockPort"

# EXAMPLE: the API project to run. Check against the real solution.
$ApiProject = Join-Path $RepoRoot 'src/Example.Api/Example.Api.csproj'

function Invoke-Compose([string[]]$Arguments) {
  docker compose -f $ComposeFile -p $ComposeProject @Arguments
  if ($LASTEXITCODE -ne 0) { Fail "docker compose $($Arguments -join ' ') failed" }
}

# Runs SQL inside the container, so the host needs no sqlcmd.
function Invoke-Sql([string]$Query, [string]$Db = 'master') {
  docker compose -f $ComposeFile -p $ComposeProject exec -T sql `
    /opt/mssql-tools18/bin/sqlcmd -C -S localhost -U sa -P $SqlPassword -d $Db -b -Q $Query
  if ($LASTEXITCODE -ne 0) { Fail "SQL failed: $Query" }
}

function Invoke-SqlFile([string]$PathInContainer, [string]$Db) {
  docker compose -f $ComposeFile -p $ComposeProject exec -T sql `
    /opt/mssql-tools18/bin/sqlcmd -C -S localhost -U sa -P $SqlPassword -d $Db -b -i $PathInContainer
  if ($LASTEXITCODE -ne 0) { Fail "SQL file failed: $PathInContainer" }
}

function Wait-SqlHealthy {
  $deadline = (Get-Date).AddSeconds(120)
  while ((Get-Date) -lt $deadline) {
    $id = docker compose -f $ComposeFile -p $ComposeProject ps -q sql
    if ($id) {
      $state = docker inspect -f '{{.State.Health.Status}}' $id
      if ($state -eq 'healthy') { return }
    }
    Start-Sleep -Seconds 3
  }
  Fail 'SQL Server container did not become healthy within 120 seconds'
}

# Environment for the API process: local database and mocks, never real services.
# EXAMPLE setting names: match them to the API's configuration keys.
function Set-ApiEnvironment {
  $env:ASPNETCORE_ENVIRONMENT = 'Development'
  $env:ConnectionStrings__Default = "Server=localhost,$SqlPort;Database=$Database;User Id=sa;Password=$SqlPassword;TrustServerCertificate=True"
  $env:SendGrid__BaseUrl = $WireMockUrl
  $env:SendGrid__ApiKey  = 'autobuild-fake-key'
  $env:Payments__BaseUrl = "$WireMockUrl/payments"
}
