# autobuild

Hours-long autonomous builds. You prepare a job folder with Claude, arm it, and
open a Claude desktop session that leads the build: it plans, hands the work to
agents you can watch in the app, has every piece checked by an independent
reviewer on the running system, and writes a report for you to read when it is
done.

## What's in this plugin

| Part | What it is |
|---|---|
| `skills/autonomous-build-prep` | Interactive. Works through a job with you until it is ready to hand off, then gives a go or no-go. |
| `skills/autonomous-build` | The lead agent's operating manual for the run itself. Plus `scenarios.md`, the shared rules for what to decide alone and what to leave for you. |
| `skills/autobuild-kit` | Interactive. Creates, checks or fixes a repo's `.autobuild/` kit. Holds the kit `template/` and three `examples/` (API with Docker, Flutter app on an emulator, web client). |
| `harness/` | `run.js` (arm, check, launch) and the hooks it installs: `guard.js`, `stop-hook.js`, `session-context.js`, `gate.js`. Tests: `node --test` in this folder. |

## Install

The plugin is installed from GitHub, from the `qjumper-ai` marketplace at the
root of `applabs-hq/ai-shared`. You need read access to that repo, through SSH
or `gh auth login` followed by `gh auth setup-git`.

```powershell
claude plugin marketplace add applabs-hq/ai-shared
```
```powershell
claude plugin install autobuild@qjumper-ai
```

This works for the terminal and the desktop app's Code tab alike. In the app you
can also click **+** by the prompt box, then **Add plugins**. The skills appear
as `/autobuild:autonomous-build-prep`, `/autobuild:autonomous-build` and
`/autobuild:autobuild-kit`.

Updates: run `claude plugin marketplace update qjumper-ai`, or turn on
auto-update for the marketplace in `/plugin` under **Marketplaces**. The plugin
has no version number, so every new commit on `main` counts as an update. A run
in progress is never affected, because it runs from its own copy of the hooks.

Where the plugin lands on your machine: `harness/run.js` is in the installed
plugin folder, not in your ai-shared checkout. You don't have to find it
yourself: the prep skill prints the exact `run.js` commands for each job.

## How a job goes

```
1. kits      every repo the job edits or runs has a working .autobuild/ kit   (autobuild-kit)
2. prep      job folder: spec, designs, acceptance, calibration, job.json     (autonomous-build-prep)
3. arm       node harness/run.js <job> --arm
4. run       desktop session on the repo: /autobuild:autonomous-build <job>
5. report    <job>/report.md: what passed, questions for you, decisions to check
6. disarm    node harness/run.js <job> --disarm
```

### 1. Kits: one per repo

A kit is a `.autobuild/` folder committed at a repo's root with everything an
agent needs to run and verify that repo alone. Every kit has the same
commands, so the lead can use any repo without learning it:

```
.autobuild/
  README.md        what it provides, what it needs, ports, test logins, off limits
  up.ps1           start everything this kit owns and wait for it (safe to run twice)
  down.ps1         stop what up started
  reset.ps1        back to the known state: fresh data, seed, cleared mocks
  health.ps1       exit 0 only when every part answers now
  selftest.ps1     reset, up, health, one real flow with evidence, reset
  copy-local.ps1   copy the git-ignored local files into a new worktree
  evidence.md      how a reviewer proves things here
  local-files.txt  what isn't in git and must exist on the machine
  lib.ps1          shared helpers (same in every kit)
  seed/ mocks/ docker-compose.yml config.ps1   as the repo needs
```

What a kit provides depends on the repo:

- **APIs:** a local database (SQL Server in Docker), mocks for outbound services
  (WireMock in Docker), seed data and the test logins every client uses. See
  `skills/autobuild-kit/examples/dotnet-api-docker/`.
- **Mobile and tablet apps (POS, kiosk):** build, install and drive the app on an
  emulator on the host, against the API kit. See
  `skills/autobuild-kit/examples/flutter-pos-emulator/`.
- **Web clients:** a dev server on the host, signed in through the real sign-in
  page with Playwright using the API kit's logins. See
  `skills/autobuild-kit/examples/web-client-dev-server/`.

Docker is used inside a kit where it makes sense (databases, mocks, emulated
cloud services), not for the whole run. Emulators and .NET Framework apps stay
on the host.

To make one, open a session in the repo and ask Claude to set up its autobuild
kit (the `autobuild-kit` skill). Start from the template, look at the closest
example, and finish when a fresh agent can run `selftest.ps1` twice in a row
from a clean worktree with no help. The skill states the exact contract each
command keeps, and the shared settings (`AUTOBUILD_PORT_OFFSET`,
`AUTOBUILD_API_URL`) that let kits run together.

### 2. Prep: one folder per job

Jobs live beside the repos, one subfolder each:
`<dev root>/autobuild-jobs/<job name>/`, never inside a repo.

```
<job>/
  job.json         repos, job branch, kits, limits, deny rules
  spec/            what to build, plus spec/answers.md from prep
  designs/         exports the lead can open unattended
  acceptance.md    the definition of done (### A-01 Title per item)
  calibration.md   what to decide alone and what to defer, for this job
  human-notes.md   optional: write to the lead mid-run
  state/ evidence/ worktrees/   filled by the run
  report.md        written at the end
```

Ask Claude to prepare an autonomous build job (the `autonomous-build-prep`
skill). Most of the value is in its second step, where it reads the spec as a
builder would and asks you every question that would otherwise become a guess
overnight.

`job.json` repo fields:

| Field | Meaning | Needs a kit |
|---|---|---|
| `repo` | The main repo the run edits; the session opens here | Yes |
| `extraDirs` | Other repos the run edits | Yes |
| `kits` | Repos the run only starts, to verify against (for example the API) | Yes |
| `readDirs` | Reference folders, read only | No |
| `runbook` | Optional job-specific glue the kits don't cover | |

### 3 to 6. Run

```powershell
node "<plugin root>/harness/run.js" "<job folder>" --dry-run
node "<plugin root>/harness/run.js" "<job folder>" --arm
```

Then, in the Claude desktop app:

1. Open a new Code session on the main repo folder itself, with worktree turned
   off. The hooks live in the repo's local settings, which a worktree doesn't
   have, so the run would start with no guard and no stop gate.
2. Set the session's permission mode to the one in `job.json`
   (`bypassPermissions`, `auto` or `dontAsk`; any mode that asks for approval
   would stall the run). Arming also makes it the repo's default.
3. Send `/autobuild:autonomous-build <job folder>` as the first message. The
   first new session opened in the repo after arming becomes the lead, so open
   no other session there first. The run's clock starts now.
4. Turn on keep-awake. If the machine sleeps or the app closes, the run stops.
   To resume, reopen that same session and tell it to carry on; it picks up from
   `state/`. A new session, or the same one after `/clear`, is not the lead. To
   hand over to it, run `--arm` again first: that keeps the run's clock and
   acceptance baseline. `--arm --fresh` starts the run over.

You can watch the lead and its agents, and type to it. It treats what you type
as a correction or an answer and keeps going. For notes it should read at its
next checkpoint, write to `human-notes.md` in the job folder.

When it's over, read `report.md`, then run the `--disarm` command that `--arm`
printed. It uses the launcher's copy inside the job folder, so it still works
after the plugin updates:

```powershell
node "<job folder>/state/harness/run.js" "<job folder>" --disarm
```

Disarming removes only what arming added to the repo's local settings, so
permissions you allowed during the run are kept. `--check` prints what the stop
gate currently thinks is unfinished. Running `run.js` with no flag is the
headless fallback: no visible session, but it restarts with a fresh context
after a crash or stall and enforces `limits.budgetUsd`, `limits.maxRestarts` and
`models.lead`, which a desktop session ignores.

## What keeps a run honest

- **Independent review.** Only a fresh reviewer agent, which never sees the
  builder's explanation, can mark an item passed, and only with evidence files
  from the running system. Items proven only against a mock are `passed-mock`.
- **The stop gate** (`stop-hook.js`, `gate.js`). The lead cannot end its session
  while any acceptance item is open, the final end-to-end review is missing, or
  there's no report. Evidence must be files under `evidence/`. `acceptance.md`
  is hashed when the run is first armed, so editing it to get out does not work.
  If the lead is blocked a dozen times with no change in `state/` or
  `evidence/`, the gate lets it stop rather than spin.
- **The guard** (`guard.js`), before every tool call:
  - your files (`acceptance.md`, `calibration.md`, `job.json`, `spec/`,
    `designs/`), the run's own state files, the hooks, and the repo's Claude
    settings are read-only
  - file edits stay inside the repos the run edits and the job folder
  - `git push` goes only to the job branch, by name: no force, delete, mirror,
    tags or other refspecs
  - compose files cannot gain privileged containers or host mounts
  - `denyCommands` in `job.json` are enforced
  - the tool for asking you questions is blocked: the lead decides or parks
  - no new agents after the deadline

  If the guard itself fails (a broken `job.json`, say), it blocks rather than
  lets things through. The hooks run from a copy in `<job>/state/harness/`, so
  updating this plugin never changes a run in progress.
- **Permissions.** Arming writes `job.json`'s `deny` rules (for example
  `Read(...)` on secret files) and permission mode into the repo's local
  settings, so a desktop session gets the same rules as a headless one.
- **Decide or defer.** Every judgement call is logged in `state/decisions.md`.
  Anything expensive to undo is parked in `state/parked.md` with the lead's
  default, for you to answer in the morning.

Limits to know:

- **The guard is a guard rail, not a sandbox.** Shell commands can still write
  anywhere. With `bypassPermissions` that matters, so `deny` and `denyCommands`
  in `job.json` should name what this job must not touch.
- **Docker can reach the whole machine.** The job template's `denyCommands`
  block host-drive mounts, privileged containers and pruning; keep them in any
  job whose kits use Docker.
- **A desktop session has no spend cap.** `limits.budgetUsd` is enforced only
  in a headless run.
- **A desktop session has no restart after a crash.** Headless runs restart;
  desktop runs rely on context compaction and on you reopening the session.
