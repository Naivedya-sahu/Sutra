'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseAttempts, nextReview, queue } = require('./src-sutra/revision.cjs');

// 4-attempt history: 3 wrong, 1 right (task fixture).
const HISTORY = [
  '## Attempt · 2026-11-10 09:00:00',
  'Algebra recap · Unchecked · Confidence: 2',
  '',
  '## Attempt · 2026-11-12 09:15:00',
  'Trig identities · Unchecked · Confidence: 1',
  '',
  '## Attempt · 2026-11-14 09:20:00',
  'Limits intro · Unchecked · Confidence: 2',
  '',
  '## Attempt · 2026-11-16 09:30:00',
  'Derivatives · Checked · Confidence: 3',
].join('\n');

const POLICY = { intervals: [1, 3, 7, 30], resetOn: 'unchecked' };
const TODAY = '2026-12-17';

test('parseAttempts keeps all 4 attempts in file order with parsed fields', () => {
  const attempts = parseAttempts(HISTORY);
  assert.equal(attempts.length, 4);
  assert.deepEqual(attempts[0], { at: '2026-11-10 09:00:00', help: 'Algebra recap', checked: false, confidence: '2' });
  assert.deepEqual(attempts[3], { at: '2026-11-16 09:30:00', help: 'Derivatives', checked: true, confidence: '3' });
});

test('nextReview: 3 wrong then 1 right ends at step 1', () => {
  const r = nextReview(parseAttempts(HISTORY), POLICY, TODAY);
  assert.equal(r.step, 1);
  assert.equal(r.due, '2026-11-17'); // last attempt 2026-11-16 + intervals[step-1] = 1 day
  assert.equal(r.reason, 'scheduled');
});

test('nextReview: unchecked attempt resets step when resetOn is unchecked', () => {
  const md = HISTORY + '\n\n## Attempt · 2026-11-17 09:00:00\nDerivatives retry · Unchecked · Confidence: 1';
  assert.equal(nextReview(parseAttempts(md), POLICY, TODAY).step, 0);
});

test('nextReview: resetOn never keeps step after an unchecked attempt', () => {
  const md = HISTORY + '\n\n## Attempt · 2026-11-17 09:00:00\nDerivatives retry · Unchecked · Confidence: 1';
  const r = nextReview(parseAttempts(md), { intervals: [1, 3, 7, 30], resetOn: 'never' }, TODAY);
  assert.equal(r.step, 1);
});

test('nextReview: checked attempts cap at the last interval', () => {
  const md = Array.from({ length: 10 }, (_, i) =>
    `## Attempt · 2026-11-${String(10 + i).padStart(2, '0')} 09:00:00\nDay ${i + 1} · Checked · Confidence: 3`,
  ).join('\n\n');
  const r = nextReview(parseAttempts(md), { intervals: [1, 3, 7], resetOn: 'never' }, TODAY);
  assert.equal(r.step, 3);
  assert.equal(r.due, '2026-11-26'); // 2026-11-19 + intervals[2] = 7 days
});

test('parseAttempts ignores headings inside code fences', () => {
  const md = [
    '## Attempt · 2026-11-10 09:00:00',
    'Real · Checked · Confidence: 3',
    '',
    '```',
    '## Attempt · 2026-11-11 09:00:00',
    'Fake · Checked · Confidence: 9',
    '```',
    '',
    '## Attempt · 2026-11-12 09:00:00',
    'Real two · Unchecked · Confidence: 1',
  ].join('\n');
  const attempts = parseAttempts(md);
  assert.equal(attempts.length, 2);
  assert.equal(attempts[0].at, '2026-11-10 09:00:00');
  assert.equal(attempts[1].at, '2026-11-12 09:00:00');
});

test('parseAttempts is CRLF-safe', () => {
  assert.deepEqual(parseAttempts(HISTORY.split('\n').join('\r\n')), parseAttempts(HISTORY));
});

test('nextReview throws POLICY_REQUIRED when policy is missing', () => {
  assert.throws(() => nextReview(parseAttempts(HISTORY), null, TODAY), { message: 'POLICY_REQUIRED' });
  assert.throws(() => nextReview(parseAttempts(HISTORY), {}, TODAY), { message: 'POLICY_REQUIRED' });
  assert.throws(() => nextReview([], { resetOn: 'never' }, TODAY), { message: 'POLICY_REQUIRED' });
});

test('attempts keep file order; nextReview walks chronologically', () => {
  const late = '## Attempt · 2026-11-16 09:00:00\nLate · Checked · Confidence: 3';
  const early = '## Attempt · 2026-11-10 09:00:00\nEarly · Unchecked · Confidence: 1';
  // parseAttempts returns file order even when timestamps are out of order
  assert.equal(parseAttempts(late + '\n\n' + early)[0].at, '2026-11-16 09:00:00');
  // nextReview walks chronologically: the chronologically-last checked attempt wins
  assert.equal(nextReview(parseAttempts(late + '\n\n' + early), POLICY, TODAY).step, 1);

  // same timestamp: file order decides which attempt is last
  const a = '## Attempt · 2026-11-16 09:00:00\nA · Unchecked · Confidence: 1';
  const b = '## Attempt · 2026-11-16 09:00:00\nB · Checked · Confidence: 3';
  assert.equal(nextReview(parseAttempts(a + '\n\n' + b), POLICY, TODAY).step, 1);
  assert.equal(nextReview(parseAttempts(b + '\n\n' + a), POLICY, TODAY).step, 0);
});

test('queue sorts by due then path, drops due-null, computes overdueDays', () => {
  const one = (d) => parseAttempts(`## Attempt · ${d} 09:00:00\nQ · Unchecked · Confidence: 1`);
  const records = [
    { path: 'b.md', attempts: one('2026-11-19') }, // due 2026-11-20
    { path: 'd.md', attempts: one('2026-11-09') }, // due 2026-11-10 -> overdue 37
    { path: 'c.md', attempts: [] },                // due null -> excluded
    { path: 'a.md', attempts: one('2026-11-19') }, // due 2026-11-20, path tiebreak
    { path: 'e.md', attempts: one('2026-12-17') }, // due 2026-12-18 -> future, clamp 0
  ];
  const q = queue(records, POLICY, TODAY);
  assert.equal(q.length, 4);
  assert.deepEqual(q.map((r) => r.path), ['d.md', 'a.md', 'b.md', 'e.md']);
  assert.deepEqual(q.map((r) => r.due), ['2026-11-10', '2026-11-20', '2026-11-20', '2026-12-18']);
  assert.deepEqual(q.map((r) => r.overdueDays), [37, 27, 27, 0]);
  assert.equal(q[0].step, 0);
});

test('module exports the documented API', () => {
  assert.equal(typeof parseAttempts, 'function');
  assert.equal(typeof nextReview, 'function');
  assert.equal(typeof queue, 'function');
  console.log('REVISION_OK');
});
