#!/usr/bin/env node
// Stop hook: refuses to let an autonomous build end while the job is unfinished.
// Does nothing unless the launcher set AUTOBUILD_JOB.
'use strict';
const fs = require('fs');
const path = require('path');
const { evaluate, jobFromContext, leadSession } = require('./gate');

// Blocks with an unchanged problem list before the gate gives up and lets the
// session end. The launcher then decides whether to restart with a fresh context.
const STALL_LIMIT = 12;

function readStdin() {
  try { return JSON.parse(fs.readFileSync(0, 'utf8') || '{}'); } catch { return {}; }
}

function log(jobDir, line) {
  try {
    const dir = path.join(jobDir, 'state', 'logs');
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(path.join(dir, 'stop-hook.log'), `${new Date().toISOString()} ${line}\n`);
  } catch { /* logging must never break the hook */ }
}

function agentsStillRunning(tasks) {
  if (!Array.isArray(tasks)) return false;
  const finished = /^(completed|complete|done|failed|error|killed|stopped|cancelled|canceled)$/i;
  return tasks.some(t => t && /agent/i.test(String(t.type || '')) && !finished.test(String(t.status || '')));
}

function main() {
  const { jobDir, sha } = jobFromContext();
  if (!jobDir) return 0;
  const input = readStdin();

  // Only the job's lead session is held open; any other session ends normally.
  const lead = leadSession(jobDir);
  if (lead && input.session_id && input.session_id !== lead) return 0;

  // The lead ends its turn to wait for background agents; their results wake it.
  if (agentsStillRunning(input.background_tasks)) {
    log(jobDir, `allow: background agents running ${JSON.stringify(input.background_tasks)}`);
    return 0;
  }

  const result = evaluate(jobDir, Date.now(), sha);
  if (result.done) { log(jobDir, 'allow: job finished'); return 0; }

  const stallFile = path.join(jobDir, 'state', '.gate.json');
  const fingerprint = result.problems.join('|');
  let stall = { fingerprint: '', count: 0 };
  try { stall = JSON.parse(fs.readFileSync(stallFile, 'utf8')); } catch { /* first block */ }
  stall = stall.fingerprint === fingerprint ? { fingerprint, count: stall.count + 1 } : { fingerprint, count: 1 };
  try { fs.mkdirSync(path.dirname(stallFile), { recursive: true }); fs.writeFileSync(stallFile, JSON.stringify(stall)); } catch { /* ignore */ }

  if (stall.count > STALL_LIMIT) {
    log(jobDir, `allow: stalled after ${STALL_LIMIT} unchanged blocks: ${fingerprint}`);
    try { fs.unlinkSync(stallFile); } catch { /* ignore */ }
    return 0;
  }

  const reason = [
    'The autonomous build is not finished, so this session cannot end yet.',
    ...result.problems.map(p => `- ${p}`),
    result.deadlinePassed
      ? 'Do only what is listed above, then stop.'
      : 'Keep working. Nobody is available to answer questions. If an item truly cannot be completed, park it with an entry in state/parked.md and move on.',
  ].join('\n');
  log(jobDir, `block #${stall.count}: ${fingerprint}`);
  process.stdout.write(JSON.stringify({ decision: 'block', reason }));
  return 0;
}

process.exit(main());
