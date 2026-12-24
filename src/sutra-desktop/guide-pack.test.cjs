// The offline library that ships with the plugin: complete, private-data free, searchable, and true to the command list.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const src=__dirname+'/src-sutra/',pack=require(src+'pack-library.cjs'),{sections,find}=require(src+'guide.cjs'),{pages}=pack();
const main=fs.readFileSync(src+'main.js','utf8'),page=id=>pages.find(p=>p.id.startsWith(id));

test('all seventeen pages ship, each with sections',()=>{
 assert.deepEqual(pages.map(p=>p.id.slice(0,2)),Array.from({length:17},(_,i)=>String(i+1).padStart(2,'0')));
 for(const p of pages)assert(sections(p).length>=3,p.id);
});
test('questions a user would type find the right page first',()=>{
 for(const [q,id] of [['rollback','12'],['shortcut','13'],['expense','03'],['frontmatter','14'],['trusted folder','11'],['habit','02'],['citation','08'],['milestone','07']]){
  const hits=find(pages,q);assert(hits.length,q);assert(hits.slice(0,6).some(h=>h.page?.id.startsWith(id)),`${q}: ${hits.slice(0,6).map(h=>h.page?.id||h.tool)}`);
 }
 assert(find(pages,'zephyr').some(h=>h.tool==='Zephyr'));assert(find(pages,'latex figure').some(h=>h.tool==='LaTeX'));
 assert.deepEqual(find(pages,'  '),[]);assert.deepEqual(find(pages,'qqqq'),[]);
});
test('a heading inside a code example does not cut the page',()=>{
 const s=sections({text:'# T\n\nIntro.\n\n## One\n```md\n## Tasks\n- [ ] a\n```\nend\n\n## Two\nx\n'});
 assert.deepEqual(s.map(x=>x.title),['','One','Two']);assert(s[1].text.includes('## Tasks')&&s[1].text.endsWith('end'));
});
test('private data and machine paths cannot be packed',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sutra-pack-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const put=body=>fs.writeFileSync(path.join(dir,'01-a.md'),'# A\n\nIntro.\n\n'+body+'\n');
 for(const bad of ['`C:\\Notes\\x`','see /Users/me/x',...(fs.existsSync(path.join(__dirname,'../../tools/private-words.json'))?['Ask Navy']:[]),'a@b.co','at 203.0.113.5','https://x.example','[[Note]]','<b>x</b>']){put(bad);assert.throws(()=>pack(dir),/must not ship/,bad)}
 put('Type `[[Note]]`.');assert.equal(pack(dir).pages.length,1);
});
test('the command page names every command and default shortcut',()=>{
 const from=main.indexOf('[["open", "Open Sutra"'),block=main.slice(from,main.indexOf('].forEach(([id, name, callback, need, hotkeys])',from)),text=page('13').text.replace(/`/g,'');
 const names=[...block.matchAll(/\[(["'])([a-z-]+)\1\s*,\s*(["'])(.+?)\3\s*,/g)].map(m=>[m[2],m[4]]);assert(names.length>35,String(names.length));
 const missing=names.filter(([id,name])=>id!=='iphone-handoff'&&!text.includes(name)).map(x=>x[1]);assert.deepEqual(missing,[]);
 for(const key of ['Ctrl+Shift+A','Ctrl+Shift+E','Ctrl+Shift+P','Ctrl+Shift+D','Ctrl+Alt+T'])assert(text.includes(key),key);
});
