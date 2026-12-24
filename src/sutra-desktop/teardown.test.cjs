const test=require('node:test'),a=require('node:assert/strict');
const src=require('node:fs').readFileSync(require.resolve('./src-sutra/main.js'),'utf8');
const start=src.indexOf('  async onOpen()',src.indexOf('class DashView extends'));
const View=Function('ResizeObserver','mainDebounce','window','require',`return class {${src.slice(start,src.indexOf('  async onClose()',start))}}`)(class {observe(){}},x=>x,{setInterval(){}},()=>({touch(){},begin(){}}));
async function open(leaf){
 const cleanup=[],events=new EventTarget(),view=Object.assign(new View(),{leaf,app:{workspace:{on(){}}},plugin:{},contentEl:Object.assign(events,{addClass(){},setAttr(){}}),render(){},registerInterval(){},registerEvent(){},register(fn){cleanup.push(fn)},registerDomEvent(el,key,fn){el.addEventListener(key,fn);cleanup.push(()=>el.removeEventListener(key,fn))},showNote:()=>42,offerDraft(){},onKey(){this.keys=(this.keys||0)+1}});
 leaf.view=view;await view.onOpen();return {view,events,close:()=>cleanup.reverse().forEach(fn=>fn())};
}
test('restore own hook and detach keyboard listeners',async()=>{
 const original=()=>7,leaf={openFile:original},x=await open(leaf);
 a.equal(leaf.openFile({extension:'md'}),42);a.equal(leaf.openFile({extension:'pdf'}),7);
 x.events.dispatchEvent(new Event('keydown'));x.close();x.events.dispatchEvent(new Event('keydown'));
 a.equal(x.view.keys,1);a.equal(leaf.openFile,original);
});
test('do not remove a newer hook; a retained wrapper must become inert',async()=>{
 const leaf={openFile:()=>9},x=await open(leaf),held=leaf.openFile,other=()=>11;leaf.openFile=other;x.close();
 a.equal(leaf.openFile,other);a.equal(held({extension:'md'}),9);
});
test('inherited method remains inherited after teardown',async()=>{
 const leaf=Object.create({openFile:()=>1}),x=await open(leaf);x.close();a.equal(Object.hasOwn(leaf,'openFile'),false);
});
