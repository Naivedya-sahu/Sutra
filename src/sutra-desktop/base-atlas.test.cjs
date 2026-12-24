'use strict';

const assert = require('assert');
const { atlas } = require('./src-sutra/atlas.cjs');

const rec = (path, fm = {}) => ({ path, title: path, fm });
const byPath = (rows) => Object.fromEntries(rows.map((r) => [r.path, r]));

// --- boundaries ---
assert.deepStrictEqual(atlas([], {}), []);
assert.deepStrictEqual(atlas(null, null), []);
assert.deepStrictEqual(atlas([rec('solo.md')], undefined), [
  { path: 'solo.md', title: 'solo.md', fm: {}, neighbors: [], duplicates: [], dateKind: 'unknown', date: '' },
]);
const noFm = atlas([{ path: 'x.md', title: 'x' }], {});
assert.strictEqual(noFm[0].dateKind, 'unknown');
assert.deepStrictEqual(noFm[0].duplicates, []);
assert.deepStrictEqual(noFm[0].neighbors, []);

// records are copied, inputs not mutated
const orig = rec('a.md', { doi: '10.1/x' });
const copied = atlas([orig], {});
assert.notStrictEqual(copied[0], orig);
assert.strictEqual(orig.neighbors, undefined);
assert.deepStrictEqual(copied[0].fm, { doi: '10.1/x' });

// --- privacy ---
const keptRows = atlas(
  [
    rec('a.md'),
    rec('b.md', { private: true }),
    rec('c.md', { visibility: 'private' }),
    rec('d.md', { visibility: 'public' }),
  ],
  {}
);
assert.deepStrictEqual(keptRows.map((r) => r.path), ['a.md', 'd.md']);

// privacy boundaries: falsy private kept; only exact 'private' visibility excluded
const kept2 = atlas(
  [
    rec('a.md', { private: false }),
    rec('b.md', { private: 0 }),
    rec('c.md', { visibility: 'PRIVATE' }),
    rec('d.md', { visibility: 'private ' }),
    rec('e.md', { visibility: 'private' }),
  ],
  {}
);
assert.deepStrictEqual(kept2.map((r) => r.path), ['a.md', 'b.md', 'c.md', 'd.md']);

// --- links ---
const linkRows = atlas(
  [rec('a.md'), rec('b.md'), rec('c.md')],
  {
    'a.md': { 'b.md': 1, 'c.md': 0, 'a.md': 3, 'gone.md': -2 },
    'b.md': { 'gone.md': 2 },
  }
);
const L = byPath(linkRows);
assert.deepStrictEqual(L['a.md'].neighbors, ['b.md']); // zero, negative, self and out-of-set all dropped
assert.deepStrictEqual(L['b.md'].neighbors, ['a.md']); // undirected: reverse edge counts
assert.deepStrictEqual(L['c.md'].neighbors, []);

// private target: out-of-set link dropped
const lp = atlas([rec('a.md'), rec('p.md', { private: true })], { 'a.md': { 'p.md': 2 } });
assert.deepStrictEqual(lp.map((r) => r.path), ['a.md']);
assert.deepStrictEqual(lp[0].neighbors, []);

// source outside the set: link dropped
const ls = atlas([rec('a.md')], { 'ghost.md': { 'a.md': 1 } });
assert.deepStrictEqual(ls[0].neighbors, []);

// neighbors sorted
const multi = atlas([rec('a.md'), rec('b.md'), rec('c.md')], { 'a.md': { 'c.md': 1, 'b.md': 2 } });
assert.deepStrictEqual(multi[0].neighbors, ['b.md', 'c.md']);

// --- duplicates ---
const dups = atlas(
  [
    rec('a.md', { doi: 'https://doi.org/10.1000/xyz' }),
    rec('b.md', { doi: '10.1000/XYZ' }),
    rec('c.md', { doi: 'https://doi.org/10.1000/abc' }),
    rec('d.md', { url: 'https://example.com/x' }),
    rec('e.md', { url: '  https://example.com/x  ' }),
    rec('f.md', { url: 'ftp://example.com/x' }),
    rec('g.md', { url: 'https://example.com/y' }),
  ],
  {}
);
const D = byPath(dups);
assert.deepStrictEqual(D['a.md'].duplicates, ['b.md']); // DOI case-insensitive, prefix stripped
assert.deepStrictEqual(D['b.md'].duplicates, ['a.md']);
assert.deepStrictEqual(D['c.md'].duplicates, []);
assert.deepStrictEqual(D['d.md'].duplicates, ['e.md']); // identical trimmed http(s) url
assert.deepStrictEqual(D['e.md'].duplicates, ['d.md']);
assert.deepStrictEqual(D['f.md'].duplicates, []); // non-http(s) url not compared
assert.deepStrictEqual(D['g.md'].duplicates, []);
assert.strictEqual(dups.length, 7); // never merge

// doi and url never cross-match
const dups3 = atlas([rec('a.md', { doi: '10.1/x' }), rec('b.md', { url: 'https://doi.org/10.1/x' })], {});
assert.deepStrictEqual(dups3[0].duplicates, []);
assert.deepStrictEqual(dups3[1].duplicates, []);

// empty/missing identifiers produce no duplicates
const dups2 = atlas([rec('a.md'), rec('b.md')], {});
assert.deepStrictEqual(dups2[0].duplicates, []);
assert.deepStrictEqual(dups2[1].duplicates, []);

// private records are not duplicate candidates
const dups4 = atlas([rec('a.md', { doi: '10.1/x' }), rec('p.md', { doi: '10.1/x', private: true })], {});
assert.strictEqual(dups4.length, 1);
assert.deepStrictEqual(dups4[0].duplicates, []);

// --- dates ---
const dateRows = atlas(
  [
    rec('a.md', { authored: '2024-01-05' }),
    rec('b.md', { authored: 'not-a-date', observed: '2023-06-01' }),
    rec('c.md', { observed: '2023-02-29', estimated: '2024-01-01' }), // 2023 not a leap year
    rec('d.md', { estimated: '2024-02-29' }), // leap year
    rec('e.md', {}),
    rec('f.md', { authored: '2024-1-5' }), // malformed
    rec('g.md', { authored: '2024-02-30' }), // invalid calendar date
    rec('h.md', { authored: 20240101 }), // non-string
  ],
  {}
);
const J = byPath(dateRows);
assert.strictEqual(J['a.md'].dateKind, 'authored');
assert.strictEqual(J['a.md'].date, '2024-01-05');
assert.strictEqual(J['b.md'].dateKind, 'observed');
assert.strictEqual(J['b.md'].date, '2023-06-01');
assert.strictEqual(J['c.md'].dateKind, 'estimated'); // invalid observed falls through
assert.strictEqual(J['c.md'].date, '2024-01-01');
assert.strictEqual(J['d.md'].dateKind, 'estimated');
assert.strictEqual(J['d.md'].date, '2024-02-29');
assert.strictEqual(J['e.md'].dateKind, 'unknown');
assert.strictEqual(J['e.md'].date, '');
assert.strictEqual(J['f.md'].dateKind, 'unknown');
assert.strictEqual(J['g.md'].dateKind, 'unknown');
assert.strictEqual(J['h.md'].dateKind, 'unknown');

// precedence: authored > observed > estimated
const prec = atlas([rec('a.md', { authored: '2020-01-01', observed: '2022-01-01', estimated: '2021-01-01' })], {});
assert.strictEqual(prec[0].dateKind, 'authored');
assert.strictEqual(prec[0].date, '2020-01-01');
const obs = atlas([rec('a.md', { observed: '2022-03-03', estimated: '2021-01-01' })], {});
assert.strictEqual(obs[0].dateKind, 'observed');
assert.strictEqual(obs[0].date, '2022-03-03');

// --- sort order: newest first, unknown last, ties by path ---
const sorted = atlas(
  [
    rec('z.md', { authored: '2024-01-01' }),
    rec('a.md', { authored: '2024-01-01' }),
    rec('m.md', {}),
    rec('b.md', { observed: '2025-06-01' }),
    rec('y.md', { estimated: '2024-01-01' }),
  ],
  {}
);
assert.deepStrictEqual(sorted.map((r) => r.path), ['b.md', 'a.md', 'y.md', 'z.md', 'm.md']);

console.log('ATLAS_OK');