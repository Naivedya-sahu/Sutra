// The Reference Library must understand the notes that really exist: domains, source_url, category, pushed_at, checked.
const test=require('node:test'),assert=require('node:assert/strict');
const {atlas,describe,matches}=require('./src-sutra/atlas.cjs');
const file=(path)=>({path,basename:path.split('/').pop().replace(/\.md$/,'')});
const repo={title:'ngspice-tools',type:'repository',source_url:'https://github.com/x/ngspice-tools/',domains:['electronics','ai'],category:'Electronics & DSP',site:'github.com',description:'Plot helpers for AC sweeps',topics:['spice'],pushed_at:'2026-11-02T10:11:12Z',checked:'2026-12-07',visibility:'public'};
const one=(fm,path='70 Knowledge/Resources/A.md')=>atlas([describe(file(path),fm)],{})[0];

test('live keys fill domain, category, source, link and date',()=>{
 const r=one(repo);
 assert.deepEqual(r.domains,['electronics','ai']);assert.equal(r.category,'Electronics & DSP');assert.equal(r.type,'repository');assert.equal(r.source,'github.com');
 assert.equal(r.url,'https://github.com/x/ngspice-tools/');assert.deepEqual([r.date,r.dateKind],['2026-11-02','last push']);
});
test('a note without a push date falls back to the day it was checked',()=>{
 assert.deepEqual([one({...repo,pushed_at:''}).date,one({...repo,pushed_at:''}).dateKind],['2026-12-07','checked']);
 assert.equal(one({...repo,pushed_at:'unknown',checked:'soon'}).dateKind,'unknown');
});
test('older single keys still win',()=>{
 const r=one({domain:'RF',url:'https://a.example/x',source:'Library',authored:'2024-01-05',domains:['ai'],source_url:'https://b.example',pushed_at:'2026-01-01'});
 assert.deepEqual([r.domains,r.url,r.source,r.date,r.dateKind],[['RF'],'https://a.example/x','Library','2024-01-05','authored']);
});
test('repository visibility is not note privacy; private notes stay hidden',()=>{
 const rows=atlas([['a',{...repo,visibility:'private'}],['b',{type:'link',visibility:'private'}],['c',{...repo,private:true}],['d',{visibility:'PRIVATE'}]].map(([n,fm])=>describe(file(n+'.md'),fm)),{});
 assert.deepEqual(rows.map(r=>r.path),['a.md']);
});
test('search reads description, topics, link and category',()=>{
 const r=one(repo);
 for(const q of ['ngspice','sweeps plot','SPICE','github.com/x','dsp','ai'])assert(matches(r,q),q);
 assert(!matches(r,'sweeps kicad'));assert(matches(r,''));
});
test('two notes for one link are offered as a possible match',()=>{
 const rows=atlas([describe(file('a.md'),repo),describe(file('b.md'),{...repo,source_url:'https://github.com/x/ngspice-tools'})],{});
 assert.deepEqual(rows.map(r=>r.duplicates.length),[1,1]);
});
test('missing and odd values never throw',()=>{
 for(const fm of [undefined,{},{domains:null},{domains:'ai'},{domains:[1,null,'x']},{title:7,tags:'a',topics:3}])assert.equal(typeof one(fm).title,'string');
 assert.deepEqual(one({}).domains,['Unclassified']);
 assert.equal(one({source_url:'javascript:alert(1)'}).url,'');
});
