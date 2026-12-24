'use strict';
const assert = require('assert');
const { recap } = require('./src-sutra/recap.cjs');

function run() {
  // happy path: 3 covered days of a 28-day elapsed window; a zero-review day is not "reviewed"
  let r = recap('2026-02', '2026-02-28', [
    { day: '2026-02-01', reviews: 2, tasks: 5, focusMinutes: 30 },
    { day: '2026-02-03', reviews: 0, tasks: 1, focusMinutes: 15 },
    { day: '2026-02-10', reviews: 1, tasks: 2, focusMinutes: 45 },
  ]);
  assert.deepStrictEqual(r, { elapsed: 28, covered: 3, missing: 25, reviewed: 2, completed: 8, minutes: 90, provisional: true });

  // leap February 2024: elapsed reaches 29, day 29 itself is in scope
  r = recap('2024-02', '2024-02-29', [{ day: '2024-02-29', reviews: 1, tasks: 1, focusMinutes: 10 }]);
  assert.deepStrictEqual(r, { elapsed: 29, covered: 1, missing: 28, reviewed: 1, completed: 1, minutes: 10, provisional: true });

  // 1900-02 is not a leap month; 2000-02 is
  assert.throws(() => recap('1900-02', '1900-02-29', []), TypeError);
  r = recap('2000-02', '2000-02-29', []);
  assert.strictEqual(r.elapsed, 29);

  // boundaries: first day, past month end (provisional false), before month start (elapsed 0)
  assert.deepStrictEqual(recap('2026-02', '2026-02-01', []), { elapsed: 1, covered: 0, missing: 1, reviewed: 0, completed: 0, minutes: 0, provisional: true });
  assert.deepStrictEqual(recap('2026-02', '2026-03-01', []), { elapsed: 28, covered: 0, missing: 28, reviewed: 0, completed: 0, minutes: 0, provisional: false });
  assert.deepStrictEqual(recap('2026-02', '2026-01-31', []), { elapsed: 0, covered: 0, missing: 0, reviewed: 0, completed: 0, minutes: 0, provisional: true });

  // gaps count as missing, not silently zero
  r = recap('2026-06', '2026-06-05', [
    { day: '2026-06-01', reviews: 1, tasks: 1, focusMinutes: 1 },
    { day: '2026-06-03', reviews: 1, tasks: 1, focusMinutes: 1 },
  ]);
  assert.deepStrictEqual(r, { elapsed: 5, covered: 2, missing: 3, reviewed: 2, completed: 2, minutes: 2, provisional: true });

  // future days and other months excluded from covered/reviewed/completed/minutes
  r = recap('2026-11', '2026-11-10', [
    { day: '2026-11-20', reviews: 9, tasks: 9, focusMinutes: 99 },
    { day: '2026-12-01', reviews: 9, tasks: 9, focusMinutes: 99 },
    { day: '2026-03-15', reviews: 9, tasks: 9, focusMinutes: 99 },
    { day: '2026-11-02', reviews: 1, tasks: 2, focusMinutes: 30 },
  ]);
  assert.deepStrictEqual(r, { elapsed: 10, covered: 1, missing: 9, reviewed: 1, completed: 2, minutes: 30, provisional: true });

  // duplicates outside scope are tolerated; duplicates in scope are rejected
  recap('2026-11', '2026-11-10', [
    { day: '2026-11-20', reviews: 0, tasks: 0, focusMinutes: 0 },
    { day: '2026-11-20', reviews: 0, tasks: 0, focusMinutes: 0 },
    { day: '2027-01-05', reviews: 0, tasks: 0, focusMinutes: 0 },
    { day: '2027-01-05', reviews: 0, tasks: 0, focusMinutes: 0 },
  ]);
  assert.throws(() => recap('2026-11', '2026-11-10', [
    { day: '2026-11-05', reviews: 1, tasks: 1, focusMinutes: 1 },
    { day: '2026-11-05', reviews: 1, tasks: 1, focusMinutes: 1 },
  ]), RangeError);

  // invalid month / today rejected
  for (const bad of ['2026-13', '2026-1', '1900-00', '1899-12', '10000-01', '2026', '2026/11', null, 2026]) {
    assert.throws(() => recap(bad, '2026-01-01', []), TypeError);
  }
  for (const bad of ['2026-02-30', '2025-02-29', '1900-02-29', '26-02-01', '2026-2-01', '2026-00-01', '2026-13-01', '1899-12-31', null, 2026]) {
    assert.throws(() => recap('2026-02', bad, []), TypeError);
  }

  // year range 1900-9999 and overflow rejection
  recap('1900-01', '1900-01-01', []);
  r = recap('9999-12', '9999-12-31', [{ day: '9999-12-31', reviews: 1, tasks: 1, focusMinutes: 1 }]);
  assert.deepStrictEqual(r, { elapsed: 31, covered: 1, missing: 30, reviewed: 1, completed: 1, minutes: 1, provisional: true });
  assert.throws(() => recap('9999-13', '9999-12-31', []), TypeError);
  assert.throws(() => recap('9999-12', '10000-01-01', []), TypeError);

  // counts must be present, non-negative, integral, safe integers
  for (const field of ['reviews', 'tasks', 'focusMinutes']) {
    for (const bad of [-1, 1.5, NaN, Infinity, -Infinity, Number.MAX_SAFE_INTEGER + 2, '1', null, undefined]) {
      assert.throws(() => recap('2026-03', '2026-03-01', [Object.assign({ day: '2026-03-01', reviews: 0, tasks: 0, focusMinutes: 0 }, { [field]: bad })]), TypeError);
    }
  }
  assert.throws(() => recap('2026-03', '2026-03-01', [{ day: '2026-03-01' }]), TypeError);
  assert.throws(() => recap('2026-03', '2026-03-01', [{ day: '2026-03-01', reviews: 0, tasks: 0 }]), TypeError);
  assert.throws(() => recap('2026-03', '2026-03-01', { day: '2026-03-01' }), TypeError);
  assert.throws(() => recap('2026-03', '2026-03-01', [null]), TypeError);
  assert.throws(() => recap('2026-03', '2026-03-01', ['2026-03-01']), TypeError);
  assert.throws(() => recap('2026-03', '2026-03-01', [{ day: '2026-03-99', reviews: 0, tasks: 0, focusMinutes: 0 }]), TypeError);
  assert.throws(() => recap('2026-03', '2026-03-01', [{ day: '2026-02-30', reviews: 0, tasks: 0, focusMinutes: 0 }]), TypeError);

  // output shape is exact: no input fields echoed, no sensitive text leaks
  r = recap('2026-03', '2026-03-02', [Object.assign({ day: '2026-03-01', reviews: 1, tasks: 2, focusMinutes: 3 }, { note: 'private-note', title: 'secret task' })]);
  assert.deepStrictEqual(Object.keys(r), ['elapsed', 'covered', 'missing', 'reviewed', 'completed', 'minutes', 'provisional']);
  assert.ok(Object.values(r).every((v) => typeof v === 'number' || typeof v === 'boolean'));
  const dump = JSON.stringify(r);
  assert.ok(!dump.includes('private-note') && !dump.includes('secret task') && !dump.includes('2026-03'));
  assert.deepStrictEqual(r, { elapsed: 2, covered: 1, missing: 1, reviewed: 1, completed: 2, minutes: 3, provisional: true });

  console.log('PERIOD_OK');
}
run();
for(const key of ['tasks','focusMinutes']) require('node:assert/strict').throws(()=>recap('2024-01','2024-02-01',[1,2].map(i=>({day:`2024-01-0${i}`,reviews:0,tasks:0,focusMinutes:0,[key]:Number.MAX_SAFE_INTEGER}))),/safe integers/);