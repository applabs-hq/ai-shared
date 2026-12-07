#!/usr/bin/env node
// PreToolUse hook: hard limits for an autonomous build.
//  - the user's job files (spec, designs, acceptance, calibration) are read-only
//  - file edits stay inside the repo, the job folder, and the temp directory
//  - git push only to the job branch, never forced
//  - no new agents once the time limit has passed
// Shell commands can still write anywhere; this is a guard rail, not a sandbox.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { readJson, jobFromContext } = require('./gate');

const PROTECTED_FILES = ['acceptance.md', 'calibration.md', 'job.json', 'state/settings.json', 'state/run.json'];
const PROTECTED_DIRS = ['spec', 'designs', 'state/.protected', 'state/harness'];
const WRITE_TOOLS = new Set(['Edit', 'Write', 'NotebookEdit', 'MultiEdit']);
const AGENT_TOOLS = new Set(['Agent', 'Task']);

const norm = p => {
  let s = path.resolve(p).replace(/\\/g, '/').replace(/\/+$/, '');
  return process.platform === 'win32' ? s.toLowerCase() : s;
};
const within = (child, parent) => child === parent || child.startsWith(parent + '/');

function decide(input, env = process.env, now = Date.now()) {
  const jobDir = jobFromContext(env).jobDir;
  if (!jobDir) return null;
  const job = readJson(path.join(jobDir, 'job.json')).value || {};
  const run = readJson(path.join(jobDir, 'state', 'run.json')).value || {};
  const tool = input.tool_name || '';
  const ti = input.tool_input || {};
  const jobRoot = norm(jobDir);

  if (AGENT_TOOLS.has(tool)) {
    const end = Date.parse(run.deadline);
    if (Number.isFinite(end) && now >= end) return 'The time limit for this run has passed. Start no new agents: leave the build working and write report.md.';
    return null;
  }

  if (WRITE_TOOLS.has(tool)) {
    const raw = ti.file_path || ti.notebook_path;
    if (!raw) return null;
    const target = norm(path.isAbsolute(raw) ? raw : path.join(input.cwd || process.cwd(), raw));
    for (const f of PROTECTED_FILES) if (target === `${jobRoot}/${f}`) return `${f} belongs to the user and is read-only during the run.`;
    for (const d of PROTECTED_DIRS) if (within(target, `${jobRoot}/${d}`)) return `${d}/ belongs to the user and is read-only during the run.`;
    const roots = [jobDir, job.repo, ...(job.extraDirs || []), os.tmpdir()].filter(Boolean).map(norm);
    if (!roots.some(r => within(target, r))) {
      if ((job.readDirs || []).map(norm).some(r => within(target, r))) return `${raw} is in a reference folder that is read-only for this job.`;
      return `Edits are limited to the repo, the job folder, and the temp directory. ${raw} is outside them.`;
    }
    return null;
  }

  if (tool === 'Bash' || tool === 'PowerShell') {
    const cmd = String(ti.command || '');
    // Job-specific rules: job.json denyCommands is a list of { pattern, reason }.
    for (const rule of job.denyCommands || []) {
      let re; try { re = new RegExp(rule.pattern, 'i'); } catch { continue; }
      if (re.test(cmd)) return rule.reason || `This command is not allowed in this job (${rule.pattern}).`;
    }
    for (const seg of cmd.split(/&&|\|\||[;|\n]/)) {
      if (!/\bgit\b/.test(seg) || !/\bpush\b/.test(seg)) continue;
      const branch = job.branch || '';
      if (/(^|\s)(-f|--force|--force-with-lease\S*|--mirror|--all|--delete|-d|--tags|--prune)(\s|$)/.test(seg) || /\s\+\S/.test(seg) || /\s:\S/.test(seg))
        return 'Forced, deleting, or bulk git pushes are not allowed in an autonomous build.';
      if (!branch || !seg.includes(branch))
        return `git push must name the job branch explicitly: git push origin ${branch || '<job branch>'}. No other branch may be pushed.`;
      if (/\S:\S/.test(seg.replace(/https?:\/\/\S+|\S+@\S+:\S+/g, '')))
        return 'git push with a source:destination refspec is not allowed; push the job branch to its own name.';
    }
    const noNullRedirects = cmd.replace(/\d?>\s*(\/dev\/null|\$null|NUL)\b|2>&1/gi, '');
    if (/state[\\/]+harness[\\/]/i.test(cmd) && /(>|\brm\b|\bmv\b|\bcp\b|\bdel\b|\bsed\s+-i|\btee\b|Set-Content|Out-File|Add-Content|Remove-Item|Move-Item|Copy-Item)/i.test(noNullRedirects))
      return 'state/harness holds the run\'s own hooks and is read-only during the run.';
    if (/(acceptance|calibration)\.md|job\.json/i.test(cmd) &&/(>|\brm\b|\bmv\b|\bcp\b|\bdel\b|\bsed\s+-i|\btee\b|Set-Content|Out-File|Add-Content|Remove-Item|Move-Item|Copy-Item)/i.test(noNullRedirects)
        && !/state\/\.protected\/acceptance\.md/.test(cmd.replace(/\\/g, '/')))
      return 'acceptance.md, calibration.md and job.json belong to the user and are read-only during the run.';
    return null;
  }
  return null;
}

if (require.main === module) {
  let input = {};
  try { input = JSON.parse(fs.readFileSync(0, 'utf8') || '{}'); } catch { /* treat as empty */ }
  const reason = decide(input);
  if (reason) { process.stderr.write(reason); process.exit(2); }
  process.exit(0);
}

module.exports = { decide };
