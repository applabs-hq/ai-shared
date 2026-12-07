# reset, up, health, then staff signs in and sees the seeded venue. Screenshots as evidence.
. "$PSScriptRoot/lib.ps1"
. "$PSScriptRoot/config.ps1"

Invoke-Kit 'reset'
Invoke-Kit 'up'
Invoke-Kit 'health'

$evidence = Get-EvidenceDir

# EXAMPLE labels: match them to the app's Semantics labels and screen text.
Write-Step 'flow: staff signs in and reaches the home screen'
Invoke-Checked 'selftest flow' {
Find-UiNode 'Sign in' 60 | Out-Null
Save-Screenshot (Join-Path $evidence '01-sign-in.png')

Invoke-Tap (Find-UiNode 'Email')
Send-Text 'autobuild.staff@example.test'
Invoke-Tap (Find-UiNode 'Password')
Send-Text 'Autobuild-Local-1!'
Invoke-Tap (Find-UiNode 'Sign in')

Find-UiNode 'AB Test Cafe' 30 | Out-Null
Save-Screenshot (Join-Path $evidence '02-home.png')
(Get-UiDump).OuterXml | Set-Content (Join-Path $evidence '03-home-ui.xml')
}

@"
Selftest $(Get-Date -Format s), device $Serial, API $ApiUrl
01: sign-in screen after a clean install
02-03: home screen after signing in as autobuild.staff@example.test, showing the seeded venue "AB Test Cafe"
"@ | Set-Content (Join-Path $evidence 'notes.md')

Invoke-Kit 'reset'
Write-Step "selftest passed. Evidence: $evidence"
