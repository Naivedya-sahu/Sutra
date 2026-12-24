'use strict';

// Sutra bank-statement reconciliation.
// Pure functions, integer cents only. No policy values hidden here:
// date formats come from the caller's map, the match window from opts.windowDays.

const DAY_MS = 86400000;

// ---------- CSV ----------

function stripBom(s) {
  return s.charCodeAt(0) === 0xfeff ? s.slice(1) : s;
}

// Minimal CSV scanner: quoted fields, "" escapes, newlines inside quotes,
// LF / CRLF / CR endings, blank and whitespace-only lines skipped.
function splitCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  const endRow = () => {
    if (row.length === 1 && row[0].trim() === '') {row=[];return;}
    rows.push(row);
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else quoted = false;
      } else {
        field += c;
      }
      continue;
    }
    if (c === '"') { quoted = true; continue; }
    if (c === ',') { row.push(field); field = ''; continue; }
    if (c === '\r' || c === '\n') {
      row.push(field);
      field = '';
      endRow();
      if (c === '\r' && text[i + 1] === '\n') i++;
      continue;
    }
    field += c;
  }
  if(quoted)throw Error('Unclosed CSV quote');
  if (field !== '' || row.length > 0) { row.push(field); endRow(); }
  return rows;
}

function parseCents(cell) {
  const m=/^([+-]?)(\d+|\d{1,3}(?:,\d{3})+)(?:\.(\d{1,2}))?$/.exec(String(cell).trim());
  if(!m)return null;
  const value=Number(m[1]+m[2].replace(/,/g,'')+(m[3]||'').padEnd(2,'0'));
  return Number.isSafeInteger(value)?value:null;
}

const DATE_FORMATS = {
  'YYYY-MM-DD': /^(\d{4})-(\d{2})-(\d{2})$/,
  'DD/MM/YYYY': /^(\d{2})\/(\d{2})\/(\d{4})$/,
  'DD-MM-YYYY': /^(\d{2})-(\d{2})-(\d{4})$/,
};

function isoDate(cell, fmt) {
  const m = DATE_FORMATS[fmt].exec(String(cell).trim());
  if (!m) return null;
  const [y, mo, d] = fmt === 'YYYY-MM-DD' ? [+m[1], +m[2], +m[3]] : [+m[3], +m[2], +m[1]];
  if (mo < 1 || mo > 12 || d > 31) return null;
  // Calendar round-trip rejects 31/02, 30/02, month 00, year 0000 etc.
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return `${String(y).padStart(4, '0')}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

// map = { date, desc, amount? | (debit?, credit?), dateFormat }
// Returns { rows: [{id, date, cents, desc}], errors: [{row, reason}] }.
// Never throws for one bad row; throws only on a structurally invalid map.
function parseStatementCSV(text, map) {
  if (!map || typeof map !== 'object') throw new Error('MAP_REQUIRED');
  if (!DATE_FORMATS[map.dateFormat]) throw new Error('DATE_FORMAT_INVALID');
  if (!map.date) throw new Error('MAP_MISSING_KEY: date');
  if (!map.desc) throw new Error('MAP_MISSING_KEY: desc');
  const hasAmount = map.amount != null;
  const hasSplit = map.debit != null || map.credit != null;
  if (!hasAmount && !hasSplit) throw new Error('MAP_MISSING_KEY: amount or debit/credit');

  const rows = splitCsv(stripBom(String(text)));
  if (rows.length === 0) return { rows: [], errors: [] };

  const header = rows[0].map(h=>h.trim());
  if(new Set(header).size!==header.length)throw Error('Duplicate CSV headers');
  const dateIdx = header.indexOf(map.date);
  if (dateIdx < 0) throw new Error('MAP_MISSING_COLUMN: ' + map.date);
  const descIdx = header.indexOf(map.desc);
  if (descIdx < 0) throw new Error('MAP_MISSING_COLUMN: ' + map.desc);

  let amountIdx = -1;
  let debitIdx = -1;
  let creditIdx = -1;
  if (hasAmount) {
    // amount column wins if a map carries both styles.
    amountIdx = header.indexOf(map.amount);
    if (amountIdx < 0) throw new Error('MAP_MISSING_COLUMN: ' + map.amount);
  } else {
    if (map.debit != null) {
      debitIdx = header.indexOf(map.debit);
      if (debitIdx < 0) throw new Error('MAP_MISSING_COLUMN: ' + map.debit);
    }
    if (map.credit != null) {
      creditIdx = header.indexOf(map.credit);
      if (creditIdx < 0) throw new Error('MAP_MISSING_COLUMN: ' + map.credit);
    }
  }

  const out = [];
  const errors = [];
  // Data rows are numbered from 1 after the header; blank lines do not count.
  let lineNo = 0;
  for (const raw of rows.slice(1)) {
    lineNo++;
    if(raw.length!==header.length){errors.push({row:lineNo,reason:'COLUMN_COUNT'});continue}
    const cell = (i) => (i >= 0 && i < raw.length ? raw[i].trim() : '');
    const date = isoDate(cell(dateIdx), map.dateFormat);
    if (!date) { errors.push({ row: lineNo, reason: 'BAD_DATE' }); continue; }

    let cents;
    if (hasAmount) {
      const s = cell(amountIdx);
      if (s === '') { errors.push({ row: lineNo, reason: 'BAD_AMOUNT' }); continue; }
      cents = parseCents(s);
      if (cents === null) { errors.push({ row: lineNo, reason: 'BAD_AMOUNT' }); continue; }
    } else {
      const dv = cell(debitIdx);
      const cv = cell(creditIdx);
      if (dv === '' && cv === '') { errors.push({ row: lineNo, reason: 'BAD_AMOUNT' }); continue; }
      if (dv !== '' && cv !== '') { errors.push({ row: lineNo, reason: 'AMOUNT_BOTH_SIDES' }); continue; }
      const mag = parseCents(dv !== '' ? dv : cv);
      if (mag === null) { errors.push({ row: lineNo, reason: 'BAD_AMOUNT' }); continue; }
      cents = dv !== '' ? -Math.abs(mag) : Math.abs(mag);
    }

    out.push({ id: 'row' + lineNo, date, cents, desc: cell(descIdx) });
  }
  return { rows: out, errors };
}

// ---------- reconcile ----------

// Deterministic id ordering: digit runs compare numerically ("row2" < "row10").
function compareIds(a, b) {
  a = String(a);
  b = String(b);
  if (a === b) return 0;
  const pa = a.match(/\d+|\D+/g) || [];
  const pb = b.match(/\d+|\D+/g) || [];
  for (let i = 0; i < Math.min(pa.length, pb.length); i++) {
    if (/^\d+$/.test(pa[i]) && /^\d+$/.test(pb[i])) {
      const x = Number(pa[i]);
      const y = Number(pb[i]);
      if (x !== y) return x < y ? -1 : 1;
    } else if (pa[i] !== pb[i]) {
      return pa[i] < pb[i] ? -1 : 1;
    }
  }
  return pa.length - pb.length;
}

function isoMs(item) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(item.date));
  if (!m) throw new Error('BAD_DATE: ' + item.id);
  return Date.UTC(+m[1], +m[2] - 1, +m[3]);
}

// ledger = [{id, date ISO, cents signed, kind}], bank = [{id, date ISO, cents, ...}]
// opts.windowDays REQUIRED. opts.confirmed = [{ledgerId, bankId}] applied first.
// Never auto-picks: ambiguous rows go to the user instead of being matched.
function reconcile(ledger, bank, opts) {
  if (!opts || opts.windowDays == null) throw new Error('WINDOW_REQUIRED');
  const winMs = opts.windowDays * DAY_MS;

  const byLedger = new Map(ledger.map((e) => [e.id, e]));
  const byBank = new Map(bank.map((b) => [b.id, b]));
  const usedLedger = new Set();
  const usedBank = new Set();

  // User decisions first: they consume both rows, bypass the date window,
  // and count as matched.
  const confirmedMatched = [];
  for (const c of opts.confirmed || []) {
    const l = byLedger.get(c.ledgerId);
    const b = byBank.get(c.bankId);
    if (!l || !b) throw new Error('CONFIRM_UNKNOWN');
    if (l.cents !== b.cents) throw new Error('CONFIRM_MISMATCH');
    if (usedLedger.has(l.id) || usedBank.has(b.id)) throw new Error('CONFIRM_CONFLICT');
    usedLedger.add(l.id);
    usedBank.add(b.id);
    confirmedMatched.push({ ledgerId: l.id, bankId: b.id });
  }

  const lRows = [...ledger].sort((a, b) => compareIds(a.id, b.id));
  const bRows = [...bank].sort((a, b) => compareIds(a.id, b.id));
  const lMsOf = new Map(lRows.map((l) => [l.id, isoMs(l)]));
  const bMsOf = new Map(bRows.map((b) => [b.id, isoMs(b)]));

  // Pass 1: every ledger row's candidate set, before any match is decided,
  // so a bank row wanted by several ledger rows is contested for all of them.
  const candOf = new Map();
  const wantedBy = new Map();
  for (const l of lRows) {
    if (usedLedger.has(l.id)) continue;
    const lMs = lMsOf.get(l.id);
    const cand = [];
    for (const b of bRows) {
      if (usedBank.has(b.id)) continue;
      if (b.cents !== l.cents) continue;
      if (Math.abs(bMsOf.get(b.id) - lMs) > winMs) continue;
      cand.push(b.id);
    }
    for (const id of cand) wantedBy.set(id, (wantedBy.get(id) || 0) + 1);
    candOf.set(l.id, cand);
  }

  // Pass 2: decide. Only a single uncontested candidate may auto-match.
  const autoMatched = [];
  const ambiguous = [];
  const unmatchedLedger = [];
  for (const l of lRows) {
    if (usedLedger.has(l.id)) continue;
    const cand = candOf.get(l.id);
    if (cand.length === 0) { unmatchedLedger.push(l.id); continue; }
    if (cand.length === 1 && wantedBy.get(cand[0]) === 1) {
      autoMatched.push({ ledgerId: l.id, bankId: cand[0] });
      usedLedger.add(l.id);
      usedBank.add(cand[0]);
    } else {
      ambiguous.push({ ledgerId: l.id, candidates: [...cand].sort(compareIds) });
    }
  }

  // Deterministic output: matches sorted by ledger id, bank id breaks ties.
  const matched = [...confirmedMatched, ...autoMatched].sort(
    (a, b) => compareIds(a.ledgerId, b.ledgerId) || compareIds(a.bankId, b.bankId)
  );

  // Ambiguity candidates are listed under ambiguous; they are not "unmatched".
  const claimed = new Set();
  for (const a of ambiguous) for (const id of a.candidates) claimed.add(id);
  const unmatchedBank = bRows
    .filter((b) => !usedBank.has(b.id) && !claimed.has(b.id))
    .map((b) => b.id);

  return { matched, ambiguous, unmatchedLedger, unmatchedBank };
}

module.exports = { parseStatementCSV, reconcile };
