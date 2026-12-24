'use strict';
/* Heavy modules ship as files in parts/ and are read on first use, so Obsidian does not parse them at every start.
   SUTRA_PARTS (name: sha256) is written in by build.cjs; a part that belongs to another release is refused. */
const fs = require('fs'), path = require('path'), { createHash } = require('crypto');
const WANT = typeof SUTRA_PARTS === 'undefined' ? {} : JSON.parse(SUTRA_PARTS), loaded = new Map();
let dir = null;
function loader(folder, want, host) {
  const have = new Map();
  return function part(name) {
    if (have.has(name)) return have.get(name).exports;
    if (!Object.hasOwn(want, name)) throw Error(`Sutra has no part called ${name}.`);
    let code; try { code = fs.readFileSync(path.join(folder, 'parts', name + '.js'), 'utf8'); } catch { throw Error(`parts/${name}.js is missing beside the plugin. Copy the whole Sutra release again.`); }
    if (createHash('sha256').update(code).digest('hex') !== want[name]) throw Error(`parts/${name}.js is damaged or from another release. Copy the whole Sutra release again.`);
    const m = { exports: {} }; /* only text that matches a hash fixed at build time gets here */
    new Function('require', 'module', 'exports', `${code}\n//# sourceURL=plugin:sutra/parts/${name}.js`)((id) => (Object.hasOwn(want, id) ? part(id) : host(id)), m, m.exports);
    have.set(name, m); return m.exports;
  };
}
/* called once in onload with the plugin's own folder */
const at = (folder) => { dir = folder; loaded.clear(); };
function part(name) { if (!dir) throw Error('Sutra has not finished starting.'); if (!loaded.has('go')) loaded.set('go', loader(dir, WANT, require)); return loaded.get('go')(name); }
module.exports = { at, part, loader };
