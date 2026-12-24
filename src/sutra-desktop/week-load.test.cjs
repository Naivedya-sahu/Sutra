const test=require('node:test'),a=require('node:assert/strict');
const {week}=require('./src-sutra/planning.cjs');
const today='2026-12-19',tomorrow='2026-12-20';
const task=(line,at,minutes,sched=today)=>({file:{path:'Study.md'},line,at,sched,raw:minutes?`- [ ] Study [minutes:: ${minutes}]`:'- [ ] Study'});
test('daily totals include unknowns; overlaps exclude touching endpoints and aliases',()=>{
 const first=task(0,'9:00',60),tasks=[first,first,task(1,'09:15',10),task(2,'10:00',20),task(3,null,null,tomorrow)];
 const r=week(tasks,today,60);
 a.equal(r.balance,-30);a.equal(r.unknown,1);
 a.deepEqual(r.days.map(d=>[d.date,d.minutes,d.unknown,d.conflicts]),[[today,90,0,2],[tomorrow,0,1,0]]);
 a.deepEqual(r.rows.filter(x=>x.conflict).map(x=>x.t.line),[0,1]);
});
test('calendar event competes for time but is not subtracted from user-provided task capacity',()=>{
 const r=week([task(0,'10:00',15),task(1,'11:00'),task(2,'11:00')],today,60,date=>date===today?[{start:'09:30',end:'10:05'}]:[]);
 a.equal(r.balance,45);a.equal(r.days[0].conflicts,3);a.equal(r.rows[0].eventConflict,true);
});
test('midnight crossings, bad time, schedule beyond deadline and duplicate estimates',()=>{
 const r=week([task(0,'23:55',15),task(1,'00:05',5,tomorrow),{...task(2,'24:60',10,tomorrow),due:today},{...task(3),raw:'[minutes:: 10] [minutes:: bad]'}],today,null);
 a.deepEqual(r.days.map(d=>d.conflicts),[1,1]);a.equal(r.rows.find(x=>x.t.line===2).afterDue,true);a.equal(r.invalidTimes,1);a.equal(r.unknown,1);
});
