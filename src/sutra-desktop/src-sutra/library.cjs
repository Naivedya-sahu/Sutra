const dev=require('./devcore.cjs'),sheet=require('./sheet.cjs'),kit=require('./kit.cjs'),shelf=require('./toolshelf.cjs');
const runners={py:'python',c:'cc',cc:'cxx',cpp:'cxx',cir:'spice',net:'spice',sh:'bash',js:'node',cjs:'node',mjs:'node',tex:'tex',java:'java',rs:'rust',lean:'lean',m:'matlab'};
function ids(file,source){
 const e=dev.ext(file);
 if(e==='md')return [...new Set(sheet.cells(source).map(x=>runners[x.kind]))];
 if(e==='py'&&/^\s*(from|import)\s+manim\b/m.test(source))return ['manim'];
 return runners[e]?[runners[e]]:[];
}
function quick(file,source){
 const tools=ids(file,source);
 return !!tools.length&&tools.every(t=>['python','cc','cxx','node'].includes(t))&&!/\bmanim\b|^\s*(?:async\s+)?def test_|^class Test/m.test(source);
}
const demos=[
 ['Java','Divider.java',require('./references.json').Java[2],'10_000','3.333 V','Divider voltage · JDK 11+ source mode'],
 ['Lean','Range.lean',require('./references.json').Lean[2],'head + 1','No diagnostics','Prove a ring index stays in range · Lean 4'],
 ['Rust','sum.rs','fn main() {\n    let samples = [2, 4, 6];\n    println!("Sum: {}", samples.iter().sum::<i32>());\n}','6','Sum: 12','Accumulate samples · rustc and linker, no Cargo'],
 ['MATLAB','settling.m',"R = 1000; C = 1e-6;\nfprintf('Tau: %.2f ms\\n', 1000*R*C);",'1000','Tau: 1.00 ms','RC time constant · licensed MATLAB R2019a or newer, not Octave'],
 ['Bash','count.sh',`samples=(3 6 9)\nprintf 'Count: %s\\n' "\${#samples[@]}"`,'3 6 9','Count: 3','Count an array · Bash, not sh']
].map(([name,file,source,before,out,note])=>({name,file,source:source+'\n',before,outputs:[out],note}));
const notes={'Python':'RC cutoff','C':'ADC conversion','C++':'Mean · C++11 or newer','TikZ':'Signal chain · standalone, tikz','CircuitikZ':'Filter · standalone, circuitikz','LaTeX':'Transfer function · standalone','SPICE':'Divider · ngspice','JavaScript':'Read a channel mask','ManimCE':'Scene · Manim Community and FFmpeg'};
const fragments=[...kit.SNIPPETS,
 {kind:'tex',tool:'CircuitikZ',name:'Resistor branch',params:{Component:'R1',Ohms:'1000'},note:'Inside circuitikz. Requires the circuitikz package.',code:String.raw`\draw (0,0) to[R,l={{Component}},a={{Ohms}}$\,\Omega$] (3,0);`},
 {kind:'tex',tool:'TikZ',name:'Labelled node',params:{Label:'ADC',X:'2'},note:'Inside tikzpicture. Requires tikz.',code:String.raw`\node[draw] at ({{X}},0) { {{Label}} };`},
 {kind:'cir',name:'Divider resistor',params:{Component:'R1',Ohms:'10000'},note:'After the title and before .end. Nodes in and out.',code:'{{Component}} in out {{Ohms}}'},
 {kind:'py',name:'Plot labels',params:{Horizontal:'Time (s)',Vertical:'Voltage (V)'},note:'Requires import matplotlib.pyplot as plt.',code:'plt.xlabel({{Horizontal}})\nplt.ylabel({{Vertical}})'}];
function fill(x,p){return x.source.replace(/\{\{(\w+)\}\}/g,(a,k)=>{
 if(!Object.hasOwn(x.params||{},k))return a;
 const value=p[k].trim();if(x.kind==='py')return JSON.stringify(value);
 if(!(k==='Ohms'?/^\d+(?:\.\d+)?$/.test(value)&&Number(value)>0:k==='X'?/^-?\d+(?:\.\d+)?$/.test(value):k==='Component'?/^R\w+$/i.test(value):/^[\w .-]+$/.test(value)))throw Error('Check '+k);
 return value;
})}
function catalog(title,mine=[],templates=[]){
 const examples=[...require('./samples.cjs'),...demos].map(x=>({...x,tool:x.name,group:'Examples',note:x.note||notes[x.name]}));
 const tex=examples.filter(x=>x.file.endsWith('.tex')).map(x=>({tool:x.tool,name:x.tool+' standalone',file:'main.tex',note:x.note,source:x.source.replace(/(\\begin\{document\})[\s\S]*?(\\end\{document\})/,'$1\n'+(x.tool==='LaTeX'?'% Write here':`\\begin{${x.tool==='TikZ'?'tikzpicture':'circuitikz'}}\n% Draw here\n\\end{${x.tool==='TikZ'?'tikzpicture':'circuitikz'}}` )+'\n$2'),group:'Templates'}));
 return [...examples,...tex,...kit.SHEETS.map(x=>({group:'Templates',tool:'Markdown',file:x.file,name:x.name,source:x.make(title)})),
 ...templates.map(x=>({...x,group:'Mine',tool:dev.KINDS[dev.ext(x.file)]||'Text'})),
 ...[...fragments,...mine].map(x=>({...x,source:x.code,group:mine.includes(x)?'Mine':'Snippets',tool:x.tool||dev.KINDS[x.kind]||'Text'})),
 ...kit.WORKFLOWS.map(x=>({group:'Reference',tool:'Workflow',name:x.name,note:'Start a workflow from the project menu.',source:x.phases.map(([p,n])=>p+' — '+n).join('\n')})),
 ...shelf.tools.flatMap(tool=>shelf.lookup(tool,'',[]).map(x=>({group:'Reference',tool,name:x.title,note:x.note,source:x.code})))
 ].map(x=>({...x,ids:ids(x.file||'snippet.'+x.kind,x.source)}));
}
module.exports={catalog,quick,ids,fill};
