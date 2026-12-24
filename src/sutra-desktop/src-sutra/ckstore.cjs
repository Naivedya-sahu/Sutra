'use strict';

// Sutra Q5: persistent recovery checkpoints for Markdown writes.
// All storage goes through an injected adapter; no fs, no Obsidian imports.
//
// adapter = { exists(p), read(p)->string, write(p,s), list(dir)->[names], remove(p) } (all async)
//   - paths are vault-relative, separator '/'
//   - list() of a missing directory must return []
//   - write() must create parent directories as needed (vault writes do)
const { createHash } = require('node:crypto');

const VERSION = 1;

const sha256 = (text) => createHash('sha256').update(text, 'utf8').digest('hex');
const folderKey = (path) => sha256(path).slice(0, 16);

// A checkpoint record is valid only when v===1, it belongs to the queried path,
// and the stored `before` hash matches the stored `before` text.
function validRecord(rec, path) {
  return (
    rec !== null && typeof rec === 'object' &&
    rec.v === VERSION &&
    rec.path === path &&
    typeof rec.before === 'string' &&
    typeof rec.beforeHash === 'string' &&
    sha256(rec.before) === rec.beforeHash
  );
}

function createStore(adapter, options) {
  if (!adapter) throw Error('CONFIG_REQUIRED');
  const { root, limitPerNote } = options || {};
  if (typeof root !== 'string' || root === '') throw Error('CONFIG_REQUIRED');
  if (!Number.isInteger(limitPerNote) || limitPerNote < 1) throw Error('CONFIG_REQUIRED');

  let lastTick = 0;

  const folder = (path) => root + '/' + folderKey(path);
  const jsonFile = (dir, id) => dir + '/' + id + '.json';

  async function record(path, before, after, commit) {
    const dir = folder(path);
    // Keep IDs ordered across restarts and clock corrections. `at` remains wall time.
    const prior = (await adapter.list(dir)).filter(n => /^\d{13}-\d{6}\.json(?:\.tmp)?$/.test(n)).sort().at(-1);
    const tick = Math.max(Date.now(), lastTick + 1, prior ? Number(prior.slice(0, 13)) + 1 : 0);
    if (tick > 9999999999999) throw Error('CHECKPOINT_ID_EXHAUSTED');
    lastTick = tick;
    const id = String(tick).padStart(13, '0') + '-000000';
    const file = jsonFile(dir, id);
    const payload = JSON.stringify({
      v: VERSION,
      path,
      at: new Date().toISOString(),
      beforeHash: sha256(before),
      afterHash: sha256(after),
      before,
    });
    // Atomic intent: stage to .tmp, publish, then drop the staging file.
    // A crash in between leaves a .tmp behind; cleanup() reclaims those.
    await adapter.write(file + '.tmp', payload);
    if(await adapter.read(file+'.tmp')!==payload)throw Error('CHECKPOINT_STAGE_FAILED');
    if(commit){
      try{await commit()}catch(err){await adapter.remove(file+'.tmp');throw err}
    }
    await adapter.write(file, payload);
    if(await adapter.read(file)!==payload)throw Error('CHECKPOINT_WRITE_FAILED');
    await adapter.remove(file + '.tmp');
    // Keep only the newest limitPerNote checkpoints per note; ids sort lexicographically.
    const ids = (await adapter.list(dir)).filter(n=>/^\d{13}-\d{6}\.json$/.test(n)).sort();
    while (ids.length > limitPerNote) {
      await adapter.remove(dir + '/' + ids.shift()); // list names already carry .json
    }
    return id;
  }

  async function list(path) {
    const dir = folder(path);
    const items = [];
    const corrupt = [];
    for (const name of await adapter.list(dir)) {
      if (!name.endsWith('.json')) continue; // .tmp leftovers belong to cleanup()
      let rec = null;
      try {
        rec = JSON.parse(await adapter.read(dir + '/' + name)); // list names already carry .json
      } catch {
        corrupt.push(name);
        continue;
      }
      if (!validRecord(rec, path)) {
        corrupt.push(name);
        continue;
      }
      items.push({ id: name.slice(0, -'.json'.length), at: rec.at });
    }
    items.sort((a, b) => (a.id < b.id ? 1 : a.id > b.id ? -1 : 0)); // newest first
    return { items, corrupt };
  }

  async function restore(id, path, current) {
    if(!/^[\w-]+$/.test(id))throw Error('CHECKPOINT_UNKNOWN');
    const file = jsonFile(folder(path), id);
    if (!(await adapter.exists(file))) throw Error('CHECKPOINT_UNKNOWN');
    let rec = null;
    try {
      rec = JSON.parse(await adapter.read(file));
    } catch {
      throw Error('CHECKPOINT_CORRUPT');
    }
    if (!validRecord(rec, path)) throw Error('CHECKPOINT_CORRUPT');
    if (sha256(current) !== rec.afterHash) throw Error('CHECKPOINT_STALE');
    return rec.before;
  }

  async function cleanup() {
    let removed = 0;
    for (const dir of await adapter.list(root)) {
      for (const name of await adapter.list(root + '/' + dir)) {
        if (!name.endsWith('.tmp')) continue;
        await adapter.remove(root + '/' + dir + '/' + name);
        removed += 1;
      }
    }
    return removed;
  }

  return { record, list, restore, cleanup };
}

module.exports = { createStore };
