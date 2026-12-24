const test=require('node:test'),assert=require('node:assert/strict');
const {encode,decode}=require('../src-sutra/phone.cjs');
const cases=[['alarm','07:30',''],['note','',''],['reminder','2030-04-05T09:00',''],['calendar','2030-04-05T09:00','2030-04-05T10:00']];
for(const [kind,start,end] of cases)test('round trip '+kind,()=>{
 const row={kind,title:'Test ॐ',start,end,body:kind==='note'?'A\nB':''};const out=encode(row);assert.deepEqual(decode(out),{v:'sutra-1',...row});assert.deepEqual(decode(out),JSON.parse(out));
});
test('reject malformed records',()=>{const row={kind:'calendar',title:'test',start:'2030-04-05T09:00',end:'2030-04-05T10:00',body:''};for(const bad of [{v:2},{title:''},{kind:'other'},{title:'two\nlines'},{start:'2030-02-29T09:00'},{end:row.start},{path:'arbitrary'},{title:123},{start:'2030-04-05T25:00'}])assert.throws(()=>decode(JSON.stringify({v:'sutra-1',...row,...bad})));assert.throws(()=>decode('x'.repeat(20000)));});
test('command, consent, export bytes, literal review and stale read cancellation',async()=>{
 const fs=require('node:fs'),src=f=>fs.readFileSync(__dirname+'/../src-sutra/'+f,'utf8');
 const nodes=[],actions={};let closed=false,download;
 function element(tag,opts={}){const el={tag,...opts,value:'',createEl:element,createDiv:opts=>element('div',opts),addEventListener(k,f){this[k]=f},remove(){},click(){download=this.attr.href}};nodes.push(el);return el}
 const modal={contentEl:element('root'),onClose(){closed=true}};
 const mod={};Function('require','module',src('phone.cjs'))(name=>{assert.equal(name,'./desk.cjs');return {panel:()=>modal,action:(_,key,fn)=>actions[key]=fn}},mod);
 const row=src('main.js').split('\n').find(l=>l.includes("['iphone-handoff',"));const command=Function('require','return '+row.trim().slice(0,-1))(name=>{assert.equal(name,'./phone.cjs');return mod.exports});
 command[2]();const [title,start,end,picker]=nodes.filter(n=>n.tag==='input'),[body,review]=nodes.filter(n=>n.tag==='textarea');
 nodes.find(n=>n.tag==='select').value='note';title.value='demo';body.value='[[literal]] <b>markup</b>';
 const save=actions['Export sutra-phone-handoff.json'],inspect=actions['Review selected capture'];await assert.rejects(save());await actions.Preview();await save();
 const bytes=await (await fetch(download)).arrayBuffer();assert.equal(decode(new TextDecoder().decode(bytes)).body,body.value);await assert.rejects(save());
 picker.files=[{size:bytes.byteLength,arrayBuffer:async()=>bytes}];await inspect();assert(review.readOnly&&review.value.includes(body.value));
 let resolve;picker.files=[{size:10,arrayBuffer:()=>new Promise(r=>resolve=r)}];const pending=inspect();picker.change();resolve(bytes);await pending;assert.equal(review.value,'');
 picker.files=[{size:1,arrayBuffer:async()=>new Uint8Array([255]).buffer}];await assert.rejects(inspect(),/UTF-8/);
 picker.files=[{size:17000}];await assert.rejects(inspect(),/16 KiB/);
 modal.onClose();assert(closed);assert.equal(title.value+body.value,'');assert.equal(command[3],'phoneLab');assert(src('main.js').includes('phoneLab: false'));
});
