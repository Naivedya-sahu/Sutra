'use strict';

// Sutra revision queue: pure functions over attempt history. Node built-ins only.
//
// Attempt section format:
//   ## Attempt · YYYY-MM-DD HH:mm:ss
//   <help> · Checked|Unchecked · Confidence: <n>
//
// Policy is always caller-supplied: { intervals: [days...], resetOn: 'unchecked' | 'never' }.

const DAY_MS = 86400000;

const ATTEMPT_HEADING = /^##\s*Attempt\s*·\s*(\d{4}-\d{2}-\d{2}\s\d{2}:\d{2}:\d{2})\s*$/;
// Greedy left side: the status/confidence tail is the LAST " · " separated part of the line,
// so help text may itself contain " · ".
const HELP_LINE = /^(.*)\s*·\s*(Checked|Unchecked)\s*·\s*Confidence:\s*(.+)$/;

function parseAttempts(markdown) {
  const out = [];
  let current = null;
  const lines=String(markdown).split(/\r?\n/);
  const mask=require('./textsafe.cjs').fenceInside(lines);
  for(const [i,line] of lines.entries()) {
    if(mask[i]){current=null;continue;}
    if(/^#{1,2}\s/.test(line))current=null;
    const h=ATTEMPT_HEADING.exec(line);
    if(h){
      const iso=h[1].replace(' ','T')+'Z';
      if(!Number.isFinite(Date.parse(iso)) || new Date(iso).toISOString()!==iso.slice(0,-1)+'.000Z')continue;
      current = { at: h[1], help: null, checked: null, confidence: null };
      out.push(current);
      continue;
    }
    if (current !== null && current.help === null) {
      const m = HELP_LINE.exec(line);
      if (!m && line.trim()) current=null;
      if (m) {
        current.help = m[1].trim();
        current.checked = m[2] === 'Checked';
        current.confidence = m[3].trim();
      }
    }
  }
  // A heading without a well-formed help line carries no review data; drop it.
  return out.filter((a) => a.help !== null);
}

function addDays(isoDate, days) {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d) + days * DAY_MS).toISOString().slice(0, 10);
}

function nextReview(attempts, policy, todayISO) {
  if (!policy || !Array.isArray(policy.intervals) || policy.intervals.length === 0 || !policy.intervals.every(n=>Number.isInteger(n)&&n>0&&n<=3650) || !['unchecked','never'].includes(policy.resetOn)) {
    throw new Error('POLICY_REQUIRED');
  }
  const intervals = policy.intervals;
  // Stable sort: equal timestamps keep file order. todayISO accepted for symmetry with
  // queue(); the schedule itself is computed from the attempt history alone.
  const ordered = [...attempts].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  if (ordered.length === 0) return { due: null, step: 0, reason: 'no attempts' };

  let step = 0;
  for (const a of ordered) {
    if (a.checked) {
      // Cap at intervals.length so intervals[last] ("the last interval") stays reachable
      // via the step-1 index used for due.
      step = Math.min(step + 1, intervals.length);
    } else if (policy.resetOn === 'unchecked') {
      step = 0;
    }
  }
  const idx = step >= 1 ? step - 1 : 0;
  const due = addDays(ordered[ordered.length - 1].at.slice(0, 10), intervals[idx]);
  return { due, step, reason: 'scheduled' };
}

function queue(records, policy, todayISO) {
  const today = Date.parse(todayISO + 'T00:00:00Z');
  const rows = [];
  for (const rec of records) {
    const { due, step } = nextReview(rec.attempts || [], policy, todayISO);
    if (due === null) continue;
    const overdueDays = Math.max(0, Math.floor((today - Date.parse(due + 'T00:00:00Z')) / DAY_MS));
    rows.push({ path: rec.path, due, step, overdueDays });
  }
  rows.sort((a, b) =>
    a.due < b.due ? -1 : a.due > b.due ? 1 :
    a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  return rows;
}

// Indexing and review scheduling must agree on which checkboxes are live.
function scanCourse(source, editing) {
  const lines = source.split('\n');
  const hidden = require('./textsafe.cjs').fenceInside(lines, !editing);
  const tasks = [];
  let active = false, heading = -1;
  for (const [line, text] of lines.entries()) {
    if (hidden[line]) continue;
    const raw = text.replace(/\r$/, '');
    if (/^#{1,2}(?:\s|$)/.test(raw)) {
      active = /^##\s+Tasks\s*$/i.test(raw);
      if (active) heading = line;
      continue;
    }
    const match = active && /^(\s*)- \[([ xX])\] (.*)$/.exec(raw);
    if (match) tasks.push({raw, line, indent:match[1], checked:match[2] !== ' ', body:match[3]});
  }
  return {tasks, heading, lines};
}

function courseTasks(source) { return scanCourse(source, false).tasks; }

function addReview(source, row) {
  const {tasks, heading, lines} = scanCourse(source, true);
  if (tasks.some(t => !t.checked && /^Review .* #sutra-review(?=\s|$)/.test(t.body))) return source;
  if (heading < 0) return require('./textsafe.cjs').appendBlock(source, `\n## Tasks\n${row}\n`);
  if (heading === lines.length - 1) return source + require('./textsafe.cjs').eolOf(source) + row;
  lines.splice(heading + 1, 0, row + (lines[heading].endsWith('\r') ? '\r' : ''));
  return lines.join('\n');
}

module.exports = { parseAttempts, nextReview, queue, courseTasks, addReview };
