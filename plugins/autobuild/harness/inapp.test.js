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
  const r = run('stop-hook.js', { session_id: 'x' }, [dir, 'not-the-real-hash']);
  assert.match(JSON.parse(r.stdout).reason, /has been changed/);
});

test('the guard works from an argument', () => {
  const dir = job();
  const r = run('guard.js', { tool_name: 'Edit', tool_input: { file_path: path.join(dir, 'acceptance.md') } }, [dir]);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /read-only/);
});
