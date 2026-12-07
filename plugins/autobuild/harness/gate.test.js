// Run with: node --test
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { evaluate } = require('./gate');

function job(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-'));
  for (const [rel, content] of Object.entries(files)) {
    const p = path.join(dir, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, typeof content === 'string' ? content : JSON.stringify(content));
  }
  return dir;
}

const ACCEPT = '# Acceptance\n\n### A-01 Starts\ntext\n\n### A-02 Sells\ntext\n';
const status = (items, final_review) => ({ items, final_review });
const passed = id => ({ id, state: 'passed', evidence: `evidence/${id}/` });

test('missing acceptance file blocks', () => {
  const r = evaluate(job({}));
  assert.equal(r.done, false);
  assert.match(r.problems[0], /acceptance\.md is missing/);
});

test('no status file blocks and counts items', () => {
  const r = evaluate(job({ 'acceptance.md': ACCEPT }));
  assert.equal(r.done, false);
  assert.match(r.problems[0], /2 acceptance items are open/);
});

test('open items are listed', () => {
  const r = evaluate(job({
    'acceptance.md': ACCEPT,
    'state/status.json': status([{ id: 'A-01', state: 'building' }]),
  }));
  assert.match(r.problems[0], /A-01 \(building\), A-02 \(no entry\)/);
});

test('passed without evidence blocks', () => {
  const r = evaluate(job({
    'acceptance.md': ACCEPT,
    'state/status.json': status([passed('A-01'), passed('A-02')]),
    'evidence/A-01/shot.png': 'x',
  }));
  assert.equal(r.done, false);
  assert.ok(r.problems.some(p => /A-02 is marked passed but has no evidence/.test(p)));
  assert.ok(!r.problems.some(p => /A-01 is marked/.test(p)));
});

test('evidence path outside the job folder does not count', () => {
  const r = evaluate(job({
    'acceptance.md': '### A-01 Starts\n',
    'state/status.json': status([{ id: 'A-01', state: 'passed', evidence: '../' }]),
  }));
  assert.ok(r.problems.some(p => /A-01 is marked passed but has no evidence/.test(p)));
});

test('parked needs an entry in parked.md', () => {
  const files = {
    'acceptance.md': '### A-01 Starts\n',
    'state/status.json': status([{ id: 'A-01', state: 'parked' }], { state: 'done', evidence: 'evidence/final/' }),
    'evidence/final/run.txt': 'x',
    'report.md': 'report',
  };
  assert.ok(evaluate(job(files)).problems.some(p => /parked but state\/parked\.md/.test(p)));
  assert.equal(evaluate(job({ ...files, 'state/parked.md': 'P-01 Blocks: A-01' })).done, true);
});

test('all passed still needs final review and report', () => {
  const base = {
    'acceptance.md': ACCEPT,
    'state/status.json': status([passed('A-01'), { id: 'A-02', state: 'passed-mock', evidence: 'evidence/A-02/' }]),
    'evidence/A-01/a.png': 'x',
    'evidence/A-02/b.png': 'x',
  };
  const r = evaluate(job(base));
  assert.equal(r.done, false);
  assert.ok(r.problems.some(p => /final end-to-end review/.test(p)));
  assert.ok(r.problems.some(p => /report\.md has not been written/.test(p)));

  const done = evaluate(job({
    ...base,
    'state/status.json': status(base['state/status.json'].items, { state: 'done', evidence: 'evidence/final/' }),
    'evidence/final/walk.txt': 'x',
    'report.md': '# Report',
  }));
  assert.deepEqual(done.problems, []);
  assert.equal(done.done, true);
});

test('past the deadline only the report is owed', () => {
  const files = {
    'acceptance.md': ACCEPT,
    'state/run.json': { deadline: '2026-01-01T00:00:00Z' },
  };
  const now = Date.parse('2026-01-01T00:00:01Z');
  const blocked = evaluate(job(files), now);
  assert.equal(blocked.done, false);
  assert.equal(blocked.deadlinePassed, true);
  assert.match(blocked.problems[0], /time limit has passed/);
  assert.equal(evaluate(job({ ...files, 'report.md': 'partial' }), now).done, true);
});

test('broken status json is reported, not treated as done', () => {
  const r = evaluate(job({ 'acceptance.md': ACCEPT, 'state/status.json': '{nope' }));
  assert.equal(r.done, false);
  assert.match(r.problems[0], /not valid JSON/);
});

test('a byte-order mark does not hide the first item', () => {
  const r = evaluate(job({ 'acceptance.md': '\uFEFF' + ACCEPT }));
  assert.match(r.problems[0], /2 acceptance items are open/);
});

test('evidence may be a list, but must be files under evidence/', () => {
  const base = { 'acceptance.md': '### A-01 Starts\n', 'report.md': '# r', 'evidence/A-01/a.png': 'x', 'evidence/final/f.md': 'x', 'spec/s.md': 'x' };
  const fr = { state: 'done', evidence: 'evidence/final/' };
  assert.equal(evaluate(job({ ...base, 'state/status.json': status([{ id: 'A-01', state: 'passed', evidence: ['evidence/A-01/a.png'] }], fr) })).done, true);
  for (const bad of ['spec', 'state', '.', 'evidence/../spec'])
    assert.equal(evaluate(job({ ...base, 'state/status.json': status([{ id: 'A-01', state: 'passed', evidence: bad }], fr) })).done, false, bad);
});

test('a status file holding null is treated as empty, not a crash', () => {
  const r = evaluate(job({ 'acceptance.md': ACCEPT, 'state/status.json': 'null' }));
  assert.equal(r.done, false);
  assert.match(r.problems[0], /Open acceptance items/);
});
