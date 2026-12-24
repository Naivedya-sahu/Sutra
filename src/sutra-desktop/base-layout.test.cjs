'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const { layout, saveLayout } = require('./src-sutra/layout.cjs');

// ---- layout ----

test('layout returns only valid boolean keys, new plain object', () => {
  const ui = {
    leftClosed: true,
    rightClosed: false,
    leftCompactClosed: true,
    rightCompactClosed: false,
    editor: { open: true },
    notes: 'hello',
    leftWidth: 200,
    rightWidth: 300,
  };
  const out = layout(ui);
  assert.equal(Object.getPrototypeOf(out), Object.prototype);
  assert.deepEqual(Object.keys(out).sort(), [
    'leftClosed',
    'leftCompactClosed',
    'leftWidth',
    'rightClosed',
    'rightCompactClosed',
    'rightWidth',
  ]);
  assert.equal(out.leftClosed, true);
  assert.equal(out.rightClosed, false, 'exact false retained');
});

test('layout ignores inherited properties', () => {
  const proto = { leftClosed: true, rightClosed: true };
  const ui = Object.create(proto);
  ui.rightCompactClosed = false;
  const out = layout(ui);
  assert.ok(!('leftClosed' in out), 'inherited boolean ignored');
  assert.ok(!('rightClosed' in out), 'inherited boolean ignored');
  assert.equal(out.rightCompactClosed, false);
});

test('layout ignores non-boolean and malformed values', () => {
  const out = layout({
    leftClosed: 'true',
    rightClosed: 0,
    leftCompactClosed: null,
    rightCompactClosed: [],
    leftWidth: '200',
    rightWidth: 200.5,
  });
  assert.deepEqual(out, {});
});

test('layout ignores width out of bounds or non-integer', () => {
  const out = layout({ leftWidth: 179, rightWidth: 481 });
  assert.deepEqual(out, {});
  assert.equal(layout({ leftWidth: 180 }).leftWidth, 180);
  assert.equal(layout({ rightWidth: 480 }).rightWidth, 480);
  assert.ok(!('leftWidth' in layout({ leftWidth: 180.5 })));
  assert.ok(!('leftWidth' in layout({ leftWidth: NaN })));
});

test('layout handles missing/malformed input', () => {
  for (const bad of [undefined, null, 42, 'str', [], function () {}]) {
    const out = layout(bad);
    assert.deepEqual(out, {});
    assert.equal(Object.getPrototypeOf(out), Object.prototype);
  }
});

test('layout does not mutate input', () => {
  const ui = { leftClosed: true, leftWidth: 200, notes: 'x' };
  const snapshot = JSON.stringify(ui);
  layout(ui);
  assert.equal(JSON.stringify(ui), snapshot);
});

// ---- saveLayout ----

test('saveLayout recovers from missing list', () => {
  const out = saveLayout(undefined, 'Preset One', { leftClosed: true });
  assert.ok(Array.isArray(out));
  assert.deepEqual(out, [{ name: 'Preset One', state: layout({ leftClosed: true }) }]);
  const out2 = saveLayout(null, 'Preset One', {});
  assert.deepEqual(out2, [{ name: 'Preset One', state: {} }]);
});

test('saveLayout preserves and normalizes valid prior entries, no editor state or notes', () => {
  const list = [
    { name: 'A', state: { leftClosed: true, editor: { file: 'x' }, notes: 'memo' } },
    { name: 'B', state: { rightClosed: false } },
  ];
  const out = saveLayout(list, 'C', { rightCompactClosed: true });
  assert.equal(out.length, 3);
  assert.deepEqual(out[0], { name: 'A', state: { leftClosed: true } });
  assert.deepEqual(out[1], { name: 'B', state: { rightClosed: false } });
  assert.deepEqual(out[2], { name: 'C', state: { rightCompactClosed: true } });
  assert.equal(out[0].state.notes, undefined);
  assert.equal(out[0].state.editor, undefined);
  // exact false retained
  assert.equal(out[1].state.rightClosed, false);
});

test('saveLayout trims new preset name', () => {
  const out = saveLayout([], '  Trimmed  ', {});
  assert.equal(out[0].name, 'Trimmed');
});

test('saveLayout rejects duplicate names case-insensitively', () => {
  const out = saveLayout([{ name: 'Morning', state: {} }], 'MORNING', {});
  assert.equal(out, null);
  const out2 = saveLayout([{ name: 'Morning ' }, ], '  morning ', {});
  assert.equal(out2, null);
});

test('saveLayout rejects blank, oversized, control-char, non-string names', () => {
  assert.equal(saveLayout([], '', {}), null);
  assert.equal(saveLayout([], '   ', {}), null);
  assert.equal(saveLayout([], 'x'.repeat(41), {}), null);
  assert.equal(saveLayout([], 'x'.repeat(40), {})[0].name.length, 40);
  assert.equal(saveLayout([], 'a\u0000b', {}), null);
  assert.equal(saveLayout([], 'a\u001Fb', {}), null);
  assert.equal(saveLayout([], 'a\u007Fb', {}), null);
  assert.equal(saveLayout([], 42, {}), null);
  assert.equal(saveLayout([], null, {}), null);
  assert.equal(saveLayout([], undefined, {}), null);
});

test('saveLayout rejects overflow beyond 12 entries', () => {
  const list = [];
  for (let i = 0; i < 12; i++) list.push({ name: 'P' + i, state: {} });
  assert.equal(saveLayout(list, 'Extra', {}), null);
  list.pop();
  const out = saveLayout(list, 'Extra', {});
  assert.ok(Array.isArray(out));
  assert.equal(out.length, 12);
  assert.equal(out[11].name, 'Extra');
});

test('saveLayout does not mutate inputs', () => {
  const list = [{ name: 'A', state: { leftClosed: true, notes: 'keep-me' } }];
  const ui = { leftClosed: false };
  const snapList = JSON.stringify(list);
  const snapUi = JSON.stringify(ui);
  const out = saveLayout(list, 'B', ui);
  assert.equal(JSON.stringify(list), snapList);
  assert.equal(JSON.stringify(ui), snapUi);
  assert.equal(list.length, 1);
  assert.equal(out[1].state.leftClosed, false);
  // prior entries are fresh objects
  assert.notEqual(out[0].state, list[0].state);
  assert.notEqual(out[0], list[0]);
});

test('saveLayout result entries are plain objects with only name/state', () => {
  const out = saveLayout([{ name: 'A', state: {} }], 'B', {});
  for (const e of out) {
    assert.equal(Object.getPrototypeOf(e), Object.prototype);
    assert.deepEqual(Object.keys(e), ['name', 'state']);
  }
});

test('PRESETS_OK', () => {
  console.log('PRESETS_OK');
});