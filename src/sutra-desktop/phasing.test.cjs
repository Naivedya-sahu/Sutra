const test=require('node:test'),a=require('node:assert/strict');
const P=require('./src-sutra/planning.cjs');
const today='2026-12-18';
const row=([phase,checked,due],i)=>({phase,checked,due,text:`M${i}`});
for(const [name,rows,current,late] of [
 ['nonadjacent phases',[['Design',true],['Build',false],['Design',false,'2026-12-01'],['Ship',true]],'Design',1],
 ['unassigned before, on and after today',[['',false,'2026-12-10'],['',false,today],['',false,'2026-12-20']],null,1],
 ['later phase done first',[['Design',false,'2026-12-10'],['Build',true,'2026-12-01']],'Design',1],
 ['all complete',[['Design',true,'2026-12-17'],['Build',true,today],['Test',true,'2026-12-20']],null,0]
])test(name,()=>{
 const r=P.phases(rows.map(row),today);a.equal(r.current,current);a.equal(r.late,late);
 a.equal(r.groups.flatMap(g=>g.rows).length,rows.length);
});
test('first open phase follows source order, not nearest date or last completion',()=>{
 const r=P.phases([['A',true],['B',false,today],['A',false,'2026-12-19'],['',false,'2026-12-17'],['C',true,'2026-12-10']].map(row),today);
 a.equal(r.current,'A');a.equal(r.late,1);a.deepEqual(r.groups.map(g=>[g.name,g.done,g.rows.length]),[['A',1,2],['B',0,1],['C',1,1],['',0,1]]);
});
test('invalid dates are not counted as overdue; no invented phase',()=>{
 const r=P.phases([['',false,'2026-02-31']].map(row),today);a.equal(r.current,null);a.equal(r.late,0);a.equal(r.invalid,1);
});
const file={path:'P.md'},vault={getAbstractFileByPath:()=>file};
function fixture(raw){const src=`## Milestones\r\n${raw}\r\n  - history\r\n`;return {src,m:{line:1,raw,file,sourceRevision:P.revision(file.path,src)}}}
test('assign, rename and detach only the phase prefix; preserve wiki links, date, history, CRLF',()=>{
 const raw='- [ ] Read [[paper#page=2|proof]] 📅 2026-12-22',prefix='[phase:: Design] ';
 const {src,m}=fixture(raw),next=P.assignPhase(vault,m,src,'Design');a.equal(next,src.replace('Read',prefix+'Read'));
 const tagged=fixture(raw.replace('Read',prefix+'Read'));a.equal(P.assignPhase(vault,tagged.m,next,''),src);
 a.equal(P.assignPhase(vault,tagged.m,next,'Test'),next.replace('Design','Test'));
 a.equal(P.phaseLabel('Read [[phase:: Safety]]').name,'');
});
test('reject stale, duplicate, unsafe, signed or malformed edits',()=>{
 const {src,m}=fixture('- [ ] Check');
 for(const x of ['X\nY','X] #tag','[phase:: Y]','📅 2026-12-31','x'.repeat(61)])a.throws(()=>P.assignPhase(vault,m,src,x));
 for(const text of [src+'more',src+m.raw])a.throws(()=>P.assignPhase(vault,m,text,'X'));
 for(const raw of ['- [x] Checked','- [ ] [phase:: ] test','- [ ] [phase:: A] [phase:: B] test']){const f=fixture(raw);a.throws(()=>P.assignPhase(vault,f.m,f.src,'X'))}
});
test('phase due date is separate from scheduled date and can be cleared without damaging the reference',()=>{
 const raw='- [ ] Verify [[Study#Setup|setup]] ⏳ 2026-12-19';
 const f=fixture(raw),set=P.assignPhase(vault,f.m,f.src,'Design','2026-12-24');
 const next=fixture('- [ ] [phase:: Design] Verify [[Study#Setup|setup]] ⏳ 2026-12-19 📅 2026-12-24');
 a.equal(set,next.src);a.equal(P.assignPhase(vault,{...next.m,due:'2026-12-24'},set,'',''),f.src);
 a.throws(()=>P.assignPhase(vault,f.m,f.src,'Design','2026-02-30'));
 for(const body of ['[[Paper|📅 2026-12-20]]','`📅 2026-12-20`','📅 2026-12-20 📅 2026-12-22','🔁 every day','📅 soon']){
  const x=fixture('- [ ] Check '+body);a.throws(()=>P.assignPhase(vault,x.m,x.src,'X',today));
 }
});
test('sign-off refuses a replaced file, moved row or duplicate even when the visible title is identical',()=>{
 const f=fixture('- [ ] Verify');a.equal(P.checkMilestone(vault,f.m,f.src),undefined);
 a.throws(()=>P.checkMilestone(vault,f.m,f.src+'external edit'));
 a.throws(()=>P.checkMilestone(vault,{...f.m,file:{...file}},f.src));
 const duplicate=f.src+'- [ ] Verify\r\n';a.throws(()=>P.checkMilestone(vault,{...f.m,sourceRevision:P.revision(file.path,duplicate)},duplicate));
});
const code=require('node:fs').readFileSync(require.resolve('./src-sutra/main.js'),'utf8');
const extract=name=>{const start=code.indexOf('  '+name+'(');a.ok(start>=0);return code.slice(start,code.indexOf('\n  }',start)+4)};
const Store=Function('parentLinktext','flat','console',`return class {${extract('linkParents')}\n${extract('async setParent')}}`)(x=>x,String,{warn(){}});
function tree(){const plans=['A','B','C'].map(title=>({title,kind:'project',file:{path:title+'.md'}}));const byPath=Object.fromEntries(plans.map(p=>[p.file.path,p]));const data={plans,byPath},store=Object.assign(new Store(),{data,app:{vault:{getAbstractFileByPath:path=>byPath[path]?.file},metadataCache:{getFirstLinkpathDest:()=>null,fileToLinktext:f=>f.path}},setFm:async()=>{store.wrote=true},log:async()=>{}});return {store,data,plans}}
test('duplicate aliases cannot silently attach to the first project',()=>{
 const {store,data,plans:[x,y,z]}=tree();x.aliases=['Demo'];y.title='demo';z.parent='DEMO';store.linkParents(data);a.equal(z.parentPath,null);a.match(z.parentErr,/ambiguous/);a.deepEqual(x.children,[]);
});
test('validate hierarchy at save, not only when opening the picker',async()=>{
 const {store,data,plans:[x,y,z]}=tree();y.parent='A';z.parent='B';store.linkParents(data);
 await a.rejects(store.setParent(x,z),/cycle/i);await a.rejects(store.setParent(x,x),/cycle/i);
 await a.rejects(store.setParent(x,{...y,file:{...y.file}}),/changed/i);a.ok(!store.wrote);
 a.equal(await store.setParent(z,x),true);a.ok(store.wrote);
});
