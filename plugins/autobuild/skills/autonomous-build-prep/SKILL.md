---
name: autonomous-build-prep
description: Prepare and check a job folder for an unattended autonomous build, working interactively with the user. Use when the user wants to get a spec ready for an overnight or autonomous run, asks "is this ready to hand off", or wants to set up, check, or launch an autonomous build job.
---

# Preparing an autonomous build

An autonomous build runs for hours with nobody to ask. Every question that could
have been answered beforehand and wasn't becomes a parked item or a wrong guess
overnight. This session is the one chance to ask. Your job is to work with the
user until the job folder is complete enough that the lead agent can run without
them, and then say plainly whether it is ready.

You are preparing the job, not doing it. Do not start building.

The lead agent's own manual is the `autonomous-build` skill in this plugin. Read
it once at the start so you know what the lead will and won't do with what you
prepare. The plugin root is two folders up from this skill's folder; the
launcher is `harness/run.js` there, and the plugin's `README.md` explains the
whole system.

## What you produce

A job folder with this layout. Templates are in `templates/` next to this skill.

| Item | Purpose |
|---|---|
| `job.json` | Machine-readable settings: repos, branch, kits, limits, deny rules |
| `spec/` | What to build, as the user wrote it plus answers from this session |
| `designs/` | Design exports or links the lead can open unattended |
| `acceptance.md` | The definition of done, approved by the user |
| `calibration.md` | Job-specific rules for what to decide and what to defer |
| `state/`, `evidence/` | Empty; the run fills them |

Jobs live in the team's jobs folder, one subfolder per job: `autobuild-jobs/`
beside the repos (for example `C:/Users/<you>/Dev/qjumper/autobuild-jobs/<job>/`).
Confirm the location with the user if their layout differs. It must be outside
every repo being built, so run state and evidence never end up in a commit.

## Steps

Work through these in order. Keep the user's time in mind: batch your questions,
lead with the ones that matter most, and offer a recommended answer for each.

### 1. Intake

Find out what is being built, what the user would count as a good morning
result, and which repos are involved. Sort the repos into three kinds; they go
in different `job.json` fields:

| Kind | `job.json` field | Needs a kit |
|---|---|---|
| The main repo the run edits | `repo` | Yes |
| Other repos the run edits | `extraDirs` | Yes |
| Repos the run only starts, to verify against (for example the API, for a client job) | `kits` | Yes |
| Repos only read for reference | `readDirs` | No |

Establish the job branch now, in every repo the run edits. It must be a branch
nobody else uses.

### 2. Read as the builder would

Read the whole spec and every design. Then list every place where a competent
builder would have to stop and guess:

- behaviour the spec doesn't cover (errors, empty states, edge cases, permissions)
- places where spec and design disagree
- terms used without definition, or used in two senses
- dependencies on things outside the job (other repos, services, hardware, data)
- anything that touches money, shared code, or contracts other apps rely on

Sort them by how expensive a wrong guess would be, and put the expensive ones to
the user. For cheap ones, say what the lead will probably pick and let the user
object. Write answers into `spec/answers.md`; do not edit the user's own spec
files unless they ask.

This step is where most of the value is. Do not rush it to get to the checklist.

### 3. Design coverage

For every screen the spec implies, confirm there is a design. The default for a
screen with no design is that the lead has a design agent design it first and
then builds from that (confirmed scenario U1), so list every undesigned screen
for the user now: they may prefer to design some themselves before the run.
Make sure `calibration.md` tells the design agents where the existing design
sources are and how to render a design to an image on this machine.
States of a designed screen that are not pictured are built from the design
system and flagged. Confirm the lead can actually open each design unattended:
an exported image or file in `designs/` always works; a link that needs a
sign-in may not.

### 4. Acceptance checklist

Draft `acceptance.md` from the template. Each item:

- has an id (`A-01`, `A-02`, ...) in a `### A-01 Title` heading, because the stop
  gate reads those headings
- states something observable in the running system, not an implementation detail
- says how a reviewer would check it and what evidence to capture
- is small enough to pass or fail on its own

Include the unglamorous items: the stacks start from a clean checkout using the
kits, existing tests still pass, nothing outside the job's scope changed.

Walk the user through it and get an explicit approval. This list is the contract;
the lead cannot change it and the run does not end until every item is passed or
parked.

### 5. Calibration

Fill in `calibration.md` from the template. Start from the global scenarios file
in the `autonomous-build` skill, then add what is specific to this job:

- decisions the user has already made that the lead must respect
- areas where the user wants more caution than usual, and areas where they
  explicitly want the lead to use its judgement
- what the lead may create, change, and delete in any shared environment
- anything that is off limits

Offer three or four boundary cases drawn from this particular job and ask how the
user would want each handled. Record them with the reason.

### 6. Prove the kits

Do not take a kit on trust. Every repo in `repo`, `extraDirs` and `kits` must
have a working `.autobuild/` kit on the job branch.

- A repo with no kit: stop and say that making one, with the `autobuild-kit`
  skill, is the next task. The job is not ready without it.
- For each kit, start a fresh agent with nothing but the kit's path and have it
  run `selftest.ps1` from a clean state: bring the stack up, exercise one flow,
  capture one piece of evidence the way a reviewer would, and reset. Then have
  it do the same for the stacks together, in the order the kits' READMEs give,
  if the job uses more than one.
- Check each kit's `local-files.txt` against this machine and the job's
  worktrees. A git-ignored file that exists in the main checkout but not in a
  fresh worktree is the classic failure: it cost one earlier run most of an
  app's tests.
- If the job needs glue the kits don't cover (how two stacks are joined for this
  job only), write it as a job runbook and set `runbook` in `job.json`. Prove
  that too.

Fix kits with the user until selftests pass without help. Kit fixes are commits
in that repo, so agree with the user where they land.

Also check that what the job needs is reachable: test environment, test
accounts, Docker Desktop running if a kit uses it, the emulator or device, and
simulators or mocks for hardware.

### 7. Guardrails

Confirm each of these and report what you found, not just that you checked:

- the job branch exists in every edited repo, is checked out in a clean working
  tree, and is not a branch anyone else uses
- no production credentials are reachable from the repos or the environment the
  run will have (look at env files, config, and credential helpers; report
  locations, never values). Add `Read(...)` rules to `deny` and patterns to
  `denyCommands` in `job.json` for the ones that exist.
- the permission mode in `job.json` is one the user has chosen knowingly. With
  `bypassPermissions` the guard still blocks file edits outside the repos and
  job folder, and pushes to other branches, but shell commands are not
  contained, so say that plainly.
- if any kit uses Docker, `denyCommands` blocks the commands that reach past
  it: mounting a host drive (`-v C:\`, `-v /c/`, `--mount ... source=C:`),
  `--privileged`, and `docker system prune` or removing containers and volumes
  the kit did not create. Docker can reach the whole machine.
- anything the run could reach that it shouldn't touch is named in
  `calibration.md`

### 8. Limits

Agree a wall-clock limit and write it into `job.json`. Explain that when it is
reached the lead stops starting new work, leaves the build working, and writes
its report. A spend limit (`budgetUsd`) is enforced only in a headless run; in a
desktop session it is a note, so say so if the user sets one.

### 9. Verdict

Give a clear go or no-go.

- **Go:** first run the launcher's own check,
  `node "<plugin root>/harness/run.js" "<job folder>" --dry-run`, and fix
  anything it reports. Then give the user the launch steps, with `<plugin root>`
  written out as the full path of the installed plugin:
  1. `node "<plugin root>/harness/run.js" "<job folder>" --arm`
  2. In the Claude desktop app, open a new Code session on the main repo folder
     itself, with worktree off. A worktree does not get the hooks.
  3. Send `/autobuild:autonomous-build <job folder>` as the first message. The
     first session opened in the repo after arming becomes the lead, so open no
     other session there first.
  4. Turn on keep-awake. If the machine sleeps or the app closes, the run stops
     and nothing restarts it.
  5. When the job is over, `node "<plugin root>/harness/run.js" "<job folder>" --disarm`.

  Say when the run will end at the latest and that the report will be at
  `<job folder>/report.md`. If the user wants it unattended with automatic
  restarts and a hard spend cap instead, the headless launch is the same command
  with no flag.
- **No-go:** list exactly what is missing, most important first.

Do not arm or launch the run yourself unless the user tells you to.

## After a run

When the user comes back with a finished run, help them close the loop:

- go through `report.md`, the parked questions, and the flagged decisions
- for any call the user disagrees with, add a scenario with its reason to the
  global scenarios file, so the next run gets it right
- review any changes the run made to a kit, and note anything a kit got wrong
  so it is fixed in that repo
- run `--disarm` if the job was armed
