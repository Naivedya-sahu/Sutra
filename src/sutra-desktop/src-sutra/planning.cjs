function day(value) {
  if (!/^\d{4}-\d\d-\d\d$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0,10)!==value) throw Error('Invalid calendar date');
  return value;
}
function week(tasks,today,capacity,eventsOn=()=>[]) {
  const d=new Date(day(today));
  d.setUTCDate(d.getUTCDate()+(7-d.getUTCDay())%7);
  const end=d.toISOString().slice(0,10),seen=new Set(),rows=[],overdue=[],invalid=[];
  if(capacity!==null&&(!Number.isInteger(capacity)||capacity<0||capacity>10080)) throw Error('Enter 0–10080 whole minutes.');
  let minutes=0,unknown=0;
  for(const t of tasks){
    if(t.checked||!(t.sched||t.due))continue;
    const path=t.file.path,key=path+':'+t.line,date=t.sched||t.due;
    if(seen.has(key))continue;
    seen.add(key);
    try{day(date);if(t.due)day(t.due)}catch{invalid.push(path);continue}
    const estimates=[...t.raw.matchAll(/\[minutes::\s*(\d+)\s*\]/gi)];
    const n=estimates.length===1&&t.raw.match(/\[minutes::/gi)?.length===1?Number(estimates[0][1]):null;
    const item={t,path,date,estimate:n>0&&n<=10080?n:null,afterDue:!!t.due&&date>t.due};
    if(date<today||t.due&&t.due<today)overdue.push(item);
    if(date<today||date>end)continue;
    rows.push(item);
    if(item.estimate===null)unknown++;else minutes+=item.estimate;
  }
  const byDate=(a,b)=>a.date.localeCompare(b.date);
  const days=[],slots=[];
  let invalidTimes=0;
  function clock(time){
    const m=/^([01]?\d|2[0-3]):([0-5]\d)$/.exec(time);
    if(!m){invalidTimes++;return null}
    return Number(m[1])*60+Number(m[2]);
  }
  for(let ms=Date.parse(today);ms<=Date.parse(end);ms+=86400000){
    const date=new Date(ms).toISOString().slice(0,10),offset=days.length*1440;
    days.push({date,minutes:0,unknown:0,conflicts:0});
    for(const e of eventsOn(date))if(e.start){
      const start=clock(e.start),stop=e.end?clock(e.end):null;
      if(start===null)continue;
      if(stop!==null&&stop<=start)invalidTimes++;
      slots.push({start:offset+start,end:offset+(stop>start?stop:start+1)});
    }
  }
  for(const row of rows){
    const i=(Date.parse(row.date)-Date.parse(today))/86400000;
    if(row.estimate)days[i].minutes+=row.estimate;else days[i].unknown++;
    if(!row.t.at)continue;
    const time=clock(row.t.at);if(time===null)continue;
    // Unknown durations occupy just the start minute, not an assumed work block.
    const start=i*1440+time;slots.push({start,end:start+(row.estimate||1),row});
  }
  // Sweep in both directions: the furthest previous end and nearest next start
  // suffice to label every intersecting task, including nested intervals.
  slots.sort((a,b)=>a.start-b.start);
  let nextEvent=Infinity;
  for(let i=slots.length-1;i>=0;i--){
    const {start,end,row}=slots[i];
    if(!row){nextEvent=start;continue}
    row.eventConflict=nextEvent<end;row.conflict=slots[i+1]?.start<end;
  }
  let until=0,eventUntil=0;
  for(const {start,end,row} of slots){
    if(row){
      row.eventConflict||=start<eventUntil;
      row.conflict||=start<until;
      if(row.conflict)days[Math.floor(start/1440)].conflicts++;
    }else eventUntil=Math.max(eventUntil,end);
    until=Math.max(until,end);
  }
  return {end,days,invalidTimes,rows:rows.sort(byDate),overdue:overdue.sort(byDate),invalid,minutes,unknown,balance:capacity===null?null:capacity-minutes};
}
function schedule(text,t,date){
  day(date);
  const lines=text.split('\n'),raw=t.raw.replace(/\r$/,''),body=lines.map(l=>l.replace(/\r$/,''));
  if(t.rec||raw.includes('🔁')||!/^\s*- \[ \] /.test(raw)||body[t.line]!==raw||body.indexOf(raw)!==body.lastIndexOf(raw))throw Error('Changed or ambiguous task. Refresh before scheduling.');
  let yaml=/^\uFEFF?---\s*$/.test(body[0]),fence='';
  for(let i=0;i<t.line;i++){
    if(yaml){if(i&&/^(---|\.\.\.)\s*$/.test(body[i]))yaml=false;continue}
    const mark=body[i].match(/^\s*(`{3,}|~{3,})(.*)$/);
    if(!mark)continue;
    if(!fence)fence=mark[1];
    else if(mark[1].startsWith(fence)&&/^ {0,3}[`~]/.test(mark[0])&&!mark[2].trim())fence='';
  }
  if(yaml||fence||/[`]|<!--|%%/.test(raw)||raw.split('⏳').length>2||raw.split('📅').length>2)throw Error('Ambiguous Markdown. Edit in source.');
  const marker=raw.includes('⏳')?'⏳':'📅',prefix=raw.slice(0,raw.indexOf(marker));
  if(!/[ \t]$/.test(prefix)||prefix.lastIndexOf('[')>prefix.lastIndexOf(']')||prefix.lastIndexOf('(')>prefix.lastIndexOf(')')||!/^([📅⏳])[ \t]*\d{4}-\d\d-\d\d(?=\s|$)/u.test(raw.slice(prefix.length)))throw Error('Ambiguous date. Edit in source.');
  const re=/⏳[ \t]*\d{4}-\d\d-\d\d(?!\d)/u;
  if(raw.includes('⏳')&&!re.test(raw)||!raw.includes('⏳')&&!raw.includes('📅'))throw Error('Check dates in source.');
  lines[t.line]=raw.includes('⏳')?lines[t.line].replace(re,'⏳ '+date):lines[t.line].replace('📅',`⏳ ${date} 📅`);
  return lines.join('\n');
}
// One immutable source string per indexed task file, not one copy per row.
const sources=new WeakMap();
function revision(path,text){
  const base={path};sources.set(base,text);return base;
}
function changeLine(vault,t,text,transform){
  const {file,line,sourceRevision:base}=t,raw=t.raw.replace(/\r$/,'');
  const conflict=()=>{throw Error('Source changed or ambiguous. Refresh before editing.')};
  if(vault.getAbstractFileByPath(file.path)!==file||base&&base.path!==file.path)throw Error('Task source moved or replaced.');
  const lines=text.split('\n'),body=lines.map(l=>l.replace(/\r$/,''));
  if(!Number.isInteger(line)||body[line]!==raw||body.indexOf(raw)!==body.lastIndexOf(raw))conflict();
  if(base&&sources.get(base)!==text){
    const original=sources.get(base)?.split(/\r?\n/);
    // Only plain prose substitutions below this row are independent. Never rebase across structural edits.
    const prose=s=>/^[\p{L}][\p{L}\p{M} ,.]*$/u.test(s);
    if(!original||original.length!==body.length||original.some((s,i)=>s!==body[i]&&(i<=line||!prose(s)||!prose(body[i]))))conflict();
  }
  let yaml=/^\uFEFF?---\s*$/.test(body[0]),fence='',comment='';
  for(let i=0;i<line;i++){
    const s=body[i];
    if(yaml){if(i&&/^(---|\.\.\.)\s*$/.test(s))yaml=false;continue}
    const mark=s.match(/^\s*(`{3,}|~{3,})(.*)$/);
    if(fence){if(mark&&mark[1].startsWith(fence)&&/^ {0,3}[`~]/.test(mark[0])&&!mark[2].trim())fence='';continue}
    if(!comment&&mark){fence=mark[1];continue}
    for(const token of s.match(/<!--|-->|%%/g)||[]){
      if(token===comment)comment='';else if(!comment)comment=token==='<!--'?'-->':token==='%%'?'%%':'';
    }
  }
  if(yaml||fence||comment)conflict();
  const next=transform(raw);
  if(next===null)lines.splice(line,1);
  else {
    const cr=lines[line].endsWith('\r')?'\r':'';
    const eol=cr||line===lines.length-1&&lines[line-1]?.endsWith('\r')?'\r\n':'\n';
    lines[line]=next.replace(/\r$/,'').replace(/\r?\n/g,eol)+cr;
  }
  return lines.join('\n');
}
async function saveSchedule(vault,t,date,store){
  const base=t.sourceRevision;
  const check=()=>{if(!base||t.file.path!==base.path||vault.getAbstractFileByPath(base.path)!==t.file)throw Error('Task source moved or replaced. Reopen planner.')};
  check();
  await (store?store.change.bind(store):vault.process.bind(vault))(t.file,text=>{
    check();
    return changeLine(vault,t,text,raw=>schedule(raw,{...t,raw,line:0},date));
  });
}
function term(rows,scale,target){
  const valid=n=>Number.isFinite(n)&&n>=0&&n<=scale;
  if(!Number.isFinite(scale)||scale<=0||scale>100||target!==null&&!valid(target))throw Error('Enter maximum grade points (up to 100) and a target within that scale.');
  const ids=new Set();let credits=0,earned=0,remaining=0,missing=0;
  for(const row of rows){
    if(!row.id||ids.has(row.id))throw Error('Duplicate or missing course.');
    ids.add(row.id);
    if(!Number.isFinite(row.credits)||row.credits<=0||row.credits>1000)throw Error('Enter positive credits for each selected course.');
    credits+=row.credits;
    if(row.grade===null){missing++;remaining+=row.credits}
    else if(valid(row.grade))earned+=row.grade*row.credits;
    else throw Error('Course points outside scale.');
  }
  if(!credits)throw Error('Choose at least one course.');
  const low=earned/credits,high=(earned+remaining*scale)/credits;
  return {gpa:missing?null:low,low,high,missing,needed:remaining&&target!==null?(target*credits-earned)/remaining:null};
}
function dialog(view,title,cls){
  const {Modal}=require('obsidian'),m=new Modal(view.app);
  m.modalEl.addClass('su-dialog',cls);m.titleEl.setText(title);
  const root=m.contentEl.createDiv('su-form');
  const field=(parent,text,type,value='')=>{
    const label=parent.createEl('label',{text}),input=label.createEl('input',{attr:{type,'aria-label':text}});
    if(type==='number')input.step='any';
    input.value=value;return input;
  };
  const visible=file=>{
    const cache=file&&view.app.metadataCache.getFileCache(file),fm=cache?.frontmatter;
    return cache&&!fm?.private&&String(fm?.visibility).trim().toLowerCase()!=='private'&&!/^_inbox\//i.test(file.path);
  };
  return {m,root,field,visible};
}
function skipOnce(vault,t,text,date,next){
  const marker=t.due?'📅':'⏳';
  return changeLine(vault,t,text,raw=>{
    const {mask,outside}=require('./textsafe.cjs'),shown=mask(raw);
    if(shown.split(marker).length!==2||!shown.includes(marker+' '+date)||!t.sourceRevision||sources.get(t.sourceRevision)!==text)throw Error('Ambiguous repeat. Refresh or edit in source.');
    return outside(raw,RegExp(marker+' '+date),marker+' '+next)+'\n'+(t.indent||'')+'  - Skipped · '+date+' → '+next;
  });
}
function anchor(text,t){
 const date=t.due||t.sched;let from=date;
 for(const s of text.split(/\r?\n/).slice(t.line+1)){
  const m=/^\s+- Moved · (\d{4}-\d\d-\d\d) → (\d{4}-\d\d-\d\d)$/.exec(s);
  if(!m||m[2]!==from)break;from=day(m[1]);
 }
 return from;
}
function exception(vault,t,text,move,restore=false){
  const date=day(t.due||t.sched),marker=t.due?'📅':'⏳',{linesOf,rejoin}=require('./textsafe.cjs');
  if(!t.sourceRevision||sources.get(t.sourceRevision)!==text||t.due&&t.sched||t.checked)throw Error('Source changed. Reopen planner.');
  const rows=linesOf(text),note=rows[t.line+1]||'';
  if(restore){
    const match=/^\s+- (Skipped|Moved) · (\d{4}-\d\d-\d\d) → (\d{4}-\d\d-\d\d)$/.exec(note);
    if(!match||match[3]!==date)throw Error('Occurrence changed.');
    if(require('./textsafe.cjs').mask(rows[t.line]).split(marker).length!==2)throw Error('Check date in source.');
    const back=changeLine(vault,t,text,raw=>require('./textsafe.cjs').outside(raw,RegExp(marker+' '+date),marker+' '+day(match[2]))),reverted=linesOf(back);
    if(reverted[t.line]===rows[t.line])throw Error('Check date in source.');
    reverted.splice(t.line+1,1);return rejoin(back,reverted);
  }
  if(move===date)throw Error('Choose a different date.');
  const next=day(require('./recur.cjs').nextDate(t.rec,anchor(text,t)));
  if(next<=date||move&&day(move)>=next)throw Error('Move before the next occurrence.');
  const made=skipOnce(vault,t,text,date,move||next);
  return rejoin(made,linesOf(made).map((s,i)=>move&&i===t.line+1?s.replace('Skipped ·','Moved ·'):s));
}
function planner(view){
  const {m,root,field,visible}=dialog(view,'Plan this week','su-week'),S=view.S,today=S.today();
  const saved=view.plugin.cfg.weekBudget;
  const cap=field(root,'Available minutes through Sunday','number',saved?.date===today?saved.minutes:'');
  const help=root.createEl('details');help.createEl('summary',{text:'How estimates and conflicts work'});
  help.createDiv({cls:'su-hint',text:'Enter task time after meetings. Estimates use [minutes:: 30] on the scheduled day, otherwise the deadline. Missing durations check only the start minute. Repeats show the indexed occurrence. Earlier work is not automatically moved.'});
  const save=root.createEl('button',{text:'Remember for today'}),status=root.createDiv({attr:{role:'status'}}),list=root.createDiv('su-form');
  let busy=false;
  function draw(){
    list.empty();status.empty();
    try{
      const r=week(S.data.tasks.filter(t=>visible(t.file)),today,null,date=>S.eventsOn(date).filter(e=>visible(e.file)));
      cap.oninput=()=>{
        const n=cap.valueAsNumber;
        if(cap.validity.badInput||cap.value!==''&&(!Number.isInteger(n)||n<0||n>10080))return status.setText('Enter 0–10080 whole minutes.');
        const balance=n-r.minutes;
        status.setText(`${today} → ${r.end} · ${r.minutes} min estimated · ${r.unknown} unknown · ${cap.value===''?'capacity unset':balance<0?`${-balance} min over`:`${balance} min left before unknowns`}`);
      };
      cap.oninput();
      if(r.invalid.length)list.createDiv({text:`${r.invalid.length} invalid dates excluded. Check source.`});
      if(r.invalidTimes)list.createDiv({text:`${r.invalidTimes} invalid times or ranges. Check source.`});
      for(const day of r.days)list.createDiv({cls:'su-day-load',text:`${day.date} · ${day.minutes} min · ${day.unknown} unknown · ${day.conflicts} tasks in conflict`});
      const lines=new Map();
      const exceptions=S.data.tasks.filter(t=>{
        if(!t.rec||t.checked||!visible(t.file))return false;
        if(!lines.has(t.sourceRevision))lines.set(t.sourceRevision,sources.get(t.sourceRevision)?.split(/\r?\n/)||[]);
        return /^\s+- (Skipped|Moved) · /.test(lines.get(t.sourceRevision)[t.line+1]||'');
      });
      for(const t of exceptions){
        const restore=list.createEl('button',{text:`Restore last exception · ${t.text} · ${t.due||t.sched}`});
        restore.onclick=async()=>{try{
          if(!visible(t.file)||S.tasksApi())throw Error('Edit in source.');
          await S.change(t.file,text=>exception(view.app.vault,t,text,null,true));S.dirty=true;await S.load();draw();
        }catch(e){status.setText(e.message)}};
      }
      const shown=new Set();
      const conflicts=r.rows.filter(x=>x.conflict||x.afterDue);
      for(const [title,items] of [['Check timing',conflicts],['This week',r.rows],['Past schedule or deadline',r.overdue]]){
        const remaining=items.filter(x=>!shown.has(x));
        if(!remaining.length)continue;
        for(const item of remaining)shown.add(item);
        list.createEl('h3',{text:`${title} · ${remaining.length}`});
        const section=list.createDiv('su-form');let cursor=0;
        const more=list.createEl('button',{cls:'su-week-more'});
        more.onclick=()=>{
          const batch=remaining.slice(cursor,cursor+30);cursor+=batch.length;
          if(cursor===remaining.length)more.remove();else more.setText(`Show more · ${remaining.length-cursor} left`);
          for(const item of batch)renderRow(section,item);
        };
        more.click();
      }
      if(!shown.size)list.createDiv({cls:'su-hint',text:'No dated work through Sunday.'});
      function renderRow(section,item){
          const {t,path,estimate,date}=item;
          const row=section.createDiv('su-week-row');
          if(item.conflict)row.createDiv({cls:'su-error',text:`${t.at} · ${item.eventConflict?'Calendar overlap':'Task overlap'}`});
          if(item.afterDue)row.createDiv({cls:'su-error',text:'Scheduled after deadline'});
          row.createDiv({text:t.text});row.createDiv({cls:'su-hint',text:`${path} · ${estimate??'?'} min${t.due?' · due '+t.due:''}${t.sched?' · scheduled '+t.sched:''}`});
          if(t.rec){
            row.createDiv({text:`Repeats: ${t.rec}`});
            if(t.due&&t.sched||S.tasksApi()){row.createDiv({text:'Edit series in source'});return}
            const skip=row.createEl('button',{text:'Skip once',cls:'su-skip'});
            const target=field(row,'Move once · '+t.text,'date',date),move=row.createEl('button',{text:'Move once'});
            skip.onclick=move.onclick=async event=>{
              const to=event.currentTarget===move?target.value:null;
              if(busy)return;busy=skip.disabled=true;
              try{
                const next=require('./recur.cjs').nextDate(t.rec,anchor(sources.get(t.sourceRevision),t));
                if(!next||day(next)<=date||S.today()!==today||!visible(t.file))throw Error('Check the source, date and repeat rule.');
                if(to!==null&&(!to||to<today))throw Error('Choose today or later.');
                if(!window.confirm(to?`Move ${date} to ${to} only?`:`Skip ${date} and advance to ${next}?`))return;
                await S.change(t.file,text=>exception(view.app.vault,t,text,to));
                S.dirty=true;await S.load();draw();status.prepend(to?`Moved to ${to}. `:`Skipped ${date}. Next ${next}. `);
              }catch(e){status.setText(e.message)}finally{busy=skip.disabled=false}
            };return;
          }
          const input=field(row,'Schedule · '+t.text,'date',date),button=row.createEl('button',{text:'Set schedule',cls:'su-schedule'});
          input.min=today;
          button.onclick=async()=>{
            if(busy)return;busy=true;button.disabled=true;
            try{
              if(S.today()!==today||!visible(t.file))throw Error('Source or day changed. Reopen planner.');
              if(!input.value||input.value<today)throw Error('Choose today or later.');
              await saveSchedule(view.app.vault,t,input.value,S);
              S.dirty=true;await S.load();draw();status.prepend('Scheduled. Deadline unchanged. ');
            }catch(e){S.dirty=true;status.setText(e.message)}finally{busy=false;button.disabled=false}
          };
      }
    }catch(e){status.setText(e.message)}
  }
  save.onclick=async()=>{
    if(busy)return;
    const cfg=view.plugin.cfg,old=cfg.weekBudget;
    try{
      if(!cap.value||S.today()!==today)throw Error('Enter today’s remaining minutes.');
      week([],today,cap.valueAsNumber);busy=true;
      cfg.weekBudget={date:today,minutes:cap.valueAsNumber};await view.plugin.saveSettings();draw();status.prepend('Saved. ');
    }catch(e){cfg.weekBudget=old;status.setText(e.message)}finally{busy=false}
  };
  draw();m.open();
}
function period(kind,date){
  const start=new Date(day(date));
  if(start.getUTCFullYear()<1001||start.getUTCFullYear()>9998)throw Error('Date outside review range.');
  if(kind==='Week')start.setUTCDate(start.getUTCDate()-(start.getUTCDay()+6)%7);
  else if(kind==='Month')start.setUTCDate(1);
  else if(kind==='Quarter')start.setUTCMonth(Math.floor(start.getUTCMonth()/3)*3,1);
  else if(kind==='Year')start.setUTCMonth(0,1);
  else throw Error('Choose a review period.');
  const end=new Date(start);
  if(kind==='Week')end.setUTCDate(end.getUTCDate()+6);
  else end.setUTCMonth(end.getUTCMonth()+({Month:1,Quarter:3,Year:12})[kind],0);
  return [start.toISOString().slice(0,10),end.toISOString().slice(0,10),1+(end-start)/86400000];
}
function coverage(data,kind,date,today,visible){
  const [start,end,length]=period(kind,date);
  if(start>day(today))throw Error('Choose a period that has started.');
  const elapsed=Math.min(length,1+(Date.parse(today)-Date.parse(start))/86400000);
  let recorded=0,reviewed=0;
  for(const [key,d] of Object.entries(data.days)){
    if(key<start||key>end||key>today||!visible(d.file))continue;
    day(key);recorded++;if(d.reviews?.some(x=>x.trim()))reviewed++;
  }
  return {start,end,elapsed,recorded,reviewed};
}
function review(view){
  const {m,root,field,visible}=dialog(view,'Review period','su-cycle'),S=view.S;
  const label=root.createEl('label',{text:'Period'}),kind=label.createEl('select',{attr:{'aria-label':'Period'}});
  for(const text of ['Week','Month','Quarter','Year'])kind.createEl('option',{text});
  const date=field(root,'Date in period','date',S.today()),summary=root.createDiv({attr:{role:'status'}});
  const notes=root.createEl('textarea',{attr:{rows:5,'aria-label':'Reflection',placeholder:'What changed? What needs attention next?'}});
  const save=root.createEl('button',{text:'Save new reflection'}),status=root.createDiv({attr:{role:'status'}});
  function preview(){
    const r=coverage(S.data,kind.value,date.value,S.today(),visible);
    const title=`${kind.value} review · ${r.start} → ${r.end}`;
    const text=`${r.elapsed} days elapsed · ${r.recorded} visible daily notes · ${r.reviewed} days reviewed · ${r.elapsed-r.recorded} without visible notes. Missing evidence is ungraded.`;
    const missing=[],open=[];
    for(let i=0;i<r.elapsed;i++){
      const key=new Date(Date.parse(r.start)+i*86400000).toISOString().slice(0,10),d=S.data.days[key];
      if(!d||!visible(d.file))missing.push(key);else if(!d.reviews?.some(x=>x.trim()))open.push(key);
    }
    summary.setText(title+' · '+text);
    for(const [label,dates] of [['Missing or hidden',missing],['Started without review',open]])if(dates.length){const details=summary.createEl('details');details.createEl('summary',{text:label+' · '+dates.length});details.createDiv({text:dates.join(', ')})}
    return {title,text,start:r.start};
  }
  kind.onchange=date.oninput=()=>{status.empty();try{preview()}catch(e){summary.setText(e.message)}};
  save.onclick=async()=>{
    if(save.disabled)return;
    const body=notes.value.trim();if(!body)return status.setText('Write a reflection first.');
    const before=summary.textContent;
    save.disabled=notes.disabled=kind.disabled=date.disabled=true;
    try{
      S.dirty=true;await S.load();const {title,text,start}=preview();
      if(summary.textContent!==before)throw Error('Coverage changed. Check the updated counts before saving.');
      const f=await S.createNote(S.P.reflect,`${start} ${kind.value} review`,`# ${title}\n\n${text}\n\n${body}\n`);
      notes.value='';status.setText('Saved '+f.path);
    }catch(e){status.setText(e.message)}finally{save.disabled=notes.disabled=kind.disabled=date.disabled=false}
  };
  kind.onchange();m.open();
}
function termText({name,scale,target,rows}){
  if(!name.trim()||/[\r\n<>\[\]]|%%/.test(name))throw Error('Use a plain term name.');
  for(const {id} of rows)if(!id.endsWith('.md')||/[\r\n#|<>\[\]\\^]|%%/.test(id)||id.split('/').some(x=>!x||x==='.'||x==='..'))throw Error('Course path cannot be linked safely.');
  const r=term(rows,scale,target),eps=Number.EPSILON*Math.max(1,scale)*rows.length*4;
  const summary=r.missing?`${r.missing} pending · possible ${r.low.toFixed(3)}–${r.high.toFixed(3)}`:`GPA ${r.gpa.toFixed(3)}`;
  const outcome=target===null?'':target>r.high+eps?' · target unreachable':target<=r.low+eps?' · target secured':` · need ${r.needed.toFixed(3)} weighted average on remaining credits`;
  return [`# ${name.trim()}`,`Scale: 0–${scale} · Target: ${target??'not set'}`,summary+outcome,...rows.map(r=>`- [[${r.id.slice(0,-3)}]] · ${r.credits} credits · ${r.grade??'pending'}`)].join('\n\n')+'\n';
}
function readTerm(text){
  const [heading,policy,,...items]=text.trimEnd().replaceAll('\r\n','\n').split('\n\n');
  const limit=policy?.match(/^Scale: 0–(\S+) · Target: (.+)$/);
  if(!heading.startsWith('# ')||!limit)throw Error('Unrecognized semester format.');
  const data={name:heading.slice(2),scale:Number(limit[1]),target:limit[2]==='not set'?null:Number(limit[2]),rows:items.map(line=>{
    const match=line.match(/^- \[\[(.+)\]\] · (\S+) credits · (\S+)$/);
    if(!match)throw Error('Unrecognized course row.');
    return {id:match[1]+'.md',credits:Number(match[2]),grade:match[3]==='pending'?null:Number(match[3])};
  })};
  if(termText(data).trimEnd()!==text.trimEnd().replaceAll('\r\n','\n'))throw Error('Snapshot changed or unsupported. Check the original note.');
  return data;
}
function semester(view,course){
  const {m,root,field,visible}=dialog(view,'Semester · credit-weighted GPA','su-term');
  root.createDiv({cls:'su-hint',text:'Choose courses on one points scale. Enter official points, not percentages. Blank means pending. Saving creates a new Journal reflection.'});
  const name=field(root,'Term name','text'),scale=field(root,'Maximum grade points','number'),target=field(root,'Target GPA (optional)','number');
  const result=root.createDiv({attr:{role:'status'}}),rows=[];
  for(const c of Object.values(view.S.data.courses).filter(c=>visible(c.file))){
    const box=root.createEl('fieldset'),on=field(box,c.name,'checkbox');on.checked=c===course||c.file===course?.file;
    const credits=field(box,c.name+' · credits','number'),grade=field(box,c.name+' · points','number');
    rows.push({on,credits,grade,file:c.file,id:c.file.path});
  }
  const save=root.createEl('button',{text:'Save semester snapshot',cls:'su-save-term'}),notice=root.createDiv({attr:{role:'status'}});
  const num=i=>i.validity.badInput?NaN:i.value===''?null:i.valueAsNumber;
  function compute(){
    const selected=rows.filter(r=>r.on.checked).map(r=>{
      if(!visible(r.file)||r.file.path!==r.id||view.S.file(r.id)!==r.file)throw Error('Course changed. Reopen semester.');
      return {id:r.id,credits:num(r.credits),grade:num(r.grade)};
    });
    const text=termText({name:name.value.trim()||'Semester',scale:num(scale),target:num(target),rows:selected});
    result.setText(text.split('\n\n')[2]);return text;
  }
  root.oninput=()=>{notice.empty();try{compute()}catch(e){result.setText(e.message)}};
  save.onclick=async()=>{
    if(save.disabled)return;save.disabled=true;
    try{
      if(!name.value.trim())throw Error('Name the term first.');
      const body=compute(),f=await view.S.createNote(view.S.P.reflect,'Semester '+crypto.randomUUID(),body);
      notice.setText('Saved '+f.path);
    }catch(e){notice.setText(e.message)}finally{save.disabled=false}
  };
  const history=view.S.file(view.S.P.reflect)?.children?.filter(f=>f.extension==='md'&&f.basename.startsWith('Semester ')&&visible(f))||[];
  if(history.length){
    const choice=root.createEl('select',{attr:{'aria-label':'Previous semester snapshot'}});
    for(const f of history.sort((a,b)=>b.stat.mtime-a.stat.mtime))choice.createEl('option',{text:new Date(f.stat.mtime).toLocaleString()+' · '+f.basename,attr:{value:f.path}});
    const load=root.createEl('button',{cls:'su-load-term',text:'Start from snapshot · replaces form only'});
    load.onclick=async()=>{
      if(load.disabled||save.disabled)return;
      const id=choice.value,f=history.find(x=>x.path===id);
      const controls=[...root.querySelectorAll('input,select,button')];controls.forEach(el=>el.disabled=true);
      try{
        if(!visible(f)||view.S.file(id)!==f)throw Error('Snapshot unavailable.');
        const data=readTerm(await view.app.vault.read(f));
        if(!visible(f)||view.S.file(id)!==f||data.rows.some(x=>!rows.some(r=>r.id===x.id&&visible(r.file)&&view.S.file(r.id)===r.file)))throw Error('Snapshot or course unavailable.');
        name.value=data.name;scale.value=data.scale;target.value=data.target??'';
        for(const row of rows){const item=data.rows.find(x=>x.id===row.id);row.on.checked=!!item;row.credits.value=item?.credits??'';row.grade.value=item?.grade??''}
        root.oninput();notice.setText('Loaded. Saving creates a new snapshot.');
      }catch(e){notice.setText(e.message)}finally{controls.forEach(el=>el.disabled=false)}
    };
  }
  root.oninput();m.open();
}
const validPhase=name=>/^[\p{L}\p{N}][\p{L}\p{M}\p{N} .&()+/–—_-]{0,59}$/u.test(name);
function phaseLabel(body){
  const match=/^\[phase:: ([^\]]+)\] (.+)$/u.exec(body);
  if(match&&validPhase(match[1])&&match[1]===match[1].trim()&&!/^\[phase::/i.test(match[2]))return {name:match[1],body:match[2]};
  return {name:'',body,invalid:/^\[phase::/i.test(body)};
}
function checkMilestone(vault,m,src){
  if(!m.sourceRevision||sources.get(m.sourceRevision)!==src)throw Error('Project changed. Refresh and try again.');
  if(!m.raw.startsWith('- [ ] '))throw Error('Reopen the milestone before editing.');
  changeLine(vault,m,src,raw=>raw);
}
function assignPhase(vault,m,src,value,due){
  checkMilestone(vault,m,src);
  const label=phaseLabel(m.raw.slice(6)),name=value.trim();
  if(label.invalid)throw Error('Check the phase prefix in the note.');
  if(name&&!validPhase(name))throw Error('Use a short phase name starting with a letter or digit (60 characters maximum).');
  let body=label.body;
  if(due!==undefined&&due!==(m.due||'')){
    if(due)day(due);
    if(m.due)day(m.due);
    const date=/ 📅[ \t]*\d{4}-\d\d-\d\d(?=\s|$)/u,head=body.split('📅')[0];
    if(/🔁|`|<!--|%%/u.test(body)||body.split('📅').length!==(m.due?2:1)||
       (m.due&&!date.test(body))||head.lastIndexOf('[')>head.lastIndexOf(']')||head.lastIndexOf('(')>head.lastIndexOf(')'))throw Error('Ambiguous date. Edit in source.');
    const stamp=due?' 📅 '+due:'';
    body=m.due?body.replace(date,stamp):body.replace(/(?=\s+\^[\w-]+\s*$|\s*$)/,stamp);
  }
  const next=`- [ ] ${name?`[phase:: ${name}] `:''}${body}`;
  if(next!==m.raw&&src.split(/\r?\n/).includes(next))throw Error('Another milestone already has that line.');
  return changeLine(vault,m,src,()=>next);
}
function phases(milestones,today){
  const named=new Map(),other={name:'',rows:[],done:0};
  let late=0,invalid=0;
  for(const m of milestones){
    const name=m.phase;
    if(name&&!named.has(name))named.set(name,{name,rows:[],done:0});
    const group=name?named.get(name):other;
    group.rows.push(m);
    if(m.checked)group.done++;
    else if(m.due){try{if(day(m.due)<today)late++}catch{invalid++}}
  }
  const groups=[...named.values()],current=groups.find(g=>g.done<g.rows.length)?.name??null;
  if(other.rows.length)groups.push(other);
  return {groups,current,late,invalid};
}
module.exports={checkMilestone,phaseLabel,assignPhase,phases,anchor,exception,skipOnce,week,schedule,revision,saveSchedule,term,planner,semester,changeLine,period,coverage,review,termText,readTerm};
