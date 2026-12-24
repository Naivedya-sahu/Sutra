'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseStatementCSV, reconcile } = require('./src-sutra/reconcile.cjs');

const TOKEN = 'RECONCILE_OK';

// ---------- parseStatementCSV ----------

test('amount column: BOM, CRLF, quoted commas, thousands separators', () => {
  const text =
    '\uFEFFdate,desc,amount\r\n' +
    '2026-01-05,"Rent, office block","-1,234.50"\r\n' +
    '2026-01-06,Salary,"2,500.00"\r\n';
  const { rows, errors } = parseStatementCSV(text, {
    date: 'date', desc: 'desc', amount: 'amount', dateFormat: 'YYYY-MM-DD',
  });
  assert.deepEqual(errors, []);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].id, 'row1');
  assert.equal(rows[0].date, '2026-01-05');
  assert.equal(rows[0].cents, -123450);
  assert.equal(rows[0].desc, 'Rent, office block');
  assert.equal(rows[1].id, 'row2');
  assert.equal(rows[1].date, '2026-01-06');
  assert.equal(rows[1].cents, 250000);
  assert.equal(rows[1].desc, 'Salary');
});

test('quote escaping and newlines inside quotes', () => {
  const text =
    'date,desc,amount\r\n' +
    '2026-01-05,"He said ""hi"" today",10.00\r\n' +
    '2026-01-06,"line1\nline2",11.00\r\n';
  const { rows, errors } = parseStatementCSV(text, {
    date: 'date', desc: 'desc', amount: 'amount', dateFormat: 'YYYY-MM-DD',
  });
  assert.deepEqual(errors, []);
  assert.equal(rows[0].desc, 'He said "hi" today');
  assert.equal(rows[1].desc, 'line1\nline2');
});

test('all three date formats normalize to ISO', () => {
  const cases = [
    ['2026-03-05', 'YYYY-MM-DD', '2026-03-05'],
    ['05/03/2026', 'DD/MM/YYYY', '2026-03-05'],
    ['05-03-2026', 'DD-MM-YYYY', '2026-03-05'],
  ];
  for (const [raw, fmt, iso] of cases) {
    const { rows, errors } = parseStatementCSV(`date,desc,amount\r\n${raw},x,-10.00\r\n`, {
      date: 'date', desc: 'desc', amount: 'amount', dateFormat: fmt,
    });
    assert.deepEqual(errors, []);
    assert.equal(rows[0].date, iso);
    assert.equal(rows[0].cents, -1000);
  }
});

test('debit column is negative, credit column is positive', () => {
  const text =
    'date,desc,debit,credit\r\n' +
    '2026-01-05,"Groceries","500.00",\r\n' +
    '2026-01-06,"Cash refund",,"250.55"\r\n';
  const { rows, errors } = parseStatementCSV(text, {
    date: 'date', desc: 'desc', debit: 'debit', credit: 'credit', dateFormat: 'YYYY-MM-DD',
  });
  assert.deepEqual(errors, []);
  assert.equal(rows[0].cents, -50000);
  assert.equal(rows[0].desc, 'Groceries');
  assert.equal(rows[1].cents, 25055);
  assert.equal(rows[1].desc, 'Cash refund');
});

test('bad rows are collected in errors, good rows still parse', () => {
  const text =
    'date,desc,amount\r\n' +
    'not-a-date,x,-10.00\r\n' +
    '2026-01-05,,\r\n' +
    '2026-03-01,z,abc\r\n' +
    '2026-01-06,ok,"10.00"\r\n';
  const { rows, errors } = parseStatementCSV(text, {
    date: 'date', desc: 'desc', amount: 'amount', dateFormat: 'YYYY-MM-DD',
  });
  assert.equal(rows.length, 1);
  // id keeps the original position even when earlier rows fail.
  assert.equal(rows[0].id, 'row4');
  assert.equal(rows[0].cents, 1000);
  assert.deepEqual(errors, [
    { row: 1, reason: 'BAD_DATE' },
    { row: 2, reason: 'BAD_AMOUNT' },
    { row: 3, reason: 'BAD_AMOUNT' },
  ]);
});

test('invalid calendar date is a bad row', () => {
  const bad = parseStatementCSV('date,desc,amount\r\n31/02/2026,x,10.00\r\n', {
    date: 'date', desc: 'desc', amount: 'amount', dateFormat: 'DD/MM/YYYY',
  });
  assert.equal(bad.rows.length, 0);
  assert.equal(bad.errors[0].reason, 'BAD_DATE');
});

test('debit and credit both filled is a bad row', () => {
  const { rows, errors } = parseStatementCSV(
    'date,desc,debit,credit\r\n2026-01-05,x,10.00,5.00\r\n',
    { date: 'date', desc: 'desc', debit: 'debit', credit: 'credit', dateFormat: 'YYYY-MM-DD' }
  );
  assert.equal(rows.length, 0);
  assert.equal(errors[0].reason, 'AMOUNT_BOTH_SIDES');
});

test('invalid map throws; empty statement returns empty result', () => {
  assert.throws(() => parseStatementCSV('date,desc,amount\r\n1,x,2\r\n', {
    date: 'nope', desc: 'desc', amount: 'amount', dateFormat: 'YYYY-MM-DD',
  }), /MAP_MISSING_COLUMN/);
  assert.throws(() => parseStatementCSV('', {}), /DATE_FORMAT_INVALID/);
  assert.throws(
    () => parseStatementCSV('', { date: 'date', amount: 'amount', dateFormat: 'YYYY-MM-DD' }),
    /MAP_MISSING_KEY: desc/
  );
  const empty = parseStatementCSV('', {
    date: 'date', desc: 'desc', amount: 'amount', dateFormat: 'YYYY-MM-DD',
  });
  assert.deepEqual(empty, { rows: [], errors: [] });
  const headerOnly = parseStatementCSV('date,desc,amount\r\n', {
    date: 'date', desc: 'desc', amount: 'amount', dateFormat: 'YYYY-MM-DD',
  });
  assert.deepEqual(headerOnly, { rows: [], errors: [] });
});

// ---------- reconcile ----------

test('reconcile: windowDays is required', () => {
  assert.throws(() => reconcile([], [], {}), /WINDOW_REQUIRED/);
  assert.throws(() => reconcile([], [], undefined), /WINDOW_REQUIRED/);
});

test('reconcile: exact match, sign-sensitive, one-to-one', () => {
  const ledger = [{ id: 'L1', date: '2026-01-05', cents: -123450, kind: 'expense' }];
  const bank = [{ id: 'B1', date: '2026-01-06', cents: -123450, desc: 'RENT' }];
  const r = reconcile(ledger, bank, { windowDays: 7 });
  assert.deepEqual(r.matched, [{ ledgerId: 'L1', bankId: 'B1' }]);
  assert.deepEqual(r.ambiguous, []);
  assert.deepEqual(r.unmatchedLedger, []);
  assert.deepEqual(r.unmatchedBank, []);
  // Opposite sign never matches.
  const r2 = reconcile(ledger, [{ id: 'B1', date: '2026-01-06', cents: 123450 }], { windowDays: 7 });
  assert.deepEqual(r2.matched, []);
  assert.deepEqual(r2.unmatchedLedger, ['L1']);
  assert.deepEqual(r2.unmatchedBank, ['B1']);
});

test('reconcile: window edge — windowDays in, windowDays+1 out; zero window', () => {
  const ledger = [{ id: 'L1', date: '2026-01-01', cents: -10000, kind: 'expense' }];
  const inWin = [{ id: 'B1', date: '2026-01-08', cents: -10000 }]; // exactly 7 days
  const outWin = [{ id: 'B1', date: '2026-01-09', cents: -10000 }]; // 8 days
  assert.deepEqual(
    reconcile(ledger, inWin, { windowDays: 7 }).matched,
    [{ ledgerId: 'L1', bankId: 'B1' }]
  );
  const out = reconcile(ledger, outWin, { windowDays: 7 });
  assert.deepEqual(out.matched, []);
  assert.deepEqual(out.unmatchedLedger, ['L1']);
  assert.deepEqual(out.unmatchedBank, ['B1']);
  assert.equal(
    reconcile(ledger, [{ id: 'B1', date: '2026-01-01', cents: -10000 }], { windowDays: 0 }).matched.length,
    1
  );
  assert.equal(
    reconcile(ledger, [{ id: 'B1', date: '2026-01-02', cents: -10000 }], { windowDays: 0 }).matched.length,
    0
  );
});

test('reconcile: ambiguous when one ledger row has several bank candidates', () => {
  const r = reconcile(
    [{ id: 'L1', date: '2026-01-02', cents: -50000, kind: 'expense' }],
    [
      { id: 'B2', date: '2026-01-03', cents: -50000 },
      { id: 'B1', date: '2026-01-02', cents: -50000 },
    ],
    { windowDays: 7 }
  );
  assert.deepEqual(r.matched, []);
  assert.deepEqual(r.ambiguous, [{ ledgerId: 'L1', candidates: ['B1', 'B2'] }]);
  assert.deepEqual(r.unmatchedLedger, []);
  // Candidates live under ambiguous; they are not reported as unmatched bank.
  assert.deepEqual(r.unmatchedBank, []);
});

test('reconcile: ambiguous when one bank row is wanted by several ledger rows', () => {
  const r = reconcile(
    [
      { id: 'L2', date: '2026-01-03', cents: -50000, kind: 'expense' },
      { id: 'L1', date: '2026-01-02', cents: -50000, kind: 'expense' },
    ],
    [{ id: 'B1', date: '2026-01-02', cents: -50000 }],
    { windowDays: 7 }
  );
  assert.deepEqual(r.matched, []);
  assert.deepEqual(r.ambiguous, [
    { ledgerId: 'L1', candidates: ['B1'] },
    { ledgerId: 'L2', candidates: ['B1'] },
  ]);
  assert.deepEqual(r.unmatchedLedger, []);
  assert.deepEqual(r.unmatchedBank, []);
});

test('reconcile: confirmed pairs applied first, resolve ambiguity, bypass window', () => {
  const ledger = [
    { id: 'L1', date: '2026-01-02', cents: -50000, kind: 'expense' },
    { id: 'L2', date: '2026-01-03', cents: -50000, kind: 'expense' },
  ];
  const bank = [{ id: 'B1', date: '2026-01-02', cents: -50000 }];
  const r = reconcile(ledger, bank, { windowDays: 7, confirmed: [{ ledgerId: 'L1', bankId: 'B1' }] });
  assert.deepEqual(r.matched, [{ ledgerId: 'L1', bankId: 'B1' }]);
  assert.deepEqual(r.ambiguous, []);
  assert.deepEqual(r.unmatchedLedger, ['L2']);
  assert.deepEqual(r.unmatchedBank, []);

  // Confirmed pairs bypass the window.
  const r2 = reconcile(
    [{ id: 'L1', date: '2026-01-01', cents: -10000, kind: 'expense' }],
    [{ id: 'B1', date: '2026-01-20', cents: -10000 }],
    { windowDays: 7, confirmed: [{ ledgerId: 'L1', bankId: 'B1' }] }
  );
  assert.deepEqual(r2.matched, [{ ledgerId: 'L1', bankId: 'B1' }]);

  // Amounts must be equal.
  assert.throws(
    () => reconcile(
      [{ id: 'L1', date: '2026-01-02', cents: -50000, kind: 'expense' }],
      [{ id: 'B1', date: '2026-01-02', cents: -60000 }],
      { windowDays: 7, confirmed: [{ ledgerId: 'L1', bankId: 'B1' }] }
    ),
    /CONFIRM_MISMATCH/
  );

  // Unknown references and duplicate confirmations are structural errors.
  assert.throws(
    () => reconcile(ledger, bank, { windowDays: 7, confirmed: [{ ledgerId: 'XX', bankId: 'B1' }] }),
    /CONFIRM_UNKNOWN/
  );
  assert.throws(
    () => reconcile(ledger, bank, {
      windowDays: 7,
      confirmed: [
        { ledgerId: 'L1', bankId: 'B1' },
        { ledgerId: 'L1', bankId: 'B1' },
      ],
    }),
    /CONFIRM_CONFLICT/
  );

  // Deterministic: confirmation order must not change matched output order.
  const two = [
    { id: 'L1', date: '2026-01-02', cents: -50000, kind: 'expense' },
    { id: 'L2', date: '2026-01-03', cents: -50000, kind: 'expense' },
  ];
  const twoBank = [
    { id: 'B1', date: '2026-01-02', cents: -50000 },
    { id: 'B2', date: '2026-01-03', cents: -50000 },
  ];
  const r3 = reconcile(two, twoBank, {
    windowDays: 7,
    confirmed: [
      { ledgerId: 'L2', bankId: 'B2' },
      { ledgerId: 'L1', bankId: 'B1' },
    ],
  });
  const r4 = reconcile(two, twoBank, {
    windowDays: 7,
    confirmed: [
      { ledgerId: 'L1', bankId: 'B1' },
      { ledgerId: 'L2', bankId: 'B2' },
    ],
  });
  assert.deepEqual(r3.matched, [
    { ledgerId: 'L1', bankId: 'B1' },
    { ledgerId: 'L2', bankId: 'B2' },
  ]);
  assert.deepEqual(r4.matched, r3.matched);
});

test('reconcile: refunds match on positive cents, transfers on negatives; no summing', () => {
  const r = reconcile(
    [
      { id: 'R1', date: '2026-02-01', cents: 50000, kind: 'refund' },
      { id: 'T1', date: '2026-02-02', cents: -75000, kind: 'transfer' },
    ],
    [
      { id: 'B1', date: '2026-02-01', cents: 50000 },
      { id: 'B2', date: '2026-02-02', cents: -75000 },
    ],
    { windowDays: 3 }
  );
  assert.deepEqual(r.matched, [
    { ledgerId: 'R1', bankId: 'B1' },
    { ledgerId: 'T1', bankId: 'B2' },
  ]);

  // Partial refunds are separate rows: 2 x 30000 never sums into 60000.
  const r2 = reconcile(
    [
      { id: 'R1', date: '2026-02-01', cents: 30000, kind: 'refund' },
      { id: 'R2', date: '2026-02-01', cents: 30000, kind: 'refund' },
    ],
    [{ id: 'B1', date: '2026-02-01', cents: 60000 }],
    { windowDays: 3 }
  );
  assert.deepEqual(r2.matched, []);
  assert.deepEqual(r2.unmatchedLedger, ['R1', 'R2']);
  assert.deepEqual(r2.unmatchedBank, ['B1']);
});

test('reconcile: deterministic — input order cannot change output; ids sort naturally', () => {
  const ledger = [
    { id: 'l2', date: '2026-01-04', cents: -20000, kind: 'expense' },
    { id: 'l10', date: '2026-01-03', cents: -20000, kind: 'expense' },
    { id: 'l1', date: '2026-01-05', cents: -20000, kind: 'expense' },
    { id: 'u1', date: '2026-01-06', cents: 999, kind: 'expense' },
  ];
  const bank = [
    { id: 'B3', date: '2026-01-06', cents: -20000 },
    { id: 'B1', date: '2026-01-01', cents: -20000 },
    { id: 'B2', date: '2026-01-07', cents: -20000 },
  ];
  const opts = { windowDays: 7 };
  const a = reconcile(ledger, bank, opts);
  const b = reconcile([...ledger].reverse(), [...bank].reverse(), { ...opts, confirmed: [] });
  // Every -20000 ledger row has all three bank rows as candidates -> all ambiguous.
  assert.deepEqual(a.ambiguous.map((x) => x.ledgerId), ['l1', 'l2', 'l10']);
  assert.deepEqual(a.matched, []);
  assert.deepEqual(a.unmatchedLedger, ['u1']);
  assert.deepEqual(a.unmatchedBank, []);
  assert.deepEqual(b, a);
  assert.deepEqual(a, reconcile(ledger, bank, opts));

  // unmatchedLedger also sorts by natural id order.
  const ord = reconcile(
    [
      { id: 'c', date: '2026-01-01', cents: 1, kind: 'expense' },
      { id: 'a', date: '2026-01-01', cents: 1, kind: 'expense' },
      { id: 'b', date: '2026-01-01', cents: 1, kind: 'expense' },
    ],
    [],
    { windowDays: 0 }
  );
  assert.deepEqual(ord.unmatchedLedger, ['a', 'b', 'c']);
  assert.deepEqual(ord.unmatchedBank, []);
});

test('sanity: module exports shape', () => {
  assert.equal(typeof parseStatementCSV, 'function');
  assert.equal(typeof reconcile, 'function');
  console.log(TOKEN);
});
