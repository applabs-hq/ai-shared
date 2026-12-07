# Stops the dev server. Not running is fine.
. "$PSScriptRoot/lib.ps1"
Stop-Background 'web'
Write-Step 'down'
