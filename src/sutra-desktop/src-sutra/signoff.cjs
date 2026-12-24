'use strict';

/**
 * sutra/signoff.cjs — Q8 milestone sign-off.
 *
 * Pure CommonJS, no I/O. Exports { record, status, rename, history }.
 *
 * A sign-off is user-authored (never inferred) and records the EXACT
 * artifact fingerprints (sha256 + size) approved for a milestone.
 * status() re-checks those fingerprints against the current tree, so a
 * sign-off can never silently stay valid: any sha256/size difference =>
 * 'stale', any absent artifact => 'missing' (missing wins the state label).
 */

const HEX64 = /^[0-9a-f]{64}$/;

function isNonEmptyString(v) {
  return typeof v === 'string' && v.trim().length > 0;
}

function isSignoff(s) {
  return s !== null && typeof s === 'object' && Array.isArray(s.artifacts);
}

function normArtifact(a) {
  if (a === null || typeof a !== 'object' || Array.isArray(a)) {
    throw new Error('SIGNOFF_INVALID');
  }
  if (!isNonEmptyString(a.path)) throw new Error('SIGNOFF_INVALID');
  if (typeof a.sha256 !== 'string' || !HEX64.test(a.sha256)) {
    throw new Error('SIGNOFF_INVALID');
  }
  if (!Number.isSafeInteger(a.size) || a.size < 0) throw new Error('SIGNOFF_INVALID');
  // Paths are kept exactly as given (no trim): two paths differing only by
  // whitespace are two different artifacts.
  return Object.freeze({ path: a.path, sha256: a.sha256, size: a.size });
}

/**
 * @param {{id: string, milestone: string, by: string, at: string, note?: string,
 *          artifacts: Array<{path: string, sha256: string, size: number}>}} signoff
 * @returns frozen normalised signoff; unknown fields are dropped.
 */
function record(signoff) {
  if (signoff === null || typeof signoff !== 'object' || Array.isArray(signoff)) {
    throw new Error('SIGNOFF_INVALID');
  }
  if (!isNonEmptyString(signoff.id)) throw new Error('SIGNOFF_INVALID');
  if (!isNonEmptyString(signoff.milestone)) throw new Error('SIGNOFF_INVALID');
  if (!isNonEmptyString(signoff.by)) throw new Error('SIGNOFF_INVALID');
  const at = typeof signoff.at === 'string' ? signoff.at.trim() : '';
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(at) || !Number.isFinite(Date.parse(at)) || new Date(at.slice(0,10)).toISOString().slice(0,10)!==at.slice(0,10)) throw new Error('SIGNOFF_INVALID');
  if (!Array.isArray(signoff.artifacts) || signoff.artifacts.length === 0) {
    throw new Error('SIGNOFF_INVALID');
  }

  const artifacts = Object.freeze(signoff.artifacts.map(normArtifact));
  const seen = new Set();
  for (const a of artifacts) {
    if (seen.has(a.path)) throw new Error('SIGNOFF_INVALID');
    seen.add(a.path);
  }

  return Object.freeze({
    id: signoff.id.trim(),
    milestone: signoff.milestone.trim(),
    by: signoff.by.trim(),
    at,
    note: typeof signoff.note === 'string' ? signoff.note : '',
    artifacts,
  });
}

function lookupCurrent(current, path) {
  if (current instanceof Map) {
    const v = current.get(path);
    return v === undefined ? undefined : v;
  }
  if (current !== null && typeof current === 'object') {
    return Object.prototype.hasOwnProperty.call(current, path) ? current[path] : undefined;
  }
  return undefined;
}

/**
 * @param current Map<string,{sha256,size}> or plain object; a path that is
 *   absent or mapped to a non-object means "not tracked".
 * @returns {{state: 'valid'|'stale'|'missing',
 *            changed: Array<{path: string, was: {sha256: string, size: number},
 *                            now: {sha256: any, size: any}}>,
 *            missing: string[]}}
 *   Both lists are always filled. state: missing if missing.length, else
 *   stale if changed.length, else valid.
 */
function status(signoff, current) {
  if (!isSignoff(signoff)) throw new Error('SIGNOFF_INVALID');
  const changed = [];
  const missing = [];
  for (const a of signoff.artifacts) {
    const entry = lookupCurrent(current, a.path);
    if (entry === undefined || entry === null || typeof entry !== 'object') {
      missing.push(a.path);
      continue;
    }
    if (entry.sha256 !== a.sha256 || entry.size !== a.size) {
      changed.push({
        path: a.path,
        was: { sha256: a.sha256, size: a.size },
        now: { sha256: entry.sha256, size: entry.size },
      });
    }
  }
  const state = missing.length > 0 ? 'missing' : changed.length > 0 ? 'stale' : 'valid';
  return { state, changed, missing };
}

/**
 * Returns a NEW frozen signoff with the artifact at oldPath relabelled to
 * newPath; fingerprints are untouched and the input is never mutated.
 * Throws SIGNOFF_NO_ARTIFACT if oldPath is absent. The result is re-validated
 * through record(), so a newPath that collides with another artifact path
 * throws SIGNOFF_INVALID.
 */
function rename(signoff, oldPath, newPath) {
  if (!isSignoff(signoff)) throw new Error('SIGNOFF_INVALID');
  const idx = signoff.artifacts.findIndex((a) => a.path === oldPath);
  if (idx === -1) throw new Error('SIGNOFF_NO_ARTIFACT');
  const artifacts = signoff.artifacts.map((a, i) =>
    i === idx ? Object.freeze({ path: newPath, sha256: a.sha256, size: a.size }) : a,
  );
  return record({
    id: signoff.id,
    milestone: signoff.milestone,
    by: signoff.by,
    at: signoff.at,
    note: signoff.note,
    artifacts,
  });
}

/**
 * All signoffs for a milestone, ascending by `at`, ties broken by id.
 * Superseded signoffs are kept — history never deletes.
 */
function history(signoffs, milestone) {
  if (!Array.isArray(signoffs)) throw new Error('SIGNOFF_INVALID');
  return signoffs
    .filter((s) => s !== null && typeof s === 'object' && s.milestone === milestone)
    .sort((a, b) => {
      const d = Date.parse(a.at) - Date.parse(b.at);
      if (d !== 0) return d < 0 ? -1 : 1;
      if (a.id === b.id) return 0;
      return a.id < b.id ? -1 : 1;
    });
}

module.exports = { record, status, rename, history };
