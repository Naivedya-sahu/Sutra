const test=require('node:test'),assert=require('node:assert'),fs=require('node:fs');
const src=__dirname+'/src-sutra/',code=fs.readFileSync(src+'main.js','utf8').replace(/\r\n/g,'\n'),local=require('node:module').createRequire(src+'main.js');
const T=local('./textsafe.cjs'),lf=s=>s.replace(/\r\n/g,'\n');
/* The shape a Windows note gets when Obsidian rewrites its properties: LF inside the frontmatter, CRLF below. */
const mixed='---\r\ndate: 2026-12-24\nhabits: 0\n---\r\n# Day\r\n\r\n## Habits\r\n- [ ] Read\r\n\r\n## Track\r\n- sleep\r\n\r\n## Log\n- a\r\n';
const forms={LF:lf(mixed),CRLF:lf(mixed).replace(/\n/g,'\r\n'),mixed};
const between=(a,b)=>{const i=code.indexOf(a),j=code.indexOf(b,i);assert(i>=0&&j>i,a);return code.slice(i,j)};
const appendExpense=Function('require',between('function appendExpense(','\n}\n')+'\n}\nreturn appendExpense')(local);
const yaml=s=>Object.fromEntries(s.split(/\r?\n/).filter(Boolean).map(l=>{const i=l.indexOf(': ');return [l.slice(0,i),JSON.parse(/^\d+$/.test(l.slice(i+2))?l.slice(i+2):JSON.stringify(l.slice(i+2)))]}));
const writers={
 'habit tick':s=>T.editSection(s,'Habits',b=>b.map(l=>l.replace('[ ]','[x]')+' ✅ 2026-12-24')),
 'new section':s=>T.editSection(s,'Tasks',b=>[...b,'- [ ] New']),
 'expense':s=>appendExpense(s,'- ₹5 Food'),
 'properties':s=>local('./workflow.cjs').properties(s,x=>{x.habits=1},yaml),
 'run log':s=>local('./sheet.cjs').record(s,{file:'b.md',state:'good',finding:'42',revision:'r1',now:'2026-12-24 11:00:00'}),
 'milestones':s=>local('./kit.cjs').addPhases(s,[{phase:'Build',text:'Make it'}]),
 'report':s=>{const f={path:'a.md'};return local('./kicad-report.cjs').append({file:f,path:'a.md',before:s,line:'- report'},f,s)},
};
for(const [name,write] of Object.entries(writers))test('line endings: '+name,()=>{
 const want=write(forms.LF);assert.notEqual(want,forms.LF);assert(!want.includes('\r'));
 for(const [form,text] of Object.entries(forms)){
  const got=write(text);assert.equal(lf(got),want,form+': same text on every form');
  if(form==='CRLF')assert(!/(?<!\r)\n/.test(got),'a Windows note stays one');
  // every line that was there before still has the ending it had
  const count=s=>(s.match(/[^\n]*\n/g)||[]).reduce((m,l)=>m.set(l,(m.get(l)||0)+1),new Map()),now=count(got);
  for(const [l,n] of count(text))if((count(want).get(lf(l))||0)>=(count(lf(text)).get(lf(l))||0))assert((now.get(l)||0)>=n,form+' lost '+JSON.stringify(l));
 }
});
test('line endings: rejoin gives back exactly what it was given',()=>{
 for(const s of ['','a','\n','a\r\n','a\nb\r\n\r\nc',mixed])assert.equal(T.rejoin(s,T.linesOf(s)),s);
 assert.equal(T.rejoin('a\r\nb\nc\r\n',['a','B','c','']),'a\r\nB\nc\r\n','an edited line keeps its ending');
 assert.equal(T.rejoin('a\nb\r\nc',['b','c']),'b\r\nc','a removed line takes its own ending with it');
});
test('line endings: no writer splits a note on one guessed ending',()=>{
 for(const f of fs.readdirSync(src).filter(f=>/\.(cjs|js)$/.test(f)&&!/^(build|pack)/.test(f)))assert(!/\.split\((nl|eol)\)|\.join\((nl|eol)\)/.test(fs.readFileSync(src+f,'utf8').replace(/return (stripped \+ eol \+ )?lines\.join\(eol\) \+ eol/g,'')),f);
});
