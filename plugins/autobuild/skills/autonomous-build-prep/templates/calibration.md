# Calibration: <job name>

These rules are specific to this job. Where they disagree with the global
scenarios file, these win.

## Decisions already made

Things the user has settled. Treat them as part of the spec.

- <decision> (why: <reason>)

## Use your judgement here

Areas where the user explicitly wants the lead to decide and log, without flagging.

- <area>

## Take extra care here

Areas where the user wants a flag or a park even for calls that would normally
be decided.

- <area> (why: <reason>)

## Shared environments

| Environment | May create | May change | May delete |
|---|---|---|---|
| <name> | <what, and with what prefix> | <what> | only what this run created |

## Off limits

- <thing the run must not touch or do>

## Job-specific scenarios

| Situation | Outcome | Why |
|---|---|---|
| <situation> | <1 decide / 2 flag / 3 park / 4 never> | <reason> |

## Design gaps accepted

Screens or states with no design, where the user said to use judgement.

- <screen or state>
