# Exit 0 only if every part this kit owns is up and answering right now. Checks
# once, quickly (15 seconds at most in total); it does not wait for things to
# start, which is up.ps1's job. Changes nothing.
. "$PSScriptRoot/lib.ps1"

# TODO: one check per part, each failing with a reason that names the part, for example:
#   if (-not (Test-Http "http://localhost:$(Get-Port 5080)/health")) { Fail "the API is not answering on port $(Get-Port 5080)" }

Fail 'health.ps1 has not been written yet'

Write-Step 'healthy'
