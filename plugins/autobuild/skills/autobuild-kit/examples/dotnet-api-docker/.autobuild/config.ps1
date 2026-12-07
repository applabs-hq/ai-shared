# Settings shared by this kit's scripts. Dot-source after lib.ps1.
$ApiPort      = Get-Port 5080
$SqlPort      = Get-Port 14330
$WireMockPort = Get-Port 8089
$ApiUrl       = "http://localhost:$ApiPort"
$WireMockUrl  = "http://localhost:$WireMockPort"
$Database     = 'autobuild'
$SqlPassword  = 'Autobuild_Local_1'   # same throwaway value as docker-compose.yml

# The Docker project name moves with the offset too, so two stacks never share containers.
$offset = Get-PortOffset
$ComposeProject = if ($offset) { "autobuild-api-$offset" } else { 'autobuild-api' }
$ComposeFile    = Join-Path $KitRoot 'docker-compose.yml'

# The compose file reads these for its port mappings.
$env:SQL_PORT      = "$SqlPort"
$env:WIREMOCK_PORT = "$WireMockPort"

# EXAMPLE: the API project to run. Check against the real solution.
$ApiProject = Join-Path $RepoRoot 'src/Example.Api/Example.Api.csproj'

$ComposeBase = @('compose', '-f', $ComposeFile, '-p', $ComposeProject)
$SqlCmd      = @('exec', '-T', 'sql', '/opt/mssql-tools18/bin/sqlcmd', '-C', '-S', 'localhost', '-U', 'sa', '-P', $SqlPassword)

function Invoke-Compose([string[]]$Arguments) {
  Invoke-NativeOrFail 'docker' ($ComposeBase + $Arguments) | Out-Null
}

# Runs SQL inside the container, so the host needs no sqlcmd. Returns the output.
function Invoke-Sql([string]$Query, [string]$Db = 'master') {
  return Invoke-NativeOrFail 'docker' ($ComposeBase + $SqlCmd + @('-d', $Db, '-b', '-h', '-1', '-W', '-Q', "SET NOCOUNT ON; $Query"))
}

function Invoke-SqlFile([string]$PathInContainer, [string]$Db) {
  Invoke-NativeOrFail 'docker' ($ComposeBase + $SqlCmd + @('-d', $Db, '-b', '-i', $PathInContainer)) | Out-Null
}

function Test-SqlHealthy {
  $id = (Invoke-Native 'docker' ($ComposeBase + @('ps', '-q', 'sql'))).Output
  if (-not $id) { return $false }
  return ((Invoke-Native 'docker' @('inspect', '-f', '{{.State.Health.Status}}', $id)).Output -eq 'healthy')
}

function Wait-SqlHealthy {
  $deadline = (Get-Date).AddSeconds(120)
  while ((Get-Date) -lt $deadline) {
    if (Test-SqlHealthy) { return }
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
