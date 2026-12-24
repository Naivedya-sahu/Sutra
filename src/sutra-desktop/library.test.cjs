const test=require('node:test'),assert=require('node:assert/strict'),dev=require('./src-sutra/devcore.cjs');
test('source examples resolve a real runner or a named missing tool',()=>{
 for(const [file,id] of Object.entries({'A.java':'java','x.lean':'lean','x.rs':'rust','x.m':'matlab'})){
  assert(dev.editable(file),file);assert.equal(dev.recipe('.',file,'',{files:[],find:{tool:()=>null}})?.missing,id);
 }
});
test('reference coverage and live exclusions',()=>{
 const l=require('./src-sutra/library.cjs'),items=l.catalog('Project');
 for(const id of Object.keys(dev.TOOLS))assert(items.some(x=>x.group==='Examples'&&x.ids.includes(id)),id);
 for(const x of items)assert(x.source&&x.name&&x.tool,x.name);
 for(const f of ['a.tex','a.sh','x.rs','a.m','a.java','a.lean'])assert(!l.quick(f,''));
 assert(!l.quick('a.py','from manim import *'));assert(!l.quick('a.md','```bash\necho ok\n```'));assert(l.quick('a.py','print(1)'));
});
const lib=require('./src-sutra/library.cjs'),shelf=require('./src-sutra/toolshelf.cjs');
test('every offline book has its tool in the shelf',()=>{for(const b of require('../../tools/offline_books.json'))assert(shelf.tools.includes(b.tool),b.tool+': '+b.file)});
test('catalog has no empty tools and the change hints refer to source',()=>{
 for(const tool of shelf.tools){const rows=shelf.lookup(tool,'',[]);assert(rows.length,tool);for(const row of rows)assert(row.title&&row.note&&row.code,tool)}
 for(const x of lib.catalog('Test').filter(x=>x.group==='Examples')){assert(x.source.includes(x.before),x.name);assert(x.outputs[0]&&x.ids.length,x.name)}
});
test('parameter escaping and invalid electrical values',()=>{
 const items=lib.catalog('Test'),find=name=>items.find(x=>x.name===name),x=find('Resistor branch');
 assert.match(lib.fill(x,{Component:'R2',Ohms:'4700'}),/R2.*4700/);
 for(const Ohms of ['-1','0','1; exit','1e3'])assert.throws(()=>lib.fill(x,{Component:'R2',Ohms}));
 const label='a"\nprint(1)';assert(lib.fill(find('Plot labels'),{Horizontal:label,Vertical:'V'}).includes(JSON.stringify(label)));
});
test('MATLAB quotes apostrophes, proof placeholders warn, mixed sheets stay manual',()=>{
 const plan=dev.recipe("O'Brien",'x.m','',{files:[],find:{tool:()=> 'matlab'},platform:'win32'});
 assert.deepEqual(plan.steps[0][1].slice(0,2),['-wait','-batch']);assert(plan.steps[0][1][2].includes("O''Brien"));
 assert.equal(dev.verdict('lean',{code:0,log:"warning: declaration uses 'sorry'"}).state,'warn');
 assert(!lib.quick('test.md','```python\nprint(1)\n```\n```spice\n.op\n```'));
});

