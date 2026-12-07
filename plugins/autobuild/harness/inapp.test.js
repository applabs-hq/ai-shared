// In-app mode: hooks get the job folder as an argument, and only the session
// that claimed the job is held open. Run with: node --test
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

function job() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inapp-'));
  fs.writeFileSync(path.join(dir, 'acceptance.md'), '### A-01 Starts\n');
  fs.writeFileSync(path.join(dir, 'calibration.md'), 'x');
  fs.writeFileSync(path.join(dir, 'job.json'), JSON.stringify({ name: 't', repo: dir, branch: 'b' }));
  return dir;
}

// No launcher variables: everything arrives as arguments, as in an armed repo.
function run(script, input, args) {
  const clean = { ...process.env };
  delete clean.AUTOBUILD_JOB;
  delete clean.AUTOBUILD_ACCEPT_SHA;
  return spawnSync(process.execPath, [path.join(__dirname, script), ...args], {
    input: JSON.stringify(input), encoding: 'utf8', env: clean,
  });
}

test('hooks do nothing with neither variable nor argument', () => {
  assert.equal(run('stop-hook.js', {}, []).stdout, '');
  assert.equal(run('guard.js', { tool_name: 'Bash', tool_input: { command: 'git push' } }, []).status, 0);
});

test('the first session to start claims the job and gets the build context', () => {
  const dir = job();
  const first = run('session-context.js', { session_id: 'lead-1', source: 'startup' }, [dir]);
  assert.match(first.stdout, /lead of an unattended autonomous build/);
  const other = run('session-context.js', { session_id: 'other-2', source: 'startup' }, [dir]);
  assert.equal(other.stdout, '');
  const claim = JSON.parse(fs.readFileSync(path.join(dir, 'state', 'lead-session.json'), 'utf8'));
  assert.equal(claim.session_id, 'lead-1');
});

test('attended runs say the user may be watching', () => {
  const dir = job();
  fs.mkdirSync(path.join(dir, 'state'));
  fs.writeFileSync(path.join(dir, 'state', 'run.json'), JSON.stringify({ mode: 'attended' }));
  fs.writeFileSync(path.join(dir, 'human-notes.md'), 'note');
  const out = run('session-context.js', { session_id: 's', source: 'startup' }, [dir]).stdout;
  assert.match(out, /visible session/);
  assert.match(out, /human-notes\.md/);
});

test('the stop gate holds the lead session and lets other sessions end', () => {
  const dir = job();
  run('session-context.js', { session_id: 'lead-1', source: 'startup' }, [dir]);
  const lead = run('stop-hook.js', { session_id: 'lead-1' }, [dir]);
  assert.equal(JSON.parse(lead.stdout).decision, 'block');
  const other = run('stop-hook.js', { session_id: 'other-2' }, [dir]);
  assert.equal(other.stdout, '');
});

test('the stop gate checks the acceptance hash passed as an argument', () => {
  const dir = job();
  run('session-context.js', { session_id: 'x', source: 'startup' }, [dir]);
  const r = run('stop-hook.js', { session_id: 'x' }, [dir, 'not-the-real-hash']);
  assert.match(JSON.parse(r.stdout).reason, /has been changed/);
});

test('before any session claims the lead, the stop gate holds nobody', () => {
  const dir = job();
  assert.equal(run('stop-hook.js', { session_id: 'early' }, [dir]).stdout, '');
});

test('only a brand-new session can claim the lead, not a resumed or cleared one', () => {
  const dir = job();
  assert.equal(run('session-context.js', { session_id: 'old', source: 'resume' }, [dir]).stdout, '');
  assert.equal(run('session-context.js', { session_id: 'cleared', source: 'clear' }, [dir]).stdout, '');
  assert.ok(!fs.existsSync(path.join(dir, 'state', 'lead-session.json')));
  assert.match(run('session-context.js', { session_id: 'new', source: 'startup' }, [dir]).stdout, /lead of/);
});

test('in an armed run the clock starts when the lead claims', () => {
  const dir = job();
  fs.mkdirSync(path.join(dir, 'state'));
  fs.writeFileSync(path.join(dir, 'state', 'run.json'), JSON.stringify({ mode: 'attended', outcome: 'armed', hours: 2, deadline: null }));
  const before = Date.now();
  run('session-context.js', { session_id: 'lead', source: 'startup' }, [dir]);
  const r = JSON.parse(fs.readFileSync(path.join(dir, 'state', 'run.json'), 'utf8'));
  const end = Date.parse(r.deadline);
  assert.equal(r.outcome, 'running');
  assert.ok(end >= before + 2 * 3600 * 1000 && end <= Date.now() + 2 * 3600 * 1000);
});

test('the session context says resume only when the plan or status exists', () => {
  const dir = job();
  fs.mkdirSync(path.join(dir, 'state', 'harness'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'state', 'run.json'), '{}');
  assert.match(run('session-context.js', { session_id: 'a', source: 'startup' }, [dir]).stdout, /fresh start/);
  fs.writeFileSync(path.join(dir, 'state', 'plan.md'), '# plan');
  assert.match(run('session-context.js', { session_id: 'a', source: 'compact' }, [dir]).stdout, /started before/);
});

test('the guard blocks rather than allows when it cannot read job.json', () => {
  const dir = job();
  fs.writeFileSync(path.join(dir, 'job.json'), '{ not json');
  const r = run('guard.js', { tool_name: 'Bash', tool_input: { command: 'git push --force origin main' } }, [dir]);
  assert.equal(r.status, 2);
  const shape = job();
  fs.writeFileSync(path.join(shape, 'job.json'), JSON.stringify({ name: 't', repo: shape, branch: 'b', denyCommands: { pattern: 'x' } }));
  assert.equal(run('guard.js', { tool_name: 'Bash', tool_input: { command: 'git push --force origin main' } }, [shape]).status, 2);
});

test('the guard works from an argument', () => {
  const dir = job();
  const r = run('guard.js', { tool_name: 'Edit', tool_input: { file_path: path.join(dir, 'acceptance.md') } }, [dir]);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /read-only/);
});
