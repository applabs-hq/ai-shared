# Starts the stack. Already up is fine. Ends by printing the URLs.
. "$PSScriptRoot/lib.ps1"
Import-LocalEnv
Assert-LocalFiles

# TODO: check the tools this repo needs, for example:
#   Assert-Command 'dotnet' 'Install the .NET 8 SDK.'
#   Assert-Docker

# TODO: start the dependencies (docker compose up -d, an emulator, another kit's
# stack must already be up: check its health URL and fail with "start the X kit first").

# TODO: start this repo's app with Start-Background, then wait for it:
#   Start-Background 'app' 'dotnet' @('run', '--project', 'src/App', '--urls', "http://localhost:$(Get-Port 5080)")
#   Wait-Http "http://localhost:$(Get-Port 5080)/health"

Fail 'up.ps1 has not been written yet'

Write-Step "up. App: http://localhost:$(Get-Port 5080)"
