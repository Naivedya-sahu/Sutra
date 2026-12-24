'use strict';
// Speech to text on the device, 16 kHz mono in. Moonshine (Useful Sensors, MIT): English. IndicConformer (AI4Bharat, MIT; ONNX by Rohit252003): Hindi.
const json=b=>JSON.parse(new TextDecoder().decode(b)),clean=s=>s.replaceAll('\u2581',' ');

/* Writes one token at a time; the decoder's memory is handed back in. cut: it ran out of tokens before it said it was done. */
async function moonshine(ort,open,files){
 const cfg=json(files['config.json']),tok=json(files['tokenizer.json']),list=[],special=new Set(tok.added_tokens.filter(t=>t.special).map(t=>t.id)),heads=cfg.decoder_num_attention_heads,dim=cfg.hidden_size/heads;
 for(const [t,id] of Object.entries(tok.model.vocab))list[id]=t;
 const encoder=await open('encoder_model_quantized.onnx'),decoder=await open('decoder_model_merged_quantized.onnx'),memory=decoder.inputNames.filter(n=>n.startsWith('past'));
 return async audio=>{
  const seen=Object.values(await encoder.run({input_values:new ort.Tensor('float32',audio,[1,audio.length])}))[0],out=[];let cut=true;
  let past=Object.fromEntries(memory.map(n=>[n,new ort.Tensor('float32',new Float32Array(0),[1,heads,0,dim])])),id=1;
  for(let n=Math.max(8,Math.ceil(audio.length/16000*6.5)),go=false;n>0;n--,go=true){ // speech never needs more tokens a second than this; noise would loop
   const r=await decoder.run({input_ids:new ort.Tensor('int64',BigInt64Array.of(BigInt(id)),[1,1]),encoder_hidden_states:seen,use_cache_branch:new ort.Tensor('bool',Uint8Array.of(go),[1]),...past}),row=r.logits.data;
   id=0;for(let i=1;i<row.length;i++)if(row[i]>row[id])id=i;
   if(id===2){cut=false;break}
   past=Object.fromEntries(memory.map(k=>[k,go&&k.includes('.encoder.')?past[k]:r[k.replace('past_key_values','present')]]));
   if(special.has(id))continue;const t=list[id]??'',b=/^<0x([0-9A-F]{2})>$/.exec(t);
   if(b)out.push(parseInt(b[1],16));else out.push(...new TextEncoder().encode(clean(t)));
  }
  return {text:new TextDecoder().decode(Uint8Array.from(out)).trim(),cut};
 };
}
/* One guess every 40 ms; repeats and blanks drop out. */
async function indicconformer(ort,open,files){
 const words=new TextDecoder().decode(files['indicconformer-hi.vocab']).split(/\r?\n/),model=await open('indicconformer-hi-ctc.w8.onnx');
 return async audio=>{
  const {logits}=await model.run({audio:new ort.Tensor('float32',audio,[audio.length])}),[T,V]=logits.dims;let text='',last=-1;
  for(let t=0;t<T;t++){const row=logits.data.subarray(t*V,t*V+V);let top=0;for(let i=1;i<V;i++)if(row[i]>row[top])top=i;if(top!==last&&top<V-1)text+=words[top];last=top}
  return {text:clean(text).trim(),cut:false};
 };
}
/* Long speech is cut at the quietest moment between 12 and 20 seconds. Quiet parts are not given to the model, which invents words for silence; they are listed as gaps. */
function parts(audio,rate=16000){
 const speech=[],gaps=[],w=rate/10,loud=(a,b)=>{let s=0;for(let i=a;i<b;i++)s+=audio[i]*audio[i];return Math.sqrt(s/(b-a))};
 for(let from=0;from<audio.length;){
  let to=audio.length;
  if(to-from>20*rate){let best=Infinity;for(let i=from+12*rate;i+2*w<=from+20*rate;i+=w){const l=loud(i,i+2*w);if(l<best){best=l;to=i+w}}}
  let top=0;for(let i=from;i+w<=to;i+=w)top=Math.max(top,loud(i,i+w));
  const at=[from/rate,to/rate];if(top>.004)speech.push({audio:audio.slice(from,to),at});else gaps.push(at);from=to;
 }
 return {speech,gaps};
}
/* What was said, and which seconds gave no words. */
async function hear(model,audio){
 const {speech,gaps}=parts(audio),said=[];let cut=false;
 for(const p of speech){const r=await model(p.audio);if(r.text)said.push(r.text);else gaps.push(p.at);cut||=r.cut}
 return {text:said.join(' '),gaps:gaps.sort((a,b)=>a[0]-b[0]),cut};
}
module.exports={moonshine,indicconformer,parts,hear};
