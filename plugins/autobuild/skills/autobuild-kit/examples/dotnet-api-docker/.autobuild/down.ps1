# Stops the API and this kit's containers. Keeps the database volume.
. "$PSScriptRoot/lib.ps1"
. "$PSScriptRoot/config.ps1"

Stop-Background 'api'
docker info *> $null
if ($LASTEXITCODE -eq 0) { Invoke-Compose @('stop') }
Write-Step 'down'
