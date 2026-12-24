'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),os=require('os'),path=require('path');
const K=require('./src-sutra/kit.cjs'),S=require('./src-sutra/sheet.cjs'),D=require('./src-sutra/devcore.cjs'),{phaseLabel}=require('./src-sutra/planning.cjs');
const temp=t=>{const d=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'kit-')));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));return d};
const go=async(t,text)=>{const d=temp(t);fs.writeFileSync(path.join(d,'a.md'),text);return S.run(d,'a.md',text).done};
for(const s of K.SHEETS)test('starter runs as described: '+s.name,async t=>{
 const text=s.make('Demo');assert.match(text,/project: "\[\[Demo\]\]"/);if(!S.runnable(text))return;
 const r=await go(t,text);if(r.missing)return t.skip('no '+r.missing);
 assert.equal(r.state,s.id==='exercise'?'bad':'good',JSON.stringify(r.cells));
});
test('exercise passes once solved',async t=>{
 const text=K.SHEETS.find(s=>s.id==='exercise').make('').replace('(void)a; (void)b;\n    return 0;','int32_t s = (int32_t)a + b;\n    return (int16_t)(s > 32767 ? 32767 : s < -32768 ? -32768 : s);');
 const r=await go(t,text);if(r.missing)return t.skip('no compiler');assert.equal(r.cells[0].log.trim(),'0 failed');
});
const USE={'Ring buffer':'int main(void){struct ring r={0};uint8_t v=0;int n=0;while(ring_put(&r,(uint8_t)n))n++;return !(n==15&&ring_get(&r,&v)&&v==0);}','Key debounce':'int main(void){struct debounce d={0};debounce(&d,1,3);debounce(&d,1,3);if(d.state)return 1;return !debounce(&d,1,3);}','Q15 multiply, rounded and saturated':'int main(void){return !(q15_mul(-32768,-32768)==32767&&q15_mul(16384,16384)==8192);}'};
for(const s of K.SNIPPETS)test('snippet works: '+s.name,async t=>{
 const lang={py:'python',c:'c',cir:'spice'}[s.kind],r=await go(t,'```'+lang+'\n'+s.code+'\n'+(USE[s.name]||'')+'\n```\n');
 if(r.missing||r.cells?.[0].fix)return t.skip('tool or package missing');assert.equal(r.state,'good',r.cells[0].log);
 if(s.kind==='cir')assert.match(r.cells[0].numbers[0].text,/^t63 = 0?\.?0*1?\.?[\d.e-]+/);
});
test('workflow phases are valid, reference real starters and never repeat or change text',()=>{
 for(const w of K.WORKFLOWS){
  for(const [phase,text,id] of w.phases){assert(K.SHEETS.some(s=>s.id===id));assert.equal(phaseLabel(`[phase:: ${phase}] ${text}`).name,phase)}
  const p=w.phases.map(([phase,text])=>({phase,text,link:'[[x]]'})),note='# A\n\n## Milestones\n- [ ] Mine\n\n## Engineering log\n- old\n',one=K.addPhases(note,p);
  assert.equal(K.addPhases(one,p),one);assert.equal(one.split('\n').filter(l=>!l.includes('[phase::')).join('\n'),note);assert(one.indexOf('[phase::')<one.indexOf('## Engineering'));
  assert.match(K.addPhases('# A\r\n',p),/## Milestones\r\n/);
 }
});
