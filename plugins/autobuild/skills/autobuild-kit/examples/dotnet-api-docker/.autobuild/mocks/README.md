# Mocks

WireMock, started by `up.ps1`, stands in for every outbound HTTP service.
Mappings are in `wiremock/mappings/`; WireMock loads them at start.

| Service | Mapping | What a reviewer checks |
|---|---|---|
| SendGrid | `sendgrid-send.json`: any send returns 202 | `POST /__admin/requests/find` with `{"method":"POST","url":"/v3/mail/send"}` shows the email, recipient and body |
| Payment provider | `payments-charge.json`: amount 9999 is declined, anything else approved | the charge request in the request log, and the API's response to a decline |

The API is pointed at WireMock by environment variables in `config.ps1`
(`Set-ApiEnvironment`), never by changing its code. Items verified only here
are `passed-mock`.
