const test=require('node:test'),assert=require('node:assert/strict');
test('source import is bounded, UTF-8, filename-specific and cannot replace a changed draft',async()=>{
 const {examples,readSource}=require('./src-sutra/devspace.cjs'),x=examples[0];
 const file=(text,name=x.file)=>new File([text],name);
 assert.equal(await readSource(x,file('# Ω\r\nprint(42)\r\n'),()=>true),'# Ω\nprint(42)\n');
 for(const bad of [file('x','pulse.py'),file('a'.repeat(65537)),file('x\0'),file(new Uint8Array([255]))])await assert.rejects(readSource(x,bad,()=>true));
 await assert.rejects(readSource(x,file('old'),()=>false),/changed/);
});
test('macOS setup uses POSIX runner paths and never suggests a Windows executable',()=>{
 const {localSteps}=require('./src-sutra/devspace.cjs');
 assert.match(localSteps('darwin').run,/\.venv\/bin\/python runner.py/);
 assert.match(localSteps('win32').run,/Scripts\\python.exe/);
});
test('result import rejects stale and cross-file results',()=>{
 const {examples,result}=require('./src-sutra/devspace.cjs'),x=examples[0];
 const data={file:x.file,source:'edited',output:'42'};
 assert.equal(result(x,'edited',data),'42');
 for(const bad of [null,{...data,file:'other.py'},{...data,source:'older'},{...data,output:[]},{...data,output:'a'.repeat(2000001)}])assert.throws(()=>result(x,'edited',bad));
});
test('Devspace shows only verified outputs matching the selected exact source',()=>{
 const {examples,preview}=require('./src-sutra/devspace.cjs');
 assert.deepEqual(examples.map(x=>x.name),['Python','C','C++','LaTeX','TikZ','CircuitikZ','ManimCE','JavaScript','SPICE']);
 for(const x of examples){
  assert.match(x.source,/EDIT/);
  const edited=x.source.replace(x.before,x.after);
  assert.notEqual(edited,x.source);
  assert.ok(preview(x,x.source));assert.ok(preview(x,edited));
  assert.notEqual(preview(x,x.source),preview(x,edited));
  assert.equal(preview(x,x.source+'!'),null);
 }
});
