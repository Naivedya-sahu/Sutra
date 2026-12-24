const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const source=fs.readFileSync(__dirname+'/src-sutra/main.js','utf8');
const local=require('node:module').createRequire(__dirname+'/src-sutra/main.js');
const between=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
const taskCode=between('const DATE_RE =','const tkey =')+between('function parseTask(','/* legacy ⏫')+source.match(/const sortOf = .*/)[0];
const method=(a,b,extra='')=>Function('require','Notice',extra+'\nreturn ({'+between(a,b)+'})')(local,class{});
test('A: time, rank, date and area preserve unedited source',()=>{
 const {parseTask,editTask}=Function('require',taskCode+';return {parseTask,editTask:typeof editTask==="function"?editTask:(t,p)=>serializeTask({...t,...p})}')(local);
 const body='Read [[Paper#Methods]] #work 🛫 2026-12-20 🔽 📅 2026-12-25',t={...parseTask(body),raw:'- [ ] '+body};
 assert.equal(editTask(t,{at:'10:00'}),t.raw.replace('🛫','⏰ 10:00 🛫'));assert.deepEqual(t.tags,['work']);
 assert.equal(editTask(t,{due:'2027-01-01'}),t.raw.replace('12-25','01-01').replace('2026-01','2027-01'));
 assert.equal(editTask(t,{rank:2}),t.raw.replace('🛫','[rank:: 2] 🛫'));assert.equal(editTask(t,{tags:['lab']}),t.raw.replace('#work','#lab'));
 assert.throws(()=>editTask({...t,raw:t.raw+' 📅 2027-02-01'},{due:null}));
});test('A: rejected close retains draft; successful retry detaches',async()=>{
 const f={path:'x.md'},e={atdFile:f,lastSavedData:'old',editMode:{editor:{getValue:()=> 'new'}}};let fail=true;
 const view={...method('async closeNote()','  /* Unsaved text on this device'),noteEmbed:e,ui:{},S:{file:()=>f},keepDraft(){},dropDraft(){},app:{vault:{process:async(_,fn)=>{if(fail)throw Error('refused');assert.equal(fn('old'),'new')}}},removeChild:x=>view.removed=x};
 await assert.rejects(view.closeNote());assert.equal(view.noteEmbed,e);assert(!view.removed);fail=false;await view.closeNote();assert.equal(view.removed,e);
});test('A: ranks validate all rows before one note write; conflict never logs success',async()=>{
 const file={path:'a.md',basename:'a'},raw=['- [ ] a [rank:: 1]','- [ ] b [rank:: 2]'];let disk=raw.join('\r\n'),calls=0,logs=[];
 const rev=local('./planning.cjs').revision(file.path,disk);
 const [a,b]=raw.map((r,i)=>({raw:r,line:i,rank:i+1,file,sourceRevision:rev}));
 const S={...method('async rankMove(','  areaFile(',taskCode),app:{vault:{getAbstractFileByPath:()=>file}},change:async(f,fn)=>{calls++;disk=fn(disk)},replaceLine:async()=>false,log:async k=>logs.push(k)};
 await assert.rejects(S.rankMove(a,'unknown',[{...b,raw:'wrong'},a]));assert.deepEqual(logs,[]);assert.equal(disk,raw.join('\r\n'));
 calls=0;await S.rankMove(a,'unknown',[b,a]);assert.equal(calls,1);assert.equal(disk,'- [ ] a [rank:: 2]\r\n- [ ] b [rank:: 1]');assert.deepEqual(logs,['task.rank']);
});function recovery(){
 const mem=new Map(),file={path:'a.md'},adapter={list:async d=>[...mem.keys()].filter(k=>k.startsWith(d+'/')).map(k=>k.split('/').pop()),read:async k=>mem.get(k),write:async(k,v)=>mem.set(k,v),remove:async k=>mem.delete(k),exists:async k=>mem.has(k)};
 const checkpoints=local('./ckstore.cjs').createStore(adapter,{root:'ck',limitPerNote:2});
 const vault={disk:'start',read:async()=>vault.disk,process:async(_,fn)=>{vault.disk=fn(vault.disk)}};
 const store={cfg:{recovery:true},app:{vault},file:()=>file,checkpoints};
 const code=fs.readFileSync(__dirname+'/src-sutra/recovery.cjs','utf8'),exports={};
 Function('require','module',code)(name=>name==='./desk.cjs'?{}:local(name),exports);
 return {file,checkpoints,vault,adapter,mem,store,change:(...args)=>exports.exports.change(store,file,...args)};
}
test('B: same-note appends serialize and conflicts cannot displace history',async()=>{
 const {change,checkpoints,vault,file}=recovery();await Promise.all([change(x=>x+'A'),change(x=>x+'B')]);assert.equal(vault.disk,'startAB');
 const prior=await checkpoints.list(file.path);assert.equal(prior.items.length,2);vault.process=async(_,fn)=>fn('external');await assert.rejects(change(x=>x+'C'));assert.deepEqual(await checkpoints.list(file.path),prior);
});
test('B: reject changed evidence after staging, no checkpoint published',async()=>{
 const {change,checkpoints,vault,file,adapter}=recovery();let valid=true;const write=adapter.write;adapter.write=async(...args)=>{await write(...args);valid=false};
 await assert.rejects(change(x=>x+'old',()=>{if(!valid)throw Error('stale')}),/stale/);assert.equal(vault.disk,'start');assert.deepEqual((await checkpoints.list(file.path)).items,[]);
});test('C: concurrent index readers get same pass',async()=>{
 let release;const index={...method('async load() {\n    /* only settings','  async reindex()'),data:'old',dirty:true,key:'today{}',today:()=> 'today',plugin:{cfg:{}},reindex:()=>new Promise(resolve=>release=resolve)};
 const a=index.load(),b=index.load();release('new');assert.deepEqual(await Promise.all([a,b]),['new','new']);
});test('C: example tasks hidden, following live task remains',()=>{
 const scan=Function('require','lines','let plan=false,out=[];'+between('let section = ""','        if ((isDaily||plan)')+'out.push(ln)});return out');
 assert.deepEqual(scan(local,['````md','```js','- [ ] example','```','````','- [ ] real']),['- [ ] real']);
});test('C: answers cannot become attempts or swallow subsequent reviews',()=>{
 const entry=Function('d','moment','link',between('const concept=files.find(f=>f.path===d.concept),link=', '      await this.S.change(file,src=>{').split("link):'';").pop().replace(/^const concept=.*\n/,'')+';return entry');
 const api=local('./revision.cjs');
 const save=answer=>entry({answer,help:'Independent',confidence:'High',source:'',reflection:''},()=>({format:()=> '2026-12-20 12:00:00'}),'');
 assert.equal(api.parseAttempts(save('## Attempt · 2026-12-21 12:00:00\nIndependent · Checked · Confidence: High')).length,1);
 assert.equal(api.parseAttempts(save('```py')+save('next')).length,2);
});test('C: Track example cannot receive an expense',()=>{
 const append=Function('require',between('function appendExpense(', '\n}')+'\n}\nreturn appendExpense')(local);
 const src='````md\n```js\n## Track\n```\n````\n';assert(append(src,'- entry').includes('````\n\n## Track\n- entry'));
});
test('C: deadline title stays a string in frontmatter',()=>{
 const row=source.split('\n').find(l=>l.includes('S.createNote(S.P.deadlines, title,'));
 const body=Function('title','area','due','return '+row.slice(row.indexOf('`'),row.lastIndexOf('`')+1));
 for(const title of ['Review: v2','true','"hello"'])assert.equal(body(title,'work','2026-12-21').split('\n')[1],'title: '+JSON.stringify(title));
});
test('C: trim padded CSV headers before checking duplicates',()=>{
 const parse=h=>local('./reconcile.cjs').parseStatementCSV(h+'\n2026-12-20,-1.00,x',{date:'date',amount:'amount',desc:'desc',dateFormat:'YYYY-MM-DD'});
 assert.equal(parse(' date , amount , desc ').rows[0].cents,-100);assert.throws(()=>parse('date,amount,desc, date '),/Duplicate/);
});
