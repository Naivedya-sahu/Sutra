'use strict';
// Devspace: one project, its linked folder, a real editor, an explicit run. Lives on the plugin so redraws keep the draft.
const fs=require('fs'),path=require('path'),dev=require('./devcore.cjs'),sheets=require('./sheet.cjs'),kit=require('./kit.cjs');
const KEY='sutra-devspace',DRAFTS='sutra-devspace-drafts';
const icon=(el,name)=>{require('obsidian').setIcon(el,name);return el};
const library=require('./library.cjs');
const RUNS=/\.(py|js|cjs|mjs|c|cpp|cc|tex|cir|net|sh|java|lean|rs|m)$/i;
const local=app=>({folders:{},commands:{},targets:{},lastRun:{},trusted:[],last:{},live:{},autolog:true,folds:{},term:false,dock:'bottom',termSize:{bottom:38,right:42},map:true,...app.loadLocalStorage(KEY)});
const store=(app,change)=>{const s=local(app);change(s);app.saveLocalStorage(KEY,s)};
const TEST='Test Project';
const SNIPS=plugin=>plugin.store.P.templates.split('/').slice(0,-1).concat('Snippets.md').join('/');
const vaultRoot=app=>fs.realpathSync(app.vault.adapter.getBasePath());

/* Folder outside the vault: remembered on this computer. Inside: the note property code_folder, so it works on every synced device. */
function linked(app,file){
 const own=local(app).folders[file.path];if(own)return own;
 return dev.fromNote(app.metadataCache.getFileCache(file)?.frontmatter?.code_folder,vaultRoot(app));
}
function renamed(app,from,to,bench){
 if(bench?.boxes.has(from)){bench.boxes.set(to,bench.boxes.get(from));bench.boxes.delete(from)}
 if(bench?.project===from){bench.project=to;bench.shown=bench.shown?.replace(from,to)}
 if(local(app).project===from)store(app,s=>{s.project=to});
 const s=local(app);if(![s.folders,s.commands,s.last,s.targets,s.lastRun,s.live].some(m=>from in m))return;
 store(app,s=>{for(const m of [s.folders,s.commands,s.last,s.targets,s.lastRun,s.live])if(from in m){m[to]=m[from];delete m[from]}});
}
// shortcut: whole-file regex colouring, off above 200 KB; use grammars if folding or smart indentation is wanted
function colours(e){
 const S=require('@codemirror/state'),{EditorView,Decoration}=require('@codemirror/view');
 const make=doc=>doc.length>200000?Decoration.none:Decoration.set((e==='md'?sheets.tokens(doc.toString()):dev.tokens(e,doc.toString())).map(([a,b,c])=>Decoration.mark({class:'su-tok-'+c}).range(a,b)));
 return S.StateField.define({create:s=>make(s.doc),update:(v,tr)=>tr.docChanged?make(tr.state.doc):v,provide:f=>EditorView.decorations.from(f)});
}

class Bench{
 constructor(plugin){
  this.plugin=plugin;this.app=plugin.app;this.turn=0;this.boxes=new Map();this.urls=[];this.closed=new Set();this.el=createDiv('su-code');
  this.drafts=this.app.loadLocalStorage(DRAFTS)||{};
  this.onFocus=()=>{if(this.el.isConnected)this.refresh().catch(e=>this.say(e.message))};window.addEventListener('focus',this.onFocus);
  this.build();
 }
 destroy(){this.gone=true;for(const b of this.boxes.values()){b.live?.stop();clearTimeout(b.logT)}clearInterval(this.tick);clearTimeout(this.liveT);clearTimeout(this.paintT);this.keep(true);this.cm?.destroy();this.revoke();window.removeEventListener('focus',this.onFocus);this.el.remove()}
 btn(parent,ico,label,fn,{text='',cls=''}={}){
  const b=parent.createEl('button',{cls:(text?'':'clickable-icon ')+cls,attr:{title:label,'aria-label':label}});icon(b.createSpan(),ico);if(text)b.createSpan({text});
  b.onclick=async e=>{try{await fn(e)}catch(err){this.say(err.message);new (require('obsidian').Notice)(err.message)}};return b;
 }
 build(){
  const top=this.el.createDiv('su-code-top');
  this.pick=top.createEl('select',{cls:'dropdown su-code-title',attr:{'aria-label':'Project',title:'Change project'}});
  this.pick.onchange=()=>{const v=this.pick.value;if(v==='+new'||v==='+rename'){this.pick.value=this.project;return v==='+new'?this.newSpace():this.rename()}this.choose(v).catch(e=>this.say(e.message))};
  this.goBtn=this.btn(top,'square-arrow-out-up-right','Open the project page',()=>this.view.go({root:'work',plan:this.project}),{cls:'su-code-project'});
  this.away=this.btn(top,'loader','Show the running project',()=>this.choose(this.awayAt),{text:' ',cls:'su-code-away'});this.away.hidden=true;
  top.createSpan('atd-spacer');
  this.insBtn=this.btn(top,'plus',`Insert a cell, snippet or concept (${this.mod()}I)`,()=>this.insert(),{text:'Insert',cls:'su-code-insert'});
  this.liveBtn=this.btn(top,'activity','Live: save and run one second after you stop typing',()=>this.toggleLive(),{text:'Live',cls:'su-code-live'});
  this.saveBtn=this.btn(top,'save',`Save (${this.mod()}S)`,()=>this.save(),{text:'Save',cls:'su-code-save'});
  this.runner=top.createSpan('su-code-runner');
  this.runBtn=this.btn(top,'play',`Save and run (${this.mod()}Enter)`,()=>this.run(),{text:'Save & run',cls:'mod-cta su-code-run'});
  this.stopBtn=this.btn(top,'square','Stop the running program',()=>this.stop?.(),{text:'Stop',cls:'mod-warning su-code-stop'});this.stopBtn.hidden=true;
  this.btn(top,'ellipsis-vertical','Folder, tools and examples',e=>this.menu(e),{cls:'su-code-more'});
  this.start=this.el.createDiv('su-code-start');
  this.body=this.el.createDiv('su-code-body');
  const side=this.body.createDiv('su-code-side');
  const files=this.section(side,'files','Files');this.btn(files.head,'file-plus','New file',()=>this.newFile(),{cls:'su-code-new'});
  this.tree=files.body;this.tree.addClass('su-code-files');
  this.secs={tasks:this.section(side,'tasks','Project tasks'),know:this.section(side,'know','Learned here'),other:this.section(side,'other','Other #dev tasks')};this.know=this.secs.know.body;
  const main=this.body.createDiv('su-code-main');
  this.bar=main.createDiv({cls:'su-code-bar',attr:{role:'alert'}});this.bar.hidden=true;
  this.deck=main.createDiv('su-code-deck');this.code=this.deck.createDiv('su-code-code');
  this.grip=this.deck.createDiv({cls:'su-code-grip',attr:{role:'separator',tabindex:'0','aria-label':'Resize terminal','aria-valuemin':'15','aria-valuemax':'80'}});
  this.term=this.deck.createDiv('su-code-term');this.out=this.term.createDiv({cls:'su-code-out',attr:{role:'region',tabindex:'0','aria-labelledby':'su-code-terminal'}});
  const form=this.term.createEl('form',{cls:'su-code-line'});icon(form.createSpan(),'chevron-right');
  this.line=form.createEl('input',{type:'text',attr:{placeholder:'One command, for example: git status',spellcheck:'false',autocomplete:'off'}});
  form.onsubmit=e=>{e.preventDefault();this.type()};this.line.onkeydown=e=>this.recall(e);
  const strip=main.createDiv('su-code-strip');
  this.termBtn=this.btn(strip,'square-terminal','Show or hide the terminal (Ctrl+`)',()=>this.toggleTerm(),{text:'Terminal',cls:'su-code-termbtn'});this.termBtn.id='su-code-terminal';this.termMark=this.termBtn.createSpan();
  this.previewBtn=this.btn(strip,'image','Show preview',()=>this.showPreview(!this.previewing),{text:'Preview',cls:'su-preview-toggle'});this.previewBtn.hidden=true;
  this.dockBtn=this.btn(strip,'panel-right','Dock terminal on the right',()=>this.dock({dock:local(this.app).dock==='right'?'bottom':'right'}),{cls:'su-code-dock'});
  this.state=strip.createDiv({cls:'su-code-state',attr:{role:'status'}});
  this.btn(files.head,'library','Browse library',()=>this.library(),{cls:'su-library-open'});
  this.el.addEventListener('keydown',e=>{if(e.ctrlKey&&e.code==='Backquote'){e.preventDefault();this.toggleTerm()}});
  this.resize();this.dock();
 }
 mod(){return process.platform==='darwin'?'⌘':'Ctrl+'}
 say(t){this.state.setText(t)}
 file(){return this.project?this.app.vault.getAbstractFileByPath(this.project):null}

 /* ---- called on every Sutra redraw ---- */
 async mount(view,parent,D){
  this.view=view;const top=this.cm?.scrollDOM.scrollTop||0,outTop=this.out.scrollTop;
  parent.append(this.el);if(this.cm){this.cm.scrollDOM.scrollTop=top;this.cm.requestMeasure()}this.out.scrollTop=outTop;
  if(this.settling)return;this.take(D);
  // A temporarily absent project must never redirect a run to another folder.
  const wanted=this.project||local(this.app).project;
  this.project=wanted?(this.plans.some(p=>p.file.path===wanted)?wanted:''):(this.plans.find(p=>p.title===TEST)?.file.path||'');
  this.options();this.showTasks();this.learned();
  const root=this.project?linked(this.app,this.file()):null;
  if(this.shown!==this.project+'|'+root)await this.load();else await this.refresh();
 }
 options(){
  this.pick.empty();if(!this.project)this.pick.createEl('option',{value:'',text:TEST});
  for(const [name,on] of [['With a code folder',true],['No code folder yet',false]]){
   const rows=this.plans.filter(p=>!!linked(this.app,p.file)===on);if(!rows.length)continue;
   const g=this.pick.createEl('optgroup',{attr:{label:name}});for(const p of rows)g.createEl('option',{value:p.file.path,text:p.title+(this.boxes.get(p.file.path)?.live?' · running':'')});
  }
  const acts=this.pick.createEl('optgroup',{attr:{label:'Space'}});acts.createEl('option',{value:'+new',text:'New space…'});if(this.project)acts.createEl('option',{value:'+rename',text:'Rename this project…'});
  this.pick.value=this.project;this.goBtn.disabled=!this.project;
  const other=this.plans.find(p=>p.file.path!==this.project&&this.boxes.get(p.file.path)?.live);
  this.away.hidden=!other;if(other){this.awayAt=other.file.path;this.away.lastElementChild.setText(other.title+' is running')}
 }
 async choose(p){this.keep();this.project=p;store(this.app,s=>{s.project=p});this.options();this.showTasks();this.learned();await this.load()}
 async load(){
  const f=this.file(),folder=f&&linked(this.app,f);this.shown=this.project+'|'+(folder||null);
  this.keep();this.root=null;this.close();this.clear();this.start.empty();this.bar.hidden=true;
  let why='';if(folder)try{this.root=dev.checkFolder(folder,vaultRoot(this.app))}catch(e){why=e.message}
  this.body.hidden=!this.root;this.start.hidden=!!this.root;this.buttons();
  if(!this.root){this.welcome(why);return}
  this.closed.clear();this.files();
  const list=this.names.filter(dev.editable),last=local(this.app).last[this.project];
  const first=list.includes(last)?last:list.find(n=>/^main\./.test(n))||list.find(n=>/\.py$/.test(n))||list[0];
  if(first)await this.open(first);else this.blank();
  const old=this.box();if(old.live&&old.live.root!==this.root)old.live.stop();if(old.shown?.root===this.root)this.show(old.shown);
 }
 welcome(why){
  const s=this.start,f=this.file();
  s.createEl('h3',{text:f?`Connect ${this.plans.find(p=>p.file===f)?.title||f.basename} to its code`:TEST});
  if(why)s.createEl('p',{cls:'su-error',text:why});
  if(!f){
   s.createEl('p',{text:'An empty space to write, run and debug in. Start here and rename it later, or choose a project from the title above.'});
   this.btn(s.createDiv('su-code-row'),'plus','Create the project note and its code folder',()=>this.createSpace(),{text:'Start Test Project',cls:'mod-cta su-code-begin'});return;
  }
  const ol=s.createEl('ol');for(const t of ['Connect the folder that holds its code.','Open a file, edit it, then Save & run. Errors link to their line.'])ol.createEl('li',{text:t});
  const row=s.createDiv('su-code-row');
  this.btn(row,'folder-open','Choose an existing folder on this computer',()=>this.browse(),{text:'Choose existing folder',cls:'mod-cta su-code-browse'});
  this.btn(row,'folder-plus','Create a folder beside the project note',()=>this.makeFolder(),{text:'Create one in the vault',cls:'su-code-create'});
  s.createEl('p',{cls:'atd-sub',text:'A folder outside the vault is remembered on this computer only. A folder in the vault is saved in the project note as code_folder. Nothing runs when you connect it.'});
 }
 async browse(){
  const f=this.file(),r=await require('electron').remote.dialog.showOpenDialog({title:'Code folder for '+f.basename,properties:['openDirectory','createDirectory']});
  if(!r.canceled&&r.filePaths[0])await this.link(f,r.filePaths[0]);
 }
 async makeFolder(){
  const f=this.file(),dir=path.posix.join(f.parent.path==='/'?'':f.parent.path,f.basename+' code');
  if(!this.app.vault.getAbstractFileByPath(dir))await this.app.vault.createFolder(dir);
  await this.link(f,path.join(vaultRoot(this.app),dir));
 }
 async link(f,folder){
  const base=vaultRoot(this.app),real=dev.checkFolder(folder,base);
  if(dev.inside(base,real)){
   const rel=path.relative(base,real).split(path.sep).join('/');
   await this.plugin.store.setFm(f,{code_folder:rel});store(this.app,s=>{delete s.folders[f.path]});
   for(let i=0;i<40&&this.app.metadataCache.getFileCache(f)?.frontmatter?.code_folder!==rel;i++)await sleep(50);
  }else store(this.app,s=>{s.folders[f.path]=real});
  this.project=f.path;store(this.app,s=>{s.project=f.path});this.options();await this.load();
 }
 async unlink(){
  const f=this.file();this.keep();
  if(local(this.app).folders[f.path])store(this.app,s=>{delete s.folders[f.path]});
  else{await this.plugin.store.setFm(f,{code_folder:null});for(let i=0;i<40&&linked(this.app,f);i++)await sleep(50)}
  this.options();await this.load();
 }

 /* ---- files ---- */
 files(){
  const {files,more}=dev.list(this.root),top=this.tree.scrollTop;this.names=files;this.tree.empty();
  const dirs=new Map([['',this.tree]]);
  const host=dir=>{
   if(dirs.has(dir))return dirs.get(dir);
   const d=host(path.posix.dirname(dir)==='.'?'':path.posix.dirname(dir)).createEl('details');d.open=!this.closed.has(dir);
   d.createEl('summary',{text:path.posix.basename(dir)});d.ontoggle=()=>d.open?this.closed.delete(dir):this.closed.add(dir);dirs.set(dir,d);return d;
  };
  for(const rel of files){
   const dir=path.posix.dirname(rel),can=dev.editable(rel),media=dev.MEDIA.test(rel),app=dev.APPS[dev.ext(rel)];
   const b=host(dir==='.'?'':dir).createEl('button',{cls:'su-code-file',attr:{title:can||media?rel:app?`${rel} · opens in ${app}`:rel+' · not a text file','aria-current':String(rel===this.rel)}});
   b.disabled=!can&&!media&&!app;b.createSpan({text:path.posix.basename(rel)});if(app&&!can)icon(b.createSpan('su-code-ext'),'external-link');
   b.oncontextmenu=e=>{e.preventDefault();this.fileMenu(e,rel,app)};
   if(this.drafts[this.abs(rel)])b.createSpan({cls:'su-code-dot',attr:{'aria-label':'unsaved','title':'Unsaved changes'}});
   b.onclick=()=>(can?this.open(rel,null,true):media?this.preview([rel]):this.external(rel)).catch(e=>this.say(e.message));
  }
  if(!files.length)this.tree.createDiv({cls:'atd-sub',text:'Empty folder'});
  if(more)this.tree.createDiv({cls:'atd-sub',text:'Large folder: first 500 files, 5 levels.'});
  this.tree.scrollTop=top;
 }
 async external(rel){
  if(!dev.APPS[dev.ext(rel)])throw Error('This file type is not opened from here.');
  const why=await require('electron').shell.openPath(dev.resolve(this.root,rel));this.say(why?`No program opened ${rel}: ${why}`:`${rel} sent to ${dev.APPS[dev.ext(rel)]}.`);
 }
 fileMenu(e,rel,app){
  const m=new (require('obsidian').Menu)(),add=(title,ico,fn)=>m.addItem(i=>i.setTitle(title).setIcon(ico).onClick(()=>Promise.resolve().then(fn).catch(x=>this.say(x.message))));
  if(app)add('Open in '+app,'external-link',()=>this.external(rel));
  if(/\.(kicad_pcb|kicad_sch|stl|3mf|svg)$/i.test(rel))add('Preview here','box',()=>{const f=dev.resolve(this.root,rel),b=fs.readFileSync(f);require('./viewer.cjs').open(this.app,this.plans.find(p=>p.file.path===this.project),new File([b],path.basename(f)))});
  add('Show in file manager','folder-search',()=>require('electron').shell.showItemInFolder(dev.resolve(this.root,rel)));m.showAtMouseEvent(e);
 }
 abs(rel){return path.join(this.root,rel)}
 blank(){
  this.code.empty();const c=this.code.createDiv('su-code-blank');c.createEl('p',{text:'New project. Start from its phases, or from one small example:'});
  const w=c.createDiv('su-code-row');this.btn(w,'route','Add phases and one starter sheet each',()=>this.workflow(),{text:'Start a workflow',cls:'mod-cta su-code-workflow'});this.btn(w,'notebook-pen','Create a sheet with a runnable cell',()=>this.add(kit.SHEETS.at(-1).file,kit.SHEETS.at(-1).make(this.file().basename)),{text:'Blank sheet'});
  const row=c.createDiv('su-code-row');
  this.btn(row,'library','Inspect source and requirements',()=>this.library(),{text:'Browse examples'});
  this.say('Files are created in '+this.root);
 }
 async add(rel,text){const f=dev.create(this.root,rel,text);this.files();await this.open(f)}
 library(group){clearTimeout(this.liveT);return require('./library-view.cjs')(this,SNIPS(this.plugin),group)}
 newFile(){return this.library('Templates')}
 close(){this.mini?.remove();this.mini=null;this.cm?.destroy();this.cm=null;this.rel=null;this.disk=null;this.code.empty();this.say('')}
 async open(rel,at,focus=false){
  if(rel===this.rel){if(at)this.jump(at);return}
  this.pathsRoot=null;const disk=dev.read(this.root,rel);this.keep();this.close();
  this.rel=rel;this.disk=disk;this.base=disk.raw;this.bar.hidden=true;
  const draft=this.drafts[this.abs(rel)];if(draft)this.base=draft.base;
  this.editor(draft?draft.text:disk.text);
  store(this.app,s=>{s.last[this.project]=rel});
  if(draft&&(draft.base!==disk.raw||disk.mixed))this.conflict();
  this.files();this.status();this.cellsOut();if(this.current?.verdict)this.mark(this.current.found);if(at)this.jump(at);else if(focus)this.cm.focus();
 }
 editor(text){
  const V=require('@codemirror/view'),S=require('@codemirror/state'),C=require('@codemirror/commands'),L=require('@codemirror/language'),lint=require('@codemirror/lint'),e=dev.ext(this.rel);
  const wide=/^(py|c|h|cpp|cc|hpp|ino|m)$/.test(e)?4:2;
  const md=e==='md',bench=this;this.setCells=S.StateEffect.define();
  class Out extends V.WidgetType{constructor(o){super();this.o=o}eq(x){return x.o===this.o}toDOM(){return bench.cellView(this.o)}ignoreEvent(){return true}}
  const results=S.StateField.define({create:()=>V.Decoration.none,provide:f=>V.EditorView.decorations.from(f),update:(v,tr)=>{v=v.map(tr.changes);
   for(const x of tr.effects)if(x.is(this.setCells))v=V.Decoration.set(x.value.filter(r=>r.line<=tr.state.doc.lines).map(r=>V.Decoration.widget({widget:new Out(r.out),block:true,side:1}).range(tr.state.doc.line(r.line).to)));return v}});
  this.cm=new V.EditorView({parent:this.code,state:S.EditorState.create({doc:text,extensions:[
   S.Prec.highest(V.keymap.of([{key:'Mod-s',run:()=>{this.save().catch(x=>this.say(x.message));return true}},{key:'Mod-i',run:()=>{this.insert().catch(x=>this.say(x.message));return true}},{key:'Mod-Enter',run:()=>{this.run().catch(x=>this.say(x.message));return true}}])),
   ...(md?[results,V.EditorView.lineWrapping,V.EditorView.domEventHandlers({mousedown:(ev,cm)=>{if(!(ev.ctrlKey||ev.metaKey))return false;const pos=cm.posAtCoords({x:ev.clientX,y:ev.clientY}),l=pos===null?null:cm.state.doc.lineAt(pos),hit=l&&[...l.text.matchAll(/\[\[([^\]\n]+)\]\]/g)].find(m=>pos>=l.from+m.index&&pos<=l.from+m.index+m[0].length);if(!hit)return false;this.app.workspace.openLinkText(hit[1].split('|')[0],this.vaultPath(this.rel)||'',true);return true}})]:[]),
   V.lineNumbers(),V.highlightActiveLine(),V.highlightActiveLineGutter(),V.drawSelection(),C.history(),L.bracketMatching(),L.indentUnit.of(' '.repeat(wide)),S.EditorState.tabSize.of(wide),lint.lintGutter(),
   this.hues=colours(e),V.keymap.of([...C.defaultKeymap,...C.historyKeymap,C.indentWithTab]),S.EditorState.readOnly.of(this.disk.mixed),
   V.EditorView.contentAttributes.of({'aria-label':this.rel+' source',spellcheck:'false'}),
   V.EditorView.updateListener.of(u=>{if(u.docChanged){clearTimeout(this.wait);this.wait=setTimeout(()=>this.keep(),400);this.status();this.stale();this.later()}if(u.docChanged||u.geometryChanged)this.mini?.draw()})
  ]})});this.map();
 }
 text(){return this.cm.state.doc.toString()}
 dirty(){return !!this.cm&&!this.disk.mixed&&this.text().replace(/\n/g,this.disk.eol)!==this.base}
 /* Unsaved text survives file switches, redraws and restarts on this computer. */
 keep(){
  clearTimeout(this.wait);if(!this.cm||!this.root||this.disk.mixed)return; // read-only then: nothing was typed, a kept draft waits for your choice
  const k=this.abs(this.rel),had=!!this.drafts[k];
  if(this.dirty())this.drafts[k]={text:this.text(),base:this.base};else delete this.drafts[k];
  if(had||this.drafts[k])this.app.saveLocalStorage(DRAFTS,this.drafts);
  if(had!==!!this.drafts[k])this.files();
 }
 status(){
  this.buttons();if(!this.cm)return;const e=dev.ext(this.rel);
  this.say(`${this.rel} · ${dev.KINDS[e]||'Text'} · ${this.disk.mixed?'Read-only: mixed line endings':this.dirty()?'Unsaved':'Saved'}`);
 }
 buttons(){
  const on=!!this.cm;this.saveBtn.disabled=!on||!this.dirty();
  const t=on?this.target():{};this.runBtn.lastElementChild.setText('Save & run'+(t.command?' command':t.rel&&t.rel!==this.rel?' '+path.posix.basename(t.rel):''));
  const source=this.targetSource(t),ids=t.rel?library.ids(t.rel,source):[],can=this.canLive(t);
  const lookup=this.pathsRoot===this.root?this.paths:new Map();this.paths=lookup;this.pathsRoot=this.root;
  const paths=ids.map(id=>{if(!lookup.has(id))lookup.set(id,dev.finder(this.root).tool(id));return lookup.get(id)});
  const label=t.command?'Command':t.missing?'Missing target':ids.map((id,i)=>paths[i]?(/[\\/]\.?venv[\\/]/i.test(paths[i])?'.venv · ':'')+path.basename(paths[i]).replace(/\.exe$/i,''):'Missing '+dev.TOOLS[id].name).join(' + ');
  this.runner.setText(label);this.runner.title=[t.command||t.rel||t.missing,...paths].filter(Boolean).join('\n');
  this.liveBtn.disabled=!can;this.liveBtn.title=can?'Run one second after editing':'Manual target · Live paused';
  this.insBtn.disabled=!on;this.liveBtn.hidden=!on;this.liveBtn.setAttribute('aria-pressed',String(this.liveOn()&&can));this.body.toggleClass('is-sheet',/\.md$/i.test(this.rel||''));this.runBtn.disabled=!on||!!this.stop;this.runBtn.hidden=!!this.stop;this.stopBtn.hidden=!this.stop;
 }
 async refresh(){
  if(!this.root)return;
  if(!fs.existsSync(this.root))return this.load();
  this.files();this.stale();if(!this.cm)return;
  let now;try{now=dev.read(this.root,this.rel)}catch(e){
   if(e.code!=='ENOENT'){this.unread=true;this.notice(`This file cannot be read now, so nothing was saved or closed. Your text is still here. (${e.message})`,[['Try again',()=>this.refresh()]]);return}
  }
  if(this.unread){this.unread=false;this.bar.hidden=true}
  if(!now){this.notice('This file was moved or deleted outside Devspace.',[['Save it again',async()=>{const text=this.text().replace(/\n/g,this.disk.eol);dev.create(this.root,this.rel,text);this.base=text;this.bar.hidden=true;this.keep();this.files();this.status()}],[this.dirty()?'Close it and drop my edits':'Close it',async()=>{const k=this.abs(this.rel);this.close();delete this.drafts[k];this.app.saveLocalStorage(DRAFTS,this.drafts);await this.load()}]]);return}
  if(now.raw===this.base){return}
  if(this.dirty()||this.disk.mixed&&this.drafts[this.abs(this.rel)])this.conflict();else this.useDisk(now);
 }
 useDisk(now=dev.read(this.root,this.rel)){
  const at=this.cm.state.selection.main.head,rel=this.rel,k=this.abs(rel);if(this.drafts[k]){delete this.drafts[k];this.app.saveLocalStorage(DRAFTS,this.drafts)}
  this.close();this.rel=rel;this.disk=now;this.base=now.raw;this.bar.hidden=true;
  this.editor(now.text);this.cm.dispatch({selection:{anchor:Math.min(at,now.text.length)}});this.keep();this.files();this.status();
 }
 conflict(){
  this.notice('This file changed on disk while you were editing.',[
   ['Load disk version, drop my edits',async()=>this.useDisk()],
   ['Keep mine, replace disk on save',async()=>{const now=dev.read(this.root,this.rel);this.disk={...now,mixed:false};this.base=now.raw;this.bar.hidden=true;this.keep();this.status()}]]);
 }
 notice(text,actions){
  this.bar.empty();this.bar.hidden=false;this.bar.createSpan({text});
  for(const [label,fn] of actions)this.bar.createEl('button',{text:label}).onclick=()=>fn().catch(e=>this.say(e.message));
 }
 async save(){
  if(!this.cm)return false;if(this.disk.mixed||!this.dirty())return true;
  try{this.base=dev.save(this.root,this.rel,this.text(),this.base,this.disk.eol)}
  catch(e){if(e instanceof dev.Conflict){await this.refresh();return false}throw e}
  if(this.box().live)this.box().live.touched=true;
  this.keep();this.status();this.stale();if(/\.md$/i.test(this.rel))setTimeout(()=>{if(!this.gone&&this.plans)this.learned()},1500);return true;
 }
 jump({line,col=1}){
  const doc=this.cm.state.doc,l=doc.line(Math.max(1,Math.min(line,doc.lines))),pos=Math.min(l.from+col-1,l.to);
  this.cm.dispatch({selection:{anchor:pos},effects:require('@codemirror/view').EditorView.scrollIntoView(pos,{y:'center'})});this.cm.focus();
 }

 /* the text you see is the text a program would read */
 same(){try{return dev.read(this.root,this.rel).raw===this.base}catch{return false}}

 /* ---- side sections, each collapsible and remembered ---- */
 section(parent,key,title){
  const box=parent.createDiv('su-code-sec is-'+key),head=box.createDiv('su-code-h'),b=head.createEl('button',{cls:'su-code-fold'}),body=box.createDiv('su-code-sbody');
  icon(b.createSpan(),'chevron-down');const name=b.createSpan({text:title});
  const draw=()=>{const shut=!!local(this.app).folds[key];b.setAttribute('aria-expanded',String(!shut));body.hidden=shut;box.toggleClass('is-folded',shut)};
  b.onclick=()=>{store(this.app,s=>{if(s.folds[key])delete s.folds[key];else s.folds[key]=true});draw()};draw();
  return {box,head,body,name};
 }
 /* ---- terminal: opened from the bottom ribbon, docked below or right ---- */
 dock(change={}){
  store(this.app,s=>Object.assign(s,change));const s=local(this.app),right=s.dock==='right',size=s.termSize[s.dock];
  this.deck.toggleClass('is-right',right);this.deck.style.setProperty('--term',size+'%');this.term.hidden=this.grip.hidden=this.dockBtn.hidden=!s.term;
  this.termBtn.setAttribute('aria-expanded',String(s.term));this.grip.setAttribute('aria-orientation',right?'vertical':'horizontal');this.grip.setAttribute('aria-valuenow',String(Math.round(size)));
  const to=right?'Dock terminal below':'Dock terminal on the right';this.dockBtn.title=to;this.dockBtn.setAttribute('aria-label',to);icon(this.dockBtn.firstElementChild,right?'panel-bottom':'panel-right');
  this.cm?.requestMeasure();
 }
 showPreview(on){
  if(on&&this.term.hidden)this.dock({term:true});
  this.previewing=on;this.out.toggleClass('is-preview',on);this.line.form.hidden=on;
  this.previewBtn.setAttribute('aria-pressed',String(on));this.termBtn.setAttribute('aria-expanded',String(!on&&!this.term.hidden));
  this.out.scrollTop=0;
 }
 toggleTerm(){if(this.previewing&&!this.term.hidden){this.showPreview(false);this.line.focus();return}this.showPreview(false);const term=!local(this.app).term;this.dock({term});if(term)this.line.focus();else this.cm?.focus()}
 resize(){
  const g=this.grip,size=n=>Math.max(15,Math.min(80,n)),keep=n=>{const s=local(this.app);this.dock({termSize:{...s.termSize,[s.dock]:size(n)}})};
  g.onpointerdown=e=>{
   e.preventDefault();g.setPointerCapture(e.pointerId);const r=this.deck.getBoundingClientRect(),right=local(this.app).dock==='right';let n=0;
   g.onpointermove=e=>{n=size(100*(right?(r.right-e.clientX)/r.width:(r.bottom-e.clientY)/r.height));this.deck.style.setProperty('--term',n+'%')};
   g.onpointerup=g.onpointercancel=()=>{g.onpointermove=g.onpointerup=g.onpointercancel=null;if(n)keep(n)};
  };
  g.onkeydown=e=>{const d={ArrowUp:5,ArrowLeft:5,ArrowDown:-5,ArrowRight:-5}[e.key];if(d){e.preventDefault();const s=local(this.app);keep(s.termSize[s.dock]+d)}};
 }
 async type(){
  const text=this.line.value.trim();if(!text)return;if(this.stop){this.say('Stop the running program first.');return}
  this.typed=[text,...(this.typed||[]).filter(x=>x!==text)].slice(0,30);this.typedAt=-1;this.line.value='';
  try{await this.run(false,text)}catch(e){this.clear();this.out.createEl('p',{cls:'su-error',text:e.message})}
 }
 recall(e){
  const d={ArrowUp:1,ArrowDown:-1}[e.key];if(!d||!this.typed?.length)return;
  e.preventDefault();this.typedAt=Math.max(-1,Math.min(this.typed.length-1,(this.typedAt??-1)+d));this.line.value=this.typed[this.typedAt]||'';
 }
 map(){this.mini?.remove();this.mini=this.cm&&local(this.app).map?require('./minimap.cjs').attach(this.cm,this.code,this.hues):null}
 /* ---- spaces: a project note, titled Test Project until renamed ---- */
 take(D){const {visible}=require('./desk.cjs');this.D=D;this.plans=D.plans.filter(p=>p.kind==='project'&&!p.archived&&visible(this.view,p.file))}
 /* The index trails the disk; a redraw meanwhile must not switch project. */
 async settle(work){
  this.settling=true;
  try{
   const {file,title}=await work();
   for(let i=0;i<60;i++){this.take(await this.view.S.load());if(this.plans.some(p=>p.file.path===file.path&&p.title===title))return file;await sleep(100)}
   throw Error('Saved, but not listed yet. Open Devspace again.');
  }finally{this.settling=false}
 }
 newSpace(){
  this.view.sheet('New space',[['name','Title','text',TEST,true]],'Create',d=>this.createSpace(d.name.trim()||TEST),'Creates a project note and a code folder beside it, both in the vault.');
 }
 async createSpace(name=TEST){
  const S=this.view.S,f=await this.settle(async()=>{const file=await S.fromTemplate('Project',S.P.projects,name,{status:'active'}),title=/ \d+$/.test(file.basename)&&!/ \d+$/.test(name)?file.basename:name;await S.setFm(file,{title});return {file,title}});
  await this.choose(f.path);await this.makeFolder();
 }
 rename(){
  const f=this.file(),old=this.plans.find(p=>p.file===f)?.title||f.basename;
  this.view.sheet('Rename project',[['title','Title','text',old,true]],'Rename',async d=>{
   const title=d.title.trim(),base=title.replace(/[\\/:*?"<>|#^[\]]/g,'').trim().slice(0,80);if(!base)throw Error('Enter a title.');
   const to=require('obsidian').normalizePath(`${f.parent.path}/${base}.md`);
   if(to!==f.path&&this.app.vault.getAbstractFileByPath(to))throw Error('A project with this title exists.');
   this.keep();await this.settle(async()=>{if(to!==f.path)await this.app.fileManager.renameFile(f,to);await this.view.S.setFm(f,{title});return {file:f,title}});
   this.options();this.showTasks();this.learned();await this.refresh();
  },'Renames the project note and links to it. The code folder keeps its name.');
 }

 /* ---- run: every project keeps its own runs, so switching never kills or hides one ---- */
 box(){let b=this.boxes.get(this.project);if(!b)this.boxes.set(this.project,b={list:[],shown:null,live:null});return b}
 get stop(){return this.box().live?.stop||null}
 /* What Save & run will run: project command, fixed file, open file, or the file last run here. */
 target(){
  const s=local(this.app),has=f=>f&&this.names?.includes(f)?f:null;
  if(s.commands[this.project])return {command:s.commands[this.project]};
  if(s.targets[this.project]&&!has(s.targets[this.project]))return {missing:s.targets[this.project]};
  return {rel:has(s.targets[this.project])||(this.runs(this.rel)?this.rel:has(s.lastRun[this.project]))};
 }
 clear(){this.showPreview(false);this.previewBtn.hidden=true;this.turn++;clearInterval(this.tick);this.current=null;this.revoke();this.out.empty();this.out.removeClass('is-old');this.termMark.setText('')}
 async run(auto=false,typed=''){
  const box=this.box(),title=this.plans.find(p=>p.file.path===this.project)?.title||'';if(!this.cm&&!typed||box.live)return;
  const editor=this.cm,folder=this.root;
  if(auto&&!this.canLive())return;
  if(this.cm&&!await this.save()){this.say('Not run. Resolve the file change first.');return}
  if(this.cm&&!this.same()){await this.refresh();this.say('Not run. This file changed on disk. Check it, then run again.');return}
  if(editor!==this.cm||folder!==this.root||box!==this.box())return;
  this.files();if(!typed&&this.target().missing){this.say('Pinned target missing: '+this.target().missing);return}if(auto&&!this.canLive())return;
  const {command,rel}=typed?{command:typed}:this.target(),root=this.root,at=rel||this.rel||'',project=this.project;if(!auto)this.clear();clearTimeout(this.liveT);
  const isSheet=!command&&/\.md$/i.test(at);if(!auto&&!isSheet)this.dock({term:true});
  if(!command&&!rel){this.out.createEl('p',{text:`${this.rel} does not run by itself. Run the file that uses it once, for example its test. After that, Save & run works from here too.`});return}
  if(!command&&at!==this.rel&&this.drafts[this.abs(at)]){this.notice(`${at} has unsaved edits, so it was not run.`,[['Open it',()=>{this.bar.hidden=true;return this.open(at,null,true)}]]);return}
  const source=command?'':at===this.rel?this.text():dev.read(root,at).text;
  const plan=isSheet?{label:'Run '+path.posix.basename(at),kind:'sheet'}:dev.recipe(root,at,source,{command:command||'',files:dev.list(root).files});
  if(!plan){this.out.createEl('p',{text:`${at} cannot be run.`});return}
  if(plan.missing){this.tools(plan.missing);return}
  if(!local(this.app).trusted.includes(root)){this.askTrust(root,typed);return}
  if(!command)store(this.app,s=>{s.lastRun[this.project]=at});
  const cwd=plan.cwd||root,unsaved=Object.keys(this.drafts).filter(f=>dev.inside(root,f)).map(f=>path.relative(root,f).split(path.sep).join('/'));
  const run={rel:command?'':at,label:plan.label,kind:plan.kind,typed,root,time:moment(),t0:Date.now(),log:'',auto,unsaved,snap:dev.snapshot(root,this.names)};
  const before=box.list.find(r=>r.good&&r.label===run.label&&r.root===root);
  let job;const onStuck=()=>{run.stopped=false;this.say('The program did not stop. Press Stop again, or end it in the system’s task list.');new (require('obsidian').Notice)(`${run.label} did not stop.`,0)};
  if(isSheet){const list=sheets.cells(source);run.codes=list.map(c=>c.code);run.cells=list.map(()=>({log:'',state:'wait'}))}
  try{job=isSheet?sheets.run(root,at,source,{onStuck,onCell:(n,o)=>{run.cells[n]={...run.cells[n],log:o.log,state:o.state,numbers:o.numbers};if(this.current===run)this.cellsOut()}}):dev.start(root,plan.steps,{cwd,onStuck,onData:s=>{run.log+=s;if(this.current===run&&this.pre){this.pre.appendText(s);this.out.scrollTop=this.out.scrollHeight}}})}
  catch(e){this.out.createEl('p',{cls:'su-error',text:'Could not start: '+e.message});return}
  box.live=run;run.stop=()=>{run.stopped=true;job.stop()};let finish;run.finished=new Promise(ok=>finish=ok);
  const cut=auto?setTimeout(()=>{run.cut=true;run.stop()},30000):0;
  if(auto)box.list=box.list.filter(r=>!(r.auto&&r.rel===run.rel));box.list.unshift(run);box.list.length=Math.min(box.list.length,10);
  this.mark([]);this.options();this.buttons();if(auto)this.say(`Live · running ${path.posix.basename(at)}…`);else this.show(run);
  try{
   const r=await job.done,names=dev.list(root,{hidden:true}).files;
   if(isSheet){
    if(r.missing){box.list=box.list.filter(x=>x!==run);box.live=null;this.buttons();if(this.box()===box)this.tools(r.missing);return}
    r.cells.forEach((o,n)=>{run.cells[n]={log:o.log,state:o.state,numbers:o.numbers,images:o.made.map(f=>'data:image/png;base64,'+fs.readFileSync(path.join(root,f)).toString('base64'))}});r.log=r.cells.map(o=>o.log.trim()).filter(Boolean).join('\n');r.made=[];
   }
   Object.assign(run,{log:r.log,ms:r.ms,verdict:isSheet?{state:r.state,text:r.text}:dev.verdict(plan.kind,r)});if(run.cut)run.verdict.text='stopped after 30 s. Use Save & run for longer work';run.good=run.verdict.state==='good';
   run.found=isSheet?r.cells.flatMap(o=>o.found):dev.problems(r.log,root,cwd,plan.kind==='spice'?{file:at,text:source}:null);
   run.numbers=run.verdict.state==='bad'?[]:dev.numbers(isSheet&&r.cells.some(o=>o.numbers?.length)?'spice':plan.kind,r.log,before?.log);
   run.made=r.made.filter(f=>names.includes(f)).map(f=>({file:f,at:fs.statSync(path.join(root,f)).mtimeMs}));
   run.fix=run.good?null:isSheet?r.cells.find(o=>o.fix)?.fix||null:dev.missingPackage(r.log,root,plan.steps[0][0],names);
   run.figures=run.good&&/\.tex$/i.test(at)&&!command?dev.figures(root,plan.label.replace(/^Build /,''),names):[];
   if(run.figures.some(f=>f.later))run.verdict={state:'warn',text:'finished, but a figure may be old'};
   run.after=dev.snapshot(root,dev.list(root).files);
  }catch(e){Object.assign(run,{ms:Date.now()-run.t0,verdict:{state:'bad',text:'could not run: '+e.message},found:[],numbers:[],made:[],figures:[]})}
  finally{clearTimeout(cut);box.live=null;finish()}
  if(this.gone)return;this.options();const replaced=auto&&run.stopped&&!run.cut;
  if(replaced){box.list=box.list.filter(r=>r!==run);if(this.box()===box)this.buttons();return}
  this.autolog(run,project,box);
  if(this.box()===box){this.status();this.files();if(this.current===run||auto)await this.show(run);if(isSheet&&!auto&&(run.far||run.fix))this.dock({term:true})}
  else new (require('obsidian').Notice)(`${title} · ${run.label}: ${run.verdict.text}`);
 }
 askTrust(root,typed){
  this.dock({term:true});  const box=this.out.createDiv('su-code-trust');box.createEl('strong',{text:'Allow this folder to run programs?'});
  box.createEl('p',{text:`${root} will run with your account’s full permissions, not in a sandbox. Allow it only for code you wrote or reviewed, including files that sync into it. Remembered on this computer.`});
  const row=box.createDiv('su-code-row'),ok=this.btn(row,'shield-check','Allow and run',async()=>{if(root!==this.root)return;store(this.app,s=>{s.trusted=[...new Set([...s.trusted,root])]});await this.run(false,typed)},{text:'Allow and run',cls:'mod-cta su-code-allow'});
  this.btn(row,'x','Cancel',()=>this.clear(),{text:'Cancel'});ok.focus();
 }
 show(run){
  this.clear();this.current=run;const box=this.box();box.shown=run;this.cellsOut();
  const bar=this.out.createDiv('su-code-outbar'),head=bar.createDiv({cls:'su-code-result',attr:{role:'status'}});
  if(box.list.length>1){
   const pick=bar.createEl('select',{cls:'dropdown su-code-runs',attr:{'aria-label':'Earlier runs'}});
   box.list.forEach((r,i)=>pick.createEl('option',{value:String(i),text:`${{good:'✓',bad:'✕',warn:'!'}[r.verdict?.state]||'…'} ${r.time.format('HH:mm:ss')} ${r.rel?path.posix.basename(r.rel):r.label}`}));
   pick.value=String(box.list.indexOf(run));pick.onchange=()=>this.show(box.list[+pick.value]);
  }
  this.termMark.className='is-'+(run.verdict?.state||'run');this.termMark.setText({good:'✓',bad:'✕',warn:'!'}[run.verdict?.state]||'…');
  if(!run.verdict){
   const time=()=>head.setText(`${run.label} · running ${Math.floor((Date.now()-run.t0)/1000)} s`);time();this.tick=setInterval(time,1000);
   this.pre=this.out.createEl('pre',{text:run.log});return;
  }
  const v=run.verdict;head.addClass('is-'+v.state);head.setText(`${{good:'✓',bad:'✕',warn:'!'}[v.state]} ${run.label} · ${v.text} · ${(run.ms/1000).toFixed(1)} s`);
  const auto=this.btn(bar,'history','Log every result to the project automatically',()=>{store(this.app,s=>{s.autolog=!s.autolog});const on=local(this.app).autolog;auto.setAttribute('aria-pressed',String(on));if(!on)clearTimeout(box.logT)},{text:'Auto-log',cls:'su-code-auto'});auto.setAttribute('aria-pressed',String(local(this.app).autolog));
  this.logMark=bar.createSpan({cls:'atd-sub',text:run.logged?'Logged':''});
  this.btn(bar,'clipboard-check','Judge this result and record it as evidence',()=>this.log(run),{text:'Record evidence…',cls:'su-code-log'});
  if(run.unsaved.length)this.out.createDiv({cls:'su-code-note',text:'Ran without your unsaved edits in '+run.unsaved.join(', ')+'.'});
  for(const f of run.figures.filter(f=>f.later))this.out.createDiv({cls:'su-code-note',text:`${f.file} is older than ${f.later}. If that script draws it, run it again, then rebuild.`});
  if(run.fix){
   const b=this.out.createDiv('su-code-fix');b.createEl('strong',{text:`Python package “${run.fix.module}” is not installed.`});b.createDiv({cls:'atd-sub',text:'Python used: '+run.fix.python});
   b.createEl('p',{text:'Run these in a terminal. They set up a private environment in this folder, which Devspace then uses.'});b.createEl('pre',{text:run.fix.commands.join('\n')});
   this.btn(b,'copy','Copy these commands',async()=>{await navigator.clipboard.writeText(run.fix.commands.join('\n'));this.say('Commands copied.')},{text:'Copy commands',cls:'su-code-copy'});
  }
  if(run.numbers.length){
   const t=this.out.createEl('table',{cls:'su-code-numbers'});
   for(const n of run.numbers){const r=t.createEl('tr');r.createEl('td',{text:n.text});r.createEl('td',{cls:'atd-sub',text:n.also});r.createEl('td',{cls:'atd-sub',text:n.was})}
  }
  const list=this.out.createDiv('su-code-problems');
  for(const p of run.found){
   const b=list.createEl('button',{cls:'su-code-problem is-'+p.severity,attr:{title:'Go to this line'}});
   icon(b.createSpan(),p.severity==='error'?'circle-x':'triangle-alert');b.createSpan({cls:'su-code-at',text:`${p.file}:${p.line}`});b.createSpan({text:p.message});
   b.onclick=()=>this.open(p.file,p).catch(e=>this.say(e.message));
  }
  this.mark(run.found);
  if(run.cells){run.far=this.offscreen(run);this.out.scrollTop=0;this.stale();return}
  if(!run.log.trim()){if(!run.made.length)this.out.createDiv({cls:'atd-sub',text:'The program printed nothing.'})}
  else{
   const fold=/\.tex$/i.test(run.rel)&&run.good||run.kind==='spice'&&run.numbers.length||run.found.length||run.fix;
   const host=fold?this.out.createEl('details'):this.out;if(fold)host.createEl('summary',{text:'Full log'});host.createEl('pre',{text:run.log});
  }
  const media=this.out.createDiv('su-code-media');
  // An older run's figure may have been overwritten since; never show the new one as its result.
  const same=[],gone=[];for(const m of run.made){let at=0;try{at=fs.statSync(path.join(run.root,m.file)).mtimeMs}catch{}(at===m.at?same:gone).push(m.file)}
  if(gone.length)media.createDiv({cls:'su-code-note',text:gone.join(', ')+' was replaced or removed after this run.'});
  this.out.scrollTop=0;this.stale();
  if(same.length){this.previewBtn.hidden=false;if(!this.term.hidden)this.showPreview(true)}
  if(same.length)return this.preview(same,media).catch(e=>media.createDiv({cls:'su-error',text:'Preview failed: '+e.message}));
 }
 /* Any source change after the run, here or in another editor, marks the result. */
 stale(){
  const r=this.current;if(!r?.verdict||!this.root)return;
  const old=this.dirty()||!!r.touched||r.after!==dev.snapshot(this.root,dev.list(this.root).files);this.out.toggleClass('is-old',old);this.code.toggleClass('is-old',old&&!!r.cells);
 }
 log(run){
  const p=this.plans.find(p=>p.file.path===this.project),shown=this.finding(run);
  this.view.engineeringForm(p,'test',null,{artifact:run.rel||run.label,revision:run.snap,outcome:run.verdict.pass?'Pass':run.kind==='pytest'&&run.verdict.state==='bad'?'Fail':'Not tested',
   finding:`${shown||run.verdict.text} (${run.label}, ${run.time.format('YYYY-MM-DD HH:mm')}, Devspace${run.good&&!run.verdict.pass?'; ran to the end, not judged against a requirement':''}${run.unsaved.length?', unsaved edits not included':''})`});
 }
 /* ---- sheets: results sit under their cell ---- */
 runs(rel){return !!rel&&(RUNS.test(rel)||/\.md$/i.test(rel)&&(rel===this.rel?sheets.runnable(this.text()):true))}
 cellsOut(){
  clearTimeout(this.paintT);this.paintT=setTimeout(()=>{
   if(!this.cm||!this.setCells)return;const r=this.current?.cells&&this.current.rel===this.rel?this.current:this.livePending?.rel===this.rel?this.livePending:null;
   const now=sheets.cells(this.text()),rows=[];
   if(r)now.forEach((c,i)=>{const same=r.codes.indexOf(c.code),k=r.codes[i]===c.code||same<0&&r.codes.length===now.length?i:same,o=k<0?null:r.cells[k];if(o&&(o.log.trim()||o.images?.length||o.state!=='wait'))rows.push({line:c.end,out:o})});
   this.cm.dispatch({effects:this.setCells.of(rows)});this.cm.requestMeasure();
  },40);
 }
 /* A long cell can push its result out of view; repeat it below. */
 offscreen(run){
  if(!this.cm||run.rel!==this.rel)return;const doc=this.cm.state.doc,at=doc.lineAt(this.cm.state.selection.main.head).number,now=sheets.cells(this.text());
  let n=run.cells.findIndex(o=>o.state==='bad');if(n<0)n=now.findIndex(c=>at>=c.line&&at<=c.end+1);if(n<0&&now.length===1)n=0;
  const o=run.cells[n],c=now[n];if(!o?.log.trim()||!c||run.numbers.length)return;
  const s=this.cm.scrollDOM,y=this.cm.lineBlockAt(doc.line(c.end).from).top-s.scrollTop;if(y>=0&&y+48<s.clientHeight)return;
  this.out.createDiv({cls:'atd-sub',text:`Cell ${n+1}, output`});this.out.createEl('pre',{cls:'su-code-far',text:o.log.trim().slice(-4000)});return true;
 }
 cellView(o){
  const el=createDiv({cls:'su-cell-out is-'+o.state,attr:{role:'group','aria-label':'Cell result'}});
  if(o.state==='run'&&!o.log.trim())el.createDiv({cls:'atd-sub',text:'Running…'});
  const text=o.numbers?.length?o.numbers.map(n=>[n.text,n.also].filter(Boolean).join('   ')).join('\n'):o.log.trim();
  if(text)el.createEl('pre',{text:text.length>20000?text.slice(0,20000)+'\n… shortened here':text});
  else if(o.state==='good'&&!o.images?.length)el.createDiv({cls:'atd-sub',text:'Done, nothing printed.'});
  for(const src of o.images||[]){const img=el.createEl('img',{attr:{src,alt:'Figure from this cell'}});img.onload=()=>this.cm?.requestMeasure()}
  return el;
 }
 /* ---- live: save and run after a pause in typing ---- */
 targetSource(t){
  if(!t.rel)return '';
  if(t.rel===this.rel)return this.text();
  try{return dev.read(this.root,t.rel).text}catch{return ''}
 }
 canLive(t=this.target()){return !!t.rel&&t.rel===this.rel&&library.quick(t.rel,this.text())}
 liveOn(){return !!local(this.app).live[this.project]}
 async toggleLive(){
  const on=!this.liveOn();store(this.app,s=>{if(on)s.live[this.project]=true;else delete s.live[this.project]});clearTimeout(this.liveT);this.buttons();
  this.say(on?'Live: saves and runs one second after you stop typing.':'Live is off.');if(on&&this.cm&&this.canLive())await this.run();
 }
 later(){
  clearTimeout(this.liveT);if(!this.liveOn()||!this.canLive())return;const project=this.project,rel=this.rel;
  this.liveT=setTimeout(async()=>{
   if(this.gone||project!==this.project||rel!==this.rel||!this.el.isConnected)return;
   const t=this.target(),box=this.box();if(!this.canLive(t)||t.command||!t.rel||/\.sh$/i.test(t.rel)||!local(this.app).trusted.includes(this.root))return;
   if(box.live){if(!box.live.auto)return;const old=box.live;old.stop();await old.finished;if(this.gone||!this.liveOn())return}
   if(project===this.project&&rel===this.rel)await this.run(true);
  },1000);
 }
 /* ---- automatic log ---- */
 finding(run){return run.numbers.length?run.numbers.map(n=>[n.text,n.also].filter(Boolean).join(' ')).join('; '):run.kind==='pytest'||run.verdict.state==='bad'&&!run.found?.length?run.verdict.text:run.found?.length&&run.verdict.state==='bad'?`${run.found[0].file}:${run.found[0].line} ${run.found[0].message}`:run.log.trim().split('\n').filter(s=>s.trim()).slice(-4).join('; ').slice(0,300)}
 autolog(run,project,box){
  const on=()=>local(this.app).autolog&&!(run.auto&&(run.verdict.state==='bad'||!local(this.app).live[project]));
  if(!on()||run.typed||run.stopped)return;
  clearTimeout(box.logT);const note=this.app.vault.getAbstractFileByPath(project),now=()=>require('obsidian').moment().format('YYYY-MM-DD HH:mm:ss');if(!note)return;
  const write=async()=>{box.logT=0;if(on())try{await this.plugin.store.change(note,t=>sheets.record(t,{file:run.rel||run.label,state:run.verdict.state,finding:this.finding(run)||run.verdict.text,revision:run.snap,now:now(),place:project}),()=>{if(!on())throw Error('logging was turned off')});run.logged=true;if(this.current===run)this.logMark?.setText('Logged')}
   catch(e){this.say('Result not logged: '+e.message)}};
  // Live runs log once the result has stood for a few seconds.
  if(run.auto)box.logT=setTimeout(write,6000);else return write();
 }
 /* ---- insert: cells, snippets, concepts ---- */
 async insert(){
  if(!this.cm)return;const {FuzzySuggestModal}=require('obsidian'),md=/\.md$/i.test(this.rel),sel=this.cm.state.selection.main,at=this.cm.state.doc.lineAt(sel.head).number;
  const here=md?sheets.cells(this.text()).find(c=>at>=c.line&&at<=c.end)?.kind:dev.ext(this.rel).replace(/^(h|cc|hpp|ino)$/,'c'),prose=md&&!here,name={py:'python',c:'c',cpp:'cpp',js:'js',cir:'spice',sh:'bash'};
  const f=this.app.vault.getAbstractFileByPath(SNIPS(this.plugin)),mine=f?sheets.snippets(await this.app.vault.cachedRead(f)).map(s=>({...s,own:true})):[];
  const items=[{text:'Library · examples, templates, snippets and references',go:()=>this.library()}];
  if(prose)for(const [l,n] of [['python','Python'],['c','C'],['spice','SPICE']])items.push({text:`New ${n} cell`,go:()=>this.put('```'+l+'\n\n```\n',4+l.length)});
  for(const s of [...mine,...kit.SNIPPETS])if(prose||s.kind===here||!s.kind)items.push({text:`Snippet · ${s.name}${s.own?' · mine':''}`,go:()=>this.put(prose&&s.kind?'```'+(name[s.kind]||s.kind)+'\n'+s.code+'\n```\n':s.code+'\n')});
  if(prose){
   items.push({text:'New concept · something worth reusing',go:()=>this.newConcept()});
   const kb=this.plugin.store.P.kb+'/';for(const x of this.app.vault.getMarkdownFiles().filter(x=>x.path.startsWith(kb)))items.push({text:`Link · ${x.basename}`,go:()=>this.put(this.linkTo(x),0,true)});
  }
  if(!sel.empty)items.unshift({text:'Save selection as a snippet',go:()=>this.saveSnippet()});
  const M=class extends FuzzySuggestModal{getItems(){return items}getItemText(i){return i.text}onChooseItem(i){Promise.resolve().then(i.go).catch(e=>new (require('obsidian').Notice)(e.message))}};
  const m=new M(this.app);m.setPlaceholder('Insert a cell, snippet or concept link');m.open();
 }
 put(text,back=0,inline=false){
  const s=this.cm.state,{from,to}=s.selection.main,line=s.doc.lineAt(from),pre=!inline&&line.text.slice(0,from-line.from).trim()?'\n':'';
  this.cm.dispatch({annotations:require('@codemirror/commands').isolateHistory.of('full'),changes:{from,to,insert:pre+text},selection:{anchor:from+pre.length+(back||text.length)},scrollIntoView:true});this.cm.focus();
 }
 linkTo(f){return this.app.fileManager.generateMarkdownLink(f,this.vaultPath(this.rel)||'')}
 vaultPath(rel){const base=vaultRoot(this.app),abs=this.abs(rel);return dev.inside(base,abs)?path.relative(base,abs).split(path.sep).join('/'):null}
 newConcept(){
  this.view.sheet('New concept',[['name','Concept','text','',true],['meaning','In your own words','area','']],'Create and link',async d=>{
   const f=await this.plugin.store.createNote(this.plugin.store.P.kb+'/Concepts',d.name,`# ${d.name}\n\n${d.meaning||''}\n`);this.put(this.linkTo(f),0,true);
  },'One note per idea, in Knowledge. Every project that uses it links to the same note.');
 }
 saveSnippet(){
  const {from,to}=this.cm.state.selection.main,code=this.cm.state.sliceDoc(from,to),e=dev.ext(this.rel),at=this.cm.state.doc.lineAt(from).number,kind=e==='md'?sheets.cells(this.text()).find(c=>at>c.line&&at<c.end)?.kind||'md':e==='h'?'c':e;
  this.view.sheet('Save snippet',[['name','Name','text','',true]],'Save',async d=>{
   const p=SNIPS(this.plugin),f=this.app.vault.getAbstractFileByPath(p),name=d.name.replace(/\s+/g,' ').trim(),lang={py:'python',cir:'spice'}[kind]||kind;
   if(f)await this.app.vault.process(f,t=>sheets.addSnippet(t,name,lang,code));else await this.plugin.store.ensure(p,sheets.addSnippet('# Snippets',name,lang,code));this.say('Snippet saved.');
  },'Kept in '+SNIPS(this.plugin)+'. Edit that note to change or remove it.');
 }
 /* ---- workflow: phases plus one starter sheet each ---- */
 workflow(){
  const f=this.file(),root=this.root;
  this.view.sheet('Start a workflow',[['kind','Kind of project',kit.WORKFLOWS.map(w=>[w.id,`${w.name} · ${w.phases.map(p=>p[0]).join(' → ')}`])]],'Add phases',async d=>{
   const w=kit.WORKFLOWS.find(w=>w.id===d.kind),rows=[];
   w.phases.forEach(([phase,text,id],i)=>{
    const s=kit.SHEETS.find(s=>s.id===id),rel=`notes/${String(i+1).padStart(2,'0')} ${phase}.md`;
    if(!fs.existsSync(path.join(root,rel)))dev.create(root,rel,s.make(f.basename));
    const v=this.vaultPath(rel);rows.push({phase,text,link:v?`[[${v.replace(/\.md$/,'')}|${phase}]]`:''});
   });
   await this.plugin.store.change(f,t=>kit.addPhases(t,rows));if(this.root!==root)return;this.files();await this.open('notes/01 '+w.phases[0][0]+'.md',null,true);
  },'Adds milestones to the project note and one starter sheet per phase in notes/. Existing milestones and files stay as they are.');
 }
 /* ---- learned: concepts this project uses, and who shares them ---- */
 learned(){
  this.know.empty();const links=this.app.metadataCache.resolvedLinks,kb=this.plugin.store.P.kb+'/',home=p=>{const l=linked(this.app,p.file),base=vaultRoot(this.app);return l&&dev.inside(base,l)?path.relative(base,l).split(path.sep).join('/')+'/':null};
  const uses=new Map(),owners=(this.plans||[]).map(p=>({p,dir:home(p)}));
  for(const [from,to] of Object.entries(links)){const o=owners.find(o=>from===o.p.file.path||o.dir&&from.startsWith(o.dir));if(o)for(const t of Object.keys(to))if(t.startsWith(kb)){if(!uses.has(t))uses.set(t,new Set());uses.get(t).add(o.p)}}
  const mine=[...uses].filter(([,s])=>[...s].some(p=>p.file.path===this.project));this.secs.know.box.hidden=!mine.length;if(!mine.length)return;
  const d=this.know;this.secs.know.name.setText(`Learned here · ${mine.length}`);
  for(const [t,s] of mine.sort((a,b)=>b[1].size-a[1].size)){
   const others=[...s].filter(p=>p.file.path!==this.project).map(p=>p.title),b=d.createEl('button',{cls:'su-code-file su-code-concept',attr:{title:others.length?'Also in '+others.join(', '):t}});
   b.createSpan({text:path.posix.basename(t,'.md')});if(others.length)b.createSpan({cls:'atd-sub',text:'+ '+others.join(', ')});b.onclick=()=>this.app.workspace.openLinkText(t,'',true);
  }
 }
 mark(found){
  if(!this.cm)return;const doc=this.cm.state.doc,{setDiagnostics}=require('@codemirror/lint');
  this.cm.dispatch(setDiagnostics(this.cm.state,found.filter(p=>p.file===this.rel&&p.line<=doc.lines).map(p=>{const l=doc.line(p.line);return {from:l.from,to:l.to,severity:p.severity,message:p.message}})));
 }
 revoke(){for(const u of this.urls||[])URL.revokeObjectURL(u);this.urls=[]}
 async preview(list,host){
  let turn=this.turn;const root=this.root;if(!host){this.dock({term:true});this.clear();turn=this.turn;host=this.out.createDiv('su-code-media');this.previewBtn.hidden=false;this.showPreview(true)}
  for(const rel of list.slice(0,6)){
   const f=dev.resolve(root,rel),fig=host.createEl('figure'),cap=fig.createEl('figcaption');cap.createSpan({text:rel});
   this.btn(cap,'folder-search','Show in the file manager',()=>require('electron').shell.showItemInFolder(f));
   if(fs.statSync(f).size>60e6){fig.createDiv({text:'Too large to preview.'});continue}
   const data=await fs.promises.readFile(f);if(turn!==this.turn)return;const e=dev.ext(rel);
   if(e==='pdf'){
    const pdf=await (await require('obsidian').loadPdfJs()).getDocument({data:new Uint8Array(data)}).promise;
    try{for(let i=1;i<=Math.min(pdf.numPages,10);i++){
     const page=await pdf.getPage(i);if(turn!==this.turn)return;const vp=page.getViewport({scale:2}),c=fig.createEl('canvas',{attr:{'aria-label':`${rel}, page ${i}`,role:'img'}});
     c.width=vp.width;c.height=vp.height;c.style.width=vp.width/2+'px';await page.render({canvasContext:c.getContext('2d'),viewport:vp,intent:'print'}).promise;
    }if(pdf.numPages>10)fig.createDiv({cls:'atd-sub',text:`First 10 of ${pdf.numPages} pages.`})}finally{pdf.destroy()}
    continue;
   }
   const url=URL.createObjectURL(new Blob([data],{type:e==='mp4'?'video/mp4':e==='svg'?'image/svg+xml':'image/'+e.replace('jpg','jpeg')}));this.urls.push(url);
   if(e==='mp4')fig.createEl('video',{attr:{src:url,controls:'',loop:''}});else fig.createEl('img',{attr:{src:url,alt:rel}});
  }
 }
 tools(only){
  this.dock({term:true});this.clear();const find=dev.finder(this.root),mac=process.platform==='darwin';
  if(only)this.out.createEl('strong',{text:`${dev.TOOLS[only].name} was not found on this computer.`});
  const t=this.out.createEl('table',{cls:'su-code-tools'});
  for(const [id,x] of Object.entries(dev.TOOLS)){if(only&&id!==only)continue;const f=find.tool(id),r=t.createEl('tr');r.createEl('th',{text:x.name});r.createEl('td',{text:f?'Found':'Missing',cls:f?'is-good':'is-bad'});r.createEl('td').createEl('code',{text:f||(mac?x.mac:process.platform==='win32'?x.win:'Install with your package manager')})}
  this.out.createEl('p',{cls:'atd-sub',text:'Run an install command yourself in a terminal, then press Save & run again. Devspace never installs anything.'});
 }
 command(){
  this.view.sheet('Project command',[['command','Command','text',local(this.app).commands[this.project]||'']],'Save',d=>{
   if(d.command)dev.words(d.command);store(this.app,s=>{if(d.command)s.commands[this.project]=d.command;else delete s.commands[this.project]});this.status();
  },'Save & run uses this instead of the open file, for example: make test. It starts in the project folder. Leave empty to run the open file. Remembered on this computer.');
 }
 menu(e){
  const m=new (require('obsidian').Menu)(),add=(title,ico,fn)=>m.addItem(i=>i.setTitle(title).setIcon(ico).onClick(async()=>{try{await fn()}catch(x){this.say(x.message);new (require('obsidian').Notice)(x.message)}}));
  add('New space…','plus',()=>this.newSpace());
  add((local(this.app).map?'Hide':'Show')+' code map','map',()=>{store(this.app,s=>{s.map=!s.map});this.map()});
  if(this.file()){
   add('Rename this project…','pencil',()=>this.rename());
   add(this.root?'Change code folder…':'Choose code folder…','folder-open',()=>this.browse());
   if(this.root){
    add('Show folder in file manager','folder-search',()=>require('electron').shell.openPath(this.root));
    const fixed=local(this.app).targets[this.project];
    if(fixed)add(`Stop always running ${path.posix.basename(fixed)}`,'pin-off',()=>{store(this.app,s=>{delete s.targets[this.project]});this.buttons()});
    else if(RUNS.test(this.rel||''))add(`Always run ${path.posix.basename(this.rel)}`,'pin',()=>{store(this.app,s=>{s.targets[this.project]=this.rel});this.buttons()});
    add('Start a workflow…','route',()=>this.workflow());
    add((local(this.app).autolog?'Stop':'Start')+' logging results automatically','history',()=>{store(this.app,s=>{s.autolog=!s.autolog});if(this.current?.verdict)this.show(this.current)});
    add('Project command…','terminal',()=>this.command());
    add('Tools on this computer','wrench',()=>this.tools());
    if(local(this.app).trusted.includes(this.root))add('Stop allowing this folder to run','shield-off',()=>{store(this.app,s=>{s.trusted=s.trusted.filter(x=>x!==this.root)});this.say('Running needs your approval again.')});
   }
   if(linked(this.app,this.file()))add('Disconnect folder (keeps files)','unlink',()=>this.unlink());
   m.addSeparator();
  }
  add('Tool docs · syntax, PDFs, notes','book-open',()=>require('./toolshelf.cjs').open(this.app));
  add('Example lab','flask-conical',()=>require('./devspace.cjs').open(this.app));
  add('LaTeX sample report','file-text',()=>require('./design.cjs').report(this.app));
  add('KiCad and 3D preview','box',()=>require('./viewer.cjs').open(this.app));
  m.showAtMouseEvent(e);
 }
 showTasks(){
  const open=this.D.tasks.filter(t=>!t.checked),lane=t=>t.tags.find(x=>/^dev\/(code|review|integration)$/.test(x));
  const link=this.project&&this.app.metadataCache.getFileCache(this.file())?.frontmatter?.code_folder,own=t=>t.file.path===this.project||!!link&&t.file.path.startsWith(link+'/');
  const mine=open.filter(t=>own(t)),rest=open.filter(t=>!own(t)&&lane(t));
  for(const [key,name,rows] of [['tasks','Project tasks',mine],['other','Other #dev tasks',rest]]){
   const {box,body:d,name:label}=this.secs[key];d.empty();label.setText(`${name} · ${rows.length}`);box.hidden=key==='other'&&!rows.length;
   if(!rows.length)d.createDiv({cls:'atd-sub',text:'No open tasks.'});
   for(const t of rows.sort((a,b)=>!!lane(b)-!!lane(a)).slice(0,30)){const b=d.createEl('button',{cls:'su-code-file',attr:{title:t.file.path}});b.createSpan({text:t.text.replace(/\s*\[\w+::[^\]]*\]/g,'')});if(lane(t))b.createSpan({cls:'atd-sub',text:lane(t).slice(4)});b.onclick=()=>this.app.workspace.getLeaf('tab').openFile(t.file,{eState:{line:t.line}})}
  }
 }
}
const get=plugin=>plugin.bench||=new Bench(plugin);
module.exports={
 mount:(view,parent,D)=>get(view.plugin).mount(view,parent,D).catch(e=>{get(view.plugin).say(e.message);console.error('Sutra Devspace',e)}),
 openProject(view,file){const b=get(view.plugin);b.keep();b.project=file.path;store(view.app,s=>{s.project=file.path});view.goRoot('work',{section:'Development'})},
 linked,renamed
};
