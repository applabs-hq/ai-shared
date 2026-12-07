# Stops the API and this kit's containers. Keeps the database volume.
. "$PSScriptRoot/lib.ps1"
. "$PSScriptRoot/config.ps1"

Stop-Background 'api'
# Docker not running means the containers are already stopped.
if ((Invoke-Native 'docker' @('info')).Code -eq 0) { Invoke-Compose @('stop') }
Write-Step 'down'
