const test=require('node:test'),a=require('node:assert/strict');
const {courseTasks,addReview}=require('./src-sutra/revision.cjs');
const review='- [ ] Review [[Cutoff]] · Lab #sutra-review ⏳ 2026-12-19';
for(const [name,markdown,open] of [
 ['CRLF live and checked', '## Tasks\r\n- [ ] Review X #sutra-review ⏳ 2026-12-19\r\n- [x] Ship release notes\r\n',1],
 ['tilde fence before real review','## Tasks\n~~~\n## Tasks\n~~~\n- [ ] Review Y #sutra-review ⏳ 2026-12-19\n',1],
 ['H1 ends course tasks','## Tasks\n- [ ] Review Z #sutra-review ⏳ 2026-12-19\n# Unrelated\n\n- [ ] Stray task after H1\n',1],
 ['YAML multiline and fenced sample','---\ntitle: fixture\ndescription: |\n  multi\n  line\n---\n## Tasks\n```text\n- [ ] Review F #sutra-review ⏳ 2026-12-19\n```\n',0]
])test(name,()=>a.equal(courseTasks(markdown).filter(t=>!t.checked).length,open));
test('only task rows in live Tasks sections count; source line and CRLF survive',()=>{
 const src=['## Tasks','> '+review,'~~~',review,'~~~',review,'# Answer',review].join('\r\n');
 a.deepEqual(courseTasks(src).map(t=>[t.line,t.raw]),[[5,review]]);
 a.equal(addReview(src,review),src);
});
test('example reviews never suppress explicit scheduling or create duplicates',()=>{
 const src=['# Cutoff','```md','## Tasks',review,'```','## Attempt',review].join('\n');
 const next=addReview(src,review);a.equal(courseTasks(next).length,1);
 a.equal(addReview(next,review),next);a.ok(next.startsWith(src));
});
test('completed review permits one new review, without duplicating the section',()=>{
 const src='## Tasks\r\n'+review.replace('[ ]','[x]')+'\r\n## Attempt\r\nKeep\r\n';
 const next=addReview(src,review);a.equal(next.split('## Tasks').length,2);
 a.equal(courseTasks(next).filter(t=>!t.checked).length,1);
 a.equal(next.replace(review+'\r\n',''),src);
});
test('open fences do not break indexing but refuse hidden review writes',()=>{
 const src='## Tasks\n- [ ] Keep\n```\n'+review;
 a.equal(courseTasks(src).length,1);a.throws(()=>addReview(src,review),/Close/);
});
