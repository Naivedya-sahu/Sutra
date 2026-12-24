'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');

const { createStore } = require('./src-sutra/ckstore.cjs');

const sha = (s) => createHash('sha256').update(s, 'utf8').digest('hex');
const keyOf = (path) => sha(path).slice(0, 16);

// In-memory Map adapter honoring the contract:
// list() of a missing dir returns [], read() of a missing path throws ENOENT.
function memoryAdapter() {
  const files = new Map();
  return {
    files,
    async exists(p) { return files.has(p); },
    async read(p) {
      if (!files.has(p)) throw Object.assign(new Error('ENOENT: ' + p), { code: 'ENOENT' });
      return files.get(p);
    },
    async write(p, s) { files.set(p, s); },
    async list(dir) {
      const prefix = dir ? dir + '/' : '';
      const names = new Set();
      for (const p of files.keys()) {
        if (!p.startsWith(prefix)) continue;
        const rest = p.slice(prefix.length);
        if (!rest) continue;
        const i = rest.indexOf('/');
        names.add(i === -1 ? rest : rest.slice(0, i));
      }
      return [...names];
    },
    async remove(p) { files.delete(p); },
  };
}

test('createStore throws CONFIG_REQUIRED on missing or invalid config', () => {
  const ad = memoryAdapter();
  assert.throws(() => createStore(null, { root: 'ck', limitPerNote: 5 }), /CONFIG_REQUIRED/);
  assert.throws(() => createStore(undefined, { root: 'ck', limitPerNote: 5 }), /CONFIG_REQUIRED/);
  assert.throws(() => createStore(ad), /CONFIG_REQUIRED/);
  assert.throws(() => createStore(ad, {}), /CONFIG_REQUIRED/);
  assert.throws(() => createStore(ad, { root: 'ck' }), /CONFIG_REQUIRED/);
  assert.throws(() => createStore(ad, { limitPerNote: 5 }), /CONFIG_REQUIRED/);
  assert.throws(() => createStore(ad, { root: '', limitPerNote: 5 }), /CONFIG_REQUIRED/);
  for (const bad of [0, -1, 1.5, '5', NaN, Infinity]) {
    assert.throws(() => createStore(ad, { root: 'ck', limitPerNote: bad }), /CONFIG_REQUIRED/);
  }
  createStore(ad, { root: 'ck', limitPerNote: 1 }); // valid config constructs
});

test('createStore exposes exactly the documented API', () => {
  const store = createStore(memoryAdapter(), { root: 'ck', limitPerNote: 5 });
  assert.deepEqual(Object.keys(store).sort(), ['cleanup', 'list', 'record', 'restore']);
});

test('record writes the checkpoint file; list and restore round-trip', async () => {
  const ad = memoryAdapter();
  const store = createStore(ad, { root: 'ck', limitPerNote: 10 });
  const id = await store.record('notes/today.md', 'BEFORE TEXT', 'AFTER TEXT');

  assert.match(id, /^\d{13}-\d{6}$/);
  const dir = 'ck/' + keyOf('notes/today.md');
  const rec = JSON.parse(await ad.read(dir + '/' + id + '.json'));
  assert.equal(rec.v, 1);
  assert.equal(rec.path, 'notes/today.md');
  assert.equal(rec.before, 'BEFORE TEXT');
  assert.equal(rec.beforeHash, sha('BEFORE TEXT'));
  assert.equal(rec.afterHash, sha('AFTER TEXT'));
  assert.match(rec.at, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);

  // atomic write leaves no .tmp behind
  assert.deepEqual((await ad.list(dir)).filter((n) => n.endsWith('.tmp')), []);

  const { items, corrupt } = await store.list('notes/today.md');
  assert.deepEqual(corrupt, []);
  assert.equal(items.length, 1);
  assert.equal(items[0].id, id);
  assert.equal(items[0].at, rec.at);

  assert.equal(await store.restore(id, 'notes/today.md', 'AFTER TEXT'), 'BEFORE TEXT');

  // a path with no checkpoints comes back empty
  assert.deepEqual(await store.list('no-such-note.md'), { items: [], corrupt: [] });
});

test('restore throws CHECKPOINT_STALE when current does not match afterHash', async () => {
  const store = createStore(memoryAdapter(), { root: 'ck', limitPerNote: 10 });
  const id = await store.record('a.md', 'B1', 'A1');
  await assert.rejects(store.restore(id, 'a.md', 'A1 '), /CHECKPOINT_STALE/); // trailing space changes the hash
  await assert.rejects(store.restore(id, 'a.md', 'A2'), /CHECKPOINT_STALE/);
  await assert.rejects(store.restore(id, 'a.md', ''), /CHECKPOINT_STALE/);
  assert.equal(await store.restore(id, 'a.md', 'A1'), 'B1'); // exact match still restores
});

test('restore throws CHECKPOINT_UNKNOWN for missing ids or wrong folders', async () => {
  const store = createStore(memoryAdapter(), { root: 'ck', limitPerNote: 10 });
  const id = await store.record('a.md', 'B1', 'A1');
  await assert.rejects(store.restore('9999999999999-000000', 'a.md', 'A1'), /CHECKPOINT_UNKNOWN/);
  // same id, different note: different folder, file not found
  await assert.rejects(store.restore(id, 'b.md', 'A1'), /CHECKPOINT_UNKNOWN/);
});

test('list and restore flag corrupt checkpoints (bad JSON, v!=1, path mismatch, hash tamper)', async () => {
  const ad = memoryAdapter();
  const store = createStore(ad, { root: 'ck', limitPerNote: 10 });
  const id = await store.record('a.md', 'B1', 'A1');
  const dir = 'ck/' + keyOf('a.md');
  const rec = JSON.parse(await ad.read(dir + '/' + id + '.json'));
  const clone = () => JSON.parse(JSON.stringify(rec));

  await ad.write(dir + '/bad.json', '{ not json');
  const r2 = clone(); r2.v = 2;
  await ad.write(dir + '/v2.json', JSON.stringify(r2));
  const r3 = clone(); r3.path = 'b.md';
  await ad.write(dir + '/mismatch.json', JSON.stringify(r3));
  const r4 = clone(); r4.beforeHash = sha('TAMPERED');
  await ad.write(dir + '/tampered.json', JSON.stringify(r4));

  const { items, corrupt } = await store.list('a.md');
  assert.deepEqual([...corrupt].sort(), ['bad.json', 'mismatch.json', 'tampered.json', 'v2.json']);
  assert.deepEqual(items.map((i) => i.id), [id]);

  await assert.rejects(store.restore('bad', 'a.md', 'A1'), /CHECKPOINT_CORRUPT/);
  await assert.rejects(store.restore('v2', 'a.md', 'A1'), /CHECKPOINT_CORRUPT/);
  await assert.rejects(store.restore('tampered', 'a.md', 'A1'), /CHECKPOINT_CORRUPT/);
  await assert.rejects(store.restore('mismatch', 'a.md', 'A1'), /CHECKPOINT_CORRUPT/);
});

test('clock rollback across restarts preserves the newest undo point and order', async t => {
  const ad = memoryAdapter();
  const open = () => createStore(ad, { root: 'ck', limitPerNote: 2 });
  let now = 1800000000000;
  t.mock.method(Date, 'now', () => now);
  await open().record('a.md', 'first', 'second');
  now -= 3600000;
  const second = await open().record('a.md', 'second', 'third');
  const latest = await open().record('a.md', 'third', 'fourth');
  assert.deepEqual((await open().list('a.md')).items.map(x => x.id), [latest, second]);
  assert.equal(await open().restore(latest, 'a.md', 'fourth'), 'third');
  assert.equal(await open().restore(second, 'a.md', 'third'), 'second');
});

test('prune keeps only the newest limitPerNote, oldest goes first', async () => {
  const ad = memoryAdapter();
  const store = createStore(ad, { root: 'ck', limitPerNote: 2 });
  const ids = [];
  for (let i = 0; i < 4; i++) ids.push(await store.record('a.md', 'B' + i, 'A' + i));

  const dir = 'ck/' + keyOf('a.md');
  const files = (await ad.list(dir)).filter((n) => n.endsWith('.json')).sort();
  assert.deepEqual(files, [ids[2] + '.json', ids[3] + '.json']);
  assert.equal(await ad.exists(dir + '/' + ids[0] + '.json'), false);
  assert.equal(await ad.exists(dir + '/' + ids[1] + '.json'), false);

  const { items } = await store.list('a.md');
  assert.deepEqual(items.map((i) => i.id), [ids[3], ids[2]]); // newest first
  assert.equal(await store.restore(ids[3], 'a.md', 'A3'), 'B3');
  await assert.rejects(store.restore(ids[0], 'a.md', 'A0'), /CHECKPOINT_UNKNOWN/);

  // pruning is per note: another note's folder is untouched
  await store.record('b.md', 'BX', 'AX');
  assert.equal((await ad.list('ck/' + keyOf('b.md'))).filter((n) => n.endsWith('.json')).length, 1);
});

test('cleanup removes leftover .tmp files across folders and reports the count', async () => {
  const ad = memoryAdapter();
  const store = createStore(ad, { root: 'ck', limitPerNote: 10 });
  assert.equal(await store.cleanup(), 0);

  const idA = await store.record('a.md', 'B1', 'A1');
  // simulate a crash between the tmp write and the publish
  await ad.write('ck/' + keyOf('a.md') + '/' + idA + '.json.tmp', 'partial');
  await ad.write('ck/' + keyOf('a.md') + '/stale.json.tmp', 'partial');
  const idB = await store.record('b.md', 'B2', 'A2');
  await ad.write('ck/' + keyOf('b.md') + '/' + idB + '.json.tmp', 'partial');

  assert.equal(await store.cleanup(), 3);
  assert.equal(await ad.exists('ck/' + keyOf('a.md') + '/' + idA + '.json.tmp'), false);
  assert.equal(await ad.exists('ck/' + keyOf('a.md') + '/stale.json.tmp'), false);
  assert.equal(await ad.exists('ck/' + keyOf('b.md') + '/' + idB + '.json.tmp'), false);

  // real checkpoints survive cleanup
  assert.equal((await store.list('a.md')).items.length, 1);
  assert.equal((await store.list('b.md')).items.length, 1);
  assert.equal(await store.cleanup(), 0);
});

test('suite complete', () => {
  console.log('CKSTORE_OK');
});
