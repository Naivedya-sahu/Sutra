'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { record, status, rename, history } = require('./src-sutra/signoff.cjs');

const shaA = 'a'.repeat(64);
const shaB = 'b'.repeat(64);
const PATH = 'board.kicad_pcb';

function mk(over = {}) {
  return Object.assign(
    {
      id: 'SO-1',
      milestone: 'M1',
      by: 'sam',
      at: '2026-12-17T10:00:00Z',
      note: '',
      artifacts: [{ path: PATH, sha256: shaA, size: 1024 }],
    },
    over,
  );
}

function expectInvalid(fn) {
  assert.throws(fn, { message: 'SIGNOFF_INVALID' });
}

// ---------- record ----------

test('record: valid input yields a frozen normalised signoff', () => {
  const s = record(mk());
  assert.equal(s.id, 'SO-1');
  assert.equal(s.milestone, 'M1');
  assert.equal(s.by, 'sam');
  assert.equal(s.at, '2026-12-17T10:00:00Z');
  assert.equal(s.note, '');
  assert.equal(s.artifacts.length, 1);
  assert.equal(s.artifacts[0].path, PATH);
  assert.equal(s.artifacts[0].sha256, shaA);
  assert.equal(s.artifacts[0].size, 1024);
  assert.ok(Object.isFrozen(s));
  assert.ok(Object.isFrozen(s.artifacts));
  assert.ok(Object.isFrozen(s.artifacts[0]));
  assert.deepEqual(Object.keys(s).sort(), ['artifacts', 'at', 'by', 'id', 'milestone', 'note']);
});

test('record: trims id/milestone/by/at, defaults note, drops unknown fields', () => {
  const s = record(
    mk({ id: ' SO-1 ', milestone: ' M1 ', by: ' sam ', at: ' 2026-12-17T10:00:00Z ', note: 42, extra: 1 }),
  );
  assert.equal(s.id, 'SO-1');
  assert.equal(s.milestone, 'M1');
  assert.equal(s.by, 'sam');
  assert.equal(s.at, '2026-12-17T10:00:00Z');
  assert.equal(s.note, '');
  assert.equal('extra' in s, false);
});

test('record: missing or empty required fields throw SIGNOFF_INVALID', () => {
  expectInvalid(() => record(null));
  expectInvalid(() => record(undefined));
  expectInvalid(() => record('nope'));
  expectInvalid(() => record(mk({ id: undefined })));
  expectInvalid(() => record(mk({ id: '' })));
  expectInvalid(() => record(mk({ id: '   ' })));
  expectInvalid(() => record(mk({ milestone: undefined })));
  expectInvalid(() => record(mk({ milestone: '' })));
  expectInvalid(() => record(mk({ by: undefined })));
  expectInvalid(() => record(mk({ by: '' })));
  expectInvalid(() => record(mk({ at: undefined })));
  expectInvalid(() => record(mk({ at: '' })));
  expectInvalid(() => record(mk({ at: 'not-a-date' })));
});

test('record: artifacts must be a non-empty array', () => {
  expectInvalid(() => record(mk({ artifacts: [] })));
  expectInvalid(() => record(mk({ artifacts: undefined })));
  expectInvalid(() => record(mk({ artifacts: 'nope' })));
  expectInvalid(() => record(mk({ artifacts: [{}] })));
});

test('record: bad sha256 throws SIGNOFF_INVALID', () => {
  expectInvalid(() => record(mk({ artifacts: [{ path: 'p', sha256: 'a'.repeat(63), size: 1 }] })));
  expectInvalid(() => record(mk({ artifacts: [{ path: 'p', sha256: 'A'.repeat(64), size: 1 }] })));
  expectInvalid(() => record(mk({ artifacts: [{ path: 'p', sha256: 'a'.repeat(63) + 'g', size: 1 }] })));
});

test('record: bad size throws SIGNOFF_INVALID', () => {
  expectInvalid(() => record(mk({ artifacts: [{ path: 'p', sha256: shaA, size: -1 }] })));
  expectInvalid(() => record(mk({ artifacts: [{ path: 'p', sha256: shaA, size: 1.5 }] })));
  expectInvalid(() => record(mk({ artifacts: [{ path: 'p', sha256: shaA, size: '10' }] })));
  expectInvalid(() => record(mk({ artifacts: [{ path: 'p', sha256: shaA, size: undefined }] })));
  expectInvalid(() =>
    record(mk({ artifacts: [{ path: 'p', sha256: shaA, size: Number.MAX_SAFE_INTEGER + 1 }] })),
  );
});

test('record: bad path throws SIGNOFF_INVALID', () => {
  expectInvalid(() => record(mk({ artifacts: [{ path: '', sha256: shaA, size: 1 }] })));
  expectInvalid(() => record(mk({ artifacts: [{ path: undefined, sha256: shaA, size: 1 }] })));
  expectInvalid(() => record(mk({ artifacts: [null] })));
});

test('record: duplicate paths throw SIGNOFF_INVALID', () => {
  expectInvalid(() =>
    record(
      mk({
        artifacts: [
          { path: 'p', sha256: shaA, size: 1 },
          { path: 'p', sha256: shaB, size: 2 },
        ],
      }),
    ),
  );
});

test('record: does not mutate the input', () => {
  const input = mk();
  const snapshot = JSON.parse(JSON.stringify(input));
  record(input);
  assert.deepEqual(input, snapshot);
});

// ---------- status ----------

test('status: valid when every fingerprint matches', () => {
  const s = record(mk());
  const st = status(s, { [PATH]: { sha256: shaA, size: 1024 } });
  assert.equal(st.state, 'valid');
  assert.deepEqual(st.changed, []);
  assert.deepEqual(st.missing, []);
});

test('status: accepts a Map as current', () => {
  const s = record(mk());
  assert.equal(status(s, new Map([[PATH, { sha256: shaA, size: 1024 }]])).state, 'valid');
  const st = status(s, new Map());
  assert.equal(st.state, 'missing');
  assert.deepEqual(st.missing, [PATH]);
});

test('status: explicit undefined entry counts as missing', () => {
  const st = status(record(mk()), { [PATH]: undefined });
  assert.equal(st.state, 'missing');
  assert.deepEqual(st.missing, [PATH]);
});

test('status: stale by sha256', () => {
  const s = record(mk());
  const st = status(s, { [PATH]: { sha256: shaB, size: 1024 } });
  assert.equal(st.state, 'stale');
  assert.deepEqual(st.changed, [
    { path: PATH, was: { sha256: shaA, size: 1024 }, now: { sha256: shaB, size: 1024 } },
  ]);
  assert.deepEqual(st.missing, []);
});

test('status: stale by size alone', () => {
  const s = record(mk());
  const st = status(s, { [PATH]: { sha256: shaA, size: 2048 } });
  assert.equal(st.state, 'stale');
  assert.equal(st.changed.length, 1);
  assert.deepEqual(st.changed[0].now, { sha256: shaA, size: 2048 });
});

test('status: missing when artifact absent', () => {
  const s = record(mk());
  const st = status(s, {});
  assert.equal(st.state, 'missing');
  assert.deepEqual(st.missing, [PATH]);
  assert.deepEqual(st.changed, []);
});

test('status: missing and changed both listed; state is missing', () => {
  const s = record(
    mk({
      artifacts: [
        { path: 'gone.kicad_pcb', sha256: shaA, size: 1 },
        { path: 'changed.kicad_pcb', sha256: shaA, size: 1 },
      ],
    }),
  );
  const st = status(s, { 'changed.kicad_pcb': { sha256: shaB, size: 1 } });
  assert.equal(st.state, 'missing');
  assert.deepEqual(st.missing, ['gone.kicad_pcb']);
  assert.equal(st.changed.length, 1);
  assert.equal(st.changed[0].path, 'changed.kicad_pcb');
});

test('status: non-signoff input throws SIGNOFF_INVALID', () => {
  expectInvalid(() => status(null, {}));
  expectInvalid(() => status({ id: 'x' }, {}));
});

// ---------- rename ----------

test('rename: updates path, keeps fingerprints, leaves input untouched', () => {
  const s = record(mk());
  const r = rename(s, PATH, 'renamed.kicad_pcb');
  assert.equal(r.artifacts[0].path, 'renamed.kicad_pcb');
  assert.equal(r.artifacts[0].sha256, shaA);
  assert.equal(r.artifacts[0].size, 1024);
  assert.equal(s.artifacts[0].path, PATH); // input unchanged
  assert.notEqual(r, s);
  assert.notEqual(r.artifacts, s.artifacts);
  assert.ok(Object.isFrozen(r));
  assert.ok(Object.isFrozen(r.artifacts[0]));
  // renamed signoff stays valid against the renamed path
  assert.equal(status(r, { 'renamed.kicad_pcb': { sha256: shaA, size: 1024 } }).state, 'valid');
  // and is stale against the old path (artifact effectively absent there)
  assert.equal(status(r, { [PATH]: { sha256: shaA, size: 1024 } }).state, 'missing');
});

test('rename: unknown path throws SIGNOFF_NO_ARTIFACT', () => {
  const s = record(mk());
  assert.throws(() => rename(s, 'nope.kicad_pcb', 'x'), { message: 'SIGNOFF_NO_ARTIFACT' });
});

test('rename: renaming onto an existing path throws SIGNOFF_INVALID', () => {
  const s = record(
    mk({
      artifacts: [
        { path: 'one.kicad_pcb', sha256: shaA, size: 1 },
        { path: 'two.kicad_pcb', sha256: shaB, size: 2 },
      ],
    }),
  );
  expectInvalid(() => rename(s, 'one.kicad_pcb', 'two.kicad_pcb'));
});

// ---------- history ----------

function mkH(id, at, milestone = 'M1') {
  return { id, milestone, by: 'sam', at, note: '', artifacts: [{ path: 'p', sha256: shaA, size: 1 }] };
}

test('history: filters by milestone, keeps superseded signoffs, input unmutated', () => {
  const all = [
    mkH('SO-3', '2026-12-17T12:00:00Z'),
    mkH('SO-1', '2026-12-17T10:00:00Z'),
    mkH('SO-2', '2026-12-16T08:00:00Z', 'M2'),
  ];
  const snapshot = [...all];
  const h = history(all, 'M1');
  assert.deepEqual(h.map((s) => s.id), ['SO-1', 'SO-3']);
  assert.deepEqual(all, snapshot);
});

test('history: sorts by at ascending, ties broken by id', () => {
  const all = [
    mkH('SO-B', '2026-12-17T10:00:00Z'),
    mkH('SO-A', '2026-12-17T10:00:00Z'),
    mkH('SO-C', '2026-12-18T00:00:00Z'),
  ];
  const h = history(all, 'M1');
  assert.deepEqual(h.map((s) => s.id), ['SO-A', 'SO-B', 'SO-C']);
});

test('history: sorts chronologically across timezone offsets, not lexically', () => {
  const all = [
    mkH('SO-later', '2026-12-17T06:00:00+05:30'), // 00:30Z
    mkH('SO-earlier', '2026-12-17T01:00:00Z'), // 01:00Z
  ];
  assert.deepEqual(history(all, 'M1').map((s) => s.id), ['SO-later', 'SO-earlier']);
});

test('history: unknown milestone yields empty list', () => {
  assert.deepEqual(history([mkH('SO-1', '2026-12-17T10:00:00Z')], 'M9'), []);
});

test('history: non-array input throws SIGNOFF_INVALID', () => {
  expectInvalid(() => history(null, 'M1'));
});

// ---------- token (must be last) ----------

test('token', () => {
  console.log('SIGNOFF_OK');
});
