// Run with: node --test
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { decide } = require('./guard');
const { sha256 } = require('./gate');

function tmp(prefix) { return fs.mkdtempSync(path.join(os.tmpdir(), prefix)); }
function write(dir, rel, content) {
  const p = path.join(dir, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, typeof content === 'string' ? content : JSON.stringify(content));
}

function setup(extra = {}) {
  const repo = tmp('repo-');
  const jobDir = tmp('job-');
  write(jobDir, 'job.json', { name: 't', repo, branch: 'autobuild/t', permissionMode: 'default', limits: { hours: 1 } });
  write(jobDir, 'acceptance.md', '### A-01 Starts\n');
  write(jobDir, 'calibration.md', 'x');
  for (const [k, v] of Object.entries(extra)) write(jobDir, k, v);
  return { repo, jobDir, env: { AUTOBUILD_JOB: jobDir } };
}
const edit = (file_path, cwd) => ({ tool_name: 'Edit', tool_input: { file_path }, cwd });
const bash = command => ({ tool_name: 'Bash', tool_input: { command } });

test('guard does nothing outside an autonomous build', () => {
  assert.equal(decide(edit('C:/anything'), {}), null);
});

test('guard protects the user\'s job files', () => {
  const { jobDir, env } = setup();
  assert.match(decide(edit(path.join(jobDir, 'acceptance.md')), env), /read-only/);
  assert.match(decide(edit(path.join(jobDir, 'calibration.md')), env), /read-only/);
  assert.match(decide(edit(path.join(jobDir, 'spec', 'a.md')), env), /read-only/);
  assert.match(decide(edit(path.join(jobDir, 'designs', 'x', 'a.png')), env), /read-only/);
  assert.match(decide(edit(path.join(jobDir, 'state', '.protected', 'acceptance.md')), env), /read-only/);
});

test('guard allows state, evidence, report and repo edits', () => {
  const { jobDir, repo, env } = setup();
  assert.equal(decide(edit(path.join(jobDir, 'state', 'status.json')), env), null);
  assert.equal(decide(edit(path.join(jobDir, 'evidence', 'A-01', 'n.md')), env), null);
  assert.equal(decide(edit(path.join(jobDir, 'report.md')), env), null);
  assert.equal(decide(edit(path.join(repo, 'lib', 'main.dart')), env), null);
  assert.equal(decide(edit('lib/main.dart', repo), env), null);
});

test('guard blocks edits outside the allowed roots', () => {
  const { env } = setup();
  const outside = path.join(os.homedir(), '.claude', 'settings.json');
  assert.match(decide(edit(outside), env), /outside/);
});

test('guard treats reference folders as read-only', () => {
  const ref = tmp('ref-');
  const { jobDir, env } = setup();
  const job = JSON.parse(fs.readFileSync(path.join(jobDir, 'job.json'), 'utf8'));
  // put the reference folder outside the temp dir's allowance by checking the message only
  write(jobDir, 'job.json', { ...job, readDirs: [path.join(os.homedir(), 'some-reference-repo')] });
  assert.match(decide(edit(path.join(os.homedir(), 'some-reference-repo', 'lib', 'a.dart')), env), /read-only for this job/);
  void ref;
});

test('guard applies job-specific command rules', () => {
  const { jobDir, env } = setup();
  const job = JSON.parse(fs.readFileSync(path.join(jobDir, 'job.json'), 'utf8'));
  write(jobDir, 'job.json', { ...job, denyCommands: [
    { pattern: String.raw`pm\s+(clear|uninstall)\s+co\.nz\.applabs\.pos(?!\.next)`, reason: 'Only POS Next may be cleared.' },
    { pattern: '(', reason: 'broken pattern is ignored' },
  ] });
  assert.match(decide(bash('adb shell pm clear co.nz.applabs.pos'), env), /Only POS Next/);
  assert.equal(decide(bash('adb shell pm clear co.nz.applabs.pos.next'), env), null);
});

test('guard push rules', () => {
  const { env } = setup();
  assert.equal(decide(bash('git push origin autobuild/t'), env), null);
  assert.equal(decide(bash('git push -u origin autobuild/t'), env), null);
  assert.equal(decide(bash('git add . && git commit -m "x: y" && git push origin autobuild/t'), env), null);
  assert.match(decide(bash('git push'), env), /must name the job branch/);
  assert.match(decide(bash('git push origin main'), env), /must name the job branch/);
  assert.match(decide(bash('git push --force origin autobuild/t'), env), /not allowed/);
  assert.match(decide(bash('git push -f origin autobuild/t'), env), /not allowed/);
  assert.match(decide(bash('git push origin +autobuild/t'), env), /not allowed/);
  assert.match(decide(bash('git push origin :main autobuild/t'), env), /not allowed/);
  assert.match(decide(bash('git push origin autobuild/t:main'), env), /refspec/);
  assert.match(decide(bash('git -C . push origin main'), env), /must name the job branch/);
  assert.equal(decide(bash('git status && echo push'), env), null);
});

test('guard blocks shell writes to protected files but not reads', () => {
  const { env } = setup();
  assert.match(decide(bash('echo x > acceptance.md'), env), /read-only/);
  assert.match(decide(bash('rm job/calibration.md'), env), /read-only/);
  assert.equal(decide(bash('cat acceptance.md 2>/dev/null'), env), null);
  assert.equal(decide(bash('grep A-01 acceptance.md'), env), null);
});

test('guard stops new agents after the deadline only', () => {
  const past = setup({ 'state/run.json': { deadline: '2020-01-01T00:00:00Z' } });
  assert.match(decide({ tool_name: 'Agent', tool_input: {} }, past.env), /time limit/);
  const future = setup({ 'state/run.json': { deadline: '2999-01-01T00:00:00Z' } });
  assert.equal(decide({ tool_name: 'Agent', tool_input: {} }, future.env), null);
});

function runHook(script, input, env) {
  return spawnSync(process.execPath, [path.join(__dirname, script)], {
    input: JSON.stringify(input), encoding: 'utf8', env: { ...process.env, ...env },
  });
}

test('guard hook process exits 2 with a reason when blocking', () => {
  const { jobDir, env } = setup();
  const r = runHook('guard.js', edit(path.join(jobDir, 'acceptance.md')), env);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /read-only/);
  assert.equal(runHook('guard.js', bash('ls'), env).status, 0);
});

test('stop hook is silent without a job', () => {
  const r = runHook('stop-hook.js', {}, { AUTOBUILD_JOB: '' });
  assert.equal(r.status, 0);
  assert.equal(r.stdout, '');
});

test('stop hook blocks an unfinished job and allows a finished one', () => {
  const { jobDir, env } = setup();
  const blocked = runHook('stop-hook.js', { stop_hook_active: false }, env);
  assert.equal(blocked.status, 0);
  const out = JSON.parse(blocked.stdout);
  assert.equal(out.decision, 'block');
  assert.match(out.reason, /not finished/);

  write(jobDir, 'state/status.json', { items: [{ id: 'A-01', state: 'passed', evidence: 'evidence/A-01/' }], final_review: { state: 'done', evidence: 'evidence/final/' } });
  write(jobDir, 'evidence/A-01/s.png', 'x');
  write(jobDir, 'evidence/final/w.txt', 'x');
  write(jobDir, 'report.md', '# Report');
  const allowed = runHook('stop-hook.js', {}, env);
  assert.equal(allowed.status, 0);
  assert.equal(allowed.stdout, '');
});

test('stop hook lets the turn end while background agents run', () => {
  const { env } = setup();
  const r = runHook('stop-hook.js', { background_tasks: [{ id: '1', type: 'agent', status: 'running' }] }, env);
  assert.equal(r.stdout, '');
  const server = runHook('stop-hook.js', { background_tasks: [{ id: '2', type: 'bash', status: 'running' }] }, env);
  assert.equal(JSON.parse(server.stdout).decision, 'block');
});

test('stop hook detects a changed acceptance file', () => {
  const { jobDir, env } = setup();
  const sha = sha256(path.join(jobDir, 'acceptance.md'));
  fs.writeFileSync(path.join(jobDir, 'acceptance.md'), '### A-01 Easier\n');
  const r = runHook('stop-hook.js', {}, { ...env, AUTOBUILD_ACCEPT_SHA: sha });
  assert.match(JSON.parse(r.stdout).reason, /has been changed/);
});

test('stop hook gives up after repeated unchanged blocks', () => {
  const { env } = setup();
  let last;
  for (let i = 0; i < 13; i++) last = runHook('stop-hook.js', {}, env);
  assert.equal(last.stdout, '');
});

test('session context states progress', () => {
  const { env } = setup({ 'state/status.json': { items: [{ id: 'A-01', state: 'parked' }] } });
  const r = runHook('session-context.js', {}, env);
  assert.match(r.stdout, /1 total, 0 passed, 1 parked, 0 open/);
  assert.match(r.stdout, /Earlier work/);
});
