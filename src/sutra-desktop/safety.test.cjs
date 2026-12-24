const test=require('node:test'),assert=require('node:assert/strict');
const {addDoc}=require('./src-sutra/toolshelf.cjs');
const {revision,skipOnce}=require('./src-sutra/planning.cjs');
test('a competing manual added while reading bytes stays untouched',async()=>{
 let exists=false,writes=0;
 const vault={getAbstractFileByPath:p=>!p.endsWith('.md')||exists,createBinary:async()=>{writes++}};
 const doc={name:'guide.md',size:1,arrayBuffer:async()=>{exists=true;return Uint8Array.of(65).buffer}};
 await assert.rejects(addDoc(vault,'Python',doc),/Already exists/);assert.equal(writes,0);
});
test('unindexed disk collision and late folder collision both refuse the write',async()=>{
 for(const stage of ['disk','folder']){
  let created=false,writes=0;
  const vault={getAbstractFileByPath:p=>p.endsWith('.md')?created:null,adapter:{exists:async()=>stage==='disk'},
   createFolder:async()=>{created=stage==='folder'},createBinary:async()=>{writes++}};
  await assert.rejects(addDoc(vault,'Python',new File(['new'],'guide.md')),/Already exists/);
  assert.equal(writes,0);
 }
});
test('concurrent imports share a destination guard; a failed write releases it',async()=>{
 const {createFresh}=require('./src-sutra/toolshelf.cjs');let writes=0,release;
 const gate=new Promise(r=>release=r),path='Files/test.pdf',data=Uint8Array.of(65).buffer;
 const vault={getAbstractFileByPath:()=>null,adapter:{exists:async()=>false},createBinary:async(p,b)=>{
  assert.equal(p,path);assert.equal(b,data);if(++writes===1){await gate;throw Error('Disk full')}return {path:p};
 }};
 const first=assert.rejects(createFresh(vault,path,data),/Disk full/);
 try{await assert.rejects(createFresh(vault,path.toUpperCase(),data),/Already exists/)}finally{release()}
 await first;assert.deepEqual(await createFresh(vault,path,data),{path});assert.equal(writes,2);
});
test('skip one indexed occurrence preserves CRLF, refuses stale repeat',()=>{
 const file={path:'A.md'},vault={getAbstractFileByPath:()=>file};
 const raw='- [ ] A 🔁 every day 📅 2026-12-16',src=raw+'\r\nkeep\r\n';
 const t={file,line:0,raw,due:'2026-12-16',sourceRevision:revision(file.path,src)};
 const skip=text=>skipOnce(vault,t,text,t.due,'2026-12-17');
 assert.equal(skip(src),raw.replace('16','17')+'\r\n  - Skipped · 2026-12-16 → 2026-12-17\r\nkeep\r\n');
 assert.throws(()=>skip(src+'edit'),/changed|Ambiguous/);
});
