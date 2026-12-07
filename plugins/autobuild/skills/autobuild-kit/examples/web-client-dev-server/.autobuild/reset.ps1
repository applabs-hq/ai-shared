# This kit owns no data: the API kit holds it, and each browser check starts
# with a clean profile, so nothing is left in local storage or cookies.
# Reset data with the API kit's reset.ps1.
. "$PSScriptRoot/lib.ps1"
Write-Step 'reset: nothing to reset in this kit'
