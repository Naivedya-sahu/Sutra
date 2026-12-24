const test=require('node:test'),a=require('node:assert/strict');
const E=require('./src-sutra/engineering.cjs');
const plan=text=>E.analyse(E.graph(E.tasks('Project.md',text)));

test('an unresolved branch blocks the entire join, not independent work',()=>{
 const r=plan(`- [ ] Route [id:: route] [days:: 2]
- [ ] Parts [id:: parts] [after:: supplier] [days:: 5]
- [ ] Assemble [id:: build] [after:: route, parts] [days:: 3]
- [ ] Verify [id:: verify] [after:: build] [days:: 1]`);
 a.deepEqual(r.criticalPath.ids,['route']);
 a.equal(r.criticalPath.days,2);
 a.deepEqual(r.excluded,['build','parts','verify']);
 a.deepEqual(r.unknown,[{id:'parts',dep:'supplier'}]);
});
test('completion cuts off stale upstream blockers; cycle descendants stay excluded',()=>{
 const r=plan(`- [ ] A [id:: a] [after:: b]
- [ ] B [id:: b] [after:: a]
- [ ] C [id:: c] [after:: b] [days:: 10]
- [x] Complete [id:: done] [after:: c, missing]
- [ ] Ship [id:: ship] [after:: done] [days:: 1]`);
 a.deepEqual(r.excluded,['a','b','c']);
 a.deepEqual(r.ready,['ship']);
 a.deepEqual(r.criticalPath,{ids:['ship'],days:1,unknownEstimates:[]});
});

test('blocked-only panel explains omissions instead of promising zero days',async t=>{
 const key=require.resolve('./src-sutra/desk.cjs'),lines=[];
 const root={createEl(tag,{text}){lines.push(text)},createDiv(opts){if(opts)lines.push(opts.text);return this}};
 require.cache[key]={exports:{visible:()=>true,panel:()=>({contentEl:root}),action:(_,text)=>lines.push(text)}};
 t.after(()=>{delete require.cache[key]});
 const file={path:'Synthetic.md'};
 await E.dependencies({S:{load:async()=>{},data:{plans:[{kind:'project',file}]}},app:{vault:{read:async()=>'- [ ] Route [id:: pcb] [after:: spec]'}}});
 a.ok(lines.includes('No resolvable chain'));
 a.ok(lines.includes('Excluded from estimate: pcb'));
 a.ok(lines.includes('pcb needs spec'));
 a.ok(lines.includes('Blocked · 1'));
});
