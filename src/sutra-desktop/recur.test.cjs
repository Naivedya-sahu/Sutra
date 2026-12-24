'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('./src-sutra/recur.cjs');

const snap = (o) => JSON.parse(JSON.stringify(o));

/* ---------- nextDate: each rule ---------- */

test('every day and every N days', () => {
  assert.equal(R.nextDate('every day', '2026-12-17'), '2026-12-18');
  assert.equal(R.nextDate('every day', '2026-12-31'), '2027-01-01');
  assert.equal(R.nextDate('every 3 days', '2026-01-01'), '2026-01-04');
  assert.equal(R.nextDate('every 3 days', '2026-12-30'), '2027-01-02');
});

test('every week and every N weeks', () => {
  assert.equal(R.nextDate('every week', '2026-01-06'), '2026-01-13');
  assert.equal(R.nextDate('every 2 weeks', '2026-01-06'), '2026-01-20');
  assert.equal(R.nextDate('every 2 weeks', '2026-12-24'), '2027-01-07');
});

test('every <weekday> is strictly after the from-date', () => {
  assert.equal(R.nextDate('every tuesday', '2026-01-08'), '2026-01-13');
  assert.equal(R.nextDate('every tuesday', '2026-01-06'), '2026-01-13'); // same weekday: next week
  assert.equal(R.nextDate('Every Friday', '2026-01-06'), '2026-01-09');
  assert.equal(R.nextDate('every monday', '2026-12-17'), '2026-12-21');
  assert.equal(R.nextDate('every sunday', '2026-01-06'), '2026-01-11');
});

test('every month: rollover, month-end clamp, chained drift', () => {
  assert.equal(R.nextDate('every month', '2026-01-15'), '2026-02-15');
  assert.equal(R.nextDate('every month', '2026-12-15'), '2027-01-15');
  assert.equal(R.nextDate('every month', '2026-01-31'), '2026-02-28'); // 2026 not leap
  assert.equal(R.nextDate('every month', '2026-02-28'), '2026-03-28'); // keeps clamped day, does not snap back
});

test('every month on the N: clamps short months, regains day in long ones', () => {
  assert.equal(R.nextDate('every month on the 31', '2026-01-31'), '2026-02-28');
  assert.equal(R.nextDate('every month on the 31', '2026-02-28'), '2026-03-31');
  assert.equal(R.nextDate('every month on the 31', '2026-03-31'), '2026-04-30');
  assert.equal(R.nextDate('every month on the 15', '2026-01-31'), '2026-02-15');
});

test('leap years: month on the 29 and every-year from Feb 29', () => {
  assert.equal(R.nextDate('every month on the 29', '2024-01-29'), '2024-02-29'); // 2024 leap
  assert.equal(R.nextDate('every month on the 29', '2025-01-29'), '2025-02-28'); // 2025 not
  assert.equal(R.nextDate('every year', '2024-02-29'), '2025-02-28');
  const yearly = { id: 'Y', rule: 'every year', start: '2024-02-29' };
  assert.deepStrictEqual(
    R.occurrences(yearly, '2024-02-29', '2026-12-31').map((o) => o.date),
    ['2024-02-29', '2025-02-28', '2026-02-28'],
  );
});

test('every year normal date', () => {
  assert.equal(R.nextDate('every year', '2026-06-15'), '2027-06-15');
  assert.equal(R.nextDate('every year', '2026-12-31'), '2027-12-31');
});

test('unknown rule -> null', () => {
  for (const bad of ['every fortnight', '', 'daily', 'every 0 days', 'every month on the 0', 'every month on the 31st', 'every 2 moons']) {
    assert.equal(R.nextDate(bad, '2026-01-01'), null, JSON.stringify(bad));
  }
});

test('invalid dates throw BAD_DATE', () => {
  for (const bad of ['2026-02-30', '2026-13-01', 'nope', '']) {
    assert.throws(() => R.nextDate('every day', bad), /BAD_DATE/, bad);
  }
});

/* ---------- occurrences ---------- */

const WEEKLY = { id: 'W', rule: 'every week', start: '2026-01-06' }; // Tuesday

test('occurrences: chain, ids, planned status', () => {
  assert.deepStrictEqual(R.occurrences(WEEKLY, '2026-01-06', '2026-01-27'), [
    { id: 'W@2026-01-06', date: '2026-01-06', status: 'planned', original: '2026-01-06' },
    { id: 'W@2026-01-13', date: '2026-01-13', status: 'planned', original: '2026-01-13' },
    { id: 'W@2026-01-20', date: '2026-01-20', status: 'planned', original: '2026-01-20' },
    { id: 'W@2026-01-27', date: '2026-01-27', status: 'planned', original: '2026-01-27' },
  ]);
});

test('occurrences: window bounds are inclusive', () => {
  assert.deepStrictEqual(
    R.occurrences(WEEKLY, '2026-01-13', '2026-01-20').map((o) => o.date),
    ['2026-01-13', '2026-01-20'],
  );
  assert.deepStrictEqual(R.occurrences(WEEKLY, '2026-01-08', '2026-01-12'), []);
});

test('occurrences: until is an inclusive bound on generation', () => {
  const s = { ...WEEKLY, until: '2026-01-20' };
  assert.deepStrictEqual(
    R.occurrences(s, '2026-01-01', '2026-02-28').map((o) => o.date),
    ['2026-01-06', '2026-01-13', '2026-01-20'],
  );
});

test('occurrences: skipped stays listed with status skipped', () => {
  const s = R.skip(WEEKLY, '2026-01-13');
  assert.deepStrictEqual(R.occurrences(s, '2026-01-06', '2026-01-20'), [
    { id: 'W@2026-01-06', date: '2026-01-06', status: 'planned', original: '2026-01-06' },
    { id: 'W@2026-01-13', date: '2026-01-13', status: 'skipped', original: '2026-01-13' },
    { id: 'W@2026-01-20', date: '2026-01-20', status: 'planned', original: '2026-01-20' },
  ]);
});

test('occurrences: moved listed by movedTo, id stable, sorted by effective date', () => {
  const s = R.move(WEEKLY, '2026-01-13', '2026-01-15');
  assert.deepStrictEqual(R.occurrences(s, '2026-01-06', '2026-01-20'), [
    { id: 'W@2026-01-06', date: '2026-01-06', status: 'planned', original: '2026-01-06' },
    { id: 'W@2026-01-13', date: '2026-01-15', status: 'moved', original: '2026-01-13', movedTo: '2026-01-15' },
    { id: 'W@2026-01-20', date: '2026-01-20', status: 'planned', original: '2026-01-20' },
  ]);
});

test('occurrences: moved-out-of-window drops from the list, other slots stay', () => {
  const s = R.move(WEEKLY, '2026-01-20', '2026-02-05');
  assert.deepStrictEqual(
    R.occurrences(s, '2026-01-06', '2026-01-27').map((o) => [o.id, o.status]),
    [['W@2026-01-06', 'planned'], ['W@2026-01-13', 'planned'], ['W@2026-01-27', 'planned']],
  );
});

test('occurrences: unknown rule throws UNKNOWN_RULE', () => {
  assert.throws(
    () => R.occurrences({ id: 'X', rule: 'every fortnight', start: '2026-01-01' }, '2026-01-01', '2026-01-31'),
    /UNKNOWN_RULE/,
  );
});

/* ---------- skip / restore / move ---------- */

test('skip/restore/move return new objects and never mutate the input', () => {
  const base = { id: 'W', rule: 'every week', start: '2026-01-06', exceptions: { '2026-01-13': { skip: true } } };
  const before = snap(base);

  const a = R.skip(base, '2026-01-20');
  assert.notStrictEqual(a, base);
  assert.notStrictEqual(a.exceptions, base.exceptions);
  assert.deepStrictEqual(base, before);
  assert.deepStrictEqual(a.exceptions, { '2026-01-13': { skip: true }, '2026-01-20': { skip: true } });

  const b = R.move(a, '2026-01-27', '2026-01-26');
  assert.deepStrictEqual(base, before);
  assert.deepStrictEqual(a.exceptions, { '2026-01-13': { skip: true }, '2026-01-20': { skip: true } });
  assert.deepStrictEqual(b.exceptions['2026-01-27'], { moveTo: '2026-01-26' });

  const c = R.restore(b, '2026-01-20');
  assert.deepStrictEqual(base, before);
  assert.deepStrictEqual(b.exceptions, { '2026-01-13': { skip: true }, '2026-01-20': { skip: true }, '2026-01-27': { moveTo: '2026-01-26' } });
  assert.deepStrictEqual(c.exceptions, { '2026-01-13': { skip: true }, '2026-01-27': { moveTo: '2026-01-26' } });

  const d = R.move(base, '2026-01-13', '2026-01-14'); // move replaces an existing skip
  assert.deepStrictEqual(d.exceptions['2026-01-13'], { moveTo: '2026-01-14' });
  assert.deepStrictEqual(base, before);
});

test('skip/move throw NOT_AN_OCCURRENCE for dates the rule does not generate', () => {
  assert.throws(() => R.skip(WEEKLY, '2026-01-08'), /NOT_AN_OCCURRENCE/); // Thursday, not generated
  assert.throws(() => R.skip(WEEKLY, '2025-12-30'), /NOT_AN_OCCURRENCE/); // before start
  assert.throws(() => R.move(WEEKLY, '2026-01-08', '2026-01-09'), /NOT_AN_OCCURRENCE/);
  assert.throws(() => R.skip({ ...WEEKLY, until: '2026-01-20' }, '2026-01-27'), /NOT_AN_OCCURRENCE/); // past until
  // start itself IS an occurrence: skip on it must succeed
  const s = R.skip(WEEKLY, '2026-01-06');
  assert.deepStrictEqual(s.exceptions['2026-01-06'], { skip: true });
});

test('restore throws NO_EXCEPTION when nothing to restore; works after skip and move', () => {
  assert.throws(() => R.restore(WEEKLY, '2026-01-13'), /NO_EXCEPTION/);
  const s = R.skip(WEEKLY, '2026-01-13');
  const back = R.restore(s, '2026-01-13');
  assert.deepStrictEqual(back.exceptions, {});
  assert.deepStrictEqual(
    R.occurrences(back, '2026-01-06', '2026-01-13').map((o) => o.status),
    ['planned', 'planned'],
  );
  const m = R.move(WEEKLY, '2026-01-13', '2026-01-15');
  assert.deepStrictEqual(R.restore(m, '2026-01-13').exceptions, {});
});

test('move validates toISO', () => {
  assert.throws(() => R.move(WEEKLY, '2026-01-13', '2026-02-30'), /BAD_DATE/);
  assert.throws(() => R.move(WEEKLY, '2026-01-13', 'nope'), /BAD_DATE/);
});

test('stable ids across the full exception lifecycle', () => {
  let s = WEEKLY;
  s = R.skip(s, '2026-01-13');
  s = R.move(s, '2026-01-20', '2026-01-22');
  s = R.restore(s, '2026-01-13');
  const ids = R.occurrences(s, '2026-01-06', '2026-01-27').map((o) => o.id);
  assert.deepStrictEqual(ids, ['W@2026-01-06', 'W@2026-01-13', 'W@2026-01-20', 'W@2026-01-27']);
});

/* ---------- splitFuture ---------- */

const SPLIT_SERIES = (() => {
  let s = WEEKLY;
  s = R.skip(s, '2026-01-13'); // past the split -> stays in past
  s = R.move(s, '2026-02-10', '2026-02-11'); // on/after split, NOT on the new chain -> dropped
  return R.skip(s, '2026-02-17'); // on/after split, on the new chain -> carried
})();

test('splitFuture: past / future / dropped', () => {
  const { past, future, dropped } = R.splitFuture(SPLIT_SERIES, '2026-02-03', 'every 2 weeks');
  assert.deepStrictEqual(past, {
    id: 'W',
    rule: 'every week',
    start: '2026-01-06',
    until: '2026-02-02', // day before the split
    exceptions: { '2026-01-13': { skip: true } },
  });
  assert.deepStrictEqual(future, {
    id: 'W~2026-02-03',
    rule: 'every 2 weeks',
    start: '2026-02-03',
    exceptions: { '2026-02-17': { skip: true } },
  });
  assert.deepStrictEqual(dropped, ['2026-02-10']);
  assert.deepStrictEqual(
    R.occurrences(future, '2026-02-03', '2026-03-03').map((o) => [o.id, o.status]),
    [
      ['W~2026-02-03@2026-02-03', 'planned'],
      ['W~2026-02-03@2026-02-17', 'skipped'],
      ['W~2026-02-03@2026-03-03', 'planned'],
    ],
  );
});

test('splitFuture: past keeps the original history up to the split', () => {
  const { past } = R.splitFuture(SPLIT_SERIES, '2026-02-03', 'every 2 weeks');
  assert.deepStrictEqual(
    R.occurrences(past, '2026-01-06', '2026-02-02'),
    R.occurrences(SPLIT_SERIES, '2026-01-06', '2026-02-02'),
  );
});

test('splitFuture: input untouched', () => {
  const before = snap(SPLIT_SERIES);
  R.splitFuture(SPLIT_SERIES, '2026-02-03', 'every 2 weeks');
  assert.deepStrictEqual(SPLIT_SERIES, before);
});

test('splitFuture: until inherited by future, set on past as day before', () => {
  const s = { ...WEEKLY, until: '2026-03-15' };
  const { past, future } = R.splitFuture(s, '2026-02-03', 'every 2 weeks');
  assert.equal(past.until, '2026-02-02');
  assert.equal(future.until, '2026-03-15');
});

test('splitFuture: validation', () => {
  assert.throws(() => R.splitFuture(WEEKLY, '2026-01-07', 'every 2 weeks'), /NOT_AN_OCCURRENCE/); // not generated
  assert.throws(() => R.splitFuture({ ...WEEKLY, until: '2026-01-20' }, '2026-01-27', 'every 2 weeks'), /NOT_AN_OCCURRENCE/);
  assert.throws(() => R.splitFuture(WEEKLY, '2026-01-13', 'every fortnight'), /UNKNOWN_RULE/);
});

/* ---------- token ---------- */

test('token', () => {
  console.log('RECUR_OK');
});
