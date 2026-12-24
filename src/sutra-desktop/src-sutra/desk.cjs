const {Modal,Notice}=require('obsidian');
function visible(view,file){
  const meta=view.app.metadataCache.getFileCache(file),fm=meta?.frontmatter;
  return meta&&!fm?.private&&String(fm?.visibility).trim().toLowerCase()!=='private'&&!/^_inbox\//i.test(file.path);
}
function panel(app,title){
  const m=new Modal(app);m.modalEl.addClass('su-dialog');m.titleEl.setText(title);
  m.open();return m;
}
function action(root,text,fn){
  const b=root.createEl('button',{text});
  b.onclick=async()=>{if(b.disabled)return;b.disabled=true;try{await fn()}catch(e){new Notice(e.message)}finally{b.disabled=false}};
  return b;
}
async function revision(view,c){
  const api=require('./revision.cjs'),m=panel(view.app,'Revision · '+c.name),root=m.contentEl;
  root.createDiv({cls:'su-hint',text:'Preview only. Checked advances one interval; unchecked returns to the first. No mastery or calendar changes.'});
  const input=root.createEl('input',{attr:{'aria-label':'Intervals in days'}});input.value='1, 3, 7, 14';
  action(root,'Calculate',draw);const list=root.createDiv({attr:{'aria-live':'polite'}});
  async function draw(){
    list.empty();const intervals=input.value.split(',').map(Number),records=[];
    if(!intervals.every(n=>Number.isInteger(n)&&n>0&&n<=3650))throw Error('Use whole days from 1 to 3650.');
    const files=view.sessionFiles(c).filter(f=>visible(view,f)&&view.S.fm(f).sutra_kind==='problem');
    for(const f of files){
      try{records.push({path:f.path,attempts:api.parseAttempts(await view.app.vault.read(f))})}
      catch(e){list.createDiv({text:f.basename+': '+e.message})}
    }
    const today=view.S.today(),rows=api.queue(records,{intervals,resetOn:'unchecked'},today);
    list.createDiv({text:`${rows.filter(r=>r.due<=today).length} due · ${rows.length} scheduled · ${files.length-rows.length} without usable history`});
    for(const r of rows){const f=files.find(x=>x.path===r.path);
      action(list.createDiv(),`${r.due} · ${f.basename}${r.overdueDays?' · '+r.overdueDays+' days late':''}`,()=>{m.close();return view.attemptForm(c,f.path)});
    }
  }
  await draw();return m;
}
function trace(view){
  const api=require('./trace.cjs'),order=['paper','claim','hypothesis','simulation','prototype','measurement','decision','report'];
  const notes=[];
  for(const f of view.app.vault.getMarkdownFiles()){
    if(!visible(view,f))continue;const fm=view.S.fm(f);if(!fm.sutra_kind&&!fm.derives_from)continue;
    const links=[fm.derives_from??[]].flat();if(!links.every(s=>typeof s==='string'))throw Error('Invalid derives_from in '+f.path);
    notes.push({path:f.path,kind:fm.sutra_kind,derivesFrom:links});
  }
  const g=api.build(notes),issues=api.check(g,order),m=panel(view.app,'Evidence trail'),root=m.contentEl;
  root.createDiv({text:'Use sutra_kind and derives_from: ["[[Source note]]"] in note properties. Only declared records are checked.'});
  for(const [type,items] of Object.entries(issues)){
    root.createEl('h4',{text:`${type} · ${items.length}`});
    for(const x of items)root.createDiv({text:Array.isArray(x)?x.join(' → '):`${x.from} → ${x.to||x.link} ${(x.candidates||[]).join(', ')}`});
  }
  for(const n of notes.filter(n=>n.derivesFrom.length)){
    const row=root.createEl('details');row.createEl('summary',{text:n.path});
    row.ontoggle=()=>{if(!row.open||row.children.length>1)return;
      for(const path of api.chain(g,n.path))action(row.createDiv(),path,()=>{m.close();return view.openRecord(view.S.file(path))});};
  }
  return m;
}
function bank(view){
  const api=require('./reconcile.cjs');
  return view.sheet('Compare statement',[['csv','CSV · date,amount,desc','area','',true],['window','Match within days','number','0',true]],'Compare',async d=>{
    const windowDays=Number(d.window);if(!Number.isInteger(windowDays)||windowDays<0||windowDays>31)throw Error('Choose 0–31 days.');
    const {rows,errors}=api.parseStatementCSV(d.csv,{date:'date',amount:'amount',desc:'desc',dateFormat:'YYYY-MM-DD'});
    if(errors.length)throw Error(errors.map(e=>`Row ${e.row}: ${e.reason}`).join('; '));
    if(!rows.length)throw Error('No statement entries.');
    await view.S.load();const expenses=view.S.data.expenses.filter(x=>visible(view,x.file)&&x.pay!=='cash');
    const ledger=expenses.map((x,i)=>({id:'expense'+i,date:x.day,cents:-x.cents,kind:'expense'}));
    if(ledger.length*rows.length>5000000)throw Error('Compare a shorter statement.');
        const cfg=view.plugin.cfg,key=require('./triage.cjs').revision(d.csv,JSON.stringify([windowDays,expenses.map(x=>[x.file.path,x.line,x.day,x.cents,x.category,x.note,x.pay])]));
    const m=panel(view.app,'Statement review'),root=m.contentEl;
    const labels=new Map([...ledger.map((x,i)=>[x.id,`${x.date} · ${(x.cents/100).toFixed(2)} · ${expenses[i].category} · ${x.id}`]),...rows.map(x=>[x.id,`${x.id} · ${x.date} · ${(x.cents/100).toFixed(2)} · ${x.desc}`])]);
    let busy=false;
    async function save(confirmed){
      if(busy)return;
      const old=cfg.statementLinks;
      api.reconcile(ledger,rows,{windowDays,confirmed});busy=true;
      const next={...old};delete next[key];if(confirmed.length)next[key]=confirmed;
      cfg.statementLinks=Object.fromEntries(Object.entries(next).slice(-50));
      try{await view.plugin.saveSettings();draw()}catch(e){cfg.statementLinks=old;throw e}finally{busy=false}
    }
    function draw(){
      const confirmed=cfg.statementLinks[key]||[],report=api.reconcile(ledger,rows,{windowDays,confirmed});
      root.empty();root.createDiv({text:'Cash excluded. Saves only pair IDs keyed by statement and ledger hash for the last 50 comparisons. No posting or upload.'});
      for(const [type,items] of Object.entries(report)){
        root.createEl('h4',{text:`${type} · ${items.length}`});
        for(const x of items){
          const row=root.createDiv({text:typeof x==='string'?labels.get(x):labels.get(x.ledgerId)});if(typeof x==='string')continue;
          for(const bankId of x.candidates||[x.bankId]){
            const prior=confirmed.find(y=>y.ledgerId===x.ledgerId&&y.bankId===bankId);
            action(row,(prior?'Undo · ':'Confirm · ')+labels.get(bankId),()=>save(prior?confirmed.filter(y=>y!==prior):[...confirmed,{ledgerId:x.ledgerId,bankId}]));
          }
        }
      }
    }
    draw();
  },'Paste a local CSV with ISO dates and negative amounts for debits. No import or automatic posting.');
}
function fingerprints(text){
  const result=new Map(),lines=text.split(/\r?\n/),mask=require('./textsafe.cjs').fenceInside(lines);let active=false;
  for(const [i,line] of lines.entries()){
    if(mask[i])continue;
    if(/^#{1,2} /.test(line))active=line==='## Artifact fingerprints';
    if(!active)continue;
    const match=/^- \*\*Fingerprint\*\* · (.+?) · .+? · .+? · (\d+) · ([0-9a-f]{64})$/.exec(line);
    if(match)result.set(match[1],{size:Number(match[2]),sha256:match[3]});
  }
  return result;
}
function binding(text,data,milestone){
  const path=data.fingerprint,fp=fingerprints(text).get(path);
  if(!fp)throw Error('Record and select a fingerprint before sign-off.');
  const record=require('./signoff.cjs').record({id:crypto.randomUUID(),at:new Date().toISOString(),by:data.reviewer,milestone,artifacts:[{path,...fp}]});
  return '  - Sutra approval: '+encodeURIComponent(JSON.stringify(record));
}
function approvals(root,text){
  const api=require('./signoff.cjs'),current=fingerprints(text);
  for(const line of text.split(/\r?\n/))if(line.startsWith('  - Sutra approval: ')){
    try{const r=api.record(JSON.parse(decodeURIComponent(line.slice('  - Sutra approval: '.length))));
      root.createDiv({text:`${r.milestone} · ${decodeURIComponent(r.artifacts[0].path)} · ${api.status(r,current).state} against last recorded bytes · ${r.by} · ${r.at}`});
    }catch{root.createDiv({text:'Unreadable approval. Verify source.'})}
  }
}
module.exports={visible,revision,trace,bank,fingerprints,binding,approvals,panel,action};
