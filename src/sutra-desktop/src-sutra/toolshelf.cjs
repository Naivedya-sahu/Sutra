'use strict';
// Original quick references. No compiler, network or optional plugin required.
const r=String.raw;
const cards={
 LaTeX:[
 ['Article skeleton','Save as main.tex. Compile twice for cross-references.',r`\documentclass{article}
\usepackage{amsmath,graphicx}
\begin{document}
\section{Results}
\end{document}`],
 ['Aligned equations and fractions','Load amsmath. & marks alignment; double backslash starts a row.',r`\begin{align}
H(s) &= \frac{1}{1+sRC} \\
\tau &= RC
\end{align}`],
 ['Figure and reference','Load graphicx. Put the label after the caption to capture the figure number.',r`\begin{figure}
\centering
\includegraphics[width=.8\linewidth]{gain.pdf}
\caption{Measured gain}\label{fig:gain}
\end{figure}
See Figure~\ref{fig:gain}.`],
 ['BibTeX citation','Use references.bib. Run pdflatex main, bibtex main, then pdflatex main twice.',r`See \cite{filter}.
\bibliographystyle{plain}
\bibliography{references}`]],
 TikZ:[['Nodes and arrows','Load tikz. Coordinates are absolute; ++ shifts relative to the last point.',r`\begin{tikzpicture}
\node[draw] (a) at (0,0) {ADC};
\draw[->] (a.east) -- ++(1,0) node[right] {Data};
\end{tikzpicture}`]],
 CircuitikZ:[['RC low-pass filter','Load circuitikz. The starred end of o-* marks the output junction. Ground sets the return reference.',r`\begin{circuitikz}
\draw (0,2) node[left] {$V_i$} to[R,l=$R$,o-*] (3,2)
  to[C,l_=$C$] (3,0) node[ground] {};
\draw (3,2) -- (4,2) node[right] {$V_o$};
\end{circuitikz}`],
 ['Op amp follower','Inside circuitikz. Connect the output back to the inverting input using named anchors.',r`\draw (0,0) node[op amp] (A) {};
\draw (A.+) -- ++(-1,0) node[left] {$V_i$};
\draw (A.out) -- ++(.5,0) coordinate (o) -- ++(0,1.5) -| (A.-);
\draw (o) -- ++(.5,0) node[right] {$V_o$};`],
 ['Series components and labels','Inside circuitikz. Use l_ for a label on the opposite side. End each draw path with a semicolon.',r`\draw (0,0) to[R,l_=$R_1$] (2,0) to[L,l=$L$] (4,0);`]],
 ManimCE:[['Scene and preview','Save as demo.py. Run manim -ql demo.py Pulse in the Manim Community environment. Text uses Pango, not LaTeX.',`from manim import Scene, Text, Write

class Pulse(Scene):
    def construct(self):
        title = Text("Pulse")
        self.play(Write(title))
        self.wait()`],
 ['MathTex and TransformMatchingTex','Inside construct with Manim names imported. Raw strings preserve backslashes. Double braces isolate matching parts. Requires a local TeX toolchain.',r`a = MathTex(r"{{ y }} = {{ x }} / 2")
b = MathTex(r"2 {{ y }} = {{ x }}")
self.add(a)
self.play(TransformMatchingTex(a, b))
self.wait()`],
 ['Axes and plot','Inside construct. x_range and y_range specify minimum, maximum and tick step.',`axes = Axes(x_range=[0, 5, 1], y_range=[0, 1.2, 0.2])
curve = axes.plot(lambda x: 1 / (1 + x), x_range=[0, 5])
self.add(axes)
self.play(Create(curve))
self.wait()`],
 ['ValueTracker and always_redraw','Recompute position each frame rather than calculating it once before play.',`x = ValueTracker(-2)
dot = always_redraw(lambda: Dot(RIGHT * x.get_value()))
self.add(dot)
self.play(x.animate.set_value(2), run_time=2)
self.wait()`]],
 Python:[['Enumerate and unpack','Enumerate yields index and value. Use start=1 for displayed row numbers.',`for i, value in enumerate(samples, start=1):
    print(f"{i}: {value:.3f}")`],['CSV input','Use newline="" for the csv module and a context manager to close the file.',`import csv
with open("trace.csv", newline="", encoding="utf-8-sig") as f:
    volts = [float(row["V"]) for row in csv.DictReader(f)]`]],
 C:[['Unsigned bit mask','Include stdint.h. Check the shift before constructing a 32-bit mask.',`uint32_t mask(unsigned bit) {
    return bit < 32 ? UINT32_C(1) << bit : 0;
}`]],
 'C++':[['Vector and range loop','Include <vector>. A const reference avoids copying each element.',`std::vector<double> v{1.0, 2.0};
double sum = 0;
for (const auto& x : v) sum += x;`]],
 JavaScript:[['Filter and map','Filter before mapping to retain zero but drop missing numeric values.',`const mv = samples.filter(Number.isFinite).map(v => v * 1000);`]],
 MATLAB:[['Element-wise response','Use ./ and .^ for element-wise division and powers. Frequency here is in Hz.',`f = logspace(1,6,500);
H = 1 ./ (1 + 1i*2*pi*f*R*C);
semilogx(f,20*log10(abs(H))); grid on`]],
 Verilog:[['Clocked register','Nonblocking assignment samples the previous state. This reset is synchronous and active low.',`always @(posedge clk) begin
  if (!rst_n) q <= 1'b0;
  else q <= d;
end`]],
 KiCad:[['CLI reports · KiCad 10','Run in the design directory with fresh output names. A report is not a sign-off.',`kicad-cli sch erc --format json -o erc.json board.kicad_sch
kicad-cli pcb drc --format json -o drc.json board.kicad_pcb`]],
 LTspice:[['Transient measurement','Add these directives to a schematic with node out. Read peak in the simulation log.',`.tran 0 10m 0 1u
.meas tran peak MAX V(out) FROM 5m TO 10m`]],
 ngspice:[['AC sweep','The first line is a title. AC 1 gives unit small-signal excitation. Plot db(v(out)) after running.',`RC low pass
V1 in 0 AC 1
R1 in out 1k
C1 out 0 100n
.ac dec 50 10 1Meg
.end`]],
 Electronics:[['Voltage divider','Output without a load. A load RL lowers it by the fraction Rth/(Rth + RL): under 1 % when RL is at least 99 times Rth.',`Vout = Vin * R2 / (R1 + R2)
Rth  = R1 * R2 / (R1 + R2)`],
 ['RC corner and rise time','First-order low pass. Ohms and farads give hertz and seconds. 1 kΩ with 100 nF: 1.59 kHz, 220 µs.',`fc = 1 / (2 * pi * R * C)
tr = 2.2 * R * C      (10 % to 90 %)`]]
};
for(const [tool,row] of Object.entries(require('./references.json')))cards[tool]=[row];
const tools=Object.keys(cards);
const scope=(tool,f)=>f.path.startsWith(`Sutra Docs/${tool}/`) && /\.(md|pdf)$/i.test(f.path) && !f.path.split('/').includes('..');
async function indexDocs(vault,tool,active=()=>true){
 const files=vault.getFiles().filter(f=>scope(tool,f));
 let budget=8*1024*1024;
 const docs=[];
 for(const file of files){
  if(!active())break;
  let body='',limited=false;
  if(/\.md$/i.test(file.path)){
   if(file.stat.size>Math.min(budget,524288))limited=true;
   else try{budget-=file.stat.size;body=(await vault.cachedRead(file)).toLowerCase()}catch{limited=true}
  }
  docs.push({file,path:file.path,body,limited});
 }
 return docs;
}
// Serialize Sutra imports per destination. External writers are not locked by the vault API.
const pending=new WeakMap();
async function createFresh(vault,path,bytes){
 const key=path.normalize('NFC').toLowerCase(),busy=pending.get(vault)||new Set();
 const conflict=()=>Error('Already exists or importing. Rename the new file first.');
 if(busy.has(key)||vault.getAbstractFileByPath(path))throw conflict();
 pending.set(vault,busy);busy.add(key);
 try{
  if(await vault.adapter.exists(path)||vault.getAbstractFileByPath(path))throw conflict();
  return await vault.createBinary(path,bytes);
 }finally{busy.delete(key)}
}
async function addDoc(vault,tool,doc){
 const name=doc.name;
 if(!tools.includes(tool)||!/^[-\p{L}\p{N}_+()][\p{L}\p{N} _+.()-]*\.(pdf|md)$/iu.test(name)||/^(con|prn|aux|nul|com\d|lpt\d) *\./i.test(name)||doc.size>32*1024*1024||!doc.size)throw Error('Choose a nonempty Markdown or PDF with a simple filename, up to 32 MiB.');
 const folder=`Sutra Docs/${tool}`,path=`${folder}/${name}`;
 if(vault.getAbstractFileByPath(path))throw Error('Already exists. Rename the new file first.');
 const bytes=await doc.arrayBuffer();
 if(/\.pdf$/i.test(name)){
  if(new TextDecoder().decode(bytes.slice(0,5))!=='%PDF-')throw Error('Missing PDF header.');
 }else if(new TextDecoder('utf-8',{fatal:true}).decode(bytes).includes('\0'))throw Error('Expected UTF-8 Markdown.');
 for(const dir of ['Sutra Docs',folder])if(!vault.getAbstractFileByPath(dir))await vault.createFolder(dir);
 await createFresh(vault,path,bytes);return path;
}
function lookup(tool,query,files){
 if(!tools.includes(tool))return [];
 const prefix=`Sutra Docs/${tool}/`,words=query.trim().toLowerCase().split(/\s+/);
 const docs=files.filter(f=>scope(tool,f)).map(f=>({file:f.file||f,title:f.path.slice(prefix.length),body:f.body}));
 return [...docs,...(cards[tool]||[]).map(([title,note,code])=>({title,note,code}))].filter(x=>{
   const text=[x.title,x.note,x.code].join(' ').toLowerCase();return words.every(w=>text.includes(w)||x.body?.includes(w));
 });
}
function ribbon(app,card,library){
 const d=card.createEl('details',{cls:'su-kb'});
 d.createEl('summary',{cls:'su-tool-help',text:library?'Tooling knowledge base · Offline':'Tool docs · Syntax, PDFs & notes'});
 const host=d.createDiv();d.ontoggle=()=>{host.empty();if(d.open)mount(app,host.createDiv(),()=>{d.open=false})};
}
function open(app){
 const {Modal}=require('obsidian'),m=new Modal(app);m.setTitle('Offline tool library');m.open();mount(app,m.contentEl,()=>m.close());
}
function mount(app,root,close){
 const {Notice}=require('obsidian');root.addClass('su-toolshelf');
 const select=root.createEl('select',{attr:{'aria-label':'Tool'}});
 for(const text of tools)select.createEl('option',{text:cards[text]?text:text+' · local only',value:text});
 const search=root.createEl('input',{attr:{type:'search',placeholder:'Find syntax or manual…','aria-label':'Find syntax or manual'}});
 const status=root.createEl('p',{cls:'atd-sub',attr:{role:'status'}}),results=root.createDiv();
 const picker=root.createEl('input',{attr:{type:'file',accept:'.md,.pdf',hidden:''}});
 const add=root.createEl('button',{text:'Add PDF or MD',attr:{title:'Copy a trusted file into this vault, without overwriting'}});
 add.onclick=()=>picker.click();
 picker.onchange=async()=>{
  const doc=picker.files[0];if(!doc)return;picker.value='';
  const tool=select.value;add.disabled=true;
  try{const path=await addDoc(app.vault,tool,doc);new Notice('Added '+path);if(select.value===tool){search.value='';load()}}
  catch(e){new Notice('Import failed: '+e.message)}finally{add.disabled=false}
 };
 let files=[],generation=0,loading=false;
 async function load(){
  const id=++generation,active=()=>generation===id&&root.isConnected;
  files=[];loading=true;draw();
  const next=await indexDocs(app.vault,select.value,active);
  if(active()){files=next;loading=false;draw()}
 }
 function draw(){
  const tool=select.value,rows=lookup(tool,search.value,files);results.empty();
  status.setText(`${loading?'Indexing…':rows.length?rows.length+' results':cards[tool]||files.length?'No matches':'No built-in guide yet. Add your own.'} · Sutra Docs/${tool}/ · PDFs by name${files.some(f=>f.limited)?' · Some notes by name only':''}`);
  for(const {title,file,note,code} of rows){
   if(file){results.createEl('button',{text:title}).onclick=async()=>{
    try{if(!scope(tool,file)||app.vault.getAbstractFileByPath(file.path)!==file)throw Error();await app.workspace.getLeaf('tab').openFile(file);close()}catch{new Notice('Cannot open local manual. Reopen the library to refresh.')}
   };continue}
   const item=results.createEl('details');item.open=rows.length===1;
   item.createEl('summary',{text:title});item.createEl('p',{text:note});item.createEl('pre').createEl('code',{text:code});
   item.createEl('button',{text:'Copy syntax',attr:{'aria-label':'Copy '+title}}).onclick=async()=>{
    try{await navigator.clipboard.writeText(code);new Notice('Syntax copied')}catch{new Notice('Clipboard unavailable. Select the code to copy.')}
   };
  }
 }
 select.onchange=()=>{search.value='';load();search.focus()};search.oninput=draw;load();search.focus();
}
module.exports={open,ribbon,lookup,tools:Object.keys(cards),indexDocs,addDoc,createFresh};
