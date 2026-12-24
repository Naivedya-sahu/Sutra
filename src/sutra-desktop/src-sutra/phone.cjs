'use strict';
const V = 'sutra-1', FILE = 'sutra-phone-handoff.json', MAX = 16384;
const KEYS=Object.freeze(['v', 'kind', 'title', 'start', 'end', 'body']);
const KINDS = Object.freeze(['alarm', 'note', 'reminder', 'calendar']);
const CTRL = /[\u0000-\u001f\u007f-\u009f]/, BODY_CTRL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/;
const BIDI = /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/, CLOCK = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const fail = (m) => { throw new Error('Sutra handoff: ' + m); };
function stamp(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(?:[01]\d|2[0-3]):[0-5]\d$/.exec(s);
  if (!m) return false;
  const y = +m[1], mo = +m[2], d = +m[3], leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
  const dim = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1];
  return y >= 1 && mo >= 1 && mo <= 12 && d >= 1 && d <= dim;
}
function check(o) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) fail('expected an object');
  for (const k of KEYS.slice(1)) if (typeof o[k] !== 'string') fail(k + ' must be a string');
  const { kind, title, start, end, body } = o, n = [...title].length;
  if (!KINDS.includes(kind)) fail('unknown kind');
  if (n < 1 || n > 120 || !title.trim()) fail('title must be 1..120 characters');
  if (CTRL.test(title)) fail('title contains control characters');
  if (BIDI.test(title) || BIDI.test(body)) fail('invisible bidi characters are not allowed');
  if (BODY_CTRL.test(body)) fail('body contains control characters');
  if ([...body].length > 3000) fail('body exceeds 3000 characters');
  if (kind === 'alarm') { if (!CLOCK.test(start) || end || body) fail('alarm needs start HH:mm, empty end and body'); }
  else if (kind === 'note') { if (start || end || !body.trim()) fail('note needs a nonempty body and no times'); }
  else if (!stamp(start)) fail(kind + ' needs start YYYY-MM-DDTHH:mm');
  else if (kind === 'reminder' && end) fail('reminder end must be empty');
  else if (kind === 'calendar' && (!stamp(end) || end <= start)) fail('calendar needs a later end YYYY-MM-DDTHH:mm');
  return { v: V, kind, title, start, end, body };
}
const encode = (input) => JSON.stringify(check(input));
function decode(str) {
  if (typeof str !== 'string' || Buffer.byteLength(str,'utf8') > MAX) fail('expected a string up to 16 KiB');
  let o;
  try { o = JSON.parse(str); } catch { fail('invalid JSON'); }
  if (!o || typeof o !== 'object' || Array.isArray(o)) fail('expected an object');
  const keys = Object.keys(o);
  if (keys.length !== 6 || !KEYS.every((k) => Object.hasOwn(o, k))) fail('exactly six keys required');
  if (o.v !== V) fail('unsupported version');
  return check(o);
}
const summary = (o) => [`Kind: ${o.kind}`, `Title: ${o.title}`,
  `Start: ${o.start || '(none)'}`,
  `End: ${o.end || '(none)'}`, 'Body:', o.body || '(empty)'].join('\n');
function open(app) {
  const { panel, action } = require('./desk.cjs');
  const modal = panel(app, 'Sutra / iPhone handoff'), root=modal.contentEl;
  root.createDiv({text:'Synthetic tests only. Plaintext files and native apps may sync through your accounts. Check receiving-device local time and duplicates. Review pasted Markdown before saving.'});
  root.createEl('h4', { text: 'Compose for phone' });
  const field = (label, tag, attr) => { root.createEl('div', { text: label }); return root.createEl(tag, { attr: {...attr,'aria-label':label} }); };
  const kind = field('Kind', 'select', {});
  for (const k of KINDS) kind.createEl('option', { text: k, attr: { value: k } });
  const title = field('Title (1..120)', 'input', { type: 'text', maxlength: '120' });
  const start = field('Start: HH:mm (alarm) or YYYY-MM-DDTHH:mm (reminder, calendar)', 'input', { type: 'text' });
  const end = field('End: YYYY-MM-DDTHH:mm (calendar only)', 'input', { type: 'text' });
  const body = field('Body (note required; alarm empty)', 'textarea', { rows: '5' });
  const preview = root.createEl('pre', { text: 'Preview required before export.' });
  let previewed = null;
  const read = () => ({ kind: kind.value, title: title.value, start: start.value.trim(), end: end.value.trim(), body: body.value });
  for (const el of [kind, title, start, end, body]) for (const ev of ['input', 'change']) el.addEventListener(ev, () => {
    previewed = null; preview.textContent = 'Fields changed. Preview again before export.';
  });
  action(root, 'Preview', async () => {
    previewed = null;
    const json = encode(read());
    preview.textContent = `${summary(decode(json))}\n\nFile: ${FILE}`;
    previewed = json;
  });
  action(root, 'Export ' + FILE, async () => {
    if (!previewed) fail('preview first');
    const json = encode(read());
    if (json !== previewed) fail('fields changed; preview again');
    previewed=null;
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json;charset=utf-8' }));
    const a = root.createEl('a', { attr: { href: url, download: FILE } });
    try { a.click(); } finally { a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
    preview.textContent += `\n\nDownload requested: ${FILE}. Verify the file. Move it to iPhone manually (AirDrop/Files).`;
  });
  root.createEl('h4', { text: 'Review phone capture (read-only)' });
  const picker = root.createEl('input', { attr: { type: 'file', 'aria-label':'Capture JSON', accept: '.json,application/json' } });
  const review = root.createEl('textarea', { attr: { rows: '10', 'aria-label':'Phone capture preview', readonly: '' } });
  review.readOnly = true;
  review.addEventListener('focus', () => review.select());
  let seq = 0;
  const close=modal.onClose;
  modal.onClose=()=>{
    seq++;previewed=null;preview.textContent='';
    for(const el of [title,start,end,body,picker,review])el.value='';
    close?.call(modal);
  };
  picker.addEventListener('change', () => { seq++; review.value = ''; });
  action(root, 'Review selected capture', async () => {
    const my = ++seq, files = picker.files;
    review.value = '';
    if (!files || files.length !== 1) fail('choose exactly one .json file');
    if (files[0].size > MAX) fail('file exceeds 16 KiB');
    const buf = await files[0].arrayBuffer();
    if (my !== seq) return;
    if (buf.byteLength > MAX) fail('file exceeds 16 KiB');
    let text;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { fail('file is not valid UTF-8'); }
    review.value = summary(decode(text));
  });
}
module.exports = { encode, decode, open };
