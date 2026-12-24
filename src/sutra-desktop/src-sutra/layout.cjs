// G7 sutra layout: pure CJS, no dependencies, no I/O.
'use strict';

const VALID_BOOL_KEYS = ['leftClosed', 'rightClosed', 'leftCompactClosed', 'rightCompactClosed'];
const WIDTH_MIN = 180;
const WIDTH_MAX = 480;

function layout(ui) {
  const out = {};
  if (ui && typeof ui === 'object') {
    const own = (k) => Object.prototype.hasOwnProperty.call(ui, k);
    for (const k of VALID_BOOL_KEYS) {
      if (own(k) && typeof ui[k] === 'boolean') out[k] = ui[k];
    }
    for (const k of ['leftWidth', 'rightWidth']) {
      if (!own(k)) continue;
      const v = ui[k];
      if (typeof v === 'number' && Number.isInteger(v) && v >= WIDTH_MIN && v <= WIDTH_MAX) {
        out[k] = v;
      }
    }
  }
  return out;
}

function isValidPresetName(name) {
  if (typeof name !== 'string') return false;
  const trimmed = name.trim();
  if (trimmed.length === 0 || trimmed.length > 40) return false;
  if (/[\u0000-\u001F\u007F]/.test(name)) return false;
  return true;
}

function saveLayout(list, name, ui) {
  if (!isValidPresetName(name)) return null;
  const trimmed = name.trim();
  const lower = trimmed.toLowerCase();

  const src = Array.isArray(list) ? list : [];
  const seen = new Set();
  const prior = [];
  for (const entry of src) {
    if (!entry || typeof entry !== 'object') continue;
    const n = typeof entry.name === 'string' ? entry.name : null;
    if (!isValidPresetName(n)) continue;
    const ln = n.trim().toLowerCase();
    if (seen.has(ln)) continue;
    const st = entry.state && typeof entry.state === 'object' ? entry.state : null;
    prior.push({ name: n, state: layout(st) });
    seen.add(ln);
  }

  if (seen.has(lower)) return null;
  if (prior.length >= 12) return null;

  const result = prior.map((e) => ({ name: e.name, state: e.state }));
  result.push({ name: trimmed, state: layout(ui) });
  return result;
}

module.exports = { layout, saveLayout };
