# Mocks

Stand-ins for remote services the stack calls, so a run never reaches a real
one. Each mock records what it was sent, so a reviewer can prove the call
happened.

| Service | Mock | What a reviewer checks |
|---|---|---|
| <SendGrid> | <WireMock mapping mocks/wiremock/mappings/sendgrid.json> | <request log has one POST /v3/mail/send with the expected recipient> |

Rules:

- Point the app at the mock by configuration (an environment variable or
  setting in `up.ps1`), never by changing app code.
- A mock answers like the real service for the cases the app uses, including
  one failure case where it matters.
- Items verified only against a mock are `passed-mock`, not `passed`. Say in
  the README's "Known gaps" which ones those will be.
