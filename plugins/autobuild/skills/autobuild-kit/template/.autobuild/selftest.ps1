# Proves the kit works: reset, up, health, one real flow, evidence, reset.
# Prep runs this before every job; a reviewer can run it to check the environment.
. "$PSScriptRoot/lib.ps1"

Invoke-Kit 'reset'
Invoke-Kit 'up'
Invoke-Kit 'health'

$evidence = Get-EvidenceDir
Write-Step "flow: <name the flow>"

# TODO: one flow a person would recognise, exercised the way a reviewer would,
# saving proof to $evidence. For example:
#   API:    sign in as a seeded login, call one endpoint, save request and response as JSON
#   web:    open the sign-in page with Playwright, sign in, screenshot the landing page
#   device: launch the app, screencap the first screen, dump the UI text

Fail 'selftest.ps1 has no flow yet'

Invoke-Kit 'reset'
Write-Step "selftest passed. Evidence: $evidence"
