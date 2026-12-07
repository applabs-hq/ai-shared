# Autobuild kit: <repo name>

<!-- Copied from the autobuild plugin's template. Replace every <...> and delete
     these comments. An agent reads this file with no other context, so write it
     for someone who has never seen the repo. -->

Everything an unattended agent needs to start, reset, exercise and verify this
repo on its own. Used by autonomous builds (the `autobuild` plugin in ai-shared)
and by anyone who wants a known-good local stack.

## What this repo provides

<one or two sentences: what runs, and what a person or another app does with it>

| Thing | URL or address | Notes |
|---|---|---|
| <API / web app / app on emulator> | <http://localhost:5080> | <health path, docs path> |

## What it needs

| Need | Provided by | Notes |
|---|---|---|
| <SQL Server> | <this kit, Docker> | <port, database name> |
| <the API> | <the API repo's kit: start it first> | <env var that points at it, default> |
| <outbound email> | <this kit, WireMock mock> | <never the real service> |
| Tools on the machine | <.NET 8 SDK, Docker Desktop, Flutter (fvm), Android emulator> | <versions> |

Start order when used with other kits: <e.g. API kit up, then this kit up>.

## Commands

All are PowerShell, run from anywhere: `pwsh -File .autobuild/up.ps1` (or
`powershell -File ...`). Each exits 0 on success, or non-zero with a one-line
reason on stderr. Each is safe to run twice.

| Command | Does |
|---|---|
| `up.ps1` | Starts the stack. Already up is fine. Ends by printing the URLs above. |
| `down.ps1` | Stops what `up` started, and nothing else. Keeps data. |
| `reset.ps1` | Back to the known state: fresh database, seed data, cleared mocks and app data. |
| `health.ps1` | Exit 0 only if every part is up and answering. |
| `selftest.ps1` | reset, up, health, one real flow, saves evidence, reset. Proves the kit works. |

## Test data and logins

All data here is fake. Real customer data and real secrets never go in this kit.

| Login | Role | Where it comes from |
|---|---|---|
| <autobuild.manager@example.test> | <venue manager> | <seed/seed.sql in this kit, or "the API kit's seed"> |

<If this is a client repo, list the logins it uses by name and say they come
from the API kit, rather than creating its own.>

## Running two at once

<Supported: set AUTOBUILD_PORT_OFFSET (e.g. 100) and every port moves by that
much. / Not supported: one stack at a time, because <the emulator / a fixed port>.>

## Local files and secrets

`local-files.txt` lists files and variables that are not in git. `up.ps1` stops
with the list if any is missing. Values that are secrets go in
`.autobuild/local.env` (git-ignored, KEY=VALUE lines), which the scripts load.
Never print, copy or commit their values.

<For each entry: what it is and how a person gets it.>

## Off limits

- <production and staging: hosts, connection strings, app ids, never used>
- <shared test environment data the kit did not create>
- <for a device: other apps installed on it>

## Known gaps

<What the kit cannot check (for example, the card terminal is simulated, so
payment items pass against a mock only).>
