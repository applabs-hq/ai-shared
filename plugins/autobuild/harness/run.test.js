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
  return { jobDir, job: { name: 't', repo, branch: 'autobuild/t', permissionMode: 'bypassPermissions', limits: { hours: 1 }, ...extra } };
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
  for (const f of ['gate.js', 'guard.js', 'stop-hook.js', 'session-context.js', 'run.js']) assert.ok(fs.existsSync(path.join(dir, f)), f);
  const env = { AUTOBUILD_JOB: jobDir };
  assert.match(decide({ tool_name: 'Edit', tool_input: { file_path: path.join(dir, 'guard.js') } }, env), /read-only/);
  assert.match(decide({ tool_name: 'Bash', tool_input: { command: `rm ${jobDir}/state/harness/guard.js` } }, env), /read-only/);
  assert.equal(decide({ tool_name: 'Bash', tool_input: { command: `cat ${jobDir}/state/harness/guard.js` } }, env), null);
});

test('validation rejects modes that stall and malformed rule lists', () => {
  const repo = gitRepo('autobuild/t');
  write(repo, '.autobuild/README.md', '# kit');
  const check = extra => validate(jobFor(repo, extra).jobDir, jobFor(repo, extra).job).join('\n');
  assert.match(check({ permissionMode: 'default' }), /stall/);
  assert.match(check({ permissionMode: 'yolo' }), /not a Claude Code permission mode/);
  assert.match(check({ denyCommands: { pattern: 'x' } }), /must be a list/);
  assert.match(check({ denyCommands: [{ pattern: '(' }] }), /not a valid regular expression/);
  assert.match(check({ deny: 'Read(x)' }), /"deny" must be a list/);
  assert.match(check({ limits: { hours: '8' } }), /limits\.hours/);
});

// Arms a real throwaway job through the command line, as a user would.
function cli(jobDir, ...flags) {
  return spawnSync(process.execPath, [path.join(__dirname, 'run.js'), jobDir, ...flags], { encoding: 'utf8' });
}
function armable(extra = {}) {
  const repo = gitRepo('autobuild/t');
  write(repo, '.autobuild/README.md', '# kit');
  const { jobDir, job } = jobFor(repo, extra);
  write(jobDir, 'job.json', job);
  return { repo, jobDir, job };
}
const readSettings = repo => JSON.parse(fs.readFileSync(path.join(repo, '.claude', 'settings.local.json'), 'utf8'));

test('arming applies the permission mode, deny rules and hooks to the repo', () => {
  const { repo, jobDir } = armable({ deny: ['Read(//c/secret/**)'] });
  const r = cli(jobDir, '--arm');
  assert.equal(r.status, 0, r.stderr);
  const s = readSettings(repo);
  assert.equal(s.permissions.defaultMode, 'bypassPermissions');
  assert.ok(s.permissions.deny.includes('Read(//c/secret/**)'));
  assert.ok(s.permissions.deny.includes('AskUserQuestion'));
  assert.ok(s.hooks.PreToolUse[0].hooks[0].command.includes('/state/harness/guard.js'));
  assert.match(r.stdout, /state\/harness\/run\.js" ".*" --disarm/);
  const run = JSON.parse(fs.readFileSync(path.join(jobDir, 'state', 'run.json'), 'utf8'));
  assert.equal(run.deadline, null);
});

test('disarming removes only what arming added', () => {
  const { repo, jobDir } = armable();
  write(repo, '.claude/settings.local.json', { permissions: { allow: ['Bash(ls)'], deny: ['Read(x)'] }, env: { A: '1' } });
  assert.equal(cli(jobDir, '--arm').status, 0);
  // The app adds a permission during the run; it must survive disarming.
  const during = readSettings(repo);
  during.permissions.allow.push('Bash(npm test)');
  write(repo, '.claude/settings.local.json', during);
  assert.equal(cli(jobDir, '--disarm').status, 0);
  assert.deepEqual(readSettings(repo), { permissions: { allow: ['Bash(ls)', 'Bash(npm test)'], deny: ['Read(x)'] }, env: { A: '1' } });
  assert.ok(!fs.existsSync(path.join(repo, '.claude', '.autobuild-armed')));
});

test('disarming a repo that had no local settings removes the file', () => {
  const { repo, jobDir } = armable();
  assert.equal(cli(jobDir, '--arm').status, 0);
  assert.equal(cli(jobDir, '--disarm').status, 0);
  assert.ok(!fs.existsSync(path.join(repo, '.claude', 'settings.local.json')));
});

test('arming again keeps the clock and baseline; --fresh starts over', () => {
  const { jobDir } = armable();
  assert.equal(cli(jobDir, '--arm').status, 0);
  const runFile = path.join(jobDir, 'state', 'run.json');
  const started = { mode: 'attended', outcome: 'running', hours: 1, startedAt: '2026-01-01T00:00:00.000Z', deadline: '2026-01-01T01:00:00.000Z' };
  fs.writeFileSync(runFile, JSON.stringify(started));
  fs.writeFileSync(path.join(jobDir, 'state', 'lead-session.json'), JSON.stringify({ session_id: 'old' }));
  const again = cli(jobDir, '--arm');
  assert.equal(again.status, 0, again.stderr);
  assert.equal(JSON.parse(fs.readFileSync(runFile, 'utf8')).deadline, started.deadline);
  assert.ok(!fs.existsSync(path.join(jobDir, 'state', 'lead-session.json')), 'a new session may claim');
  fs.writeFileSync(path.join(jobDir, 'acceptance.md'), '### A-01 Easier\n');
  assert.match(cli(jobDir, '--arm').stderr, /acceptance\.md has changed/);
  assert.equal(cli(jobDir, '--arm', '--fresh').status, 0);
  assert.equal(JSON.parse(fs.readFileSync(runFile, 'utf8')).deadline, null);
});

test('a dry run writes no run state, and is refused while armed', () => {
  const { jobDir } = armable();
  const r = cli(jobDir, '--dry-run');
  assert.equal(r.status, 0, r.stderr);
  assert.ok(!fs.existsSync(path.join(jobDir, 'state', 'run.json')));
  assert.equal(cli(jobDir, '--arm').status, 0);
  assert.match(cli(jobDir, '--dry-run').stderr, /armed/);
});

test('the dry run names the branch of each run-only repo', () => {
  const kit = gitRepo('main');
  write(kit, '.autobuild/README.md', '# kit');
  const { jobDir } = armable({ kits: [kit] });
  assert.match(cli(jobDir, '--dry-run').stdout, /kit:\s+.* on main @ /);
});

test('the copied launcher works for --check and --disarm', () => {
  const { repo, jobDir } = armable();
  assert.equal(cli(jobDir, '--arm').status, 0);
  const copy = path.join(jobDir, 'state', 'harness', 'run.js');
  const check = spawnSync(process.execPath, [copy, jobDir, '--check'], { encoding: 'utf8' });
  assert.match(check.stdout, /"done": false/);
  const off = spawnSync(process.execPath, [copy, jobDir, '--disarm'], { encoding: 'utf8' });
  assert.equal(off.status, 0, off.stderr);
  assert.ok(!fs.existsSync(path.join(repo, '.claude', '.autobuild-armed')));
});
