'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {build, check, chain, rename} = require('./src-sutra/trace.cjs');

const ORDER = ['paper', 'claim', 'hypothesis', 'simulation', 'prototype', 'measurement', 'decision', 'report'];

test('full 8-step chain resolves and reports clean', () => {
  const notes = [
    {path: 'P.md', kind: 'paper', derivesFrom: []},
    {path: 'C.md', kind: 'claim', derivesFrom: ['[[P]]']},         // link without .md
    {path: 'H.md', kind: 'hypothesis', derivesFrom: ['[[C.md]]']}, // link with .md
    {path: 'S.md', kind: 'simulation', derivesFrom: ['[[H]]']},
    {path: 'PR.md', kind: 'prototype', derivesFrom: ['[[S]]']},
    {path: 'M.md', kind: 'measurement', derivesFrom: ['[[PR]]']},
    {path: 'D.md', kind: 'decision', derivesFrom: ['[[M]]']},
    {path: 'R.md', kind: 'report', derivesFrom: ['[[D]]']},
  ];
  const g = build(notes);
  const res = check(g, ORDER);
  assert.deepStrictEqual(res.broken, []);
  assert.deepStrictEqual(res.ambiguous, []);
  assert.deepStrictEqual(res.cycles, []);
  assert.deepStrictEqual(res.backwards, []);
  assert.deepStrictEqual(chain(g, 'R.md'),
    ['D.md', 'M.md', 'PR.md', 'S.md', 'H.md', 'C.md', 'P.md']);
  assert.deepStrictEqual(chain(g, 'P.md'), []); // root: no upstream
});

test('broken link is recorded, not resolved', () => {
  const g = build([{path: 'A.md', kind: 'claim', derivesFrom: ['[[Nowhere]]']}]);
  const res = check(g, ORDER);
  assert.deepStrictEqual(res.broken, [{from: 'A.md', link: '[[Nowhere]]'}]);
  assert.deepStrictEqual(res.ambiguous, []);
  assert.deepStrictEqual(res.cycles, []);
  assert.deepStrictEqual(chain(g, 'A.md'), []);
});

test('ambiguous basename is recorded; unique basename resolves', () => {
  const notes = [
    {path: 'x/Note.md', kind: 'claim', derivesFrom: ['[[Note]]', '[[Solo]]', '[[y/Note]]']},
    {path: 'y/Note.md', kind: 'paper', derivesFrom: []},
    {path: 'z/Solo.md', kind: 'paper', derivesFrom: []},
  ];
  const g = build(notes);
  const res = check(g, ORDER);
  assert.deepStrictEqual(res.ambiguous, [
    {from: 'x/Note.md', link: '[[Note]]', candidates: ['x/Note.md', 'y/Note.md']},
  ]);
  assert.deepStrictEqual(res.broken, []);
  // [[Solo]] -> unique basename z/Solo.md; [[y/Note]] -> exact path
  assert.deepStrictEqual(chain(g, 'x/Note.md'), ['z/Solo.md', 'y/Note.md']);
});

test('2-node cycle reported once, rotated to lexicographic min; chain stops at cycle', () => {
  const g = build([
    {path: 'b', kind: 'claim', derivesFrom: ['[[a]]']},
    {path: 'a', kind: 'claim', derivesFrom: ['[[b]]']},
  ]);
  const res = check(g, ORDER);
  assert.deepStrictEqual(res.cycles, [['a', 'b']]);
  assert.deepStrictEqual(chain(g, 'a'), ['b']);
});

test('3-node cycle reported once', () => {
  const g = build([
    {path: 'c', kind: 'claim', derivesFrom: ['[[a]]']},
    {path: 'a', kind: 'claim', derivesFrom: ['[[b]]']},
    {path: 'b', kind: 'claim', derivesFrom: ['[[c]]']},
  ]);
  const res = check(g, ORDER);
  assert.deepStrictEqual(res.cycles, [['a', 'b', 'c']]);
  assert.deepStrictEqual(chain(g, 'a'), ['b', 'c']);
});

test('backwards edge: target kind later in order than source kind', () => {
  const g = build([
    {path: 'P.md', kind: 'paper', derivesFrom: []},
    {path: 'C.md', kind: 'claim', derivesFrom: ['[[P.md]]']},       // forward
    {path: 'M.md', kind: 'measurement', derivesFrom: []},
    {path: 'S.md', kind: 'simulation', derivesFrom: ['[[M.md]]']},  // backwards
  ]);
  const res = check(g, ORDER);
  assert.deepStrictEqual(res.backwards, [{from: 'S.md', to: 'M.md'}]);
  assert.deepStrictEqual(res.broken, []);
});

test('rename rewrites links resolving to oldPath; untouched stay byte-identical', () => {
  const notes = [
    {path: 'n1.md', kind: 'paper', derivesFrom: []},
    {path: 'n2.md', kind: 'claim', derivesFrom: ['[[notes/old]]', '[[notes/other.md]]']},
    {path: 'n3.md', kind: 'report', derivesFrom: ['[[notes/old.md]]']},
    {path: 'n4.md', kind: 'simulation', derivesFrom: ['[[old]]']},   // unique basename
    {path: 'n5.md', kind: 'decision', derivesFrom: ['[[notes/gone.md]]']}, // broken: untouched
    {path: 'notes/old.md', kind: 'paper', derivesFrom: []},
    {path: 'notes/other.md', kind: 'claim', derivesFrom: []},
  ];
  const before = structuredClone(notes);
  const out = rename(notes, 'notes/old.md', 'new/renamed.md');
  assert.notStrictEqual(out, notes);
  // untouched neighbour stays byte-identical (keeps its .md)
  assert.deepStrictEqual(out[1].derivesFrom, ['[[new/renamed]]', '[[notes/other.md]]']);
  assert.deepStrictEqual(out[2].derivesFrom, ['[[new/renamed]]']);
  assert.deepStrictEqual(out[3].derivesFrom, ['[[new/renamed]]']);
  assert.deepStrictEqual(out[0].derivesFrom, []);
  assert.deepStrictEqual(out[4].derivesFrom, ['[[notes/gone.md]]']);
  // source array and notes are not mutated
  assert.deepStrictEqual(notes, before);
});

test('missing order throws ORDER_REQUIRED', () => {
  const g = build([{path: 'A.md', kind: 'claim', derivesFrom: []}]);
  assert.throws(() => check(g), /ORDER_REQUIRED/);
  assert.throws(() => check(g, null), /ORDER_REQUIRED/);
});

test('token', () => {
  console.log('TRACE_OK');
});
