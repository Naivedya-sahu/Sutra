'use strict';
// Files, tools and processes for Devspace. No Obsidian imports, so plain Node can test it.
const fs=require('fs'),path=require('path'),os=require('os'),cp=require('child_process');
const BUILD='.sutra-build',MAX_FILE=1048576,MAX_LOG=400000;
const KINDS={java:'Java',lean:'Lean 4',py:'Python',c:'C',h:'C header',cpp:'C++',cc:'C++',hpp:'C++ header',ino:'Arduino',tex:'LaTeX',sty:'LaTeX',bib:'BibTeX',js:'JavaScript',cjs:'JavaScript',mjs:'JavaScript',
 cir:'SPICE',net:'SPICE',txt:'Text',csv:'CSV',json:'JSON',toml:'TOML',yaml:'YAML',yml:'YAML',ini:'INI',cfg:'Config',mk:'Make',v:'Verilog',sv:'SystemVerilog',m:'MATLAB',rs:'Rust',sh:'Shell',
 conf:'Config',overlay:'Devicetree',dts:'Devicetree',dtsi:'Devicetree',keymap:'Keymap',cmake:'CMake',md:'Markdown'};
// Opened by their own program. A fixed list, so a click can never start an executable.
const APPS={kicad_pro:'KiCad',kicad_sch:'KiCad',kicad_pcb:'KiCad',asc:'LTspice',raw:'LTspice',step:'CAD app',stp:'CAD app',stl:'CAD app','3mf':'slicer',ipynb:'notebook app',xlsx:'spreadsheet app',docx:'document app',mlx:'MATLAB',slx:'MATLAB',fig:'MATLAB',mph:'COMSOL',opj:'Origin',opju:'Origin'};
const MEDIA=/\.(png|jpe?g|gif|svg|pdf|mp4)$/i;
const ext=f=>path.extname(f).slice(1).toLowerCase();
const editable=f=>!!KINDS[ext(f)]||/^(Makefile|CMakeLists\.txt|\.?gitignore|Kconfig(\..+)?)$/i.test(path.basename(f));
const inside=(root,p)=>{const r=path.relative(root,p);return !!r&&r!=='..'&&!r.startsWith('..'+path.sep)&&!path.isAbsolute(r)};

function checkFolder(folder,vault){
 let real;try{real=fs.realpathSync(folder);if(!fs.statSync(real).isDirectory())throw 0}catch{throw Error('Folder not found on this computer: '+folder)}
 const base=fs.realpathSync(vault),home=fs.realpathSync(os.homedir());
 if(real===base||inside(real,base))throw Error('Choose a project folder, not the whole vault or a folder containing it.');
 if(real===home||inside(real,home)||real===path.parse(real).root)throw Error('Choose one project folder, not your home folder or a drive.');
 if(inside(base,real)&&path.relative(base,real).split(path.sep).some(s=>s.startsWith('.')))throw Error('Hidden vault folders cannot be linked.');
 return real;
}
// Note properties travel between devices, so only vault-relative folders are accepted from them.
function fromNote(value,vault){
 if(typeof value!=='string'||!value.trim()||path.isAbsolute(value)||/^[a-z]:|^[\\/]/i.test(value))return null;
 const base=path.resolve(vault),p=path.resolve(base,value);if(!inside(base,p))return null;
 try{return inside(fs.realpathSync(base),fs.realpathSync(p))?p:null}catch{return p} // missing here: the caller reports it
}
function resolve(root,rel){
 const p=path.resolve(root,rel);if(!inside(root,p))throw Error('File is outside the linked folder.');
 let near=p;while(!fs.existsSync(near))near=path.dirname(near);
 const real=fs.realpathSync(near);
 if(real!==root&&!inside(root,real))throw Error('Links that leave the project folder are not opened.');
 return p;
}
function list(root,{hidden=false}={}){
 const out=[];let more=false;
 (function walk(dir,depth){
  let rows;try{rows=fs.readdirSync(path.join(root,dir),{withFileTypes:true})}catch{return}
  if(dir&&rows.some(e=>e.name==='CMakeCache.txt'||e.name==='pyvenv.cfg'))return; // generated trees
  for(const e of rows.sort((a,b)=>a.isDirectory()-b.isDirectory()||a.name.localeCompare(b.name))){
   const rel=dir?dir+'/'+e.name:e.name;
   if(e.isDirectory()){
    if(/^(node_modules|__pycache__|partial_movie_files)$/.test(e.name)||e.name.startsWith('.')&&!(hidden&&e.name===BUILD))continue;
    if(depth<5)walk(rel,depth+1);else more=true;
   }else if(e.isFile()){if(out.length>=500){more=true;return}out.push(rel)}
  }
 })('',0);
 return {files:out,more};
}
function read(root,rel){
 const p=resolve(root,rel);if(fs.statSync(p).size>MAX_FILE)throw Error('Files over 1 MiB are not opened here.');
 let raw;try{raw=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(fs.readFileSync(p))}catch{throw Error('Not a UTF-8 text file.')}
 if(raw.includes('\0'))throw Error('Not a text file.');
 const crlf=(raw.match(/\r\n/g)||[]).length,lf=(raw.match(/\n/g)||[]).length;
 return {raw,text:raw.replace(/\r\n/g,'\n'),eol:crlf?'\r\n':'\n',mixed:(crlf>0&&crlf!==lf)||/\r(?!\n)/.test(raw)};
}
class Conflict extends Error{}
function save(root,rel,text,base,eol='\n'){
 const p=resolve(root,rel),raw=text.replace(/\n/g,eol),check=()=>{if(!fs.existsSync(p)||read(root,rel).raw!==base)throw new Conflict('This file changed on disk.')};
 check();
 if(raw===base)return raw;
 const target=fs.realpathSync(p),tmp=target+'.sutra-tmp';
 try{fs.writeFileSync(tmp,raw,{flag:'wx',mode:fs.statSync(target).mode});check();fs.renameSync(tmp,target)} // again: another editor may have saved while ours was written
 catch(e){if(e.code!=='EEXIST')fs.rmSync(tmp,{force:true});throw e.code==='EEXIST'?Error('Unfinished save found: '+path.basename(tmp)+'. Check and remove it first.'):e}
 return raw;
}
function create(root,rel,text=''){
 rel=rel.trim().replace(/\\/g,'/');
 if(!rel||rel.split('/').some(s=>!s||s.startsWith('.')||/[<>:"|?*\x00-\x1f]|[. ]$/.test(s)))throw Error('Use a simple name such as main.py or src/filter.c.');
 if(!editable(rel))throw Error('Add a supported extension, for example .py, .c, .cpp, .tex, .js or .cir.');
 const p=resolve(root,rel);fs.mkdirSync(path.dirname(p),{recursive:true});
 try{fs.writeFileSync(p,text,{flag:'wx'})}catch(e){throw e.code==='EEXIST'?Error(rel+' already exists.'):e}
 return rel;
}

/* Desktop apps do not inherit the terminal's PATH, on macOS above all. */
let more=[];
const also=dirs=>{more=Array.isArray(dirs)?dirs.filter(d=>typeof d==='string'&&d):[]};
function searchPath(platform=process.platform,env=process.env,home=os.homedir()){
 const extra=platform==='win32'?[(env.CARGO_HOME||home+'\\.cargo')+'\\bin',home+'\\.elan\\bin','C:\\msys64\\ucrt64\\bin','C:\\Program Files\\Git\\bin']
  :['/opt/homebrew/bin','/usr/local/bin','/Library/TeX/texbin',home+'/.local/bin',home+'/.cargo/bin',home+'/.elan/bin','/usr/bin','/bin'];
 const own=(env.PATH||env.Path||'').split(platform==='win32'?';':':').filter(Boolean);
 return [...new Set([...own,...more,...extra])];
}
const TOOLS={
 java:{name:'Java',bins:['java'],mac:'Install JDK 11 or later',win:'Install JDK 11 or later'},
 rust:{name:'Rust',bins:['rustc'],mac:'Install Rust via rustup',win:'Install Rust via rustup'},
 lean:{name:'Lean 4',bins:['lean'],mac:'Select a Lean 4 toolchain in elan',win:'Select a Lean 4 toolchain in elan'},
 matlab:{name:'MATLAB',bins:['matlab'],mac:'Add licensed MATLAB bin to PATH',win:'Add licensed MATLAB bin to PATH'},
 python:{name:'Python',bins:['python3','python'],mac:'brew install python',win:'winget install Python.Python.3.12'},
 cc:{name:'C compiler',bins:['gcc','clang'],mac:'xcode-select --install',win:'winget install BrechtSanders.WinLibs.POSIX.UCRT'},
 cxx:{name:'C++ compiler',bins:['g++','clang++'],mac:'xcode-select --install',win:'winget install BrechtSanders.WinLibs.POSIX.UCRT'},
 tex:{name:'LaTeX',bins:['pdflatex','tectonic'],mac:'brew install --cask basictex',win:'winget install MiKTeX.MiKTeX'},
 node:{name:'Node.js',bins:['node'],mac:'brew install node',win:'winget install OpenJS.NodeJS.LTS'},
 spice:{name:'ngspice',bins:['ngspice_con','ngspice'],mac:'brew install ngspice',win:'Download ngspice, then add its bin folder to PATH'},
 bash:{name:'Bash',bins:['bash'],mac:'brew install bash',win:'winget install Git.Git'},
 manim:{name:'ManimCE',bins:['manim'],mac:'brew install manim',win:'uv tool install manim'}
};
function finder(root,{platform=process.platform,dirs=searchPath(platform),exists=fs.existsSync}={}){
 const win=platform==='win32',p=win?path.win32:path.posix;
 const venv=['.venv','venv'].map(d=>p.join(root||'',d,win?'Scripts':'bin'));
 // Apple's /usr/bin stubs exist without the tools and open an installer instead of running.
 const clt=platform!=='darwin'||exists('/Library/Developer/CommandLineTools/usr/bin/clang')||exists('/Applications/Xcode.app');
 const look=(name,from)=>{for(const d of from){
  if(win&&/\\WindowsApps\\?$/i.test(d)&&/^(python|bash)/.test(name))continue;
  if(win&&name==='bash'&&/\\system32\\?$/i.test(d))continue; // WSL sees other paths and tools
  if(!clt&&d==='/usr/bin'&&/^(python3|gcc|g\+\+|clang|clang\+\+|make)$/.test(name))continue;
  const f=p.join(d,name+(win&&!/\.exe$/i.test(name)?'.exe':''));if(exists(f))return f;
 }return null};
 const find=name=>look(name,[...(root?venv:[]),...dirs]);
 // The project's own environment wins under any name: Windows venvs have python.exe but no python3.exe.
 return {find,tool:id=>{for(const from of root?[venv,dirs]:[dirs])for(const b of TOOLS[id].bins){const f=look(b,from);if(f)return f}return null}};
}
function words(command){
 const out=[];let m;const re=/"([^"]*)"|'([^']*)'|(\S+)/g;
 while((m=re.exec(command)))out.push(m[1]??m[2]??m[3]);
 if(/[|&;<>`]|\$\(/.test(command.replace(/"[^"]*"|'[^']*'/g,'')))throw Error('One program and its arguments only. Put pipes or && inside a script.');
 return out;
}
function texRoot(rel,source,files,readText){
 const magic=source.match(/^%\s*!TEX\s+root\s*=\s*(.+?)\s*$/mi);
 if(magic){const p=path.posix.normalize(path.posix.join(path.posix.dirname(rel),magic[1]));if(files.includes(p))return p;throw Error('TEX root not found: '+magic[1])}
 if(/^[^%\n]*\\documentclass/m.test(source))return rel;
 const mains=files.filter(f=>/\.tex$/i.test(f)&&/^[^%\n]*\\documentclass/m.test(readText(f)));
 if(mains.length===1)return mains[0];
 throw Error(mains.length?'Several main documents. Add "% !TEX root = main.tex" at the top of this file.':'No \\documentclass found in this folder.');
}
/* What Run would do for this file. Nothing executes here. */
function recipe(root,rel,source,{command='',files=list(root).files,find=finder(root),platform=process.platform}={}){
 const need=(id,label,make)=>{const bin=find.tool(id);return bin?{label,steps:make(bin)}:{label,missing:id}};
 const abs=path.join(root,rel),build=path.join(root,BUILD),e=ext(rel);
 if(command){
  const [name,...args]=words(command);if(!name)throw Error('Enter a command.');
  const bin=/[\\/]/.test(name)?path.resolve(root,name):find.find(name);
  if(!bin||!fs.existsSync(bin))throw Error('Program not found: '+name);
  return {label:command,steps:[[bin,args]]};
 }
 if(e==='py'&&/^\s*(from|import)\s+manim\b/m.test(source)){
  const scene=source.match(/^class\s+(\w+)\s*\([^)]*Scene[^)]*\)/m)?.[1];if(!scene)throw Error('No Manim Scene class in this file.');
  return need('manim','Render '+scene,b=>[[b,['-ql','--media_dir',path.join(build,'media'),abs,scene]]]);
 }
 if(e==='py'&&/^(test_.*|.*_test)\.py$/i.test(path.basename(rel))&&/^\s*(async\s+)?def test|^class Test/m.test(source))
  return {...need('python','Test '+path.basename(rel),b=>[[b,['-m','pytest','-q','--tb=short','--color=no','-p','no:cacheprovider',abs]]]),kind:'pytest'};
 if(e==='py')return need('python','Run '+path.basename(rel),b=>[[b,['-u',abs]]]);
 if(e==='java')return need('java','Run '+rel,b=>[[b,[abs]]]);
 if(e==='lean')return {...need('lean','Check '+rel,b=>[[b,[abs]]]),kind:'lean'};
 if(e==='m')return need('matlab','Run '+rel,b=>[[b,[...(platform==='win32'?['-wait']:[]),'-batch',"run('"+abs.replace(/'/g,"''")+"')"]]]);
 if(e==='rs'){
  const exe=path.join(build,'rust-program'+(platform==='win32'?'.exe':''));
  return need('rust','Build and run '+rel,b=>[[b,['--edition=2021','--crate-name','example',abs,'-o',exe]],[exe,[]]]);
 }
 if(e==='sh')return need('bash','Run '+path.basename(rel),b=>[[b,[abs.split(path.sep).join('/')]]]);
 if(['js','cjs','mjs'].includes(e))return need('node','Run '+path.basename(rel),b=>[[b,[abs]]]);
 // shortcut: compiles the open file alone; multi-file builds use the project command
 if(['c','cpp','cc'].includes(e)){const exe=path.join(build,'program'+(platform==='win32'?'.exe':''));
  return need(e==='c'?'cc':'cxx','Build and run '+path.basename(rel),b=>[[b,['-Wall','-Wextra','-g',abs,'-o',exe,'-lm']],[exe,[]]])}
 if(e==='tex'){
  const main=texRoot(rel,source,files,f=>f===rel?source:read(root,f).text),target=path.join(root,main);
  const r=need('tex','Build '+main,b=>/tectonic(\.exe)?$/i.test(b)?[[b,['--untrusted','--outdir',build,target]]]
   :Array(2).fill([b,['-no-shell-escape','-interaction=nonstopmode','-halt-on-error','-file-line-error','-output-directory='+build,target]]));
  return {...r,cwd:path.dirname(target)}; // \input paths are relative to the main document
 }
 if(['cir','net'].includes(e))return {...need('spice','Simulate '+path.basename(rel),b=>[[b,['-b',abs]]]),kind:'spice'};
 return null;
}
function start(root,steps,{onData=()=>{},onStuck=()=>{},timeout=0,platform=process.platform,cwd=root}={}){
 fs.mkdirSync(resolve(root,BUILD),{recursive:true});
 const win=platform==='win32',env={...process.env};for(const k of Object.keys(env))if(k.toUpperCase()==='PATH')delete env[k];
 Object.assign(env,{PATH:searchPath(platform).join(win?';':':'),PYTHONIOENCODING:'utf-8',PYTHONDONTWRITEBYTECODE:'1',MPLBACKEND:'Agg',max_print_line:'1000'});
 let child,ended='',log='',cut=false;
 const alive=()=>child.exitCode===null&&child.signalCode===null;
 const kill=why=>{if(ended||!child)return;ended=why;if(!alive())return;
  // the tree would not end: try the program alone; if that fails too, say so and let Stop be pressed again
  const alone=()=>{const c=child;if(alive())c.kill();setTimeout(()=>{if(c!==child)return;if(alive()){ended='';onStuck()}else{c.stdout.destroy();c.stderr.destroy()}},2000)};
  try{if(win)cp.spawn('taskkill',['/PID',String(child.pid),'/T','/F'],{windowsHide:true}).on('error',alone).on('close',code=>{if(code)alone()});else process.kill(-child.pid,'SIGKILL')}catch{alone()}};
 const timer=timeout?setTimeout(()=>kill('timeout'),timeout):0;
 const one=([bin,args])=>new Promise((ok,fail)=>{
  child=cp.spawn(bin,args,{cwd,env,stdio:['ignore','pipe','pipe'],windowsHide:true,detached:!win,shell:false});
  const take=dec=>b=>{if(cut)return;let s=dec.decode(b,{stream:true}).replace(/\r+\n/g,'\n').replace(/\x1b\[[\d;]*[A-Za-z]/g,'');if(log.length+s.length>MAX_LOG){s=s.slice(0,MAX_LOG-log.length)+'\n… output cut at 400 KB';cut=true}log+=s;onData(s)};
  child.stdout.on('data',take(new TextDecoder()));child.stderr.on('data',take(new TextDecoder()));
  child.on('error',fail);child.on('close',(code,signal)=>ok(code??signal));
 });
 const before=stamp(root),t0=Date.now();
 const done=(async()=>{let code=0;
  try{for(const s of steps){if(ended)break;code=await one(s);if(code!==0)break}}finally{clearTimeout(timer)}
  const after=stamp(root),made=[...after].filter(([f,m])=>before.get(f)!==m).sort((a,b)=>b[1]-a[1]).map(([f])=>f);
  return {code,ended,log,made,ms:Date.now()-t0};
 })();
 return {done,stop:()=>kill('stopped')};
}
const stamp=root=>new Map(list(root,{hidden:true}).files.filter(f=>MEDIA.test(f)).map(f=>[f,fs.statSync(path.join(root,f)).mtimeMs]));
/* Compiler and traceback locations inside the linked folder. */
function problems(log,root,cwd=root,deck=null){
 const out=[],seen=new Set(),add=(file,line,col,severity,message)=>{
  const p=path.resolve(cwd,file.trim());if(!inside(root,p)||!(+line>0&&+line<1e7))return; // some tools report line 0 for the whole file
  const rel=path.relative(root,p).split(path.sep).join('/'),key=[rel,line,message].join('\n');
  if(seen.has(key)||rel.startsWith(BUILD))return;seen.add(key);out.push({file:rel,line:+line,col:+col||1,severity,message:message.trim()});
 };
 const L=log.split(/\r?\n/);let frame=null;
 L.forEach((s,i)=>{let m;
  if((m=s.match(/^\s*File "(.+?)", line (\d+)/))){if(inside(root,path.resolve(root,m[1])))frame=m;return}
  if(frame&&/^[A-Za-z_][\w.]*(Error|Exception|Interrupt|Exit|Warning)\b/.test(s)){add(frame[1],frame[2],1,'error',s);frame=null;return}
  if((m=s.match(/^(\S.*\.py):(\d+): in /))){const why=L.slice(i+1).find(x=>/^E\s+\S/.test(x));if(why)add(m[1],m[2],1,'error',why.replace(/^E\s+/,''));return}
  if((m=s.match(/^((?:[A-Za-z]:)?[^:\n]+):(\d+): error: (.+)/))){add(m[1],m[2],1,'error',m[3]);return}
  if((m=s.match(/^((?:[A-Za-z]:)?[^:\n]+):(\d+):(\d+): (?:fatal )?(error|warning): (.+)/))){add(m[1],m[2],m[3],m[4],m[5]);return}
  if((m=s.match(/^((?:[A-Za-z]:)?[^:\n]+\.(?:tex|sty)):(\d+):(?! *==>)(.+)/))){add(m[1],m[2],1,'error',m[3]);return}
  if((m=s.match(/^error: ((?:[A-Za-z]:)?[^:\n]+):(\d+): (.+)/))){add(path.extname(m[1])?m[1]:m[1]+'.tex',m[2],1,'error',m[3]);return} // Tectonic
  if((m=s.match(/^((?:[A-Za-z]:|file:\/\/)?[^:\n]+\.[cm]?js):(\d+)$/))){
   const why=L.slice(i+1,i+12).find(x=>/^\w*Error\b/.test(x));add(m[1].replace(/^file:\/\/(\/(?=[A-Za-z]:))?/,''),m[2],1,'error',why||'Error')}
 });
 if(deck)for(const p of spice(L,deck.text))add(path.join(root,deck.file),p.line,1,'error',p.message);
 return out;
}
// ngspice numbers its expanded netlist, not the file, so match the text or name it quotes.
function spice(L,source){
 const rows=source.split('\n').map(s=>s.toLowerCase().trim().split(/\s+/)),out=[];
 const hit=(test,message)=>{const i=rows.findIndex((w,i)=>i>0&&!w[0].startsWith('*')&&test(w));if(i>0)out.push({line:i+1,message})};
 L.forEach((s,i)=>{let m;
  if((m=s.match(/^Undefined parameter \[(\w+)\]/)))hit(w=>w.some(x=>x.split(/\W+/).includes(m[1].toLowerCase()))&&!(w[0]==='.meas'&&w[2]===m[1].toLowerCase()),`Undefined parameter ${m[1]}`);
  else if((m=s.match(/unknown subckt: (\S+)/)))hit(w=>w[0]===m[1].toLowerCase(),s.replace(/^Error: /,''));
  else if(/^Error on line \d+ or its substitute/.test(s)){const echo=(L[i+1]||'').toLowerCase().trim().split(/\s+/)[0];hit(w=>w[0]===echo,(L[i+2]||s).trim())}
 });
 return out;
}
/* A zero exit code is not a passed test. */
function verdict(kind,r){
 if(r.ended)return {state:'warn',text:r.ended==='timeout'?'timed out':'stopped'};
 if(kind==='pytest'){
  const n=k=>+(r.log.match(new RegExp('(\\d+) '+k+'\\b(?=[^\\n]* in [\\d.]+s)'))?.[1]||0),bad=n('failed')+n('errors?'),ok=n('passed');
  if(r.code===5||(!bad&&!ok&&r.code===0))return {state:'warn',text:'no tests ran, nothing was checked'};
  if(bad)return {state:'bad',text:`${bad} failed, ${ok} passed`};
  if(ok&&r.code===0)return {state:'good',text:`${ok} passed${n('skipped')?`, ${n('skipped')} skipped`:''}`,pass:true};
 }
 if(r.code!==0)return {state:'bad',text:`failed (exit ${r.code})`};
 if(kind==='lean'&&/\bsorry\b/i.test(r.log))return {state:'warn',text:'contains a placeholder proof'};
 if(kind==='spice'&&/\bfailed!?\s*$|measure.*\bfail/im.test(r.log))return {state:'warn',text:'finished, but a measurement failed'};
 return {state:'good',text:'finished'};
}
const NUM=/[-+]?\d*\.?\d+(?:e[-+]?\d+)?/gi;
const round=v=>/e/i.test(v)?String(+(+v).toPrecision(5)):v;
/* SPICE: each .meas by name, only its own value compared. Otherwise: printed lines whose numbers moved. */
function numbers(kind,log,before){
 if(kind==='spice'){
  const read=t=>new Map([...(t||'').matchAll(/^(\w+)\s+=\s+([-+]?[\d.]+(?:e[-+]?\d+)?)(.*)$/gim)].map(m=>[m[1],[round(m[2]),m[3].replace(NUM,round).replace(/\s*=\s*/g,' ').replace(/\s+/g,' ').trim()]]));
  const old=read(before);
  return [...read(log)].slice(0,12).map(([k,[v,also]])=>({text:`${k} = ${v}`,also,was:old.has(k)?old.get(k)[0]===v?'unchanged':'was '+old.get(k)[0]:''}));
 }
 const prev=new Map(),shape=s=>s.replace(NUM,'#').replace(/\s+/g,' ').trim(),out=[],lines=t=>(t||'').split('\n').filter(s=>/\d/.test(s));
 for(const s of lines(before)){const k=shape(s);prev.set(k,[...(prev.get(k)||[]),s])}
 for(const s of lines(log)){
  const old=prev.get(shape(s))?.shift();if(old===undefined||old===s)continue;
  const now=s.match(NUM),was=old.match(NUM).filter((x,i)=>x!==now[i]);if(!was.length)continue;
  out.push({text:s.replace(/\s+/g,' ').trim(),also:'',was:'was '+was.map(round).join(', ')});if(out.length===12)break;
 }
 return out;
}
const PACKAGES={cv2:'opencv-python',sklearn:'scikit-learn',yaml:'pyyaml',serial:'pyserial',PIL:'pillow',skimage:'scikit-image'};
function missingPackage(log,root,python,files,{platform=process.platform,uv=finder(root).find('uv')}={}){
 const mod=log.match(/No module named '?([\w.]+)'?/)?.[1].split('.')[0];
 if(!mod||files.some(f=>path.basename(f)===mod+'.py'||f.split('/').includes(mod)))return null;
 const win=platform==='win32',own=['.venv','venv'].find(d=>fs.existsSync(path.join(root,d,'pyvenv.cfg'))),env=own||'.venv';
 const py=win?`${env}\\Scripts\\python.exe`:`${env}/bin/python`,want=files.includes('requirements.txt')?'-r requirements.txt':PACKAGES[mod]||mod;
 return {module:mod,python,commands:[`cd "${root}"`,...(own?[]:[uv?'uv venv':`${win?'py':'python3'} -m venv .venv`]),uv?`uv pip install --python ${py} ${want}`:`${py} -m pip install ${want}`]};
}
/* Names the exact source a result came from. */
function snapshot(root,files){
 const h=require('crypto').createHash('sha256');
 for(const f of files.filter(editable)){try{const p=path.join(root,f);if(fs.statSync(p).size<=MAX_FILE)h.update(f+'\0').update(fs.readFileSync(p)).update('\0')}catch{}}
 return 'src-'+h.digest('hex').slice(0,10);
}
function figures(root,main,files){
 const dir=path.posix.dirname(main),at=f=>fs.statSync(path.join(root,f)).mtimeMs,out=[];
 const scripts=files.filter(f=>/\.(py|m|js|cir)$/i.test(f)&&!/^test_|_test\./i.test(path.basename(f))).map(f=>[f,at(f)]).sort((a,b)=>b[1]-a[1]);
 for(const f of files.filter(f=>/\.tex$/i.test(f)&&(dir==='.'||f.startsWith(dir+'/'))))for(const m of read(root,f).text.replace(/(?<!\\)%.*/g,'').matchAll(/\\includegraphics(?:\s*\[[^\]]*\])?\s*\{([^}]+)\}/g)){
  const base=path.posix.normalize(path.posix.join(dir,m[1])),file=files.find(x=>x===base||MEDIA.test(x)&&x.replace(/\.\w+$/,'')===base);
  if(file&&!out.some(x=>x.file===file))out.push({file,made:at(file),later:scripts[0]?.[1]>at(file)?scripts[0][0]:null});
 }
 return out;
}
const WORDS=/(?<keyword>\b(?:and|as|assert|async|await|break|case|catch|class|const|continue|def|default|do|elif|else|enum|except|export|extends|finally|for|from|function|if|import|in|include|is|lambda|let|namespace|new|not|or|pass|raise|return|sizeof|static|struct|switch|template|this|throw|try|typedef|typename|using|var|while|with|yield|void|int|char|float|double|long|short|unsigned|signed|bool|auto|u?int(?:8|16|32|64)_t|size_t|None|True|False|null|true|false|undefined)\b)/;
const STRING=/(?<string>"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')/,NUMBER=/(?<number>\b(?:0x[\da-fA-F]+|\d[\d_]*(?:\.\d+)?(?:e[+-]?\d+)?)\w*)/;
const HASH=/(?<comment>#.*)/,PERCENT=/(?<comment>(?<!\\)%.*)/,END='$(?![\\s\\S])';
const RULES=[
 [/^(tex|sty|bib)$/,[/(?<keyword>\\(?:[a-zA-Z@]+|.))/,PERCENT,/(?<string>\$[^$\n]*\$)/]],
 [/^(cir|net)$/,[/(?<comment>^\*.*|;.*)/,/(?<keyword>^\.\w+)/,NUMBER]],
 [/^(txt|csv|md)$/,[]],
 [/^py$/,[{source:`(?<doc>"""[\\s\\S]*?(?:"""|${END})|'''[\\s\\S]*?(?:'''|${END}))`},HASH,STRING,NUMBER,WORDS]],
 [/^(sh|ya?ml|toml|mk|ini|cfg|conf|cmake)?$/,[HASH,STRING,NUMBER]],
 [/^m$/,[PERCENT,STRING,NUMBER,WORDS]],
 [/./,[{source:`(?<comment>\\/\\/.*|\\/\\*[\\s\\S]*?(?:\\*\\/|${END}))`},/(?<macro>^[ \t]*#[ \t]*\w+)/,STRING,NUMBER,WORDS]]
];
function tokens(e,text){
 const rule=RULES.find(([k])=>k.test(e))[1];if(!rule.length)return [];
 const alias={doc:'string',macro:'keyword'};
 return [...text.matchAll(new RegExp(rule.map(r=>r.source).join('|'),'gm'))].filter(m=>m[0]).map(m=>{
  const k=Object.keys(m.groups).find(k=>m.groups[k]!==undefined);return [m.index,m.index+m[0].length,alias[k]||k];
 });
}
module.exports={tokens,APPS,verdict,numbers,missingPackage,snapshot,figures,BUILD,KINDS,MEDIA,TOOLS,Conflict,ext,editable,inside,checkFolder,fromNote,resolve,list,read,save,create,also,searchPath,finder,words,recipe,start,problems};
