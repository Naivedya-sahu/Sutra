'use strict';
// Text to speech on the device. Supertonic 3 (Supertone Inc., OpenRAIL-M): English and Hindi, ten voices. Pocket TTS (Kyutai, CC BY 4.0; ONNX export by vlapky): English, can copy a voice.
const json=b=>JSON.parse(new TextDecoder().decode(b));
const normal=rnd=>Math.sqrt(-2*Math.log(Math.max(1e-4,rnd())))*Math.cos(2*Math.PI*rnd());

/* ---- Supertonic: a whole sentence at once ---- */
const SWAP={'–':'-','‑':'-','—':'-',_:' ','“':'"','”':'"','‘':"'",'’':"'",'´':"'",'`':"'",'[':' ',']':' ','|':' ','/':' ','#':' ','→':' ','←':' ','@':' at '};
function letters(text,lang,index){
 let s=text.normalize('NFKD').replace(/\p{Extended_Pictographic}|[\u{1F1E6}-\u{1F1FF}♥☆♡©\\]/gu,'').replace(/[–‑—_“”‘’´`[\]|/#→←@]/g,c=>SWAP[c])
  .replace(/e\.g\.,/g,'for example, ').replace(/i\.e\.,/g,'that is, ').replace(/ ([,.!?;:'])/g,'$1').replace(/(["'])\1+/g,'$1').replace(/\s+/g,' ').trim();
 if(!/[.!?;:,'")\]}…।]$/.test(s))s+='.';
 return BigInt64Array.from(`<${lang}>${s}</${lang}>`.split(''),c=>BigInt(index[c.charCodeAt(0)]??-1));
}
async function supertonic(ort,open,files){
 const index=json(files['unicode_indexer.json']),cfg=json(files['tts.json']),styles={},T=(type,data,dims)=>new ort.Tensor(type,data,dims),F=(data,dims)=>T('float32',data,dims);
 const duration=await open('duration_predictor.onnx'),encode=await open('text_encoder.onnx'),vector=await open('vector_estimator.onnx'),vocoder=await open('vocoder.onnx');
 const rate=cfg.ae.sample_rate,dim=cfg.ttl.latent_dim*cfg.ttl.chunk_compress_factor,hop=cfg.ae.base_chunk_size*cfg.ttl.chunk_compress_factor,steps=5;
 return async(text,{voice,lang='en',speed=1,rnd=Math.random},emit)=>{
  const s=styles[voice]||=Object.fromEntries(Object.entries(json(files[voice+'.json'])).filter(([k])=>k.startsWith('style_')).map(([k,v])=>[k,F(Float32Array.from(v.data.flat(9)),v.dims)]));
  const t=letters(text,lang,index),n=t.length,text_ids=T('int64',t,[1,n]),text_mask=F(new Float32Array(n).fill(1),[1,1,n]);
  const seconds=(await duration.run({text_ids,style_dp:s.style_dp,text_mask})).duration.data[0]/(speed*1.05),{text_emb}=await encode.run({text_ids,style_ttl:s.style_ttl,text_mask});
  const len=Math.ceil(Math.floor(seconds*rate)/hop),latent_mask=F(new Float32Array(len).fill(1),[1,1,len]),total_step=F(Float32Array.of(steps),[1]);
  let latent=F(Float32Array.from({length:dim*len},()=>normal(rnd)),[1,dim,len]);
  for(let i=0;i<steps;i++)latent=(await vector.run({noisy_latent:latent,text_emb,style_ttl:s.style_ttl,latent_mask,text_mask,current_step:F(Float32Array.of(i),[1]),total_step})).denoised_latent;
  emit((await vocoder.run({latent})).wav_tts.data.slice(0,Math.floor(seconds*rate)),rate);
 };
}

/* ---- Pocket: a few frames at a time, so sound starts at once ---- */
const SPACE='\u2581';
/* Unigram SentencePiece: the model file holds [piece, score] rows; the best path by score wins, unknown characters go in as bytes. */
function tokenizer(bytes){
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),text=new TextDecoder(),ids=new Map(),score=[];let i=0,longest=1;
 const num=()=>{let r=0,s=1,b;do{b=bytes[i++];r+=(b&127)*s;s*=128}while(b&128);return r},skip=w=>{if(w===0)num();else if(w===1)i+=8;else if(w===5)i+=4;else if(w===2){const n=num();i+=n}};
 while(i<bytes.length){
  const tag=num();if(tag!==10){skip(tag&7);continue}
  const n=num(),end=i+n;let piece='',s=0;
  while(i<end){const t=num();if(t===10){const m=num();piece=text.decode(bytes.subarray(i,i+m));i+=m}else if(t===21){s=view.getFloat32(i,true);i+=4}else skip(t&7)}
  ids.set(piece,score.length);score.push(s);longest=Math.max(longest,[...piece].length);
 }
 const unknown=Math.min(...score)-10;
 return s=>{
  const c=[...(SPACE+s.replace(/ /g,SPACE))],best=Array(c.length+1).fill(-Infinity),from=[],out=[];best[0]=0;
  for(let a=0;a<c.length;a++){
   let p='';for(let b=a+1;b<=Math.min(c.length,a+longest);b++){p+=c[b-1];const id=ids.get(p);if(id!==undefined&&best[a]+score[id]>best[b]){best[b]=best[a]+score[id];from[b]=[a,id]}}
   if(best[a]+unknown>best[a+1]){best[a+1]=best[a]+unknown;from[a+1]=[a,-1]}
  }
  for(let b=c.length;b>0;b=from[b][0]){const [a,id]=from[b];if(id>=0)out.unshift(id);else out.unshift(...[...new TextEncoder().encode(c[a])].map(x=>ids.get('<0x'+x.toString(16).toUpperCase().padStart(2,'0')+'>')).filter(x=>x!==undefined))}
  return out;
 };
}
const size=d=>d.reduce((a,b)=>a*b,1),KINDS={int64:BigInt64Array,bool:Uint8Array,float32:Float32Array};
/* The ready-made voices: name -> {tensor name: {data, shape}}. */
function readVoices(bytes){
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),td=new TextDecoder(),out={};let i=5;
 const u16=()=>(i+=2,v.getUint16(i-2,true)),u32=()=>(i+=4,v.getUint32(i-4,true)),str=()=>{const n=u16();i+=n;return td.decode(bytes.subarray(i-n,i))};
 if(td.decode(bytes.subarray(0,5))!=='PTVB1')throw Error('The voices file is damaged. Download Pocket TTS again.');
 for(let n=u32();n>0;n--){
  const name=str(),t=out[name]={};
  for(let k=u16();k>0;k--){const key=str(),type=['float32','int64','bool'][bytes[i]],rank=bytes[i+1];i+=2;const shape=Array.from({length:rank},u32),len=u32();t[key]={shape,data:new KINDS[type](bytes.slice(i,i+len).buffer)};i+=len}
 }
 return out;
}
async function pocket(ort,open,files){
 const meta=json(files['bundle.json']),L=meta.latent_dim,C=meta.conditioning_dim,most=meta.max_token_per_chunk||50,encode=tokenizer(files['tokenizer.model']),F=(d,s)=>new ort.Tensor('float32',d,s),known={};
 const cond=await open('text_conditioner_int8.onnx'),main=await open('flow_lm_main_int8.onnx'),flow=await open('flow_lm_flow_int8.onnx'),decoder=await open('mimi_decoder_int8.onnx');let encoder,ready;
 const none=F(new Float32Array(0),[1,0,L]),noText=F(new Float32Array(0),[1,0,C]);
 const blank=list=>Object.fromEntries(list.map(e=>[e.input_name,new ort.Tensor(e.dtype,new KINDS[e.dtype](size(e.shape)).fill(e.dtype==='int64'?0n:e.fill==='nan'?NaN:e.fill==='ones'?1:0),e.shape)]));
 const take=(state,out,list)=>{for(const e of list)state[e.input_name]=out[e.output_name]};
 /* A voice is what the model remembers after hearing it. The ready-made ones hold only the frames they used. */
 function stored(name){
  const rec=(ready||=readVoices(files['voices.bin']))[name],state=blank(meta.flow_lm_state_manifest);if(!rec)throw Error('This voice is not in the model: '+name);
  for(const e of meta.flow_lm_state_manifest){
   const src=rec[e.module+'/'+e.key],to=state[e.input_name].data;
   if(!src){if(e.key==='step'){const o=rec[e.module+'/offset'],c=rec[e.module+'/current_end'];to[0]=o?BigInt(o.data[0]):BigInt(c?.shape[0]??0)}continue}
   if(src.data.length===to.length){to.set(src.data);continue}
   if(src.shape.length!==e.shape.length)continue;
   const axis=src.shape.findIndex((n,i)=>n!==e.shape[i]),tail=size(e.shape.slice(axis+1)),a=src.shape[axis]*tail,b=e.shape[axis]*tail; // only the time axis is shorter
   for(let i=0;i*a<src.data.length;i++)to.set(src.data.subarray(i*a,(i+1)*a),i*b);
  }
  return state;
 }
 async function heard(audio){
  encoder||=await open('mimi_encoder_int8.onnx');
  const seen=Object.values(await encoder.run({audio:F(audio,[1,1,audio.length])}))[0],npy=files['bos_before_voice.npy'],at=10+npy[8]+npy[9]*256,lead=meta.insert_bos_before_voice?new Float32Array(npy.slice(at).buffer):new Float32Array(0);
  const all=new Float32Array(lead.length+seen.data.length);all.set(lead);all.set(seen.data,lead.length);
  const state=blank(meta.flow_lm_state_manifest);take(state,await main.run({sequence:none,text_embeddings:F(all,[1,all.length/C,C]),...state}),meta.flow_lm_state_manifest);return state;
 }
 async function part(text,voice,rnd,emit){
  let s=text;if(meta.remove_semicolons)s=s.replace(/;/g,',');
  const words=s.split(' ').length,tail=meta.model_recommended_frames_after_eos??(words<=4?3:1);
  s=s[0].toUpperCase()+s.slice(1);if(/[\p{L}\p{N}]$/u.test(s))s+='.';if(meta.pad_with_spaces_for_short_inputs&&words<5)s='        '+s;
  const ids=encode(s),state={...voice},mimi=blank(meta.mimi_state_manifest);
  let emb=Object.values(await cond.run({token_ids:new ort.Tensor('int64',BigInt64Array.from(ids,BigInt),[1,ids.length])}))[0];if(emb.dims.length===2)emb=F(emb.data,[1,...emb.dims]);
  take(state,await main.run({sequence:none,text_embeddings:emb,...state}),meta.flow_lm_state_manifest);
  let last=F(new Float32Array(L).fill(NaN),[1,1,L]),wait=[],first=true,end=-1;
  for(let step=0;step<500;step++){
   const r=await main.run({sequence:last,text_embeddings:noText,...state});if(end<0&&r.eos_logit.data[0]>-4)end=step;
   const x=Float32Array.from({length:L},()=>normal(rnd)*Math.sqrt(.7)),d=(await flow.run({c:r.conditioning,s:F(Float32Array.of(0),[1,1]),t:F(Float32Array.of(1),[1,1]),x:F(x,[1,L])})).flow_dir.data,z=x.map((v,i)=>v+d[i]);
   wait.push(z);last=F(z,[1,1,L]);take(state,r,meta.flow_lm_state_manifest);
   const stop=end>=0&&step>=end+tail;
   if(stop||wait.length>=(first?3:12)){
    const all=new Float32Array(wait.length*L);wait.forEach((w,i)=>all.set(w,i*L));
    const out=await decoder.run({latent:F(all,[1,wait.length,L]),...mimi});take(mimi,out,meta.mimi_state_manifest);wait=[];first=false;
    emit(Float32Array.from(out[decoder.outputNames[0]].data),meta.sample_rate);
   }
   if(stop)return;
  }
 }
 return async(text,{voice,sample,rnd=Math.random},emit)=>{
  const v=known[voice]||=sample?await heard(sample):stored(voice);let now='';
  for(const w of text.split(/\s+/).filter(Boolean)){const next=now?now+' '+w:w;if(now&&encode(next).length>most-2){await part(now,v,rnd,emit);now=w}else now=next} // the model takes about 50 tokens at once
  if(now)await part(now,v,rnd,emit);
 };
}
module.exports={supertonic,pocket,letters,tokenizer};
