'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),os=require('os'),path=require('path');
const S=require('./src-sutra/sheet.cjs'),D=require('./src-sutra/devcore.cjs');
const temp=t=>{const d=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'sheet-')));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));return d};
const F='```',cell=(l,c)=>`${F}${l}\n${c}\n${F}\n`;
const has=(id,t)=>D.finder(null).tool(id)||(t.skip('no '+id),false);
test('only closed fences naming just a language are cells',()=>{
 const text='# T\n'+cell('python','a=1')+cell('python example','no')+cell('','no')+cell('constructor','no')+'~~~c\nint x;\n~~~\n'+F+'python\nopen';
 assert.deepEqual(S.cells(text).map(c=>[c.kind,c.line,c.end,c.code]),[['py',2,4,'a=1'],['c',14,16,'int x;']]);
 assert.equal(S.runnable('# notes only'),false);
});
test('Python cells share variables, show a last value and report the sheet line',async t=>{
 if(!has('python',t))return;const d=temp(t),text='# T\n'+cell('python','r = 4700\nr * 2')+'words\n'+cell('python','print("r is", r)\nboom')+cell('python','print("never")');
 fs.writeFileSync(path.join(d,'a.md'),text);const r=await S.run(d,'a.md',text).done;
 assert.equal(r.cells[0].log.trim(),'9400');assert.match(r.cells[1].log,/r is 4700/);assert.equal(r.cells[2].state,'wait');
 assert.deepEqual(r.cells[1].found.map(p=>[p.file,p.line]),[['a.md',9]]);assert.equal(r.state,'bad');assert.doesNotMatch(r.cells[1].log,/run\.py/);
});
test('Python syntax error lands on its cell and line',async t=>{
 if(!has('python',t))return;const d=temp(t),text=cell('python','x = 1')+cell('python','y = (');
 fs.writeFileSync(path.join(d,'a.md'),text);const r=await S.run(d,'a.md',text).done;
 assert.equal(r.cells[0].state,'good');assert.deepEqual([r.cells[1].state,r.cells[1].found[0]?.line],['bad',5]);
});
test('C cell uses project headers; its errors point at the sheet',async t=>{
 if(!has('cc',t))return;const d=temp(t);fs.writeFileSync(path.join(d,'p.h'),'#define V 7\n');
 const go=async c=>{const text='notes\n\n'+cell('c',c);fs.writeFileSync(path.join(d,'a.md'),text);return (await S.run(d,'a.md',text).done).cells[0]};
 assert.equal((await go('#include <stdio.h>\n#include "p.h"\nint main(void){printf("%d",V);return 0;}')).log,'7');
 const bad=await go('int main(void){\nreturn nope;}');assert.equal(bad.state,'bad');assert.deepEqual(bad.found.filter(p=>p.severity==='error').map(p=>[p.file,p.line])[0],['a.md',5]);
});
test('SPICE cell measures and links errors',async t=>{
 if(!has('spice',t))return;const d=temp(t),go=async c=>{const text='x\n'+cell('spice',c);fs.writeFileSync(path.join(d,'a.md'),text);return (await S.run(d,'a.md',text).done).cells[0]};
 assert.equal((await go('* t\nV1 a 0 1\nR1 a 0 1k\n.dc V1 0 2 1\n.meas dc top MAX v(a)\n.end')).numbers[0].text,'top = 2');
 assert.deepEqual((await go('* t\nV1 a 0 1\nR1 a 0 {RX}\n.op\n.end')).found.map(p=>[p.file,p.line]),[['a.md',5]]);
});
test('stopping ends a running sheet',async t=>{
 if(!has('python',t))return;const d=temp(t),text=cell('python','import time\nprint("go",flush=True)\ntime.sleep(60)');fs.writeFileSync(path.join(d,'a.md'),text);
 let job;const went=new Promise(ok=>{job=S.run(d,'a.md',text,{onCell:(n,o)=>o.log.includes('go')&&ok()})});await went;job.stop();const r=await job.done;assert.equal(r.text,'stopped');assert.equal(r.state,'warn');
});
test('automatic log keeps one line per file, outcome and day, and leaves the rest alone',()=>{
 const base='# P\n\n## Engineering log\n- **Decision** · 2026-01-01 10:00:00 · Decision: keep\n\n## After\nx\n',x={file:'a.md',state:'good',finding:'v 1',revision:'src-1',now:'2026-01-02 10:00:00'};
 const one=S.record(base,x),two=S.record(one,{...x,finding:'v 2',now:'2026-01-02 11:00:00'}),bad=S.record(two,{...x,state:'bad'}),next=S.record(two,{...x,now:'2026-01-03 09:00:00'});
 assert.equal(two.match(/\*\*Run\*\*/g).length,1);assert.match(two,/Shown: v 2 • Source: src-1 • Runs: 2/);assert.equal(bad.match(/\*\*Run\*\*/g).length,2);assert.equal(next.match(/\*\*Run\*\*/g).length,2);
 assert.equal(two.split('\n').filter(l=>!l.includes('**Run**')).join('\n'),base);
 assert.equal(S.record(base.replaceAll('\n','\r\n'),x).replaceAll('\r\n','').includes('\n'),false);
 assert.match(S.record('# P\n',x),/^# P\n\n## Engineering log\n- \*\*Run\*\*/);
});
test('snippets round trip, even with fences inside; duplicate names refused',()=>{
 const a=S.addSnippet('# Snippets\n','ring buffer','c','int a;'),b=S.addSnippet(a,'doc','md','```c\nx\n```');
 assert.deepEqual(S.snippets(b).map(s=>[s.name,s.kind,s.code]),[['ring buffer','c','int a;'],['doc','md','```c\nx\n```']]);assert.throws(()=>S.addSnippet(b,'doc','md','y'),/exists/);
});
test('colours stay in range and ordered',()=>{
 const text='# Head\nsee [[Ohm]]\n'+cell('python','x = 1 # note');let last=0;
 for(const [a,b] of S.tokens(text)){assert(a>=last&&b>a&&b<=text.length);last=b}assert(S.tokens(text).some(x=>x[2]==='link'));
});
