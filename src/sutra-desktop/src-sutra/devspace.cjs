'use strict';
const examples=require('./samples.cjs');
const drafts=new Map();
function preview(x,source){
 if(source===x.source)return x.outputs[0];
 if(source===x.source.replace(x.before,x.after))return x.outputs[1];
 return null;
}
function result(x,source,data){
 if(data?.file!==x.file||data.source!==source||typeof data.output!=='string'||data.output.length>2000000)
  throw Error('Result does not match the current file and draft.');
 return data.output;
}
async function readSource(x,file,current){
 if(file.name!==x.file||file.size>65536)throw Error(`Choose ${x.file} (64 KiB maximum).`);
 const text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
 if(text.includes('\0'))throw Error('Choose a UTF-8 text file.');
 if(!current())throw Error('Draft changed while opening the file.');
 return text.replace(/\r\n?/g,'\n');
}
function localSteps(platform){
 const win=platform==='win32',python=win?'.venv\\Scripts\\python.exe':'.venv/bin/python';
 return {platform:win?'Windows':platform==='darwin'?'macOS':'Linux',
  install:`uv venv --python 3.12 .venv\nuv pip install --python ${python} -r requirements.txt`,
  run:`${python} runner.py cutoff.py > result.json`,
  tools:win?'MinGW-w64, ngspice_con':platform==='darwin'?'Xcode Command Line Tools, ngspice':'GCC/G++, ngspice'};
}
function setup(root){
 root.createEl('p',{text:'Pi 5 · Docker target not connected. No automatic fallback or uploads. Bundled examples work offline.'});
 const steps=localSteps(process.platform);
 const details=root.createEl('details');details.createEl('summary',{text:`Local fallback · ${steps.platform} setup and run`});
 details.createEl('p',{text:`Open the Devspace kit in ${process.platform==='win32'?'Command Prompt':'Terminal'}. Install uv and Python 3.12. Tools as needed: ${steps.tools}, Node.js, TeX with standalone, pgf and circuitikz, FFmpeg for Manim. This installs project dependencies, not system compilers.`});
 details.createEl('pre',{text:steps.install});
 details.createEl('p',{text:'Export your draft into the kit folder under the displayed name. Run only your own reviewed code: local execution has your account permissions. Replace cutoff.py with your filename. Import the resulting JSON in Devspace.'});
 details.createEl('pre',{text:steps.run});
}
function open(app){
 const {Modal,Notice}=require('obsidian'),m=new Modal(app);m.setTitle('Devspace · example lab');m.open();
 const root=m.contentEl;root.addClass('su-example-lab');m.modalEl.style.width='min(960px,94vw)';
 const toolbar=root.createDiv({cls:'su-dev-bar'});
 const picker=toolbar.createEl('select',{attr:{'aria-label':'Demo tool'}});
 for(const x of examples)picker.createEl('option',{text:x.name,value:x.file});
 const change=toolbar.createEl('button'),save=toolbar.createEl('button',{text:'Export source'}),load=toolbar.createEl('button',{text:'Import result'});
 const input=root.createEl('input',{attr:{type:'file',accept:'.json',hidden:''}});
 const pick=toolbar.createEl('button',{text:'Open copy'});
 const source=root.createEl('input',{attr:{type:'file',hidden:'','aria-label':'Open source copy'}});
 const replace=root.createEl('button',{text:'Replace draft with file copy'});replace.hidden=true;
 const tip=root.createEl('p'),grid=root.createDiv({cls:'su-dev-grid'});
 const code=grid.createEl('textarea',{attr:{spellcheck:'false',wrap:'off','aria-label':'Demo source'}});
 const panel=grid.createDiv(),status=panel.createEl('strong',{attr:{role:'status'}}),output=panel.createDiv();
 let x,epoch=0;
 function show(label,value){
  output.empty();status.setText(label);
  if(/^data:image\/(png|gif);base64,[A-Za-z0-9+/]+=*$/.test(value))output.createEl('img',{attr:{src:value,alt:x.name+' output'}});
  else output.createEl('pre',{text:value});
 }
 function refresh(){
  epoch++;replace.hidden=true;replace.onclick=null;drafts.set(x.file,code.value);
  const value=preview(x,code.value);
  change.disabled=value===null;
  change.setText(code.value===x.source?'Try edit':'Undo example edit');
  show(value===null?'Custom draft · not built':'Recorded build · exact source',value??'Export source, run the trusted local kit, then import its result.');
 }
 picker.onchange=()=>{
  x=examples[picker.selectedIndex];code.value=drafts.get(x.file)??x.source;
  tip.setText(`${x.file} · Change ${x.before} → ${x.after}. Drafts stay in memory only. Export to keep.`);refresh();
 };
 code.oninput=refresh;
 pick.onclick=()=>{source.accept='.'+x.file.split('.').pop();source.click()};
 source.onchange=async()=>{
  const file=source.files[0];source.value='';if(!file)return;
  const turn=++epoch;replace.hidden=true;
  try{
   const text=await readSource(x,file,()=>turn===epoch&&root.isConnected);
   if(turn!==epoch)return;
   replace.hidden=false;replace.setText(`Replace current draft with ${x.file} · export first to keep edits`);
   replace.onclick=()=>{if(turn===epoch){code.value=text;refresh();code.focus()}};
  }catch(e){if(turn===epoch)new Notice(e.message)}
 };
 change.onclick=()=>{code.value=code.value===x.source?x.source.replace(x.before,x.after):x.source;refresh()};
 save.onclick=()=>{
  const url=URL.createObjectURL(new Blob([code.value],{type:'text/plain'}));
  const a=root.createEl('a',{attr:{href:url,download:x.file}});a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 };
 load.onclick=()=>input.click();input.onchange=async()=>{
  const file=input.files[0];input.value='';if(!file)return;
  const turn=++epoch;replace.hidden=true;
  try{
   if(file.size>2500000)throw Error();
   const data=JSON.parse(await file.text());if(turn!==epoch||!root.isConnected)return;
   show('Imported · source matched, origin unverified',result(x,code.value,data));
  }catch{if(turn===epoch)new Notice('Invalid, oversized or stale result. Check filename and exact source.')}
 };
 picker.onchange();setup(root);
}
module.exports={open,setup,examples,preview,result,readSource,localSteps};
