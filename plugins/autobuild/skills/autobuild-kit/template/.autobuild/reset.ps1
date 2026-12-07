# Puts the data this kit owns back to the known state: fresh database and seed,
# cleared mocks, cleared app data. Starts the data services it needs (database,
# mock server) if they are stopped and leaves them running. If this repo's app
# was running, it is restarted so it does not hold stale state; if it was not,
# it stays stopped. Never touches another kit's data: reset the API kit with its
# own reset.ps1, before the client kits.
. "$PSScriptRoot/lib.ps1"
Import-LocalEnv

# TODO: for example:
#   recreate the kit's own database and load seed/seed.sql
#   clear the mock server's request log
#   clear the app's data on the emulator (adb -s <serial> shell pm clear <package>)

Fail 'reset.ps1 has not been written yet'

Write-Step 'reset'
