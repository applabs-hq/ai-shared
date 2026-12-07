# Evidence in the Example API

Save to the job's `evidence/<item-id>/`. Set `AUTOBUILD_EVIDENCE_DIR` to that
folder and `selftest.ps1` writes there too.

| Kind of item | Capture | How |
|---|---|---|
| Endpoint behaviour | Request and response as numbered JSON files | `Invoke-RestMethod`, then `ConvertTo-Json -Depth 20`. Replace tokens and passwords with `<redacted>`. |
| Stored data | Query result as text | `docker compose -f .autobuild/docker-compose.yml -p autobuild-api exec -T sql /opt/mssql-tools18/bin/sqlcmd -C -S localhost -U sa -P Autobuild_Local_1 -d autobuild -W -Q "<query>"` |
| Email or payment calls | WireMock's matching requests | `POST http://localhost:8089/__admin/requests/find` with `{ "method": "POST", "url": "/v3/mail/send" }` |
| Errors and logs | The relevant lines only | `.autobuild/.state/api.log` |
| Existing tests | Summary line and any failures | `dotnet test` from the repo root |

Add a short `notes.md`: what was done, and what each file shows.

## Things that look like proof but aren't

- A passing unit or integration test is not evidence for a behaviour item. Call
  the running API.
- A 200 from the API after an email send proves nothing on its own. Show the
  request in WireMock's log.
- Anything run against a database other than the kit's `autobuild` database.
