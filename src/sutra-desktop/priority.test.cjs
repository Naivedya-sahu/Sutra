const test=require('node:test'),a=require('node:assert/strict');
const {rename}=require('./src-sutra/trace.cjs');
const {parseAttempts}=require('./src-sutra/revision.cjs');
test('research: rename preserves heading, block reference and display label',()=>{
 const links=['[[Paper#Results|Fig. 3]]','[[Paper#^eq2]]','[[Other#Results]]'];
 const out=rename([{path:'Paper.md'},{path:'Claim.md',derivesFrom:links}],'Paper.md','Sources/Edition.md');
 a.deepEqual(out[1].derivesFrom,['[[Sources/Edition#Results|Fig. 3]]','[[Sources/Edition#^eq2]]',links[2]]);
});
test('coursework: an incomplete attempt cannot take its result from answer text',()=>{
 const h='## Attempt · 2026-12-18 10:00:00\r\n',result='Alone · Checked · Confidence: High';
 a.equal(parseAttempts(h+result).length,1);
 for(const gap of ['### Notes','Quoted example','```\r\n```'])a.deepEqual(parseAttempts(h+gap+'\r\n'+result),[]);
});
// Exercise the actual Store methods without starting Electron or loading personal notes.
const code=require('node:fs').readFileSync(require.resolve('./src-sutra/main.js'),'utf8');
const methods=['replaceLine','toggleLine','editSection','toggleMilestone','milestoneNote'].map(name=>{
 const start=code.indexOf(`  async ${name}(`);a.ok(start>0);return code.slice(start,code.indexOf('\n  }',start)+4);
});
const unstamp=code.slice(code.indexOf('function unstamp('),code.indexOf('function editTask('));
const Store=Function('require','Notice',`const {mask,outside}=require('./textsafe.cjs');${unstamp};return class {${methods.join('\n')}}`)(require('node:module').createRequire(require.resolve('./src-sutra/main.js')),class {});
const P=require('./src-sutra/planning.cjs');
function fixture(src){
 const file={path:'Project.md'},p={file},logs=[],raw='- [ ] Verify',ms={raw,line:1,text:'Verify',sourceRevision:P.revision(file.path,src)};
 const store=Object.assign(new Store(),{app:{vault:{getAbstractFileByPath:()=>file}},today:()=> '2026-12-18',log:event=>logs.push(event),change:async(_,fn)=>{store.src=fn(store.src)},src});
 return {p,ms,store,logs};
}
test('phasing: duplicate milestones never edit the first match or log a false completion',async()=>{
 const src='## Milestones\n- [ ] Verify\n- [ ] Verify\n', {p,ms,store,logs}=fixture(src);
 await store.toggleMilestone(p,ms);a.deepEqual(logs,[]);
 await a.rejects(store.milestoneNote(p,ms,'Done'),/ambiguous/i);a.equal(store.src,src);a.deepEqual(logs,[]);
});
test('phasing: keep history in order, reject stale status, preserve CRLF',async()=>{
 const src='## Milestones\r\n- [ ] Verify\r\n  - Earlier\r\n', {p,ms,store,logs}=fixture(src);
 await store.milestoneNote(p,ms,'Waiting');a.equal(store.src,src+'  - 2026-12-18 · Waiting\r\n');
 await a.rejects(store.milestoneNote(p,ms,'Waiting'),/changed/i);a.deepEqual(logs,['milestone.status']);
});
