// Launcher checks: kits are required, hooks are copied into the job folder.
// Run with: node --test
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { validate, kitRepos, installHooks } = require('./run');
const { decide } = require('./guard');

const tmp = prefix => fs.mkdtempSync(path.join(os.tmpdir(), prefix));
function write(dir, rel, content) {
  const p = path.join(dir, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, typeof content === 'string' ? content : JSON.stringify(content));
}
function gitRepo(branch) {
  const dir = tmp('repo-');
  spawnSync('git', ['init', '-q', '-b', branch, dir]);
  spawnSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '--allow-empty', '-m', 'init']);
  return dir;
}
function jobFor(repo, extra = {}) {
  const jobDir = tmp('job-');
  write(jobDir, 'acceptance.md', '### A-01 Starts\n');
  write(jobDir, 'calibration.md', 'x');
  return { jobDir, job: { name: 't', repo, branch: 'autobuild/t', permissionMode: 'default', limits: { hours: 1 }, ...extra } };
}

test('a repo without a kit is not ready', () => {
  const repo = gitRepo('autobuild/t');
  const { jobDir, job } = jobFor(repo);
  assert.ok(validate(jobDir, job).some(p => p.includes('.autobuild/README.md')));
});

test('a repo with a kit passes the kit check', () => {
  const repo = gitRepo('autobuild/t');
  write(repo, '.autobuild/README.md', '# kit');
  const { jobDir, job } = jobFor(repo);
  assert.deepEqual(validate(jobDir, job), []);
});

test('every edited repo and every run-only repo needs a kit; reference folders do not', () => {
  const repo = gitRepo('autobuild/t');
  write(repo, '.autobuild/README.md', '# kit');
  const other = tmp('other-');
  const runOnly = tmp('runonly-');
  const reference = tmp('ref-');
  const { jobDir, job } = jobFor(repo, { extraDirs: [other], kits: [runOnly], readDirs: [reference] });
  const problems = validate(jobDir, job).join('\n');
  assert.match(problems, new RegExp(path.basename(other)));
  assert.match(problems, new RegExp(path.basename(runOnly)));
  assert.doesNotMatch(problems, new RegExp(path.basename(reference)));
  assert.equal(kitRepos(job).length, 3);
});

test('a runbook is optional', () => {
  const repo = gitRepo('autobuild/t');
  write(repo, '.autobuild/README.md', '# kit');
  const { jobDir, job } = jobFor(repo);
  assert.ok(!('runbook' in job));
  assert.deepEqual(validate(jobDir, job), []);
});

test('hooks are copied into the job folder, and the guard keeps the copy read-only', () => {
  const repo = gitRepo('autobuild/t');
  const { jobDir, job } = jobFor(repo);
  write(jobDir, 'job.json', job);
  const dir = installHooks(jobDir);
  for (const f of ['gate.js', 'guard.js', 'stop-hook.js', 'session-context.js']) assert.ok(fs.existsSync(path.join(dir, f)), f);
  assert.ok(!fs.existsSync(path.join(dir, 'run.js')));
  const env = { AUTOBUILD_JOB: jobDir };
  assert.match(decide({ tool_name: 'Edit', tool_input: { file_path: path.join(dir, 'guard.js') } }, env), /read-only/);
  assert.match(decide({ tool_name: 'Bash', tool_input: { command: `rm ${jobDir}/state/harness/guard.js` } }, env), /read-only/);
  assert.equal(decide({ tool_name: 'Bash', tool_input: { command: `cat ${jobDir}/state/harness/guard.js` } }, env), null);
});
