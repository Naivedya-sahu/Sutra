'use strict';

// Sutra atlas: enrich scoped records with link neighbors, duplicate
// suggestions and date metadata. Pure CommonJS; no fs, no npm deps.

const DOI_PREFIX = 'https://doi.org/';
const DATE_KEYS = ['authored', 'observed', 'estimated'];

function normDoi(v) {
  if (typeof v !== 'string') return '';
  const s = v.trim().toLowerCase();
  return s.startsWith(DOI_PREFIX) ? s.slice(DOI_PREFIX.length) : s;
}

function normUrl(v) {
  if (typeof v !== 'string') return '';
  const s = v.trim();
  return /^https?:\/\//.test(s) ? s.replace(/\/+$/, '') : '';
}

function validDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const y = +s.slice(0, 4);
  const mo = +s.slice(5, 7);
  const da = +s.slice(8, 10);
  if (mo < 1 || mo > 12 || da < 1 || da > 31) return false;
  return new Date(s+'T00:00:00Z').toISOString().slice(0,10) === s;
}

function pickDate(fm) {
  for (const k of DATE_KEYS) {
    if (validDate(fm[k])) return { dateKind: k, date: fm[k] };
  }
  // Repository cards carry a timestamp of the last push; other cards only the day they were checked.
  const push = String(fm.pushed_at || '').slice(0, 10);
  if (validDate(push)) return { dateKind: 'last push', date: push };
  if (validDate(fm.checked)) return { dateKind: 'checked', date: fm.checked };
  return { dateKind: 'unknown', date: '' };
}

function isPrivate(fm) {
  // On a repository card, visibility describes the repository, not the note.
  return Boolean(fm) && Boolean(fm.private || (fm.visibility === 'private' && fm.type !== 'repository'));
}

const words = (v) => (Array.isArray(v) ? v : [v]).filter((x) => x != null && String(x).trim()).map((x) => String(x).trim());

/* One note as a library record, or null when the note is private. */
function describe(file, frontmatter, pi = false) {
  const fm = frontmatter || {};
  const secret = String(fm.visibility || '').trim().toLowerCase() === 'private';
  if (isPrivate(secret ? { ...fm, visibility: 'private' } : fm)) return null;
  const domains = words(fm.domain).length ? words(fm.domain) : words(fm.domains);
  const link = [fm.url, fm.source_url].find((v) => normUrl(v));
  return {
    file, path: file.path, fm,
    title: words(fm.title)[0] || file.basename,
    domains: domains.length ? domains : ['Unclassified'],
    category: words(fm.category)[0] || 'Unclassified',
    type: words(fm.type)[0] || 'Unclassified',
    source: pi ? 'Pi 5 · Reference Hub' : words(fm.source)[0] || words(fm.site)[0] || 'Local references',
    url: link ? link.trim() : '',
    about: words(fm.description)[0] || '',
  };
}

/* Every typed word must appear somewhere in the record. */
function matches(r, query) {
  const text = [r.title, r.path, r.about, r.category, r.type, r.source, r.url, ...r.domains, ...words(r.fm.doi), ...words(r.fm.topics), ...words(r.fm.tags)].join(' ').toLowerCase();
  return query.trim().toLowerCase().split(/\s+/).every((w) => text.includes(w));
}

function atlas(records, resolved) {
  const res = resolved || {};
  const list = Array.isArray(records) ? records : [];
  const kept = list.filter((r) => r && !isPrivate(r.fm));
  const inSet = new Set(kept.map((r) => r.path));

  // Undirected edges: positive counts only, both endpoints in-set, no self.
  const edges = new Map(kept.map(r=>[r.path,new Set()]));
  for (const [src, targets] of Object.entries(res)) {
    if (!inSet.has(src) || !targets) continue;
    for (const [t, c] of Object.entries(targets)) {
      if (c > 0 && t !== src && inSet.has(t)) { edges.get(src).add(t); edges.get(t).add(src); }
    }
  }

  const doiGroups = new Map();
  const urlGroups = new Map();
  for (const r of kept) {
    const fm = r.fm || {};
    const doi = normDoi(fm.doi);
    const url = normUrl(r.url || fm.url);
    if (doi) doiGroups.set(doi, [...(doiGroups.get(doi) || []), r.path]);
    if (url) urlGroups.set(url, [...(urlGroups.get(url) || []), r.path]);
  }

  const out = kept.map((r) => {
    const fm = r.fm || {};
    const { dateKind, date } = pickDate(fm);
    const neighbors = edges.get(r.path);
    const dup = (g, v) => (v ? (g.get(v) || []).filter((p) => p !== r.path) : []);
    const duplicates = [
      ...new Set([...dup(doiGroups, normDoi(fm.doi)), ...dup(urlGroups, normUrl(r.url || fm.url))]),
    ];
    return { ...r, neighbors: [...neighbors].sort(), duplicates: duplicates.sort(), dateKind, date };
  });

  // Newest first, unknown last, ties by path.
  out.sort((x, y) => {
    if (x.date !== y.date) {
      if (x.date === '') return 1;
      if (y.date === '') return -1;
      return x.date < y.date ? 1 : -1;
    }
    return x.path < y.path ? -1 : x.path > y.path ? 1 : 0;
  });
  return out;
}

module.exports = { atlas, describe, matches };