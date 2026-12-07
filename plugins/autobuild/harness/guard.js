#!/usr/bin/env node
// PreToolUse hook: hard limits for an autonomous build.
//  - the user's job files (spec, designs, acceptance, calibration) are read-only
//  - the run's own control files (hooks, run state, lead claim, repo settings) are read-only
//  - file edits stay inside the repos, the job folder, and the temp directory
//  - git push only to the job branch, never forced, deleting or bulk
//  - compose files may not add privileged containers or host mounts
//  - no new agents once the time limit has passed
// Shell commands can still write anywhere; this is a guard rail, not a sandbox.
// If the guard itself fails, it blocks: an unguarded run is worse than a stuck one.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { readJson, jobFromContext } = require('./gate');

const PROTECTED_FILES = ['acceptance.md', 'calibration.md', 'job.json', 'state/settings.json', 'state/run.json', 'state/lead-session.json', 'state/.gate.json'];
const PROTECTED_DIRS = ['spec', 'designs', 'state/.protected', 'state/harness'];
const WRITE_TOOLS = new Set(['Edit', 'Write', 'NotebookEdit', 'MultiEdit']);
const AGENT_TOOLS = new Set(['Agent', 'Task']);

// Shell commands that name one of these and also write are refused.
const SHELL_PROTECTED = /(acceptance|calibration)\.md|job\.json|state[\\/]+(harness|\.protected)[\\/]|state[\\/]+(run|lead-session|settings|\.gate)\.json|\.claude[\\/]+settings(\.local)?\.json|\.autobuild-armed/i;
// "=>" and "->" are code, not redirects.
const SHELL_WRITES = /(?<![=-])>(?!=)|\brm\b|\bmv\b|\bcp\b|\bdel\b|\bsed\s+-i|\btee\b|Set-Content|Out-File|Add-Content|Remove-Item|Move-Item|Copy-Item|Rename-Item|New-Item|\bWriteAllText\b|\bwriteFileSync\b/i;
// The one write allowed: restoring a user file exactly from its protected copy.
const RESTORE = /^\s*(cp|copy|Copy-Item)\s+(-Force\s+|-f\s+)?["']?[^"'\s;&|]*state[\\/]+\.protected[\\/]+(acceptance|calibration)\.md["']?\s+["']?[^"'\s;&|]*?\b(acceptance|calibration)\.md["']?(\s+-Force)?\s*$/i;

const norm = p => {
  // Git Bash style /c/Users/... is C:/Users/... on Windows.
  const raw = process.platform === 'win32' ? String(p).replace(/^\/([a-zA-Z])(\/|$)/, '$1:/') : String(p);
  const s = path.resolve(raw).replace(/\\/g, '/').replace(/\/+$/, '');
  return process.platform === 'win32' ? s.toLowerCase() : s;
};
const within = (child, parent) => child === parent || child.startsWith(parent + '/');

// Splits a command into words, honouring single and double quotes.
function words(cmd) {
  const out = [];
  let cur = '', q = null, has = false;
  for (const ch of cmd) {
    if (q) { if (ch === q) q = null; else cur += ch; continue; }
    if (ch === '"' || ch === "'") { q = ch; has = true; continue; }
    if (/\s/.test(ch)) { if (has || cur) out.push(cur); cur = ''; has = false; continue; }
    cur += ch;
  }
  if (has || cur) out.push(cur);
  return out;
}

const GIT_OPTS_WITH_VALUE = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--exec-path', '--config-env']);
const PUSH_FLAGS_OK = new Set(['-u', '--set-upstream', '-v', '--verbose', '-q', '--quiet', '--no-verify', '--porcelain', '--progress', '--no-progress', '-n', '--dry-run']);
const SHORT_OK = /^-[uvqn]+$/;

// Returns a reason if this command segment is a git push the run may not make.
function pushProblem(seg, branch, depth = 0) {
  const w = words(seg);
  // A command passed in quotes (bash -c "...", powershell -Command "...") is checked too.
  if (depth < 2) for (const inner of w) if (/\s/.test(inner) && /\bgit\b/.test(inner) && /\bpush\b/.test(inner)) {
    for (const part of inner.split(/&&|\|\||[;|\n]/)) { const r = pushProblem(part, branch, depth + 1); if (r) return r; }
  }
  const g = w.findIndex(t => /^git(\.exe)?$/i.test(path.basename(t.replace(/\\/g, '/'))));
  if (g < 0) return null;
  let i = g + 1;
  while (i < w.length && w[i].startsWith('-')) i += GIT_OPTS_WITH_VALUE.has(w[i]) ? 2 : 1;
  if (w[i] !== 'push') return null;
  const flags = [], pos = [];
  let afterDashes = false;
  for (const t of w.slice(i + 1)) {
    if (!afterDashes && t === '--') { afterDashes = true; continue; }
    if (!afterDashes && t.startsWith('-') && t.length > 1) flags.push(t); else pos.push(t);
  }
  const forced = 'Forced, deleting, or bulk git pushes are not allowed in an autonomous build.';
  for (const f of flags) if (!PUSH_FLAGS_OK.has(f) && !SHORT_OK.test(f)) return `${forced} Only -u, -v, -q, -n and --no-verify may be used with git push (not ${f}).`;
  const [, ...refs] = pos;
  const name = `git push must name the job branch explicitly: git push origin ${branch || '<job branch>'}. No other branch may be pushed.`;
  for (const r of refs) if (r.startsWith('+') || r.startsWith(':')) return forced;
  if (!branch || refs.length !== 1) return name;
  const ok = new Set([branch, `refs/heads/${branch}`]);
  const ref = refs[0];
  if (ref.includes(':')) {
    const [src, dst] = ref.split(':');
    if (!ok.has(dst) || !(ok.has(src) || src === 'HEAD')) return 'git push with a source:destination refspec is not allowed; push the job branch to its own name.';
    return null;
  }
  return ok.has(ref) ? null : name;
}

// Compose files are where a container gets host access; agents may edit them.
function composeProblem(file, text) {
  if (!/(^|[\\/])(docker-)?compose[^\\/]*\.ya?ml$/i.test(file) || !text) return null;
  if (/privileged:\s*true|docker\.sock|(network_mode|pid|ipc):\s*["']?host|cap_add:/i.test(text))
    return 'Compose files may not add privileged containers, host networking, extra capabilities or the Docker socket during an autonomous build.';
  if (/^\s*-\s*["']?([a-zA-Z]:[\\/]|\/(c|d|mnt|users|home|root|etc|var\/run)\/|~[\\/])/im.test(text) || /source:\s*["']?([a-zA-Z]:[\\/]|\/|~)/i.test(text))
    return 'Compose files may only mount folders inside the repo (relative paths such as ./seed), not absolute host paths.';
  return null;
}

function decide(input, env = process.env, now = Date.now()) {
  const jobDir = jobFromContext(env).jobDir;
  if (!jobDir) return null;
  const jobRead = readJson(path.join(jobDir, 'job.json'));
  if (!jobRead.value) return `The run's job.json cannot be read (${jobRead.error || 'missing'}), so the guard cannot check this. Stop and report it.`;
  const job = jobRead.value;
  const run = readJson(path.join(jobDir, 'state', 'run.json')).value || {};
  const tool = input.tool_name || '';
  const ti = input.tool_input || {};
  const jobRoot = norm(jobDir);

  if (tool === 'AskUserQuestion') return 'Nobody may be watching to answer. Decide using calibration.md, or park the question in state/parked.md with your default and carry on.';

  if (AGENT_TOOLS.has(tool)) {
    const end = Date.parse(run.deadline);
    if (Number.isFinite(end) && now >= end) return 'The time limit for this run has passed. Start no new agents: leave the build working and write report.md.';
    return null;
  }

  if (WRITE_TOOLS.has(tool)) {
    const raw = ti.file_path || ti.notebook_path;
    if (!raw) return null;
    const isAbs = path.isAbsolute(raw) || /^\/[a-zA-Z](\/|$)/.test(raw);
    const target = norm(isAbs ? raw : path.join(input.cwd || process.cwd(), raw));
    for (const f of PROTECTED_FILES) if (target === `${jobRoot}/${f.toLowerCase()}` || target === `${jobRoot}/${f}`) return `${f} belongs to the user or the harness and is read-only during the run.`;
    for (const d of PROTECTED_DIRS) if (within(target, `${jobRoot}/${d.toLowerCase()}`) || within(target, `${jobRoot}/${d}`)) return `${d}/ belongs to the user or the harness and is read-only during the run.`;
    const repos = [job.repo, ...(job.extraDirs || [])].filter(Boolean).map(norm);
    if (repos.some(r => /^settings(\.local)?\.json$|^\.autobuild-armed$/.test(path.basename(target)) && path.dirname(target) === `${r}/.claude`))
      return "The repo's Claude settings hold the run's hooks and are read-only during the run.";
    const roots = [jobDir, ...repos, os.tmpdir()].filter(Boolean).map(norm);
    if (!roots.some(r => within(target, r))) {
      if ((job.readDirs || []).map(norm).some(r => within(target, r))) return `${raw} is in a reference folder that is read-only for this job.`;
      if ((job.kits || []).map(norm).some(r => within(target, r))) return `${raw} is in a repo this job only runs. Do not change it; if its kit is broken, park that and say so in the report.`;
      return `Edits are limited to the repo, the job folder, and the temp directory. ${raw} is outside them.`;
    }
    const text = ti.content || ti.new_string || (Array.isArray(ti.edits) ? ti.edits.map(e => e && e.new_string).join('\n') : '');
    return composeProblem(target, text);
  }

  if (tool === 'Bash' || tool === 'PowerShell') {
    const cmd = String(ti.command || '');
    // Job-specific rules: job.json denyCommands is a list of { pattern, reason }.
    for (const rule of job.denyCommands || []) {
      let re; try { re = new RegExp(rule.pattern, 'i'); } catch { continue; }
      if (re.test(cmd)) return rule.reason || `This command is not allowed in this job (${rule.pattern}).`;
    }
    for (const seg of cmd.split(/&&|\|\||[;|\n]/)) {
      const r = pushProblem(seg, job.branch || '');
      if (r) return r;
    }
    const writes = cmd.replace(/\d?>\s*(\/dev\/null|\$null|NUL)\b|\d?>&\d/gi, '');
    if (SHELL_PROTECTED.test(cmd) && SHELL_WRITES.test(writes) && !RESTORE.test(cmd))
      return 'acceptance.md, calibration.md, job.json, the run\'s state files and hooks, and the repo\'s Claude settings are read-only during the run.';
    return null;
  }
  return null;
}

if (require.main === module) {
  let input = {};
  try { input = JSON.parse(fs.readFileSync(0, 'utf8') || '{}'); } catch { /* treat as empty */ }
  let reason;
  try { reason = decide(input); }
  catch (e) { reason = `The autonomous-build guard failed (${e.message}), so this action is blocked. Record it in report.md; the user needs to fix job.json.`; }
  if (reason) { process.stderr.write(reason); process.exit(2); }
  process.exit(0);
}

module.exports = { decide, words, pushProblem, composeProblem };
