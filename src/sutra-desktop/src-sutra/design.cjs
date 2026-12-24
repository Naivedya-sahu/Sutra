'use strict';
const {zipSync,strToU8,unzipSync}=require('fflate/browser');
const project={
 'main.tex':String.raw`% Start here. Compile this file twice to resolve the figure number.
\documentclass[11pt,a4paper]{article}
\usepackage{circuitikz}
\begin{document}
\section{A passive low-pass filter}\label{sec:filter}
\input{body}
\input{figure}
\end{document}
`,
 'body.tex':String.raw`% EDIT the sentence, then rebuild main.tex. Keep the reference intact.
Figure~\ref{fig:rc} shows a first-order circuit.
The resistance $R$ and capacitance $C$ set the time constant $\tau=RC$.
\begin{equation}\label{eq:gain}
 H(s)=\frac{V_o(s)}{V_i(s)}=\frac{1}{1+sRC}.
\end{equation}
`,
 'figure.tex':String.raw`% EDIT the caption. The label belongs after the caption.
\begin{figure}[h]
\centering
\begin{circuitikz}[x=0.12\linewidth]
 \draw (0,2) node[left] {$V_i$} to[R,l=$R$,o-*] (3,2)
       to[C,l_=$C$] (3,0) node[ground] {};
 \draw (3,2) -- (4,2) node[right] {$V_o$};
\end{circuitikz}
\caption{RC filter with an unloaded output.}\label{fig:rc}
\end{figure}
`};
function check(ok,msg='Invalid or unsupported preview file.'){if(!ok)throw Error(msg)}
function pack(files){
 check(Object.keys(files).length===3);
 const entries={};for(const k of Object.keys(project)){
  check(Object.hasOwn(files,k)&&typeof files[k]==='string'&&!files[k].includes('\0'));
  entries[k]=strToU8(files[k]);check(entries[k].length<=65536,'Limit each section to 64 KiB.');
 }
 return zipSync(entries);
}
function kicad(text){
 check(text.length<=6000000);
 const stack=[[]];let count=0;
 for(const [t] of text.matchAll(/\(|\)|"(?:\\.|[^"\\])*"|[^()\s"]+|"/g)){
  check(++count<=700000&&stack.length<100&&t!=='"');
  if(t==='('){const row=[];stack.at(-1).push(row);stack.push(row)}
  else if(t===')'){check(stack.length>1);stack.pop()}
  else stack.at(-1).push(t.startsWith('"')?t.slice(1,-1):t);
 }
 const doc=stack[0][0];check(stack.length===1&&stack[0].length===1&&Array.isArray(doc)&&['kicad_sch','kicad_pcb'].includes(doc[0]));
 const lines=[],labels=[],get=(r,k)=>r.find(v=>Array.isArray(v)&&v[0]===k);
 function xy(p){const x=Number(p?.[1]),y=Number(p?.[2]);check(Math.abs(x)<1e6&&Math.abs(y)<1e6);return [x,y]}
 for(const row of doc){
  if(!Array.isArray(row))continue;
  const tag=row[0],layer=get(row,'layer')?.[1];
  if(['symbol','footprint','label','via','junction'].includes(tag)){
   const ref=row.find(v=>Array.isArray(v)&&v[0]==='property'&&v[1]==='Reference');
   labels.push([...xy(get(row,'at')),String(ref?.[2]??(tag==='label'?row[1]:'')).slice(0,30)]);
  }else if(['wire','bus','segment','gr_line','gr_rect'].includes(tag)){
   const pts=get(row,'pts'),a=xy(pts?.[1]||get(row,'start')),b=xy(pts?.[2]||get(row,'end'));
   const points=tag==='gr_rect'?[a,[b[0],a[1]],b,[a[0],b[1]],a]:[a,b];
   for(let i=1;i<points.length;i++)lines.push([points[i-1],points[i],layer]);
  }
 }
 check(lines.length+labels.length>0&&lines.length+labels.length<50000,'No supported geometry or too many primitives. Use a KiCad plot export.');
 return {name:doc[0],lines,labels};
}
function stl(bytes){
 check(bytes.length<=16000000);
 const data=new DataView(bytes.buffer,bytes.byteOffset,bytes.length),n=bytes.length>=84?data.getUint32(80,true):0;
 let points;
 if(n&&84+n*50===bytes.length){
  points=new Float32Array(9*n);
  for(let i=0;i<n;i++)for(let j=0;j<9;j++)points[9*i+j]=data.getFloat32(96+i*50+j*4,true);
 }else{
  const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);check(/^\s*solid\b/i.test(text)&&/endsolid/i.test(text));
  const coords=[];for(const m of text.matchAll(/\bvertex\s+(\S+)\s+(\S+)\s+(\S+)/gi))coords.push(+m[1],+m[2],+m[3]);
  points=new Float32Array(coords);
 }
 check(points.length>0&&points.length%9===0&&points.every(x=>Math.abs(x)<1e9));return points;
}
// Only decode bounded slicer thumbnails. Never extract filesystem paths or load external resources.
function plate(bytes){
 check(bytes.length<=16000000);let found=false,entries=0;
 const files=unzipSync(bytes,{filter:f=>{
  check(++entries<=3000);
  if(found||! /^(?:Metadata\/plate_\d+|Metadata\/thumbnail|Thumbnails\/thumbnail)\.png$/i.test(f.name))return false;
  check(f.originalSize<=2000000&&f.size<=2000000);found=true;return true;
 }});
 const png=Object.values(files)[0];check(png?.length>=24,'No embedded plate PNG. Export STL for rotation.');
 const d=new DataView(png.buffer,png.byteOffset,png.length);check(d.getUint32(0)===0x89504e47&&d.getUint32(16)<=4096&&d.getUint32(20)<=4096);return png;
}
function download(root,name,blob){
 const href=URL.createObjectURL(blob),a=root.createEl('a',{attr:{href,download:name}});a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(href),1500);
}
function dialog(app,name){
 const {Modal}=require('obsidian'),m=new Modal(app);m.setTitle(name);m.open();m.modalEl.style.width='min(94vw,960px)';m.contentEl.addClass('su-studio');return m;
}
function report(app){
 const m=dialog(app,'LaTeX project · RC lab'),root=m.contentEl,files={...project};
 const bar=root.createDiv('su-dev-bar'),select=bar.createEl('select',{attr:{'aria-label':'Report file'}});
 for(const name of Object.keys(files))select.createEl('option',{text:name,value:name});
 const save=bar.createEl('button',{text:'Export project ZIP'}),load=bar.createEl('input',{attr:{type:'file',multiple:'',accept:'.tex','aria-label':'Load three project files'}});
 const state=root.createEl('p',{attr:{role:'status'}}),grid=root.createDiv('su-dev-grid');
 const edit=grid.createEl('textarea',{attr:{'aria-label':'LaTeX source',spellcheck:'false'}});
 const side=grid.createDiv();side.createEl('strong',{text:'1   Assemble → 2   Explain → 3   Illustrate'});
 side.createEl('p',{text:'main.tex joins the two sections. Change the sentence in body.tex and the caption in figure.tex. Export, unzip and run this twice in that folder with a trusted TeX installation:'});
 side.createEl('code',{text:'pdflatex -no-shell-escape -halt-on-error main.tex'});
 side.createEl('p',{text:'Open main.pdf and check Figure 1. Compile only trusted sources. To resume, select all three .tex files together in a fresh editor.'});
 let rev=0;
 function display(){edit.value=files[select.value];state.setText('Draft in memory only · export before closing. No automatic compilation.')}
 select.onchange=display;display();edit.oninput=()=>{rev++;files[select.value]=edit.value;state.setText('Edited · export before closing. Rebuild to update the PDF.')};
 save.onclick=()=>{try{download(root,'RC-report.zip',new Blob([pack(files)],{type:'application/zip'}))}catch(e){state.setText(e.message)}};
 load.onchange=async()=>{
  const list=Array.from(load.files);load.value='';if(!list.length)return;
  const turn=++rev;
  try{
   check(Object.keys(files).every(k=>files[k]===project[k]),'Export your draft and open a fresh editor before loading.');
   check(list.length===3&&list.every(f=>Object.hasOwn(project,f.name)&&f.size<=65536),'Select main.tex, body.tex and figure.tex together (64 KiB each).');
   const next=Object.fromEntries(await Promise.all(list.map(async f=>[f.name,new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer())])));
   pack(next);if(turn!==rev||!root.isConnected)return;Object.assign(files,next);display();
  }catch(e){if(turn===rev)state.setText(e.message)}
 };
}
module.exports={kicad,stl,plate,pack,project,report};
