# Exit 0 only if every part of the stack is up and answering.
. "$PSScriptRoot/lib.ps1"

# TODO: one check per part, each failing with a reason that names the part, for example:
#   Wait-Http "http://localhost:$(Get-Port 5080)/health" 10

Fail 'health.ps1 has not been written yet'

Write-Step 'healthy'
