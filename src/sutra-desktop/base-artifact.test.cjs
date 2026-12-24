'use strict';
/**
 * tests/sutra/workday/artifact.test.cjs — G9 fingerprint tests (node:test,
 * node:assert/strict). Uses the Node File global with synthetic bytes:
 * a known SHA-256 for 'abc' plus altered-data variants, and every error
 * case of src/sutra/artifact.cjs. Prints HASH_OK when the known-digest
 * check passes.
 */

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');

const { fingerprint } = require('./src-sutra/artifact.cjs');

const FileImpl = globalThis.File;
assert.ok(typeof FileImpl === 'function', 'Node File global must exist');

// FIPS 180-2 example: SHA-256 of the exact bytes "abc".
const ABC_SHA256 = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function fileOf(name, bytes) {
  return new FileImpl([bytes], name);
}

function mockFile({ name, size, stream }) {
  return { name, size, stream };
}

function emptyStream() {
  return new ReadableStream({ start(c) { c.close(); } });
}

// ---------------------------------------------------------------------------
// Happy path: known SHA-256
// ---------------------------------------------------------------------------

test('fingerprints synthetic File "abc" against the known SHA-256', async () => {
  const result = await fingerprint(fileOf('sim.asc', 'abc'));
  assert.deepStrictEqual(result, {
    name: 'sim.asc',
    size: 3,
    sha256: ABC_SHA256,
    kind: 'LTspice',
  });
  assert.deepStrictEqual(
    Object.keys(result).sort(),
    ['kind', 'name', 'sha256', 'size'],
  );
  assert.match(result.sha256, /^[0-9a-f]{64}$/);
  console.log('HASH_OK');
});

test('altered data changes the digest (abc vs abd vs abcX)', async () => {
  const original = await fingerprint(fileOf('sim.asc', 'abc'));
  const lastByte = await fingerprint(fileOf('sim.asc', 'abd'));
  const appended = await fingerprint(fileOf('sim.asc', 'abcX'));

  assert.notStrictEqual(lastByte.sha256, original.sha256);
  assert.notStrictEqual(appended.sha256, original.sha256);
  assert.strictEqual(lastByte.sha256, sha256('abd'));
  assert.strictEqual(appended.sha256, sha256('abcX'));
});

test('streams a 1 MiB file chunk-by-chunk and matches whole-buffer digest', async () => {
  const size = 1 << 20;
  const data = new Uint8Array(size);
  for (let i = 0; i < size; i += 1) data[i] = (i * 7) & 0xff;
  const result = await fingerprint(fileOf('fw.bin', data));
  assert.strictEqual(result.kind, 'Firmware');
  assert.strictEqual(result.size, size);
  assert.strictEqual(result.sha256, sha256(data));
});

// ---------------------------------------------------------------------------
// Extension -> kind mapping
// ---------------------------------------------------------------------------

const KIND_TABLE = [
  ['kicad_pcb', 'KiCad'],
  ['kicad_sch', 'KiCad'],
  ['asc', 'LTspice'],
  ['raw', 'LTspice'],
  ['net', 'LTspice'],
  ['bin', 'Firmware'],
  ['hex', 'Firmware'],
  ['elf', 'Firmware'],
  ['csv', 'Measurement'],
  ['tsv', 'Measurement'],
  ['log', 'Measurement'],
  ['step', 'CAD'],
  ['stp', 'CAD'],
];

test('maps every supported extension to its kind, case-insensitively', async () => {
  for (const [ext, kind] of KIND_TABLE) {
    const lower = await fingerprint(fileOf(`sample.${ext}`, 'x'));
    assert.strictEqual(lower.kind, kind, ext);

    const upper = await fingerprint(fileOf(`SAMPLE.${ext.toUpperCase()}`, 'x'));
    assert.strictEqual(upper.kind, kind, ext);

    const mixed = await fingerprint(fileOf(`Sample.${ext[0].toUpperCase()}${ext.slice(1)}`, 'x'));
    assert.strictEqual(mixed.kind, kind, ext);
  }
});

// ---------------------------------------------------------------------------
// Unsupported extensions
// ---------------------------------------------------------------------------

for (const name of ['notes.txt', 'Makefile', 'board.kicad_pcb.bak', 'data.json', 'photo.PNG']) {
  test(`rejects unsupported extension: ${name}`, async () => {
    await assert.rejects(
      () => fingerprint(fileOf(name, 'x')),
      (err) => err instanceof Error && err.code === 'ARTIFACT_KIND_UNSUPPORTED',
    );
  });
}

// ---------------------------------------------------------------------------
// Name validation: separators and control characters
// ---------------------------------------------------------------------------

const BAD_NAMES = [
  'dir/nested.asc',
  'dir\\nested.asc',
  'a\u0000b.asc',
  'a\u001Fb.asc',
  'a\u007Fb.asc',
  'a\nb.asc',
  'a\tb.asc',
  'a\rb.asc',
];

for (const name of BAD_NAMES) {
  test(`rejects name with separator or control character: ${JSON.stringify(name)}`, async () => {
    await assert.rejects(
      () => fingerprint(fileOf(name, 'x')),
      (err) => err instanceof TypeError && err.code === 'ARTIFACT_NAME_INVALID',
    );
  });
}

test('rejects empty name', async () => {
  await assert.rejects(
    () => fingerprint(fileOf('', 'x')),
    (err) => err instanceof TypeError && err.code === 'ARTIFACT_NAME_INVALID',
  );
});

test('rejects non-string name', async () => {
  await assert.rejects(
    () => fingerprint(mockFile({ name: 42, size: 3, stream: emptyStream })),
    (err) => err instanceof TypeError && err.code === 'ARTIFACT_NAME_INVALID',
  );
});

// ---------------------------------------------------------------------------
// Empty artifact
// ---------------------------------------------------------------------------

test('rejects empty file (zero size)', async () => {
  await assert.rejects(
    () => fingerprint(fileOf('empty.asc', new Uint8Array(0))),
    (err) => err instanceof Error && err.code === 'ARTIFACT_EMPTY',
  );
});

// ---------------------------------------------------------------------------
// Invalid sizes
// ---------------------------------------------------------------------------

for (const size of [-1, 1.5, NaN, Infinity, '3', null, undefined, 3n]) {
  test(`rejects invalid size: ${String(size)}`, async () => {
    const expectedType = typeof size === 'number' ? RangeError : TypeError;
    await assert.rejects(
      () => fingerprint(mockFile({ name: 'a.asc', size, stream: emptyStream })),
      (err) => err instanceof expectedType && err.code === 'ARTIFACT_SIZE_INVALID',
    );
  });
}

// ---------------------------------------------------------------------------
// Size mismatch: truncated / overlong
// ---------------------------------------------------------------------------

test('rejects truncated stream (fewer bytes than declared size)', async () => {
  await assert.rejects(
    () =>
      fingerprint(
        mockFile({
          name: 'cut.asc',
          size: 10,
          stream: () =>
            new ReadableStream({
              start(c) {
                c.enqueue(new Uint8Array([97, 98, 99]));
                c.close();
              },
            }),
        }),
      ),
    (err) => err instanceof Error && err.code === 'ARTIFACT_TRUNCATED',
  );
});

test('rejects overlong stream (more bytes than declared size)', async () => {
  await assert.rejects(
    () =>
      fingerprint(
        mockFile({
          name: 'long.asc',
          size: 2,
          stream: () =>
            new ReadableStream({
              start(c) {
                c.enqueue(new Uint8Array([97, 98, 99]));
                c.close();
              },
            }),
        }),
      ),
    (err) => err instanceof Error && err.code === 'ARTIFACT_TOO_LONG',
  );
});

test('rejects a single oversized chunk mid-stream', async () => {
  await assert.rejects(
    () =>
      fingerprint(
        mockFile({
          name: 'mid.asc',
          size: 3,
          stream: () =>
            new ReadableStream({
              start(c) {
                c.enqueue(new Uint8Array([1, 2, 3, 4, 5]));
                c.close();
              },
            }),
        }),
      ),
    (err) => err instanceof Error && err.code === 'ARTIFACT_TOO_LONG',
  );
});

// ---------------------------------------------------------------------------
// Stream errors propagate unchanged
// ---------------------------------------------------------------------------

test('propagates stream errors unchanged', async () => {
  const boom = new Error('boom-sentinel');
  await assert.rejects(
    () =>
      fingerprint(
        mockFile({
          name: 'err.asc',
          size: 5,
          stream: () => new ReadableStream({ start(c) { c.error(boom); } }),
        }),
      ),
    (err) => err === boom,
  );
});

test('propagates errors raised mid-stream after partial chunks', async () => {
  const boom = new Error('mid-stream-sentinel');
  await assert.rejects(
    () =>
      fingerprint(
        mockFile({
          name: 'mid.asc',
          size: 100,
          stream: () =>
            new ReadableStream({
              start(c) { c.enqueue(new Uint8Array([1, 2, 3])); },
              pull(c) { c.error(boom); },
            }),
        }),
      ),
    (err) => err === boom,
  );
});

test('rejects stream() that is not a function', async () => {
  await assert.rejects(
    () => fingerprint({ name: 'a.asc', size: 3 }),
    (err) => err instanceof TypeError && err.code === 'ARTIFACT_INVALID_FILE',
  );
});

test('rejects non-async-iterable stream()', async () => {
  await assert.rejects(
    () => fingerprint(mockFile({ name: 'a.asc', size: 3, stream: () => ({}) })),
    (err) => err instanceof TypeError,
  );
});

test('rejects non-Uint8Array stream chunks', async () => {
  await assert.rejects(
    () =>
      fingerprint(
        mockFile({
          name: 'bad.asc',
          size: 3,
          stream: () =>
            new ReadableStream({
              start(c) { c.enqueue('abc'); c.close(); },
            }),
        }),
      ),
    (err) =>
      err instanceof TypeError && err.code === 'ARTIFACT_STREAM_CHUNK_INVALID',
  );
});

// ---------------------------------------------------------------------------
// Invalid inputs
// ---------------------------------------------------------------------------

for (const bad of [null, undefined, 'x', 42]) {
  test(`rejects non-object input: ${String(bad)}`, async () => {
    await assert.rejects(
      () => fingerprint(bad),
      (err) => err instanceof TypeError && err.code === 'ARTIFACT_INVALID_FILE',
    );
  });
}