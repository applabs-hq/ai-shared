# Checks the API, installs packages if needed, starts the dev server against it.
. "$PSScriptRoot/lib.ps1"
. "$PSScriptRoot/config.ps1"
Import-LocalEnv
Assert-LocalFiles
Assert-Command 'node' 'Install Node.js (version in .nvmrc).'
Assert-Command 'npm' 'Install Node.js (version in .nvmrc).'

if (-not (Test-Http "$ApiUrl/health")) { Fail "the API at $ApiUrl is not answering. Start the API kit first (its .autobuild/up.ps1)." }

if (Test-Path (Join-Path $StateDir 'web.pid')) {
  if (Test-Http $AppUrl) { Write-Step "already up. Portal: $AppUrl"; exit 0 }
  Stop-Background 'web'   # a pid file but no answer: a crashed or stuck server
}

if (-not (Test-Path (Join-Path $RepoRoot 'node_modules'))) {
  Write-Step 'installing packages (npm ci)'
  Push-Location $RepoRoot
  try { Invoke-Npm @('ci', '--no-audit', '--no-fund') } finally { Pop-Location }
}

Write-Step "starting the dev server against $ApiUrl"
Set-AppEnvironment
Start-Background 'web' 'cmd' @('/c', 'npm', 'run', 'dev', '--', '--port', "$AppPort", '--strictPort')
Wait-Http $AppUrl 120

Write-Step "up. Portal: $AppUrl (sign in at $AppUrl/login)  API: $ApiUrl"
