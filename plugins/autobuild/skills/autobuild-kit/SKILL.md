---
name: autobuild-kit
description: Create, check, or fix a repo's .autobuild kit, the folder that lets an unattended agent start, reset, exercise and verify that repo on its own (local database, mocks for remote services, test logins, how to run on a browser or emulator, how to capture evidence). Use when the user wants to set up a repo for autonomous builds, asks whether a repo is ready for one, or when autonomous-build-prep finds a repo without a working kit.
---

# Making a repo's autobuild kit

An autonomous build can only verify what it can run. A kit is the folder at a
repo's root, `.autobuild/`, that gives an agent with no other context everything
it needs to bring that repo up, put it in a known state, prove something works,
and put it back. Every repo an autonomous build edits or runs needs one.

You are working with the user, interactively. The kit is committed to the repo,
so it is shared with the team and with every future job: build it to last.

## The contract

Every kit has the same shape, so the lead agent can use any repo without
learning it first. The template is in `template/.autobuild/` next to this skill;
two filled-in examples are in `examples/`.

| File | Must |
|---|---|
| `README.md` | Say what the repo provides (URLs, ports), what it needs and from where, start order with other kits, test logins by name, whether two stacks can run at once, what is off limits, known gaps |
| `up.ps1` | Start everything. Already up is fine. Print the URLs at the end. |
| `down.ps1` | Stop what `up` started, and nothing else. Keep data. |
| `reset.ps1` | Return to the known state: fresh data, seed, cleared mocks and app data. Touch only what the kit owns. |
| `health.ps1` | Exit 0 only when every part answers. |
| `selftest.ps1` | reset, up, health, one real flow with evidence, reset. |
| `evidence.md` | How a reviewer proves things in this repo, and what looks like proof but isn't |
| `local-files.txt` | Every file or variable needed that is not in git, and where a person gets it |
| `lib.ps1` | The shared helpers, copied unchanged from the template |
| `.gitignore` | `.state/` and `local.env` |
| `seed/`, `mocks/`, `docker-compose.yml`, `config.ps1` | As the repo needs |

Rules every script follows:

- PowerShell that runs in both Windows PowerShell 5.1 and PowerShell 7.
- Exit 0 on success; otherwise exit non-zero with one line on stderr that says
  what failed and what to do (`Fail` in `lib.ps1`). An agent reads that line,
  not a stack trace.
- Safe to run twice. Agents retry.
- Configure the app by environment variables or settings passed in, never by
  editing app code or tracked config files.
- Name every device, container project and database the kit owns, and touch
  nothing else.

## Steps

### 1. Learn the repo

Find out, from the code and the user:

- what it is (API, web client, Flutter mobile/tablet app, functions, library)
- how it is run today: README, `docs/`, any existing runbook, launch configs,
  scripts. An earlier job's runbook is the best starting point when there is one.
- everything it talks to: databases, other repos' services, third-party APIs,
  queues, storage, real-time services, hardware
- files it needs that are git-ignored (env bundles, generated config, signing
  files). Check by making a fresh `git worktree` and seeing what is missing:
  this is the failure that most often breaks a run.
- where secrets and production settings live, so the kit can stay away from them

### 2. Decide how each dependency is provided

For each thing it talks to, agree with the user one of: run it locally, mock it,
or use a shared test environment. Prefer local, then mock; a shared test
environment is the last resort, because other people's data and changes make
runs unrepeatable.

Use Docker where it makes sense, not everywhere:

| Dependency | Usually | Why |
|---|---|---|
| SQL Server, Postgres, Redis | Docker | Clean every time, no install, fixed port away from local copies |
| Outbound HTTP services (email, SMS, payment provider APIs) | WireMock in Docker | Records every request, so a reviewer can prove the call |
| Azure Storage, Service Bus | Docker (Azurite, Service Bus emulator) | Local and resettable |
| The repo's own .NET 8 / Node app | On the host | Rebuilt constantly during a run; faster, and errors are easier to read |
| .NET Framework apps | On the host | Need Windows containers, which cannot run beside Linux ones |
| Android or tablet apps | Emulator on the host | Emulators need virtualisation Docker Desktop on Windows can't give a container |
| Web clients | Dev server on the host, checked with Playwright or the browser | |
| Real-time services with no local version (Ably) | Dev account with a key in `local.env`, or a fake at the boundary | |
| Card terminals, printers, device-only SDKs | Simulator or fake at the boundary | Items checked this way are `passed-mock` |
| Another of our repos (a client needs the API) | That repo's own kit | Never copy another repo's setup; name its kit in the README and check its health URL in `up` |

### 3. Write the kit

Copy `template/.autobuild/` into the repo root and fill it in. Look at the
closer of the two examples first:

- `examples/dotnet-api-docker/`: an API with SQL Server and WireMock in Docker
  and the API on the host. Owns the seed data and test logins.
- `examples/flutter-pos-emulator/`: a Flutter Android app on an emulator against
  the API kit. No Docker; drives the UI with adb and uiautomator.

Test data:

- Fake only, prefixed so it is easy to spot (`autobuild.*@example.test`, `AB ...`).
- Logins and shared data live in the API kit's seed. Client kits name the logins
  they use instead of creating their own, so every repo agrees on them.
- Seed through the app's own code where a value must be computed (password
  hashes); never hand-roll it.

Secrets:

- Values that must stay out of git go in `.autobuild/local.env`, which is
  git-ignored. List each one in `local-files.txt` as `env:NAME` with where to get
  it. A throwaway password for a local container may live in
  `docker-compose.yml`.
- Never read, print or copy a secret's value while writing the kit. Ask the user
  to put it in `local.env` themselves.

Evidence: write `evidence.md` for this repo's kinds of items (API responses,
database queries, mock request logs, screenshots, UI dumps, recordings), and
list what looks like proof but isn't.

### 4. Prove it

Do not take your own kit on trust. Start a fresh agent with nothing but the
path to the kit and this instruction: run `selftest.ps1` from a clean state,
then run it again (it must pass twice in a row), then run `down.ps1`. Have it
report every place it had to guess or fix something by hand.

Then do it once more from a fresh `git worktree` of the branch, so anything that
depends on a git-ignored file shows up now and not during a run.

Fix the kit with the user until both pass without help.

### 5. Hand over

- The kit is committed in the repo on a branch the user chooses. Do not commit
  or open a pull request unless the user asks.
- Suggest a scheduled or CI run of `selftest.ps1` so the kit does not go stale
  between jobs. A kit nobody runs breaks quietly, and the first sign is a failed
  overnight build.
- If a job is waiting on this kit, tell the user to continue with
  `autonomous-build-prep`.

## Checking an existing kit

When asked whether a repo is ready: check the files against the contract, read
the README as an agent with no context would, then run step 4. Report what
passed, what failed, and what you had to guess, most important first.
