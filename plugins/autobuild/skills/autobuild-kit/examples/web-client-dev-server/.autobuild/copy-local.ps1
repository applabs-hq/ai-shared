# Copies this repo's local files (the paths in local-files.txt, and
# .autobuild/local.env) from another checkout, normally the main one, into this
# one. Git does not put them in a new worktree, so run this in every new worktree
# before up.ps1:
#   powershell -NoProfile -File <worktree>/.autobuild/copy-local.ps1 -From <main checkout>
# Files already present are kept. Contents are never printed. The same in every kit.
param([Parameter(Mandatory = $true)][string]$From)
. "$PSScriptRoot/lib.ps1"
Copy-LocalFiles $From
Import-LocalEnv
Assert-LocalFiles
Write-Step 'copy-local: every local file is present'
