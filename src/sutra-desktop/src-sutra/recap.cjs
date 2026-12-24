'use strict';
const DAY_MS = 86400000;
function ymd(s) {
  const m = typeof s === 'string' && /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const [y, mo, d] = [+m[1], +m[2], +m[3]];
  if (y < 1900 || y > 9999 || mo < 1 || mo > 12) return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d ? [y, mo, d] : null;
}
function validMonth(s) {
  const m = typeof s === 'string' && /^(\d{4})-(\d{2})$/.exec(s);
  return !!m && +m[1] >= 1900 && +m[1] <= 9999 && +m[2] >= 1 && +m[2] <= 12;
}
const count = (v) => { if (!Number.isSafeInteger(v) || v < 0) throw new TypeError('counts must be non-negative safe integers'); return v; };
function recap(month, today, days) {
  if (!validMonth(month)) throw new TypeError('month must be a real YYYY-MM');
  const td = ymd(today);
  if (!td) throw new TypeError('today must be a real YYYY-MM-DD date');
  if (!Array.isArray(days)) throw new TypeError('days must be an array');
  const [Y, M] = month.split('-').map(Number);
  const start = Date.UTC(Y, M - 1, 1); const dim = new Date(Date.UTC(Y, M, 0)).getUTCDate();
  const seen = new Set(); let covered = 0, reviewed = 0, completed = 0, minutes = 0;
  for (const e of days) {
    if (!e || typeof e !== 'object' || Array.isArray(e) || !ymd(e.day)) throw new TypeError('each entry needs a real YYYY-MM-DD day');
    const [r, t, f] = [count(e.reviews), count(e.tasks), count(e.focusMinutes)];
    if (e.day.slice(0, 7) !== month || e.day > today) continue;
    if (seen.has(e.day)) throw new RangeError('duplicate day in scope: ' + e.day);
    seen.add(e.day);
    covered += 1;
    if (r > 0) reviewed += 1;
    completed = count(completed + t);
    minutes = count(minutes + f);
  }
  const dayNum = Math.floor((Date.UTC(td[0], td[1] - 1, td[2]) - start) / DAY_MS) + 1;
  const elapsed = Math.min(Math.max(dayNum, 0), dim);
  return { elapsed, covered, missing: elapsed - covered, reviewed, completed, minutes, provisional: dayNum <= dim };
}
module.exports = { recap };