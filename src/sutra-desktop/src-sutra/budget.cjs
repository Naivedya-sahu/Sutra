'use strict';
const KINDS = new Set(['Allowance', 'Refund', 'Transfer', 'Commitment']);
const safe = (v) => typeof v === 'number' && Number.isSafeInteger(v);
const sum = (a, b) => { const s = a + b; if (!safe(s)) throw new RangeError('overflow'); return s; };

function budget(base, spent, entries) {
  if (!(base === null || (safe(base) && base >= 0))) throw new TypeError('base must be null or a nonnegative safe integer');
  if (!safe(spent) || spent < 0) throw new TypeError('spent must be a nonnegative safe integer');
  if (!Array.isArray(entries)) throw new TypeError('entries must be an array');
  let allow = 0, has = base !== null, refunds = 0, transfers = 0, committed = 0;
  if (base !== null) allow = base;
  for (const e of entries) {
    if (!e || typeof e !== 'object' || Array.isArray(e)) throw new TypeError('entry must be a non-array object');
    if (!KINDS.has(e.kind)) throw new TypeError('unknown kind ' + String(e.kind));
    if (!safe(e.cents) || e.cents <= 0) throw new TypeError('cents must be a positive safe integer');
    if (e.kind === 'Allowance') { allow = sum(allow, e.cents); has = true; }
    else if (e.kind === 'Refund') refunds = sum(refunds, e.cents);
    else if (e.kind === 'Transfer') transfers = sum(transfers, e.cents);
    else committed = sum(committed, e.cents);
  }
  const net = spent - refunds;
  return {
    allowance: has ? allow : null, refunds, transfers, committed, net,
    remaining: has ? sum(allow, -net) : null,
  };
}

module.exports = { budget };
