#!/usr/bin/env node
// SessionStart hook: after a start, restart, or context compaction, tells the
// lead where it is. Plain statements of fact; the skill supplies the method.
// In an armed repo the first session to start claims the lead, and the run's
// clock starts then, not when the job was armed.
'use strict';
const fs = require('fs');
const path = require('path');
const { summary, jobFromContext, claimLead, leadSession, readJson } = require('./gate');

function startClock(jobDir) {
  const file = path.join(jobDir, 'state', 'run.json');
  const run = readJson(file).value;
  if (!run || run.deadline || !(run.hours > 0)) return;
  const now = Date.now();
  const next = { ...run, startedAt: new Date(now).toISOString(), deadline: new Date(now + run.hours * 3600 * 1000).toISOString(), outcome: 'running' };
  try { fs.writeFileSync(file, JSON.stringify(next, null, 2)); } catch { /* the gate still works without a deadline */ }
}

const { jobDir } = jobFromContext();
let input = {};
try { input = JSON.parse(fs.readFileSync(0, 'utf8') || '{}'); } catch { /* no input */ }
// Only a brand-new session may claim: not a resumed old one, and not a /clear.
if (jobDir && (!input.source || input.source === 'startup') && claimLead(jobDir, input.session_id)) startClock(jobDir);
// Sessions other than the job's lead get no build context.
if (jobDir && (!input.session_id || leadSession(jobDir) === input.session_id)) {
  const s = summary(jobDir);
  const run = readJson(path.join(jobDir, 'state', 'run.json')).value || {};
  const attended = run.mode === 'attended';
  const started = ['plan.md', 'status.json'].some(f => fs.existsSync(path.join(jobDir, 'state', f)));
  const lines = [
    attended
      ? 'This session is the lead of an autonomous build, running in a visible session. The user may read along and may type a message at any time; answer it and carry on. Do not wait for them and do not ask them questions in the conversation.'
      : 'This session is the lead of an unattended autonomous build. Nobody is available to answer questions.',
    `Job folder: ${jobDir}`,
    'The operating manual is the autonomous-build skill.',
    `Acceptance items: ${s.total} total, ${s.passed} passed, ${s.parked} parked, ${s.open} open.`,
    started
      ? 'This run has started before: state/plan.md or state/status.json exists. Resume from what state/ records; it is current.'
      : 'This is a fresh start: there is no state/plan.md or state/status.json yet.',
  ];
  try {
    const notes = fs.statSync(path.join(jobDir, 'human-notes.md'));
    lines.push(`Notes from the user are in human-notes.md in the job folder, last changed ${notes.mtime.toISOString()}. They may change what was planned.`);
  } catch { /* no notes file */ }
  const end = summary(jobDir).deadline;
  if (end) lines.push(`The run's time limit is ${new Date(end).toISOString()}. The current time is ${new Date().toISOString()}.`);
  process.stdout.write(lines.join('\n'));
}
