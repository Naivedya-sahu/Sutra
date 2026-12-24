'use strict';
// Offline library: the Sutra guide and the tool references in one searchable window. The pages ship in library.json beside main.js.
const {fenceInside}=require('./textsafe.cjs'),shelf=require('./toolshelf.cjs');

/* A page is cut at its "## " headings; headings inside a code example stay in the example. */
function sections(page){
 const L=page.text.split(/\r?\n/),shown=fenceInside(L,true),out=[{title:'',lines:[]}];
 L.forEach((s,i)=>{if(!shown[i]&&/^# /.test(s))return;const h=!shown[i]&&s.match(/^## (.+)/);if(h)out.push({title:h[1].trim(),lines:[]});else out.at(-1).lines.push(s)});
 return out.map((s,n)=>({n,title:s.title,text:s.lines.join('\n').trim()})).filter(s=>s.title||s.text);
}
/* Every word must appear. Hits in a title come first, then page order. */
function find(pages,query){
 const words=query.trim().toLowerCase().split(/\s+/).filter(Boolean),has=(text,w)=>text.toLowerCase().includes(w);if(!words.length)return [];
 const hits=[
  ...pages.flatMap(page=>sections(page).map(s=>({group:'Guide',page,section:s,title:s.title||page.title,under:s.title?page.title:'Overview',text:s.text}))),
  ...shelf.tools.flatMap(tool=>shelf.lookup(tool,'',[]).map(card=>({group:'Tools',tool,card,title:card.title,under:tool,text:card.note+'\n'+card.code})))
 ].filter(h=>words.every(w=>has([h.title,h.under,h.text].join('\n'),w)));
 const rank=h=>words.every(w=>has(h.title+' '+h.under,w))?0:1;
 return hits.map((h,i)=>[h,i]).sort(([a,i],[b,j])=>rank(a)-rank(b)||i-j).map(([h])=>h);
}
async function load(plugin){
 const text=await plugin.app.vault.adapter.read(plugin.manifest.dir+'/library.json').catch(()=>{throw Error('library.json is missing beside the plugin. Copy it from the Sutra release.')});
 return JSON.parse(text).pages;
}
async function open(plugin,start=''){
 const {Modal,MarkdownRenderer,Component,Notice}=require('obsidian'),{app}=plugin;
 let pages=[];try{pages=await load(plugin)}catch(e){new Notice(e.message)} // the tool references still work without the pages
 const modal=new Modal(app);
 modal.setTitle('Offline library');modal.modalEl.addClass('su-library','su-guide');modal.open();
 const top=modal.contentEl.createDiv('su-lib-controls'),search=top.createEl('input',{type:'search',attr:{placeholder:'Search the guide and tool references','aria-label':'Search the offline library'}});
 const status=top.createSpan({cls:'atd-sub',attr:{role:'status'}});plugin.voice?.button(top,'say');
 const grid=modal.contentEl.createDiv('su-lib-grid'),left=grid.createDiv('su-lib-list'),right=grid.createDiv({cls:'su-lib-detail',attr:{tabindex:'0','aria-label':'Selected entry'}});
 let turn=0,owner=null;
 const clear=()=>{owner?.unload();owner=null;right.empty();right.scrollTop=0;return ++turn};modal.onClose=clear;
 async function page(p,at=0){
  const mine=clear(),host=createDiv('markdown-rendered'),own=new Component();own.load();
  try{await MarkdownRenderer.render(app,p.text,host,'',own)}catch(e){own.unload();if(mine===turn)throw e;return}
  if(mine!==turn)return own.unload();
  owner=own;right.append(host);
  const title=at&&sections(p).find(s=>s.n===at)?.title;if(title)[...host.querySelectorAll('h2')].find(h=>h.textContent.trim()===title.replace(/[`*]/g,''))?.scrollIntoView({block:'start'});
 }
 function tool(name,cards){
  clear();right.createEl('h3',{text:name});
  for(const c of cards){
   right.createEl('h4',{text:c.title});right.createEl('p',{text:c.note});right.createEl('pre').createEl('code',{text:c.code});
   const copy=right.createEl('button',{text:'Copy',attr:{'aria-label':'Copy '+c.title}});
   copy.onclick=async()=>{try{await navigator.clipboard.writeText(c.code);copy.setText('Copied')}catch{new Notice('Clipboard unavailable. Select the text to copy.')}};
  }
 }
 function row(title,under,go){
  const b=left.createEl('button',{text:title});if(under)b.createEl('small',{text:under});
  b.onclick=()=>{left.querySelector('[aria-current]')?.removeAttribute('aria-current');b.setAttribute('aria-current','true');Promise.resolve(go()).catch(e=>new Notice(e.message))};return b;
 }
 function list(){
  left.empty();const q=search.value.trim(),hits=find(pages,q);
  if(q){
   status.setText(`${hits.length} result${hits.length===1?'':'s'}`);
   for(const h of hits)row(h.title,h.under,()=>h.page?page(h.page,h.section.n):tool(h.tool,[h.card]));
   if(!hits.length){clear();right.createEl('p',{text:'No matches. Try one shorter word.'})}
  }else{
   status.setText('');if(pages.length)left.createEl('h4',{text:'Sutra guide'});
   for(const p of pages)row(p.title,'',()=>page(p));
   left.createEl('h4',{text:'Tool references'});for(const t of shelf.tools)row(t,'',()=>tool(t,shelf.lookup(t,'',[])));
  }
  left.querySelector('button')?.click();
 }
 search.oninput=list;search.value=start;list();search.focus();
}
module.exports={sections,find,open};
