# Stops what up.ps1 started, and nothing else. Keeps data.
. "$PSScriptRoot/lib.ps1"

# TODO: stop this repo's processes and containers, for example:
#   Stop-Background 'app'
#   docker compose -f "$KitRoot/docker-compose.yml" -p autobuild-<repo> stop

Fail 'down.ps1 has not been written yet'

Write-Step 'down'
