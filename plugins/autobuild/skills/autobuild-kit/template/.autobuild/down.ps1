# Stops what up.ps1 started, and nothing else. Keeps data. Not running is fine.
. "$PSScriptRoot/lib.ps1"

# TODO: stop this repo's processes and containers, for example:
#   Stop-Background 'app'
#   Invoke-NativeOrFail 'docker' @('compose', '-f', "$KitRoot/docker-compose.yml", '-p', 'autobuild-<repo>', 'stop')
#   Exit-MachineLock '<repo>-<thing>'      # if up took one

Fail 'down.ps1 has not been written yet'

Write-Step 'down'
