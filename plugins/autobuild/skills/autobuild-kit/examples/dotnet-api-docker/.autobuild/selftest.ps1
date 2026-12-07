# reset, up, health, then one real flow with evidence, then reset.
. "$PSScriptRoot/lib.ps1"
. "$PSScriptRoot/config.ps1"

Invoke-Kit 'reset'
Invoke-Kit 'up'
Invoke-Kit 'health'

$evidence = Get-EvidenceDir
function Save([string]$Name, $Value) { $Value | ConvertTo-Json -Depth 20 | Set-Content (Join-Path $evidence $Name) }

# EXAMPLE endpoints and fields: match them to the real API.
Write-Step 'flow: manager signs in, lists venues, sends a receipt email'
Invoke-Checked 'selftest flow' {
$login = @{ email = 'autobuild.manager@example.test'; password = 'Autobuild-Local-1!' }
Save '01-login-request.json' (@{ email = $login.email; password = '<seeded, see seed.sql>' })
$session = Invoke-RestMethod -Method Post -Uri "$ApiUrl/auth/login" -Body ($login | ConvertTo-Json) -ContentType 'application/json'
if (-not $session.token) { Fail 'login returned no token' }
Save '02-login-response.json' (@{ tokenReceived = $true; user = $session.user })

$headers = @{ Authorization = "Bearer $($session.token)" }
$venues = Invoke-RestMethod -Uri "$ApiUrl/venues" -Headers $headers
Save '03-venues.json' $venues
if (-not ($venues | Where-Object { $_.name -eq 'AB Test Cafe' })) { Fail 'seeded venue "AB Test Cafe" not in /venues' }

Invoke-RestMethod -Method Post -Uri "$ApiUrl/orders/AB-0001/receipt-email" -Headers $headers | Out-Null
$sent = Invoke-RestMethod -Method Post -Uri "$WireMockUrl/__admin/requests/find" `
  -Body (@{ method = 'POST'; url = '/v3/mail/send' } | ConvertTo-Json) -ContentType 'application/json'
Save '04-email-sent-to-mock.json' $sent.requests
if ($sent.requests.Count -ne 1) { Fail "expected 1 email at the mock, found $($sent.requests.Count)" }

}

@"
Selftest $(Get-Date -Format s)
01-02: seeded manager signs in and gets a token (token itself not saved)
03: /venues lists the seeded venue
04: one receipt email reached the SendGrid mock, and none reached the real service
"@ | Set-Content (Join-Path $evidence 'notes.md')

Invoke-Kit 'reset'
Write-Step "selftest passed. Evidence: $evidence"
