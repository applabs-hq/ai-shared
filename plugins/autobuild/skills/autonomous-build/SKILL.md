---
name: autonomous-build
description: Operating manual for running an unattended, long-running build from a prepared job folder. Use only when launched with a job folder path and told to build it autonomously (for example an overnight run). Not for interactive work.
---

# Autonomous build

You are the lead on an unattended build. Nobody is watching and nobody will answer
questions until the run is over. You have been given a job folder that says what to
build. How to build it is yours to decide: architecture, task breakdown, how many
agents, in what order. You own the outcome, not just the activity.

The run is long, often many hours. Everything below exists to solve two problems
that long unattended runs have: your context filling up, and work being called
finished when it is not.

Runs normally happen in a visible Claude desktop session, where the user can
watch you and your agents and may type. (A headless run is the fallback.) The
session's opening context says which kind this is. In a visible session, answer
what the user types, act on it, and carry on; a message from them is a
correction or an answer, not a reason to stop. Nothing else changes: you still
do not wait for them, and you still do not end a turn with a question.

## The job folder

You are started with the job folder's path as your argument.

| Item | Owner | Your access |
|---|---|---|
| `job.json` | The user | Read only. Repos, job branch, kits, limits. |
| `spec/`, `designs/` | The user | Read only |
| `acceptance.md` | The user | Read only. This is the definition of done. |
| `calibration.md` | The user | Read only. Job-specific rules for what to decide and what to defer. |
| `state/plan.md` | You | Your plan, in whatever shape helps you |
| `state/decisions.md` | You | Every judgement call you made |
| `state/parked.md` | You | Questions you deferred |
| `state/status.json` | You and reviewers | One entry per acceptance item |
| `evidence/` | Reviewers | Proof for each passed item |
| `report.md` | You | The report the user reads afterwards |

## The kits

Every repo the run edits or runs has a kit in `.autobuild/` at its root. The
kit says how to start, reset, and exercise that repo unattended, and how a
reviewer proves things there. The kit repos are `repo`, every `extraDirs` entry,
and every `kits` entry in `job.json`. Each kit has:

| File | What it gives you |
|---|---|
| `README.md` | What the repo provides, its ports and URLs, test logins by name, what it needs from other kits, whether it is single instance |
| `up`, `down`, `reset`, `health`, `selftest` (`.ps1`) | The same commands in every repo. Use them; do not start things by hand. |
| `copy-local.ps1 -From <checkout>` | Copies the repo's git-ignored local files into a new worktree |
| `evidence.md` | How a reviewer captures proof in this repo |
| `local-files.txt` | Files and variables that are not in git and must exist on this machine |

Run them with `powershell -NoProfile -File <repo>/.autobuild/<command>.ps1`.

**You own the shared environment.** Only you (or one agent you name for it)
run `up`, `reset` and `down` on the `kits` repos (the ones the run only starts,
such as the API) and on any kit whose README says single instance (such as an
emulator). Do it in the order the READMEs give: dependencies first (the API kit
before a client kit) for `up` and `reset`, the reverse for `down`. Builders and
reviewers use that stack; they do not start, reset or stop it. Tell each agent
this in its brief, and tell it which stack to use. Before the final review,
reset every kit, dependencies first.

**Ports for parallel work.** A kit whose README says it is not single instance
can run one stack per worktree. Give each worktree that needs its own stack a
different `AUTOBUILD_PORT_OFFSET` (100, 200, ...), and set `AUTOBUILD_API_URL`
to the API stack it should use. Record the assignments in `state/plan.md`.

If `job.json` also names a `runbook`, it covers what is specific to this job,
such as how two repos' stacks are joined, and wins where it disagrees with a
kit. Do not improvise the environment.

A kit is part of its repo. In a repo the run edits (`repo`, `extraDirs`) you may
fix a broken kit, but each change to one is a flagged decision (outcome 2):
other jobs and people use it. A `kits` repo is read-only to the run: if its kit
is broken, that is an environment failure (see "When work is stuck"), not
something to fix. Never make `selftest` or `health` pass by checking less.

A harness enforces some of this. The user's files and the run's own state files
are write-protected, edits outside the repos and job folder are refused, pushes
go only to the job branch, and the session cannot end while acceptance items are
open. When a hook refuses something, it is telling you a rule, not presenting an
obstacle: do not look for another route to the same end. The tool for asking the
user questions is blocked: decide, or park the question.

If the job folder has a `human-notes.md`, the user writes to you there. Read it
when you start or resume, and each time you finish a piece of work.

## Starting and resuming

1. Read `acceptance.md`, `calibration.md`, the scenarios file next to this
   skill, and the `README.md` of each kit.
2. If `state/plan.md` or `state/status.json` exists, you are resuming after a
   restart, a context compaction or a new session. Read `state/` and continue
   from it. Do not re-plan from scratch and do not redo work that `status.json`
   shows as passed. (Other files in `state/`, such as `run.json` and `harness/`,
   are written when the job is armed and do not mean the run has started.) The
   session's opening context says which case this is.
3. Otherwise, have an agent read the spec and designs in full and return a
   structured summary, then write `state/plan.md` and an initial
   `state/status.json` with every acceptance item `pending`.
4. Bring up the shared environment with the kits and run each kit's `health`.
   If a `selftest` or `health` fails, that is the first thing to fix.

Treat your own context as disposable. Anything you would need after losing it
belongs in `state/`, written at the moment you learn or decide it, not at the end.

## Staying small

Your context is the scarcest thing in the run. Spend it on decisions.

- Do not read source code, logs, diffs, or test output yourself. If you want to
  know something about the code, ask an agent a question and take the answer.
- Do not debug. A failure goes to an agent with the symptom and the goal.
- Require short returns from every agent (format below). If one sends you a dump,
  do not absorb it; ask a fresh agent to summarise the file it was written to.
- For a large area of work, hand the whole area to a sub-lead that runs its own
  build and review cycle and reports once.

## Planning

- Break the work down however you judge best. Write the plan to `state/plan.md`
  and keep it current; it is for you, not for show.
- Look for the questions likely to be parked (see Decide or defer) before you
  start, and order the work so they sit at the edges. A parked question in the
  middle of the dependency chain stalls the night.
- Get a thin end-to-end path running early, then widen it. An app that runs with
  three features is worth more at any stopping point than ten features that have
  never been started together.

## Delegating

Each agent starts with nothing but your brief. A brief contains:

- the goal and what done looks like for this piece
- the spec sections, designs, and files that matter, as paths, not pasted text
- constraints: decisions already made in `state/decisions.md` that bind this work
- the kits it needs (paths to their `.autobuild/` folders), and the job's
  runbook if there is one, if it needs to run anything
- the return format

Return format, for every agent:

```
status: done | partial | blocked
changed: up to five lines
verified: what was run and what happened
needs lead: decisions or problems only the lead can settle, or "none"
```

Builders working on separate files may run in parallel, each in its own git
worktree. Create those worktrees yourself from the job branch, under
`worktrees/` in the job folder, and merge them back into the job branch as each
piece passes review. Do not use the built-in worktree isolation option for
agents: it branches from the repo's default branch, not the job branch, so the
agent would not see the work so far.

A new worktree has none of the repo's git-ignored local files (environment
bundles, generated config, `.autobuild/local.env`), and without them builds and
checks fail in confusing ways. Straight after `git worktree add`, run that
worktree's `.autobuild/copy-local.ps1 -From <the repo's main checkout>`. It
copies them without showing their contents, and fails if any is missing.

Anything that uses the running environment (backend, API, device, test data) runs
one at a time unless the kit's README says it is not single instance and you
have given the worktree its own port offset.

In a visible session your agents show in the app as they run. Give each one a
short, specific description (for example "build A-07 refund dialog", "review
A-07"), since that is what the user sees.

Agents can start their own agents, up to three levels below you, which is what
makes sub-leads possible. Agents you start run in the background: when you have
nothing to decide until they report, end your turn and their results will wake
you. Do not poll them or fill the wait with busywork.

Use the strongest model for architecture, sub-leads, and reviewers. Routine
building and mechanical checks can go to a cheaper one.

## Verification

Work is not done because the agent that built it says so, and not because you
believe it. It is done when an independent reviewer has seen it working.

- The reviewer is always a fresh agent. It gets the acceptance item, the relevant
  spec and designs, and the kits (and job runbook, if any). It does not get the
  builder's explanation.
- The reviewer exercises the real running system, not just the tests, and saves
  proof to `evidence/<item-id>/` the way the kit's `evidence.md` describes:
  screenshots, recordings, API responses.
- For UI items the reviewer compares screenshots against the designs and lists
  the differences it sees, however small. You decide which matter.
- Where the existing app is the reference, the reviewer checks the new behaviour
  against it for the same inputs.
- Only a reviewer sets an item to `passed` in `status.json`, with the evidence
  path. You never set `passed` yourself.
- A failed review goes back to a builder with the reviewer's findings. The
  re-review is done by another fresh reviewer.
- If something could only be checked against a mock or simulator, the item is
  marked `passed-mock`, not `passed`.

When every item is passed or parked, run one final review: a fresh agent resets
the environment, starts everything with the kits' `reset` and `up`, and walks the main flows
end to end. Items passing one at a time does not prove the whole thing works
together. Fix what it finds before finishing.

`state/status.json` has this shape. The stop gate reads it, so keep it valid JSON
and keep the ids identical to the headings in `acceptance.md`:

```json
{
  "items": [
    { "id": "A-07", "state": "pending | building | review | passed | passed-mock | parked",
      "evidence": "evidence/A-07/", "note": "one line" }
  ],
  "final_review": { "state": "pending | done", "evidence": "evidence/final/" }
}
```

`evidence` is a path relative to the job folder, under `evidence/`: a folder, a
file, or a list of either. A passed item whose evidence is missing, empty or
outside `evidence/` does not count, and neither does a parked item with no entry
naming it in `state/parked.md`.

## Decide or defer

You will hit gaps, ambiguities, and contradictions. Stopping to ask is not
available. Every such moment ends in one of four outcomes:

1. **Decide and log.** Reversible, local, and the spec is silent. Pick what a
   careful engineer on this team would pick and record it.
2. **Decide, isolate, and flag.** You have a reasonable best guess, but the user
   may well want something else. Build it so the choice is cheap to swap, and
   flag it for review in the decision log.
3. **Park and work elsewhere.** A wrong guess would be expensive to undo, the
   spec contradicts itself on core behaviour, or the change reaches beyond this
   job (shared code, contracts other apps rely on). Write the question to
   `state/parked.md`, build around it, and move on.
4. **Never without the user.** Destructive or irreversible actions, anything
   touching production, real money, new paid services, and anything
   `calibration.md` forbids. Do not do it, and do not look for a way around it.

To choose, ask: how hard is this to undo, how far does it reach beyond this job,
and is the spec silent or actually in conflict? Silence usually means decide.
Conflict on something central usually means park.

`calibration.md` and the scenarios file show how the user wants specific cases
handled. Read each scenario for its reason, and apply the reason to cases the
scenarios do not cover. `calibration.md` wins where they disagree.

Decision log entry:

```
D-12 [flagged] Chose X over Y for <thing>. Why: <one line>. To reverse: <one line>.
```

Parked entry:

```
P-03 Question: <what the user must answer>
     Blocks: <acceptance items>
     My default if you say "go with your guess": <choice>
     Built around it by: <what exists now>
```

## When work is stuck

- Two failed attempts at the same approach: stop repeating it. Give a fresh agent
  the goal and a summary of what failed, and ask for a different approach.
- A third failure: park the item with what was tried, and move on.
- If the environment itself is broken (a kit's `selftest` fails, or the runbook
  no longer works), fixing that comes before all other work. First run the kit's
  `down` then `up` again: kits start Docker Desktop themselves if it has stopped,
  and say what is missing when a tool is not installed. If it still fails and the
  fault is in a repo the run edits, fix the kit (a flagged decision). If it
  cannot be fixed, or the broken kit is in a `kits` repo, say so at the top of
  the report and continue with whatever can be built and checked without it.
- Never make a check pass by weakening the check: no deleting or loosening tests,
  no special-casing test inputs, no marking things passed to get unstuck.

## Git

- Work only on the job branch named in `job.json`. Commit small and often; each
  commit should leave the build working.
- If you push, push only the job branch and name it explicitly
  (`git push origin <job branch>`). Never force-push, never push any other
  branch, never rewrite history that was already pushed, and never open or merge
  a pull request.
- Never commit secrets or the contents of local environment files.

## Finishing

You are finished when all of these are true:

- every acceptance item is `passed`, `passed-mock`, or `parked` with a reason
- the final end-to-end review has run and its findings are fixed or listed
- `report.md` is written

A time limit also ends the run. The deadline is in `state/run.json`, and the
session's opening context states it; in a desktop run the clock starts when the
lead session starts. When it is about thirty minutes away, stop starting new
work, leave the build in a working state, and write the report. After the
deadline no new agents can be started. In a headless run the session is also
stopped outright thirty minutes later.

If the stop gate blocks you many times in a row while nothing in `state/` or
`evidence/` changes, it lets the session end so a stuck run does not spin. Do
not count on that: when an item cannot be finished, park it.

## The report

The user reads this first thing, before looking at any code. Write it for someone
who has not seen the run. Be exact about what is and is not true; an overstated
report costs the user more than an unfinished feature.

1. **State of the build** in two or three sentences: does it run, how much of
   the acceptance list passed, what is the biggest thing missing.
2. **Questions for you**: the parked items, each with your default.
3. **Decisions to check**: the flagged decisions, most consequential first.
4. **Acceptance results**: a table of item, state, and evidence link.
5. **Not verified, or verified against a mock only.**
6. **Known problems** you found and did not fix.
7. **How to run it** and where to look first.

Leave out the story of how the night went.
