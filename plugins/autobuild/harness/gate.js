// Decides whether an autonomous build may end. Pure logic, no hook I/O:
// evaluate(jobDir, now) -> { done, problems[], deadlinePassed }
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const FINISHED = new Set(['passed', 'passed-mock', 'parked']);
const NEEDS_EVIDENCE = new Set(['passed', 'passed-mock']);

function readText(p) {
  try { return fs.readFileSync(p, 'utf8'); } catch { return null; }
}

function readJson(p) {
  const text = readText(p);
  if (text === null) return { missing: true };
  try { return { value: JSON.parse(text.replace(/^﻿/, '')) }; }
  catch (e) { return { error: e.message }; }
}

function acceptanceIds(jobDir) {
  const text = readText(path.join(jobDir, 'acceptance.md'));
  if (text === null) return null;
  const ids = [];
  // A byte-order mark (Windows PowerShell 5 writes one) must not hide the first item.
  for (const m of text.replace(/^﻿/, '').matchAll(/^###\s+(A-\d+)\b/gm)) ids.push(m[1]);
  return ids;
}

function hasFiles(dir) {
  try {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.isFile()) return true;
      if (e.isDirectory() && hasFiles(path.join(dir, e.name))) return true;
    }
  } catch { /* missing dir */ }
  return false;
}

// Evidence must be files under the job's evidence/ folder: not spec/, not state/.
function evidenceDir(jobDir, rel) {
  if (typeof rel !== 'string' || !rel.trim()) return null;
  const full = path.resolve(jobDir, rel);
  const root = path.resolve(jobDir, 'evidence') + path.sep;
  return full.startsWith(root) ? full : null;
}

// evidence may be one path or a list of paths; every one must hold files.
function evidenceOk(jobDir, ev) {
  const list = Array.isArray(ev) ? ev : [ev];
  return list.length > 0 && list.every(rel => { const dir = evidenceDir(jobDir, rel); return dir && (hasFiles(dir) || isFile(dir)); });
}

function isFile(p) { try { return fs.statSync(p).isFile(); } catch { return false; } }

function deadline(jobDir) {
  const run = readJson(path.join(jobDir, 'state', 'run.json'));
  const t = run.value && Date.parse(run.value.deadline);
  return Number.isFinite(t) ? t : null;
}

function sha256(p) {
  const buf = (() => { try { return fs.readFileSync(p); } catch { return null; } })();
  return buf === null ? null : crypto.createHash('sha256').update(buf).digest('hex');
}

// expectedSha: hash of acceptance.md taken by the launcher before the run.
function evaluate(jobDir, now = Date.now(), expectedSha = null) {
  const problems = [];
  const end = deadline(jobDir);
  const deadlinePassed = end !== null && now >= end;
  const reportExists = (readText(path.join(jobDir, 'report.md')) || '').trim().length > 0;

  if (expectedSha && sha256(path.join(jobDir, 'acceptance.md')) !== expectedSha) {
    return { done: false, deadlinePassed, problems: ['acceptance.md has been changed or removed since the run started. It is the user\'s definition of done and must not be edited. Restore it exactly from state/.protected/acceptance.md.'] };
  }

  const ids = acceptanceIds(jobDir);
  if (ids === null) return { done: false, deadlinePassed, problems: ['acceptance.md is missing from the job folder.'] };
  if (ids.length === 0) return { done: false, deadlinePassed, problems: ['acceptance.md has no items in the form "### A-01 Title".'] };

  // Past the limit, only the report is still owed.
  if (deadlinePassed) {
    if (!reportExists) problems.push('The time limit has passed. Leave the build working and write report.md now; start no new work.');
    return { done: problems.length === 0, deadlinePassed, problems };
  }

  const status = readJson(path.join(jobDir, 'state', 'status.json'));
  if (status.missing) return { done: false, deadlinePassed, problems: [`state/status.json does not exist. ${ids.length} acceptance items are open.`] };
  if (status.error) return { done: false, deadlinePassed, problems: [`state/status.json is not valid JSON (${status.error}). Fix it.`] };

  const sv = status.value && typeof status.value === 'object' ? status.value : {};
  const items = Array.isArray(sv.items) ? sv.items : [];
  const byId = new Map(items.filter(i => i && i.id).map(i => [i.id, i]));
  const parkedText = readText(path.join(jobDir, 'state', 'parked.md')) || '';

  const open = [];
  for (const id of ids) {
    const item = byId.get(id);
    if (!item || !FINISHED.has(item.state)) { open.push(`${id} (${item ? item.state || 'no state' : 'no entry'})`); continue; }
    if (NEEDS_EVIDENCE.has(item.state)) {
      if (!evidenceOk(jobDir, item.evidence)) problems.push(`${id} is marked ${item.state} but has no evidence files. A reviewer must verify it and save evidence under evidence/${id}/.`);
    } else if (!parkedText.includes(id)) {
      problems.push(`${id} is marked parked but state/parked.md has no entry naming it.`);
    }
  }
  if (open.length) problems.unshift(`Open acceptance items: ${open.join(', ')}. Each must be passed by a reviewer or parked with a reason.`);

  if (!open.length) {
    const fr = sv.final_review;
    if (!fr || fr.state !== 'done') problems.push('The final end-to-end review has not been recorded (status.json final_review.state must be "done").');
    else if (!evidenceOk(jobDir, fr.evidence)) problems.push('The final review has no evidence files under evidence/.');
  }
  if (!reportExists) problems.push('report.md has not been written.');

  return { done: problems.length === 0, deadlinePassed, problems };
}

function summary(jobDir) {
  const ids = acceptanceIds(jobDir) || [];
  const status = readJson(path.join(jobDir, 'state', 'status.json'));
  const items = (status.value && Array.isArray(status.value.items)) ? status.value.items : [];
  const byId = new Map(items.filter(i => i && i.id).map(i => [i.id, i.state]));
  const count = s => ids.filter(id => byId.get(id) === s).length;
  const passed = count('passed') + count('passed-mock');
  const parked = count('parked');
  return { total: ids.length, passed, parked, open: ids.length - passed - parked, deadline: deadline(jobDir) };
}

// Job folder and acceptance hash come from the launcher's variables (headless)
// or from the hook command's arguments (in-app mode).
function jobFromContext(env = process.env, argv = process.argv) {
  return { jobDir: env.AUTOBUILD_JOB || argv[2] || '', sha: env.AUTOBUILD_ACCEPT_SHA || argv[3] || null };
}

// The first session started after the job is armed or launched becomes its lead.
const claimFile = jobDir => path.join(jobDir, 'state', 'lead-session.json');
function leadSession(jobDir) {
  const c = readJson(claimFile(jobDir));
  return c.value && c.value.session_id ? c.value.session_id : null;
}
// The claim file is created exclusively, so two sessions starting together
// cannot both become the lead.
function claimLead(jobDir, sessionId) {
  if (!sessionId || leadSession(jobDir)) return false;
  fs.mkdirSync(path.dirname(claimFile(jobDir)), { recursive: true });
  try { fs.writeFileSync(claimFile(jobDir), JSON.stringify({ session_id: sessionId, at: new Date().toISOString() }), { flag: 'wx' }); }
  catch { return false; }
  return true;
}

module.exports = { evidenceDir, jobFromContext, leadSession, claimLead, claimFile, evaluate, acceptanceIds, sha256, summary, readJson };
