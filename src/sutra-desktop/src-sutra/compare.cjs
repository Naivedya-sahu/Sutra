'use strict';

// Workday B — compareRuns (bounded, pure).
// Input:  events — newest-first array of [kind, date, detail] strings.
// Output: array of {artifact, latest, previous} where latest/previous are
//         {revision, outcome, finding, date}, or null. previous is null
//         unless an older run of the same artifact has a DISTINCT revision.
// Malformed entries are skipped. The input array is never mutated.

const BULLET = ' • ';
const KINDS = new Set(['Evidence', 'Signed off']);

// Required detail fields — case-sensitive exact labels.
const REQUIRED_FIELDS = [
  ['Artifact:', 'artifact'],
  ['Revision / run ID:', 'revision'],
  ['Result:', 'outcome'],
  ['Observation and verification method:', 'finding'],
];

function parseDetail(detail) {
  if (typeof detail !== 'string') return null;
  // Detail is 'Label: value' fields joined by ' • '. Signed off entries may
  // carry extra fields at the start/end; the first match of each required
  // label wins. Extraction is case-sensitive and exact (values trimmed).
  const fields = detail.split(BULLET);
  const out = {};
  for (const [label, key] of REQUIRED_FIELDS) {
    let value = null;
    for (const field of fields) {
      if (field.startsWith(label)) {
        value = field.slice(label.length).trim();
        break;
      }
    }
    if (value === null || value === '') return null; // malformed entry
    out[key] = value;
  }
  return out;
}

function parseEvent(event) {
  if (!Array.isArray(event) || event.length !== 3) return null;
  const [kind, date, detail] = event;
  if (typeof kind !== 'string' || !KINDS.has(kind)) return null;
  if (typeof date !== 'string' || date === '') return null;
  const parsed = parseDetail(detail);
  if (!parsed) return null;
  return { date, ...parsed };
}

function snapshot(run) {
  return {
    revision: run.revision,
    outcome: run.outcome,
    finding: run.finding,
    date: run.date,
  };
}

function compareRuns(events) {
  if (!Array.isArray(events)) return [];
  // Map (not a plain object) so artifact strings like '__proto__' or
  // 'constructor' are safe keys and can never pollute Object.prototype.
  const runsByArtifact = new Map();
  for (const event of events) {
    const run = parseEvent(event);
    if (!run) continue;
    if (!runsByArtifact.has(run.artifact)) runsByArtifact.set(run.artifact, []);
    runsByArtifact.get(run.artifact).push(run);
  }
  const results = [];
  for (const [artifact, runs] of runsByArtifact) {
    // Events arrive newest-first, so the first occurrence per artifact is its
    // latest run; Map preserves encounter order => output is newest-first.
    const latest = runs[0];
    let previous = null;
    for (let i = 1; i < runs.length; i += 1) {
      if (runs[i].revision !== latest.revision) {
        previous = runs[i];
        break;
      }
    }
    results.push({
      artifact,
      latest: snapshot(latest),
      previous: previous ? snapshot(previous) : null,
    });
  }
  return results;
}

module.exports = { compareRuns };