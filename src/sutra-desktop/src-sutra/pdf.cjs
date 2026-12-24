// Desktop-only. Recovery blobs are not competing, visible papers.
const fs=require('fs'), path=require('path'), crypto=require('crypto');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
function read(file){
  const s=fs.lstatSync(file);
  if(!s.isFile()||s.nlink!==1||s.size>64*1024*1024||path.extname(file).toLowerCase()!=='.pdf')throw Error('Unsupported PDF path, shared link or size above 64 MiB');
  if(!(s.mode&0o222))throw Error('Read-only PDF');
  const data=fs.readFileSync(file);
  if(!data.subarray(0,5).equals(Buffer.from('%PDF-'))||/\/(?:ByteRange|Encrypt|AcroForm|Linearized)\b/.test(data.toString('latin1')))throw Error('Signed, protected, form or unsupported PDF');
  return data;
}
function revision(file){return hash(read(file))}
function checked(file,base){const data=read(file);if(hash(data)!==base)throw Error('PDF changed. Keep your draft and reopen the current revision.');return data}
function history(file){
  const dir=path.join(path.dirname(file),'.sutra-revisions');
  if(!fs.existsSync(dir))fs.mkdirSync(dir);
  const stat=fs.lstatSync(dir);if(!stat.isDirectory()||stat.isSymbolicLink())throw Error('Unsafe recovery path');
  return path.join(dir,hash(path.basename(file)).slice(0,20));
}
/* A recovery file is ours only as a plain file of its own: a link would make us read or write somewhere else. */
function own(file){const s=fs.lstatSync(file,{throwIfNoEntry:false});if(s&&(!s.isFile()||s.nlink!==1))throw Error('Unsafe recovery path');return !!s}
function commit(file,base,out){
  const original=checked(file,base),prefix=history(file),next=hash(out);
  const backup=prefix+'-'+base+'.bin',stage=prefix+'-'+crypto.randomUUID()+'.tmp';own(prefix+'.log');
  if(!own(backup))fs.writeFileSync(backup,original,{flag:'wx',flush:true});
  if(hash(fs.readFileSync(backup))!==base)throw Error('Could not verify PDF backup');
  fs.writeFileSync(stage,out,{flag:'wx',flush:true});
  try{
    if(hash(fs.readFileSync(stage))!==next)throw Error('Staged PDF failed verification');
    fs.appendFileSync(prefix+'.log',next+' '+base+'\n',{flush:true});
    // No await between comparison and same-volume replacement. External writers must still be closed.
    checked(file,base);fs.renameSync(stage,file);
    if(revision(file)!==next)throw Error('PDF changed during save. Revision retained.');
    return next;
  }finally{if(fs.existsSync(stage))fs.unlinkSync(stage)}
}
function restore(file,base){
  checked(file,base);const prefix=history(file),log=prefix+'.log';
  const line=own(log)&&fs.readFileSync(log,'utf8').split('\n').reverse().find(s=>s.startsWith(base+' '));
  if(!line||!/^\w{64} [a-f0-9]{64}$/.test(line))throw Error('No recorded previous revision for this PDF');
  const key=line.split(' ')[1],from=prefix+'-'+key+'.bin';if(!own(from))throw Error('The previous revision is missing');const data=fs.readFileSync(from);
  if(hash(data)!==key)throw Error('Previous revision failed verification');
  return commit(file,base,data);
}
async function annotate(file,base,page,text){
  const bytes=checked(file,base),{PDFDocument,PDFName,PDFHexString}=require('pdf-lib');
  if(!text.trim()||text.length>4000)throw Error('Enter 1–4000 characters');
  const doc=await PDFDocument.load(bytes,{updateMetadata:false,throwOnInvalidObject:true});
  if(doc.getForm && doc.catalog.has(PDFName.of('AcroForm')))throw Error('Form PDF not supported');
  if(!Number.isInteger(page)||page<1||page>doc.getPageCount())throw Error('Invalid page');
  const p=doc.getPage(page-1),box=p.getCropBox(),top=box.y+box.height-20;
  const i=p.node.Annots()?.size()||0,x=box.x+16+24*(i%8),y=top-24*Math.floor(i/8);
  if(x+20>box.x+box.width||y<box.y+20)throw Error('No space for another annotation');
  const note=doc.context.obj({Type:'Annot',Subtype:'Text',Rect:[x,y-18,x+18,y],Name:'Comment',Contents:PDFHexString.fromText(text),NM:PDFHexString.fromText(crypto.randomUUID()),C:[1,0.72,0.15],F:24});
  p.node.addAnnot(doc.context.register(note));
  const out=Buffer.from(await doc.save({useObjectStreams:false,updateFieldAppearances:false}));
  const check=await PDFDocument.load(out,{updateMetadata:false});
  if(check.getPageCount()!==doc.getPageCount()||check.getPage(page-1).node.Annots()?.size()!==i+1)throw Error('Annotation verification failed');
  return commit(file,base,out);
}
module.exports={revision,annotate,restore};
