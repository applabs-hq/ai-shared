# Acceptance checklist: <job name>

Approved by: <name>, <date>

The run is finished when every item below is passed, or parked with a reason.
Item headings must keep the form `### A-01 Title`; the stop gate reads them.

## Baseline

### A-01 Starts from a clean checkout
**True when:** on a fresh checkout of the job branch, each kit's `reset.ps1` and
`up.ps1` bring the system up with no manual fixes, and `selftest.ps1` passes.
**Check by:** a fresh agent uses only the kits (and the job runbook, if any).
**Evidence:** the commands run, the selftest output, and a screenshot of the running app.

### A-02 Existing checks still pass
**True when:** the repo's existing tests and static analysis pass on the job branch.
**Check by:** running them as the kit's README describes.
**Evidence:** the command output summary.

## <Area>

### A-03 <Observable behaviour>
**True when:** <what a person using the running system would see>
**Check by:** <steps a reviewer follows>
**Evidence:** <screenshots, recording, or API responses to capture>
**Design:** <path in designs/, if a UI item>
**Reference:** <how the existing app behaves, if parity matters>
