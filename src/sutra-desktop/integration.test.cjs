const test=require('node:test'), assert=require('node:assert/strict');
const {editSection}=require('./src-sutra/textsafe.cjs');
const rev=require('./src-sutra/revision.cjs');
test('reject fractions of a cent, unsafe values and malformed groups',()=>{
 const {rows,errors}=require('./src-sutra/reconcile.cjs').parseStatementCSV('date,amount,desc\n2026-01-01,1.005,a\n2026-01-01,99999999999999999,b\n2026-01-01,"1,00",c\n2026-01-01,-12.03,d',{date:'date',amount:'amount',desc:'desc',dateFormat:'YYYY-MM-DD'});
 assert.equal(errors.length,3);assert.deepEqual(rows.map(x=>x.cents),[-1203]);
});
test('missing explicit upstream path must not select a namesake',()=>{
 const T=require('./src-sutra/trace.cjs');assert.equal(T.check(T.build([{path:'X.md',kind:'claim',derivesFrom:['[[Missing/Y]]']},{path:'Other/Y.md',kind:'paper'}]),['paper','claim']).broken.length,1);
});
test('only exact, unambiguous sections outside Markdown examples',()=>{
 const body='## Backlog\nkeep\n~~~js\n## Log\n~~~\n## Log\nold\n';
 assert.equal(editSection(body,'Log',b=>[...b,'new']),body+'new\n');
 assert.throws(()=>editSection('## Log\n## Log','Log',()=>[]),/Duplicate/);
});
test('attempts cannot borrow a later section or use nonexistent dates',()=>{
 const fake='## Attempt · 2026-02-30 01:02:03\nAlone · Checked · Confidence: Low\n';
 assert.deepEqual(rev.parseAttempts(fake+fake.replace('02-30','02-28').replace('Alone','## Notes\nAlone')),[]);
 assert.throws(()=>rev.nextReview([],{intervals:[-1],resetOn:'never'}),/POLICY/);
});
