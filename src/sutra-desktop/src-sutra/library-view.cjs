const lib=require('./library.cjs'),dev=require('./devcore.cjs'),sheets=require('./sheet.cjs');
async function browse(b,snips,group='Examples'){
 const {Modal}=require('obsidian'),{app,root,cm,project}=b,doc=cm?.state.doc,selection=cm?.state.selection;
 if(!root)return;
 const current=()=>root===b.root&&project===b.project&&cm===b.cm&&doc===cm?.state.doc&&(!cm||selection.eq(cm.state.selection));
 const folder=b.plugin.store.P.templates+'/Devspace/',f=app.vault.getAbstractFileByPath(snips);
 const mine=f?sheets.snippets(await app.vault.cachedRead(f)):[];
 const templates=await Promise.all(app.vault.getFiles().filter(t=>t.path.startsWith(folder)&&dev.editable(t.name)&&t.stat.size<=1048576).map(async t=>({name:t.name,file:t.name,source:await app.vault.cachedRead(t)})));
 const items=lib.catalog(b.file().basename,mine,templates),find=dev.finder(root);
 items.unshift({name:'Blank file',group:'Templates',file:'main.py',source:'',tool:'Text',ids:[]});
 const modal=new Modal(app);modal.setTitle('Devspace library');modal.modalEl.addClass('su-library');
 modal.onClose=()=>{if(current())cm?.focus()};modal.open();
 const top=modal.contentEl.createDiv('su-lib-controls'),search=top.createEl('input',{type:'search',attr:{placeholder:'Search tools, code and notes','aria-label':'Search library'}});
 function filter(label,values){const s=top.createEl('select',{cls:'dropdown',attr:{'aria-label':label}});for(const x of values)s.createEl('option',{text:x,value:x});s.onchange=list;return s}
 const category=filter('Kind',['All kinds','Examples','Templates','Snippets','Mine','Reference']),tool=filter('Tool',['All tools',...new Set(items.map(x=>x.tool).sort())]);category.value=group;
 const grid=modal.contentEl.createDiv('su-lib-grid'),left=grid.createDiv('su-lib-list'),right=grid.createDiv('su-lib-detail');
 function list(){
  left.empty();right.empty();const words=search.value.toLowerCase().trim().split(/\s+/);
  for(const x of items){if(category.selectedIndex&&x.group!==category.value||tool.selectedIndex&&x.tool!==tool.value)continue;
   const key=[x.name,x.tool,x.file,x.note,x.source].join(' ').toLowerCase();if(!words.every(w=>key.includes(w)))continue;
   const row=left.createEl('button',{text:x.name});row.createEl('small',{text:x.tool===x.name?x.file:x.tool});row.onclick=()=>{left.querySelector('[aria-current]')?.removeAttribute('aria-current');row.setAttribute('aria-current','true');detail(x)};
  }
  if(left.firstChild)left.firstChild.click();else right.createEl('p',{text:'No matches. Try All tools or All kinds.'});
 }
 function detail(x){
  right.empty();right.scrollTop=0;right.createEl('h3',{text:x.name});
  if(x.note)right.createDiv({text:x.note});
  if(x.group!=='Reference')for(const id of x.ids){const bin=find.tool(id),t=dev.TOOLS[id];right.createDiv({cls:'su-lib-env',text:bin?`${t.name} found · ${bin}`:`Missing ${t.name} · ${process.platform==='win32'?t.win:t.mac}`})}
  if(x.ids.length)right.createEl('small',{text:'Tool paths only. Packages, versions and licences not checked.'});
  if(x.before)right.createEl('p',{text:'Try changing '+x.before+(x.after?' → '+x.after:'')});
  const fields=right.createDiv('su-lib-controls'),p={...x.params};
  for(const k of Object.keys(p)){const input=fields.createEl('label',{text:k}).createEl('input',{type:'text',value:p[k]});input.oninput=()=>{p[k]=input.value;update()}}
  const code=right.createEl('pre'),result=x.outputs?.[0];
  if(result){const image=result.startsWith('data:image/');right.createEl('strong',{text:image?'Recorded preview · not a local run':'Expected result · not run'});if(image)right.createEl('img',{attr:{src:result,alt:x.name+' recorded output'}});else right.createEl('pre',{text:result})}
  const footer=right.createDiv('su-lib-controls su-lib-action'),ref=x.group==='Reference',filename=x.file&&footer.createEl('input',{type:'text',value:x.file,attr:{'aria-label':'New file name'}});
  const action=footer.createEl('button',{cls:'mod-cta',text:ref?'Copy reference':filename?'Create file':'Insert snippet'}),error=footer.createDiv('su-error');
  function update(){try{code.setText(lib.fill(x,p));error.empty();action.disabled=false}catch(e){error.setText(e.message);action.disabled=true;code.empty()}}
  update();
  action.onclick=async()=>{try{
   if(ref){await navigator.clipboard.writeText(x.source);action.setText('Copied');return}
   if(!current())throw Error('Editor changed. Reopen the library.');
   if(filename){if(dev.ext(filename.value)!==dev.ext(x.file)&&x.source)throw Error('Keep the original extension.');action.disabled=true;await b.add(filename.value.trim(),x.source)}
   else{
    if(!cm||b.disk.mixed)throw Error('Open a writable file first.');
    const at=doc.lineAt(selection.main.head).number,md=dev.ext(b.rel)==='md',cell=md&&sheets.cells(b.text()).find(c=>at>=c.line&&at<=c.end);
    const kind=cell?.kind||dev.ext(b.rel).replace(/^h$/,'c').replace(/^(cc|hpp)$/,'cpp').replace(/^net$/,'cir');
    if((!md||cell)&&x.kind&&kind!==x.kind)throw Error('Open a matching '+x.tool+' file or cell.');
    const text=lib.fill(x,p);b.put(md&&!cell&&x.kind?'```'+({py:'python',cir:'spice'}[x.kind]||x.kind)+'\n'+text+'\n```\n':text+'\n');
   }
   modal.close();
  }catch(e){action.disabled=false;error.setText(e.message)}};
 }
 search.oninput=list;list();search.focus();
}
module.exports=browse;
