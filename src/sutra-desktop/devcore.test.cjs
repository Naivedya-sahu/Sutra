const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),os=require('os'),path=require('path');
const D=require('./src-sutra/devcore.cjs');
const temp=t=>{const d=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'sutra-dev-')));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));return d};
const put=(d,f,s)=>{fs.mkdirSync(path.dirname(path.join(d,f)),{recursive:true});fs.writeFileSync(path.join(d,f),s)};
const run=async(d,rel,opt)=>{const r=D.recipe(d,rel,D.read(d,rel).text);return D.start(d,r.steps,opt).done};

test('folder links refuse vault, ancestors, home, hidden and traversal',t=>{
 const d=temp(t);put(d,'vault/Code/a.py','');put(d,'vault/.obsidian/x','');put(d,'other/a.py','');const v=path.join(d,'vault');
 assert.equal(D.checkFolder(path.join(v,'Code'),v),path.join(v,'Code'));assert.equal(D.checkFolder(path.join(d,'other'),v),path.join(d,'other'));
 for(const bad of [v,d,os.homedir(),path.join(v,'.obsidian'),path.join(d,'none')])assert.throws(()=>D.checkFolder(bad,v));
 assert.equal(D.fromNote('Code',v),path.join(v,'Code'));for(const bad of ['../other','/etc','C:\\x','\\\\host\\x','',null,'.'])assert.equal(D.fromNote(bad,v),null);
});
test('save keeps line endings, refuses newer disk text, leaves no temp file',t=>{
 const d=temp(t);put(d,'a.c','x\r\ny\r\n');const a=D.read(d,'a.c');assert.equal(a.text,'x\ny\n');
 const raw=D.save(d,'a.c','x\nz\n',a.raw,a.eol);assert.equal(fs.readFileSync(path.join(d,'a.c'),'utf8'),'x\r\nz\r\n');
 put(d,'a.c','external');assert.throws(()=>D.save(d,'a.c','mine',raw),D.Conflict);assert.equal(D.read(d,'a.c').raw,'external');
 fs.rmSync(path.join(d,'a.c'));assert.throws(()=>D.save(d,'a.c','mine',raw),D.Conflict);assert.deepEqual(fs.readdirSync(d),[]);
 put(d,'b.c','a\r\nb\n');assert(D.read(d,'b.c').mixed);assert.throws(()=>D.read(d,'../x'),/outside/);
});
test('create refuses overwrite, traversal and unknown types',t=>{
 const d=temp(t);assert.equal(D.create(d,'src\\main.py','1'),'src/main.py');
 for(const bad of ['src/main.py','../x.py','.x.py','a','a.exe','a:b.py',''])assert.throws(()=>D.create(d,bad));assert.deepEqual(D.list(d).files,['src/main.py']);
});
test('tool lookup: own folders come after PATH and before the usual places',t=>{
 t.after(()=>D.also([]));D.also(['D:\\tools\\bin',7,'']);
 const dirs=D.searchPath('win32',{PATH:'C:\\a',CARGO_HOME:'D:\\cargo'},'C:\\h');assert.deepEqual(dirs.slice(0,3),['C:\\a','D:\\tools\\bin','D:\\cargo\\bin']);
 D.also(null);assert.equal(D.searchPath('win32',{PATH:''},'C:\\h')[0],'C:\\h\\.cargo\\bin');
});
test('tool lookup: macOS app PATH gaps, Apple stubs, venv first, Store alias',()=>{
 const has=set=>({platform:'darwin',dirs:D.searchPath('darwin',{PATH:'/usr/bin:/bin'},'/Users/n'),exists:f=>set.includes(f)});
 assert.equal(D.finder('/p',has(['/opt/homebrew/bin/python3'])).tool('python'),'/opt/homebrew/bin/python3');
 assert.equal(D.finder('/p',has(['/usr/bin/gcc'])).tool('cc'),null);
 assert.equal(D.finder('/p',has(['/usr/bin/gcc','/Library/Developer/CommandLineTools/usr/bin/clang'])).tool('cc'),'/usr/bin/gcc');
 assert.equal(D.finder('/p',has(['/p/.venv/bin/python3','/opt/homebrew/bin/python3'])).tool('python'),'/p/.venv/bin/python3');
 const own=['C:\\p\\.venv\\Scripts\\python.exe','C:\\py\\python3.exe'];assert.equal(D.finder('C:\\p',{platform:'win32',dirs:['C:\\py'],exists:f=>own.includes(f)}).tool('python'),own[0]);
 const store='C:\\Users\\n\\AppData\\Local\\Microsoft\\WindowsApps';
 assert.equal(D.finder('C:\\p',{platform:'win32',dirs:[store],exists:f=>f.startsWith(store)}).tool('python'),null);
});
test('recipes: missing tool named, TeX root found, command has no shell',t=>{
 const d=temp(t);put(d,'main.tex','\\documentclass{article}');put(d,'body.tex','hi');put(d,'a.py','from manim import *\nclass Wave(Scene):\n pass');
 const none={tool:()=>null,find:()=>null},all={tool:x=>x==='tex'?'/x/pdflatex':'/x/'+x,find:()=>null};
 assert.equal(D.recipe(d,'body.tex','hi',{find:none}).missing,'tex');
 const r=D.recipe(d,'body.tex','hi',{find:all});assert.equal(r.label,'Build main.tex');assert(r.steps[0][1].includes('-no-shell-escape'));
 assert.equal(D.recipe(d,'a.py',D.read(d,'a.py').text,{find:all}).label,'Render Wave');assert.equal(D.recipe(d,'n.txt','x'),null);
 put(d,'two.tex','\\documentclass{article}');assert.throws(()=>D.recipe(d,'body.tex','hi',{find:all}),/TEX root/);
 assert.deepEqual(D.words('make "two words" x'),['make','two words','x']);assert.throws(()=>D.words('make && rm x'));
});
test('problems: gcc, TeX, Python, Node on both path styles; outside files ignored',t=>{
 const d=temp(t),p=f=>path.join(d,f);
 const log=[`${p('a.c')}:3:5: error: expected ';'`,`${p('m.tex')}:7: Undefined control sequence.`,'Traceback (most recent call last):',`  File "${p('a.py')}", line 4, in <module>`,'  File "/usr/lib/python3/json.py", line 9, in f','ValueError: bad',
  `${p('x.js')}:2`,'foo(','    ^','SyntaxError: Unexpected end','/usr/include/z.h:1:1: error: no'].join('\n');
 assert.deepEqual(D.problems(log,d).map(x=>[x.file,x.line,x.message]),[['a.c',3,"expected ';'"],['m.tex',7,'Undefined control sequence.'],['a.py',4,'ValueError: bad'],['x.js',2,'SyntaxError: Unexpected end']]);
});
test('Node really runs: output, error line, artifact, stop, timeout',async t=>{
 const d=temp(t);put(d,'a.js',"console.log('ok');require('fs').writeFileSync('plot.svg','<svg/>')");
 let r=await run(d,'a.js');assert.equal(r.code,0);assert.equal(r.log.trim(),'ok');assert.deepEqual(r.made,['plot.svg']);
 put(d,'b.js','\nthrow Error("boom")');r=await run(d,'b.js');assert.notEqual(r.code,0);assert.deepEqual([D.problems(r.log,d)[0].line,D.problems(r.log,d)[0].message],[2,'Error: boom']);
 put(d,'c.js','setInterval(()=>{},1000)');const j=D.start(d,D.recipe(d,'c.js','').steps);setTimeout(j.stop,400);assert.equal((await j.done).ended,'stopped');
 assert.equal((await run(d,'c.js',{timeout:400})).ended,'timeout');
});
for(const [rel,good,bad,out,line] of [['a.c','#include <stdio.h>\nint main(void){puts("c-ok");return 0;}\n','int main(void){\n return x;\n}\n','c-ok',2],['p.py','print("py-ok")\n','a=1\nb=a/0\n','py-ok',2]])
 test('toolchain '+rel,async t=>{
  const d=temp(t);put(d,rel,good);if(!D.recipe(d,rel,good).steps)return t.skip('tool not installed');
  const r=await run(d,rel);assert.equal(r.log.trim(),out);put(d,rel,bad);const e=await run(d,rel);assert.equal(D.problems(e.log,d)[0].line,line);
 });
test('toolchain LaTeX: PDF artifact, then error line',async t=>{
 const d=temp(t),doc=b=>'\\documentclass{article}\n\\begin{document}\n'+b+'\n\\end{document}\n';put(d,'m.tex',doc('hi'));
 if(!D.recipe(d,'m.tex',doc('hi')).steps)return t.skip('tool not installed');
 const r=await run(d,'m.tex');assert.equal(r.code,0,r.log);assert.deepEqual(r.made,['.sutra-build/m.pdf']);
 put(d,'r/main.tex',doc('\\input{part}'));put(d,'r/part.tex','x\n\\nope\n');fs.rmSync(path.join(d,'m.tex'));
 const s=D.recipe(d,'r/part.tex','x'),n=await D.start(d,s.steps,{cwd:s.cwd}).done;assert.deepEqual(D.problems(n.log,d,s.cwd).map(x=>[x.file,x.line]),[['r/part.tex',2]]);
 put(d,'m.tex',doc('\\nope'));const e=await run(d,'m.tex');assert.notEqual(e.code,0);assert.equal(D.problems(e.log,d)[0].line,3);
});
test('Tectonic errors name their file and line, with or without .tex',()=>{
 const d=path.resolve('/p'),of=log=>D.problems(log,d,path.join(d,'r')).map(x=>[x.file,x.line,x.message]);
 assert.deepEqual(of('error: part:2: Undefined control sequence\nerror: main.tex:3: Missing $ inserted\nerror: halted on error'),[['r/part.tex',2,'Undefined control sequence'],['r/main.tex',3,'Missing $ inserted']]);
});
test('colour tokens per language',()=>{
 const of=(e,s)=>D.tokens(e,s).map(([a,b,c])=>[s.slice(a,b),c]);
 assert.deepEqual(of('py','x = 10_000 # hi\ndef f(): return "a#b"'),[['10_000','number'],['# hi','comment'],['def','keyword'],['return','keyword'],['"a#b"','string']]);
 assert.deepEqual(of('py','"""a\nb"""\n1'),[['"""a\nb"""','string'],['1','number']]);
 assert.deepEqual(of('c','#include <x>\n/* a\nb */ int y;// z'),[['#include','keyword'],['/* a\nb */','comment'],['int','keyword'],['// z','comment']]);
 assert.deepEqual(of('tex','\\frac 5\\% % c'),[['\\frac','keyword'],['\\%','keyword'],['% c','comment']]);assert.deepEqual(of('txt','if 1'),[]);
});
const CIR='* t\n.param A=1\nV1 a 0 1\nX9 a 0 NOPE\nR1 a 0 {RX*2}\n.opp\n.meas dc P MAX v(a)\n.meas dc Q WHEN v(a)=\'P*2\'\n';
test('ngspice errors link to the file line, not the expanded netlist line',()=>{
 const at=log=>D.problems(log,'/p','/p',{file:'sim/a.cir',text:CIR}).map(x=>[x.file,x.line]);
 assert.deepEqual(at('Error: unknown subckt: x9 a 0 nope\n    in line no. 44'),[['sim/a.cir',4]]);
 assert.deepEqual(at('Error in netlist line no. 19, new internal line no. 15:\nUndefined parameter [rx]'),[['sim/a.cir',5]]);
 assert.deepEqual(at('Undefined parameter [p]'),[['sim/a.cir',8]]);
 assert.deepEqual(at("Error on line 9 or its substitute:\n  .opp\n unimplemented dot command '.opp'"),[['sim/a.cir',6]]);
});
test('verdict never calls an empty or skipped test run a pass',()=>{
 const v=(log,code=0,ended='')=>D.verdict('pytest',{log,code,ended});
 assert.equal(v('no tests ran in 0.00s',5).state,'warn');assert.equal(v('2 skipped in 0.01s').state,'warn');
 assert.deepEqual(v('1 failed, 1 passed in 0.04s',1),{state:'bad',text:'1 failed, 1 passed'});assert.equal(v('3 passed in 0.1s').pass,true);
 assert.equal(D.verdict('',{log:'',code:0}).pass,undefined);assert.equal(D.verdict('',{log:'',code:null,ended:'stopped'}).state,'warn');
 assert.equal(D.verdict('spice',{log:' meas dc q find failed!\n',code:0}).state,'warn');
});
test('numbers: a SPICE value is compared only with itself; other output only when it moved',()=>{
 const run=(p,v)=>`pmax_uw             =  ${p} at=  2.80000e+00\nvmpp                =  ${v} with=  ${p}\nTotal elapsed time (seconds) = 0.038 `;
 assert.deepEqual(D.numbers('spice',run('4.20005e+01','2.80000e+00')).map(n=>[n.text,n.also,n.was]),[['pmax_uw = 42.001','at 2.8',''],['vmpp = 2.8','with 42.001','']]);
 assert.deepEqual(D.numbers('spice',run('1.13077e+04','2.80000e+00'),run('4.20005e+01','2.80000e+00')).map(n=>n.was),['was 42.001','unchanged']);
 assert.deepEqual(D.numbers('','usable 29.4 uW\nsame 1','usable 20.1 uW\nsame 1'),[{text:'usable 29.4 uW',also:'',was:'was 20.1'}]);
});
test('missing package names the interpreter and safe commands; local modules are not packages',t=>{
 const d=temp(t),o={platform:'win32',uv:null};const a=D.missingPackage("ModuleNotFoundError: No module named 'cv2'",d,'C:\\py.exe',['a.py'],o);
 assert.deepEqual(a.commands.slice(1),['py -m venv .venv','.venv\\Scripts\\python.exe -m pip install opencv-python']);
 assert.equal(D.missingPackage("No module named 'util'",d,'x',['lib/util.py'],o),null);
 put(d,'.venv/pyvenv.cfg','');assert.deepEqual(D.missingPackage('x: No module named pytest',d,'x',['requirements.txt'],{platform:'darwin',uv:'/uv'}).commands.slice(1),['uv pip install --python .venv/bin/python -r requirements.txt']);
});
test('snapshot follows source; figures report age; generated trees hidden; tests and shell recognised',t=>{
 const d=temp(t);put(d,'p/main.tex','\\includegraphics[width=1cm]{fig}\n% \\includegraphics{old}');put(d,'p/fig.png','x');put(d,'a.py','1');put(d,'build/CMakeCache.txt','');put(d,'build/x.c','');
 const files=D.list(d).files;assert(!files.some(f=>f.startsWith('build')));const one=D.snapshot(d,files);
 fs.utimesSync(path.join(d,'p/fig.png'),1,1);assert.deepEqual(D.figures(d,'p/main.tex',files).map(f=>[f.file,f.later]),[['p/fig.png','a.py']]);
 put(d,'a.py','2');assert.notEqual(D.snapshot(d,files),one);
 const find={tool:x=>'/x/'+x,find:()=>null};assert.equal(D.recipe(d,'test_a.py','def test_a(): pass',{find}).kind,'pytest');assert.equal(D.recipe(d,'test_a.py','x=1',{find}).kind,undefined);
 assert.equal(D.recipe(d,'b.sh','',{find}).steps[0][0],'/x/bash');
 assert.equal(D.finder(null,{platform:'win32',dirs:['C:\\WINDOWS\\system32','C:\\Git'],exists:()=>true}).tool('bash'),'C:\\Git\\bash.exe');
});
test('toolchain ngspice and bash really run',async t=>{
 const d=temp(t);put(d,'s/a.cir','* t\nV1 a 0 1\nR1 a 0 {RX}\n.op\n.end\n');put(d,'b.sh','echo sh-ok');
 if(D.recipe(d,'b.sh','').steps)assert.equal((await run(d,'b.sh')).log.trim(),'sh-ok');
 if(!D.recipe(d,'s/a.cir','').steps)return t.skip('no ngspice');
 const r=await run(d,'s/a.cir');assert.notEqual(r.code,0);assert.equal(D.problems(r.log,d,d,{file:'s/a.cir',text:D.read(d,'s/a.cir').text})[0].line,3);
});
