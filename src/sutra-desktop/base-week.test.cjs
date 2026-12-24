const assert=require('node:assert/strict');
const {week}=require('./src-sutra/planning.cjs');
const t={file:{path:'work.md'},line:4,raw:'- [ ] X [minutes:: 25] 📅 2026-12-17',due:'2026-12-17'};
const r=week([t,t,{...t,line:1,raw:'unknown',due:'2026-12-20'},{...t,line:2,due:'2026-12-16'},{...t,line:3,checked:true,due:'2026-12-15'},{...t,line:6,due:'2026-12-21'}],'2026-12-17',20);
assert.deepEqual([r.minutes,r.balance,r.unknown,r.overdue.length,r.rows.length],[25,-5,1,1,2]);
assert.equal(week([t],'2026-12-17',null).balance,null);
assert.equal(week([{...t,sched:'2026-12-18'}],'2026-12-17',30).rows[0].date,'2026-12-18');
assert.throws(()=>week([], '2026-02-29',10));assert.throws(()=>week([], '2026-12-17',-1));
console.log('WEEK_OK');