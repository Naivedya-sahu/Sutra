'use strict';

// Gate G1: `node compare.test.cjs` must print COMPARE_OK and exit 0.
const assert = require('node:assert');
const { compareRuns } = require('./src-sutra/compare.cjs');

const EV = 'Evidence';
const SO = 'Signed off';
const B = ' • ';
const detail = (artifact, rev, result, method) =>
  `Artifact: ${artifact}${B}Revision / run ID: ${rev}${B}Result: ${result}${B}Observation and verification method: ${method}`;

// 1. Single Evidence entry.
{
  const out = compareRuns([[EV, '2026-12-16', detail('bench.csv', 'r2', 'Pass', 'stable')]]);
  assert.deepStrictEqual(out, [
    {
      artifact: 'bench.csv',
      latest: { revision: 'r2', outcome: 'Pass', finding: 'stable', date: '2026-12-16' },
      previous: null,
    },
  ]);
}

// 2. Same artifact, distinct revisions: latest=r3, previous=r2 (first older
//    distinct revision, not the oldest), with a Signed off entry carrying
//    extra fields at start and end.
{
  const out = compareRuns([
    [EV, '2026-12-16', detail('bench.csv', 'r3', 'Fail', 'rerun')],
    [EV, '2026-12-15', detail('bench.csv', 'r2', 'Pass', 'stable')],
    [SO, '2026-12-14', `Reviewed by: sam${B}${detail('bench.csv', 'r1', 'Pass', 'stable')}${B}Notes: archived`],
  ]);
  assert.deepStrictEqual(out, [
    {
      artifact: 'bench.csv',
      latest: { revision: 'r3', outcome: 'Fail', finding: 'rerun', date: '2026-12-16' },
      previous: { revision: 'r2', outcome: 'Pass', finding: 'stable', date: '2026-12-15' },
    },
  ]);
}

// 3. Repeated revision: older event has the SAME revision => previous null.
{
  const out = compareRuns([
    [EV, '2026-12-16', detail('bench.csv', 'r4', 'Fail', 'rerun')],
    [EV, '2026-12-16', detail('bench.csv', 'r4', 'Pass', 'stable')],
  ]);
  assert.deepStrictEqual(out, [
    {
      artifact: 'bench.csv',
      latest: { revision: 'r4', outcome: 'Fail', finding: 'rerun', date: '2026-12-16' },
      previous: null,
    },
  ]);
}

// 4. Separate artifacts interleaved => one group per artifact, newest-first
//    by first occurrence.
{
  const out = compareRuns([
    [EV, '2026-12-17', detail('alpha.csv', 'r9', 'Pass', 'ok')],
    [EV, '2026-12-16', detail('beta.csv', 'r3', 'Fail', 'ok')],
    [EV, '2026-12-15', detail('alpha.csv', 'r8', 'Fail', 'ok')],
  ]);
  assert.deepStrictEqual(out.map((r) => r.artifact), ['alpha.csv', 'beta.csv']);
  assert.strictEqual(out[0].latest.revision, 'r9');
  assert.strictEqual(out[0].previous.revision, 'r8');
  assert.strictEqual(out[1].previous, null);
}

// 5. Signed off with extra fields at both ends.
{
  const out = compareRuns([
    [SO, '2026-12-16', `Checked by: reviewer2${B}${detail('deck.pdf', 'v7', 'Pass', 'visual QA')}${B}Status: closed${B}Signed by: sam`],
  ]);
  assert.deepStrictEqual(out, [
    {
      artifact: 'deck.pdf',
      latest: { revision: 'v7', outcome: 'Pass', finding: 'visual QA', date: '2026-12-16' },
      previous: null,
    },
  ]);
}

// 6. Colon paths extracted exactly (case-sensitive, value preserved).
{
  const out = compareRuns([[EV, '2026-12-16', detail('C:/Notes/Projects:bench.csv', 'r2', 'Pass', 'stable')]]);
  assert.strictEqual(out.length, 1);
  assert.strictEqual(out[0].artifact, 'C:/Notes/Projects:bench.csv');
}

// 7. Reversed outcome (latest Fail, previous Pass) + fields in reversed order
//    within the detail; each run keeps its own outcome.
{
  const reversedFields = `Observation and verification method: visual QA${B}Result: Pass${B}Revision / run ID: v2${B}Artifact: bench.csv`;
  const out = compareRuns([
    [EV, '2026-12-16', detail('bench.csv', 'r9', 'Fail', 'rerun')],
    [EV, '2026-12-15', reversedFields],
  ]);
  assert.strictEqual(out[0].latest.outcome, 'Fail');
  assert.strictEqual(out[0].previous.outcome, 'Pass');
  assert.strictEqual(out[0].previous.finding, 'visual QA');
  assert.strictEqual(out[0].previous.revision, 'v2');
  assert.strictEqual(out[0].previous.artifact === undefined, true);
}

// 8. Case sensitivity: wrong kind casing and wrong label casing are skipped;
//    outcome text kept verbatim ('pass' stays 'pass').
{
  const out = compareRuns([
    [EV, '2026-12-16', detail('bench.csv', 'r2', 'pass', 'stable')],
    [EV, '2026-12-15', detail('bench.csv', 'r1', 'Pass', 'stable').replace('Artifact:', 'artifact:')],
    ['evidence', '2026-12-14', detail('bench.csv', 'r0', 'Pass', 'stable')],
    ['Signed Off', '2026-12-13', detail('bench.csv', 'rx', 'Pass', 'stable')],
  ]);
  assert.strictEqual(out.length, 1);
  assert.strictEqual(out[0].latest.revision, 'r2');
  assert.strictEqual(out[0].latest.outcome, 'pass');
  assert.strictEqual(out[0].previous, null);
}

// 9. Malformed variants are skipped; only the well-formed entry survives.
{
  const good = [EV, '2026-12-16', detail('good.csv', 'r1', 'Pass', 'stable')];
  const out = compareRuns([
    null,
    'string-event',
    { kind: EV },
    [EV], // wrong length
    [EV, '2026-12-16', detail('g.csv', 'r1', 'Pass', 'stable'), 'extra'], // wrong length
    [EV, '', detail('g.csv', 'r1', 'Pass', 'stable')], // empty date
    [EV, 2026, detail('g.csv', 'r1', 'Pass', 'stable')], // non-string date
    [EV, '2026-12-16', 'Artifact: only one field'], // missing required fields
    [EV, '2026-12-16', 'Artifact: ' + B + 'Revision / run ID: r1 • Result: Pass • Observation and verification method: ok'], // empty artifact value
    [EV, '2026-12-16', 'Artifact: x • Revision: r1 • Result: Pass • Observation and verification method: ok'], // 'Revision:' is not the required label
    [EV, '2026-12-16', null], // non-string detail
    good,
  ]);
  assert.deepStrictEqual(out, [
    {
      artifact: 'good.csv',
      latest: { revision: 'r1', outcome: 'Pass', finding: 'stable', date: '2026-12-16' },
      previous: null,
    },
  ]);
}

// 10. Map keys safe for prototype-shaped artifact names.
{
  const out = compareRuns([
    [EV, '2026-12-16', detail('__proto__', 'r1', 'Pass', 'stable')],
    [EV, '2026-12-15', detail('constructor', 'r2', 'Pass', 'stable')],
  ]);
  assert.deepStrictEqual(out.map((r) => r.artifact), ['__proto__', 'constructor']);
  assert.strictEqual(Object.prototype.polluted, undefined);
  assert.strictEqual({}.polluted, undefined);
}

// 11. Empty and non-array inputs.
assert.deepStrictEqual(compareRuns([]), []);
assert.deepStrictEqual(compareRuns(null), []);
assert.deepStrictEqual(compareRuns('nope'), []);

// 12. No mutation: input untouched after the call, and mutating a returned
//     result cannot affect later calls.
{
  const events = [
    [EV, '2026-12-16', detail('bench.csv', 'r3', 'Fail', 'rerun')],
    [EV, '2026-12-15', detail('bench.csv', 'r2', 'Pass', 'stable')],
  ];
  const copy = JSON.parse(JSON.stringify(events));
  const out = compareRuns(events);
  assert.deepStrictEqual(events, copy);
  out[0].latest.revision = 'MUTATED';
  assert.strictEqual(compareRuns(events)[0].latest.revision, 'r3');
}

console.log('COMPARE_OK');