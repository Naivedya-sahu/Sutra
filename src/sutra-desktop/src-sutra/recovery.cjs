const {createStore}=require('./ckstore.cjs');
const {panel,action}=require('./desk.cjs');
function checkpoints(store){
  if(store.checkpoints)return store.checkpoints;
  const a=store.app.vault.adapter,root='.sutra-recovery';
  const adapter={exists:p=>a.exists(p),read:p=>a.read(p),remove:p=>a.remove(p),
    async list(dir){return await a.exists(dir)?(await a.list(dir)).files.map(p=>p.split('/').pop()):[]},
    async write(path,text){
      for(const dir of [root,path.slice(0,path.lastIndexOf('/'))])if(!await a.exists(dir)){
        try{await a.mkdir(dir)}catch(e){if(!await a.exists(dir))throw e}
      }
      if(await a.exists(path))throw Error('Checkpoint collision. Retry.');
      await a.write(path,text);
    }};
  return store.checkpoints=createStore(adapter,{root,limitPerNote:20});
}
async function change(store,file,fn,guard){
  const vault=store.app.vault,path=file.path,enabled=store.cfg.recovery===true;
  const queue=store.noteWrites ||= new Map();
  const run=async()=>{
    const check=()=>{
      if(file.path!==path||store.file(path)!==file)throw Error('Source moved. Reopen before editing.');
      guard?.();
    };
    if(!enabled)return vault.process(file,current=>{check();return fn(current)});
    check();
    const before=await vault.read(file),after=fn(before);
    if(typeof after!=='string')throw Error('Invalid Markdown edit');
    let committed=false,result;
    const commit=async()=>{
      result=await vault.process(file,current=>{
        check();
        if(current!==before)throw Error('Source changed. Reopen before editing.');
        return after;
      });
      committed=true;
    };
    if(before===after)await commit();
    else try{await checkpoints(store).record(path,before,after,commit)}catch(err){
      if(!committed)throw err;
      // The note already changed. Retrying an append would duplicate it.
      new (require('obsidian').Notice)('Note saved but recovery history is incomplete. Do not repeat the edit.',0);
    }
    return result;
  };
  const job=(queue.get(path)||Promise.resolve()).then(run,run);
  queue.set(path,job);
  try{return await job}finally{if(queue.get(path)===job)queue.delete(path)}
}
async function restore(store,file,id){
  const path=file.path,now=await store.app.vault.read(file),before=await checkpoints(store).restore(id,path,now);
  await change(store,file,current=>{if(file.path!==path||store.file(path)!==file||current!==now)throw Error('CHECKPOINT_STALE');return before});
}
async function dialog(plugin){
  const store=plugin.store,m=panel(plugin.app,'Markdown recovery'),root=m.contentEl;
  root.createDiv({text:'Optional. Keeps up to 20 previous versions per path in .sutra-recovery inside this vault. Plaintext, including private text; vault sync may copy it. Turning off does not erase copies. Covers Sutra text and property edits, not creation, trash, PDF or native editor saves.'});
  action(root,store.cfg.recovery?'Stop recording':'Enable local copies',async()=>{
    const prior=store.cfg.recovery;store.cfg.recovery=!prior;
    try{await plugin.saveSettings()}catch(e){store.cfg.recovery=prior;throw e}
    m.close();await dialog(plugin);
  });
  const path=root.createEl('input',{attr:{placeholder:'Vault path including .md','aria-label':'Note path'}});
  path.value=plugin.app.workspace.getActiveFile()?.path||'';
  action(root,'Find restore points',async()=>{
    list.empty();const file=store.file(path.value);if(!file||file.extension!=='md')throw Error('Choose an existing Markdown file.');
    const {items,corrupt}=await checkpoints(store).list(file.path);
    list.createDiv({text:`${file.path} · ${items.length} saved · ${corrupt.length} unreadable`});
    for(const item of items)action(list.createDiv(),`Restore before ${item.at}`,async()=>{
      if(!store.cfg.recovery)throw Error('Enable copies to keep an undo point first.');
      if(!window.confirm(`Restore ${file.path} to before ${item.at}? Later edits block restore.`))return;
      await restore(store,file,item.id);m.close();new (require('obsidian').Notice)('Note restored.');
    });
  });
  const list=root.createDiv();return m;
}
module.exports={change,checkpoints,restore,dialog};
