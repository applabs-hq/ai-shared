#!/usr/bin/env node
// Launches an autonomous build and restarts it if it exits before the job is done.
//
//   node run.js <job folder> --arm      the normal way: load the hooks into the repo so the
//                                       next Claude Code desktop session opened there becomes
//                                       the lead, with its agents visible in the app
//   node run.js <job folder> --disarm   remove them again when the job is over
//   node run.js <job folder> --check    show what the stop gate currently says
//   node run.js <job folder> --dry-run  validate the job and print the headless command
//   node run.js <job folder>            fallback: run headless, restarting with a fresh
//                                       context until the gate passes or a limit is hit
//
// The launcher holds no knowledge of how to build. It checks the job, copies the
// hook scripts into the job folder, and wires them up.
'use strict';
const fs = require('fs');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const { evaluate, acceptanceIds, sha256, summary, readJson, claimFile } = require('./gate');

const GRACE_MS = 30 * 60 * 1000;      // after the deadline, time allowed to write the report
const QUICK_EXIT_MS = 60 * 1000;      // a session shorter than this counts as a failed start
const fwd = p => path.resolve(p).replace(/\\/g, '/');
const SKILL_COMMAND = '/autobuild:autonomous-build';
const HOOK_SCRIPTS = ['gate.js', 'guard.js', 'stop-hook.js', 'session-context.js'];
const KIT_DIR = '.autobuild';

// Repos whose .autobuild kit the run uses: every repo it may edit, plus any it
// only runs (job.kits). Read-only reference folders need no kit.
function kitRepos(job) {
  return [...new Set([job.repo, ...(job.extraDirs || []), ...(job.kits || [])].filter(Boolean).map(fwd))];
}

// The hooks run from a copy inside the job folder, so a plugin update or a moved
// checkout cannot change or break them mid-run. The guard keeps the copy read-only.
function installHooks(jobDir) {
  const dir = path.join(jobDir, 'state', 'harness');
  fs.mkdirSync(dir, { recursive: true });
  for (const f of HOOK_SCRIPTS) fs.copyFileSync(path.join(__dirname, f), path.join(dir, f));
  return dir;
}

function fail(msg) { console.error(`autobuild: ${msg}`); process.exit(1); }

function loadJob(jobDir) {
  const job = readJson(path.join(jobDir, 'job.json'));
  if (job.missing) fail(`no job.json in ${jobDir}`);
  if (job.error) fail(`job.json is not valid JSON: ${job.error}`);
  return job.value;
}

function validate(jobDir, job) {
  const problems = [];
  for (const k of ['name', 'repo', 'branch', 'permissionMode']) if (!job[k]) problems.push(`job.json is missing "${k}"`);
  if (!(job.limits && job.limits.hours > 0)) problems.push('job.json needs limits.hours greater than 0');
  if (/[%^&"<>|]/.test(jobDir)) problems.push('the job folder path contains a character the Windows shell cannot pass safely (% ^ & " < > |)');
  const ids = acceptanceIds(jobDir);
  if (ids === null) problems.push('acceptance.md is missing');
  else if (ids.length === 0) problems.push('acceptance.md has no items in the form "### A-01 Title"');
  else if (new Set(ids).size !== ids.length) problems.push('acceptance.md has duplicate item ids');
  if (!fs.existsSync(path.join(jobDir, 'calibration.md'))) problems.push('calibration.md is missing');
  if (job.repo && !fs.existsSync(job.repo)) problems.push(`repo not found: ${job.repo}`);
  else if (job.repo && job.branch) {
    const head = spawnSync('git', ['-C', job.repo, 'rev-parse', '--abbrev-ref', 'HEAD'], { encoding: 'utf8' });
    const current = (head.stdout || '').trim();
    if (head.status !== 0) problems.push(`${job.repo} is not a git repository`);
    else if (current !== job.branch) problems.push(`the repo is on branch "${current}", but the job branch is "${job.branch}". Check out the job branch first.`);
  }
  for (const d of [...(job.extraDirs || []), ...(job.readDirs || [])]) if (!fs.existsSync(d)) problems.push(`folder not found: ${d}`);
  if (job.runbook && !fs.existsSync(job.runbook)) problems.push(`runbook not found: ${job.runbook}`);
  for (const r of kitRepos(job)) {
    if (!fs.existsSync(r)) { if (!job.repo || r !== fwd(job.repo)) problems.push(`kit repo not found: ${r}`); continue; }
    if (!fs.existsSync(path.join(r, KIT_DIR, 'README.md')))
      problems.push(`${r} has no ${KIT_DIR}/README.md. Every repo the run edits or runs needs a kit; set one up with the autobuild-kit skill.`);
  }
  return problems;
}

function writeSettings(jobDir, job) {
  const hooksDir = installHooks(jobDir);
  const hook = script => ({ type: 'command', command: `node "${fwd(path.join(hooksDir, script))}"` });
  const settings = {
    permissions: { deny: ['Bash(git push --force*)', 'Bash(git push -f*)', ...(job.deny || [])] },
    hooks: {
      Stop: [{ hooks: [hook('stop-hook.js')] }],
      PreToolUse: [{ matcher: 'Edit|Write|MultiEdit|NotebookEdit|Bash|PowerShell|Agent|Task', hooks: [hook('guard.js')] }],
      SessionStart: [{ matcher: 'startup|resume|compact', hooks: [hook('session-context.js')] }],
    },
  };
  const file = path.join(jobDir, 'state', 'settings.json');
  fs.writeFileSync(file, JSON.stringify(settings, null, 2));
  return file;
}

// In-app mode. The hooks go into the repo's local settings with the job folder
// as an argument, so any session opened in the repo loads them; the first one
// started afterwards becomes the lead and is the only one the stop gate holds.
const ARM_MARKER = '.autobuild-armed';
function armPaths(job) {
  const dir = path.join(job.repo, '.claude');
  return { dir, settings: path.join(dir, 'settings.local.json'), marker: path.join(dir, ARM_MARKER), backup: path.join(dir, 'settings.local.json.before-autobuild') };
}

function arm(jobDir, job, sha) {
  const p = armPaths(job);
  // An existing local settings file is kept: back it up once, then add to it.
  if (fs.existsSync(p.marker) && fs.existsSync(p.backup)) fs.copyFileSync(p.backup, p.settings);
  else if (fs.existsSync(p.marker)) { try { fs.unlinkSync(p.settings); } catch { /* not there */ } }
  else if (fs.existsSync(p.settings)) fs.copyFileSync(p.settings, p.backup);
  const existing = readJson(p.settings);
  if (existing.error) fail(`${p.settings} is not valid JSON; fix or move it first.`);
  const base = existing.value || {};
  const hooksDir = installHooks(jobDir);
  const hook = script => ({ type: 'command', command: `node "${fwd(path.join(hooksDir, script))}" "${fwd(jobDir)}" "${sha}"` });
  const dirs = [jobDir, ...(job.extraDirs || []), ...(job.kits || []), ...(job.readDirs || [])].map(fwd);
  const basePerms = base.permissions || {};
  const baseHooks = base.hooks || {};
  const settings = {
    ...base,
    permissions: { ...basePerms, additionalDirectories: [...new Set([...(basePerms.additionalDirectories || []), ...dirs])] },
    hooks: {
      ...baseHooks,
      Stop: [...(baseHooks.Stop || []), { hooks: [hook('stop-hook.js')] }],
      PreToolUse: [...(baseHooks.PreToolUse || []), { matcher: 'Edit|Write|MultiEdit|NotebookEdit|Bash|PowerShell|Agent|Task', hooks: [hook('guard.js')] }],
      SessionStart: [...(baseHooks.SessionStart || []), { matcher: 'startup|resume|clear|compact', hooks: [hook('session-context.js')] }],
    },
  };
  fs.mkdirSync(p.dir, { recursive: true });
  fs.writeFileSync(p.settings, JSON.stringify(settings, null, 2));
  fs.writeFileSync(p.marker, fwd(jobDir));
  // Keep both files out of git without touching the tracked ignore file.
  const ex = spawnSync('git', ['-C', job.repo, 'rev-parse', '--git-path', 'info/exclude'], { encoding: 'utf8' });
  if (ex.status === 0) {
    const file = path.resolve(job.repo, ex.stdout.trim());
    const have = (() => { try { return fs.readFileSync(file, 'utf8'); } catch { return ''; } })();
    const NL = String.fromCharCode(10);
    const lines = have.split(NL).map(l => l.trim());
    const want = ['.claude/settings.local.json', '.claude/settings.local.json.before-autobuild', `.claude/${ARM_MARKER}`].filter(l => !lines.includes(l));
    if (want.length) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.appendFileSync(file, (have.endsWith(NL) || !have ? '' : NL) + want.join(NL) + NL);
    }
  }
  for (const f of [claimFile(jobDir), path.join(jobDir, 'state', '.gate.json')]) try { fs.unlinkSync(f); } catch { /* not there */ }
  return p;
}

function disarm(job) {
  const p = armPaths(job);
  if (!fs.existsSync(p.marker)) { console.log('autobuild: not armed, nothing to remove.'); return; }
  if (fs.existsSync(p.backup)) { fs.copyFileSync(p.backup, p.settings); fs.unlinkSync(p.backup); }
  else { try { fs.unlinkSync(p.settings); } catch { /* not there */ } }
  try { fs.unlinkSync(p.marker); } catch { /* not there */ }
  console.log(`autobuild: disarmed. Sessions in ${job.repo} are back to normal.`);
}

function claudeArgs(jobDir, job, settingsFile, budgetLeft) {
  const args = [
    '-p', `${SKILL_COMMAND} ${fwd(jobDir)}`,
    '--settings', fwd(settingsFile),
    '--permission-mode', job.permissionMode,
    '--disallowedTools', 'AskUserQuestion',
    '--output-format', 'stream-json', '--verbose',
  ];
  for (const d of new Set([jobDir, ...(job.extraDirs || []), ...(job.kits || []), ...(job.readDirs || [])].map(fwd))) args.push('--add-dir', d);
  if (job.models && job.models.lead) args.push('--model', job.models.lead);
  if (budgetLeft !== null) args.push('--max-budget-usd', budgetLeft.toFixed(2));
  return args;
}

const quote = a => (/[\s"]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a);

// When started from inside another Claude Code session, that session's variables
// would point the new one at the wrong login. Drop them.
function baseEnv() {
  const env = { ...process.env };
  if (!env.CLAUDECODE) return env;
  for (const k of Object.keys(env)) if (/^CLAUDE/i.test(k) || /^ANTHROPIC_BASE_URL$/i.test(k)) delete env[k];
  console.log('autobuild: started from inside a Claude Code session; its session variables were not passed on');
  return env;
}

// A run that cannot authenticate would fail on every restart. Find out first.
function checkSignIn(env) {
  const win = process.platform === 'win32';
  const r = win
    ? spawnSync('claude -p "Reply with the single word READY." --max-budget-usd 1', { env, shell: true, encoding: 'utf8', input: '', timeout: 120000 })
    : spawnSync('claude', ['-p', 'Reply with the single word READY.', '--max-budget-usd', '1'], { env, encoding: 'utf8', input: '', timeout: 120000 });
  const text = `${r.stdout || ''}${r.stderr || ''}`;
  if (r.error) return `could not run claude: ${r.error.message}`;
  if (/authenticate|log ?in|expired|unauthorized/i.test(text) && !/READY/.test(r.stdout || ''))
    return `Claude Code is not signed in, so the run was not started.\n  ${text.trim().split('\n').pop()}`;
  if (!/READY/.test(r.stdout || '')) return `Claude Code did not answer a test prompt, so the run was not started.\n  ${text.trim().split('\n').slice(-2).join(' ')}`;
  return null;
}

function sessionCost(logFile) {
  try {
    const lines = fs.readFileSync(logFile, 'utf8').trim().split('\n');
    for (let i = lines.length - 1; i >= 0; i--) {
      if (!lines[i].includes('total_cost_usd')) continue;
      const cost = JSON.parse(lines[i]).total_cost_usd;
      if (typeof cost === 'number') return cost;
    }
  } catch { /* no usable log */ }
  return 0;
}

function runSession(args, job, env, logBase, killAt) {
  return new Promise(resolve => {
    const out = fs.openSync(`${logBase}.jsonl`, 'w');
    const err = fs.openSync(`${logBase}.err`, 'w');
    const win = process.platform === 'win32';
    const child = win
      ? spawn(['claude', ...args].map(quote).join(' '), { cwd: job.repo, env, shell: true, stdio: ['ignore', out, err] })
      : spawn('claude', args, { cwd: job.repo, env, stdio: ['ignore', out, err] });
    const timer = setTimeout(() => {
      console.log('autobuild: hard time limit reached, stopping the session');
      if (win) spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F']); else child.kill('SIGTERM');
    }, Math.max(1000, killAt - Date.now()));
    child.on('exit', code => { clearTimeout(timer); fs.closeSync(out); fs.closeSync(err); resolve(code); });
    child.on('error', e => { clearTimeout(timer); console.error(`autobuild: could not start claude: ${e.message}`); resolve(-1); });
  });
}

async function main() {
  const [dirArg, ...flags] = process.argv.slice(2);
  if (!dirArg) fail('usage: node run.js <job folder> [--check | --dry-run]');
  const jobDir = path.resolve(dirArg);
  const job = loadJob(jobDir);

  if (flags.includes('--check')) {
    const r = evaluate(jobDir);
    console.log(JSON.stringify({ ...summary(jobDir), done: r.done, problems: r.problems }, null, 2));
    process.exit(r.done ? 0 : 2);
  }

  if (flags.includes('--disarm')) { disarm(job); return; }

  const problems = validate(jobDir, job);
  if (problems.length) fail(`the job is not ready to launch:\n  - ${problems.join('\n  - ')}`);

  for (const d of ['state/logs', 'state/.protected', 'evidence']) fs.mkdirSync(path.join(jobDir, d), { recursive: true });
  for (const f of ['acceptance.md', 'calibration.md']) fs.copyFileSync(path.join(jobDir, f), path.join(jobDir, 'state', '.protected', f));

  const startedAt = Date.now();
  const deadline = startedAt + job.limits.hours * 3600 * 1000;
  const maxRestarts = Number.isInteger(job.limits.maxRestarts) ? job.limits.maxRestarts : 5;
  const budget = typeof job.limits.budgetUsd === 'number' ? job.limits.budgetUsd : null;
  const runFile = path.join(jobDir, 'state', 'run.json');
  const saveRun = extra => fs.writeFileSync(runFile, JSON.stringify({
    startedAt: new Date(startedAt).toISOString(), deadline: new Date(deadline).toISOString(), ...extra }, null, 2));
  saveRun({ outcome: 'running', sessions: 0 });

  if (flags.includes('--arm')) {
    const p = arm(jobDir, job, sha256(path.join(jobDir, 'acceptance.md')));
    saveRun({ outcome: 'running', mode: 'attended', sessions: 0 });
    console.log([
      `autobuild: armed for ${job.name}.`,
      `  hooks:    ${p.settings}`,
      `  deadline: ${new Date(deadline).toISOString()} (no new agents after this; the session is not killed)`,
      '  next:     in the Claude desktop app, open a new Code session on the repo folder itself:',
      `            ${fwd(job.repo)}`,
      '            Turn worktree off for it. A worktree does not get the hooks, so the run would have no guard and no stop gate.',
      '            Send this as the first message:',
      `            ${SKILL_COMMAND} ${fwd(jobDir)}`,
      '  The first session started in the repo from now on becomes the lead, so open no other session there first.',
      '  Turn on keep-awake: if the machine sleeps or the app closes, the run stops and nothing restarts it.',
      budget === null ? '' : `  limits.budgetUsd (${budget}) is not enforced in a desktop session; only the time limit is.`,
      '  When the job is over, run this again with --disarm.',
    ].filter(Boolean).join(String.fromCharCode(10)));
    return;
  }
  if (fs.existsSync(armPaths(job).marker)) fail('this job is armed for in-app mode. Run with --disarm before a headless launch.');

  const settingsFile = writeSettings(jobDir, job);
  const env = {
    ...baseEnv(),
    AUTOBUILD_JOB: jobDir,
    AUTOBUILD_ACCEPT_SHA: sha256(path.join(jobDir, 'acceptance.md')),
    CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS: '0',
  };

  if (flags.includes('--dry-run')) {
    console.log(`job:      ${job.name}\nrepo:     ${job.repo} (${job.branch})\ndeadline: ${new Date(deadline).toISOString()}\nsettings: ${settingsFile}`);
    console.log(`command:  ${['claude', ...claudeArgs(jobDir, job, settingsFile, budget)].map(quote).join(' ')}`);
    saveRun({ outcome: 'dry-run', sessions: 0 });
    return;
  }

  const signIn = checkSignIn(env);
  if (signIn) { saveRun({ outcome: 'not-signed-in', sessions: 0 }); fail(signIn); }

  if (evaluate(jobDir, Date.now(), env.AUTOBUILD_ACCEPT_SHA).done) {
    saveRun({ outcome: 'already-finished', sessions: 0 });
    console.log('autobuild: every acceptance item is already passed or parked and the report exists. Nothing to do.');
    return;
  }

  let spent = 0, sessions = 0, quickExits = 0, outcome = 'unknown';
  for (;;) {
    const budgetLeft = budget === null ? null : budget - spent;
    if (budgetLeft !== null && budgetLeft <= 0) { outcome = 'budget-reached'; break; }

    sessions++;
    const logBase = path.join(jobDir, 'state', 'logs', `session-${String(sessions).padStart(2, '0')}`);
    try { fs.unlinkSync(claimFile(jobDir)); } catch { /* no earlier claim */ }
    console.log(`autobuild: session ${sessions} starting at ${new Date().toISOString()}`);
    const began = Date.now();
    const code = await runSession(claudeArgs(jobDir, job, settingsFile, budgetLeft), job, env, logBase, deadline + GRACE_MS);
    spent += sessionCost(`${logBase}.jsonl`);
    quickExits = Date.now() - began < QUICK_EXIT_MS ? quickExits + 1 : 0;
    saveRun({ outcome: 'running', sessions, spentUsd: Number(spent.toFixed(2)) });
    console.log(`autobuild: session ${sessions} exited with code ${code}`);

    const r = evaluate(jobDir, Date.now(), env.AUTOBUILD_ACCEPT_SHA);
    if (r.done && !r.deadlinePassed) { outcome = 'finished'; break; }
    if (r.deadlinePassed) { outcome = r.done ? 'time-limit-reached' : 'time-limit-reached-no-report'; break; }
    if (quickExits >= 2) { outcome = 'failed-to-start'; break; }
    if (sessions > maxRestarts) { outcome = 'restart-limit-reached'; break; }
    console.log(`autobuild: job not finished, restarting with a fresh context:\n  - ${r.problems.join('\n  - ')}`);
  }

  const s = summary(jobDir);
  saveRun({ outcome, sessions, spentUsd: Number(spent.toFixed(2)), endedAt: new Date().toISOString() });
  console.log(`autobuild: ${outcome}. ${s.passed}/${s.total} passed, ${s.parked} parked, ${s.open} open. Report: ${path.join(jobDir, 'report.md')}`);
  process.exit(outcome === 'finished' ? 0 : 3);
}

if (require.main === module) main();

module.exports = { validate, kitRepos, installHooks };
