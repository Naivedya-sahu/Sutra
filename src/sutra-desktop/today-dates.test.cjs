const test=require('node:test'),a=require('node:assert/strict');
const code=require('node:fs').readFileSync(require.resolve('./src-sutra/main.js'),'utf8');
const methods=['dailyItems','horizon','dayState','vDay'].map(name=>{
 const i=code.indexOf(`  ${name}(`);a.ok(i>0);return code.slice(i,code.indexOf('\n  }',i)+4);
});
const helper=code.match(/^const actionDay = .*$/m)?.[0]||'';
const View=Function('moment','relDay',`${helper}\nreturn class {${methods.join('\n')}}`)(day=>({format:()=>day}),day=>day);
const today='2026-12-18',later='2026-12-22';
const v=Object.assign(new View(),{today:()=>today,eventsOn:()=>[],daily:()=>[],cfg:{choreAreas:[]},plugin:{cfg:{}}});v.S=v;
const task={text:'Derive',sched:today,due:later,at:'10:00',checked:false};
const data=(...tasks)=>({tasks,deadlines:[],habits:[]});
test('scheduled work appears once in Today before deadline and in the Today horizon',()=>{
 a.deepEqual(v.dailyItems(data(task)).map(x=>x.t),[task]);a.equal(v.horizon(task),'today');
 a.equal(v.dailyItems(data({...task,sched:later,due:today})).length,1);
});
test('both calendar dates visible; time reminder only on scheduled day',()=>{
 const D=data(task),start=v.dayState(D,today),end=v.dayState(D,later);
 a.deepEqual(start.tk,[task]);a.deepEqual(end.tk,[task]);a.deepEqual(start.rem,[['10:00','Derive']]);a.deepEqual(end.rem,[]);
});
test('coincident dates, deadline-only tasks, checked and daily-plan boundaries',()=>{
 for(const sched of [undefined,later]){const d=v.dayState(data({...task,sched}),later);a.equal(d.tk.length,1);a.equal(d.rem.length,1)}
 a.equal(v.dailyItems(data({...task,checked:true,done:'2026-12-17'},{...task,plan:true,day:later},{...task,sched:later})).length,0);
 a.equal(v.dailyItems(data({...task,checked:true,done:today}))[0].done,true);
});
test('opening a day lists scheduled and due work once with daily plans and completed history',()=>{
 const view=Object.create(v), rows=[];
 view.card=()=>({createDiv:()=>({createSpan(){},remove(){}})});
 view.list=(_,items,render)=>items.forEach(item=>render(null,item));
 view.taskRow=(_,t)=>rows.push(t);view.adder=()=>{};
 const plan={plan:true,day:today}, done={checked:true,done:today};
 const same={...task,due:today}, startOnly={...task,due:null};
 const D=data(task,same,startOnly,plan,done,{checked:true,sched:today,done:later});
 view.vDay(null,D,today);a.deepEqual(rows,[task,same,startOnly,plan,done]);
 rows.length=0;view.vDay(null,D,later);a.deepEqual(rows,[task,D.tasks[5]]);
});
