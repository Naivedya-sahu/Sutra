'use strict';
// Sheets: Markdown notes with runnable code cells. Plain Node, no Obsidian imports.
const fs=require('fs'),path=require('path'),dev=require('./devcore.cjs');
const LANG={python:'py',py:'py',c:'c',cpp:'cpp','c++':'cpp',js:'js',javascript:'js',spice:'cir',bash:'sh',sh:'sh'};
/* A cell is a closed fence whose info string is only a language. "```python example" is shown, never run. */
function cells(text){
 const L=text.split('\n'),out=[];
 for(let i=0;i<L.length;i++){
  const m=L[i].match(/^(`{3,}|~{3,})\s*(.*?)\s*$/);if(!m)continue;
  const end=L.findIndex((s,j)=>j>i&&s.trimEnd().length>=m[1].length&&s.trimEnd()===m[1][0].repeat(s.trimEnd().length));
  if(end<0)break;
  const kind=Object.hasOwn(LANG,m[2].toLowerCase())?LANG[m[2].toLowerCase()]:null;
  if(kind)out.push({kind,line:i+1,end:end+1,code:L.slice(i+1,end).join('\n')});
  i=end;
 }
 return out;
}
const runnable=text=>cells(text).some(c=>c.code.trim());
/* Cells share one Python process. Blank padding makes every traceback line equal the sheet line. */
const PY=String.raw`import ast,json,os,sys,traceback
job=json.load(open(sys.argv[1],encoding="utf-8"))
sys.stderr=sys.stdout
sys.path[:0]=[os.path.dirname(job["sheet"]),job["root"]]
space={"__name__":"__main__","__file__":job["sheet"]}
def figures(n):
    plt=sys.modules.get("matplotlib.pyplot")
    if plt:
        for k,f in enumerate(plt.get_fignums()):
            plt.figure(f).savefig(os.path.join(job["out"],"cell-%d-%d.png"%(n,k)),dpi=130,bbox_inches="tight")
        plt.close("all")
for n,line,code in job["cells"]:
    print("\n"+job["mark"]+str(n),flush=True)
    try:
        tree=ast.parse("\n"*line+code,job["sheet"])
        last=ast.Expression(tree.body.pop().value) if tree.body and isinstance(tree.body[-1],ast.Expr) else None
        exec(compile(tree,job["sheet"],"exec"),space)
        value=eval(compile(last,job["sheet"],"eval"),space) if last else None
        if value is not None: print(value)
        figures(n)
    except SystemExit as e:
        if e.code: sys.exit(e.code)
    except BaseException as e:
        tb=e.__traceback__
        while tb and tb.tb_frame.f_code.co_filename!=job["sheet"]: tb=tb.tb_next
        print("".join(traceback.format_exception(type(e),e,tb)),flush=True)
        sys.exit(1)
`;
/* A new folder for every run: nothing already there is overwritten and no link in the way is followed.
   shortcut: old runs are never deleted; add a button to clear them when they take real space. */
function runFolder(root){
 const rel=dev.BUILD+'/sheet',base=dev.resolve(root,rel);fs.mkdirSync(base,{recursive:true});
 return fs.mkdtempSync(path.join(base,`run-${Date.now()}-`));
}
/* Runs a sheet. onCell(n, {log, state}) fires as output arrives. A failed cell stops the cells after it. */
function run(root,rel,text,{onCell=()=>{},onStuck=()=>{},find=dev.finder(root)}={}){
 const list=cells(text),dir=runFolder(root),at0=path.relative(root,dir).split(path.sep).join('/'),sheet=path.join(root,rel),mark='\x1ecell:'+require('crypto').randomBytes(6).toString('hex')+':';
 const out=list.map(()=>({log:'',state:'wait',made:[],found:[]}));let job=null,ended='';const t0=Date.now(),stuck=()=>{ended='';onStuck()};
 const tell=n=>onCell(n,out[n]);
 // shortcut: Python cells run first as one program, then the other cells in order; interleave when a Python cell must read a later C cell's output
 const python=list.map((c,n)=>({...c,n})).filter(c=>c.kind==='py'&&c.code.trim()),rest=list.map((c,n)=>({...c,n})).filter(c=>c.kind!=='py'&&c.code.trim());
 const done=(async()=>{
  let bad=false;
  if(python.length){
   const bin=find.tool('python');if(!bin)return {missing:'python',cells:out};
   const file=path.join(dir,'job.json'),script=path.join(dir,'run.py');fs.writeFileSync(script,PY);
   fs.writeFileSync(file,JSON.stringify({sheet,root,out:dir,mark,cells:python.map(c=>[c.n,c.line,c.code])}));
   let at=-1,held='';
   const feed=(s,last)=>{
    held+=s;const parts=held.split('\n');held=last?'':parts.pop();
    for(const l of parts){if(l.startsWith(mark)){if(at>=0){out[at].state='good';out[at].log=out[at].log.replace(/\n$/,'');tell(at)}at=+l.slice(mark.length);out[at].state='run'}else if(at>=0)out[at].log+=l+'\n'}
    if(at>=0)tell(at);
   };
   job=dev.start(root,[[bin,['-u',script,file]]],{onStuck:stuck,onData:s=>feed(s,false)});
   const r=await job.done;feed('',true);bad=r.code!==0||!!r.ended;if(at<0&&bad)at=python[0].n,out[at].log=r.log;
   if(at>=0)out[at].state=bad?r.ended?'warn':'bad':'good';
   for(const c of python)out[c.n].made=fs.readdirSync(dir).filter(f=>f.startsWith(`cell-${c.n}-`)).sort().map(f=>`${at0}/${f}`);
   if(at>=0){out[at].found=dev.problems(out[at].log,root);out[at].fix=dev.missingPackage(out[at].log,root,bin,dev.list(root).files)}
   for(const c of python)tell(c.n);
  }
  for(const c of rest){
   if(bad||ended)break;const o=out[c.n],spice=c.kind==='cir',file=`${at0}/cell-${c.n}.${c.kind==='js'?'cjs':c.kind}`;
   const source=spice?c.code:'\n'.repeat(c.line)+c.code;fs.writeFileSync(path.join(root,file),source+'\n');
   const plan=dev.recipe(root,file,source,{find});if(plan.missing)return {missing:plan.missing,cells:out};
   if(c.kind==='c'||c.kind==='cpp')plan.steps[0][1].unshift('-I',root,'-I',path.dirname(sheet));
   o.state='run';tell(c.n);job=dev.start(root,plan.steps,{onStuck:stuck,onData:s=>{o.log+=s;tell(c.n)}});
   const r=await job.done;o.log=r.log;o.numbers=spice?dev.numbers('spice',r.log):[];
   const from=path.join(root,file),named=[from,from.split(path.sep).join('/')].reduce((s,f)=>s.replaceAll(f,sheet),r.log);if(!spice)o.log=named;
   o.found=dev.problems(named,root,root,spice?{file:rel,text:source}:null).map(p=>spice?{...p,line:p.line+c.line}:p);
   const v=dev.verdict(plan.kind,r);o.state=v.state;bad=v.state==='bad'||!!r.ended;tell(c.n);
  }
  const state=ended?'warn':out.some(o=>o.state==='bad')?'bad':out.some(o=>o.state==='warn')?'warn':'good',ok=out.filter(o=>o.state==='good').length,want=python.length+rest.length;
  return {cells:out,ended,ms:Date.now()-t0,state,text:ended?'stopped':state==='good'?`${ok} cell${ok===1?'':'s'} finished`:`${ok} of ${want} cells finished`};
 })();
 return {done,stop:()=>{ended='stopped';job?.stop()}};
}
/* One automatic entry per file, outcome and day. Later runs update it and count up, so live runs cannot flood the note. */
const written=new Set(); // note + row this session wrote; a row that reads differently was edited by hand and stays
function record(note,{file,state,finding,revision,now,place=''}){
 const {fenceInside,linesOf,rejoin}=require('./textsafe.cjs'),L=linesOf(note),head='## Engineering log',clean=s=>String(s).replace(/\s+/g,' ').replaceAll('•','·').trim();
 // program output must not become links, embeds, tags or comments in the note
 const literal=s=>s.replace(/[\\[<`$*]|[~=](?=[~=])|%(?=%)|#(?=[\p{L}\d_/-])/gu,'\\$&');
 const shown=fenceInside(L);
 let i=L.findIndex((s,j)=>s===head&&!shown[j]);if(i<0){while(L.length&&!L.at(-1).trim())L.pop();L.push('',head,'');i=L.length-2}
 const outcome={good:'Finished',warn:'Needs a look',bad:'Failed'}[state],key=`Artifact: ${clean(file)} • Result: ${outcome} • `;
 let end=L.findIndex((s,j)=>j>i&&/^#{1,2} /.test(s));if(end<0)end=L.length;
 // A row that was edited, or has notes indented below it, stays and a new row starts.
 const old=L.findIndex((s,j)=>j>i&&j<end&&!shown[j]&&s.startsWith(`- **Run** · ${now.slice(0,10)} `)&&s.includes(' · '+key)&&written.has(place+'\n'+s)&&!/^\s+\S/.test(L[j+1]||''));
 const count=old<0?1:+(L[old].match(/ • Runs: (\d+)$/)?.[1]||1)+1;if(old>=0)L.splice(old,1);
 const row=`- **Run** · ${now} · ${key}Shown: ${literal(clean(finding).slice(0,300))||'no output'} • Source: ${revision} • Runs: ${count}`;written.add(place+'\n'+row);L.splice(i+1,0,row);
 return rejoin(note,L);
}
/* Snippets in a note: "## name" followed by one fenced block. */
function snippets(text){
 const out=[];let name='';const L=text.replace(/\r/g,'').split('\n');
 for(let i=0;i<L.length;i++){
  const h=L[i].match(/^##\s+(.+)/);if(h){name=h[1].trim();continue}
  const f=L[i].match(/^(`{3,})(\S*)/);if(!f)continue;
  const end=L.findIndex((s,j)=>j>i&&s.trim()===f[1]);if(end<0)break;
  if(name){out.push({name,kind:LANG[f[2].toLowerCase()]||f[2].toLowerCase(),code:L.slice(i+1,end).join('\n')});name=''}
  i=end;
 }
 return out;
}
function addSnippet(note,name,lang,code){
 const fence='`'.repeat(Math.max(3,...[...code.matchAll(/`+/g)].map(m=>m[0].length+1)));
 if(snippets(note).some(s=>s.name===name))throw Error('A snippet with this name exists: '+name);
 return `${note.replace(/\s*$/,'')}\n\n## ${name}\n${fence}${lang}\n${code.replace(/\n$/,'')}\n${fence}\n`;
}
/* Headings, links and cell code. */
function tokens(text){
 const out=[],starts=[0];for(const l of text.split('\n'))starts.push(starts.at(-1)+l.length+1);
 const list=cells(text),covered=n=>list.some(c=>n>=c.line&&n<=c.end);
 text.split('\n').forEach((s,i)=>{
  if(covered(i+1))return;if(/^#{1,6} /.test(s)){out.push([starts[i],starts[i]+s.length,'heading']);return}
  for(const m of s.matchAll(/\[\[[^\]\n]+\]\]/g))out.push([starts[i]+m.index,starts[i]+m.index+m[0].length,'link']);
 });
 for(const c of list){
  out.push([starts[c.line-1],starts[c.line]-1,'comment']);
  for(const [a,b,k] of dev.tokens(c.kind,c.code))out.push([starts[c.line]+a,starts[c.line]+b,k]);
  out.push([starts[c.end-1],starts[c.end-1]+text.split('\n')[c.end-1].length,'comment']);
 }
 return out.filter(([a,b])=>b>a).sort((x,y)=>x[0]-y[0]);
}
module.exports={LANG,cells,runnable,run,record,snippets,addSnippet,tokens};
