#!/usr/bin/env node
// SessionStart hook: after a start, restart, or context compaction, tells the
// lead where it is. Plain statements of fact; the skill supplies the method.
'use strict';
const fs = require('fs');
const path = require('path');
const { summary, jobFromContext, claimLead, leadSession } = require('./gate');

const { jobDir } = jobFromContext();
let input = {};
try { input = JSON.parse(fs.readFileSync(0, 'utf8') || '{}'); } catch { /* no input */ }
if (jobDir) claimLead(jobDir, input.session_id);
// Sessions other than the job's lead get no build context.
if (jobDir && (!input.session_id || leadSession(jobDir) === input.session_id)) {
  const s = summary(jobDir);
  const run = (() => { try { return JSON.parse(fs.readFileSync(path.join(jobDir, 'state', 'run.json'), 'utf8')); } catch { return {}; } })();
  const attended = run.mode === 'attended';
  const lines = [
    attended
      ? 'This session is the lead of an autonomous build, running in a visible session. The user may read along and may type a message at any time; answer it and carry on. Do not wait for them and do not ask them questions in the conversation.'
      : 'This session is the lead of an unattended autonomous build. Nobody is available to answer questions.',
    `Job folder: ${jobDir}`,
    'The operating manual is the autonomous-build skill.',
    `Acceptance items: ${s.total} total, ${s.passed} passed, ${s.parked} parked, ${s.open} open.`,
    s.passed + s.parked > 0 || s.open < s.total
      ? 'Earlier work on this job is recorded in the job folder under state/. The plan, decisions, parked questions and status there are current.'
      : 'No acceptance item has been completed yet.',
  ];
  try {
    const notes = fs.statSync(path.join(jobDir, 'human-notes.md'));
    lines.push(`Notes from the user are in human-notes.md in the job folder, last changed ${notes.mtime.toISOString()}. They may change what was planned.`);
  } catch { /* no notes file */ }
  if (s.deadline) lines.push(`The run's time limit is ${new Date(s.deadline).toISOString()}. The current time is ${new Date().toISOString()}.`);
  process.stdout.write(lines.join('\n'));
}
