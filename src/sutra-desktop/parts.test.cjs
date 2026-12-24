const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), os = require('node:os'), { createHash } = require('node:crypto');
const { loader, part } = require('./src-sutra/parts.cjs');
const sha = (s) => createHash('sha256').update(s).digest('hex');
function release(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sutra-parts-')); fs.mkdirSync(path.join(dir, 'parts'));
  for (const [n, code] of Object.entries(files)) fs.writeFileSync(path.join(dir, 'parts', n + '.js'), code);
  return [dir, Object.fromEntries(Object.entries(files).map(([n, c]) => [n, sha(c)]))];
}
test('a part is read once, on first use, and can use another part and the host', () => {
  const [dir, want] = release({ a: "globalThis.__n=(globalThis.__n||0)+1;module.exports={n:require('b').n+1,sep:require('path').sep}", b: 'exports.n=41' }), get = loader(dir, want, require);
  assert.equal(globalThis.__n, undefined); assert.deepEqual([get('a').n, get('a').sep, get('a') === get('a'), globalThis.__n], [42, path.sep, true, 1]);
});
test('a missing, damaged or unknown part is refused with what to do', () => {
  const [dir, want] = release({ a: 'exports.n=1' }), get = loader(dir, { ...want, gone: sha('x') }, require);
  assert.throws(() => get('gone'), /missing beside the plugin. Copy the whole Sutra release/); assert.throws(() => get('zzz'), /no part called/);
  fs.appendFileSync(path.join(dir, 'parts/a.js'), ' '); assert.throws(() => get('a'), /damaged or from another release/);
  assert.throws(() => part('a'), /not finished starting/);
});
test('the build ships every part the main file expects, and the main file holds neither library', () => {
  const dist = path.join(__dirname, 'src-sutra/dist'), main = fs.readFileSync(path.join(dist, 'main.js'), 'utf8'), names = fs.readdirSync(path.join(dist, 'parts')).sort();
  assert.deepEqual(names, ['pdf-lib.js', 'three.js']);
  for (const n of names) assert.ok(main.includes(sha(fs.readFileSync(path.join(dist, 'parts', n), 'utf8'))), n);
  assert.ok(!main.includes('THREE.WebGLRenderer:') && !main.includes('PDFDocument.prototype')); assert.ok(main.length < 1.6e6, String(main.length));
  assert.match(fs.readFileSync(path.join(dist, 'parts/three.js'), 'utf8'), /MIT License/); assert.match(fs.readFileSync(path.join(dist, 'parts/pdf-lib.js'), 'utf8'), /MIT License/);
});
