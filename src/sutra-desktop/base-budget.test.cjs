'use strict';
const assert = require('assert');
const { budget } = require('./src-sutra/budget.cjs');

function run() {
  // happy path with a plan
  let r = budget(1000, 500, [{ kind: 'Refund', cents: 200 }]);
  assert.deepStrictEqual(r, { allowance: 1000, refunds: 200, transfers: 0, committed: 0, net: 300, remaining: 700 });

  // no plan, no Allowance entries -> null allowance/remaining
  r = budget(null, 500, []);
  assert.strictEqual(r.allowance, null);
  assert.strictEqual(r.remaining, null);
  assert.strictEqual(r.net, 500);

  // no plan but Allowance entries -> sum is the allowance
  r = budget(null, 0, [{ kind: 'Allowance', cents: 400 }, { kind: 'Allowance', cents: 50 }]);
  assert.strictEqual(r.allowance, 450);
  assert.strictEqual(r.remaining, 450);

  // base 0 is still a plan (number, not null)
  r = budget(0, 10, []);
  assert.strictEqual(r.allowance, 0);
  assert.strictEqual(r.remaining, -10);

  // transfers/commitment informational: never deducted
  r = budget(1000, 100, [
    { kind: 'Transfer', cents: 900 },
    { kind: 'Commitment', cents: 900 },
    { kind: 'Refund', cents: 10 },
  ]);
  assert.strictEqual(r.transfers, 900);
  assert.strictEqual(r.committed, 900);
  assert.deepStrictEqual(r, { allowance: 1000, refunds: 10, transfers: 900, committed: 900, net: 90, remaining: 910 });

  // refund larger than spent -> negative net
  r = budget(1000, 50, [{ kind: 'Refund', cents: 120 }]);
  assert.strictEqual(r.net, -70);
  assert.strictEqual(r.remaining, 1070);

  // multiple kinds summed exactly
  r = budget(300, 700, [
    { kind: 'Allowance', cents: 200 },
    { kind: 'Refund', cents: 300 },
    { kind: 'Transfer', cents: 100 },
    { kind: 'Commitment', cents: 200 },
  ]);
  assert.deepStrictEqual(r, { allowance: 500, refunds: 300, transfers: 100, committed: 200, net: 400, remaining: 100 });

  // invalid: bad base
  assert.throws(() => budget(-1, 0, []), TypeError);
  assert.throws(() => budget(1.5, 0, []), TypeError);
  assert.throws(() => budget('100', 0, []), TypeError);
  // invalid: bad spent
  assert.throws(() => budget(100, -1, []), TypeError);
  assert.throws(() => budget(100, 2.5, []), TypeError);
  // invalid: entries
  assert.throws(() => budget(100, 0, null), TypeError);
  assert.throws(() => budget(100, 0, [{ kind: 'Budget', cents: 10 }]), TypeError);
  assert.throws(() => budget(100, 0, [{ kind: 'Refund' }]), TypeError);
  assert.throws(() => budget(100, 0, [{ kind: 'Refund', cents: 0 }]), TypeError);
  assert.throws(() => budget(100, 0, [{ kind: 'Refund', cents: -5 }]), TypeError);
  assert.throws(() => budget(100, 0, [{ kind: 'Refund', cents: 1.5 }]), TypeError);
  assert.throws(() => budget(100, 0, [null]), TypeError);

  // overflow throws
  assert.throws(() => budget(Number.MAX_SAFE_INTEGER, 0, [{ kind: 'Allowance', cents: 10 }]), RangeError);
  assert.throws(() => budget(Number.MAX_SAFE_INTEGER, 1, [{ kind: 'Refund', cents: Number.MAX_SAFE_INTEGER }]), RangeError);

  console.log('BUDGET_OK');
}
run();