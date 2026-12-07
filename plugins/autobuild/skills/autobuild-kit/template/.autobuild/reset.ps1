# Back to the known state: fresh database, seed data, cleared mocks and app data.
# Touches only state this kit owns. Leaves the stack stopped or running as it found it,
# unless the README says otherwise.
. "$PSScriptRoot/lib.ps1"
Import-LocalEnv

# TODO: for example:
#   recreate the kit's own database and load seed/seed.sql
#   clear the mock server's request log
#   clear the app's data on the emulator (adb -s <serial> shell pm clear <package>)

Fail 'reset.ps1 has not been written yet'

Write-Step 'reset'
