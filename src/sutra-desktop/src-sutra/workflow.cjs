// Preserve untouched YAML literally. Refuse ambiguous edits rather than reserialize the note.
function properties(src,mutate,parse){
 const bom=src.startsWith('\uFEFF')?'\uFEFF':'',raw=src.slice(bom.length),{linesOf,rejoin}=require('./textsafe.cjs');
 const lines=linesOf(raw),has=lines[0].trimEnd()==='---',end=has?lines.findIndex((l,i)=>i>0&&/^(---|\.\.\.)\s*$/.test(l)):-1;
 const refuse=()=>{throw Error('Complex or ambiguous YAML. Edit properties in source.')};
 if(has&&end<0)refuse();const block=has?lines.slice(1,end):[];
 const original=parse(block.join('\n'))??{};if(typeof original!=='object'||Array.isArray(original))refuse();
 const obj=structuredClone(original);mutate(obj);
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const keys=new Set([...Object.keys(original),...Object.keys(obj)]);let changed=false;
 for(const k of keys){
  if(same(original[k],obj[k]))continue;changed=true;
  if(!/^[\w.-]+$/.test(k))refuse();
  const indices=block.flatMap((s,i)=>s.split(':',1)[0].trimEnd()===k&&s.includes(':')?[i]:[]);
  if(indices.length!==Number(Object.hasOwn(original,k)))refuse();
  let i=indices[0]??block.length,j=i+1,comment='';
  if(i<block.length){
   const value=block[i].slice(block[i].indexOf(':')+1);
   if(/^\s*[&*!>|]/.test(value))refuse();
   comment=value.match(/\s+#.*$/)?.[0]||'';
   while(j<block.length&&/^(?:\s+\S|- )/.test(block[j])&&!/^\s*#/.test(block[j])){
    if(block[j].includes('#'))refuse();j++;
   }
  }
  const replacement=Object.hasOwn(obj,k)?[`${k}: ${JSON.stringify(obj[k])}${comment}`]:comment?[comment.trimStart()]:[];
  block.splice(i,j-i,...replacement);
 }
 if(!changed)return src;
 const check=parse(block.join('\n'))??{};
 if([...new Set([...keys,...Object.keys(check)])].some(k=>!same(obj[k],check[k])))refuse();
 return bom+rejoin(raw,[has?lines[0]:'---',...block,...(has?lines.slice(end):['---',...lines])]);
}
function update(store,file,fn){return store.change(file,text=>properties(text,fn,require('obsidian').parseYaml))}
function roll(last,day){
 const days=[];if(last&&day>last)for(let ms=Date.parse(last)+86400000;ms<=Date.parse(day);ms+=86400000)days.push(new Date(ms).toISOString().slice(0,10));return days;
}
function remember(plugin,kind,key){
 const id=require('./triage.cjs').revision(kind,key),old=plugin.cfg.alertLog;
 if(!Array.isArray(old)||old.some(e=>e.id===id))return;
 plugin.cfg.alertLog=[{kind,id,at:new Date().toISOString()},...old.slice(0,199)];plugin.saveSoon();
}
function history(view){
 const {panel,action}=require('./desk.cjs'),m=panel(view.app,'Alert history'),root=m.contentEl,cfg=view.plugin.cfg;
 view.noticeIndex=null;view.notices();const hidden=new Set(cfg.dismissedNotices);
 const notes=view.noticeIndex.filter(n=>hidden.has(n.key));root.createDiv({text:`${notes.length} dismissed notices · current visible revisions only`});
 for(const n of notes)action(root.createDiv(),'Restore · '+n.title,async()=>{await view.setDismissed(n,false);m.close()});
 for(const e of cfg.alertLog)root.createDiv({text:`${new Date(e.at).toLocaleString()} · ${e.kind}`});
}
module.exports={properties,update,roll,remember,history};
