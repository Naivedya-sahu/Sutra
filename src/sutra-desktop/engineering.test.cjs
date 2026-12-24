const test=require('node:test'),a=require('node:assert/strict');
const E=require('./src-sutra/engineering.cjs'),W=require('./src-sutra/workflow.cjs');
const item=(id,dependsOn=[],estimateDays=1,done=false,project='A')=>({id,title:id,project,done,estimateDays,dependsOn});
test('critical chain, missing estimates and cross-project dependencies',()=>{
 const g=E.graph([item('b',['a'],null),item('c',['b'],3,false,'B'),item('a'),item('d',['z'])]);
 const r=E.analyse(g);a.deepEqual(r.ready,['a']);a.deepEqual(r.unknown,[{id:'d',dep:'z'}]);a.deepEqual(r.criticalPath,{ids:['a','b','c'],days:4,unknownEstimates:['b']});a.equal(E.crossProject(g).length,1);
 a.deepEqual(E.analyse(E.graph([item('y'),item('x',['done']),item('done',[],5,true)])).ready,['x','y']);
 a.deepEqual(E.analyse(E.graph([item('y'),item('x')])).criticalPath.ids,['x']);a.deepEqual(E.analyse(E.graph([])).criticalPath.ids,[]);
});
test('cycles once, duplicate IDs rejected, fenced tasks ignored',()=>{
 const r=E.analyse(E.graph([item('a',['b']),item('b',['a']),item('c',['d']),item('d',['e']),item('e',['c'])]));
 a.deepEqual(r.cycles,[['a','b'],['c','d','e']]);a.equal(r.criticalPath.days,0);a.throws(()=>E.graph([item('a'),item('a')]));
 const [t]=E.tasks('P','~~~\n- [ ] example [id:: x]\n~~~\n- [x] Route [id:: PCB] [after:: A, B] [days:: 1.5]');a.equal(t.done,true);a.equal(t.estimateDays,1.5);a.deepEqual(t.dependsOn,['A','B']);
});
test('waveform statistics; no blind pairing',()=>{
 const csv='s,V\n0,-3\n1,4\n',r=E.compare(csv,'s,V\n0,-2\n1,5\n','V',-3,4);a.equal(r.a.mean,.5);a.equal(r.a.pp,7);a.ok(Math.abs(r.a.rms-Math.sqrt(12.5))<1e-12);a.equal(r.b.outside,1);a.equal(r.delta,1);
 for(const bad of ['s,V\n0,\n1,2','s,V\n0,3\n2,4','s,V\n1,0\n1,1','s,V\n0,Infinity\n1,0'])a.throws(()=>E.compare(csv,bad,'V'));
});
test('raw properties retain unrelated keys, comments, BOM, CRLF and body; refuse ambiguity',()=>{
 const s='\ufeff---\r\n# note\r\nkeep: [one, two] # hold\r\nstatus: old # review\r\n---\r\nbody';
 const parse=x=>Object.fromEntries([...x.matchAll(/^(\w+): (.*?)(?: #.*)?$/gm)].map(([,k,v])=>[k,v.startsWith('"')?JSON.parse(v):v]));
 a.equal(W.properties(s,x=>x.status='done',parse),s.replace('status: old','status: "done"'));a.throws(()=>W.properties(s.replace('status:','status: repeated\r\nstatus:'),x=>x.status='done',parse));
});
test('move once retains original cadence and reverses without editing other lines',()=>{
 const P=require('./src-sutra/planning.cjs'),file={path:'Tasks.md'},v={getAbstractFileByPath:()=>file};
 const s='- [ ] Scope 🔁 every week 📅 2026-12-17\r\nkeep\r\n';
 const task=(src,due)=>({file,line:0,rec:'every week',due,raw:src.split('\r\n')[0],sourceRevision:P.revision(file.path,src)});
 const moved=P.exception(v,task(s,'2026-12-17'),s,'2026-12-18');const t=task(moved,'2026-12-18');
 a.equal(P.anchor(moved,t),'2026-12-17');a.equal(P.exception(v,t,moved,null,true),s);a.throws(()=>P.exception(v,t,moved,'2026-12-24'));
});
test('rollover catches sleep, no implicit clock-back or carry',()=>{a.deepEqual(W.roll('2026-12-01','2026-12-04'),['2026-12-02','2026-12-03','2026-12-04']);a.deepEqual(W.roll('2026-12-04','2026-12-02'),[])});
