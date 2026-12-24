'use strict';
// Voice: dictate into the field you are in, read the selection or the open page aloud. The models run on this computer, in a worker that closes when idle.
const {models:MODELS,runtime:RUNTIME}=require('./voice-packs.json'),{fenceInside,keepText}=require('./textsafe.cjs');
const WORKER=typeof SUTRA_VOICE==='undefined'?'':SUTRA_VOICE; // hash of worker.js, written in by build.cjs
const IDLE=60000,LONGEST=600000,sleep=ms=>new Promise(r=>setTimeout(r,ms)),mb=m=>Math.round(Object.values(m.files).reduce((n,[size])=>n+size,0)/1e6)+' MB';

/* ---- text ---- */
/* What a person would read out of a Markdown note: no properties, code, comments, addresses or task dates. */
function plain(md){
 const L=md.replace(/^\ufeff?---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/,'').split(/\r?\n/),shown=fenceInside(L,true);
 return L.filter((_,i)=>!shown[i]).join('\n').replace(/%%[\s\S]*?%%|<!--[\s\S]*?-->|\$\$[\s\S]*?\$\$/g,' ')
  .replace(/!\[\[[^\]]*\]\]|!\[[^\]]*\]\([^)]*\)/g,'').replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g,(_,t)=>t.replace(/^.*[/#]/,'')).replace(/\[([^[\]]*)\]\([^)]*\)/g,'$1')
  .replace(/[[(][\w-]+::[^\])]*[\])]/g,'').replace(/(?:[📅⏳🛫✅❌➕⏰]\ufe0f?\s*[\d-]*(?:[ T]?\d\d:\d\d)?|[🔺⏫🔼🔽⏬])/gu,'').replace(/https?:\/\/\S+/g,'link')
  .replace(/^[ \t]*\|?(?:[ \t]*:?-{2,}:?[ \t]*\|)+.*$/gm,'').replace(/^[ \t]*\|(.*?)\|?[ \t]*$/gm,(_,r)=>r.split('|').map(s=>s.trim()).filter(Boolean).join(', '))
  .replace(/^[ \t]*(?:>[ \t]?)+/gm,'').replace(/^\[![\w-]+\][+-]?/gm,'').replace(/^[ \t]*(?:#{1,6}|[-*+]|\d+[.)])[ \t]+(?:\[.\][ \t]+)?/gm,'').replace(/<\/?[a-z][^>]*>/gi,'').replace(/(\*\*|__|~~|==|`|\$)/g,'').replace(/(^|\W)[*_](\S.*?\S|\S)[*_](?=\W|$)/g,'$1$2')
  .split('\n').map(s=>s.replace(/\s+/g,' ').trim()).filter(s=>/[\p{L}\p{N}]/u.test(s)).join('\n');
}
/* Sentences, joined up to a comfortable breath. The first piece is short so that sound starts soon. */
function pieces(text){
 const out=[],cut=s=>{const all=[];while(s.length>260){const h=s.slice(0,260),i=Math.max(h.lastIndexOf(', '),h.lastIndexOf('; '),h.lastIndexOf(': ')),at=i>80?i+1:h.lastIndexOf(' ')>0?h.lastIndexOf(' '):260;all.push(s.slice(0,at).trim());s=s.slice(at).trim()}return [...all,s]};
 for(const line of text.split(/\n+/)){
  let now='';
  for(const {segment} of new Intl.Segmenter('en',{granularity:'sentence'}).segment(line.trim()))for(const s of cut(segment.trim())){if(now&&now.length+s.length<(out.length?200:80))now+=' '+s;else{if(now)out.push(now);now=s}}
  if(now)out.push(now);
 }
 return out;
}

/* ---- fields ---- */
const TYPES=['text','search','url','tel'];
const field=el=>!!el?.isConnected&&el.getClientRects().length>0&&!el.disabled&&!el.readOnly&&(el.isContentEditable||el.tagName==='TEXTAREA'||el.tagName==='INPUT'&&TYPES.includes(el.type));
/* Where the words will go, fixed the moment you start to speak: the field, its note, its text and the cursor. */
function aim(el){
 if(/^(INPUT|TEXTAREA)$/.test(el.tagName))return {el,was:el.value,from:el.selectionStart,to:el.selectionEnd};
 const cm=el.closest?.('.cm-editor')?require('@codemirror/view').EditorView.findFromDOM(el):null;
 if(cm)return {el,cm,was:cm.state.doc,note:noteOf(cm),...range(cm)};
 const s=el.ownerDocument.getSelection();return {el,was:el.textContent,at:s.rangeCount&&el.contains(s.getRangeAt(0).startContainer)?s.getRangeAt(0).cloneRange():null};
}
const range=cm=>{const {from,to}=cm.state.selection.main;return {from,to}},noteOf=cm=>{const {editorInfoField}=require('obsidian');return editorInfoField&&cm.state.field(editorInfoField,false)?.file?.path};
/* Writes there and nowhere else. False: the field closed, its text changed, or it has no room; then nothing is touched. */
function put(a,text){
 const {el,was}=a,doc=el.ownerDocument,add=(left,right)=>(/[^\s([{"'“‘]$/u.test(left)?' ':'')+text+(/^[\p{L}\p{N}]/u.test(right)?' ':'');if(!field(el))return false;
 if(a.cm){
  const {cm,from,to}=a;if(!cm.state.doc.eq(was)||noteOf(cm)!==a.note||cm.state.readOnly)return false;
  const s=add(was.sliceString(Math.max(0,from-1),from),was.sliceString(to,to+2)),now=range(cm),still=now.from===from&&now.to===to;
  cm.dispatch({changes:{from,to,insert:s},...(still?{selection:{anchor:from+s.length},scrollIntoView:true}:{}),userEvent:'input.type'});
  return cm.state.sliceDoc(from,from+s.length)===s;
 }
 if('from' in a){
  if(el.value!==was)return false;
  const s=add(was.slice(0,a.from),was.slice(a.to)),want=was.slice(0,a.from)+s+was.slice(a.to);if(el.maxLength>0&&want.length>el.maxLength)return false;
  if(doc.activeElement===el){el.setSelectionRange(a.from,a.to);doc.execCommand('insertText',false,s)} // like the keyboard: undo keeps working
  else{el.setRangeText(s,a.from,a.to,'end');el.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:s}))} // you are elsewhere: your cursor stays there
  return el.value===want;
 }
 if(!a.at||el.textContent!==was||!el.contains(a.at.startContainer))return false;
 const before=doc.activeElement,sel=doc.getSelection(),{startContainer:n,startOffset:i}=a.at;el.focus();sel.removeAllRanges();sel.addRange(a.at);
 doc.execCommand('insertText',false,add(...(n.nodeType===3?[n.data.slice(0,i),n.data.slice(i)]:['',''])));if(before!==el&&before?.isConnected)before.focus?.();
 return el.textContent!==was;
}

/* ---- sound ---- */
/* Any recording the browser can open, as one channel at the wanted rate. */
async function samples(data,rate){
 const b=await new OfflineAudioContext(1,1,rate).decodeAudioData(data),out=b.getChannelData(0).slice();
 for(let c=1;c<b.numberOfChannels;c++){const d=b.getChannelData(c);for(let i=0;i<out.length;i++)out[i]+=d[i]}
 if(b.numberOfChannels>1)for(let i=0;i<out.length;i++)out[i]/=b.numberOfChannels;return out;
}
function wav(audio,rate){
 const v=new DataView(new ArrayBuffer(44+audio.length*2)),s=(at,t)=>[...t].forEach((c,i)=>v.setUint8(at+i,c.charCodeAt(0)));
 s(0,'RIFF');v.setUint32(4,36+audio.length*2,true);s(8,'WAVEfmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,rate,true);v.setUint32(28,rate*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);s(36,'data');v.setUint32(40,audio.length*2,true);
 audio.forEach((x,i)=>v.setInt16(44+i*2,Math.max(-1,Math.min(1,x))*32767,true));return v.buffer;
}
/* gone(): whoever asked has closed meanwhile; then the microphone is let go at once and nothing is returned. */
async function record(gone=()=>false){
 const stream=await navigator.mediaDevices.getUserMedia({audio:true}).catch(e=>{throw Error(e.name==='NotFoundError'?'No microphone is connected.':'The microphone is not available: '+e.message)});
 const free=()=>stream.getTracks().forEach(t=>t.stop());if(gone()){free();return null}
 let r;const chunks=[];try{r=new MediaRecorder(stream)}catch(e){free();throw Error('Recording could not start: '+e.message)}
 r.ondataavailable=e=>chunks.push(e.data);
 const done=new Promise(ok=>{r.onstop=()=>{free();ok(new Blob(chunks))}}),stop=()=>{if(r.state!=='inactive')r.stop()};
 try{r.start(1000)}catch(e){free();throw Error('Recording could not start: '+e.message)}
 const limit=setTimeout(stop,LONGEST);done.then(()=>clearTimeout(limit));return {done,stop};
}

const sha=async b=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',b))].map(x=>x.toString(16).padStart(2,'0')).join('');
const clock=s=>`${Math.floor(s/60)}:${String(Math.floor(s%60)).padStart(2,'0')}`;

class Voice{
 constructor(plugin){this.damaged=new Set();this.plugin=plugin;this.app=plugin.app;this.dir=plugin.manifest.dir+'/voice';this.engines={};this.bars={}}
 get cfg(){return this.plugin.cfg.voice}
 start(){
  const P=this.plugin,go=[['voice-dictate','Voice: dictate into the focused field','D','mic','Dictate',()=>this.dictate()],['voice-read','Voice: read the selection or page aloud','R','volume-2','Read aloud',()=>this.read()]];
  for(const [id,name,key,icon,title,run] of go){
   P.addCommand({id,name,hotkeys:[{modifiers:['Mod','Alt'],key}],callback:run});
   P.registerDomEvent(P.addRibbonIcon(icon,title,run),'pointerdown',e=>e.preventDefault()); // the field keeps its cursor, the page its selection
  }
  P.registerDomEvent(document,'focusin',e=>{if(field(e.target))this.last=e.target});
  P.registerDomEvent(window,'keydown',e=>{ // Obsidian holds command keys back while a dialog is open; dialogs have text fields too
   if(!activeDocument.querySelector('.modal-container')||e.repeat)return;const H=this.app.hotkeyManager;
   const hit=go.find(([id])=>(H.getHotkeys(P.manifest.id+':'+id)||H.getDefaultHotkeys(P.manifest.id+':'+id)||[]).some(k=>{const m=k.modifiers,mac=process.platform==='darwin',ctrl=m.includes('Ctrl')||!mac&&m.includes('Mod'),meta=m.includes('Meta')||mac&&m.includes('Mod');
    return e.ctrlKey===ctrl&&e.metaKey===meta&&e.altKey===m.includes('Alt')&&e.shiftKey===m.includes('Shift')&&(e.code==='Key'+k.key.toUpperCase()||e.key.toLowerCase()===k.key.toLowerCase())}));
   if(hit){e.preventDefault();e.stopPropagation();hit[5]()}
  },true);
  P.register(()=>this.close());
 }
 close(){this.closed=true;this.rec?.drop?.();this.hush();for(const job in this.engines)this.drop(job);this.host?.remove()}

 /* ---- models ---- */
 path(...p){return [this.dir,...p].join('/')}
 async bytes(...p){return this.app.vault.adapter.readBinary(this.path(...p))}
 async has(list,folder){return (await Promise.all(Object.entries(list).map(async([f,[size]])=>(await this.app.vault.adapter.stat(this.path(folder,f)))?.size===size))).every(Boolean)}
 async installed(id){return !this.damaged.has(id)&&this.has(MODELS[id].files,id)}
 async ready(id){
  if(!await this.has(RUNTIME.files,'runtime')||!await this.app.vault.adapter.exists(this.path('runtime','worker.js')))throw Error('The voice files are missing. Copy the "voice" folder from the Sutra release into '+this.dir+'.');
  if(!await this.has(MODELS[id].files,id))throw Error(MODELS[id].name+' is not installed. Open Settings → Sutra → Voice.');
 }
 drop(job,why='stopped'){const e=this.engines[job];if(!e)return;delete this.engines[job];clearTimeout(e.idle);e.worker?.terminate();for(const c of e.calls.values())c.no(Error(why));e.calls.clear()}
 post(e,job,data,onPart,move=[]){return new Promise((ok,no)=>{const id=++e.n;e.calls.set(id,{ok,no,onPart});e.worker.postMessage({id,job,...data},move)})}
 engine(id){
  const {job,files}=MODELS[id];if(this.engines[job]?.id===id)return this.engines[job];
  this.drop(job);const e=this.engines[job]={id,n:0,busy:0,calls:new Map()};
  e.open=(async()=>{
   await this.ready(id);
   const pinned=(folder,list)=>Object.entries(list).map(([f,[,hash]])=>[folder,f,hash]); // nothing runs before its bytes match this release
   const [code,mjs,wasm,...rest]=await Promise.all([['runtime','worker.js',WORKER],...pinned('runtime',RUNTIME.files),...pinned(id,files)].map(async([folder,f,hash])=>{
    const b=await this.bytes(folder,f);if(await sha(b)===hash)return b;
    if(folder===id)this.damaged.add(id);throw Error(`voice/${folder}/${f} is damaged or from another release. `+(folder===id&&MODELS[id].from?'Download it again in Settings → Sutra → Voice.':'Copy the voice folder from this Sutra release again.'));
   }));
   if(this.engines[job]!==e)throw Error('stopped');
   const url=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));e.worker=new Worker(url);URL.revokeObjectURL(url);
   e.worker.onerror=x=>{x.preventDefault?.();if(this.engines[job]===e)this.drop(job,x.message||'the voice engine failed')};
   e.worker.onmessage=({data:{id:n,part,done,value,error}})=>{const c=e.calls.get(n);if(!c)return;if(part)return c.onPart?.(part);e.calls.delete(n);if(done)c.ok(value);else c.no(Error(error))};
   await this.post(e,'open',{name:id,files:Object.fromEntries(Object.keys(files).map((f,i)=>[f,rest[i]])),mjs,wasm,threads:Math.max(1,Math.min(8,navigator.hardwareConcurrency>>1))},null,[mjs,wasm,...rest]);
  })();
  e.open.catch(()=>{if(this.engines[job]===e)this.drop(job)});return e;
 }
 async call(id,data,onPart){
  const e=this.engine(id),{job}=MODELS[id];e.busy++;clearTimeout(e.idle);
  try{await e.open;return await this.post(e,job,data,onPart)}finally{if(!--e.busy)e.idle=setTimeout(()=>{if(this.engines[job]===e)this.drop(job)},IDLE)}
 }

 /* ---- buttons ---- */
 /* A microphone or speaker anywhere in Sutra. With a field beside it, the words go into that field. */
 button(parent,job,el){
  const b=parent.createEl('button',{cls:'clickable-icon su-voice-b',attr:{type:'button','data-voice':job}});
  b.onpointerdown=b.onmousedown=e=>e.preventDefault(); // the field keeps its cursor, the page its selection
  b.onclick=e=>{e.stopPropagation();if(job==='say')return this.read();if(el&&!this.rec&&activeDocument.activeElement!==el)el.focus();this.dictate()};
  this.paint(b);return b;
 }
 paint(b){
  const say=b.dataset.voice==='say',on=!!(say?this.play:this.rec),label=say?on?'Stop reading':'Read aloud':!on?'Dictate':this.rec.stop?'Stop and write':'Writing…';
  require('obsidian').setIcon(b,on?'square':say?'volume-2':'mic');b.title=b.ariaLabel=label;b.ariaPressed=String(on);
 }
 mark(){for(const doc of new Set([document,activeDocument,this.host?.ownerDocument]))for(const b of doc?.querySelectorAll('.su-voice-b')||[])this.paint(b)}

 /* ---- the small bar at the bottom ---- */
 bar(key,text,buttons=[]){
  this.mark();
  this.bars[key]?.remove();delete this.bars[key];if(!text)return;
  const {setIcon}=require('obsidian'),home=activeDocument.body;if(!this.host?.isConnected||this.host.ownerDocument!==activeDocument){const old=this.host;this.host=home.createDiv('su-voice');if(old){this.host.append(...old.childNodes);old.remove()}}
  const b=this.bars[key]=this.host.createDiv({cls:'su-voice-bar is-'+key});setIcon(b.createSpan('su-voice-ico'),key==='hear'?'mic':'volume-2');b.words=b.createSpan({text,attr:{role:'status'}});
  for(const [icon,label,run] of buttons){const x=b.createEl('button',{cls:'clickable-icon',attr:{'aria-label':label,title:label}});setIcon(x,icon);x.onpointerdown=e=>e.preventDefault();x.onclick=()=>run(x)}
  return b;
 }

 /* ---- dictation ---- */
 target(){const a=activeDocument.activeElement,b=this.last;return field(a)?a:field(b)&&b.ownerDocument===activeDocument?b:null}
 /* Sutra redrew the page around an unsent line: same box, new element. */
 moved(from,to){const a=this.rec?.aim;if(a?.el===from&&a.was===to.value)a.el=to}
 async dictate(){
  const {Notice}=require('obsidian');if(this.rec)return this.rec.stop?.();
  const el=this.target();if(!el)return void new Notice('Click into a text field or note first, then dictate.');
  const id=this.cfg.hear,rec=this.rec={aim:aim(el)};
  try{
   await this.ready(id);const r=await record(()=>this.closed);if(!r)return;
   this.engine(id).open.catch(()=>{}); // loads while you speak; a failure shows when the text is written
   const from=Date.now(),said=()=>'Listening '+clock((Date.now()-from)/1000);
   rec.stop=r.stop;rec.drop=()=>{rec.dropped=true;r.stop()};
   const bar=this.bar('hear',said(),[['check','Stop and write',r.stop],['x','Discard',rec.drop]]),tick=setInterval(()=>bar.words.setText(said()),500);
   const sound=await r.done;clearInterval(tick);rec.stop=null;if(!rec.dropped&&!this.closed)return await this.write(sound,id,rec.aim);
  }catch(e){new Notice(e.message)}
  this.quiet();
 }
 quiet(){this.rec=null;this.bar('hear')}
 async write(sound,id,a){
  const {Notice}=require('obsidian');this.bar('hear','Writing…');
  try{
   const {text,gaps,cut}=await this.call(id,{audio:await samples(await sound.arrayBuffer(),16000)});this.quiet();
   if(!text)return void new Notice('No speech heard. Check the microphone and its level.');
   if(!put(a,text))keepText('The field closed, changed or was full, so nothing was written. You said:',text);
   const lost=gaps.filter(([from,to])=>to-from>=2).map(([from,to])=>clock(from)+' to '+clock(to));
   if(lost.length||cut)new Notice('Check the text. '+[lost.length?`Nothing was understood from ${lost.join(' and from ')}.`:'',cut?'Some words may be missing.':''].filter(Boolean).join(' '),0);
  }catch(e){ // the recording stays until you decide
   if(this.closed)return;this.bar('hear','Could not write it down: '+e.message,[['rotate-ccw','Try again',()=>this.write(sound,id,a)],['x','Discard the recording',()=>this.quiet()]]);
  }
 }

 /* ---- reading ---- */
 /* The selection, else the page in front: guide page, paper page, or note. */
 source(){
  const {ItemView}=require('obsidian'),doc=activeDocument,el=doc.activeElement,picked=/^(INPUT|TEXTAREA)$/.test(el?.tagName)&&TYPES.concat('textarea').includes(el.type)?el.value.slice(el.selectionStart,el.selectionEnd):'',sel=picked||doc.getSelection().toString();
  if(sel.trim())return plain(sel);
  const guide=[...doc.querySelectorAll('.modal .su-lib-detail')].at(-1),all='h1,h2,h3,h4,p,li,td,th';if(guide)return [...guide.querySelectorAll(all)].filter(x=>!x.querySelector(all)&&!x.closest('pre')).map(x=>x.textContent.trim()).join('\n');
  const view=this.app.workspace.getActiveViewOfType(ItemView);if(!view)return '';const box=view.contentEl.getBoundingClientRect();
  const page=[...view.contentEl.querySelectorAll('.textLayer')].map(l=>{const r=l.getBoundingClientRect();return [Math.min(r.bottom,box.bottom)-Math.max(r.top,box.top),l]}).filter(([h])=>h>0).sort((a,b)=>b[0]-a[0])[0]?.[1];
  if(page)return page.innerText.replace(/-\n(?=\p{Ll})/gu,'').replace(/\s+/g,' ').trim();
  const ed=view.noteEmbed?.editMode?.editor||view.editor;return ed?.getValue?plain(ed.getValue()):''; // Sutra's own view has a method called editor
 }
 own(name){return this.path('own',name+'.wav')}
 async read(text=this.play?'':this.source(),pick=this.cfg.read){
  const {Notice}=require('obsidian');if(this.play)return this.hush();
  if(!text)return void new Notice('Select some text, or open a note, paper or guide page first.');
  const [id,voice]=pick.split('/'),play=this.play={ctx:new AudioContext()},{ctx}=play,on=()=>this.play===play;let at=0,bar;
  const show=words=>{if(!on()||bar?.isConnected)return bar?.words.setText(words);bar=this.bar('say',words,[['pause','Pause',x=>{const stop=ctx.state==='running';ctx[stop?'suspend':'resume']();require('obsidian').setIcon(x,stop?'play':'pause');x.ariaLabel=x.title=stop?'Go on':'Pause'}],['square','Stop',()=>this.hush()]])};
  show('Getting ready…');
  try{
   await this.ready(id);const sample=voice.startsWith('own:')?await samples(await this.app.vault.adapter.readBinary(this.own(voice.slice(4))),24000):undefined;
   for(const s of pieces(text)){
    while(on()&&at-ctx.currentTime>12)await sleep(200); // far enough ahead; also waits here while paused
    if(!on())return;const lang=/[\u0900-\u097f]/.test(s)?'hi':'en';if(!MODELS[id].langs.includes(lang))throw Error('this voice reads English only. Choose a Supertonic voice for Hindi.');
    await this.call(id,{text:s,voice,sample,lang,speed:this.cfg.speed},([audio,rate])=>{
     if(!on())return;const b=ctx.createBuffer(1,audio.length,rate),src=ctx.createBufferSource();b.copyToChannel(audio,0);src.buffer=b;src.connect(ctx.destination);
     at=Math.max(at,ctx.currentTime+.05);src.start(at);at+=b.duration;show('Reading aloud');
    });at+=.12;
   }
   while(on()&&ctx.currentTime<at)await sleep(100);
  }catch(e){if(on())new Notice('Reading stopped: '+e.message,8000)}finally{if(on())this.hush()}
 }
 hush(){const p=this.play;if(!p)return;this.play=null;p.ctx.close();this.bar('say')}

 /* ---- settings ---- */
 async download(id){
  const {requestUrl}=require('obsidian'),A=this.app.vault.adapter,m=MODELS[id];await A.mkdir(this.path(id));
  for(const [f,[size,hash]] of Object.entries(m.files)){
   if((await A.stat(this.path(id,f)))?.size===size&&await sha(await this.bytes(id,f))===hash)continue;
   const b=(await requestUrl({url:m.from+f})).arrayBuffer;
   if(b.byteLength!==size||await sha(b)!==hash)throw Error(f+' arrived damaged. Try again.');
   await A.writeBinary(this.path(id,f),b);
  }
  this.damaged.delete(id);
 }
 async voices(){
  const out={};for(const [id,m] of Object.entries(MODELS))if(m.job==='say'&&await this.installed(id))for(const [v,name] of Object.entries(m.voices))out[id+'/'+v]=`${name} · ${m.name}`;
  if(await this.installed('pocket')&&await this.app.vault.adapter.exists(this.path('own')))for(const p of (await this.app.vault.adapter.list(this.path('own'))).files)if(p.endsWith('.wav')){const n=p.split('/').at(-1).slice(0,-4);out['pocket/own:'+n]=`${n} · copied`}
  return out;
 }
 async setup(el){
  const {Setting,Notice,ButtonComponent}=require('obsidian'),cfg=this.cfg,save=()=>this.plugin.saveQuiet(),again=()=>this.setup(el),row=(name,desc)=>new Setting(box).setName(name).setDesc(desc);
  const box=createDiv(),voices=await this.voices(),state=Object.fromEntries(await Promise.all(Object.keys(MODELS).map(async id=>[id,await this.installed(id)]))),hears=Object.fromEntries(Object.entries(MODELS).filter(([id,m])=>m.job==='hear'&&state[id]).map(([id,m])=>[id,`${m.speaks} · ${m.name}`]));
  if(Object.keys(voices).length){
   const list=voices[cfg.read]?voices:{[cfg.read]:'Missing: '+cfg.read,...voices};
   row('Reading voice','Used by the command Voice: read the selection or page aloud.').addDropdown(d=>d.addOptions(list).setValue(cfg.read).onChange(v=>{cfg.read=v;save()})).addButton(b=>b.setButtonText('Try').onClick(()=>this.read('Good morning. This is how your notes will sound.')));
   row('Reading speed','For Supertonic voices. Pocket voices keep their own pace.').addSlider(s=>s.setLimits(.7,1.6,.1).setValue(cfg.speed).setDynamicTooltip().onChange(v=>{cfg.speed=v;save()}));
  }
  if(Object.keys(hears).length)row('Dictation language','Used by the command Voice: dictate into the focused field.').addDropdown(d=>d.addOptions(hears[cfg.hear]?hears:{[cfg.hear]:'Missing: '+cfg.hear,...hears}).setValue(cfg.hear).onChange(v=>{cfg.hear=v;save()}));
  if(state.pocket)row('Copy a voice','Makes a reading voice from 5 to 20 seconds of clear speech. Only your own voice, or one whose owner has agreed.').addButton(b=>b.setButtonText('Add a voice').onClick(()=>this.copyDialog(again)));
  for(const k of Object.keys(voices).filter(k=>k.startsWith('pocket/own:'))){const n=k.slice(11);row(n,'Copied voice').addExtraButton(b=>b.setIcon('trash-2').setTooltip('Move to the vault trash').onClick(async()=>{try{await this.app.vault.adapter.trashLocal(this.own(n));if(cfg.read===k){cfg.read='supertonic/F1';save()}again()}catch(e){new Notice(e.message)}}))}
  for(const [id,m] of Object.entries(MODELS)){
   const s=row(m.name,`${m.about} ${mb(m)}. Licence: ${m.licence}. `);s.descEl.createEl('a',{text:'Source',href:m.home});
   if(state[id])s.controlEl.createSpan({text:'Installed',cls:'setting-item-description'});
   else if(!m.from)s.controlEl.createSpan({text:'Missing: copy the voice folder from the release',cls:'setting-item-description'});
   else new ButtonComponent(s.controlEl).setButtonText('Download').then(b=>b.onClick(async()=>{b.setDisabled(true).setButtonText('Downloading…');try{await this.download(id);again()}catch(e){new Notice(`${m.name}: ${e.message}`,8000);b.setDisabled(false).setButtonText('Try again')}}));
  }
  el.empty();el.append(box);
 }
 copyDialog(done){
  const {Modal,Setting,Notice}=require('obsidian'),d=new Modal(this.app),A=this.app.vault.adapter;let name='',sound=null,agreed=false,rec=null,busy=false,shut=false,save;
  d.setTitle('Copy a voice');const note=d.contentEl.createEl('p',{cls:'atd-sub',text:'Read a paragraph in a quiet room, at your normal pace.'}),ready=()=>save?.setDisabled(!(name&&sound&&agreed));
  const take=async data=>{try{const a=await samples(data,24000),s=a.length/24000;if(s<3)throw Error('That is too short. Use at least 5 seconds.');sound=a.slice(0,20*24000);note.setText(`${Math.min(20,s).toFixed(0)} seconds ready.`)}catch(e){sound=null;note.setText(e.message)}ready()};
  new Setting(d.contentEl).setName('Name').addText(t=>t.setPlaceholder('My voice').onChange(v=>{name=v.replace(/[\\/:*?"<>|#^[\]]/g,'').trim().replace(/^\.+/,'');ready()}));
  new Setting(d.contentEl).setName('Recording').addButton(b=>b.setButtonText('Record').onClick(async()=>{
   if(rec)return rec.stop();if(busy)return;busy=true;
   try{rec=await record(()=>shut);if(!rec)return;b.setButtonText('Stop');const s=await rec.done;if(!shut)await take(await s.arrayBuffer())}catch(e){note.setText(e.message)}finally{rec=null;busy=false}b.setButtonText('Record again');
  })).then(s=>{const f=s.controlEl.createEl('input',{type:'file',attr:{accept:'audio/*','aria-label':'Choose an audio file'}});f.onchange=async()=>{if(f.files[0])await take(await f.files[0].arrayBuffer())}});
  new Setting(d.contentEl).setName('This is my own voice, or its owner has agreed').addToggle(t=>t.onChange(v=>{agreed=v;ready()}));
  new Setting(d.contentEl).addButton(b=>{save=b;b.setButtonText('Save voice').setCta().setDisabled(true).onClick(async()=>{
   try{if(await A.exists(this.own(name)))throw Error('A voice with this name exists.');await A.mkdir(this.path('own'));await A.writeBinary(this.own(name),wav(sound,24000));this.cfg.read='pocket/own:'+name;this.plugin.saveQuiet();d.close();done()}catch(e){new Notice(e.message)}
  })});
  d.onClose=()=>{shut=true;rec?.stop()};d.open();
 }
}
module.exports={Voice,plain,pieces,field,aim,put,record,wav,MODELS};
