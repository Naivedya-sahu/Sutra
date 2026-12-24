// Regressions from the 2026-12-24 release audit (lanes/release-20261224/S-REPORT.md and M-REPORT.md).
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const src=__dirname+'/src-sutra/',source=fs.readFileSync(src+'main.js','utf8');
const local=require('node:module').createRequire(src+'main.js');
const between=(a,b)=>{const i=source.indexOf(a);assert(i>=0,'missing '+a);const j=source.indexOf(b,i);assert(j>i,'missing '+b);return source.slice(i,j)};
const line=start=>source.split('\n').find(l=>l.startsWith(start));
const method=(a,b,names={})=>Function('require',...Object.keys(names),'const p=class{'+between(a,b)+'}.prototype;return Object.fromEntries(Object.getOwnPropertyNames(p).filter(k=>k!=="constructor").map(k=>[k,p[k]]))')(local,...Object.values(names)); // a slice may hold several methods
const TASK_RE=Function(line('const TASK_RE')+';return TASK_RE')();
const safeName=Function(line('const safeName')+';return safeName')();
const HABIT_STAMP=Function(line('const HABIT_STAMP').replace(/\/\*.*/,'')+';return HABIT_STAMP')();
const parsing=line('const DAY =')+between('const DATE_RE =','const tkey =')+between('function parseTask(','/* legacy ⏫');

test('S04: two notes with one title keep both texts',async()=>{
 const files=new Map();let release;const gate=new Promise(r=>release=r);
 const vault={createFolder:()=>gate,create:async(p,text)=>{if(files.has(p))throw Error('File already exists.');files.set(p,text);return {path:p}},adapter:{exists:async p=>files.has(p)}};
 const S={...method('async ensure(path, body)','async dailyBody',{normalizePath:x=>x}),...method('async createNote(','async fromTemplate',{normalizePath:x=>x,safeName}),app:{vault},file:p=>files.has(p)?{path:p}:null};
 const both=Promise.all([S.createNote('Drafts','Same','first'),S.createNote('Drafts','Same','second')]);
 files.set('Drafts/Same.md','someone else');release();
 const made=await both;
 assert.equal(new Set(made.map(f=>f.path)).size,2);assert.deepEqual([...files.values()].sort(),['first','second','someone else']);
});
test('S04: a real create error is reported, not retried for ever',async()=>{
 const S={...method('async createNote(','async fromTemplate',{normalizePath:x=>x,safeName}),file:()=>null,app:{vault:{createFolder:async()=>{},create:async()=>{throw Error('disk full')},adapter:{exists:async()=>false}}}};
 await assert.rejects(S.createNote('Drafts','A','text'),/disk full/);
});
test('M2: a rescued draft stays out of the task folders and keeps its time stamp',()=>{
 const code=between('if(conflict){','new Notice(`Note changed elsewhere');
 let got;const ctx={S:{P:{work:'30 Work',templates:'90 System/Templates'},createNote:async(dir,title)=>{got=[dir,safeName(title)];return {path:''}}}};
 return Function('f','moment','txt','conflict','return (async()=>{'+code+'}}).call(this)').call(ctx,{basename:'x'.repeat(100)},()=>({format:()=>'20261224-150000-123'}),'t',true).catch(()=>{}).then(()=>{
  assert.equal(got[0],'90 System/Recovered drafts');assert.match(got[1],/^20261224-150000-123 x+$/);
 });
});
test('S05: a habit toggle touches only its own row',async()=>{
 let text='## Habits\n```\n- [ ] Read\n```\n- [ ] Read papers #work\n- [ ] Read\n';const f={path:'d.md'};
 const S={...method('async toggleHabit(h)','async editHabits',{TASK_RE,HABIT_STAMP,Notice:class{}}),periodPath:()=>'d.md',today:()=>'2026-12-24',cad:()=>'daily',ensure:async()=>f,isHabitDone:()=>false,log:async()=>{},load:async()=>{},syncLedger:async()=>{S.synced=true},
  editSection:async(_,h,fn)=>{text=local('./textsafe.cjs').editSection(text,h,fn)}};
 await S.toggleHabit({name:'Read',cadence:'daily'});
 assert.equal(text,'## Habits\n```\n- [ ] Read\n```\n- [ ] Read papers #work\n- [x] Read ✅ 2026-12-24\n');
 assert(S.synced,'M1: daily habit counters were not refreshed');
});
test('M1: a refused counter update does not undo or hide the saved habit',async()=>{
 const said=[],S={...method('async toggleHabit(h)','async editHabits',{TASK_RE,HABIT_STAMP,Notice:class{constructor(t){said.push(t)}}}),periodPath:()=>'d.md',today:()=>'2026-12-24',cad:()=>'daily',ensure:async()=>({}),isHabitDone:()=>false,log:async()=>{},load:async()=>{},syncLedger:async()=>{throw Error('Complex YAML')},editSection:async()=>{}};
 await S.toggleHabit({name:'Read',cadence:'daily'});assert.match(said[0],/Habit saved.*Complex YAML/);
});
test('CRLF: task rows survive a Windows editor',()=>{
 assert(source.includes('const source = await vault.cachedRead(f), lines = source.split(/\\r?\\n/);'));
 assert.equal('- [ ] one\r\n- [x] two\r\n'.split(/\r?\n/).filter(l=>TASK_RE.test(l)).length,2);
});
test('S06: nothing is appended inside an open code block or frontmatter',()=>{
 const {appendLines}=local('./textsafe.cjs');
 for(const bad of ['# Lab\n```c\nint x;\n','---\ntitle: Lab\n'])assert.throws(()=>appendLines(bad,['- [ ] solder']),/Close the open/);
 assert.equal(appendLines('# Lab\n```c\nint x;\n```\n',['- [ ] solder']),'# Lab\n```c\nint x;\n```\n- [ ] solder\n');
});
test('S07: capture keeps start date and every priority mark',()=>{
 const {parseTask,serializeTask}=Function('require','moment',parsing+';return {parseTask,serializeTask}')(local);
 for(const mark of ['🔺','⏫','🔼','🔽','⏬']){
  const out=serializeTask(parseTask(`Read #lab ${mark} 🛫 2026-12-20 📅 2026-12-25`));
  assert(out.includes(mark)&&out.includes('🛫 2026-12-20')&&out.includes('📅 2026-12-25'),out);
 }
});
test('S02: cancelling the file picker never trashes typed text',async()=>{
 const code=between('const cleanup = async () => {','inp.onchange = async')+'return cleanup;';
 const run=async(typed,disk)=>{
  let trashed=0;class TFile{};const t=new TFile(),view={...method('  async dropBlank(t) {','  async fabRestore('),noteEmbed:{atdFile:t},plugin:{views:()=>[]},editor:()=>({getValue:()=>typed}),S:{file:()=>t,trash:async()=>{trashed++}},app:{vault:{read:async()=>disk},workspace:{getLeavesOfType:()=>[]}},closeNote:async()=>{disk=typed||disk;view.noteEmbed=null},go(){},render(){}};
  await Function('toQuick','F0','TFile',code).call(view,true,{file:t},TFile)();return trashed;
 };
 assert.equal(await run('an idea','') ,0);assert.equal(await run('',''),1);assert.equal(await run('','saved'),0+(0));
});
test('S01 R02: a diagnostics report is always a new note',async()=>{
 const made=[],M={...method('async saveDiag(reason)','now() {',{normalizePath:x=>x,DEFAULTS:{playlistsNote:'A/Playlists.md'},navigator:{userAgent:''},document:{hasFocus:()=>true},moment:()=>({format:()=>'2026-12-24 101500'})}),settings:{},diag:[{a:1}],yt:{},
  host:{manifest:{version:'x'},store:{createNote:async(dir,title,text)=>{made.push([dir,title,text]);return {path:dir+'/'+title+'.md'}}}},app:{vault:{adapter:new Proxy({},{get(){throw Error('wrote around the vault')}})}}};
 assert.equal(await M.saveDiag('manual'),'A/Music diagnostics 2026-12-24 101500.md');assert.match(made[0][2],/^# Music diagnostics\n[^]*{"a":1}/);
});
test('S10: editing one playlist keeps fields Sutra does not know',async()=>{
 let fm={playlists:[]};const from=source.indexOf('class Store {\n  constructor(plugin) { this.plugin = plugin; }\n  get path()');assert(from>0);
 const body=source.slice(source.indexOf('async save(list)',from),source.indexOf('/** list() reads',from)),said=[];
 const C=Function('require','Notice','return class{'+body+'}')(()=>({update:async(_,f,fn)=>fn(fm)}),class{constructor(t){said.push(t)}});
 const S=Object.assign(new C(),{plugin:{app:{},host:{}},file:()=>({})}),list=S.based([{name:'A',id:'1',note:'for soldering',url:''}],[]);
 await S.save(list);assert.deepEqual(fm.playlists,[{name:'A',id:'1',note:'for soldering'}]);
 list[0].name='B';await S.save(list);assert.equal(fm.playlists[0].name,'B'); // same list, edited twice
 fm={playlists:[...fm.playlists,{name:'added on another device'}]};
 await assert.rejects(S.save(list),/changed/);assert.equal(fm.playlists.length,2);assert.match(said[0],/not saved/);assert.equal(S.pending,null,'R10: the note wins after a conflict');
 fm={playlists:['just text']};await assert.rejects(S.save(S.based([],fm.playlists)),/not an entry/);assert.deepEqual(fm.playlists,['just text']);
 fm={playlists:[]};const own=S.based([{name:'A',mood:'',url:''}],[]);await S.save(own);assert.deepEqual(fm.playlists,[{name:'A',mood:''}]);
});
test('S08: the automatic run log keeps annotated rows and ignores fenced headings',()=>{
 const {record}=local('./sheet.cjs'),run=t=>record(t,{file:'a.md',state:'good',finding:'42',revision:'r1',now:'2026-12-24 10:00:00'});
 const once=run('# P\n\n```\n## Engineering log\n```\n');assert(once.startsWith('# P\n\n```\n## Engineering log\n```\n'),once);
 assert.match(run(once),/Runs: 2$/m);assert.equal(run(once).match(/\*\*Run\*\*/g).length,1);
 const noted=once.replace('Runs: 1','Runs: 1 (probe was loose)'),next=run(noted);assert(next.includes('(probe was loose)'));assert.equal(next.match(/\*\*Run\*\*/g).length,2);
});
test('S03 S09: links cannot lead Devspace out of the folder or the vault',t=>{
 const base=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'sutra-link-')));t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
 const vault=path.join(base,'vault'),out=path.join(base,'out'),code=path.join(vault,'code');for(const d of [code,path.join(out,'sheet')])fs.mkdirSync(d,{recursive:true});
 fs.writeFileSync(path.join(out,'sheet','keep.txt'),'mine');
 fs.symlinkSync(out,path.join(vault,'linked'),'junction');fs.symlinkSync(out,path.join(code,'.sutra-build'),'junction');
 const dev=local('./devcore.cjs');assert.equal(dev.fromNote('code',vault),code);assert.equal(dev.fromNote('linked',vault),null);
 assert.throws(()=>local('./sheet.cjs').run(code,'a.md','```python\nprint(1)\n```\n'),/leave the project folder/);
 assert.equal(fs.readFileSync(path.join(out,'sheet','keep.txt'),'utf8'),'mine');
});
test('S12: Live and its delayed log stop with the workbench',()=>{
 const w=fs.readFileSync(src+'workbench.cjs','utf8');
 assert.match(w.match(/ destroy\(\)\{.*/)[0],/clearTimeout\(b\.logT\)/);assert.match(w,/await old\.finished;if\(this\.gone\|\|!this\.liveOn\(\)\)return\}/);
});
test('parked experiments stay behind one setting',()=>{
 const row=source.split('\n').find(l=>l.includes("cls:'su-bench'"));assert.match(row,/if\(this\.plugin\.cfg\.phoneLab\)/);assert.match(source,/phoneLab: false/);
});
test('S11 R01: unsaved text is kept until that text is in a note',async()=>{
 const store=new Map(),disk={text:'old',fail:true},f={path:'a.md',basename:'a'},made=[],said=[];class TFile{};Object.setPrototypeOf(f,TFile.prototype);
 const app={loadLocalStorage:k=>store.get(k)??null,saveLocalStorage:(k,v)=>v===null?store.delete(k):store.set(k,v),vault:{read:async()=>disk.text,process:async(_,fn)=>{assert(kept().length,'no copy before the write');if(disk.fail)throw Error('disk full');disk.text=fn(disk.text)}}};
 const kept=()=>(store.get('k')||[]).map(d=>d.text),click=[];
 const N=class{constructor(t){said.push(t);this.noticeEl={addEventListener:(_,fn)=>click.push(fn)}}};
 const open=text=>({atdFile:f,lastSavedData:disk.text,editMode:{editor:{getValue:()=>text}}});
 const V={...method('async closeNote()','  editor() {',{UNSAVED:'k',Notice:N,TFile,moment:()=>({format:()=>'S'})}),app,ui:{},wr:p=>p,removeChild(){},
  S:{file:()=>f,P:{templates:'90 System/Templates'},createNote:async(d,n,text)=>{made.push([d,n,text]);return {path:'x'}}}};
 V.noteEmbed=open('first');await assert.rejects(V.closeNote(),/disk full/);await assert.rejects(V.closeNote(),/disk full/);assert.deepEqual(kept(),['first'],'one copy per editor');
 V.noteEmbed=open('old');await V.closeNote();assert.deepEqual(kept(),['first'],'closing the unchanged note must not drop it');
 V.noteEmbed=open('second');await assert.rejects(V.closeNote(),/disk full/);assert.deepEqual(kept(),['first','second']);
 await V.offerDraft();assert.equal(click.length,2);
 const make=V.S.createNote;V.S.createNote=async()=>{throw Error('locked')};await click[0]();assert.deepEqual(kept(),['first','second']);assert(said.some(s=>/Still not saved/.test(s)));V.S.createNote=make;
 await click[0]();assert.deepEqual(made,[['90 System/Recovered drafts','S a','first']]);assert.deepEqual(kept(),['second'],'only its own text goes');
 await click[0]();assert.equal(made.length,1);assert.match(said.at(-1),/already saved/);
 disk.fail=false;await V.closeNote();assert.equal(disk.text,'second');assert.deepEqual(kept(),[]);
 store.set('k',[{id:'z',path:'a.md',text:'second'}]);click.length=0;await V.offerDraft();assert.equal(click.length,0,'the save had finished');assert.equal(store.size,0);
});
const tasks=()=>{const moment=(v)=>{const d=v?new Date(v+'T00:00:00Z'):new Date('2026-12-24T00:00:00Z');return {format:()=>d.toISOString().slice(0,10),isValid:()=>!isNaN(d),add(n){d.setUTCDate(d.getUTCDate()+n);return this}}};
 return Function('require','moment',parsing+between('function expandCapture(','function hue(')+';return {parseTask,serializeTask,editTask,expandCapture,unstamp,outside}')(local,moment)};
test('R06: dates and stamps inside links and code are text',()=>{
 const {parseTask,editTask,unstamp}=tasks(),body='Read [[📅 2026-12-01]] `⏳ 2026-01-01` 🔁 every day 📅 2026-12-24',t={...parseTask(body),raw:'- [ ] '+body};
 assert.equal(t.due,'2026-12-24');assert.equal(t.sched,null);assert.equal(t.rec,'every day');assert.equal(t.text,'Read [[📅 2026-12-01]] `⏳ 2026-01-01`');
 assert.equal(editTask(t,{due:'2026-12-25'}),t.raw.replace('12-24','12-25'));
 assert.equal(parseTask('Read [[📅 2026-12-01]]').due,null);
 assert.equal(unstamp('- [x] [[✅ 2026-01-01]] a ✅ 2026-12-24'),'- [x] [[✅ 2026-01-01]] a');assert.throws(()=>unstamp('a ✅ 2026-12-23 ✅ 2026-12-24'),/Two completion/);
 const {skipOnce}={},P=local('./planning.cjs'),raw='- [ ] '+body.replace(' `⏳ 2026-01-01`',''),file={path:'a.md'},vault={getAbstractFileByPath:()=>file};
 const row={...t,...parseTask(raw.slice(6)),raw,line:0,file,sourceRevision:P.revision('a.md',raw+'\n')};
 assert.match(P.exception(vault,row,raw+'\n',null),/^- \[ \] Read \[\[📅 2026-12-01\]\] 🔁 every day 📅 2026-12-25\n/);
});
test('R07: capture keeps links, code and typed fields as they are',async()=>{
 const {parseTask,serializeTask,expandCapture}=tasks(),round=s=>serializeTask(parseTask(expandCapture(s)));
 assert.equal(round('Open [[Lab 🔽]] and `every day!`'),'- [ ] Open [[Lab 🔽]] and `every day!`');
 assert.equal(round('Water plants 🔁 every day 🔽 📅 2026-12-24'),'- [ ] Water plants 🔽 🔁 every day 📅 2026-12-24');
 assert.equal(round('Water plants every day @today'),'- [ ] Water plants 🔁 every day 📅 2026-12-24');
 const lines=[],S={...method('async writeTask(','async addTask(',{parseTask,serializeTask,mask:local('./textsafe.cjs').mask}),nextRank:()=>1,today:()=>'2026-12-24',editSection:async(f,h,fn)=>lines.push(...fn([])),log:async()=>{}};
 await assert.rejects(S.writeTask({basename:'a'},'Tasks','Pay 📅 2026-12-24 📅 2026-12-25'),/Two due dates/);await assert.rejects(S.writeTask({basename:'a'},'Tasks','Pay 🔼 🔽'),/Two priority marks/);assert.equal(lines.length,0);
 await S.writeTask({basename:'a'},'Tasks','Pay [[📅 2026-01-01]] 📅 2026-12-25');assert.equal(lines[0],'- [ ] Pay [[📅 2026-01-01]] [rank:: 1] 📅 2026-12-25 ➕ 2026-12-24');
});
const addBox=()=>({closest:()=>null,getRootNode(){return this},isConnected:true,addEventListener(){}});
test('a refused capture puts the typed text back',async()=>{
 const said=[],i=addBox(),A={...method('  adder(parent, ph, onAdd','  /* new task-list item',{Notice:class{constructor(t){said.push(t)}}}),ui:{},plugin:{}};
 A.adder({createEl:()=>i},'',async()=>{throw Error('Two due dates')});i.value='Pay rent';await i.onkeydown({key:'Enter'});assert.equal(i.value,'Pay rent');assert.match(said[0],/Not added: Two due dates/);
});
test('R08: a habit done through a Track line is not given an empty row',async()=>{
 const S={...method('async toggleHabit(h)','async editHabits',{TASK_RE,HABIT_STAMP,Notice:class{}}),periodPath:()=>'d.md',today:()=>'2026-12-24',cad:()=>'daily',ensure:async()=>({}),isHabitDone:()=>true,editSection:async(f,h,fn)=>fn([])};
 await assert.rejects(S.toggleHabit({name:'Run',cadence:'daily'}),/Track line/);
});
test('R09 R13: counters leave the reader\'s own properties alone and count after the write',async()=>{
 let fm;const run=async(before,obj)=>{fm=before;const S={...method('async syncLedger()','/* ---------- study',{moment:()=>0,require:x=>x.endsWith('workflow.cjs')?{update:async(_,f,fn)=>fn(fm)}:local(x)}),today:()=>'d',data:{days:{d:{fm:{},file:{}}}},dayStats:()=>({done:2,total:5})};await S.syncLedger();return fm};
 assert.deepEqual(await run({habits:['reading']}),{habits:['reading']});assert.deepEqual(await run({habits:1}),{habits:2,habits_total:5});
 const order=[];let end;const S={...method('async ledger(what)','async editHabits',{Notice:class{}}),loading:new Promise(r=>end=()=>{S.loading=null;order.push('old pass');r()}),load:async()=>{order.push('fresh pass')},syncLedger:async()=>{order.push('count')}};
 const job=S.ledger('x');end();await job;assert.deepEqual(order,['old pass','fresh pass','count']);
});
test('R03: a sheet run never touches files it did not make',async t=>{
 const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'sutra-run-')));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const base=path.join(root,'.sutra-build/sheet'),mine=['cell-1-notes.md','run.py','job.json'];fs.mkdirSync(base,{recursive:true});for(const f of mine)fs.writeFileSync(path.join(base,f),'mine');
 const S=local('./sheet.cjs'),none={tool:()=>null,find:()=>null};
 const old=path.join(base,'run-0000000000001-aaaaaa');fs.mkdirSync(old);fs.writeFileSync(path.join(old,'cell-1-notes.md'),'mine');
 for(let i=0;i<7;i++){await S.run(root,'a.md','```python\nprint(1)\n```\n',{find:none}).done;await new Promise(r=>setTimeout(r,2))}
 for(const f of mine)assert.equal(fs.readFileSync(path.join(base,f),'utf8'),'mine');
 assert.equal(fs.readFileSync(path.join(old,'cell-1-notes.md'),'utf8'),'mine','F1: a note kept in an old run folder');
});
test('R11: an edited log row stays, and program output stays text',()=>{
 const {record}=local('./sheet.cjs'),run=(t,finding='42')=>record(t,{file:'b.md',state:'good',finding,revision:'r1',now:'2026-12-24 11:00:00'});
 const once=run('# P\n'),edited=once.replace('Shown: 42','Shown: 42 (warm)');assert.equal(run(edited).match(/\*\*Run\*\*/g).length,2);assert(run(edited).includes('42 (warm)'));
 assert.match(run('# P\n','![[Note]] #define %%x%%'),/Shown: !\\\[\\\[Note\]\] \\#define \\%%x\\%%/);
});
/* ---- second review, lanes/release-20261224/Q-REPORT.md ---- */
const W=fs.readFileSync(src+'workbench.cjs','utf8').replace(/\r\n/g,'\n'),bench=(names,...cuts)=>Function(...Object.keys(names),'return class{'+cuts.map(([a,b])=>{const i=W.indexOf(a),j=W.indexOf(b,i);assert(i>0&&j>i,a);return W.slice(i,j)}).join('')+'}.prototype')(...Object.values(names));
test('Q-D3: a draft outlives a file that turned into mixed line endings',async()=>{
 const now={raw:'a\r\nb\n',text:'a\nb\n',eol:'\r\n',mixed:true},P=bench({fs:{existsSync:()=>true},dev:{read:()=>now},DRAFTS:'k',path},[' text(){return this.cm',' status(){'],[' async refresh(){',' notice(text,actions){']);
 const make=()=>Object.assign(Object.create(P),{root:'r',rel:'a.c',abs:r=>r,drafts:{'a.c':{text:'mine',base:'a\nb\n'}},base:'a\nb\n',disk:now,bar:{},app:{saveLocalStorage(){}},cm:{state:{doc:{toString:()=>'mine'},selection:{main:{head:0}}},dispatch(){}},files(){},stale(){},close(){},editor(){},status(){},notice(t,a){this.asked=a}});
 const B=make();B.keep();assert.equal(B.drafts['a.c']?.text,'mine','switching files');
 await B.refresh();assert.equal(B.drafts['a.c']?.text,'mine','coming back to the window');assert(B.asked,'the choice is offered');
 await B.asked[0][1]();assert.deepEqual(B.drafts,{},'dropping it on purpose still works');
});
test('Q-F2 R15: a run is not logged after Live or logging was turned off',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});const state={autolog:true,live:{p:true}};let wrote=0,before=()=>{};
 const P=bench({local:()=>state,sheets:{record:()=>''},require:()=>({moment:()=>({format:()=>''})})},[' autolog(run,project,box){',' /* ---- insert']);
 const B=Object.assign(Object.create(P),{app:{vault:{getAbstractFileByPath:()=>({})}},finding:()=>'',say(){},plugin:{store:{change:async(n,fn,guard)=>{before();guard?.();fn('');wrote++}}}});
 const go=async()=>{B.autolog({auto:true,verdict:{state:'good'}},'p',{});t.mock.timers.tick(6000);await new Promise(setImmediate)};
 await go();assert.equal(wrote,1);
 before=()=>{state.live={}};await go();assert.equal(wrote,1,'turned off while the note was busy');
 state.live={p:true};before=()=>{};B.autolog({auto:true,verdict:{state:'good'}},'p',{});state.autolog=false;t.mock.timers.tick(6000);await new Promise(setImmediate);assert.equal(wrote,1,'turned off from the menu');
 assert.doesNotMatch(W,/if\(!on\)for\(const b of this\.boxes\.values\(\)\)/,'one project must not cancel the log of another');
});
test('Q-R11: a run row copied to another project is not removed there, and output stays plain',()=>{
 const {record}=local('./sheet.cjs'),run=(t,place,finding='1')=>record(t,{file:'c.md',state:'good',finding,revision:'r1',now:'2026-12-24 12:00:00',place});
 const a=run('# A\n','A.md'),b=run('# B\n\n## Engineering log\n'+a.split('\n').find(l=>l.startsWith('- **Run**'))+'\n','B.md');
 assert.equal(b.match(/\*\*Run\*\*/g).length,2);assert.equal(run(a,'A.md').match(/\*\*Run\*\*/g).length,1);
 assert.match(run('# C\n','C.md','**x** \\[[N]]'),/Shown: \\\*\\\*x\\\*\\\* \\\\\\\[\\\[N\]\]/);
});
const journal=()=>{const files={'a/d.md':'# d\n'},said=[];class TFile{};
 const S={...method('async log(','async readLog(',{moment:()=>({format:()=>'10:00:00'}),flat:String,TFile,Notice:class{constructor(t){said.push(t)}}}),P:{activity:'a'},today:()=>'d',file:()=>null,ensure:async p=>({path:p}),change:async(f,fn)=>{files[f.path]=fn(files[f.path])}};return {S,files,said}};
test('Q-C2: a failed Activity entry does not make a saved edit look unsaved',async()=>{
 const {S,files,said}=journal();files['a/d.md']='# d\n```\n';await S.log('task.add','x');assert.match(said[0],/Activity/);
});
test('Q-T4: an Activity row with your own words is not replaced',async()=>{
 const {S,files}=journal(),id=await S.log('task.sort','x',{old:1,new:2});await S.log('task.sort','x',{old:1,new:3,replace:id});assert.equal(files['a/d.md'].match(/^- /gm).length,1);
 files['a/d.md']=files['a/d.md'].replace('→ 3','→ 3 because of the exam');await S.log('task.sort','x',{old:1,new:4,replace:id});
 assert.match(files['a/d.md'],/→ 3 because of the exam/);assert.equal(files['a/d.md'].match(/^- /gm).length,2);
});
test('Q-T5: ticking a row that already carries a completion date leaves one date',async()=>{
 const {unstamp,editTask}=tasks(),P=local('./planning.cjs'),raw='- [ ] a ✅ 2026-12-01',file={path:'a.md'};let text=raw+'\n';
 const S={...method('async toggleTask(t)','tasksApi() {',{unstamp,editTask,nextDate(){}}),app:{vault:{getAbstractFileByPath:()=>file}},today:()=>'2026-12-24',tasksApi:()=>null,log:async()=>{},change:async(f,fn)=>{text=fn(text)}};
 await S.toggleTask({raw,line:0,file:Object.assign(file,{basename:'a'}),checked:false,text:'a',sourceRevision:P.revision('a.md',text)});assert.equal(text,'- [x] a ✅ 2026-12-24\n');
});
test('Q-R06 R07: Markdown links and the spaces inside links are text; a new task refuses what it cannot keep',async()=>{
 const {parseTask,serializeTask,unstamp}=tasks();
 assert.equal(unstamp('- [x] [✅ 2026-12-01](x) ``a ` ✅ 2026-12-02`` b ✅ 2026-12-24'),'- [x] [✅ 2026-12-01](x) ``a ` ✅ 2026-12-02`` b');
 assert.equal(parseTask('Read  [[A  B]] #lab').text,'Read [[A  B]]');
 const S={...method('async writeTask(','async addTask(',{parseTask,serializeTask,mask:local('./textsafe.cjs').mask}),nextRank:()=>1,today:()=>'2026-12-24',editSection:async()=>{throw Error('written')},log:async()=>{}};
 await assert.rejects(S.writeTask({basename:'a'},'T','a ➕ 2026-12-01 ➕ 2026-12-02'),/Two created dates/);
 await assert.rejects(S.writeTask({basename:'a'},'T','a ✅ 2026-12-01'),/completion date/);
 await assert.rejects(S.writeTask({basename:'a'},'T','ship ✅ today'),/written/);
});
test('Q-T1: nothing is appended inside an open comment',()=>{
 const {appendLines}=local('./textsafe.cjs');for(const bad of ['a\n%%\nhidden\n','a <!-- b\n'])assert.throws(()=>appendLines(bad,['- [ ] x']),/open comment/);
 for(const good of ['a %%b%% c\n','`%%`\n','```\n%%\n```\n','<!-- a\nb -->\n'])assert.equal(appendLines(good,['- [ ] x']),good+'- [ ] x\n');
});
test('Q-E3: headings inside a code block are examples',()=>{
 const fake=h=>'# P\n\n```\n'+h+'\n```\n\n'+h+'\n- old\n',{addPhases}=local('./kit.cjs'),K=fs.readFileSync(src+'kicad-report.cjs','utf8');
 assert.equal(addPhases(fake('## Milestones'),[{phase:'a',text:'Plan'}]),fake('## Milestones')+'- [ ] [phase:: a] Plan\n');
 const append=Function('require',K.slice(K.indexOf('function append('),K.indexOf('function attach('))+';return append')(local),file={path:'p.md'},text=fake('## Engineering reports');
 assert.equal(append({file,path:'p.md',before:text,line:'- new'},file,text),text.replace('- old','- new\n- old'));
 const code=between("await this.S.change(p.file,text=>{\n          if(text!==selection.before)".replace(/\n/g,source.includes('\r\n')?'\r\n':'\n'),"status.setText('Fingerprint recorded."),t=fake('## Artifact fingerprints');let out;
 return Function('require','p','selection','return (async()=>{'+code+'}).call(this)').call({S:{change:async(f,fn)=>{out=fn(t)}}},local,{},{before:t,line:'- new'}).then(()=>assert(out.includes('```\n## Artifact fingerprints\n```\n')&&/- old\n+- new/.test(out),out));
});
test('Q-T2: two equal questions, or an answer changed elsewhere, are not overwritten',async()=>{
 let text='## Practice\n- [ ] Q\n    first\n- [ ] Q\n    second\n- [ ] R\n    mine\n';const REMARK_RE=/^\s+- #(\w+) (.*)$/;
 const S={...method('async setAnswer(','/* ---------- plans (Goal',{REMARK_RE}),...method('async editQ(','addRemark(',{REMARK_RE}),editSection:async(f,h,fn)=>{text=local('./textsafe.cjs').editSection(text,h,fn)}},was=text;
 await assert.rejects(S.delQ({},{raw:'- [ ] Q'}),/read the same/);await assert.rejects(S.delQ({},{raw:'- [ ] gone'}),/changed/);
 const q={raw:'- [ ] R',answer:['older']};await assert.rejects(S.setAnswer({file:{}},q,'new'),/changed/);assert.equal(text,was);
 q.answer=['mine'];await S.setAnswer({file:{}},q,'new');await S.setAnswer({file:{}},q,'newer');assert.match(text,/- \[ \] R\n    newer\n$/);
});
test('Q-C1: a saved Track line is not reported as failed when the refresh fails',async()=>{
 let line;const S={...method('async addTrack(raw)','async addExpense(',{trackInput:x=>({kind:x}),trackLine:x=>x.kind,moment:()=>({format:()=>''}),appendExpense:(s,l)=>s+l}),todayFile:async()=>({}),change:async(f,fn)=>{line=fn('')},load:async()=>{throw Error('unreadable file')}};
 assert.equal((await S.addTrack('sleep 7')).kind,'sleep 7');assert.equal(line,'sleep 7');
});
test('Q-C4: a habit is edited by name, not by the place it had',async()=>{
 const row=between('const edit = (h, patch) => S.editHabits','this.adder(c, "+ new periodic Daily');
 assert.match(row,/habitAt\(hs, h\)/);assert.match(between('this.del(r, () => S.editHabits(','}, "periodic routine")'),/habitAt\(hs, h\)/);
 const habitAt=Function(line('const habitAt')+';return habitAt')();assert.equal(habitAt([{name:'A'}],{idx:0,name:'A'}).name,'A');assert.throws(()=>habitAt([{name:'B'},{name:'A'}],{idx:0,name:'A'}),/changed/);
});
test('Q-D1: a draft kept by an earlier build is still offered',()=>{
 const V={...method('drafts()','keepDraft(',{UNSAVED:'k'}),app:{loadLocalStorage:()=>({path:'a.md',text:'mine'})}};assert.deepEqual(V.drafts().map(d=>[d.path,d.text]),[['a.md','mine']]);assert(V.drafts()[0].id);
});
test('unsaved PDF comments do not share a name with the unsaved-notes method',()=>{
  const src=require('node:fs').readFileSync(require('node:path').join(__dirname,'src-sutra/main.js'),'utf8');
  assert.match(src,/^  drafts\(\) \{/m);assert.equal((src.match(/this\.drafts(?!\()/g)||[]).length,0,'this.drafts is a method: call it');
  assert.equal((src.match(/this\.pdfComments/g)||[]).length,3);
});
