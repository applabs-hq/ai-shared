# Starts everything this kit owns and waits until it answers. Already up is fine.
# Never starts another repo's kit: if this repo needs one (the API), check its
# health URL and fail with "start the <name> kit first". Ends by printing the URLs.
. "$PSScriptRoot/lib.ps1"
Import-LocalEnv
Assert-LocalFiles

# TODO: check the tools this repo needs, for example:
#   Assert-Command 'dotnet' 'Install the .NET 8 SDK.'
#   Assert-Docker
# If only one copy can run per machine (an emulator, a fixed port):
#   Enter-MachineLock '<repo>-<thing>'

# TODO: check what this repo needs from other kits, for example:
#   if (-not (Test-Http "$(Get-ApiUrl)/health")) { Fail "the API is not answering at $(Get-ApiUrl). Start the API kit first." }

# TODO: start the dependencies this kit owns (docker compose up -d ...), then this
# repo's app with Start-Background, then wait for it:
#   Start-Background 'app' 'dotnet' @('run', '--project', 'src/App', '--urls', "http://localhost:$(Get-Port 5080)")
#   Wait-Http "http://localhost:$(Get-Port 5080)/health"

Fail 'up.ps1 has not been written yet'

Write-Step "up. App: http://localhost:$(Get-Port 5080)"
