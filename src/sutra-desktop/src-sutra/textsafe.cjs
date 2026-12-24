"use strict";

// EOL-aware text helpers for the Sutra plugin. Pure CommonJS, no deps.

function eolOf(src) {
  return src.includes("\r\n") ? "\r\n" : "\n";
}

/* A note as lines without their endings, and back. A line that was already there keeps its own ending, a new one gets the note's.
   shortcut: a line that occurs twice can take its twin's ending in a mixed note, only the invisible character differs. */
const linesOf = (src) => src.split(/\r?\n/);
function rejoin(src, lines) {
  const old = linesOf(src), ends = src.match(/\r?\n/g) || [], eol = eolOf(src), shift = old.length - lines.length;
  let head = 0, tail = 0, at;
  while (head < lines.length && head < old.length && lines[head] === old[head]) head++;
  while (tail < lines.length - head && tail < old.length - head && lines.at(-1 - tail) === old.at(-1 - tail)) tail++;
  at = head;
  return lines.map((line, i) => {
    if (i === lines.length - 1) return line;
    let from = i < head ? i : i >= lines.length - tail || !shift ? i + shift : old.indexOf(line, at);
    if (i >= head && i < lines.length - tail && shift) { if (from >= old.length - tail) from = -1; if (from >= 0) at = from + 1; }
    return line + (ends[from] || eol);
  }).join("");
}

function appendLines(src, lines) {
  for (const l of lines) {
    if (typeof l !== "string" || /[\r\n]/.test(l)) throw Error("BAD_LINE");
  }
  const old = linesOf(src); // an open code block, frontmatter or comment would hide the new line
  if (openComment(old, fenceInside(old))) throw Error("Close the open comment (%% or <!--) before editing.");
  const eol = eolOf(src);
  if (src === "") return lines.join(eol) + eol;
  const stripped = src.replace(/(?:\r\n|\n)+$/, "");
  return stripped + eol + lines.join(eol) + eol;
}

function appendBlock(src, block, opts = {}) {
  if (typeof block !== "string") throw Error("BAD_BLOCK");
  const toLF = (s) => s.replace(/\r\n/g, "\n");
  if (
    opts &&
    typeof opts.unlessIncludes === "string" &&
    toLF(src).includes(toLF(opts.unlessIncludes))
  ) {
    return src;
  }
  const eol = eolOf(src);
  const norm = block.replace(/\r\n/g, "\n");
  const body = norm.replace(/\n+$/, "");
  if (src === "") return body.replace(/\n/g, eol) + eol;
  const stripped = src.replace(/(?:\r\n|\n)+$/, "");
  return stripped + eol + body.replace(/\n/g, eol) + eol;
}

function fenceInside(lines, allowUnclosed = false) {
  let fence = '', yaml = lines[0]?.trim() === '---';
  const mask = lines.map((line,i) => {
    if (yaml) { if (i && /^(---|\.\.\.)\s*$/.test(line)) yaml=false; return true; }
    const mark = /^ {0,3}(`{3,}|~{3,})(.*)\r?$/.exec(line);
    if (!mark) return !!fence;
    if (!fence) fence=mark[1];
    else if (mark[1].startsWith(fence) && !mark[2].trim()) fence='';
    return true;
  });
  if (!allowUnclosed && (fence || yaml)) throw Error('Close the open code block or frontmatter before editing.');
  return mask;
}

function openComment(lines, code) {
  let end = "";
  lines.forEach((l, i) => { if (!code[i]) for (const x of mask(l).match(/<!--|-->|%%/g) || []) { if (x === end) end = ""; else if (!end && x !== "-->") end = x === "%%" ? "%%" : "-->"; } });
  return end;
}

/* Links, code and escaped characters are text, never task fields. The result has the same length, so positions stay true. */
const mask = (s) => s.replace(/\[\[.*?\]\]|(`+)(?!`)(?:.*?[^`])?\1(?!`)|\[[^[\]]*\]\([^()\s]*\)|\\./gu, (x) => "[" + "_".repeat(x.length - 1));
/* replace() that leaves links and code alone. Without the g flag only the first hit changes, as in replace(). */
function outside(s, re, to = "") {
  let out = "", at = 0;
  for (const h of re.global ? mask(s).matchAll(re) : [mask(s).match(re)].filter(Boolean)) {
    out += s.slice(at, h.index) + (typeof to === "function" ? to(...h) : to); at = h.index + h[0].length;
  }
  return out + s.slice(at);
}

function editSection(src, heading, fn) {
  const L=linesOf(src), key=heading.trim().toLowerCase();
  const fence = fenceInside(L);
  const matches=L.flatMap((l,i)=> !fence[i] && /^##\s+/.test(l) && l.slice(2).trim().toLowerCase()===key ? [i] : []);
  if(matches.length>1) throw Error('Duplicate section: '+heading);
  let s=matches[0];
  if(s===undefined){
    while(L.length && L.at(-1)==='')L.pop();
    L.push('',`## ${heading}`);s=L.length-1;
  }
  let e=s+1;
  while(e<L.length && (!/^#{1,2}\s/.test(L[e]) || fence[e])) e++;
  const body = L.slice(s + 1, e);
  while (body.length && !body[body.length - 1].trim()) body.pop();
  while (body.length && !body[0].trim()) body.shift();
  const repl = fn(body);
  if (!Array.isArray(repl)) throw Error("BAD_LINE");
  for (const l of repl) {
    if (typeof l !== "string" || /[\r\n]/.test(l)) throw Error("BAD_LINE");
  }
  L.splice(s + 1, e - s - 1, ...repl, ...(e < L.length ? [""] : []));
  if(src.endsWith('\n') && L.at(-1)!=='') L.push('');
  return rejoin(src,L);
}

function createCheckpoints(limit = 50) {
  const store = new Map();
  let seq = 0;
  const all = () => {
    const out = [];
    for (const list of store.values()) out.push(...list);
    return out;
  };
  return {
    record(path, before, after) {
      const id =
        "cp" + (++seq).toString(36) + "-" + Math.random().toString(36).slice(2, 10);
      let list = store.get(path);
      if (!list) {
        list = [];
        store.set(path, list);
      }
      list.push({ id, at: Date.now(), before, after });
      if (list.length > limit) list.splice(0, list.length - limit);
      return id;
    },
    restore(id, current) {
      const rec = all().find((r) => r.id === id);
      if (!rec) throw Error("CHECKPOINT_UNKNOWN");
      if (current !== rec.after) throw Error("CHECKPOINT_STALE");
      return rec.before;
    },
    list(path) {
      const l = store.get(path) || [];
      return l.slice().reverse().map((r) => ({ id: r.id, at: r.at }));
    },
  };
}

/* Text that could not go where it was meant to: shown until you close it, with a copy button. */
function keepText(why, text) {
  const { Notice } = require('obsidian'), f = createFragment();
  f.createDiv({ text: why }); f.createDiv({ text });
  const b = f.createEl('button', { text: 'Copy' });
  b.onclick = (e) => { e.stopPropagation(); navigator.clipboard.writeText(text).then(() => b.setText('Copied'), () => b.setText('Select the text to copy')); };
  new Notice(f, 0);
}

module.exports = { keepText, linesOf, rejoin, mask, outside, fenceInside, eolOf, appendLines, appendBlock, editSection, createCheckpoints };
