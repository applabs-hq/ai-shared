# Autobuild kit: Example API (.NET 8)

> **Example.** This shows a filled-in kit for a .NET 8 API whose database and
> outbound services run in Docker while the API itself runs on the host with
> `dotnet run`. Project paths, table names and endpoints are illustrative:
> check every one against the real repo before copying.

Everything an unattended agent needs to start, reset, exercise and verify this
API on its own.

## What this repo provides

The HTTP API that the POS, kiosk and web apps call.

| Thing | URL or address | Notes |
|---|---|---|
| API | http://localhost:5080 | Health: `/health`. Swagger: `/swagger` |
| SQL Server | `localhost,14330`, database `autobuild` | In Docker. User `sa`, throwaway password in `docker-compose.yml` |
| WireMock (outbound mocks) | http://localhost:8089 | Request log: `GET /__admin/requests` |

## What it needs

| Need | Provided by | Notes |
|---|---|---|
| SQL Server 2022 | this kit, Docker | Port 14330 so it never clashes with a local SQL Server or LocalDB |
| SendGrid (email) | this kit, WireMock | `mocks/wiremock/mappings/sendgrid-send.json` |
| Payment provider HTTP API | this kit, WireMock | `mocks/wiremock/mappings/payments-charge.json` |
| Tools | .NET 8 SDK, Docker Desktop | The API runs on the host so builds and debugging stay fast |

Why Docker here and not for the API: the database and mocks are the parts that
are painful to set up by hand and must start clean every time. The API is
rebuilt constantly during a run, and `dotnet run` on the host is quicker and
easier for agents to read errors from.

Start order: this kit has no dependencies. Client kits start after it.

## Commands

`powershell -NoProfile -File .autobuild/<command>.ps1`. Each exits 0 on success
or non-zero with a one-line reason. Each is safe to run twice.

| Command | Does |
|---|---|
| `up.ps1` | Starts SQL Server and WireMock in Docker, creates the database if missing, starts the API, waits for `/health`. |
| `down.ps1` | Stops the API and the containers. Keeps the database volume. |
| `reset.ps1` | Drops and recreates the `autobuild` database, applies the schema and seed, clears WireMock's request log. Restarts the API if it was running. |
| `health.ps1` | API `/health`, a `SELECT 1` against the database, WireMock's health. Checks once. |
| `selftest.ps1` | reset, up, health, then signs in as the seeded manager, reads the venue list, triggers a receipt email and confirms WireMock received it. Ends with the stack up and freshly seeded. |
| `copy-local.ps1 -From <checkout>` | Copies the local files from another checkout into a new worktree. This kit has none today, so it only checks. |

Client kits find this API through `AUTOBUILD_API_URL`; its default,
`http://localhost:5080` plus the port offset, matches this kit.

## Test data and logins

All fake. Loaded by `reset.ps1` from `seed/`.

| Login | Password | Role |
|---|---|---|
| autobuild.manager@example.test | in `seed/seed.sql` comments (fake, local only) | Venue manager, venue "AB Test Cafe" |
| autobuild.staff@example.test | same | Staff, same venue |

Client kits use these logins by name.

## Running two at once

Single instance: no. Set `AUTOBUILD_PORT_OFFSET` (for example `100`) before every command;
all ports move by that much and the Docker project name gets the offset as a
suffix, so the two stacks have separate containers and databases.

## Local files and secrets

None. Everything this kit needs is in git, and the only password is for a
throwaway local container. `local-files.txt` is empty apart from comments.

## Off limits

- Any `*.database.windows.net`, `*.azurewebsites.net` or `*.servicebus.windows.net` host.
- `appsettings.*.json` files other than `appsettings.Development.json`: they may
  hold real connection strings. The kit configures the API with environment
  variables instead.
- Containers and volumes not in the `autobuild-api*` Docker project.

## Known gaps

- Email and payment calls stop at WireMock, so items about them pass as
  `passed-mock` unless a job says otherwise.
