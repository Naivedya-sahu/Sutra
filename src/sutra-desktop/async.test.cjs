// What happens when the page, the file or the window changes while something is still being saved. Real handlers, slow or failing writes.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{EventEmitter}=require('node:events'),{createHash}=require('node:crypto'),Module=require('node:module');
const src=__dirname+'/src-sutra/',source=fs.readFileSync(src+'main.js','utf8'),sha=b=>createHash('sha256').update(b).digest('hex');
const tick=()=>new Promise(r=>setImmediate(r)),later=()=>{const p={};p.done=new Promise((ok,no)=>Object.assign(p,{ok,no}));return p};
const temp=t=>{const d=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'sutra-async-')));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));return d};
const cut=(text,a,b)=>{const i=text.indexOf(a);assert(i>=0,'missing '+a);const j=text.indexOf(b,i);assert(j>i,'missing '+b);return text.slice(i,j)};

/* Obsidian exists only inside Obsidian: a stand-in that remembers what the user was told */
const said=[],ob={Notice:class{constructor(t,ms){said.push([typeof t==='string'?t:t.words.join(' '),ms]);this.noticeEl={}}},Modal:class{constructor(){const n=node();n.addClass=()=>{};Object.assign(this,{contentEl:n,modalEl:n,titleEl:n})}open(){this.shown=true}close(){this.shown=false;this.onClose?.()}},setIcon(){},moment:()=>({format:()=>'2026-12-24 1015',hour:()=>10,clone(){return this},subtract(n){return {format:()=>new Date(Date.parse('2026-12-24')-n*864e5).toISOString().slice(0,10)}}})};
const load=Module._load;Module._load=function(name,...x){return name==='obsidian'?ob:load.call(this,name,...x)};
const told=()=>said.splice(0).map(x=>x[0]).join('\n');
function node(o={}){return {tag:o.tag,text:o.text||'',value:'',dataset:{},kids:[],words:[],isConnected:true,setText(t){this.text=t},setAttr(){},addClass(){},toggleClass(){},empty(){this.kids.length=0;this.text=''},focus(){},
 createEl(tag,p={}){const n=node({tag,text:p.text});for(const k of ['data-kind'])if(p.attr?.[k])n.dataset.kind=p.attr[k];this.kids.push(n);return n},createDiv(p={}){if(p.text)this.words.push(p.text);return this.createEl('div',typeof p==='string'?{}:p)},createSpan(p){return this.createEl('span',p)},
 all(){return this.kids.flatMap(k=>[k,...k.all()])},querySelectorAll(tag){return this.all().filter(k=>k.tag===tag)}}}
globalThis.createFragment=()=>node();
const local=Module.createRequire(src+'main.js');
const slice=(kind,a,b,names)=>Function('require','Notice','Modal','setIcon','moment',...Object.keys(names),kind==='class'?'return ('+cut(source,a,b)+')':'return class{'+cut(source,a,b)+'}.prototype')(local,ob.Notice,ob.Modal,ob.setIcon,ob.moment,...Object.values(names));
const pane=(a,b,own,names={})=>Object.assign(Object.create(slice('methods',a,b,names)),own);

/* ---- settings ---- */
test('settings are replaced whole: a save cut short leaves the last good file, and saves keep their order',async t=>{
 const dir=temp(t),file=path.join(dir,'data.json'),real=fs.promises.open,Base=class{saveData(d){this.plain=d}},Platform={isDesktopApp:true};
 const P=Function('require','Platform','Base','return class extends Base{'+cut(source,'  saveData(data) {','  async saveSettings()')+'}')(require,Platform,Base),p=new P();
 Object.assign(p,{manifest:{dir:'plugin'},app:{vault:{adapter:{getFullPath:x=>path.join(dir,x.slice('plugin/'.length))}}}});
 const read=()=>JSON.parse(fs.readFileSync(file,'utf8'));
 await p.saveData({n:1});assert.deepEqual(read(),{n:1});
 fs.promises.open=async(...a)=>{const f=await real(...a);return {writeFile:async s=>{await f.writeFile(s.slice(0,3));throw Error('window closed')},sync:()=>f.sync(),close:()=>f.close()}};
 t.after(()=>{fs.promises.open=real});
 await assert.rejects(p.saveData({n:2}),/window closed/);assert.deepEqual(read(),{n:1},'the good file was touched');
 fs.promises.open=real;await Promise.all([p.saveData({n:3,pad:'x'.repeat(4e5)}),p.saveData({n:4})]);assert.deepEqual(read(),{n:4});assert.deepEqual(fs.readdirSync(dir),['data.json']);
 Platform.isDesktopApp=false;p.saveData({n:5});assert.deepEqual(p.plain,{n:5});assert.deepEqual(read(),{n:4});
});

/* ---- add boxes ---- */
const ADD=['  adder(parent, ph','  /* new task-list item'];
const page=()=>({on:true}),box=(v,p,add,ph='+ task')=>{const i={value:'',closest:()=>null,getRootNode:()=>p.on?p:i,get isConnected(){return p.on},addEventListener:(_,f)=>{i.typed=f},blur(){}};v.adder({createEl:()=>i},ph,add);return i};
const type=(i,s)=>{i.value=s;i.typed()},enter=i=>i.onkeydown({key:'Enter'});
test('an unsent line survives every redraw, in its own pane and on its own page only',()=>{
 const v=pane(...ADD,{ui:{root:'dailies'},plugin:{}}),one=page(),a=box(v,one),twin=box(v,one);type(a,'Pay rent');assert.notEqual(a.addKey,twin.addKey);
 one.on=false;const two=page(),b=box(v,two);assert.equal(b.value,'Pay rent');assert.equal(box(v,two).value,'','the twin box got it too');
 two.on=false;v.ui.root='work';assert.equal(box(v,page()).value,'');v.ui.root='dailies';assert.equal(box(v,page()).value,'Pay rent');
 assert.equal(box(pane(...ADD,{ui:{root:'dailies'},plugin:{}}),page()).value,'','another pane shows it');
});
test('a line refused after a redraw returns to its box, or is shown when the box is gone or in use',async()=>{
 for(const [then,want] of [['back',''],['used','next one'],['left','']]){
  const v=pane(...ADD,{ui:{root:'dailies'},plugin:{}}),one=page(),slow=later(),a=box(v,one,()=>slow.done);type(a,'Pay rent');const job=enter(a);
  one.on=false;const two=page(),b=box(v,two);assert.equal(b.value,'');if(then==='used')type(b,want);if(then==='left')two.on=false;
  slow.no(Error('locked'));await job;const t=told();assert.match(t,/Not added: locked/);
  if(then==='back')assert.equal(b.value,'Pay rent');else{assert.equal(b.value,want);assert.match(t,/Pay rent/)}
 }
});

/* ---- quick note and attachments ---- */
const FAB=['  async fabOpen() {','  /* file picker opens inside'],T={path:'q.md',basename:'q'};
const quick=(own={})=>{const st={disk:'',bin:0,logs:[]},v=pane(...FAB,{ui:{note:null},plugin:{views:()=>[v]},app:{vault:{read:async()=>st.disk},workspace:{getLeavesOfType:()=>[]}},editor:()=>null,render:async()=>{},showNote:async t=>{v.ui.note=t.path;v.noteEmbed={atdFile:t}},closeNote:async()=>{st.disk=v.typed||'';v.noteEmbed=null},
 S:{P:{inboxNotes:'Q'},createNote:async()=>T,file:p=>p===T.path&&!st.bin?T:null,trash:async()=>{st.bin++},log:async(...a)=>{st.logs.push(a)}},...own});return [v,st]};
test('a quick note is trashed only while it is empty and open nowhere else',async()=>{
 let [v,st]=quick();await v.fabOpen();await v.fabClose();assert.equal(st.bin,1);
 [v,st]=quick();await v.fabOpen();v.typed='an idea';v.ui.note='other.md';await v.fabClose();assert.deepEqual([st.bin,st.disk,st.logs.length],[0,'an idea',1],'the page moved on, the text did not');
 [v,st]=quick();await v.fabOpen();v.plugin.views=()=>[v,{noteEmbed:{atdFile:T}}];await v.fabClose();assert.equal(st.bin,0,'another pane was writing in it');
});
test('closing + before the note exists leaves nothing behind, and a failure is said',async()=>{
 const slow=later(),[v,st]=quick();v.S.createNote=()=>slow.done;const job=v.fabOpen();await v.fabClose();slow.ok(T);await job;assert.equal(st.bin,1);assert(!v.noteEmbed);
 v.S.createNote=async()=>{throw Error('disk full')};await v.fabOpen();assert.equal(v.fab,null);assert.match(told(),/disk full/);
});
test('an attachment link goes only into the note it was chosen for',async()=>{
 for(const moved of [false,true]){
  const inp={style:{},remove(){},addEventListener(){},click(){},files:[{name:'p.png',arrayBuffer:async()=>new ArrayBuffer(1)}]},slow=later(),A={path:'a.md'},put=[],ed={getCursor:()=>'c',getValue:()=>'text',setCursor(c){put.push(c)},replaceSelection(s){put.push(s)}};
  globalThis.createEl=()=>inp;globalThis.document={body:{appendChild(){}}};
  const v=pane('  fabAttach() {','  vInbox(body)',{fab:{origin:{note:'a.md'}},fabRestore:async()=>({origin:{note:'a.md'}}),noteEmbed:{atdFile:A,editMode:{editor:ed}},editorReady:Promise.resolve(ed),S:{file:()=>A,log:async()=>{}},
   app:{vault:{getAbstractFileByPath:()=>null,adapter:{exists:async()=>false},createBinary:async p=>{await slow.done;return {path:p,name:'p.png'}}},fileManager:{getAvailablePathForAttachment:async()=>'Files/p.png',generateMarkdownLink:()=>'![[p.png]]'}}});
  v.fabAttach();const job=inp.onchange();await tick();if(moved)v.noteEmbed={atdFile:{path:'b.md'},editMode:{editor:ed}};slow.ok();await job;
  if(moved){assert.deepEqual(put,[]);assert.match(told(),/Files\/p\.png[^]*!\[\[p\.png\]\]/)}else assert.deepEqual(put,['c','![[p.png]]']);
 }
});

/* ---- dialogs ---- */
test('a dialog that is saving cannot be typed in, sent twice or closed',async()=>{
 const v=pane('  sheet(title,fields','  pdfPath(f){',{app:{}}),runs=[],{m,form,controls}=v.sheet('Comment',[['text','Text','area']],'Save',()=>{const p=later();runs.push(p);return p.done}),send=()=>form.onsubmit({preventDefault(){}});
 controls.text.value='A';let job=send();assert.equal(form.inert,true);send();m.close();assert.deepEqual([runs.length,m.shown],[1,true]);
 runs[0].no(Error('PDF changed'));await job;assert.equal(form.inert,false);assert(form.all().some(n=>n.text==='PDF changed'));assert.equal(controls.text.value,'A');
 job=send();form.isConnected=false;runs[1].no(Error('locked'));await job;assert.match(told(),/locked/);job=send();runs[2].ok();await job;assert.equal(m.shown,false);
});
test('a capture that fails after its window closed is shown again, under the kind it was sent as',async()=>{
 const slow=later(),Q=slice('class','class QuickAddModal','class ResourceTagsModal',{cap:s=>s,TRACK_KINDS:{},parseTask:text=>({text}),expandCapture:x=>x}),m=new Q({app:{},captureExpense:()=>slow.done},'expense');m.open();m.onOpen();
 const [i]=m.contentEl.querySelectorAll('input'),tabs=m.contentEl.querySelectorAll('button');i.value='250 food lunch';const job=i.onkeydown({key:'Enter',preventDefault(){}});assert(tabs.length===3&&tabs.every(b=>b.disabled));
 m.close();slow.no(Error('note is locked'));await job;assert.match(told(),/note is locked[^]*250 food lunch/);
});

/* ---- adaptive layout ---- */
const TODAY=require(src+'today.cjs'),ADAPT=require(src+'adapt.cjs'),D='2026-12-24';
const plugin=()=>{const P={cfg:{shape:structuredClone(ADAPT.DAY_ONE),learn:{on:true,days:{},answers:{},last:'',applied:[],since:''},focusMin:50},timer:{dur:3000,left:3000},saves:0,views:()=>[],saveSettings:async()=>{if(P.full)throw Error('disk full');P.saves++}};return P};
const hide={id:'fold:music',title:'Put Music away?',set:{'shape.hidden':['music']}},shorter={id:'focus:25',title:'Focus for 25 minutes?',set:{focusMin:25}},view=P=>({plugin:P,S:{today:()=>D}});
test('undo takes back one change and leaves what you set by hand',async()=>{
 let P=plugin();await TODAY.accept(view(P),hide);const [a]=P.cfg.learn.applied;P.cfg.shape.hidden=['music','calendar'];await TODAY.undo(P,a);assert.deepEqual(P.cfg.shape.hidden,['calendar']);assert.equal(P.cfg.learn.answers['fold:music'],'never');
 const before=structuredClone(P.cfg);await TODAY.undo(P,a);assert.deepEqual(P.cfg,before,'a second click undid something else');
 P=plugin();await TODAY.accept(view(P),shorter);assert.equal(P.timer.left,1500);P.cfg.focusMin=40;await TODAY.undo(P,P.cfg.learn.applied[0]);assert.equal(P.cfg.focusMin,40);assert.match(told(),/stays as you set it/);
 P=plugin();await Promise.all([TODAY.accept(view(P),hide),TODAY.accept(view(P),shorter)]);assert.equal(P.cfg.focusMin,50,'one change a day, also from two panes');
});
test('a layout change that cannot be saved is taken back and said',async()=>{
 const P=plugin();P.full=true;let before=structuredClone(P.cfg);await TODAY.accept(view(P),shorter);assert.deepEqual([P.cfg,P.timer.left],[before,3000]);assert.match(told(),/disk full/);
 P.full=false;await TODAY.accept(view(P),shorter);before=structuredClone(P.cfg);P.full=true;await TODAY.undo(P,P.cfg.learn.applied[0]);assert.deepEqual([P.cfg,P.timer.left],[before,1500]);assert.match(told(),/disk full/);
});
test('forgetting also stops a reading under way and ignores older Activity',async()=>{
 const learned=Function('ob','A','DAY',cut(fs.readFileSync(src+'today.cjs','utf8'),'function learned(v)','function dress(v)')+'return learned')(()=>ob,ADAPT,'YYYY-MM-DD'),P=plugin(),read=[],slow=later(),v={plugin:P,S:{today:()=>D,readLog:async d=>{read.push(d);await slow.done;return ['07:00:00 · ev-1 · daily.check · Run']}}};
 learned(v);P.seen=null;slow.ok();for(let i=0;i<80;i++)await tick();assert.equal(P.seen,null);
 P.cfg.learn.since='2026-12-22';read.length=0;learned(v);for(let i=0;i<20;i++)await tick();assert.deepEqual(read,['2026-12-24','2026-12-23']);assert(P.seen.data);
 P.seen=null;v.S.readLog=async()=>{throw Error('locked')};const log=console.error;console.error=()=>{};try{learned(v);await tick();await tick()}finally{console.error=log}assert.equal(P.seen.error,'locked');
});
test('a habit may have any name, and saved answers do not contain it',()=>{
 const logs={};for(let i=0;i<8;i++)logs[new Date(Date.parse(D)-i*864e5).toISOString().slice(0,10)]=['07:10:00 · ev-1 · daily.check · constructor'];
 assert.equal(ADAPT.usual(ADAPT.digest(logs).ticks.constructor),'morning');
 const [p]=ADAPT.proposals({today:D,rates:[{name:'Therapy',recent:.05,before:.7}]});assert.match(p.id,/^ease:/);assert(!/therapy/i.test(p.id));
});
test('Focus on a task counts for the project of that task',()=>{
 const run=plan=>{const T={target:'A.md'},P={startTimer:n=>{T.name=n}};Function('plan','T','P','x','('+cut(fs.readFileSync(src+'today.cjs','utf8'),"() => { T.target = plan",' /* the time belongs')+')()')(plan,T,P,{name:'Lab'});return T};
 assert.deepEqual(run({file:{path:'B.md'}}),{target:'B.md',name:'Lab'});assert.deepEqual(run(null),{target:'',name:'Lab'});
});

/* ---- Devspace ---- */
const DEV=require(src+'devcore.cjs'),cp=require('node:child_process');
test('a save never replaces what another editor wrote meanwhile',t=>{
 const d=temp(t),f=path.join(d,'a.py'),write=fs.writeFileSync;write(f,'old');
 t.mock.method(fs,'writeFileSync',(p,...x)=>{write(p,...x);if(String(p).endsWith('.sutra-tmp'))write(f,'theirs')});
 assert.throws(()=>DEV.save(d,'a.py','mine','old'),DEV.Conflict);assert.equal(fs.readFileSync(f,'utf8'),'theirs');assert.deepEqual(fs.readdirSync(d),['a.py']);
});
test('Stop that fails is said, and can be pressed again',{timeout:15000},async t=>{
 const d=temp(t);fs.writeFileSync(path.join(d,'a.js'),'setTimeout(()=>{},20000)');let child,stuck=later();const spawn=cp.spawn;
 t.mock.method(cp,'spawn',(bin,...x)=>{if(bin==='taskkill'){const e=new EventEmitter();setImmediate(()=>e.emit('close',1));return e}return child=spawn(bin,...x)});
 const job=DEV.start(d,[[process.execPath,[path.join(d,'a.js')]]],{platform:'win32',onStuck:()=>stuck.ok()});await new Promise(r=>setTimeout(r,300));
 const kill=child.kill;child.kill=()=>false;job.stop();await stuck.done;assert.equal(child.exitCode,null);child.kill=kill;job.stop();assert.equal((await job.done).ended,'stopped');
});
test('a message about line 0 is output, not a place in the file',t=>{const d=temp(t);assert.deepEqual(DEV.problems([path.join(d,'a.c')+':0:0: error: no input',path.join(d,'a.c')+':2:1: error: bad'].join('\n'),d).map(x=>x.line),[2])});
test('a file that cannot be read is not called deleted, and what runs is what you see',async t=>{
 const d=temp(t),f=path.join(d,'a.py'),text=fs.readFileSync(src+'workbench.cjs','utf8'),asked=[];
 const W=Function('fs','dev','require','return class{'+cut(text,' async refresh(){',' useDisk(now=')+cut(text,' same(){','\n')+'}')(fs,DEV,local),w=Object.assign(new W(),{root:d,rel:'a.py',cm:{},base:'x',disk:{eol:'\n'},bar:{},files(){},stale(){},dirty:()=>true,notice:(m,a)=>asked.push([m,a.map(x=>x[0])]),conflict(){asked.push('conflict')}});
 fs.writeFileSync(f,'x');assert.equal(w.same(),true);fs.writeFileSync(f,'x'.repeat(1200000));assert.equal(w.same(),false);await w.refresh();assert.match(asked[0][0],/cannot be read now/);assert.deepEqual(asked[0][1],['Try again']);
 fs.rmSync(f);await w.refresh();assert.match(asked[1][0],/moved or deleted/);assert(asked[1][1].includes('Close it and drop my edits'));
});

/* ---- files outside ---- */
test('a PDF recovery file that is a link to something else is never written or read',async t=>{
 const d=temp(t),f=path.join(d,'p.pdf'),{PDFDocument}=local('pdf-lib'),PDF=require(src+'pdf.cjs'),doc=await PDFDocument.create();doc.addPage();fs.writeFileSync(f,await doc.save({useObjectStreams:false}));
 const next=await PDF.annotate(f,PDF.revision(f),1,'one'),dir=path.join(d,'.sutra-revisions'),log=path.join(dir,fs.readdirSync(dir).find(n=>n.endsWith('.log'))),other=path.join(d,'notes.txt');
 fs.renameSync(log,other);const was=fs.readFileSync(other,'utf8');fs.linkSync(other,log);
 await assert.rejects(PDF.annotate(f,next,1,'two'),/Unsafe recovery path/);assert.throws(()=>PDF.restore(f,next),/Unsafe recovery path/);assert.equal(fs.readFileSync(other,'utf8'),was);assert.equal(PDF.revision(f),next);
 fs.unlinkSync(log);fs.renameSync(other,log);PDF.restore(f,next);assert.notEqual(PDF.revision(f),next,'control: with its own log it works');
});
test('a playlist opens sound files only, and network files only from your own music folders',async t=>{
 const d=temp(t),names=Function(['AUDIO','LISTFILE','NETWORK','isAbs','baseName','natural'].map(n=>source.split('\n').find(l=>l.startsWith('const '+n+' '))).join('\n')+';return {AUDIO,LISTFILE,NETWORK,isAbs,baseName,natural}')(),list=path.join(d,'mix.m3u');
 const L=slice('class','class LocalEngine','\n/* ---------------- ',{...names,normalizePath:x=>x,Audio:class{addEventListener(){}}}),P={settings:{localFolders:['Music']},emit(){},app:{vault:{}}},E=new L(P),track=path.join(d,'a.mp3');
 fs.writeFileSync(list,['#EXTM3U',track,path.join(d,'secrets.txt'),'\\\\host\\share\\b.mp3','b.ogg'].join('\n'));
 assert.deepEqual((await E.scan(list)).map(x=>x.path),[track,path.join(d,'b.ogg')]);assert.match(told(),/2 of 4 entries/);
 await assert.rejects(E.scan('\\\\host\\share'),/on the network/);await assert.rejects(E.scan(path.join(d,'gone')),/Cannot read/);
 P.settings.localFolders=['\\\\host\\share\\Songs'];for(const no of ['\\\\host\\share\\Songs2\\x.mp3','\\\\host\\share\\Songs\\..\\x.mp3','//other/share/x.mp3'])assert.throws(()=>E.guard(no),/network/,no);assert(E.guard('\\\\HOST\\share\\Songs\\x.mp3'));
});
test('YouTube Music stays closed when its permission rules cannot be set',()=>{
 const v=pane('  ensure(url) {','  whenReady(',{plugin:{applySitePolicy:()=>false,emit(){}}});v.ensure();assert.equal(v.wv,undefined);assert.match(told(),/was not opened/);
});

/* ---- voice ---- */
globalThis.SUTRA_VOICE=sha('worker');
const {Voice,put,record}=require(src+'voice.cjs'),PACKS=require(src+'voice-packs.json'),{hear}=require(src+'voice-hear.cjs');
globalThis.InputEvent=class{constructor(type){this.type=type}};
const input=(value,more={})=>{const doc={activeElement:null},i={tagName:'INPUT',type:'text',value,isConnected:true,maxLength:-1,ownerDocument:doc,getClientRects:()=>[1],events:0,setRangeText(s,a,b){i.value=i.value.slice(0,a)+s+i.value.slice(b)},dispatchEvent(){i.events++},...more};return i};
test('dictated words go where the cursor was when you began, or nowhere',()=>{
 const at=(i,from=i.value.length)=>({el:i,was:i.value,from,to:from});let i=input('Call Ann');assert.equal(put(at(i),'today'),true);assert.deepEqual([i.value,i.events],['Call Ann today',1]);
 i=input('I went');assert.equal(put(at(i,2),'never'),true);assert.equal(i.value,'I never went');i=input('Go, then');assert.equal(put(at(i,2),'now'),true);assert.equal(i.value,'Go now, then');
 i=input('Call Ann');const a=at(i,4);i.value='Call Bob';assert.equal(put(a,'x'),false);assert.equal(i.value,'Call Bob');
 i=input('Call',{maxLength:8});assert.equal(put(at(i),'tomorrow'),false);assert.equal(i.value,'Call');
 for(const gone of [{isConnected:false},{readOnly:true},{disabled:true},{type:'password'},{type:'email'}]){i=input('Call',gone);assert.equal(put(at(i),'x'),false);assert.equal(i.value,'Call')}
});
test('words without a field, and seconds without words, are shown',async()=>{
 const V=Object.assign(Object.create(Voice.prototype),{bar(){},call:async()=>({text:'buy flux',gaps:[[20,26],[40,41]],cut:false})}),sound={arrayBuffer:async()=>0};globalThis.OfflineAudioContext=class{async decodeAudioData(){return {numberOfChannels:1,getChannelData:()=>new Float32Array(1)}}};
 let i=input('');await V.write(sound,'moonshine',{el:i,was:'',from:0,to:0});assert.equal(i.value,'buy flux');assert.match(told(),/Check the text\. Nothing was understood from 0:20 to 0:26\.$/);
 i=input('',{isConnected:false});await V.write(sound,'moonshine',{el:i,was:'',from:0,to:0});assert.match(told(),/nothing was written[^]*buy flux/i);
});
test('a silent stretch and an unfinished answer are reported, not hidden',async()=>{
 const rate=16000,a=new Float32Array(45*rate);for(let i=0;i<30*rate;i++)a[i]=.2*Math.sin(i/7);const r=await hear(async()=>({text:'word',cut:true}),a);assert.equal(r.cut,true);assert.equal(r.gaps.at(-1)[1],45);assert.match(r.text,/^word/);
});
test('a voice file changed on disk is not run, and Download repairs it',async t=>{
 const model=PACKS.models.pocket,was=[PACKS.runtime.files,model.files,model.from],disk=new Map(),b=s=>Uint8Array.from(Buffer.from(s)).buffer,good={'ort.mjs':'mjs','ort.wasm':'wasm'};t.after(()=>{[PACKS.runtime.files,model.files,model.from]=was});
 PACKS.runtime.files=Object.fromEntries(Object.entries(good).map(([f,s])=>[f,[s.length,sha(s)]]));model.files={'m.onnx':[5,sha('model')]};model.from='https://x/';
 const reset=()=>{disk.clear();for(const [f,s] of [['runtime/ort.mjs','mjs'],['runtime/ort.wasm','wasm'],['runtime/worker.js','worker'],['pocket/m.onnx','model']])disk.set('p/voice/'+f,s)};let started=0;globalThis.Worker=class{constructor(){started++}postMessage(){this.onmessage({data:{id:1,done:true}})}terminate(){}};
 const make=()=>new Voice({manifest:{dir:'p'},app:{vault:{adapter:{stat:async f=>disk.has(f)?{size:disk.get(f).length}:null,exists:async f=>disk.has(f),readBinary:async f=>b(disk.get(f)),writeBinary:async(f,x)=>{disk.set(f,Buffer.from(x).toString())},mkdir:async()=>{}}}}});
 reset();let V=make();await V.engine('pocket').open;assert.equal(started,1,'control: untouched files start');
 for(const [f,bad] of [['runtime/worker.js','evil!!'],['runtime/ort.mjs','bad'],['pocket/m.onnx','MODEL']]){reset();disk.set('p/voice/'+f,bad);V=make();await assert.rejects(V.engine('pocket').open,/damaged or from another release/,f);assert.equal(started,1,f)}
 assert.equal(await V.installed('pocket'),false);ob.requestUrl=async()=>({arrayBuffer:b('wrong')});await assert.rejects(V.download('pocket'),/damaged/);assert.equal(disk.get('p/voice/pocket/m.onnx'),'MODEL');
 ob.requestUrl=async()=>({arrayBuffer:b('model')});await V.download('pocket');assert.equal(disk.get('p/voice/pocket/m.onnx'),'model');assert.equal(await V.installed('pocket'),true);
});
test('a microphone allowed too late is let go at once',async()=>{
 let stopped=0;Object.defineProperty(globalThis,'navigator',{configurable:true,value:{mediaDevices:{getUserMedia:async()=>({getTracks:()=>[{stop(){stopped++}}]})}}});
 assert.equal(await record(()=>true),null);assert.equal(stopped,1);globalThis.MediaRecorder=class{constructor(){throw Error('no codec')}};await assert.rejects(record(),/no codec/);assert.equal(stopped,2);
});
