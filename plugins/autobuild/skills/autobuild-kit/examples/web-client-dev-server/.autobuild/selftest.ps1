# reset, up, health, then the seeded manager signs in through the real sign-in
# page and sees the seeded venue. Screenshots as evidence. Ends with the dev
# server running.
. "$PSScriptRoot/lib.ps1"
. "$PSScriptRoot/config.ps1"

Invoke-Kit 'reset'
Invoke-Kit 'up'
Invoke-Kit 'health'

$evidence = Get-EvidenceDir

Push-Location $RepoRoot
try {
  if ((Invoke-Native 'node' @('-e', "require.resolve('playwright')")).Code -ne 0) {
    Fail 'Playwright is not installed in this repo. Add it as a dev dependency and run: npx playwright install chromium'
  }
} finally { Pop-Location }

# EXAMPLE labels and text: match them to the real sign-in page and dashboard.
Write-Step 'flow: manager signs in and reaches the dashboard'
Invoke-NativeOrFail 'node' @((Join-Path $KitRoot 'browser/signin.mjs'), $AppUrl, 'autobuild.manager@example.test', 'Autobuild-Local-1!', $evidence) | Out-Null

@"
Selftest $(Get-Date -Format s), portal $AppUrl, API $ApiUrl
01: sign-in page in a clean browser profile
02: dashboard after signing in as autobuild.manager@example.test, showing the seeded venue "AB Test Cafe"
console-errors.txt: browser console errors during the flow (empty is good)
"@ | Set-Content (Join-Path $evidence 'notes.md')

Invoke-Kit 'reset'
Write-Step "selftest passed. Evidence: $evidence"
