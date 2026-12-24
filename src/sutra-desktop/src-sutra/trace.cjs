'use strict';

// Pure derivation-graph checks for Sutra notes. No Obsidian APIs, no I/O, no deps.
//
// Notes carry `kind` and a frontmatter list `derives_from: ["[[Path/Note]]", ...]`.
// Links resolve the Obsidian way: exact path (with or without .md), else unique
// basename; an ambiguous basename is recorded, never silently resolved.

function noMd(p) {
  return p.replace(/\.md$/, '');
}

function basename(p) {
  const i = p.lastIndexOf('/');
  return i < 0 ? p : p.slice(i + 1);
}

// "[[Path/Note|Alias]]" / "[[Path/Note#Anchor]]" -> target "Path/Note".
function targetOf(raw) {
  const inner = raw.startsWith('[[') && raw.endsWith(']]') ? raw.slice(2, -2) : raw;
  return inner.split('|')[0].split('#')[0];
}

function buildIndex(notes) {
  const byPath = new Map();
  const byBase = new Map();
  for (const n of notes) {
    byPath.set(noMd(n.path), n.path);
    // Obsidian basenames carry no extension, so the basename key must be .md-free.
    const b = noMd(basename(n.path));
    if (!byBase.has(b)) byBase.set(b, []);
    byBase.get(b).push(n.path);
  }
  return {byPath, byBase};
}

// Returns exactly one of {resolved} or {candidates}; neither means broken.
function resolveLink(idx, target) {
  const t = noMd(target);
  if (idx.byPath.has(t)) return {resolved: idx.byPath.get(t)};
  if(t.includes('/'))return {};
  const cands = idx.byBase.get(noMd(basename(t))) || [];
  if (cands.length === 0) return {};
  if (cands.length === 1) return {resolved: cands[0]};
  return {candidates: cands};
}

function build(notes) {
  const idx = buildIndex(notes);
  const nodes = new Map();
  for (const n of notes) {
    const links = (n.derivesFrom || []).map(raw => ({raw, ...resolveLink(idx, targetOf(raw))}));
    nodes.set(n.path, {kind: n.kind, links});
  }
  return {nodes, idx};
}

function check(graph, order) {
  if (order == null || !Array.isArray(order)) throw new Error('ORDER_REQUIRED');
  const broken = [];
  const ambiguous = [];
  const edges = [];
  for (const [from, node] of graph.nodes) {
    for (const link of node.links) {
      if (link.resolved) edges.push({from, to: link.resolved});
      else if (link.candidates) ambiguous.push({from, link: link.raw, candidates: link.candidates});
      else broken.push({from, link: link.raw});
    }
  }
  const kindOf = path => graph.nodes.get(path).kind;
  const backwards = [];
  for (const e of edges) {
    const fromPos = order.indexOf(kindOf(e.from));
    const toPos = order.indexOf(kindOf(e.to));
    // Kinds missing from order are not comparable and are never flagged.
    if (fromPos >= 0 && toPos >= 0 && toPos > fromPos) backwards.push({from: e.from, to: e.to});
  }
  return {broken, ambiguous, cycles: findCycles(edges), backwards};
}

// Every elementary cycle exactly once. DFS from each vertex; a back-edge to a
// vertex on the current stack closes a cycle = stack suffix from that vertex.
// Each cycle is found once per start vertex, so normalize by rotating to the
// lexicographically smallest path and dedupe.
function findCycles(edges) {
  const adj = new Map();
  for (const e of edges) {
    if (!adj.has(e.from)) adj.set(e.from, []);
    adj.get(e.from).push(e.to);
  }
  const cycles = [];
  const seen = new Set();
  const stack = [];
  const onStack = new Set();

  function emit(suffix) {
    let min = 0;
    for (let i = 1; i < suffix.length; i++) if (suffix[i] < suffix[min]) min = i;
    const rot = suffix.slice(min).concat(suffix.slice(0, min));
    const key = rot.join('\u0000');
    if (!seen.has(key)) {seen.add(key); cycles.push(rot);}
  }

  let visits=0;
  function dfs(v) {
    if(++visits>50000 || stack.length>500)throw Error('Trace too complex. Narrow the graph.');
    stack.push(v);
    onStack.add(v);
    for (const w of adj.get(v) || []) {
      if (onStack.has(w)) emit(stack.slice(stack.indexOf(w)));
      else dfs(w);
    }
    stack.pop();
    onStack.delete(v);
  }
  for (const v of adj.keys()) dfs(v);
  return cycles;
}

// Upstream paths to roots, breadth-first, no duplicates, stops at cycles.
function chain(graph, path) {
  if (!graph.nodes.has(path)) return [];
  const out = [];
  const visited = new Set([path]);
  const queue = [path];
  while (queue.length > 0) {
    for (const link of graph.nodes.get(queue.shift()).links) {
      if (!link.resolved || visited.has(link.resolved)) continue;
      visited.add(link.resolved);
      out.push(link.resolved);
      queue.push(link.resolved);
    }
  }
  return out;
}

// Rewrite every link that resolved to oldPath to [[newPath-without-.md]];
// everything else (broken links, ambiguous links, other notes) stays as-is.
function rename(notes, oldPath, newPath) {
  const idx = buildIndex(notes);
  const oldKey = noMd(oldPath);
  const target = noMd(newPath);
  return notes.map(note => {
    let hit = false;
    const links = (note.derivesFrom || []).map(raw => {
      const r = resolveLink(idx, targetOf(raw));
      if (r.resolved && noMd(r.resolved) === oldKey) {
        hit = true;
        const inner = raw.startsWith('[[') && raw.endsWith(']]') ? raw.slice(2, -2) : raw;
        return '[[' + target + inner.slice(targetOf(raw).length) + ']]';
      }
      return raw;
    });
    // Untouched notes keep object identity -> byte-identical neighbours.
    return hit ? {...note, derivesFrom: links} : note;
  });
}

module.exports = {build, check, chain, rename, findCycles};
