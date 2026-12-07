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
| <the API> | <the API repo's kit: start it first> | <read from AUTOBUILD_API_URL, default http://localhost:5080> |
| <outbound email> | <this kit, WireMock mock> | <never the real service> |
| Tools on the machine | <.NET 8 SDK, Docker Desktop, Flutter (fvm), Android emulator> | <versions> |

Start order when used with other kits: <e.g. API kit up, then this kit up>.

## Commands

All are PowerShell, run from anywhere: `powershell -NoProfile -File .autobuild/up.ps1`
(Windows PowerShell 5.1 or PowerShell 7). Each exits 0 on success, or non-zero
with a one-line reason on stderr. Each is safe to run twice.

| Command | Does |
|---|---|
| `up.ps1` | Starts everything this kit owns and waits until it answers. Already up is fine. Never starts another kit: fails with "start the X kit first". Ends by printing the URLs above. |
| `down.ps1` | Stops what `up` started, and nothing else. Keeps data. |
| `reset.ps1` | Puts this kit's data back to the known state: fresh database and seed, cleared mocks and app data. Starts the data services it needs and leaves them running; restarts the app only if it was running. |
| `health.ps1` | Exit 0 only if every part is answering now. Checks once, in 15 seconds at most; changes nothing. |
| `selftest.ps1` | reset, up, health, one real flow with evidence, reset. Ends with the stack up and the data in the known state. |
| `copy-local.ps1 -From <checkout>` | Copies the local files below from another checkout. Run it in every new worktree before `up`. |

## Test data and logins

All data here is fake. Real customer data and real secrets never go in this kit.

| Login | Role | Where it comes from |
|---|---|---|
| <autobuild.manager@example.test> | <venue manager> | <seed/seed.sql in this kit, or "the API kit's seed"> |

<If this is a client repo, list the logins it uses by name and say they come
from the API kit, rather than creating its own.>

## Running two at once

Single instance: <no / yes>.

<No: set AUTOBUILD_PORT_OFFSET (e.g. 100) and every port and Docker project
name moves with it, so two worktrees can each run a stack. / Yes: one stack per
machine, because <the emulator / a fixed port>; up.ps1 takes a machine lock and
fails clearly if another checkout holds it.>

## Local files and secrets

`local-files.txt` lists files and variables that are not in git. `up.ps1` stops
with the list if any is missing. Values that are secrets go in
`.autobuild/local.env` (git-ignored, KEY=VALUE lines), which the scripts load.
A new worktree has none of these: run `copy-local.ps1 -From <main checkout>`,
which copies the files without showing them. Never print, paste or commit their
values.

<For each entry: what it is and how a person gets it.>

## Off limits

- <production and staging: hosts, connection strings, app ids, never used>
- <shared test environment data the kit did not create>
- <for a device: other apps installed on it>

## Known gaps

<What the kit cannot check (for example, the card terminal is simulated, so
payment items pass against a mock only).>
