'use strict';
// JSON.parse alone silently accepts duplicate keys. Check keys per object, including escaped equivalents.
function uniqueKeys(text){
  const stack=[];
  for(const m of text.matchAll(/"(?:[^"\\]|\\.)*"\s*:?|[{}]/g)){
    const t=m[0];
    if(t==='{')stack.push(new Set());
    else if(t==='}')stack.pop();
    else if(t.endsWith(':')){
      const key=JSON.parse(t.slice(0,-1)),keys=stack.at(-1);
      if(keys.has(key))throw Error('Duplicate report field.');
      keys.add(key);
    }
  }
}
function summarize(text){
  let d;
  try{d=JSON.parse(text)}catch{throw Error('Invalid report JSON.')}
  uniqueKeys(text);
  const valid=s=>typeof s==='string'&&s.trim();
  if(d?.$schema!=='https://schemas.kicad.org/drc.v1.json'||!valid(d.source)||!d.source.endsWith('.kicad_pcb')||
    !valid(d.kicad_version)||!/^10\.\d+\.\d+$/.test(d.kicad_version)||!valid(d.date)||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(d.date)||!Number.isFinite(Date.parse(d.date+'Z'))||new Date(d.date+'Z').toISOString().slice(0,19)!==d.date||
    !Array.isArray(d.included_severities)||!['error','warning'].every(s=>d.included_severities.includes(s))||!Array.isArray(d.ignored_checks)||d.ignored_checks.some(x=>!valid(x?.key)))throw Error('Expected KiCad 10 DRC v1 JSON with errors and warnings included.');
  const result={errors:0,warnings:0,excluded:0,ignored:d.ignored_checks.length,version:d.kicad_version,date:d.date};
  for(const group of [d.violations,d.unconnected_items,d.schematic_parity]){
    if(!Array.isArray(group))throw Error('Missing DRC section.');
    for(const row of group){
      if(!valid(row?.type)||!valid(row.description)||!['error','warning'].includes(row.severity)||(row.excluded!==undefined&&typeof row.excluded!=='boolean'))throw Error('Unsupported DRC finding.');
      result[row.excluded?'excluded':row.severity+'s']++;
    }
  }
  return result;
}
function append(record,file,text){
  if(!file||record.file!==file||file.path!==record.path||text!==record.before)throw Error('Project changed. Select the report again.');
  if(text.split(/\r?\n/).includes(record.line))throw Error('Report already recorded.');
  const {fenceInside,eolOf,linesOf,rejoin}=require('./textsafe.cjs'),nl=eolOf(text);
  const heading='## Engineering reports',lines=linesOf(text),code=fenceInside(lines),at=lines.findIndex((l,i)=>l===heading&&!code[i]);
  if(at<0)return text+(text.endsWith('\n')?'':nl)+nl+heading+nl+record.line+nl;
  if(lines.some((l,i)=>i>at&&l===heading&&!code[i]))throw Error('Ambiguous report section.');
  lines.splice(at+1,0,record.line);return rejoin(text,lines);
}
function attach(view,p,root){
  const vault=view.app.vault;
  root.createEl('h3',{text:'KiCad 10 · DRC report'});
  root.createDiv({cls:'su-hint',text:'Choose exported JSON. Saves counts, report time, KiCad version and report SHA-256 only. Board identity and check coverage are not verified. No sign-off.'});
  const input=root.createEl('input',{cls:'su-drc-file',attr:{type:'file',accept:'.json','aria-label':'KiCad DRC JSON'}});
  const status=root.createDiv({cls:'su-drc-status',attr:{role:'status'}});status.style.overflowWrap='anywhere';
  const save=root.createEl('button',{cls:'su-drc-save',text:'Record report summary'});
  let record;save.disabled=true;
  input.onchange=async()=>{
    const f=input.files?.[0];record=null;save.disabled=true;status.empty();if(!f)return;
    input.disabled=true;status.setText('Checking report…');
    try{
      if(f.size>2*1024*1024)throw Error('Choose a report up to 2 MiB.');
      const bytes=await f.arrayBuffer(),r=summarize(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
      const hash=require('crypto').createHash('sha256').update(new Uint8Array(bytes)).digest('hex');
      const line=`- **KiCad DRC** · ${r.version} · ${r.date} · ${r.errors} errors · ${r.warnings} warnings · ${r.excluded} excluded · ${r.ignored} ignored checks · unverified · ${hash}`;
      const file=p.file,path=file.path,before=await vault.read(file);
      record={file,path,before,line};status.setText(line);save.disabled=!!p.archived;
    }catch(e){status.setText(e.message)}finally{input.disabled=false;input.value=''}
  };
  save.onclick=async()=>{
    if(!record||save.disabled)return;
    input.disabled=save.disabled=true;
    try{
      if(p.archived)throw Error('Archived project.');
      await view.S.change(record.file,text=>append(record,vault.getAbstractFileByPath(record.path),text));
      view.S.dirty=true;status.setText('Report recorded. No sign-off.');
    }catch(e){status.setText(e.message)}finally{input.disabled=false;record=null}
  };
}
module.exports={summarize,append,attach};
