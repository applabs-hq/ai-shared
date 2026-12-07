#!/usr/bin/env node
// Stop hook: refuses to let an autonomous build end while the job is unfinished.
// Does nothing unless the job folder arrives through AUTOBUILD_JOB (headless) or
// as an argument (armed repo).
'use strict';
const fs = require('fs');
const path = require('path');
const { evaluate, jobFromContext, leadSession } = require('./gate');

// Blocks in a row with no progress in the job folder before the gate lets the
// session end. Headless, the launcher then restarts with a fresh context; in a
// desktop session the lead goes idle until someone types to it.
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

// Files the hooks themselves write are not progress.
const NOT_PROGRESS = new Set(['logs', 'harness', '.protected', '.gate.json', 'lead-session.json', 'run.json', 'settings.json']);

// A mark that changes whenever the lead or its agents write to state/ or evidence/.
function progressMark(jobDir) {
  let latest = 0, count = 0;
  const walk = (dir, top) => {
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (top && NOT_PROGRESS.has(e.name)) continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p, false);
      else { count++; try { latest = Math.max(latest, fs.statSync(p).mtimeMs); } catch { /* gone */ } }
    }
  };
  walk(path.join(jobDir, 'state'), true);
  walk(path.join(jobDir, 'evidence'), false);
  return `${count}:${Math.floor(latest)}`;
}

function main() {
  const { jobDir, sha } = jobFromContext();
  if (!jobDir) return 0;
  const input = readStdin();
  const headless = Boolean(process.env.AUTOBUILD_JOB);

  // Only the job's lead session is held open; any other session ends normally.
  // In an armed repo nothing is held until a session has claimed the lead.
  const lead = leadSession(jobDir);
  if (!lead && !headless) return 0;
  if (lead && input.session_id && input.session_id !== lead) return 0;

  // The lead ends its turn to wait for background agents; their results wake it.
  if (agentsStillRunning(input.background_tasks)) {
    log(jobDir, `allow: background agents running ${JSON.stringify(input.background_tasks)}`);
    return 0;
  }

  let result;
  try { result = evaluate(jobDir, Date.now(), sha); }
  catch (e) {
    // A crash must not let the lead stop with work open. Report it as a problem;
    // the stall limit still applies, so a broken gate cannot hold the lead forever.
    result = { done: false, deadlinePassed: false, problems: [`The stop gate could not read the job state (${e.message}). Check that state/status.json has the shape the autonomous-build skill gives, then carry on.`] };
  }
  if (result.done) { log(jobDir, 'allow: job finished'); return 0; }

  const stallFile = path.join(jobDir, 'state', '.gate.json');
  const fingerprint = `${result.problems.join('|')}#${progressMark(jobDir)}`;
  let stall = { fingerprint: '', count: 0 };
  try { stall = JSON.parse(fs.readFileSync(stallFile, 'utf8')); } catch { /* first block */ }
  stall = stall.fingerprint === fingerprint ? { fingerprint, count: stall.count + 1 } : { fingerprint, count: 1 };
  try { fs.mkdirSync(path.dirname(stallFile), { recursive: true }); fs.writeFileSync(stallFile, JSON.stringify(stall)); } catch { /* ignore */ }

  if (stall.count > STALL_LIMIT) {
    log(jobDir, `allow: stalled after ${STALL_LIMIT} blocks with no progress: ${result.problems.join('|')}`);
    try { fs.unlinkSync(stallFile); } catch { /* ignore */ }
    return 0;
  }

  const reason = [
    'The autonomous build is not finished, so this session cannot end yet.',
    ...result.problems.map(p => `- ${p}`),
    result.deadlinePassed
      ? 'Do only what is listed above, then stop.'
      : 'Keep working. Do not wait for an answer from the user. If an item truly cannot be completed, park it with an entry in state/parked.md and move on.',
  ].join('\n');
  log(jobDir, `block #${stall.count}: ${result.problems.join('|')}`);
  process.stdout.write(JSON.stringify({ decision: 'block', reason }));
  return 0;
}

// Any crash outside the gate itself still blocks rather than silently allowing.
try { process.exit(main()); }
catch (e) {
  process.stdout.write(JSON.stringify({ decision: 'block', reason: `The stop hook failed (${e.message}). Keep working; if this repeats, record it in report.md.` }));
  process.exit(0);
}
