const assert=require('node:assert/strict');
const {revision,changeLine,saveSchedule}=require('./src-sutra/planning.cjs');
const file={path:'test.md'},vault={getAbstractFileByPath:()=>file};
(async()=>{
 for(const [prefix,allowed] of [['```\n    ```\n',false],['```\n   ```\n',true],['~~~\n\t~~~\n',false],['~~~\n~~~\n',true]]){
  const raw='- [ ] Note 📅 2026-12-12',text=prefix+raw,t={raw,line:2,file,sourceRevision:revision(file.path,text)};
  const run=()=>changeLine(vault,t,text,()=>'- [x] Note');
  if(allowed)assert.equal(run(),prefix+'- [x] Note');else assert.throws(run,/ambiguous/);
 }
 for(const raw of ['- [ ] See [[📅 2026-12-12]]','- [ ] See [log](https://example.invalid/📅2026-12-12)','- [ ] See [[⏳ 2026-12-12]]']){
  let current=raw;vault.process=async(f,fn)=>{current=fn(current)};
  await assert.rejects(saveSchedule(vault,{file,raw,line:0,sourceRevision:revision(file.path,raw)},'2026-12-18'));
  assert.equal(current,raw);
 }
 console.log('R3_SAFETY_OK');
})();