const {fenceInside,editSection}=require('./textsafe.cjs');
const valid=id=>/^[A-Za-z0-9][\w.-]{0,79}$/.test(id);
function tasks(project,text){
 const lines=text.split(/\r?\n/),mask=fenceInside(lines),out=[];
 lines.forEach((line,i)=>{
  const m=/^\s*- \[([ xX])\] (.+)/.exec(line);if(mask[i]||!m||!line.includes('[id::'))return;
  const fields={};const title=m[2].replace(/\[(id|days|after)::([^\]]*)\]/g,(_,k,v)=>{
   if(k in fields||!v.trim())throw Error(`Check ${project}:${i+1} · ${k}`);fields[k]=v.trim();return '';
  }).trim();
  out.push({project,title,done:m[1]!==' ',id:fields.id,estimateDays:fields.days===undefined?null:Number(fields.days),dependsOn:fields.after?fields.after.split(',').map(x=>x.trim()):[]});
 });return out;
}
function graph(items){
 const g=new Map();for(const t of [...items].sort((a,b)=>a.id<b.id?-1:1)){
  if(!t.id||!valid(t.id)||!t.title||!t.dependsOn.every(valid)||t.estimateDays!==null&&(!Number.isFinite(t.estimateDays)||t.estimateDays<0))throw Error('Invalid action in '+t.project);
  if(g.has(t.id))throw Error('Duplicate action: '+t.id);
  g.set(t.id,{...t,dependsOn:[...new Set(t.dependsOn)].sort()});
 }return g;
}
function crossProject(g){return [...g.values()].flatMap(t=>t.dependsOn.filter(d=>g.has(d)&&g.get(d).project!==t.project).map(to=>({from:t.id,to,fromProject:t.project,toProject:g.get(to).project})))}
function analyse(g){
 const ready=[],blocked=[],unknown=[],edges=[];
 for(const [id,t] of g){
  for(const dep of t.dependsOn)if(!g.has(dep))unknown.push({id,dep});
  if(t.done)continue;
  const by=t.dependsOn.filter(d=>!g.get(d)?.done);
  if(by.length)blocked.push({id,by});else ready.push(id);
  for(const to of by)if(g.has(to))edges.push({from:id,to});
 }
 const cycles=require('./trace.cjs').findCycles(edges),excluded=new Set(cycles.flat()),memo=new Map();
 // A join needs every unfinished branch, not just its longest valid parent.
 const consumers=new Map();
 for(const {from,to} of edges){
  if(!consumers.has(to))consumers.set(to,[]);
  consumers.get(to).push(from);
 }
 for(const {id} of unknown)if(!g.get(id).done)excluded.add(id);
 // Set iteration also visits newly added descendants.
 for(const id of excluded)for(const next of consumers.get(id)||[])excluded.add(next);
 const empty={ids:[],days:0},best=(a,b)=>a.days>b.days||a.days===b.days&&a.ids.length&&(!b.ids.length||a.ids.join(' ')<=b.ids.join(' '))?a:b;
 function path(id){
  const t=g.get(id);if(!t||t.done||excluded.has(id))return empty;
  if(!memo.has(id)){
   const prior=t.dependsOn.map(path).reduce(best,empty);
   memo.set(id,{ids:[...prior.ids,id],days:prior.days+(t.estimateDays??0)});
  }return memo.get(id);
 }
 const longest=[...g.keys()].map(path).reduce(best,empty);
 return {ready,blocked,unknown,cycles,excluded:[...excluded].sort(),criticalPath:{...longest,unknownEstimates:[...g.values()].filter(t=>!t.done&&!excluded.has(t.id)&&t.estimateDays===null).map(t=>t.id)}};
}
async function dependencies(view){
 const {panel,action,visible}=require('./desk.cjs'),S=view.S;await S.load();
 const items=[];
 for(const p of S.data.plans)if(p.kind==='project'&&visible(view,p.file))items.push(...tasks(p.file.path,await view.app.vault.read(p.file)));
 const g=graph(items),r=analyse(g),c=r.criticalPath,root=panel(view.app,'Project dependencies').contentEl;
 root.createDiv({text:'Project task format: - [ ] Route board [id:: pcb] [after:: schematic, bom] [days:: 2]'});
 root.createEl('h3',{text:c.ids.length?`Longest remaining chain · ${c.days} days`:r.excluded.length?'No resolvable chain':'No remaining work'});
 if(c.ids.length){
  root.createDiv({text:c.ids.join(' → ')});
  root.createDiv({text:'Missing estimates count as zero: '+(c.unknownEstimates.join(', ')||'none')+'. Not a delivery forecast.'});
 }
 if(r.excluded.length){
  root.createDiv({text:'Excluded from estimate: '+r.excluded.join(', ')});
  root.createDiv({text:'Resolve missing prerequisites or cycles to include these tasks and their dependents.'});
 }
 for(const [title,rows] of [['Cycles',r.cycles.map(c=>[...c,c[0]].join(' → '))],['Unknown or hidden',r.unknown.map(x=>x.id+' needs '+x.dep)],['Across projects',crossProject(g).map(x=>`${x.from} (${x.fromProject}) needs ${x.to} (${x.toProject})`)]]){
  if(rows.length)root.createEl('h4',{text:title});for(const text of rows)root.createDiv({text});
 }
 for(const [title,rows] of [['Ready',r.ready.map(id=>({id,by:[]}))],['Blocked',r.blocked]]){
  root.createEl('h4',{text:`${title} · ${rows.length}`});for(const {id,by} of rows){const t=g.get(id);
   action(root.createDiv(),`${id} · ${t.title}${by.length?' ← '+by.join(', '):''}`,()=>view.app.workspace.openLinkText(t.project,'',true));
  }
 }
}
function number(s){if(!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(s.trim())||!Number.isFinite(+s))throw Error('Expected finite numeric samples.');return +s}
function compare(a,b,column,lo=-Infinity,hi=Infinity){
 if(!(lo===-Infinity||Number.isFinite(lo))||!(hi===Infinity||Number.isFinite(hi)))throw Error('Invalid numeric limits.');
 if(lo>hi)throw Error('Minimum exceeds maximum.');
 let axis;const times=[],baseline=[],error={rms:0,mae:0,peak:null};
 function stats(csv,second){
  const [header,...rows]=csv.replace(/^\uFEFF/,'').trimEnd().split(/\r?\n/),h=header.split(',').map(s=>s.trim()),k=h.indexOf(column);
  if(!h[0]||k<1||new Set(h).size!==h.length||!rows.length||second&&(axis!==h[0]||times.length!==rows.length))throw Error('Check channel header, time axis and sample count.');
  axis=h[0];let min=Infinity,max=-Infinity,mean=0,rms=0,outside=0,firstOutside=null;
  rows.forEach((row,i)=>{
   const cells=row.split(',');if(cells.length!==h.length)throw Error('Malformed sample '+(i+1));
   const t=number(cells[0]),v=number(cells[k]);if(second?t!==times[i]:i&&t<=times[i-1])throw Error('Require identical, strictly increasing time samples.');
   if(!second){times.push(t);baseline.push(v)}
   else{
    const signed=v-baseline[i],absolute=Math.abs(signed);
    error.mae+=absolute/rows.length;
    error.rms=Math.hypot(error.rms,signed/Math.sqrt(rows.length));
    if(!error.peak||absolute>error.peak.absolute)error.peak={absolute,signed,time:t,index:i+1};
   }
   min=Math.min(min,v);max=Math.max(max,v);mean+=v/rows.length;rms=Math.hypot(rms,v/Math.sqrt(rows.length));
   if(v<lo||v>hi){outside++;firstOutside??={index:i+1,time:t,value:v}}
  });return {count:rows.length,min,max,mean,rms,pp:max-min,outside,firstOutside};
 }
 const x=stats(a,false),y=stats(b,true),delta=y.mean-x.mean;
 if(![x.pp,y.pp,x.rms,y.rms,delta,error.rms,error.mae].every(Number.isFinite))throw Error('Result outside numeric range. Rescale both captures.');
 return {a:x,b:y,axis,delta,error};
}
function bench(view,p){
 const {panel,action}=require('./desk.cjs');
 const m=panel(view.app,'Bench · compare two captures (beta)'),root=m.contentEl;
 root.addClass('su-bench-compare');
 root.createDiv({text:'Two plain CSVs, time first, identical sample grids. Use the exact channel header including units. RMS includes DC. Limits apply to individual samples.'});
 const input=(label,type)=>root.createEl('label',{text:label}).createEl('input',{attr:{type,'aria-label':label,...(type==='file'?{accept:'.csv'}:{})}});
 const a=input('Baseline A','file'),b=input('Candidate B','file'),channel=input('Channel','text'),min=input('Lower limit','text'),max=input('Upper limit','text');
 const output=root.createDiv({attr:{role:'status'}});let generation=0;
 const target=p.file.path;
 m.onClose=()=>{generation++};
 for(const el of [a,b,channel,min,max])el.oninput=()=>{generation++;output.empty()};
 action(root,'Compare captures',async()=>{
  const token=++generation;output.empty();const files=[a.files[0],b.files[0]],col=channel.value.trim();
  if(p.file.path!==target||view.S.file(target)!==p.file)throw Error('Project changed. Reopen bench.');
  if(!col||files.some(f=>!f||f.size>4194304))throw Error('Choose two CSV files up to 4 MiB and a channel.');
  const bytes=await Promise.all(files.map(f=>f.arrayBuffer()));const hash=bytes.map(x=>require('crypto').createHash('sha256').update(new Uint8Array(x)).digest('hex'));
  const [x,y]=bytes.map(x=>new TextDecoder('utf-8',{fatal:true}).decode(x));
  const r=compare(x,y,col,min.value?number(min.value):-Infinity,max.value?number(max.value):Infinity);
  const text=[`Channel ${encodeURIComponent(col)} · ${r.a.count} samples · limits ${min.value||'−∞'} to ${max.value||'∞'}`,...[r.a,r.b].map((v,i)=>`${i?'B':'A'} ${encodeURIComponent(files[i].name)} · min ${v.min} · max ${v.max} · mean ${v.mean.toPrecision(7)} · RMS ${v.rms.toPrecision(7)} · p-p ${v.pp.toPrecision(7)} · outside ${v.outside} · SHA256 ${hash[i]}`),`Mean Δ (B − A) ${r.delta.toPrecision(7)} · no sign-off`];
  const {peak,mae,rms}=r.error,axis=encodeURIComponent(r.axis);
  text.push(`Paired B − A · sample weighted · MAE ${mae.toPrecision(7)} · RMSE ${rms.toPrecision(7)}`,
    `Peak |error| ${peak.absolute.toPrecision(7)} · signed ${peak.signed.toPrecision(7)} · sample ${peak.index} · ${axis} ${peak.time}`);
  for(const [key,stats] of [['A',r.a],['B',r.b]]){
   const hit=stats.firstOutside;
   if(hit)text.push(`${key} first outside · sample ${hit.index} · ${axis} ${hit.time} · value ${hit.value}`);
  }
  const path=target,before=await view.app.vault.read(p.file);if(token!==generation)return;
  for(const line of text)output.createDiv({text:line}).style.overflowWrap='anywhere';
  if(!p.archived){const save=action(output,'Save bench evidence',async()=>{
   await view.S.change(p.file,src=>{
    if(token!==generation||p.file.path!==path||view.S.file(path)!==p.file||src!==before)throw Error('Project or inputs changed. Compare again.');
    return editSection(src,'Bench evidence',body=>[...body,'- '+new Date().toISOString(),...text.map(l=>'  - '+l)]);
   },()=>{if(token!==generation)throw Error('Inputs changed. Compare again.')});save.remove();if(token===generation)output.createDiv({text:'Evidence saved.'});
  })}
 });
}
module.exports={tasks,graph,analyse,crossProject,dependencies,bench,compare};
